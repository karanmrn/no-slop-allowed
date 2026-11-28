// finish — the last two passes on a generated film:
//   sfxBed       a sound-effects and ambience track made FROM THE PICTURE (no music, no speech), to sit under the voiceover
//   upscaleVideo a real video upscale (720×1280 → 1080×1920) that keeps the original audio
// Both go through falRun (queue, retries, budget reservation, cache, trace) and verify what came back before returning it.
// Both throw on failure, so the caller can simply keep what it already had.
import fs from 'node:fs';
import path from 'node:path';
import { falRun, falUpload, download, verifyVideo } from './fal.js';
import { BudgetError } from './budget.js';
import { CACHE_DIR, ensureDir, hash, run, sleep, round } from './util.js';
import { ffmpeg, probe } from '../engines/ffmpeg/core.js';
import { tool as traceTool } from './trace.js';

// ---------- models (prices from api.fal.ai/v1/models/pricing, limits from each endpoint's schema) ----------

const NO_MUSIC = 'music, melody, singing, speech, voice, talking, narration';

/** Video → sound effects. `maxSeconds` is the longest picture one request takes; longer films are cut into chunks and joined. */
export const SFX_BED_MODELS = {
  // purpose-built foley model, $0.01 per second PER SAMPLE (the default is 2 samples: always ask for 1). Takes 1–600 s.
  'mirelo-ai/sfx2.0/video-to-audio': {
    perSecond: 0.01, maxSeconds: 600, minSeconds: 1,
    input: (video_url, seconds, prompt) => ({ video_url, duration: round(Math.max(1, seconds), 2), num_samples: 1, preserve_speech: false, return_speech: false, upload_audio_format: 'wav', negative_prompt: NO_MUSIC, ...(prompt ? { text_prompt: prompt } : {}) }),
    url: (d) => d?.audio?.[0]?.url,
  },
  // scene-aware sound effects, $0.009 per second. The schema states no maximum length ("matches the video's length").
  'sonilo/v1.1/video-to-sound-effects': {
    perSecond: 0.009, maxSeconds: 120, minSeconds: 1,
    input: (video_url, seconds, prompt) => ({ video_url, audio_format: 'wav', keep_speech_vocal: false, ...(prompt ? { prompt } : {}) }),
    url: (d) => d?.audio?.url || d?.audios?.[0]?.url,
  },
  // cheapest ($0.001 per second) but 30 s at most per request, needs a prompt, and answers with a video whose audio we lift
  'fal-ai/mmaudio-v2': {
    perSecond: 0.001, maxSeconds: 30, minSeconds: 1,
    input: (video_url, seconds, prompt) => ({ video_url, prompt: prompt || 'realistic foley and room tone for what is on screen', negative_prompt: NO_MUSIC, duration: round(Math.max(1, Math.min(30, seconds)), 2), num_steps: 25, cfg_strength: 4.5 }),
    url: (d) => d?.video?.url,
  },
};

/** Video → larger video. `cost(meta)` is the estimate in USD; `input` builds the request. */
export const UPSCALE_MODELS = {
  // $0.0072 per second of video at the standard tier (pro is ten times that). Size is a named target or a ratio.
  'fal-ai/bytedance-upscaler/upscale/video': {
    cost: ({ seconds }) => 0.0072 * seconds,
    input: (video_url, { factor, fps, outShort }) => ({ video_url, enhancement_tier: 'standard', enhancement_preset: 'aigc', fidelity: 'high', target_fps: Math.max(24, Math.min(120, Math.round(fps) || 30)),
      ...(outShort === 1080 ? { target_resolution: '1080p' } : { scale_ratio: round(Math.max(1.1, factor), 4) }) }),
  },
  // SeedVR2: $0.001 per megapixel of OUTPUT, counted over every frame (width × height × frames). Size is a factor or a named target.
  'fal-ai/seedvr/upscale/video': {
    cost: ({ frames, outW, outH }) => 0.001 * frames * (outW * outH) / 1e6,
    input: (video_url, { factor }) => ({ video_url, upscale_mode: 'factor', upscale_factor: round(factor, 4), noise_scale: 0.1, output_format: 'X264 (.mp4)', output_quality: 'high', output_write_mode: 'balanced' }),
  },
  // FlashVSR+: $0.0005 per megapixel of output over every frame, factor 1–4, keeps the audio itself
  'openimaginglab/flashvsr-plus': {
    cost: ({ frames, outW, outH }) => 0.0005 * frames * (outW * outH) / 1e6,
    input: (video_url, { factor }) => ({ video_url, upscale_factor: round(factor, 4), model: 'turbo', preserve_audio: true, video_output_type: 'X264 (.mp4)', video_quality: 'high' }),
  },
};

