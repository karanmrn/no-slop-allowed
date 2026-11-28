// Cut36 — Blender render engine (headless bpy → PNG frames → H.264 mp4).
// Node builtins only. See runner.py / lib/c36.py for the Python side.
//
//   renderBlender(spec, ctx)            one shot → mp4
//   renderBlenderBatch(jobs, opts)      many shots in ONE Blender process (one shader warm-up)
//   renderBlenderStill(spec, ctx)       one frame → png
//
// Env: CUT36_BLENDER (binary), CUT36_NO_LOCK=1 (never use flock; the app has its own gates),
//      CUT36_HEAVY_LOCK (lock file), CUT36_DRAFT_SCALE (default 0.75), CUT36_BLENDER_GPU (opengl|vulkan),
//      CUT36_KEEP_WORK=1 (keep temp work dirs).
import { spawn, execFile } from 'node:child_process';
import { promises as fsp, existsSync, accessSync, constants as FS } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const RUNNER = path.join(HERE, 'runner.py');
const TEMPLATE_DIR = path.join(HERE, 'templates');
const ENGINES = ['BLENDER_EEVEE', 'BLENDER_WORKBENCH', 'CYCLES'];

const PALETTE_PROP = { type: 'object', default: null, description: '{ bg, fg, accent } hex strings; omitted keys use the template defaults. The camera sees exactly `bg`, so it matches 2D shots using the same hex.' };
const SEED_PROP = { type: 'number', default: 7, description: 'random seed for layout / noise variation' };

