// Producer + editor — turns a shot's layer stack into pixels.
// Each layer goes to the engine it was assigned (footage/looks → FFmpeg, 2D → the motion stage,
// 3D → Blender, invented imagery → fal). Layers and shots are cached by content hash, so a
// revision re-renders only what actually changed.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, hash, round, createGate, heavy, run } from './util.js';
import { composeShot, assemble, toPx } from '../engines/ffmpeg/compose.js';
import { extractFrame, detectBeats, ffmpeg, probe } from '../engines/ffmpeg/core.js';
import { renderMotion, resolveStyle } from '../engines/motion/index.js';
import { genImage, genVideo, genMusic } from './fal.js';
import { roomFor } from './governor.js';

const motionGate = createGate(Number(process.env.CUT36_MOTION_PARALLEL || 2));
const blenderGate = createGate(1);
const falGate = createGate(Number(process.env.CUT36_FAL_PARALLEL || 2)); // the key's concurrent-request limit

let blenderMod = null;
async function blender() { if (blenderMod === null) { try { blenderMod = await import('../engines/blender/index.js'); } catch { blenderMod = false; } } return blenderMod || null; }

export const PRIMARY = { footage: 'ffmpeg', color: 'ffmpeg', motion: 'motion', blender: 'blender', fal: 'fal' };
export function shotEngines(shot) {
  const engines = [...new Set(shot.layers.filter((l) => !l.hidden && l.role !== 'bg').map((l) => PRIMARY[l.engine]))];
  const base = shot.layers.find((l) => l.role === 'base') || shot.layers.find((l) => l.role !== 'bg') || shot.layers[0];
  // a shot is "about" its most specialised tool: 3D or generated imagery outranks the footage it sits on
  const primary = engines.includes('blender') ? 'blender' : engines.includes('fal') ? 'fal' : PRIMARY[base.engine] === 'ffmpeg' && base.look ? 'ffmpeg' : PRIMARY[base.engine];
  return { engines, primary };
}

/** Render one layer to a compositor source. Returns { src: {type, …}, engine, ms, lint?, note? }. */
async function renderLayer(layer, shot, ctx) {
  const { W, H, fps, dirs, style, assets, quality } = ctx;
  const D = shot.dur;
  const r = toPx(layer.rect, W, H);
  const t0 = Date.now();
  const common = { rect: layer.rect, radius: layer.radius, opacity: layer.opacity };
  if (layer.engine === 'color') return { src: { type: 'color', color: layer.color, ...common }, engine: 'ffmpeg', ms: 0 };
  if (layer.engine === 'footage') {
    const a = assets.find((x) => x.id === layer.asset);
    if (!a) throw new Error(`asset ${layer.asset} not found`);
    const rect = layer.hidden ? [0, 0, 0.04, 0.04] : layer.rect;
    return { src: { type: a.kind === 'image' ? 'image' : 'video', src: a.path, in: layer.in || 0, speed: layer.speed || 1, look: layer.look || null, zoom: layer.zoom || null, focus: layer.focus, audio: !!layer.audio, loop: true, rect, radius: layer.radius }, engine: 'ffmpeg', ms: 0 };
  }
  if (layer.engine === 'motion') {
    const alpha = !!layer.alpha;
    const full = !layer.rect || layer.rect === 'full';
    const w = full || alpha ? W : r.w, h = full || alpha ? H : r.h;
    const key = hash({ e: 'motion', t: layer.template, p: layer.props, s: style, D, w, h, fps, alpha });
    const base = path.join(dirs.layers, `m-${key}`);
    const done = alpha ? fs.existsSync(base + '_frames') && fs.readdirSync(base + '_frames').length >= Math.round(D * fps) : fs.existsSync(base + '.mp4');
    let lint = [];
    if (!done) {
      const res = await motionGate(async () => { await roomFor('motion'); return renderMotion({ template: layer.template, props: layer.props, style }, { width: w, height: h, fps, duration: D, outFile: base + '.mp4', alpha, onProgress: (f) => ctx.onProgress?.(f * 0.8) }); });
      lint = res.lint || [];
      fs.writeFileSync(base + '.lint.json', JSON.stringify(lint));
    } else { try { lint = JSON.parse(fs.readFileSync(base + '.lint.json', 'utf8')); } catch {} }
    const src = alpha ? { type: 'frames', src: base + '_frames', fps, ...(full ? {} : {}) } : { type: 'video', src: base + '.mp4', in: 0, ...common };
    return { src, engine: 'motion', ms: Date.now() - t0, lint, cached: done };
  }
  if (layer.engine === 'blender') {
    const B = await blender();
    if (!B?.renderBlender) throw new Error('Blender engine is not available');
    const key = hash({ e: 'blender', t: layer.template, p: layer.props, D, w: r.w, h: r.h, fps, quality });
    const out = path.join(dirs.layers, `b-${key}.mp4`);
    let info = null;
    if (!fs.existsSync(out)) info = await blenderGate(async () => {
      const room = await roomFor('blender');
      if (!room.ok) throw new Error(`not enough free memory for Blender right now (${room.snapshot.availMB} MB available)`);
      return B.renderBlender({ template: layer.template, props: { palette: style.palette, ...layer.props } }, { width: r.w, height: r.h, fps, duration: D, outFile: out, quality, workDir: path.join(dirs.layers, `b-${key}-work`), onProgress: (f) => ctx.onProgress?.(f * 0.9) });
    });
    return { src: { type: 'video', src: out, in: 0, ...common }, engine: 'blender', ms: Date.now() - t0, note: info?.engine || null, cached: !info };
  }
  if (layer.engine === 'fal') {
    const key = hash({ e: 'fal', p: layer.prompt, m: layer.motion });
    const img = path.join(dirs.layers, `f-${key}.jpg`);
    if (!fs.existsSync(img)) await falGate(() => genImage(`${layer.prompt}. Vertical 9:16 composition, cinematic, no text, no watermark.`, img, { size: { width: 720, height: 1280 } }));
    if (layer.motion) {
      const vid = path.join(dirs.layers, `f-${key}.mp4`);
      if (!fs.existsSync(vid)) await falGate(() => genVideo(img, layer.motion, vid, { duration: Math.max(4, Math.ceil(D)), onStatus: (s) => ctx.onProgress?.(s === 'IN_PROGRESS' ? 0.5 : 0.2) }));
      return { src: { type: 'video', src: vid, in: 0, ...common }, engine: 'fal', ms: Date.now() - t0, note: 'generated video' };
    }
    return { src: { type: 'image', src: img, zoom: [1.0, 1.1], ...common }, engine: 'fal', ms: Date.now() - t0, note: 'generated still' };
  }
  throw new Error(`unknown engine ${layer.engine}`);
}

