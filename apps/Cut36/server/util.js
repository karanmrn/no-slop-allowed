// Shared helpers: paths, env, JSON IO, process spawning, a machine-wide heavy-job gate.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { AsyncResource } from 'node:async_hooks';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.CUT36_DATA ? path.resolve(process.env.CUT36_DATA) : path.join(ROOT, 'runs');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
export const LIBRARY_DIR = path.join(ROOT, 'references');

export function loadEnv() {
  for (const f of [path.join(ROOT, '.env'), path.join(DATA_DIR, '.env')]) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}
loadEnv();
// the app serialises heavy work itself (gates + governor); engine-level file locks would only queue us behind unrelated jobs
if (!process.env.CUT36_NO_LOCK) process.env.CUT36_NO_LOCK = '1';

export const ensureDir = (d) => { fs.mkdirSync(d, { recursive: true }); return d; };
export const readJson = (f, fallback = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
export function writeJson(f, data) {
  ensureDir(path.dirname(f));
  const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, f);
}
export const uid = (n = 8) => crypto.randomBytes(n).toString('hex').slice(0, n);
export const hash = (s) => crypto.createHash('sha1').update(typeof s === 'string' ? s : JSON.stringify(s)).digest('hex').slice(0, 16);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
export const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'untitled';

/** Run a process, resolve { code, stdout, stderr }. Rejects on non-zero unless opts.allowFail. */
export function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: opts.cwd, env: opts.env || process.env });
    let stdout = '', stderr = '';
    const cap = opts.maxBuffer || 8 * 1024 * 1024;
    p.stdout.on('data', (d) => { if (stdout.length < cap) stdout += d; opts.onStdout?.(String(d)); });
    p.stderr.on('data', (d) => { if (stderr.length < cap) stderr += d; opts.onStderr?.(String(d)); });
    if (opts.signal) opts.signal.addEventListener('abort', () => p.kill('SIGKILL'), { once: true });
    p.on('error', (e) => reject(Object.assign(e, { stderrTail: stderr.slice(-2000) })));
    p.on('close', (code) => {
      if (code === 0 || opts.allowFail) return resolve({ code, stdout, stderr });
      const e = new Error(`${path.basename(cmd)} exited ${code}: ${stderr.trim().split('\n').slice(-4).join(' | ').slice(0, 700)}`);
      e.stderrTail = stderr.slice(-2500); e.code = code;
      reject(e);
    });
  });
}

/** Binary stdout capture (PCM, images). */
export function runBinary(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = []; let stderr = '';
    p.stdout.on('data', (d) => chunks.push(d));
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-400)}`))));
  });
}

/** Bounded concurrency gate. Renders are CPU/RAM heavy; laptops fall over if every shot renders at once. */
export function createGate(limit) {
  let active = 0; const queue = [];
  const next = () => { if (active >= limit || !queue.length) return; active++; const { fn, resolve, reject } = queue.shift(); fn().then(resolve, reject).finally(() => { active--; next(); }); };
  // bind: a queued job must run in the async context of whoever queued it (the tracer depends on that)
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn: AsyncResource.bind(fn), resolve, reject }); next(); });
}
export const HEAVY_LIMIT = Number(process.env.CUT36_PARALLEL || 2);
export const heavy = createGate(HEAVY_LIMIT);

export function fmtTime(s) { const m = Math.floor(s / 60); const r = s - m * 60; return `${m}:${r.toFixed(1).padStart(4, '0')}`; }