const sfxOrder = () => [process.env.CUT36_FAL_SFXBED, ...Object.keys(SFX_BED_MODELS)].filter((m, i, a) => m && SFX_BED_MODELS[m] && a.indexOf(m) === i);
// Only the upscaler that was checked to leave product lettering alone runs on its own; the others are there to be asked for by name
// (CUT36_FAL_UPSCALE or { model }). If it fails, upscaleVideo throws and the film stays as it was.
const upscaleOrder = () => [process.env.CUT36_FAL_UPSCALE || 'fal-ai/bytedance-upscaler/upscale/video'].filter((m) => UPSCALE_MODELS[m]);

/** What a sound bed for `seconds` of picture costs (USD, estimate). */
export const sfxBedCost = (seconds, model = sfxOrder()[0]) => round((SFX_BED_MODELS[model]?.perSecond || 0) * Math.max(1, seconds), 3);
/** What an upscale costs (USD, estimate) for a film of this length, frame rate and OUTPUT size. */
export const upscaleCost = ({ seconds, fps = 24, width = 1080, height = 1920 }, model = upscaleOrder()[0]) => round(UPSCALE_MODELS[model]?.cost({ seconds, frames: Math.round(seconds * fps), outW: width, outH: height }) || 0, 3);

// ---------- shared ----------

const workDir = (file, tag) => ensureDir(path.join(CACHE_DIR, 'finish', hash(path.resolve(file) + fs.statSync(file).size + fs.statSync(file).mtimeMs + tag)));

/**
 * falRun, but patient: the account only runs two requests at a time and films in progress hold both,
 * so "too many concurrent requests" means wait and ask again, not fail.
 */
async function falPatient(endpoint, input, opts = {}, { tries = 8 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await falRun(endpoint, input, opts); }
    catch (e) {
      const msg = String(e?.message || e);
      const status = e?.cause?.status || e?.status || 0;
      const busy = !(e instanceof BudgetError) && (status === 429 || /\b429\b|too many requests|concurren|rate.?limit/i.test(msg + ' ' + JSON.stringify(e?.cause?.body || '')));
      if (!busy || attempt >= tries) throw e;
      opts.onStatus?.('WAITING_FOR_A_SLOT');
      await sleep(Math.min(60000, 10000 * attempt));
    }
  }
}

/** Why a call failed, in one line: the message plus fal's HTTP status and body when there is one. */
function why(e) {
  const c = e?.cause; const status = c?.status || e?.status || null;
  let body = ''; try { body = c?.body ? JSON.stringify(c.body).slice(0, 200) : ''; } catch { body = ''; }
  const msg = String(e?.message || e).slice(0, 220);
  return `${msg}${status ? ` [HTTP ${status}]` : ''}${body && !msg.includes(body.slice(0, 40)) ? ` ${body}` : ''}`;
}

async function streams(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(stdout);
  const v = j.streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1) || null;
  const a = j.streams.find((s) => s.codec_type === 'audio') || null;
  return { v, a, duration: Number(j.format.duration || v?.duration || a?.duration || 0) };
}