export const BLENDER_TEMPLATES = [
  {
    id: 'text3d',
    label: '3D title reveal',
    description: 'Hero extruded, bevelled 3D title that fills ~80% of the frame width, centred slightly above the middle. Long single lines auto-wrap to 2–3 lines and each line is scaled to the same width (a typographic lock-up). Letters rise and tilt in with overshoot (already in motion on frame 1) while the camera slowly pushes in. Contrast against the background is derived from the palette, so it reads on dark and light backgrounds.',
    bestFor: ['launch title', 'hero word', 'wordmark', 'chapter card', 'big number', '1–4 word punchline'],
    limits: 'Text only (no icons, logos or images). Best with ≤ ~24 characters in total; sentences belong in the HTML engine. Max 3 lines.',
    engine: 'BLENDER_EEVEE',
    props: {
      text: { type: 'string', default: 'CUT36', description: '1–3 short lines; separate with \\n, or pass one line and let it auto-wrap' },
      material: {
        type: 'string', default: 'auto', enum: ['auto', 'chrome', 'gold', 'matte', 'neon', 'glass'],
        description: "auto = accent-coloured glossy letters with a glowing bevel edge on dark backgrounds, deep ink with accent sides on light ones (safest, most on-brand). chrome = polished silver (black chrome on light bg). gold = polished gold. matte = fg-coloured solid with accent sides. neon = glowing accent tubes with bloom (dark bg). glass = tinted translucent with bright edges.",
      },
      reveal: { type: 'string', default: 'letters', enum: ['letters', 'lines', 'none'], description: 'per-letter stagger, per-line, or static (camera move only)' },
      fit: { type: 'string', default: 'block', enum: ['block', 'uniform'], description: 'block = every line scaled to the full width; uniform = one size for all lines' },
      wrap: { type: 'boolean', default: true, description: 'auto-wrap a long single line into 2–3 lines for bigger letters' },
      font: { type: 'string', default: 'black', description: "'black'|'bold'|'serif'|'mono' or an absolute .ttf/.otf path" },
      depth: { type: 'number', default: 0.22, description: 'extrusion depth relative to letter height' },
      palette: PALETTE_PROP,
      seed: SEED_PROP,
    },
  },
  {
    id: 'wireframe',
    label: 'Wireframe object',
    description: 'Thin white line drawing of ONE object on pure black with deliberate negative space and one geometric change per shot. Even stroke weight, optional glowing focal dots. Very fast (Workbench).',
    bestFor: ['concept metaphor (door opening, box opening, stairs, phone)', 'tech / system / structure idea', 'minimal interstitial', 'background for a single line of text'],
    limits: 'Line art only: no fills, no textures, no text, one object. Shapes are the listed ones — it cannot draw arbitrary objects, characters or logos.',
    engine: 'BLENDER_WORKBENCH',
    props: {
      shape: {
        type: 'string', default: 'icosphere',
        enum: ['door', 'box', 'crate', 'phone', 'arch', 'stairs', 'ring', 'icosphere', 'torus', 'cube', 'cylinder', 'cone', 'monkey', 'gear', 'grid'],
        description: 'door = framed door with a panelled leaf on a hinge; box/crate = box with a hinged lid; phone = smartphone outline; arch = arched gateway; stairs = flight of steps; ring = hoop band; the rest are geometric solids (monkey = Suzanne head, grid = flat mesh)',
      },
      change: {
        type: 'string', default: 'auto', enum: ['auto', 'open', 'rotate', 'explode', 'subdivide', 'morph'],
        description: 'the one change of the shot. open = door swings open / lid lifts (door, box, crate only). rotate = one decisive eased half-turn. explode = faces fly apart. subdivide = mesh refines into a sphere. morph = blends to a second form. auto = open for door/box/crate, rotate for phone/arch/stairs/ring, explode otherwise',
      },
      placement: { type: 'string', default: 'center', enum: ['center', 'upper', 'lower'], description: 'where the object sits; upper/lower leave half the frame empty for text' },
      size: { type: 'number', default: 0.62, description: 'object width as a fraction of frame width (tall shapes are capped by height)' },
      stroke: { type: 'number', default: 1.0, description: 'stroke weight multiplier' },
      glow: { type: 'boolean', default: true, description: 'glowing focal dots (vertices / door knob / core) + soft bloom' },
      palette: PALETTE_PROP,
      seed: SEED_PROP,
    },
  },
  {
    id: 'phone',
    label: 'Floating phone',
    description: 'Procedural smartphone floating in a dark studio, ~3/4 of the frame height: emissive screen showing your screenshot (cover-fitted) or a gradient placeholder, slow turn toward camera + push-in, soft contact shadow, coloured rim light.',
    bestFor: ['app / product launch', 'UI showcase', 'screen recording hero frame'],
    limits: 'One phone, portrait, static screen image (no video on screen). Dark studio only — a light `bg` is not supported well.',
    engine: 'BLENDER_EEVEE',
    props: {
      screenImage: { type: 'string', default: null, description: 'absolute path to a portrait screenshot (png/jpg); cover-fitted (centre crop) to the 9:19.5 screen' },
      bodyColor: { type: 'string', default: '#1b1c20', description: 'phone body colour (hex)' },
      turn: { type: 'number', default: 34, description: 'degrees of yaw the phone swings through while settling' },
      size: { type: 'number', default: 0.74, description: 'phone height as a fraction of frame height at the end of the push-in' },
      palette: PALETTE_PROP,
      seed: SEED_PROP,
    },
  },
  {
    id: 'cards',
    label: 'Image cards',
    description: '1–6 images on rounded cards with a thin paper border that fan out, orbit or stack in depth.',
    bestFor: ['feature gallery', 'screenshots / portfolio', 'before-after set', 'moodboard'],
    limits: 'Images are centre-cropped to the card aspect (set cardAspect to match your images, e.g. 0.5625 for 9:16 screenshots). No captions.',
    engine: 'BLENDER_EEVEE',
    props: {
      images: { type: 'array', default: [], description: 'absolute image paths (1–6); gradient placeholders when empty' },
      count: { type: 'number', default: 4, description: 'number of placeholder cards when no images are given' },
      layout: { type: 'string', default: 'fan', enum: ['fan', 'orbit', 'stack'], description: 'fan = hand of cards spreading; orbit = carousel ring turning; stack = cascade dropping in with depth of field' },
      cardAspect: { type: 'number', default: 0.8, description: 'card width / height' },
      palette: PALETTE_PROP,
      seed: SEED_PROP,
    },
  },
  {
    id: 'abstract',
    label: 'Atmospheric background',
    description: 'Slow, seamlessly looping soft glowing form with moody two-tone lighting and bloom. Low detail, half the frame stays near-black for 2D typography.',
    bestFor: ['background plate behind text', 'intro / outro bed', 'quote card backdrop'],
    limits: 'Abstract only — no recognisable objects. Dark backgrounds only.',
    engine: 'BLENDER_EEVEE',
    props: {
      mood: { type: 'string', default: 'ember', enum: ['ember', 'ocean', 'violet', 'mono'], description: 'colour mood (palette.accent overrides the main colour)' },
      placement: { type: 'string', default: 'lower', enum: ['lower', 'upper', 'center'], description: 'where the form sits (text goes in the remaining space)' },
      intensity: { type: 'number', default: 1.0, description: 'displacement / motion amount' },
      palette: PALETTE_PROP,
      seed: SEED_PROP,
    },
  },
];

