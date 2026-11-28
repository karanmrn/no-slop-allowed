// FFmpeg core: probing, edit analysis (cuts, beats, frames) and small media utilities.
import fs from 'node:fs';
import path from 'node:path';
import { run, runBinary, ensureDir, round } from '../../server/util.js';

export const FF = ['-y', '-hide_banner', '-loglevel', 'error'];
export const ffmpeg = (args, opts) => run('ffmpeg', [...FF, ...args], opts);

// Minimal FFmpeg builds can still produce contact sheets without text overlays.
let drawtextSupport;
export function supportsDrawtext() {
  drawtextSupport ??= ffmpeg(['-filters']).then(({ stdout }) => /\bdrawtext\s+V->V/.test(stdout));
  return drawtextSupport;
}

const probeCache = new Map();
export async function probe(file) {
  const key = file + ':' + (fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0);
  if (probeCache.has(key)) return probeCache.get(key);
  const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(stdout);
  const v = j.streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const [n, d] = (v?.avg_frame_rate && v.avg_frame_rate !== '0/0' ? v.avg_frame_rate : v?.r_frame_rate || '30/1').split('/').map(Number);
  let rotation = 0;
  for (const sd of v?.side_data_list || []) if (sd.rotation != null) rotation = Number(sd.rotation);
  if (v?.tags?.rotate) rotation = Number(v.tags.rotate);
  const swap = Math.abs(rotation) % 180 === 90;
  const out = {
    file, duration: Number(j.format.duration || v?.duration || a?.duration || 0),
    width: v ? (swap ? v.height : v.width) : 0, height: v ? (swap ? v.width : v.height) : 0,
    fps: v ? round(n / (d || 1), 3) : 0, hasVideo: !!v, hasAudio: !!a, rotation,
    kind: v ? (Number(j.format.duration || 0) < 0.05 || ['png', 'mjpeg', 'webp', 'bmp', 'gif'].includes(v.codec_name) && !a && (v.nb_frames === '1' || !v.nb_frames) ? 'image' : 'video') : a ? 'audio' : 'unknown',
    vcodec: v?.codec_name || null, acodec: a?.codec_name || null, size: Number(j.format.size || 0),
  };
  probeCache.set(key, out);
  return out;
}

/** Scene-cut detection. Returns cut times (seconds), de-noised: bursts of near-adjacent detections collapse to one. */
export async function detectCuts(file, { threshold = 0.32, minGap = 0.2 } = {}) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-i', file, '-an', '-vf', `scale=180:-2,select='gt(scene,${threshold})',showinfo`, '-f', 'null', '-'], { maxBuffer: 32 * 1024 * 1024 });
  const raw = [...stderr.matchAll(/pts_time:([0-9.]+)/g)].map((m) => Number(m[1]));
  const cuts = [];
  for (const t of raw) if (!cuts.length || t - cuts[cuts.length - 1] >= minGap) cuts.push(round(t, 3));
  return cuts;
}

/** Cuts → shot list [{ i, start, end, dur }] covering the whole file. */
export function cutsToShots(cuts, duration, { minShot = 0.25 } = {}) {
  const edges = [0, ...cuts.filter((c) => c > minShot && c < duration - minShot), duration];
  const shots = [];
  for (let i = 0; i < edges.length - 1; i++) shots.push({ i, start: round(edges[i]), end: round(edges[i + 1]), dur: round(edges[i + 1] - edges[i]) });
  return shots;
}