/** Mean and peak level of a file's audio in dB (ffmpeg volumedetect). Digital silence reads as -91 dB. */
export async function audioLevel(file) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { allowFail: true });
  const mean = stderr.match(/mean_volume:\s*(-?[\d.]+|-inf)/), max = stderr.match(/max_volume:\s*(-?[\d.]+|-inf)/);
  const num = (m) => (!m ? null : m[1] === '-inf' ? -120 : Number(m[1]));
  return { mean: num(mean), max: num(max) };
}

/** Integrated loudness of a file in LUFS (EBU R128), or null when it cannot be measured. */
export async function loudness(file) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { allowFail: true, maxBuffer: 32 * 1024 * 1024 });
  const m = stderr.slice(stderr.lastIndexOf('Summary:')).match(/I:\s*(-?[\d.]+)\s*LUFS/);
  return m ? Number(m[1]) : null;
}

const audioCodec = (file) => ({ '.wav': ['-c:a', 'pcm_s16le'], '.flac': ['-c:a', 'flac'], '.mp3': ['-c:a', 'libmp3lame', '-b:a', '192k'], '.m4a': ['-c:a', 'aac', '-b:a', '192k'], '.aac': ['-c:a', 'aac', '-b:a', '192k'] }[path.extname(file).toLowerCase()] || ['-c:a', 'pcm_s16le']);

// ---------- 1. sound bed from the picture ----------

/**
 * A sound-effects and ambience track generated from what is on screen: footsteps, impacts, whooshes, room tone.
 * No music and no speech are asked for. The result is exactly as long as the video and sits at about -20 LUFS,
 * ready to be mixed under a voiceover. Use a .wav outFile for a sample-exact length (mp3 / m4a add encoder padding).
 *
 * Limits: Mirelo SFX 2.0 takes 1–600 s in one request (a 28 s film is one call); a longer picture, or a model with a
 * shorter limit (MMAudio: 30 s), is cut into equal chunks that are generated one after another and joined.
 *
 * → { file, model, seconds, cost, ms, chunks, lufs, sourceLufs, meanDb, peakDb, cached }   Throws when nothing usable comes back.
 * `cost` is what this call spent (0 when the answer came from the cache).
 */