// ---------------------------------------------------------------------------------------------
export function blenderPath() {
  if (process.env.CUT36_BLENDER) return process.env.CUT36_BLENDER;
  const local = path.join(REPO, '.tools', 'blender', 'blender');
  if (existsSync(local)) return local;
  return 'blender';
}

function which(bin) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(dir, bin);
    try { accessSync(p, FS.X_OK); return p; } catch { /* next */ }
  }
  return null;
}

/**
 * Shared-machine politeness: `flock <repo>/.tools/heavy.lock nice -n 10 <cmd>`.
 * CUT36_NO_LOCK=1 → the command is spawned directly (no flock, no nice): the caller gates concurrency.
 */
function polite(cmd, args) {
  if (process.env.CUT36_NO_LOCK === '1' || process.platform === 'win32') return [cmd, args];
  let out = [cmd, ...args];
  if (which('nice')) out = ['nice', '-n', '10', ...out];
  const lock = process.env.CUT36_HEAVY_LOCK || path.join(REPO, '.tools', 'heavy.lock');
  if (which('flock') && existsSync(path.dirname(lock))) out = ['flock', lock, ...out];
  return [out[0], out.slice(1)];
}

let _queue = Promise.resolve();
/** Never run two Blender processes at once inside one Node process. */
function serial(fn) {
  const run = _queue.then(fn, fn);
  _queue = run.catch(() => {});
  return run;
}

function makeError(message, tail, extra = {}) {
  const err = new Error(message);
  err.stderrTail = Array.isArray(tail) ? tail.join('\n') : String(tail || '');
  Object.assign(err, extra);
  return err;
}

const tailOf = (text, n = 40) => String(text || '').split('\n').filter((l) => l.trim()).slice(-n).join('\n');
const NOISE = /^(\s*$|Fra:|Saved:|Time:|\d\d:\d\d\.\d+\s+(render|blend)\s+\|\s+(Saved|Fra|Time|Rendering|Sample))/;

function runProcess(cmd, args, { signal, onLine, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const [c, a] = polite(cmd, args);
    const child = spawn(c, a, { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    const tail = [];
    let aborted = false;
    const push = (line) => {
      if (onLine && onLine(line) === true) return;
      if (NOISE.test(line)) return;
      tail.push(line);
      if (tail.length > 40) tail.shift();
    };
    const feed = (stream) => {
      let buf = '';
      stream.setEncoding('utf8');
      stream.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { push(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
      });
      stream.on('end', () => { if (buf) push(buf); });
    };
    feed(child.stdout); feed(child.stderr);
    const kill = () => {
      aborted = true;
      try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* gone */ } }
      setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, 1500).unref();
    };
    if (signal) {
      if (signal.aborted) kill(); else signal.addEventListener('abort', kill, { once: true });
    }
    child.on('error', (e) => reject(makeError(`failed to start ${cmd}: ${e.message}`, tail)));
    child.on('close', (code, sig) => {
      if (signal) signal.removeEventListener('abort', kill);
      resolve({ code, sig, tail, aborted });
    });
  });
}

const even = (n, d) => { const v = Math.max(2, Math.round(Number(n) || d)); return v - (v % 2); };

function normCtx(ctx = {}) {
  const fps = Number(ctx.fps) > 0 ? Number(ctx.fps) : 30;
  const duration = Number(ctx.duration) > 0 ? Number(ctx.duration) : 2.0;
  return {
    ...ctx,
    width: even(ctx.width, 720),
    height: even(ctx.height, 1280),
    fps,
    duration,
    frames: Math.max(1, Math.round(duration * fps)),
    quality: ctx.quality === 'final' ? 'final' : 'draft',
    alpha: !!ctx.alpha,
  };
}

/** Draft videos render at 0.75× and are upscaled (lanczos) in the encode; stills, alpha and final render 1:1. */
function renderSize(c, kind) {
  const k = Number(process.env.CUT36_DRAFT_SCALE) > 0 ? Math.min(1, Number(process.env.CUT36_DRAFT_SCALE)) : 0.75;
  if (kind !== 'video' || c.quality !== 'draft' || c.alpha || k >= 1) return { rw: c.width, rh: c.height };
  return { rw: even(c.width * k, c.width), rh: even(c.height * k, c.height) };
}

function engineOrder(c) {
  const forced = c.engine && ENGINES.includes(c.engine) ? c.engine : null;
  return forced ? [forced, ...ENGINES.filter((e) => e !== forced)] : [...ENGINES];
}

