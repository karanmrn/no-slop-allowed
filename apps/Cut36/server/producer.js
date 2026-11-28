// Producer + editor — turns a shot's layer stack into pixels.
// Each layer goes to the engine it was assigned (footage/looks → FFmpeg, 2D → the motion stage,
// 3D → Blender, invented imagery → fal). Layers and shots are cached by content hash, so a
// revision re-renders only what actually changed. Every engine call is recorded in the trace.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, hash, round, createGate, heavy } from './util.js';
import { composeShot, assemble, toPx } from '../engines/ffmpeg/compose.js';
import { chooseTransitions, assembleWithTransitions } from '../engines/ffmpeg/transitions.js';
import { extractFrame, detectBeats, ffmpeg, probe } from '../engines/ffmpeg/core.js';
import { renderMotion, resolveStyle } from '../engines/motion/index.js';
import { genImage, genVideo, genMusic, editImage } from './fal.js';
import { roomFor } from './governor.js';
import { timed, tool as traceTool } from './trace.js';

const motionGate = createGate(Number(process.env.CUT36_MOTION_PARALLEL || 2));
const blenderGate = createGate(1);
const falGate = createGate(Number(process.env.CUT36_FAL_PARALLEL || 2)); // the key's concurrent-request limit

let blenderMod = null;
async function blender() { if (blenderMod === null) { try { blenderMod = await import('../engines/blender/index.js'); } catch { blenderMod = false; } } return blenderMod || null; }

export const PRIMARY = { footage: 'ffmpeg', color: 'ffmpeg', voice: 'ffmpeg', motion: 'motion', blender: 'blender', fal: 'fal' };
export function shotEngines(shot) {
  const vis = shot.layers.filter((l) => !l.hidden && l.role !== 'bg' && l.engine !== 'voice');
  const engines = [...new Set(vis.map((l) => PRIMARY[l.engine]))];
  const base = shot.layers.find((l) => l.role === 'base') || vis[0] || shot.layers[0];
  // a shot is "about" its most specialised tool: 3D or generated imagery outranks the footage it sits on
  const primary = engines.includes('blender') ? 'blender' : engines.includes('fal') ? 'fal' : PRIMARY[base.engine];
  return { engines, primary };
}

const blenderPalette = (layer, ctx) => { const p = ctx.style.palette; return layer.alpha ? { bg: '#0a0a0a', fg: '#ffffff', accent: p.accent } : { bg: p.bg, fg: p.fg, accent: p.accent }; };
const blenderKey = (layer, D, r, ctx) => hash({ e: 'blender', t: layer.template, p: layer.props, pal: blenderPalette(layer, ctx), D, w: r.w, h: r.h, fps: ctx.fps, quality: ctx.quality });
const blenderSpec = (layer, ctx) => ({ template: layer.template, props: { palette: blenderPalette(layer, ctx), ...layer.props } });

/** Fit any still onto a 9:16 canvas (blurred fill behind) so image-to-video keeps the whole product in frame. */
async function toPortrait(src, out, W, H) {
  if (!fs.existsSync(out)) await ffmpeg(['-i', src, '-frames:v', '1', '-filter_complex', `[0:v]split[a][b];[a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=30,eq=brightness=-0.14[bg];[b]scale=${Math.round(W * 0.92)}:${Math.round(H * 0.92)}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`, '-q:v', '2', out]);
  return out;
}

// Two slots that cut from the same clip must share ONE generation, even when they render at the same time.
const inFlight = new Map();
function once(key, fn) { if (!inFlight.has(key)) inFlight.set(key, fn().finally(() => inFlight.delete(key))); return inFlight.get(key); }

/** The still for a fal layer: a real asset, an edit of one, an edit of the film's anchor image, or a fresh generation. */
export function falStill(layer, ctx) { return once('still:' + hash({ p: layer.prompt, i: layer.image, k: layer.keep, a: ctx.shared?.anchor }), () => falStillRaw(layer, ctx)); }
async function falStillRaw(layer, ctx) {
  const { dirs, W, H } = ctx;
  const src = layer.image ? ctx.assets.find((a) => a.id === layer.image)?.path : null;
  const suffix = 'Vertical 9:16 frame, cinematic photography, shallow depth of field. No added text, no captions, no watermark.';
  if (src && !layer.prompt) return toPortrait(src, path.join(dirs.layers, `p-${hash(src)}.jpg`), W, H); // the real thing, untouched
  const anchored = !!layer.keep && !src && ctx.shared.anchor && fs.existsSync(ctx.shared.anchor);
  const key = hash({ e: 'fal-still', p: layer.prompt, img: src || null, keep: anchored ? ctx.shared.anchor : null });
  const out = path.join(dirs.layers, `f-${key}.jpg`);
  if (fs.existsSync(out)) return out;
  if (src) await falGate(() => editImage([src], `${layer.prompt}. Keep the product exactly as it is in the reference image — same shape, colours, markings and proportions. ${suffix}`, out));
  else if (anchored) await falGate(() => editImage([ctx.shared.anchor], `${layer.prompt}. Keep the main subject exactly as it is — same pose, scale and position in the frame; change only the world around it. ${suffix}`, out));
  else await falGate(() => genImage(`${layer.prompt}. ${suffix}`, out, { size: { width: 720, height: 1280 } }));
  return out;
}

