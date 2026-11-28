// handmade/engine/core.mjs — a tiny frame-exact motion engine on a Skia canvas.
// A film is a module: export default { width, height, fps, duration, init?(env), draw(ctx, t, env) }.
// Films always draw in their own coordinate space; the renderer scales for previews.
import { createCanvas, GlobalFonts, Path2D, loadImage } from '@napi-rs/canvas';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export { createCanvas, Path2D, loadImage };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(HERE, '..', 'fonts');
let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  for (const f of fs.readdirSync(FONT_DIR)) {
    if (!/\.(ttf|otf)$/i.test(f)) continue;
    const m = /^([A-Za-z]+)-(.+)\.(ttf|otf)$/.exec(f);
    // one family per weight file, e.g. "Montserrat Black" — unambiguous on every platform
    GlobalFonts.registerFromPath(path.join(FONT_DIR, f), m ? `${m[1]} ${m[2]}` : path.parse(f).name);
  }
  for (const sys of ['/usr/share/fonts/inter/InterVariable.ttf', '/usr/share/fonts/TTF/JetBrainsMonoNerdFont-Medium.ttf', '/usr/share/fonts/TTF/JetBrainsMonoNerdFont-Bold.ttf']) {
    if (fs.existsSync(sys)) GlobalFonts.registerFromPath(sys, sys.includes('Inter') ? 'Inter' : sys.includes('Bold') ? 'JBMono Bold' : 'JBMono');
  }
  fontsReady = true;
}

// ---------- maths ----------
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = lerp;
/** normalised progress of t through [a,b], clamped */
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const remap = (t, a, b, c, d, ease) => { const p = seg(t, a, b); return lerp(c, d, ease ? ease(p) : p); };
export const TAU = Math.PI * 2;
export const rad = (deg) => (deg * Math.PI) / 180;

export const E = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inQuart: (t) => t * t * t * t,
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  inOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
  inExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inOutExpo: (t) => (t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  inBack: (t, s = 1.70158) => (s + 1) * t * t * t - s * t * t,
  outElastic: (t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
  /** damped spring 0→1 with overshoot; f = oscillations, d = damping */
  spring: (t, f = 2.2, d = 6) => 1 - Math.exp(-d * t) * Math.cos(TAU * f * t),
  /** hard snap: fast attack, tiny overshoot, settle */
  snap: (t) => E.outBack(E.outCubic(t), 1.2),
  /** 0→1→0 bump */
  bump: (t) => Math.sin(Math.PI * clamp(t)),
  steps: (n) => (t) => Math.floor(t * n) / n,
};

/** impact shake: decaying offset after an event at t0 */
export function shake(t, t0, amp = 18, dur = 0.22, seed = 1) {
  const p = (t - t0) / dur;
  if (p < 0 || p > 1) return [0, 0];
  const k = amp * Math.pow(1 - p, 2);
  const a = Math.sin((t - t0) * 97 + seed * 12.9898) * 43758.5453;
  const b = Math.sin((t - t0) * 131 + seed * 78.233) * 12543.123;
  return [((a - Math.floor(a)) * 2 - 1) * k, ((b - Math.floor(b)) * 2 - 1) * k];
}

export function rng(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(f.range(a, b + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  return f;
}

// ---------- layers ----------
const pool = new Map();
/** reusable offscreen canvas, cleared; key keeps separate buffers apart */
export function layer(key, w, h) {
  const k = `${key}:${w}x${h}`;
  let c = pool.get(k);
  if (!c) { c = createCanvas(w, h); pool.set(k, c); }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
  x.clearRect(0, 0, w, h);
  return [c, x];
}
const cache = new Map();
/** build-once cache for static textures */
export function cached(key, build) { if (!cache.has(key)) cache.set(key, build()); return cache.get(key); }

// ---------- timeline ----------
/** cuts: [{ name, at, draw(ctx, lt, env, cut) }] — picks the active cut, lt = local time */
export function runCuts(cuts, ctx, t, env) {
  let i = cuts.length - 1;
  while (i > 0 && t < cuts[i].at) i--;
  const c = cuts[i];
  const end = i + 1 < cuts.length ? cuts[i + 1].at : env.duration;
  c.draw(ctx, t - c.at, env, { index: i, at: c.at, end, len: end - c.at, name: c.name });
  return i;
}
