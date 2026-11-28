// fal — generative crew member: transcription, images, image→video, music, sound effects.
// Every paid call is cached on disk by (endpoint, input) so reruns and revisions are free.
import fs from 'node:fs';
import path from 'node:path';
import { fal } from '@fal-ai/client';
import { CACHE_DIR, ensureDir, hash, readJson, writeJson, run } from './util.js';
import { tool as traceTool } from './trace.js';
import { reserve, COST } from './budget.js';

export const FAL_MODELS = {
  transcribe: process.env.CUT36_FAL_STT || 'fal-ai/wizper',
  image: process.env.CUT36_FAL_IMAGE || 'fal-ai/nano-banana',
  video: process.env.CUT36_FAL_VIDEO || 'fal-ai/veo3.1/lite/image-to-video',
  imageEdit: process.env.CUT36_FAL_EDIT || 'fal-ai/nano-banana/edit',
  music: process.env.CUT36_FAL_MUSIC || 'elevenlabs/music/v2.5',
  sfx: process.env.CUT36_FAL_SFX || 'elevenlabs/sound-effects/v3',
  tts: process.env.CUT36_FAL_TTS || 'fal-ai/elevenlabs/tts/turbo-v2.5',
};

let configured = false;
function client() {
  if (!process.env.FAL_KEY) throw new Error('FAL_KEY is not set.');
  if (!configured) { fal.config({ credentials: process.env.FAL_KEY }); configured = true; }
  return fal;
}
export const falAvailable = () => !!process.env.FAL_KEY;
export const falStats = { calls: 0, cached: 0, ms: 0 };

const cacheFile = (key) => path.join(ensureDir(path.join(CACHE_DIR, 'fal')), key + '.json');

/** Run a fal endpoint via the queue. Returns { data, requestId, cached, ms }. */
export async function falRun(endpoint, input, { onStatus, cache = true, cost = 0, runKey, what } = {}) {
  const key = hash({ endpoint, input });
  if (cache) { const hit = readJson(cacheFile(key)); if (hit) { falStats.cached++; traceTool('fal.run', { endpoint, input }, { cached: true, request_id: hit.requestId, output: hit.data }, 0); return { ...hit, cached: true, ms: 0 }; } }
  // paid call: clear it with the budget guard first (throws BudgetError if it would cross the floor)
  if (cost > 0) await reserve(cost, { runKey: runKey || currentRunKey(), what: what || endpoint });
  const t0 = Date.now();
  try {
    const res = await client().subscribe(endpoint, { input, logs: false, onQueueUpdate: (u) => onStatus?.(u.status, u) });
    const out = { data: res.data, requestId: res.requestId, endpoint, input };
    falStats.calls++; falStats.ms += Date.now() - t0; falStats.usd = (falStats.usd || 0) + cost;
    if (cache) writeJson(cacheFile(key), out);
    traceTool('fal.run', { endpoint, input }, { request_id: res.requestId, est_cost_usd: cost, output: res.data }, Date.now() - t0);
    return { ...out, cached: false, ms: Date.now() - t0 };
  } catch (e) {
    const detail = e?.body?.detail ? JSON.stringify(e.body.detail).slice(0, 300) : '';
    traceTool('fal.run', { endpoint, input }, { error: String(e.message || e).slice(0, 300), detail }, Date.now() - t0);
    throw Object.assign(new Error(`${endpoint}: ${e.message || e}${detail ? ' — ' + detail : ''}`), { cause: e });
  }
}

// which film is paying: set by the pipeline around a run
let runKeyProvider = () => 'global';
export function setRunKeyProvider(fn) { runKeyProvider = fn; }
const currentRunKey = () => { try { return runKeyProvider() || 'global'; } catch { return 'global'; } };