async function encode(item) {
  const { c, outFile, desc, rw, rh } = item;
  await fsp.mkdir(path.dirname(outFile), { recursive: true });
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-framerate', String(c.fps), '-start_number', '1', '-i', path.join(desc.framesDir, 'f_%04d.png')];
  const scale = rw !== c.width || rh !== c.height ? `scale=${c.width}:${c.height}:flags=lanczos,` : '';
  if (c.alpha) {
    args.push('-f', 'lavfi', '-i', `color=c=black:s=${rw}x${rh}:r=${c.fps}`, '-filter_complex', `[1:v][0:v]overlay=shortest=1:format=auto,${scale}format=yuv420p[v]`, '-map', '[v]');
  } else if (scale) {
    args.push('-vf', `${scale}format=yuv420p`);
  }
  args.push('-frames:v', String(c.frames), '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', outFile);
  const r = await runProcess('ffmpeg', args, {});
  if (r.code !== 0) throw makeError('ffmpeg encode failed', r.tail, { phase: 'encode' });
}

const safeProgress = (c, f, note) => { if (typeof c.onProgress === 'function') { try { c.onProgress(f, note); } catch { /* ignore */ } } };

/** Turn a finished Blender job into its public result (encode, move frames, clean up). */
async function finalize(item) {
  const { c, desc, kind } = item;
  const res = JSON.parse(await fsp.readFile(desc.resultFile, 'utf8'));
  if (kind === 'still') {
    if (!existsSync(item.outFile)) throw makeError('Blender wrote no still', '', { phase: 'render' });
    safeProgress(c, 1, 'done');
    return { file: item.outFile, frame: desc.still.frame, time: (desc.still.frame - 1) / c.fps, fps: c.fps, width: c.width, height: c.height, engine: res.engine, renderMs: Date.now() - item.t0 };
  }
  const have = (await fsp.readdir(desc.framesDir)).filter((f) => /^f_\d+\.png$/.test(f)).length;
  if (have < c.frames) throw makeError(`Blender wrote ${have}/${c.frames} frames`, '', { phase: 'render' });
  safeProgress(c, 0.95, 'encoding');
  await encode(item);
  let framesDir;
  if (c.alpha) {
    framesDir = c.workDir ? desc.framesDir : item.outFile.replace(/\.[^.]+$/, '') + '_frames';
    if (framesDir !== desc.framesDir) {
      await fsp.rm(framesDir, { recursive: true, force: true });
      await fsp.cp(desc.framesDir, framesDir, { recursive: true });
    }
  } else if (c.keepFrames) {
    framesDir = desc.framesDir;
  } else {
    await fsp.rm(desc.framesDir, { recursive: true, force: true }).catch(() => {});
  }
  safeProgress(c, 1, 'done');
  return {
    file: item.outFile, frames: c.frames, seconds: c.frames / c.fps, fps: c.fps, width: c.width, height: c.height,
    engine: res.engine, renderMs: Date.now() - item.t0,
    secPerFrame: res.secPerFrame, firstFrameSeconds: res.firstFrameSeconds, renderWidth: item.rw, renderHeight: item.rh,
    ...(framesDir ? { framesDir } : {}),
  };
}

async function prepareItem(job, index, batchDir) {
  const spec = job?.spec;
  const kind = job?.still ? 'still' : 'video';
  const c = normCtx(job?.ctx);
  const item = { index, kind, c, t0: Date.now() };
  if (!spec || (!spec.template && !spec.script)) throw makeError('spec needs a template id or a script', '');
  if (!c.outFile) throw makeError('ctx.outFile is required', '');
  item.outFile = path.resolve(kind === 'still' && !/\.png$/i.test(c.outFile) ? `${c.outFile}.png` : c.outFile);
  item.ownWork = !c.workDir;
  item.workDir = c.workDir ? path.resolve(c.workDir) : path.join(batchDir, `job${index}`);
  await fsp.mkdir(item.workDir, { recursive: true });
  await fsp.mkdir(path.dirname(item.outFile), { recursive: true });
  const { rw, rh } = renderSize(c, kind);
  item.rw = rw; item.rh = rh;
  const desc = {
    index, props: spec.props || {},
    width: rw, height: rh, fps: c.fps, duration: c.duration, frames: c.frames,
    quality: c.quality, alpha: c.alpha,
    framesDir: path.join(item.workDir, 'frames'),
    resultFile: path.join(item.workDir, 'result.json'),
    errorFile: path.join(item.workDir, 'error.txt'),
    engines: engineOrder(c),
  };
  if (kind === 'still') {
    const time = Math.min(Math.max(0, Number(job.ctx?.time ?? c.duration * 0.75)), c.duration);
    desc.still = { frame: Math.min(c.frames, Math.max(1, Math.round(time * c.fps) + 1)), file: item.outFile };
  }
  if (spec.script) {
    desc.scriptFile = path.join(item.workDir, 'custom_build.py');
    await fsp.writeFile(desc.scriptFile, String(spec.script));
  } else {
    const id = String(spec.template);
    if (!/^[a-z0-9_-]+$/i.test(id) || !existsSync(path.join(TEMPLATE_DIR, `${id}.py`))) {
      throw makeError(`unknown Blender template "${id}" (have: ${BLENDER_TEMPLATES.map((t) => t.id).join(', ')})`, '');
    }
    desc.template = id;
  }
  await Promise.all([fsp.rm(desc.framesDir, { recursive: true, force: true }), fsp.rm(desc.resultFile, { force: true }), fsp.rm(desc.errorFile, { force: true })]);
  item.desc = desc;
  return item;
}

