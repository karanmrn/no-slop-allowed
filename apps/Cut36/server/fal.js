// fal — generative crew member: transcription, images, image→video, music, sound effects.
// Every paid call is cached on disk by (endpoint, input) so reruns and revisions are free.
import fs from 'node:fs';
import path from 'node:path';
import { fal } from '@fal-ai/client';
import { CACHE_DIR, ensureDir, hash, readJson, writeJson, run } from './util.js';
import { tool as traceTool } from './trace.js';
import { reserve, refund, COST } from './budget.js';

export const FAL_MODELS = {
  transcribe: process.env.CUT36_FAL_STT || 'fal-ai/wizper',
  // word-level timestamps: captions are only as good as the timings under them
  words: process.env.CUT36_FAL_STT_WORDS || 'fal-ai/elevenlabs/speech-to-text/scribe-v2',
  image: process.env.CUT36_FAL_IMAGE || 'fal-ai/nano-banana',
  video: process.env.CUT36_FAL_VIDEO || 'fal-ai/veo3.1/lite/image-to-video',
  imageEdit: process.env.CUT36_FAL_EDIT || 'fal-ai/nano-banana/edit',
  music: process.env.CUT36_FAL_MUSIC || 'elevenlabs/music/v2.5',
  sfx: process.env.CUT36_FAL_SFX || 'elevenlabs/sound-effects/v3',
  tts: process.env.CUT36_FAL_TTS || 'fal-ai/elevenlabs/tts/turbo-v2.5',
  // the most natural voice model on fal is tried first; the turbo model is the fallback
  ttsBest: process.env.CUT36_FAL_TTS_BEST ?? 'elevenlabs/tts/eleven-v4',
  referenceVideo: process.env.CUT36_FAL_R2V || 'bytedance/seedance-2.5/flash/reference-to-video',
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
  const payer = runKey || currentRunKey();
  if (cost > 0) await reserve(cost, { runKey: payer, what: what || endpoint });
  const t0 = Date.now();
  try {
    // retry loop: network drops, queue hiccups, 429s and 5xx are retried with backoff; a refusal of the content is not
    let res = null, lastErr = null;
    for (let attempt = 1; attempt <= 3 && !res; attempt++) {
      try { res = await client().subscribe(endpoint, { input, logs: false, onQueueUpdate: (u) => onStatus?.(u.status, u) }); }
      catch (e) {
        lastErr = e;
        const status = e?.status || e?.body?.status || 0; const msg = String(e?.message || e);
        const transient = status === 429 || status >= 500 || /fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|network|timeout|EAI_AGAIN|Too Many Requests|concurrent/i.test(msg);
        traceTool('fal.retry', { endpoint, attempt }, { error: msg.slice(0, 200), transient });
        if (!transient || attempt === 3) throw e;
        onStatus?.('RETRYING');
        await new Promise((r) => setTimeout(r, 2500 * attempt));
      }
    }
    if (!res) throw lastErr;
    const out = { data: res.data, requestId: res.requestId, endpoint, input };
    falStats.calls++; falStats.ms += Date.now() - t0; falStats.usd = (falStats.usd || 0) + cost;
    if (cache) writeJson(cacheFile(key), out);
    traceTool('fal.run', { endpoint, input }, { request_id: res.requestId, est_cost_usd: cost, output: res.data }, Date.now() - t0);
    return { ...out, cached: false, ms: Date.now() - t0 };
  } catch (e) {
    if (cost > 0) refund(cost, { runKey: payer }); // nothing was generated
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
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`download ${res.status} ${url.slice(0, 80)}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 512) throw new Error('download was empty');
      fs.writeFileSync(outFile, buf);
      return outFile;
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1500 * attempt)); }
  }
  throw lastErr;
}

/**
 * Is this generated video actually usable? Decodes, long enough, the right way up, and not mostly black.
 * → { ok, problems[], duration, width, height, hasAudio, blackFraction }
 */
export async function verifyVideo(file, { minSeconds = 3, portrait = true } = {}) {
  const problems = [];
  let duration = 0, width = 0, height = 0, hasAudio = false, blackFraction = 0;
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
    const j = JSON.parse(stdout); const v = j.streams.find((x) => x.codec_type === 'video');
    duration = Number(j.format.duration || 0); width = v?.width || 0; height = v?.height || 0; hasAudio = j.streams.some((x) => x.codec_type === 'audio');
    if (!v) problems.push('no video stream');
    if (duration < minSeconds) problems.push(`only ${duration.toFixed(1)}s long (expected at least ${minSeconds}s)`);
    if (portrait && width > height) problems.push(`landscape ${width}x${height}, expected vertical`);
    const { stderr } = await run('ffmpeg', ['-hide_banner', '-i', file, '-vf', 'scale=160:-2,blackdetect=d=0.4:pix_th=0.08', '-an', '-f', 'null', '-'], { allowFail: true });
    const black = [...stderr.matchAll(/black_duration:([0-9.]+)/g)].reduce((n, m) => n + Number(m[1]), 0);
    blackFraction = duration ? black / duration : 0;
    if (blackFraction > 0.35) problems.push(`${Math.round(blackFraction * 100)}% of it is black`);
  } catch (e) { problems.push(`could not be decoded (${String(e.message).slice(0, 80)})`); }
  return { ok: !problems.length, problems, duration, width, height, hasAudio, blackFraction: Math.round(blackFraction * 100) / 100 };
}

/** Speech → words with timestamps. Returns { text, words: [{ text, start, end }], language }. */
export async function transcribe(mediaFile, { workDir, onStatus } = {}) {
  const audio = path.join(ensureDir(workDir || path.join(CACHE_DIR, 'stt')), hash(mediaFile + fs.statSync(mediaFile).mtimeMs) + '.mp3');
  if (!fs.existsSync(audio)) await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', mediaFile, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio]);
  const audio_url = await falUpload(audio);
  // A real word-level model first. (The fallback only knows where sentences start and has to guess the
  // words in between, which put captions up to a second and a half off the voice.)
  try {
    const r = await falRun(FAL_MODELS.words, { audio_url, tag_audio_events: false, diarize: false }, { onStatus, cost: COST.stt, what: 'word-level transcription' });
    const words = (r.data.words || []).filter((w) => (w.type || 'word') === 'word' && String(w.text || '').trim() && Number.isFinite(+w.start) && Number.isFinite(+w.end))
      .map((w) => ({ text: String(w.text).trim(), start: +(+w.start).toFixed(3), end: +(+w.end).toFixed(3) }));
    if (words.length) return { text: String(r.data.text || words.map((w) => w.text).join(' ')).trim(), words, language: r.data.language_code || null, precise: true, cached: r.cached, ms: r.ms };
  } catch { /* fall through to the sentence-level model */ }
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
export async function genSpeech(text, outFile, { voice = 'Jessica', onStatus, speed = 1 } = {}) {
  // best voice first (natural delivery, no speed control: pace is corrected afterwards without changing pitch), then the fallback
  const tries = [
    FAL_MODELS.ttsBest ? [FAL_MODELS.ttsBest, { text, voice, timestamps: true, stability: 0.45, similarity_boost: 0.8, output_format: 'mp3_44100_192' }, 0.08] : null,
    [FAL_MODELS.tts, { text, voice, timestamps: true, speed: 1.05, stability: 0.42 }, 0.05],
  ].filter(Boolean);
  let r = null, model = null, lastErr = null;
  for (const [m, input, per1k] of tries) {
    try { r = await falRun(m, input, { onStatus, cost: per1k * (text.length / 1000) + 0.01, what: 'a voiceover' }); model = m; break; }
    catch (e) { lastErr = e; if (e?.name === 'BudgetError') throw e; }
  }
  if (!r) throw lastErr || new Error('no voice model answered');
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
  // no usable alignment came back: listen to the recording for word times
  if (!words?.length) { try { words = (await transcribe(outFile)).words || null; } catch { words = null; } }
  // pace: tighten the read without changing its pitch, and move the word times with it
  if (speed && Math.abs(speed - 1) > 0.02) {
    const sp = Math.max(0.8, Math.min(1.3, speed)); const tmp = outFile.replace(/(\.\w+)$/, '.pace$1');
    try { await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', outFile, '-filter:a', `atempo=${sp.toFixed(3)}`, '-b:a', '192k', tmp]); fs.renameSync(tmp, outFile); if (words) words = words.map((w) => ({ ...w, start: +(w.start / sp).toFixed(3), end: +(w.end / sp).toFixed(3) })); } catch { /* keep the natural pace */ }
  }
  return { file: outFile, words, requestId: r.requestId, model, voice, cached: r.cached, ms: r.ms };
}


/**
 * Storyboard → film on Kling v4: one prompt and a whole number of seconds per shot (so the cut points
 * are known, not detected), the storyboard as the ordered keyframes, the product as a locked element,
 * native 1080p. → { file, cuts: [seconds…], seconds }
 */
export async function genKlingFilm({ shots, product = [], frames = [], resolution = '1080p' }, outFile, { onStatus } = {}) {
  const up = (f) => (/^https?:/.test(f) ? f : falUpload(f));
  const [prod, keys] = await Promise.all([Promise.all(product.slice(0, 4).map(up)), Promise.all(frames.slice(0, 9).map(up))]);
  const multi_prompt = shots.map((x) => ({ prompt: String(x.prompt).slice(0, 510), duration: Math.max(1, Math.min(30, Math.round(x.duration))) }));
  const seconds = multi_prompt.reduce((n, x) => n + x.duration, 0);
  const input = { multi_prompt, aspect_ratio: '9:16', resolution,
    ...(prod.length > 1 ? { elements: [{ frontal_image_url: prod[0], reference_image_urls: prod.slice(1, 4) }] } : prod.length ? { image_urls: [prod[0]] } : {}),
    ...(keys.length ? { start_image_url: keys[0] } : {}), ...(keys.length > 1 ? { middle_image_urls: keys.slice(1, 9) } : {}) };
  const model = process.env.CUT36_FAL_KLING || 'kling/v4/reference-to-video';
  let last = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await falRun(model, input, { onStatus, cost: 0.157 * seconds * (resolution === '4k' ? 2 : 1), what: `a ${seconds}s storyboard-to-video film`, cache: attempt === 1 });
    await download(r.data.video.url, outFile);
    const check = await verifyVideo(outFile, { minSeconds: Math.max(3, seconds * 0.6) });
    traceTool('verify.generated_video', { file: outFile, attempt, model }, check);
    const cuts = []; let t = 0; for (const x of multi_prompt.slice(0, -1)) { t += x.duration; cuts.push(t); }
    last = { file: outFile, url: r.data.video.url, requestId: r.requestId, model, seconds, cuts, product_ref: prod.length > 1 ? '@Element1' : prod.length ? '@Image1' : null, cached: r.cached, ms: r.ms, check };
    if (check.ok) return last;
    onStatus?.(`RETAKE: ${check.problems[0]}`);
  }
  if (last && last.check.duration >= 3) return last;
  throw new Error(`the generated film failed verification: ${last?.check.problems.join('; ')}`);
}

/**
 * Cut the product out of its photograph (transparent PNG), for pack-shot endings and designed scenes.
 * → { file, coverage } where coverage is the share of the frame the subject fills; null when the cut is not a clean object.
 */
export async function cutout(imageFile, outFile, { onStatus } = {}) {
  const image_url = /^https?:/.test(imageFile) ? imageFile : await falUpload(imageFile);
  const r = await falRun(process.env.CUT36_FAL_CUTOUT || 'fal-ai/birefnet/v2', { image_url, output_format: 'png' }, { onStatus, cost: 0.01, what: 'a product cut-out' });
  const url = r.data?.image?.url || r.data?.images?.[0]?.url; if (!url) throw new Error('no cut-out came back');
  await download(url, outFile);
  let coverage = null;
  try { const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', outFile, '-vf', 'alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-frames:v', '1', '-f', 'null', '-']); const m = String(stdout || '').match(/YAVG=([\d.]+)/); if (m) coverage = +(Number(m[1]) / 255).toFixed(3); } catch { /* unknown */ }
  traceTool('verify.cutout', { file: outFile }, { coverage, clean: coverage == null ? null : coverage > 0.05 && coverage < 0.82 });
  if (coverage != null && (coverage <= 0.05 || coverage >= 0.82)) return null;
  return { file: outFile, coverage, cached: r.cached };
}

/**
 * Reference-to-video: "here is the edit I admire, here is my product — make my version".
 * videos / images / audios are local files or URLs; refer to them in the prompt as @Video1, @Image1, @Audio1.
 */
export async function genReferenceVideo({ prompt, videos = [], images = [], audios = [], duration = 12, resolution = '720p', audio = true }, outFile, { onStatus } = {}) {
  const up = (f) => (/^https?:/.test(f) ? f : falUpload(f));
  const [video_urls, image_urls, audio_urls] = await Promise.all([Promise.all(videos.map(up)), Promise.all(images.slice(0, 10).map(up)), Promise.all(audios.map(up))]);
  const secs = Math.max(4, Math.min(30, Math.round(duration)));
  const input = { prompt, ...(video_urls.length ? { video_urls } : {}), ...(image_urls.length ? { image_urls } : {}), ...(audio_urls.length ? { audio_urls } : {}), duration: String(secs), aspect_ratio: '9:16', resolution, generate_audio: audio, task: 'reference', ...(resolution !== '480p' && process.env.CUT36_R2V_BITRATE !== 'standard' ? { bitrate_mode: 'high' } : {}) };
  // generate → verify → retry: a take that is too short, black or sideways is thrown away and shot again
  let last = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await falRun(FAL_MODELS.referenceVideo, attempt === 1 ? input : { ...input, seed: 1000 + attempt }, { onStatus, cost: COST.referenceVideo(secs, resolution), what: `a ${secs}s reference-to-video film`, cache: attempt === 1 });
    await download(r.data.video.url, outFile);
    const check = await verifyVideo(outFile, { minSeconds: Math.max(3, secs * 0.6) });
    traceTool('verify.generated_video', { file: outFile, attempt }, check);
    last = { file: outFile, url: r.data.video.url, requestId: r.requestId, model: FAL_MODELS.referenceVideo, seconds: secs, cached: r.cached, ms: r.ms, check };
    if (check.ok) return last;
    onStatus?.(`RETAKE: ${check.problems[0]}`);
  }
  if (last && last.check.duration >= 3) return last; // usable, if imperfect
  throw new Error(`the generated film failed verification: ${last?.check.problems.join('; ')}`);
}