export async function sfxBed(videoFile, outFile, { prompt = '', onStatus, model } = {}) {
  const t0 = Date.now();
  if (!fs.existsSync(videoFile)) throw new Error(`sfxBed: no such video: ${videoFile}`);
  const src = await streams(videoFile);
  if (!src.v) throw new Error('sfxBed: the input has no picture to make sound from');
  const seconds = src.duration;
  if (!(seconds >= 1)) throw new Error(`sfxBed: the video is ${seconds.toFixed(2)}s long; the sound models need at least 1s of picture`);
  const dir = workDir(videoFile, 'sfx');
  const order = model ? [model] : sfxOrder();
  const problems = [];
  let cost = 0; // everything paid in this call, including a model whose answer was thrown away

  for (const id of order) {
    const m = SFX_BED_MODELS[id];
    if (!m) { problems.push(`${id}: not a known sound model`); continue; }
    try {
      // equal chunks no longer than the model takes (one chunk for anything a model accepts whole)
      const n = Math.max(1, Math.ceil(seconds / m.maxSeconds));
      const len = seconds / n;
      const parts = []; let cached = true;
      for (let i = 0; i < n; i++) {
        const start = i * len;
        // a small silent proxy of the picture: quick to upload, and no voice or music in it for the model to copy
        const proxy = path.join(dir, `picture-${n}-${i}.mp4`);
        if (!fs.existsSync(proxy)) {
          const tmp = proxy.replace(/\.mp4$/, '.tmp.mp4');
          await ffmpeg([...(n > 1 ? ['-ss', start.toFixed(3)] : []), '-i', videoFile, ...(n > 1 ? ['-t', len.toFixed(3)] : []), '-an', '-vf', "scale='min(540,iw)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tmp]);
          fs.renameSync(tmp, proxy);
        }
        onStatus?.(n > 1 ? `SFX ${i + 1}/${n}` : 'SFX');
        const video_url = await falUpload(proxy);
        const usd = m.perSecond * Math.max(m.minSeconds, len);
        const r = await falPatient(id, m.input(video_url, len, prompt), { onStatus, cost: usd, what: `a ${len.toFixed(0)}s sound-effects bed` });
        if (!r.cached) { cost += usd; cached = false; }
        const url = m.url(r.data);
        if (!url) throw new Error('no audio came back');
        const raw = path.join(dir, `raw-${hash(id)}-${n}-${i}${/\.(mp4|mov|webm)(\?|$)/i.test(url) ? '.mp4' : path.extname(new URL(url).pathname) || '.wav'}`);
        await download(url, raw);
        const got = await streams(raw);
        if (!got.a) throw new Error('the model answered without an audio track');
        if (got.duration < len * 0.5) throw new Error(`only ${got.duration.toFixed(1)}s of sound came back for ${len.toFixed(1)}s of picture`);
        parts.push({ raw, len });
      }

      // join the chunks at their exact lengths (short fades at the joins so they do not click)
      const joined = path.join(dir, `joined-${hash(id)}.wav`);
      if (parts.length === 1) await ffmpeg(['-i', parts[0].raw, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', joined]);
      else {
        const chain = parts.map((p, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${p.len.toFixed(3)},atrim=0:${p.len.toFixed(3)},afade=t=in:d=0.03,afade=t=out:st=${(p.len - 0.03).toFixed(3)}:d=0.03[a${i}]`).join(';');
        await ffmpeg([...parts.flatMap((p) => ['-i', p.raw]), '-filter_complex', `${chain};${parts.map((_, i) => `[a${i}]`).join('')}concat=n=${parts.length}:v=0:a=1[out]`, '-map', '[out]', '-c:a', 'pcm_s16le', joined]);
      }

      // is there actually sound in it?
      const level = await audioLevel(joined);
      if (level.mean == null || level.mean < -60) throw new Error(`the track is silent (mean ${level.mean ?? '?'} dB)`);

      // loudness: measure, then normalise to -20 LUFS in one linear move (two-pass loudnorm), cut or pad to the picture's length
      const target = { I: -20, TP: -2, LRA: 11 };
      let norm = `loudnorm=I=${target.I}:TP=${target.TP}:LRA=${target.LRA}`;
      let measured = null;
      try {
        const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', joined, '-af', `${norm}:print_format=json`, '-f', 'null', '-'], { allowFail: true });
        measured = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
        if ([measured.input_i, measured.input_tp, measured.input_lra, measured.input_thresh].every((x) => Number.isFinite(Number(x))))
          norm += `:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${Number.isFinite(Number(measured.target_offset)) ? measured.target_offset : 0}:linear=true`;
      } catch { /* single-pass loudnorm is still fine */ }
      const D = seconds.toFixed(3);
      const tmpOut = path.join(dir, `bed-${hash(id)}${path.extname(outFile) || '.wav'}`);
      await ffmpeg(['-i', joined, '-af', `${norm},aresample=48000,apad=whole_dur=${D},atrim=0:${D},afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, seconds - 0.06).toFixed(3)}:d=0.06`, '-ar', '48000', '-ac', '2', ...audioCodec(outFile), tmpOut]);

      // check what we are about to hand back
      const fin = await streams(tmpOut); const finLevel = await audioLevel(tmpOut);
      if (!fin.a) throw new Error('the finished track has no audio stream');
      if (Math.abs(fin.duration - seconds) > 0.08) throw new Error(`the finished track is ${fin.duration.toFixed(2)}s, the picture is ${seconds.toFixed(2)}s`);
      if (finLevel.mean == null || finLevel.mean < -60) throw new Error('the finished track is silent');
      ensureDir(path.dirname(path.resolve(outFile))); fs.copyFileSync(tmpOut, outFile);
      const out = { file: outFile, model: id, seconds: round(fin.duration, 3), cost: round(cost, 3), ms: Date.now() - t0, chunks: parts.length, lufs: await loudness(tmpOut), sourceLufs: measured && Number.isFinite(Number(measured.input_i)) ? Number(measured.input_i) : null, meanDb: finLevel.mean, peakDb: finLevel.max, cached };
      traceTool('finish.sfx_bed', { video: videoFile, prompt, model: id }, out, out.ms);
      return out;
    } catch (e) {
      if (e instanceof BudgetError) throw e; // no money for this: do not try the next model either
      problems.push(`${id}: ${why(e)}`);
      onStatus?.(`SFX_FALLBACK: ${String(e.message || e).slice(0, 80)}`);
    }
  }
  traceTool('finish.sfx_bed', { video: videoFile, prompt }, { error: problems });
  throw new Error(`sfxBed: no usable sound bed — ${problems.join(' | ')}`);
}

// ---------- 2. upscale ----------

/**
 * Upscale a film with a real video upscaler (720×1280 → 1080×1920 by default) and keep its audio: the picture comes
 * from the model, the sound is the ORIGINAL track re-muxed untouched. The result is checked (decodes, exact size,
 * same length within 0.2 s, audio present if the input had it). Throws on any failure: keep the original then.
 *
 * `height` is the output height; the width follows the input's aspect ratio.
 * → { file, model, width, height, seconds, cost, ms, cached, reencoded, returned, hasAudio }
 * `cost` is what this call spent (0 when the answer came from the cache).
 */
export async function upscaleVideo(videoFile, outFile, { height = 1920, onStatus, model } = {}) {
  const t0 = Date.now();
  if (!fs.existsSync(videoFile)) throw new Error(`upscaleVideo: no such video: ${videoFile}`);
  const src = await probe(videoFile);
  if (!src.hasVideo || !src.width || !src.height) throw new Error('upscaleVideo: the input has no picture');
  const outH = Math.round(height / 2) * 2;
  const outW = Math.round((src.width * outH) / src.height / 2) * 2;
  const factor = outH / src.height;
  if (factor <= 1.01) throw new Error(`upscaleVideo: the input is already ${src.width}x${src.height}; nothing to upscale to ${outW}x${outH}`);
  const frames = Math.round(src.duration * (src.fps || 24));
  const meta = { seconds: src.duration, frames, outW, outH, factor, fps: src.fps || 24, outShort: Math.min(outW, outH) };
  const dir = workDir(videoFile, 'up' + outH);
  const order = model ? [model] : upscaleOrder();
  const problems = [];
  const portrait = src.height >= src.width;
  const base = await verifyVideo(videoFile, { minSeconds: 0, portrait }); // how dark the film itself is, so a dark film is not mistaken for a broken upscale
  let cost = 0; // everything paid in this call, including a model whose answer was thrown away

  for (const id of order) {
    const m = UPSCALE_MODELS[id];
    if (!m) { problems.push(`${id}: not a known upscaler`); continue; }
    try {
      onStatus?.('UPSCALE');
      const video_url = await falUpload(videoFile);
      const usd = m.cost(meta);
      const r = await falPatient(id, m.input(video_url, meta), { onStatus, cost: usd, what: `a ${src.duration.toFixed(0)}s upscale to ${outW}x${outH}` });
      if (!r.cached) cost += usd;
      const url = r.data?.video?.url;
      if (!url) throw new Error('no video came back');
      const raw = path.join(dir, `raw-${hash(id)}.mp4`);
      await download(url, raw);

      // 1. does it decode, is it long enough, is it no blacker than the film it was made from
      const check = await verifyVideo(raw, { minSeconds: Math.max(0.5, src.duration - 0.2), portrait });
      const wrong = check.problems.filter((p) => !(/is black$/.test(p) && check.blackFraction <= base.blackFraction + 0.15));
      if (wrong.length) throw new Error(`the upscaled video failed verification: ${wrong.join('; ')}`);
      const got = await streams(raw);
      const [fn, fd] = String(got.v.avg_frame_rate || '0/1').split('/').map(Number); const gotFps = fd ? fn / fd : 0;
      // 2. is it really bigger, and the same shape
      if (got.v.height < src.height * 1.2) throw new Error(`the model returned ${got.v.width}x${got.v.height}, not an upscale of ${src.width}x${src.height}`);
      if (Math.abs(got.v.width / got.v.height - outW / outH) > 0.02) throw new Error(`the model changed the shape of the picture (${got.v.width}x${got.v.height})`);
      if (Math.abs(got.duration - src.duration) > 0.2) throw new Error(`the upscaled video is ${got.duration.toFixed(2)}s, the original is ${src.duration.toFixed(2)}s`);

      // 3. finish: exact size, a codec every player takes, and the original audio back under it
      const exact = got.v.width === outW && got.v.height === outH;
      const plain = got.v.codec_name === 'h264' && /^yuvj?420p$/.test(got.v.pix_fmt || '') && Math.abs(gotFps - meta.fps) < 0.02;
      const reencoded = !(exact && plain);
      const tmpOut = path.join(dir, `out-${hash(id)}.mp4`);
      const vArgs = reencoded
        ? ['-vf', `scale=${outW}:${outH}:flags=lanczos,fps=${meta.fps},format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16']
        : ['-c:v', 'copy'];
      const aArgs = src.hasAudio ? ['-map', '1:a:0', ...(/^(aac|mp3)$/.test(src.acodec || '') ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'])] : ['-an'];
      await ffmpeg(['-i', raw, ...(src.hasAudio ? ['-i', videoFile] : []), '-map', '0:v:0', ...vArgs, ...aArgs, '-movflags', '+faststart', tmpOut]);

      // 4. check the file we are about to hand back
      const fin = await streams(tmpOut);
      const bad = [];
      if (!fin.v) bad.push('no video stream');
      else if (fin.v.width !== outW || fin.v.height !== outH) bad.push(`size is ${fin.v.width}x${fin.v.height}, wanted ${outW}x${outH}`);
      if (Math.abs(fin.duration - src.duration) > 0.2) bad.push(`length is ${fin.duration.toFixed(2)}s, the original is ${src.duration.toFixed(2)}s`);
      if (src.hasAudio && !fin.a) bad.push('the audio was lost');
      const { code } = await run('ffmpeg', ['-v', 'error', '-i', tmpOut, '-map', '0:v:0', '-frames:v', '12', '-f', 'null', '-'], { allowFail: true });
      if (code !== 0) bad.push('the finished file does not decode');
      if (bad.length) throw new Error(bad.join('; '));

      ensureDir(path.dirname(path.resolve(outFile))); fs.copyFileSync(tmpOut, outFile);
      const out = { file: outFile, model: id, width: outW, height: outH, seconds: round(fin.duration, 3), cost: round(cost, 3), ms: Date.now() - t0, cached: !!r.cached, reencoded, returned: `${got.v.width}x${got.v.height} ${got.v.codec_name}`, hasAudio: !!fin.a };
      traceTool('finish.upscale', { video: videoFile, height: outH, model: id }, out, out.ms);
      return out;
    } catch (e) {
      if (e instanceof BudgetError) throw e;
      problems.push(`${id}: ${why(e)}`);
      onStatus?.(`UPSCALE_FALLBACK: ${String(e.message || e).slice(0, 80)}`);
    }
  }
  traceTool('finish.upscale', { video: videoFile, height: outH }, { error: problems });
  throw new Error(`upscaleVideo: no usable upscale — ${problems.join(' | ')}`);
}