const uploads = new Map();
export async function falUpload(file) {
  const st = fs.statSync(file);
  const key = hash(file + st.size + st.mtimeMs);
  if (uploads.has(key)) return uploads.get(key);
  const cf = cacheFile('upload-' + key);
  const hit = readJson(cf);
  if (hit?.url && Date.now() - hit.at < 6 * 3600 * 1000) { uploads.set(key, hit.url); return hit.url; }
  const types = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
  const blob = new Blob([fs.readFileSync(file)], { type: types[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  const url = await client().storage.upload(new File([blob], path.basename(file), { type: blob.type }));
  uploads.set(key, url); writeJson(cf, { url, at: Date.now() });
  return url;
}

export async function download(url, outFile) {
  ensureDir(path.dirname(outFile));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status} ${url.slice(0, 80)}`);
  fs.writeFileSync(outFile, Buffer.from(await res.arrayBuffer()));
  return outFile;
}

/** Speech → words with timestamps. Returns { text, words: [{ text, start, end }], language }. */
export async function transcribe(mediaFile, { workDir, onStatus } = {}) {
  const audio = path.join(ensureDir(workDir || path.join(CACHE_DIR, 'stt')), hash(mediaFile + fs.statSync(mediaFile).mtimeMs) + '.mp3');
  if (!fs.existsSync(audio)) await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', mediaFile, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio]);
  const audio_url = await falUpload(audio);
  let r;
  try { r = await falRun(FAL_MODELS.transcribe, { audio_url, task: 'transcribe', chunk_level: 'word', language: null }, { onStatus, cost: COST.stt, what: 'transcription' }); }
  catch { r = await falRun(FAL_MODELS.transcribe, { audio_url, task: 'transcribe', chunk_level: 'segment' }, { onStatus, cost: COST.stt, what: 'transcription' }); }
  const chunks = r.data.chunks || [];
  const words = [];
  for (const c of chunks) {
    const [s, e] = c.timestamp || [0, 0];
    const parts = String(c.text || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    if (parts.length === 1) { words.push({ text: parts[0], start: s ?? 0, end: e ?? (s ?? 0) + 0.3 }); continue; }
    // segment-level chunk: spread words across the segment by character weight
    const total = parts.reduce((n, p) => n + p.length + 1, 0); let t = s ?? 0; const span = Math.max(0.2, (e ?? t + parts.length * 0.3) - t);
    for (const p of parts) { const d = (span * (p.length + 1)) / total; words.push({ text: p, start: +t.toFixed(3), end: +(t + d).toFixed(3) }); t += d; }
  }
  return { text: String(r.data.text || '').trim(), words, language: r.data.languages?.[0] || null, cached: r.cached, ms: r.ms };
}

/** Text → portrait image file. */
export async function genImage(prompt, outFile, { onStatus, size = { width: 720, height: 1280 }, seed } = {}) {
  const input = /nano-banana/.test(FAL_MODELS.image) ? { prompt, num_images: 1, output_format: 'jpeg', aspect_ratio: size.width > size.height ? '16:9' : '9:16' } : { prompt, image_size: size, num_images: 1, output_format: 'jpeg', ...(seed != null ? { seed } : {}) };
  const r = await falRun(FAL_MODELS.image, input, { onStatus, cost: COST.image, what: 'a keyframe' });
  await download(r.data.images[0].url, outFile);
  return { file: outFile, url: r.data.images[0].url, requestId: r.requestId, model: FAL_MODELS.image, cached: r.cached, ms: r.ms };
}

/** Image (file or url) + motion prompt → video file. */
export async function genVideo(image, prompt, outFile, { onStatus, duration = 5 } = {}) {
  const url = /^https?:/.test(image) ? image : await falUpload(image);
  const kling = /kling/.test(FAL_MODELS.video), veo = /veo/.test(FAL_MODELS.video);
  const secs = kling ? 5 : veo ? 4 : Math.max(4, Math.min(8, Math.round(duration)));
  const input = kling ? { start_image_url: url, prompt, duration: secs, resolution: '720p' }
    : veo ? { image_url: url, prompt, duration: '4s', resolution: '720p', aspect_ratio: '9:16', generate_audio: false }
    : { image_url: url, prompt, duration: String(secs), resolution: '720p', aspect_ratio: 'auto', generate_audio: false };
  const r = await falRun(FAL_MODELS.video, input, { onStatus, cost: COST.video(secs), what: `a ${secs}s generated clip` });
  await download(r.data.video.url, outFile);
  return { file: outFile, url: r.data.video.url, requestId: r.requestId, model: FAL_MODELS.video, cached: r.cached, ms: r.ms };
}

/** Edit an existing image (keep the subject, change the world / place a real product in a scene). */
export async function editImage(images, prompt, outFile, { onStatus } = {}) {
  const image_urls = await Promise.all([].concat(images).slice(0, 3).map((i) => (/^https?:/.test(i) ? i : falUpload(i))));
  let r;
  try { r = await falRun(FAL_MODELS.imageEdit, { prompt, image_urls, num_images: 1, output_format: 'jpeg', aspect_ratio: '9:16' }, { onStatus, cost: COST.imageEdit, what: 'an image edit' }); }
  catch { r = await falRun(FAL_MODELS.imageEdit, { prompt, image_urls, num_images: 1, output_format: 'jpeg' }, { onStatus, cost: COST.imageEdit, what: 'an image edit' }); }
  await download(r.data.images[0].url, outFile);
  return { file: outFile, url: r.data.images[0].url, requestId: r.requestId, model: FAL_MODELS.imageEdit, cached: r.cached, ms: r.ms };
}

export async function genMusic(prompt, outFile, { seconds = 20, onStatus } = {}) {
  const r = await falRun(FAL_MODELS.music, { prompt, music_length_ms: Math.round(Math.max(10, Math.min(60, seconds)) * 1000), force_instrumental: true, output_format: 'mp3_44100_128' }, { onStatus, cost: COST.music(Math.max(10, Math.min(60, seconds))), what: 'a music track' });
  await download(r.data.audio.url, outFile);
  return { file: outFile, requestId: r.requestId, model: FAL_MODELS.music, cached: r.cached, ms: r.ms };
}

export async function genSfx(text, outFile, { seconds = 1.2, onStatus } = {}) {
  const r = await falRun(FAL_MODELS.sfx, { text, duration_seconds: seconds, prompt_influence: 0.5 }, { onStatus });
  await download(r.data.audio.url, outFile);
  return { file: outFile, requestId: r.requestId, model: FAL_MODELS.sfx, cached: r.cached, ms: r.ms };
}


/** Text → spoken voiceover with word timings. Returns { file, words: [{ text, start, end }] | null, duration }. */
export async function genSpeech(text, outFile, { voice = 'Jessica', onStatus } = {}) {
  const r = await falRun(FAL_MODELS.tts, { text, voice, timestamps: true, speed: 1.05, stability: 0.42 }, { onStatus, cost: COST.tts(text.length) + 0.01, what: 'a voiceover' });
  await download(r.data.audio.url, outFile);
  // ElevenLabs alignment: characters with start/end times (possibly in chunks) → words
  let words = null;
  try {
    const chunks = [].concat(r.data.timestamps || []).filter(Boolean);
    const chars = [], starts = [], ends = [];
    for (const c of chunks) { const cc = c.characters || c.chars || []; const ss = c.character_start_times_seconds || c.start_times || []; const ee = c.character_end_times_seconds || c.end_times || []; for (let i = 0; i < cc.length; i++) { chars.push(cc[i]); starts.push(ss[i]); ends.push(ee[i]); } }
    if (chars.length > 4) {
      words = []; let cur = '', s0 = null, e0 = null;
      for (let i = 0; i <= chars.length; i++) {
        const ch = chars[i];
        if (i === chars.length || /\s/.test(ch)) { if (cur) words.push({ text: cur, start: +Number(s0).toFixed(3), end: +Number(e0).toFixed(3) }); cur = ''; s0 = null; }
        else { if (s0 == null) s0 = starts[i]; e0 = ends[i]; cur += ch; }
      }
      if (words.some((w) => !isFinite(w.start) || !isFinite(w.end))) words = null;
    }
  } catch { words = null; }
  return { file: outFile, words, requestId: r.requestId, model: FAL_MODELS.tts, voice, cached: r.cached, ms: r.ms };
}
