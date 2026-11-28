// Shot compositor + final assembly.
// A shot is a stack of layers (bottom → top). Each layer was produced by some engine
// (footage, a look, Blender, motion graphics with alpha, fal) — FFmpeg is where they meet.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg, probe } from './core.js';
import { run, ensureDir, round } from '../../server/util.js';

let looksMod = null;
async function looks() {
  if (looksMod === null) { try { looksMod = await import('./looks.js'); } catch { looksMod = false; } }
  return looksMod || null;
}
export async function listLooks() { const m = await looks(); return m?.listLooks ? m.listLooks() : []; }
export async function defaultTreatmentOrder() { const m = await looks(); return m?.DEFAULT_TREATMENT_ORDER || []; }

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

export const RECTS = {
  full: [0, 0, 1, 1],
  top: [0, 0, 1, 0.46],
  bottom: [0, 0.46, 1, 0.54],
  card: [0.08, 0.15, 0.84, 0.48],
  pip: [0.6, 0.6, 0.34, 0.26],
};
/** Normalised rect (or preset name) → even pixel rect. */
export function toPx(rect, W, H) {
  const r = typeof rect === 'string' ? RECTS[rect] || RECTS.full : rect || RECTS.full;
  return { x: Math.round(r[0] * W), y: Math.round(r[1] * H), w: even(r[2] * W), h: even(r[3] * H) };
}
/** n cells in a cols-wide grid with gutters, inside an area — used for the "all variants" outro. */
export function gridRects(n, cols, { area = [0.06, 0.2, 0.88, 0.56], gap = 0.012 } = {}) {
  const rows = Math.ceil(n / cols); const [ax, ay, aw, ah] = area;
  const cw = (aw - gap * (cols - 1)) / cols, ch = (ah - gap * (rows - 1)) / rows;
  return Array.from({ length: n }, (_, i) => [ax + (i % cols) * (cw + gap), ay + Math.floor(i / cols) * (ch + gap), cw, ch]);
}

async function roundedMask(w, h, radius, dir) {
  const f = path.join(ensureDir(dir), `mask-${w}x${h}-${radius}.png`);
  if (!fs.existsSync(f)) await run('magick', ['-size', `${w}x${h}`, 'xc:black', '-fill', 'white', '-draw', `roundrectangle 0,0,${w - 1},${h - 1},${radius},${radius}`, f]);
  return f;
}

/**
 * composeShot({ layers, transition }, { width, height, fps, duration, outFile, workDir })
 * layer: { type: 'video'|'image'|'frames'|'color', src, in=0, speed=1, loop=false, rect='full'|[x,y,w,h], fit='cover'|'contain',
 *          look, lookOpts, zoom:[from,to], focus:[fx,fy], opacity=1, radius=0, audio=false, volume=1, color }
 * → { file, frames, duration, ms }
 */