/** Render one layer to a compositor source. Returns { src: {type, …}, engine, ms, lint?, note? }. */
/** Words and 3D type that sit over moving pictures: white, on a dark plate, with the film's accent — whatever the kit's own background is. */
const lum = (hex) => { const n = parseInt(String(hex || '#000000').slice(1), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
function overFootage(style) { const acc = style.palette.accent; return { ...style, palette: { ...style.palette, bg: '#0a0a0a', fg: '#ffffff', muted: '#d6d6d6', panel: '#141414', accent: lum(acc) > 0.32 ? acc : '#ffffff' } }; }

async function renderLayer(layer, shot, ctx) {
  const { W, H, fps, dirs, assets, quality } = ctx;
  let { style } = ctx;
  const D = shot.dur;
  const r = toPx(layer.rect, W, H);
  const t0 = Date.now();
  const common = { rect: layer.rect, radius: layer.radius, opacity: layer.opacity };
  if (layer.engine === 'color') return { src: { type: 'color', color: layer.color, ...common }, engine: 'ffmpeg', ms: 0 };
  if (layer.engine === 'voice') {
    const a = assets.find((x) => x.id === layer.asset);
    if (!a) throw new Error(`voice asset ${layer.asset} not found`);
    return { src: { type: 'audio', src: a.path, in: layer.in || 0, audio: true, volume: layer.volume ?? 1 }, engine: 'ffmpeg', ms: 0 };
  }
  if (layer.engine === 'footage') {
    const a = assets.find((x) => x.id === layer.asset);
    if (!a) throw new Error(`asset ${layer.asset} not found`);
    const rect = layer.hidden ? [0, 0, 0.04, 0.04] : layer.rect;
    const isImage = a.kind === 'image';
    // stills that are not portrait float whole over a blurred fill instead of being cropped to death
    const fit = layer.fit || (isImage && a.width && a.height && a.width / a.height > 0.72 ? 'blur' : 'cover');
    return { src: { type: isImage ? 'image' : 'video', src: a.path, in: layer.in || 0, speed: layer.speed || 1, look: layer.look || null, zoom: layer.zoom || (isImage ? [1.0, 1.07] : null), focus: layer.focus, audio: !!layer.audio && !isImage, loop: true, rect, radius: layer.radius, fit, inset: 1 }, engine: 'ffmpeg', ms: 0 };
  }
  if (layer.engine === 'motion') {
    if (layer.scene && !layer.custom) throw new Error('the authored scene is not available');
    const alpha = !!layer.alpha;
    if (alpha) style = overFootage(ctx.style);
    const full = !layer.rect || layer.rect === 'full';
    const w = full || alpha ? W : r.w, h = full || alpha ? H : r.h;
    if (D < 1.3 && layer.props && layer.props.exit !== false) layer = { ...layer, props: { ...layer.props, exit: false } }; // a short slot has no time to animate out
    const spec = layer.custom ? { html: layer.custom.html, css: layer.custom.css, js: layer.custom.js, props: layer.props, style, allowUnsafe: true } : { template: layer.template, props: layer.props, style };
    const key = hash({ e: 'motion', t: layer.template, c: layer.custom || null, p: layer.props, s: style, D, w, h, fps, alpha, v: 2 });
    const base = path.join(dirs.layers, `m-${key}`);
    const done = alpha ? fs.existsSync(base + '_frames') && fs.readdirSync(base + '_frames').length >= Math.round(D * fps) : fs.existsSync(base + '.mp4');
    let lint = [];
    if (!done) {
      const res = await motionGate(async () => { await roomFor('motion'); return timed('motion.render', layer.custom ? { authored_scene: layer.scene, html: layer.custom.html, css: layer.custom.css, js: layer.custom.js, style: style.id, width: w, height: h, fps, duration: D } : { template: layer.template, props: layer.props, style: style.id, alpha, width: w, height: h, fps, duration: D }, () => renderMotion(spec, { width: w, height: h, fps, duration: D, outFile: base + '.mp4', alpha, onProgress: (f) => ctx.onProgress?.(f * 0.8) }), (x) => ({ file: x.file || x.framesDir, frames: x.frames, render_ms: x.renderMs, lint: x.lint })); });
      lint = res.lint || [];
      fs.writeFileSync(base + '.lint.json', JSON.stringify(lint));
    } else { try { lint = JSON.parse(fs.readFileSync(base + '.lint.json', 'utf8')); } catch {} }
    const src = alpha ? { type: 'frames', src: base + '_frames', fps } : { type: 'video', src: base + '.mp4', in: 0, ...common };
    return { src, engine: 'motion', ms: Date.now() - t0, lint, cached: done };
  }
  if (layer.engine === 'blender') {
    const B = await blender();
    if (!B?.renderBlender) throw new Error('Blender engine is not available');
    const out = path.join(dirs.layers, `b-${blenderKey(layer, D, r, ctx)}${layer.alpha ? '-a' : ''}.mp4`);
    const framesDir = out.replace(/\.mp4$/, '-frames');
    let info = null;
    if (layer.alpha && fs.existsSync(framesDir) && fs.readdirSync(framesDir).length >= Math.round(D * fps)) return { src: { type: 'frames', src: framesDir, fps, frameStart: 1, ...common }, engine: 'blender', ms: 0, cached: true };
    if (!fs.existsSync(out) || layer.alpha) info = await blenderGate(async () => {
      const room = await roomFor('blender');
      if (!room.ok) throw new Error(`not enough free memory for Blender right now (${room.snapshot.availMB} MB available)`);
      return timed('blender.render', { template: layer.template, props: layer.props, width: r.w, height: r.h, fps, duration: D, quality }, () => B.renderBlender(blenderSpec(layer, ctx), { width: r.w, height: r.h, fps, duration: D, outFile: out, quality, alpha: !!layer.alpha, keepFrames: !!layer.alpha, workDir: out.replace(/\.mp4$/, '-work'), onProgress: (f) => ctx.onProgress?.(f * 0.9) }), (x) => ({ file: x.file, frames: x.frames, engine: x.engine, render_ms: x.renderMs, frames_dir: x.framesDir }));
    });
    if (layer.alpha && info?.framesDir && fs.existsSync(info.framesDir)) {
      // normalise to 00000.png… so the compositor can read it like any other alpha sequence
      fs.rmSync(framesDir, { recursive: true, force: true }); fs.mkdirSync(framesDir, { recursive: true });
      fs.readdirSync(info.framesDir).filter((f) => f.endsWith('.png')).sort().forEach((f, i) => fs.copyFileSync(path.join(info.framesDir, f), path.join(framesDir, String(i).padStart(5, '0') + '.png')));
      return { src: { type: 'frames', src: framesDir, fps, ...common }, engine: 'blender', ms: Date.now() - t0, note: info?.engine || null };
    }
    return { src: { type: 'video', src: out, in: 0, ...common }, engine: 'blender', ms: Date.now() - t0, note: info?.engine || null, cached: !info };
  }
  if (layer.engine === 'fal') {
    const img = await falStill(layer, ctx);
    if (layer.motion) {
      const vid = path.join(dirs.layers, `v-${hash({ img: path.basename(img), m: layer.motion })}.mp4`);
      if (!fs.existsSync(vid)) await once('clip:' + vid, () => falGate(() => genVideo(img, layer.motion, vid, { duration: Math.max(4, Math.ceil(D)), onStatus: (s) => ctx.onProgress?.(s === 'IN_PROGRESS' ? 0.5 : 0.2) })));
      return { src: { type: 'video', src: vid, in: layer.in || 0, speed: layer.speed || 1, zoom: layer.zoom || null, focus: layer.focus, ...common }, engine: 'fal', ms: Date.now() - t0, note: 'generated video' };
    }
    return { src: { type: 'image', src: img, zoom: layer.zoom || [1.0, 1.1], ...common }, engine: 'fal', ms: Date.now() - t0, note: 'generated still' };
  }
  throw new Error(`unknown engine ${layer.engine}`);
}

/**
 * Work that should happen once before shots render in parallel:
 *  - the film's anchor image (subject-locked sequences edit it into new worlds)
 *  - every Blender shot in ONE warm process
 */
export async function prepare(shots, ctx) {
  const notes = [];
  const falLayers = shots.flatMap((s) => s.layers.filter((l) => l.engine === 'fal'));
  if (falLayers.some((l) => l.keep) && !ctx.shared.anchor) {
    const first = falLayers.find((l) => l.isAnchor) || falLayers.find((l) => !l.keep) || falLayers[0];
    try { ctx.shared.anchor = await falStill({ ...first, keep: false }, ctx); traceTool('anchor.set', { prompt: first.prompt || null, image: first.image || null }, { file: ctx.shared.anchor }); }
    catch (e) { notes.push(`anchor image failed: ${String(e.message).slice(0, 100)}`); }
  }
  const B = await blender();
  if (B?.renderBlenderBatch) {
    const jobs = [];
    for (const s of shots) for (const l of s.layers) if (l.engine === 'blender' && !l.alpha) {
      const r = toPx(l.rect, ctx.W, ctx.H); const out = path.join(ctx.dirs.layers, `b-${blenderKey(l, s.dur, r, ctx)}.mp4`);
      if (!fs.existsSync(out) && !jobs.some((j) => j.ctx.outFile === out)) jobs.push({ shot: s.id, spec: blenderSpec(l, ctx), ctx: { width: r.w, height: r.h, fps: ctx.fps, duration: s.dur, outFile: out, quality: ctx.quality, workDir: out.replace(/\.mp4$/, '-work') } });
    }
    if (jobs.length > 1) {
      const room = await roomFor('blender');
      if (room.ok) {
        const t0 = Date.now();
        try {
          const res = await blenderGate(() => B.renderBlenderBatch(jobs.map(({ spec, ctx: c }) => ({ spec, ctx: c })), { onProgress: (f, note, i) => ctx.onShotProgress?.(jobs[i]?.shot, f * 0.85) }));
          traceTool('blender.render_batch', { jobs: jobs.map((j) => ({ shot: j.shot, template: j.spec.template, props: j.spec.props, duration: j.ctx.duration })) }, { results: res.map((x, i) => (x?.error ? { shot: jobs[i].shot, error: String(x.error).slice(0, 200) } : { shot: jobs[i].shot, file: x.file, engine: x.engine, frames: x.frames })) }, Date.now() - t0);
          res.forEach((x, i) => { if (x?.error) notes.push(`${jobs[i].shot}: Blender failed (${String(x.error).slice(0, 80)})`); });
        } catch (e) { notes.push(`Blender batch failed: ${String(e.message).slice(0, 120)}`); }
      } else notes.push(`not enough free memory for Blender (${room.snapshot.availMB} MB): 3D shots use their 2D alternative`);
    }
  }
  return notes;
}

/**
 * Render a shot. ctx: { W, H, fps, dirs: { layers, shots, thumbs }, style, assets, quality, shared, onProgress(fraction) }
 * → { file, thumb, ms, perEngine, lint, notes[] }
 */
export async function renderShot(shot, ctx) {
  const t0 = Date.now();
  const notes = []; const lint = []; const perEngine = {};
  const sources = await Promise.all(shot.layers.map(async (layer) => {
    try {
      const res = await renderLayer(layer, shot, ctx);
      perEngine[res.engine] = (perEngine[res.engine] || 0) + res.ms;
      for (const l of res.lint || []) lint.push({ ...l, layer: layer.template });
      return res.src;
    } catch (e) {
      // a specialised engine failed (or the budget refused it): use the director's declared alternative
      if ((layer.engine === 'blender' || layer.engine === 'fal' || (layer.engine === 'motion' && layer.scene)) && layer.alt) {
        notes.push(`${layer.engine} unavailable (${String(e.message).slice(0, 110)}); used the 2D alternative`);
        try { const res = await renderLayer({ engine: 'motion', role: layer.role, template: layer.alt.template, props: layer.alt.props, rect: layer.rect, alpha: !!layer.alpha || layer.role === 'overlay' }, shot, ctx); return res.src; } catch (e2) { notes.push(`alternative failed too: ${String(e2.message).slice(0, 80)}`); }
      } else notes.push(`${layer.engine}${layer.template ? ':' + layer.template : ''} failed: ${String(e.message).slice(0, 110)}`);
      return layer.role === 'base' ? { type: 'color', color: ctx.style.palette.bg } : null;
    }
  }));
  const layers = sources.filter(Boolean);
  const key = hash({ layers, D: shot.dur, fo: shot.fadeOut, W: ctx.W, H: ctx.H, fps: ctx.fps, v: 3 });
  const file = path.join(ensureDir(ctx.dirs.shots), `${shot.id}-${key}.mov`);
  ctx.onProgress?.(0.85);
  if (!fs.existsSync(file)) await heavy(() => timed('ffmpeg.compose', { shot: shot.id, duration: shot.dur, transition: shot.transition, layers: layers.map((l) => ({ type: l.type, src: l.src ? path.basename(String(l.src)) : l.color, rect: l.rect || 'full', look: l.look || undefined, zoom: l.zoom || undefined, speed: l.speed && l.speed !== 1 ? l.speed : undefined, fit: l.fit || undefined, audio: l.audio || undefined })) }, () => composeShot({ layers, transition: null, fadeOut: shot.fadeOut }, { width: ctx.W, height: ctx.H, fps: ctx.fps, duration: shot.dur, outFile: file, workDir: ctx.dirs.layers }), (x) => ({ file: x.file, frames: x.frames, ms: x.ms })));
  const thumb = path.join(ensureDir(ctx.dirs.thumbs), `${shot.id}-${key}.jpg`);
  if (!fs.existsSync(thumb)) await extractFrame(file, Math.min(shot.dur * 0.55, shot.dur - 0.05), thumb, { width: 240 }).catch(() => null);
  ctx.onProgress?.(1);
  return { file, thumb, ms: Date.now() - t0, perEngine, lint, notes };
}

/** Decide where the soundtrack comes from. Returns { file, start, source } or null. */
export async function resolveMusic({ assets, plan, ref, sound, intake, dirs, falOn, duration, onNote }) {
  const user = assets.find((a) => a.kind === 'audio' && a.role !== 'voiceover');
  if (user) return { file: user.path, start: 0, source: 'your track' };
  // a named song: take the sound from the edit we are mirroring, or failing that from another post carrying the track
  const carrier = intake?.song ? [ref?.songMatch ? ref : null, sound].find((r) => r?.file && fs.existsSync(r.file)) : null;
  if (carrier) {
    const out = path.join(ensureDir(dirs.audio), `ref-${carrier.id}.m4a`);
    if (!fs.existsSync(out)) await ffmpeg(['-i', carrier.file, '-vn', '-c:a', 'aac', '-b:a', '192k', out]).catch(() => null);
    if (fs.existsSync(out)) return { file: out, start: 0, source: `“${intake.song}”, from @${carrier.creator}'s post` };
  }
  if (plan.music?.needed && falOn) {
    const secs = Math.ceil(duration) + 2;
    const out = path.join(ensureDir(dirs.audio), `music-${hash(plan.music.prompt + secs)}.mp3`);
    try { if (!fs.existsSync(out)) { onNote?.('composing a track'); await falGate(() => genMusic(plan.music.prompt, out, { seconds: secs })); } return { file: out, start: 0, source: 'a generated track', prompt: plan.music.prompt }; }
    catch (e) { onNote?.(`no generated music (${String(e.message).slice(0, 90)})`); }
  }
  return null;
}

export async function beatsFor(file) { try { return await detectBeats(file); } catch { return null; } }

/** Assemble rendered shots into a numbered version; the transition master decides every join. */
export async function assembleVersion({ shots, files, music, outFile, fps = 30, type = 'launch', voiceLed = false, finish = 'none' }) {
  const durations = shots.map((s) => s.dur);
  const duration = round(durations.reduce((a, b) => a + b, 0), 3);
  const hasVoice = shots.some((s) => s.layers.some((l) => l.audio || l.engine === 'voice'));
  const transitions = chooseTransitions(shots, { type, voiceLed: voiceLed || hasVoice });
  shots.forEach((s, i) => { if (i > 0) s.transition = transitions[i - 1]; });
  const blended = transitions.some((t) => t !== 'cut') || finish !== 'none';
  return timed('editor.assemble', { shots: files.map((f) => path.basename(f)), transitions, finish, music: music ? { source: music.source, file: path.basename(music.file) } : null, duration, duck_music_under_voice: hasVoice },
    async () => {
      const m = music ? { file: music.file, start: music.start || 0 } : null;
      if (!blended) return assemble({ shots: files, music: m, outFile, duration, hasVoice });
      try { return await assembleWithTransitions({ files, durations, transitions, music: m, outFile, hasVoice, fps, finish }); }
      catch (e) {
        traceTool('editor.assemble_retry', { reason: String(e.message).slice(0, 200) }, { fallback: 'transitions without the finishing pass, then clean cuts' });
        try { return await assembleWithTransitions({ files, durations, transitions, music: m, outFile, hasVoice, fps, finish: 'none' }); }
        catch { shots.forEach((s) => { s.transition = 'cut'; }); return assemble({ shots: files, music: m, outFile, duration, hasVoice }); }
      }
    },
    (x) => ({ file: x.file, duration: x.duration, width: x.width, height: x.height, has_audio: x.hasAudio, bytes: x.size }));
}

export { resolveStyle, probe };