export async function extractFrame(file, t, outFile, { width = 540 } = {}) {
  ensureDir(path.dirname(outFile));
  await ffmpeg(['-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-2`, '-q:v', '4', outFile]);
  return outFile;
}

/** Labelled contact sheet of frames at given times — the "eyes" for the edit analyst and the critic. */
export async function contactSheet(file, times, outFile, { cols = 4, cellW = 270, label = true } = {}) {
  ensureDir(path.dirname(outFile));
  const dir = outFile + '.cells';
  fs.rmSync(dir, { recursive: true, force: true }); ensureDir(dir);
  const showLabels = label && await supportsDrawtext();
  await Promise.all(times.map((t, i) => {
    const draw = showLabels ? `,drawtext=text='${String(i + 1).padStart(2, '0')}  ${t.toFixed(2).replace('.', '\\.')}s':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.75:boxborderw=6` : '';
    return ffmpeg(['-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', '-vf', `scale=${cellW}:-2${draw},format=yuvj420p`, '-pix_fmt', 'yuvj420p', '-q:v', '3', path.join(dir, String(i).padStart(3, '0') + '.jpg')]);
  }));
  const rows = Math.ceil(times.length / cols);
  await ffmpeg(['-framerate', '1', '-i', path.join(dir, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=6:margin=6:color=0x111111`, '-frames:v', '1', '-q:v', '3', outFile]);
  fs.rmSync(dir, { recursive: true, force: true });
  return outFile;
}

export async function thumbnail(file, outFile, { t = 0.5, width = 360 } = {}) {
  const p = await probe(file).catch(() => null);
  if (p?.kind === 'audio') return null;
  return extractFrame(file, Math.min(t, Math.max(0, (p?.duration || 1) - 0.1)), outFile, { width });
}

// ---------- audio analysis ----------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

/** Beat tracking from spectral flux: returns { bpm, beats[], onsets[], duration }. */
export async function detectBeats(file, { minBpm = 72, maxBpm = 178 } = {}) {
  const sr = 22050, N = 1024, hop = 512;
  const buf = await runBinary('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-']);
  const x = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
  const frames = Math.max(0, Math.floor((x.length - N) / hop));
  const duration = x.length / sr;
  if (frames < 16) return { bpm: null, beats: [], onsets: [], duration };
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const flux = new Float32Array(frames); let prev = new Float32Array(N / 2);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * hop + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const mag = new Float32Array(N / 2); let s = 0;
    for (let k = 1; k < N / 2; k++) { mag[k] = Math.log1p(40 * Math.hypot(re[k], im[k])); const d = mag[k] - prev[k]; if (d > 0) s += d * (k < 12 ? 2.2 : 1); } // weight low end (kick)
    flux[f] = s; prev = mag;
  }
  // normalise: subtract local mean, half-wave rectify
  const env = new Float32Array(frames); const w = 12;
  for (let i = 0; i < frames; i++) { let m = 0, c = 0; for (let j = Math.max(0, i - w); j < Math.min(frames, i + w); j++) { m += flux[j]; c++; } env[i] = Math.max(0, flux[i] - m / c); }
  const fpsEnv = sr / hop;
  // tempo by autocorrelation
  let best = { lag: 0, score: -1 };
  const lagMin = Math.floor((60 / maxBpm) * fpsEnv), lagMax = Math.ceil((60 / minBpm) * fpsEnv);
  for (let lag = lagMin; lag <= lagMax; lag++) {
    let s = 0; for (let i = 0; i + lag < frames; i++) s += env[i] * env[i + lag];
    for (let i = 0; i + 2 * lag < frames; i++) s += 0.5 * env[i] * env[i + 2 * lag];
    const bpm = (60 * fpsEnv) / lag; const prior = Math.exp(-0.5 * ((Math.log2(bpm / 120)) / 0.9) ** 2);
    if (s * prior > best.score) best = { lag, score: s * prior };
  }
  const period = best.lag;
  // phase: offset maximising envelope energy on the grid
  let bestPhase = 0, bestSum = -1;
  for (let ph = 0; ph < period; ph++) { let s = 0; for (let i = ph; i < frames; i += period) s += env[i]; if (s > bestSum) { bestSum = s; bestPhase = ph; } }
  const beats = []; for (let i = bestPhase; i < frames; i += period) beats.push(round((i * hop) / sr, 3));
  // onsets: local peaks above adaptive threshold
  let mean = 0; for (const v of env) mean += v; mean /= frames;
  const onsets = [];
  for (let i = 2; i < frames - 2; i++) if (env[i] > mean * 2.2 && env[i] >= env[i - 1] && env[i] >= env[i + 1] && env[i] >= env[i - 2] && env[i] >= env[i + 2]) { const t = round((i * hop) / sr, 3); if (!onsets.length || t - onsets[onsets.length - 1] > 0.09) onsets.push(t); }
  return { bpm: round((60 * fpsEnv) / period, 1), beats, onsets, duration: round(duration) };
}

/** Snap cut times to the nearest beat within `tolerance` seconds (music-led timing). */
export function snapToBeats(times, beats, tolerance = 0.22) {
  if (!beats?.length) return times;
  return times.map((t) => { let b = beats[0]; for (const x of beats) if (Math.abs(x - t) < Math.abs(b - t)) b = x; return Math.abs(b - t) <= tolerance ? b : t; });
}

/** Loudness-ish activity per second, to find the most energetic part of a clip. */
export async function energyProfile(file, { step = 0.5 } = {}) {
  const sr = 8000;
  const buf = await runBinary('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-']).catch(() => Buffer.alloc(0));
  const x = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
  const n = Math.floor(sr * step); const out = [];
  for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += x[j] * x[j]; out.push(Math.sqrt(s / n)); }
  return out;
}

/** Fixed-length silence or tone helpers for audio assembly. */
export async function makeSilence(outFile, dur) {
  await ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(dur), '-c:a', 'pcm_s16le', outFile]);
  return outFile;
}