export async function composeShot(shot, ctx) {
  const { width: W, height: H, fps, duration: D, outFile } = ctx;
  const frames = Math.max(1, Math.round(D * fps));
  const workDir = ensureDir(ctx.workDir || path.dirname(outFile));
  const t0 = Date.now();
  const L = await looks();
  const inputs = []; // arrays of args
  const fc = [];
  const add = (args) => { inputs.push(args); return inputs.length - 1; };
  fc.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${D.toFixed(3)},format=yuv420p[b0]`);
  let cur = 'b0', n = 0, audioLabel = null;

  for (const layer of shot.layers || []) {
    // sound-only layer (a voiceover): contributes the shot's audio, no picture
    if (layer.type === 'audio') {
      const am = await probe(layer.src).catch(() => null);
      if (!audioLabel && am?.hasAudio && (layer.in || 0) < am.duration - 0.05) {
        const ai = add(['-ss', (layer.in || 0).toFixed(3), '-t', (D + 0.25).toFixed(3), '-i', layer.src]);
        fc.push(`[${ai}:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,apad,atrim=duration=${D.toFixed(3)},volume=${layer.volume ?? 1}[aout]`);
        audioLabel = 'aout';
      }
      continue;
    }
    const r = toPx(layer.rect, W, H);
    const full = r.x === 0 && r.y === 0 && r.w === W && r.h === H;
    let label = `l${n}`; let chain = ''; let idx = -1;
    const speed = layer.speed && layer.speed > 0 ? layer.speed : 1;
    if (layer.type === 'color') {
      fc.push(`color=c=${String(layer.color || '#000000').replace('#', '0x')}:s=${r.w}x${r.h}:r=${fps}:d=${D.toFixed(3)},format=yuva420p${layer.opacity != null && layer.opacity < 1 ? `,colorchannelmixer=aa=${layer.opacity}` : ''}[${label}]`);
    } else if (layer.type === 'frames') {
      idx = add(['-framerate', String(layer.fps || fps), '-start_number', '0', '-i', path.join(layer.src, '%05d.png')]);
      chain = `[${idx}:v]fps=${fps}:start_time=0,format=rgba${full ? '' : `,scale=${r.w}:${r.h}:flags=lanczos`}`;
      if (layer.opacity != null && layer.opacity < 1) chain += `,colorchannelmixer=aa=${layer.opacity}`;
      fc.push(`${chain}[${label}]`);
    } else {
      const isImage = layer.type === 'image';
      const need = D * speed + 0.25;
      if (isImage) idx = add(['-loop', '1', '-framerate', String(fps), '-t', (D + 0.2).toFixed(3), '-i', layer.src]);
      else {
        const meta = await probe(layer.src).catch(() => null);
        const start = Math.max(0, Math.min(layer.in || 0, Math.max(0, (meta?.duration || need) - 0.2)));
        const short = meta && meta.duration - start < need - 0.05;
        idx = add([...(short || layer.loop ? ['-stream_loop', '-1'] : []), '-ss', start.toFixed(3), '-t', need.toFixed(3), '-i', layer.src]);
        if (layer.audio && meta?.hasAudio && !audioLabel) {
          let at = `[${idx}:a]`; let af = [];
          if (speed !== 1) { let s = speed; while (s > 2) { af.push('atempo=2'); s /= 2; } while (s < 0.5) { af.push('atempo=0.5'); s *= 2; } af.push(`atempo=${s.toFixed(4)}`); }
          af.push('aresample=48000', 'aformat=sample_fmts=s16:channel_layouts=stereo', 'apad', `atrim=duration=${D.toFixed(3)}`, `volume=${layer.volume ?? 1}`);
          fc.push(`${at}${af.join(',')}[aout]`); audioLabel = 'aout';
        }
      }
      const parts = [];
      // pin the first decoded frame to t=0: otherwise a late first frame lets the black base show through at the cut
      if (!isImage) parts.push(speed !== 1 ? `setpts=(PTS-STARTPTS)/${speed}` : 'setpts=PTS-STARTPTS');
      parts.push(`fps=${fps}:start_time=0`);
      const [fx, fy] = layer.focus || [0.5, 0.4];
      let blurHead = null;
      if (layer.fit === 'blur') {
        // whole image visible, floating over a blurred, darkened copy of itself that fills the frame
        const inset = layer.inset ?? 0.9;
        fc.push(`[${idx}:v]${isImage ? '' : 'setpts=PTS-STARTPTS,'}fps=${fps}:start_time=0,split[bs${n}][fs${n}]`);
        fc.push(`[bs${n}]scale=${r.w}:${r.h}:force_original_aspect_ratio=increase:flags=bilinear,crop=${r.w}:${r.h},gblur=sigma=34,eq=brightness=-0.16:saturation=1.15[bb${n}]`);
        fc.push(`[fs${n}]scale=${even(r.w * inset)}:${even(r.h * inset)}:force_original_aspect_ratio=decrease:flags=lanczos[ff${n}]`);
        fc.push(`[bb${n}][ff${n}]overlay=(W-w)/2:(H-h)/2[bl${n}]`);
        blurHead = `[bl${n}]`;
        parts.length = 0;
      } else if (layer.fit === 'contain') parts.push(`scale=${r.w}:${r.h}:force_original_aspect_ratio=decrease:flags=lanczos`, `pad=${r.w}:${r.h}:(ow-iw)/2:(oh-ih)/2:color=black`);
      else parts.push(`scale=${r.w}:${r.h}:force_original_aspect_ratio=increase:flags=lanczos`, `crop=${r.w}:${r.h}:(iw-ow)*${fx}:(ih-oh)*${fy}`);
      const zoom = layer.zoom || (isImage ? [1.0, 1.09] : null);
      if (zoom && (zoom[0] !== 1 || zoom[1] !== 1)) {
        const z = `(${zoom[0]}+(${zoom[1] - zoom[0]})*min(1\\,t/${D.toFixed(3)}))`;
        // ease-out on punches (fast attack) when the move is large and the shot is short
        const ze = Math.abs(zoom[1] - zoom[0]) > 0.12 ? `(${zoom[0]}+(${zoom[1] - zoom[0]})*(1-pow(1-min(1\\,t/${Math.min(D, 0.45).toFixed(3)})\\,3)))` : z;
        parts.push(`scale=w='trunc(${r.w}*${ze}/2)*2':h='trunc(${r.h}*${ze}/2)*2':eval=frame:flags=bilinear`, `crop=${r.w}:${r.h}:(iw-ow)*${fx}:(ih-oh)*${fy}`);
      }
      parts.push('setsar=1');
      let head = `${blurHead || `[${idx}:v]`}${parts.join(',')}`;
      if (layer.look && L?.lookGraph) {
        try {
          const g = L.lookGraph(layer.look, { w: r.w, h: r.h, fps, intensity: 1, ...(layer.lookOpts || {}) });
          const first = inputs.length;
          for (const extra of g.inputs || []) add(['-i', extra]);
          fc.push(`${head}[pre${n}]`);
          fc.push(g.graph(`pre${n}`, `lk${n}`, first));
          head = `[lk${n}]null`;
        } catch (e) { /* unknown look → ungraded footage */ }
      }
      let tail = `,trim=duration=${D.toFixed(3)},setpts=PTS-STARTPTS`;
      const needsAlpha = (layer.opacity != null && layer.opacity < 1) || layer.radius > 0;
      if (needsAlpha) tail += ',format=yuva420p';
      if (layer.opacity != null && layer.opacity < 1) tail += `,colorchannelmixer=aa=${layer.opacity}`;
      if (layer.radius > 0) {
        const mask = await roundedMask(r.w, r.h, Math.round(layer.radius), path.join(workDir, 'masks'));
        const mi = add(['-loop', '1', '-framerate', String(fps), '-t', (D + 0.2).toFixed(3), '-i', mask]);
        fc.push(`${head}${tail}[rm${n}]`);
        fc.push(`[${mi}:v]format=gray,trim=duration=${D.toFixed(3)}[mk${n}]`);
        fc.push(`[rm${n}][mk${n}]alphamerge[${label}]`);
      } else fc.push(`${head}${tail}[${label}]`);
    }
    const next = `b${n + 1}`;
    fc.push(`[${cur}][${label}]overlay=x=${r.x}:y=${r.y}:format=auto:eof_action=pass[${next}]`);
    cur = next; n++;
  }
  const fin = [];
  if (shot.transition === 'punch') {
    // the whole frame lands from a zoom on the cut — the "hit" of a beat edit
    const z = `(1+0.2*pow(max(0\\,1-t/0.24)\\,2))`;
    fin.push(`scale=w='trunc(${W}*${z}/2)*2':h='trunc(${H}*${z}/2)*2':eval=frame:flags=bilinear`, `crop=${W}:${H}`, `eq=brightness='0.14*max(0\\,1-t/0.1)':eval=frame`);
  } else if (shot.transition === 'glitch') {
    fin.push(`rgbashift=rh=16:bh=-16:gv=7:enable='lt(t,0.13)'`, `eq=brightness=0.2:contrast=1.25:enable='lt(t,0.066)'`, `noise=alls=28:allf=t:enable='lt(t,0.1)'`);
  } else if (shot.transition === 'whip') {
    fin.push(`gblur=sigma=46:sigmaV=1:enable='lt(t,0.1)'`, `gblur=sigma=16:sigmaV=1:enable='between(t,0.1,0.166)'`);
  }
  if (shot.transition === 'flash') fin.push(`fade=t=in:st=0:d=0.14:color=white`);
  else if (shot.transition === 'fade') fin.push(`fade=t=in:st=0:d=0.22:color=black`);
  else if (shot.transition === 'dip') fin.push(`fade=t=in:st=0:d=0.1:color=black`);
  if (shot.fadeOut) fin.push(`fade=t=out:st=${Math.max(0, D - 0.3).toFixed(3)}:d=0.3:color=black`);
  fin.push(`trim=duration=${D.toFixed(3)}`, 'setpts=PTS-STARTPTS', 'format=yuv420p');
  fc.push(`[${cur}]${fin.join(',')}[vout]`);
  const args = [];
  for (const a of inputs) args.push(...a);
  if (!audioLabel) { args.push('-f', 'lavfi', '-t', D.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo'); }
  args.push('-filter_complex', fc.join(';'), '-map', '[vout]', '-map', audioLabel ? `[${audioLabel}]` : `${inputs.length}:a`,
    '-frames:v', String(frames), '-r', String(fps), '-c:v', 'libx264', '-preset', ctx.preset || 'veryfast', '-crf', String(ctx.crf || 17), '-pix_fmt', 'yuv420p',
    '-g', String(fps), '-bf', '0', '-video_track_timescale', '15360', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', '-t', D.toFixed(3), outFile);
  ensureDir(path.dirname(outFile));
  await ffmpeg(args, { signal: ctx.signal });
  return { file: outFile, frames, duration: round(frames / fps), ms: Date.now() - t0 };
}

/**
 * assemble({ shots: [file…], music?: { file, start=0, volume=0.8, duck=true }, sfx?: [{ file, at, volume }], outFile, duration })
 * Video is stream-copied (shots share encoder settings); audio is mixed and encoded once.
 */
export async function assemble({ shots, music, sfx = [], outFile, duration, hasVoice = false, signal }) {
  const t0 = Date.now();
  const dir = ensureDir(path.dirname(outFile));
  const list = path.join(dir, path.basename(outFile, path.extname(outFile)) + '.concat.txt');
  fs.writeFileSync(list, shots.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const args = ['-f', 'concat', '-safe', '0', '-i', list];
  const fc = []; let mix = ['[0:a]']; let i = 1;
  if (music?.file && fs.existsSync(music.file)) {
    args.push('-stream_loop', '-1', '-ss', String(music.start || 0), '-i', music.file);
    const vol = music.volume ?? (hasVoice ? 0.32 : 0.9);
    const fo = Math.max(0, (duration || 10) - 0.8);
    fc.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${(duration || 600).toFixed(3)},volume=${vol},afade=t=in:d=0.25,afade=t=out:st=${fo.toFixed(3)}:d=0.8[mus]`);
    if (hasVoice && music.duck !== false) { fc.push(`[0:a]asplit=2[vox][key]`); fc.push(`[mus][key]sidechaincompress=threshold=0.035:ratio=9:attack=15:release=320[duck]`); mix = ['[vox]', '[duck]']; }
    else mix.push('[mus]');
    i++;
  }
  for (const s of sfx) {
    if (!s.file || !fs.existsSync(s.file)) continue;
    args.push('-i', s.file);
    fc.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${s.volume ?? 0.7},adelay=${Math.round(s.at * 1000)}:all=1[sfx${i}]`);
    mix.push(`[sfx${i}]`); i++;
  }
  if (mix.length > 1) fc.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=first:dropout_transition=0,alimiter=limit=0.94[aout]`);
  else fc.push(`[0:a]alimiter=limit=0.94[aout]`);
  const common = ['-filter_complex', fc.join(';'), '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', ...(duration ? ['-t', duration.toFixed(3)] : [])];
  try { await ffmpeg([...args, ...common, '-c:v', 'copy', outFile], { signal }); }
  catch { await ffmpeg([...args, ...common, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', outFile], { signal }); }
  const meta = await probe(outFile);
  return { file: outFile, duration: meta.duration, width: meta.width, height: meta.height, fps: meta.fps, hasAudio: meta.hasAudio, size: meta.size, ms: Date.now() - t0 };
}
