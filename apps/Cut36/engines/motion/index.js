// Cut36 motion engine — deterministic HTML/GSAP compositions → video.
// A headless Chromium-family browser (Brave/Chrome/Chromium/Edge) seeks the composition
// frame by frame; frames stream straight into FFmpeg. Opaque → mp4, alpha → PNG sequence.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STYLE_KITS, resolveStyle } from './runtime/styles.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STAGE_URL = pathToFileURL(path.join(HERE, 'runtime', 'stage.html')).href;
const TEMPLATE_DIR = path.join(HERE, 'templates');

export { STYLE_KITS, resolveStyle };

export function findBrowser() {
  const candidates = [
    process.env.CUT36_CHROME,
    '/usr/bin/brave', '/opt/brave-bin/brave', '/usr/bin/brave-browser',
    '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  return candidates.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}

let browserPromise = null;
let idleTimer = null;
let active = 0;
const IDLE_MS = Number(process.env.CUT36_BROWSER_IDLE_MS || 45000);

async function getBrowser() {
  clearTimeout(idleTimer);
  if (!browserPromise) {
    const executablePath = findBrowser();
    if (!executablePath) throw new Error('No Chromium-family browser found. Install Chrome/Brave/Chromium or set CUT36_CHROME.');
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cut36-stage-'));
    browserPromise = puppeteer.launch({
      executablePath, headless: true, userDataDir,
      args: [
        '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1',
        '--allow-file-access-from-files', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        '--disable-component-update', '--disable-extensions', '--disable-sync', '--disable-features=Translate,BraveRewards,MediaRouter',
        '--font-render-hinting=none', '--enable-unsafe-swiftshader', '--password-store=basic',
      ],
    }).then((b) => {
      b.on('disconnected', () => { browserPromise = null; fs.rm(userDataDir, { recursive: true, force: true }, () => {}); });
      return b;
    }).catch((e) => { browserPromise = null; throw e; });
  }
  return browserPromise;
}

function release() {
  active = Math.max(0, active - 1);
  if (active === 0) { clearTimeout(idleTimer); idleTimer = setTimeout(() => closeMotionBrowser(), IDLE_MS); idleTimer.unref?.(); }
}

export async function closeMotionBrowser() {
  clearTimeout(idleTimer);
  const p = browserPromise; browserPromise = null;
  if (p) { try { (await p).close(); } catch {} }
}

/** Start the browser ahead of the first render (cuts ~1.5 s off the first motion shot). */
export function warmMotion() { active++; return getBrowser().then(() => release(), () => release()); }

async function openStage(spec, ctx) {
  const { width = 720, height = 1280, fps = 30, duration = 3, alpha = false } = ctx;
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    const job = {
      template: spec.template || null, props: spec.props || {}, html: spec.html || null, css: spec.css || null, js: spec.js || null,
      width, height, fps, duration, alpha, style: resolveStyle(spec.style || ctx.style), seed: spec.seed ?? ctx.seed ?? 7, allowUnsafe: !!spec.allowUnsafe,
    };
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.evaluateOnNewDocument((j) => { window.__JOB = j; }, job);
    await page.goto(STAGE_URL, { waitUntil: 'load', timeout: 30000 });
    const ok = await page.evaluate(() => window.__ready);
    if (!ok) {
      const err = await page.evaluate(() => window.__error);
      const e = new Error(`motion composition failed to build: ${String(err).split('\n').slice(0, 6).join('\n')}`);
      e.stderrTail = [String(err), ...errors].join('\n').slice(0, 3000);
      throw e;
    }
    page.__errors = errors;
    return page;
  } catch (e) { await page.close().catch(() => {}); throw e; }
}

/**
 * spec: { template?: string, props?: object, html?: string, css?: string, js?: string, style?: string|object, seed?, allowUnsafe? }
 * ctx:  { width=720, height=1280, fps=30, duration=3, outFile, alpha=false, framesDir?, onProgress?, signal?, style?, lint=true }
 * → { file, frames, seconds, fps, width, height, renderMs, msPerFrame, framesDir?, lint: [...] }
 */
export async function renderMotion(spec, ctx) {
  const { width = 720, height = 1280, fps = 30, duration = 3, outFile, alpha = false, onProgress, signal } = ctx;
  if (!outFile) throw new Error('renderMotion: ctx.outFile is required');
  const frames = Math.max(1, Math.round(duration * fps));
  const t0 = Date.now();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  active++;
  let page = null, ff = null;
  try {
    page = await openStage(spec, ctx);
    const client = await page.createCDPSession();
    let framesDir = null;
    if (alpha) {
      await client.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      framesDir = ctx.framesDir || outFile.replace(/\.[a-z0-9]+$/i, '') + '_frames';
      fs.rmSync(framesDir, { recursive: true, force: true });
      fs.mkdirSync(framesDir, { recursive: true });
    } else {
      ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
        '-vf', `scale=${width}:${height}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-r', String(fps), '-movflags', '+faststart', outFile],
        { stdio: ['pipe', 'ignore', 'pipe'] });
      ff.stderrText = '';
      ff.stderr.on('data', (d) => { ff.stderrText += d; });
      ff.stdin.on('error', () => {});
    }
    const lint = [];
    const lintAt = new Set(ctx.lint === false ? [] : [Math.floor(frames * 0.3), Math.floor(frames * 0.6), Math.floor(frames * 0.9)]);
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new Error('aborted');
      await page.evaluate((t) => window.__seek(t), i / fps);
      if (lintAt.has(i)) for (const issue of await page.evaluate(() => window.__lint())) lint.push({ ...issue, t: +(i / fps).toFixed(2) });
      const { data } = await client.send('Page.captureScreenshot', alpha ? { format: 'png', optimizeForSpeed: true } : { format: 'jpeg', quality: 93, optimizeForSpeed: true });
      const buf = Buffer.from(data, 'base64');
      if (alpha) fs.writeFileSync(path.join(framesDir, String(i).padStart(5, '0') + '.png'), buf);
      else if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (onProgress && (i % 5 === 0 || i === frames - 1)) onProgress((i + 1) / frames);
    }
    if (ff) {
      ff.stdin.end();
      const code = await new Promise((r) => ff.on('close', r));
      if (code !== 0) throw new Error('ffmpeg encode failed: ' + ff.stderrText.slice(-600));
    }
    const renderMs = Date.now() - t0;
    const seen = new Set();
    const uniqueLint = lint.filter((l) => { const k = l.kind + '|' + l.text; if (seen.has(k)) return false; seen.add(k); return true; });
    return { file: alpha ? null : outFile, frames, seconds: frames / fps, fps, width, height, renderMs, msPerFrame: Math.round(renderMs / frames), framesDir, lint: uniqueLint, pageErrors: page.__errors || [] };
  } catch (e) {
    if (ff) { try { ff.stdin.destroy(); ff.kill('SIGKILL'); } catch {} }
    throw e;
  } finally {
    if (page) await page.close().catch(() => {});
    release();
  }
}

/** One frame as PNG — fast look check for the director/critic and for MCP clients. */
export async function motionStill(spec, ctx) {
  const { time = 1, outFile, alpha = false } = ctx;
  active++;
  let page = null;
  try {
    page = await openStage(spec, ctx);
    await page.evaluate((t) => window.__seek(t), time);
    const lint = await page.evaluate(() => window.__lint());
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    await page.screenshot({ path: outFile, type: 'png', omitBackground: alpha });
    return { file: outFile, time, lint };
  } finally {
    if (page) await page.close().catch(() => {});
    release();
  }
}

let templateCache = null;
/** Template catalogue (id, label, description, bestFor, props) read from each template module's `meta` export. */
export async function listMotionTemplates() {
  if (templateCache) return templateCache;
  const out = [];
  if (fs.existsSync(TEMPLATE_DIR)) {
    for (const f of fs.readdirSync(TEMPLATE_DIR).filter((n) => n.endsWith('.js')).sort()) {
      try {
        const mod = await import(pathToFileURL(path.join(TEMPLATE_DIR, f)).href);
        if (mod.meta) out.push({ id: f.replace(/\.js$/, ''), ...mod.meta });
      } catch (e) { out.push({ id: f.replace(/\.js$/, ''), label: f, description: `(failed to load meta: ${e.message})`, broken: true }); }
    }
  }
  templateCache = out;
  return out;
}

export function motionInfo() {
  const browser = findBrowser();
  return { available: !!browser, browser, styles: Object.keys(STYLE_KITS) };
}
