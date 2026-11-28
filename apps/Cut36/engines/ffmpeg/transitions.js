// Transition master — how one shot becomes the next.
//
// A cut is a decision, not a default. This module (1) chooses the join for every boundary from what
// is on either side of it, and (2) assembles the film with real two-clip transitions. Each blended
// boundary borrows half its length from the tail of the outgoing shot and half from the head of the
// incoming one (cloned handles), so every shot still starts where the timeline says and the audio —
// which is joined separately, sample-accurately — never drifts.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg, probe } from './core.js';
import { ensureDir } from '../../server/util.js';

/** name → ffmpeg xfade transition + default duration (seconds) */
export const TRANSITIONS = {
  cut: null,
  dissolve: { xfade: 'fade', d: 0.36 },        // two worlds melting into each other
  quick: { xfade: 'fade', d: 0.12 },           // a softened cut: hides a seam without reading as a dissolve
  whip: { xfade: 'hblur', d: 0.2 },            // a whip-pan: horizontal motion blur across the join
  zoom: { xfade: 'zoomin', d: 0.24 },          // push through into the next shot
  flash: { xfade: 'fadewhite', d: 0.18 },      // a hit on a strong beat (use sparingly)
  dip: { xfade: 'fadeblack', d: 0.5 },         // a breath: chapter change
  slide: { xfade: 'smoothleft', d: 0.3 },
  wipe: { xfade: 'smoothup', d: 0.3 },
  iris: { xfade: 'circleopen', d: 0.34 },
  pixel: { xfade: 'pixelize', d: 0.22 },
};

const baseOf = (s) => s.layers.find((l) => l.role === 'base') || s.layers.find((l) => l.role !== 'bg' && l.engine !== 'voice') || s.layers[0];
const kindOf = (s) => { const b = baseOf(s); if (!b) return 'other'; if (b.engine === 'footage') return `take:${b.asset}`; if (b.engine === 'fal') return `clip:${b.clipId || b.prompt?.slice(0, 20)}`; if (b.engine === 'motion') return b.scene ? `scene:${b.scene}` : `card:${b.template}`; if (b.engine === 'blender') return `3d:${b.template}`; return 'other'; };

/**
 * Choose a transition for every boundary. Returns one name per boundary (length shots.length - 1).
 * Rules of thumb an editor would use:
 *  - the same take continuing (contiguous in the source) → a clean cut: it is already one piece of film
 *  - someone speaking to camera → cuts only (jump cuts are the language), never a blend over a word
 *  - a different picture arriving → a motivated move (whip / zoom / dissolve), varied, never the same twice running
 *  - a title card or the end card → dissolve in; nothing slams from footage into a flat card
 *  - a flash is a punctuation mark: at most two in a film, only on long-to-short accelerations
 */
export function chooseTransitions(shots, { type = 'launch', voiceLed = false } = {}) {
  const out = []; let flashes = 0; let last = null;
  const cycle = ['whip', 'zoom', 'dissolve', 'slide'];
  let k = 0;
  for (let i = 0; i < shots.length - 1; i++) {
    const a = shots[i], b = shots[i + 1]; const ka = kindOf(a), kb = kindOf(b); const ba = baseOf(a), bb = baseOf(b);
    // two windows of one continuous render: the picture already flows across the join
    if (a.continuous && b.continuous) { out.push('cut'); last = 'cut'; continue; }
    let t = 'cut';
    const contiguous = ba?.engine === 'footage' && bb?.engine === 'footage' && ba.asset === bb.asset && Math.abs((bb.in || 0) - ((ba.in || 0) + a.dur * (ba.speed || 1))) < 0.09;
    const toCard = kb.startsWith('card:') || kb.startsWith('scene:');
    const fromCard = ka.startsWith('card:') || ka.startsWith('scene:');
    if (b.beat === 'end-card') t = 'dissolve';
    else if (contiguous) t = 'cut';
    else if (voiceLed && ka.startsWith('take:') && kb.startsWith('take:')) t = 'cut';
    else if (toCard || fromCard) t = voiceLed ? 'quick' : 'dissolve';
    else if (ka === kb) t = b.dur < 0.7 ? 'cut' : 'quick';                       // same clip, different moment: a jump cut, lightly softened
    else if (voiceLed) t = 'quick';
    else if (b.dur < 0.6) t = 'cut';                                             // flashes are cuts by nature
    else if (a.dur >= 1.6 && b.dur < 1.1 && flashes < 2 && type === 'launch') { t = 'flash'; flashes++; }
    else { t = cycle[k++ % cycle.length]; if (t === last) t = cycle[k++ % cycle.length]; }
    // a blend needs room: both neighbours must be comfortably longer than the transition
    const d = TRANSITIONS[t]?.d || 0;
    if (d && (a.dur < d * 1.6 || b.dur < d * 1.6)) t = Math.min(a.dur, b.dur) > 0.3 ? 'quick' : 'cut';
    out.push(t); last = t;
  }
  return out;
}