/**
 * Render a shot. ctx: { W, H, fps, dirs: { layers, shots, thumbs }, style, assets, quality, onProgress(fraction), onNote(text) }
 * → { file, thumb, ms, engines, lint, notes[] }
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
      // a specialised engine failed: use the director's declared alternative rather than dropping the shot
      if ((layer.engine === 'blender' || layer.engine === 'fal') && layer.alt) {
        notes.push(`${layer.engine} failed (${String(e.message).slice(0, 90)}); used the 2D alternative`);
        try { const res = await renderLayer({ engine: 'motion', role: layer.role, template: layer.alt.template, props: layer.alt.props, rect: layer.rect }, shot, ctx); return res.src; } catch (e2) { notes.push(`alternative failed too: ${String(e2.message).slice(0, 80)}`); }
      } else notes.push(`${layer.engine}${layer.template ? ':' + layer.template : ''} failed: ${String(e.message).slice(0, 110)}`);
      return layer.role === 'base' ? { type: 'color', color: ctx.style.palette.bg } : null;
    }
  }));
  const layers = sources.filter(Boolean);
  const key = hash({ layers, D: shot.dur, tr: shot.transition, fo: shot.fadeOut, W: ctx.W, H: ctx.H, fps: ctx.fps });
  const file = path.join(ensureDir(ctx.dirs.shots), `${shot.id}-${key}.mov`);
  ctx.onProgress?.(0.85);
  if (!fs.existsSync(file)) await heavy(() => composeShot({ layers, transition: shot.transition, fadeOut: shot.fadeOut }, { width: ctx.W, height: ctx.H, fps: ctx.fps, duration: shot.dur, outFile: file, workDir: ctx.dirs.layers }));
  const thumb = path.join(ensureDir(ctx.dirs.thumbs), `${shot.id}-${key}.jpg`);
  if (!fs.existsSync(thumb)) await extractFrame(file, Math.min(shot.dur * 0.55, shot.dur - 0.05), thumb, { width: 240 }).catch(() => null);
  ctx.onProgress?.(1);
  return { file, thumb, ms: Date.now() - t0, perEngine, lint, notes };
}

/** Decide where the soundtrack comes from. Returns { file, start, source } or null. */
export async function resolveMusic({ assets, plan, ref, sound, intake, dirs, falOn, duration, onNote }) {
  const user = assets.find((a) => a.kind === 'audio');
  if (user) return { file: user.path, start: 0, source: 'your track' };
  // a named song: take the sound from the edit we are mirroring, or failing that from another post carrying the track
  const carrier = intake?.song ? [ref?.songMatch ? ref : null, sound].find((r) => r?.file && fs.existsSync(r.file)) : null;
  if (carrier) {
    const out = path.join(ensureDir(dirs.audio), `ref-${carrier.id}.m4a`);
    if (!fs.existsSync(out)) await ffmpeg(['-i', carrier.file, '-vn', '-c:a', 'aac', '-b:a', '192k', out]).catch(() => null);
    if (fs.existsSync(out)) return { file: out, start: 0, source: `“${intake.song}”, from @${carrier.creator}'s post` };
  }
  if (plan.music?.needed && falOn) {
    const out = path.join(ensureDir(dirs.audio), `music-${hash(plan.music.prompt + Math.ceil(duration))}.mp3`);
    try { if (!fs.existsSync(out)) { onNote?.('composing a track'); await falGate(() => genMusic(plan.music.prompt, out, { seconds: Math.ceil(duration) + 2 })); } return { file: out, start: 0, source: 'a generated track' }; }
    catch (e) { onNote?.(`music generation failed: ${String(e.message).slice(0, 80)}`); }
  }
  return null;
}

export async function beatsFor(file) { try { return await detectBeats(file); } catch { return null; } }

/** Assemble rendered shots into a numbered version. */
export async function assembleVersion({ shots, files, music, outFile }) {
  const duration = round(shots.reduce((a, s) => a + s.dur, 0), 3);
  const hasVoice = shots.some((s) => s.layers.some((l) => l.audio));
  return assemble({ shots: files, music: music ? { file: music.file, start: music.start || 0 } : null, outFile, duration, hasVoice });
}

export { resolveStyle, probe };