const failed = (e) => ({ error: e?.message || String(e), stderrTail: e?.stderrTail || '', ...(e?.phase ? { phase: e.phase } : {}), ...(e?.aborted ? { aborted: true } : {}) });

async function runBatch(jobs, opts = {}) {
  const list = Array.isArray(jobs) ? jobs : [];
  const results = new Array(list.length).fill(null);
  if (!list.length) return results;
  const signal = opts.signal || (list.length === 1 ? list[0]?.ctx?.signal : undefined);
  const batchDir = path.join(os.tmpdir(), `cut36-blender-${randomBytes(5).toString('hex')}`);
  await fsp.mkdir(batchDir, { recursive: true });
  const items = [];
  try {
    for (let i = 0; i < list.length; i++) {
      try { items[i] = await prepareItem(list[i], i, batchDir); } catch (e) { results[i] = failed(e); }
    }
    const overall = (i, f, note) => { if (typeof opts.onProgress === 'function') { try { opts.onProgress((i + f) / list.length, note, i); } catch { /* ignore */ } } };
    const finals = new Map();
    const startFinalize = (i) => {
      if (finals.has(i) || results[i]) return;
      finals.set(i, finalize(items[i]).then((r) => { results[i] = r; overall(i, 1, 'done'); }, (e) => { results[i] = failed(e); }));
    };
    const batchFile = path.join(batchDir, 'batch.json');
    const gpu = process.env.CUT36_BLENDER_GPU || 'opengl';
    let pending = items.filter(Boolean).map((it) => it.index);
    for (let attempt = 0; pending.length && attempt < list.length * ENGINES.length + 1; attempt++) {
      await fsp.writeFile(batchFile, JSON.stringify({ jobs: pending.map((i) => items[i].desc) }, null, 1));
      let cur = -1;
      let curEngine = null;
      const args = ['-b', '--factory-startup', '--gpu-backend', gpu, '--python-exit-code', '1', '--python', RUNNER, '--', batchFile];
      const { code, sig, tail, aborted } = await runProcess(blenderPath(), args, {
        signal,
        onLine: (line) => {
          if (!line.startsWith('C36_')) return false;
          let m;
          if ((m = /^C36_PROGRESS (\d+)\/(\d+) (\S+)/.exec(line))) {
            curEngine = m[3];
            if (cur >= 0) {
              const f = Math.min(0.94, (Number(m[1]) / Number(m[2])) * 0.94);
              safeProgress(items[cur].c, f, `frame ${m[1]}/${m[2]} (${curEngine})`);
              overall(cur, f, `job ${cur + 1}/${list.length} frame ${m[1]}/${m[2]}`);
            }
            return true;
          }
          if ((m = /^C36_JOB_START (\d+)/.exec(line))) { cur = Number(m[1]); curEngine = items[cur].desc.engines[0]; if (list.length > 1) items[cur].t0 = Date.now(); return true; }
          if ((m = /^C36_JOB_DONE (\d+)/.exec(line))) { startFinalize(Number(m[1])); return true; }
          if ((m = /^C36_ENGINE_FAILED (\S+):/.exec(line))) { const e = items[cur]?.desc.engines; if (e) curEngine = e[e.indexOf(m[1]) + 1] || curEngine; return false; }
          if (/^C36_BUILT/.test(line)) { if (cur >= 0) safeProgress(items[cur].c, 0.02, 'scene built'); return true; }
          return /^C36_(JOB_ERROR|BATCH_END)/.test(line);
        },
      });
      const next = [];
      for (const i of pending) {
        const it = items[i];
        if (results[i] || finals.has(i)) continue;
        if (existsSync(it.desc.resultFile)) { startFinalize(i); continue; }
        if (existsSync(it.desc.errorFile)) {
          const text = await fsp.readFile(it.desc.errorFile, 'utf8').catch(() => '');
          const build = !/^\[(BLENDER_|CYCLES)/m.test(text);
          results[i] = failed(makeError(build ? 'Blender build() failed — see stderrTail' : 'Blender render failed on every engine — see stderrTail', tailOf(text), { phase: build ? 'build' : 'render' }));
          continue;
        }
        if (aborted || signal?.aborted) { results[i] = failed(makeError('Blender render aborted', tail, { aborted: true })); continue; }
        if (i === cur) {
          // the process died while this job was rendering (GPU/driver crash): drop that engine and retry
          const e = it.desc.engines;
          it.desc.engines = e.slice(Math.max(0, e.indexOf(curEngine)) + 1);
          if (!it.desc.engines.length) {
            results[i] = failed(makeError('Blender crashed on every engine — see stderrTail', [...tail, `[cut36] blender exited code=${code} signal=${sig}`], { phase: 'render' }));
            continue;
          }
        } else if (cur === -1 && code !== 0) {
          // Blender never reached the first job (bad binary, missing runner, python error at import)
          results[i] = failed(makeError(`Blender failed to start (code=${code} signal=${sig})`, tail, { phase: 'start' }));
          continue;
        } else if (code === 0) {
          results[i] = failed(makeError('Blender finished without rendering this job', tail, { phase: 'render' }));
          continue;
        }
        next.push(i);
      }
      pending = next;
    }
    for (const i of pending) if (!results[i] && !finals.has(i)) results[i] = failed(makeError('Blender render gave up after repeated crashes', '', { phase: 'render' }));
    await Promise.all(finals.values());
    return results;
  } finally {
    if (process.env.CUT36_KEEP_WORK !== '1') await fsp.rm(batchDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Render several shots in ONE Blender process (one EEVEE shader warm-up, one lock acquisition).
 * jobs: [{ spec, ctx, still?: boolean }] — same spec/ctx shapes as renderBlender (still:true → one PNG at ctx.time).
 * opts: { signal?: AbortSignal, onProgress?: (fraction, note, jobIndex) => void }
 * Resolves an array aligned with `jobs`: the renderBlender result, or { error, stderrTail, phase? } for a failed job.
 * One failing job never sinks the others; ctx.onProgress still fires per job.
 */
export async function renderBlenderBatch(jobs, opts = {}) {
  return serial(() => runBatch(jobs, opts));
}

function unwrap(r) {
  if (!r || r.error) throw makeError(r?.error || 'Blender render failed', r?.stderrTail || '', { phase: r?.phase, aborted: r?.aborted });
  return r;
}

export async function renderBlender(spec, ctx) {
  const [r] = await renderBlenderBatch([{ spec, ctx }]);
  return unwrap(r);
}

/** One frame at ctx.time seconds → PNG at ctx.outFile. Same spec/ctx as renderBlender. */
export async function renderBlenderStill(spec, ctx) {
  const [r] = await renderBlenderBatch([{ spec, ctx, still: true }]);
  return unwrap(r);
}

let _info;
export async function blenderInfo() {
  if (_info) return _info;
  const p = blenderPath();
  const info = await new Promise((resolve) => {
    execFile(p, ['--version'], { timeout: 20000 }, (err, stdout) => {
      const m = /Blender\s+(\d+\.\d+(?:\.\d+)?)/.exec(String(stdout || ''));
      if (err || !m) return resolve({ available: false, version: null, path: p, engines: [], defaultEngine: null, error: err ? err.message : 'could not parse version' });
      resolve({
        available: true, version: m[1], path: p,
        engines: [...ENGINES], defaultEngine: 'BLENDER_EEVEE',
        notes: 'EEVEE (headless OpenGL) is the default; flat/graphic templates prefer Workbench; Cycles CPU is the last-resort fallback. Each Blender process pays one EEVEE shader warm-up — use renderBlenderBatch to share it across shots. Draft videos render at 0.75× and are upscaled.',
        ffmpeg: !!which('ffmpeg'),
      });
    });
  });
  if (info.available) _info = info;
  return info;
}