/**
 * Assemble shots with transitions.
 *   files[i]        rendered shot i (video + audio, same size / fps)
 *   durations[i]    its length in seconds
 *   transitions[i]  name of the join between shot i and i+1
 *   music           { file, start, volume } | null       sfx: [{ file, at, volume }]
 */
export const FINISHES = {
  // a touch of contrast, slightly held-back saturation, fine moving grain and a soft vignette: the opposite of the glossy generated look
  film: 'eq=contrast=1.05:saturation=0.95:gamma=0.985,noise=alls=7:allf=t,vignette=angle=PI/6',
  // a phone camera: only a breath of grain
  phone: 'noise=alls=4:allf=t',
  none: null,
};

export async function assembleWithTransitions({ files, durations, transitions, music, sfx = [], outFile, hasVoice = false, fps = 30, signal, finish = 'none' }) {
  const t0 = Date.now();
  ensureDir(path.dirname(outFile));
  const n = files.length;
  const total = durations.reduce((a, b) => a + b, 0);
  const tr = Array.from({ length: Math.max(0, n - 1) }, (_, i) => TRANSITIONS[transitions?.[i]] || null);
  const args = []; for (const f of files) args.push('-i', f);
  const fc = [];
  // handles: half of each neighbouring transition, cloned from the first / last frame
  for (let i = 0; i < n; i++) {
    const head = i > 0 && tr[i - 1] ? tr[i - 1].d / 2 : 0, tail = i < n - 1 && tr[i] ? tr[i].d / 2 : 0;
    const pad = head || tail ? `,tpad=start_mode=clone:start_duration=${head.toFixed(4)}:stop_mode=clone:stop_duration=${tail.toFixed(4)}` : '';
    // every stream is put on one timebase: xfade refuses inputs whose timebases differ (concat and fps disagree by default)
    fc.push(`[${i}:v]fps=${fps},format=yuv420p,setsar=1,trim=duration=${durations[i].toFixed(4)},setpts=PTS-STARTPTS${pad},settb=AVTB[v${i}]`);
  }
  let acc = 'v0', t = durations[0];
  for (let i = 1; i < n; i++) {
    const x = tr[i - 1]; const next = `j${i}`;
    if (!x) fc.push(`[${acc}][v${i}]concat=n=2:v=1:a=0,settb=AVTB[${next}]`);
    else fc.push(`[${acc}][v${i}]xfade=transition=${x.xfade}:duration=${x.d.toFixed(4)}:offset=${Math.max(0, t - x.d / 2).toFixed(4)},settb=AVTB[${next}]`);
    acc = next; t += durations[i];
  }
  fc.push(`[${acc}]fps=${fps},trim=duration=${total.toFixed(4)},setpts=PTS-STARTPTS${FINISHES[finish] ? ',' + FINISHES[finish] : ''},format=yuv420p[vout]`);
  // audio: shot audio joined exactly, music under it, effects on top
  // each shot's sound is cut or padded to exactly its picture length first: a few milliseconds per join add up to visible lip and caption drift
  for (let i = 0; i < n; i++) fc.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${durations[i].toFixed(4)},asetpts=PTS-STARTPTS[a${i}]`);
  fc.push(`${files.map((_, i) => `[a${i}]`).join('')}concat=n=${n}:v=0:a=1[voice]`);
  let mix = ['[voice]']; let idx = n;
  if (music?.file && fs.existsSync(music.file)) {
    args.push('-stream_loop', '-1', '-ss', String(music.start || 0), '-i', music.file);
    const vol = music.volume ?? (hasVoice ? 0.3 : 0.9); const fo = Math.max(0, total - 0.9);
    fc.push(`[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${total.toFixed(3)},volume=${vol},afade=t=in:d=0.2,afade=t=out:st=${fo.toFixed(3)}:d=0.9[mus]`);
    if (hasVoice && music.duck !== false) { fc.push('[voice]asplit=2[vox][key]'); fc.push('[mus][key]sidechaincompress=threshold=0.035:ratio=9:attack=15:release=320[duck]'); mix = ['[vox]', '[duck]']; }
    else mix.push('[mus]');
    idx++;
  }
  for (const s of sfx) {
    if (!s.file || !fs.existsSync(s.file)) continue;
    args.push('-i', s.file);
    fc.push(`[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${s.volume ?? 0.6},adelay=${Math.max(0, Math.round(s.at * 1000))}:all=1[fx${idx}]`);
    mix.push(`[fx${idx}]`); idx++;
  }
  fc.push(mix.length > 1 ? `${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=first:dropout_transition=0,alimiter=limit=0.94[aout]` : '[voice]alimiter=limit=0.94[aout]');
  await ffmpeg([...args, '-filter_complex', fc.join(';'), '-map', '[vout]', '-map', '[aout]', '-r', String(fps), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', total.toFixed(3), outFile], { signal });
  const meta = await probe(outFile);
  return { file: outFile, duration: meta.duration, width: meta.width, height: meta.height, fps: meta.fps, hasAudio: meta.hasAudio, size: meta.size, ms: Date.now() - t0, transitions: transitions || [] };
}
