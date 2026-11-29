// stride.mjs — one clock for everything: the stride phase as a function of film time, the leg poses
// that follow from it, the load on the Air unit, and the step count. Phase 0 = near heel strike;
// one cycle = 0.5 s of real time. Screen rate = 1 / slow factor, so the HUD is arithmetically true.
import { A } from './pix.mjs';
import { SH, kneeOf } from './shoe.mjs';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
export const DUR = 15, CYCLE = 0.5, V = 520, DUTY = 0.32, X0 = 40, HIP = 250;

// ---------- playback rate ----------
// real 0-1.25 | smooth ramp to 1/64 by 2.0 | 64x to 6.0 | 32x to 10.0 | 8x, 4x for a quarter beat each | 2x to 13.0 | real
const RAMP_REAL = 0.21875; // seconds of real time spent inside the ramp, chosen so the heel lands exactly at 4.000 s
let GAMMA = 1; { let lo = 0.3, hi = 6; const integ = (g) => { let s = 0; const n = 2000; for (let i = 0; i < n; i++) s += Math.pow(64, -Math.pow((i + 0.5) / n, g)); return (s / n) * 0.75; }; for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (integ(mid) < RAMP_REAL) lo = mid; else hi = mid; } GAMMA = (lo + hi) / 2; }
export function rate(t) {
  t = ((t % DUR) + DUR) % DUR;
  if (t < 1.25) return 1; if (t < 2) return Math.pow(64, -Math.pow((t - 1.25) / 0.75, GAMMA));
  if (t < 6) return 1 / 64; if (t < 10) return 1 / 32; if (t < 10.25) return 1 / 8; if (t < 10.5) return 1 / 4; if (t < 13) return 1 / 2; return 1;
}
export const slowFactor = (t) => 1 / rate(t);
const STEP = 1 / 960, N = Math.round(DUR / STEP);
const PH = new Float64Array(N + 1); { let p = 0; for (let i = 0; i < N; i++) { PH[i] = p; p += (rate((i + 0.5) * STEP) * STEP) / CYCLE; } PH[N] = Math.round(p); }
export const TOTAL_CYCLES = PH[N];
/** stride phase in cycles (monotonic, 0 at t=0, TOTAL_CYCLES at t=15) */
export function phase(t) { const w = Math.floor(t / DUR); t -= w * DUR; const f = t / STEP, i = Math.min(N - 1, Math.floor(f)); return w * TOTAL_CYCLES + lerp(PH[i], PH[i + 1], f - i); }

// ---------- steps ----------
/** foot strikes (near at integer phase, far at half) since the cut-in at 2.0 s, continuing through the loop */
export function stepCount(t) {
  t = ((t % DUR) + DUR) % DUR; const strikes = (a, b) => Math.floor(2 * b + 1e-6) - Math.floor(2 * a + 1e-6);
  if (t >= 2) return strikes(phase(2), phase(t));
  return strikes(phase(2), TOTAL_CYCLES - 1e-5) + 1 + Math.floor(2 * phase(t) + 1e-6); // the strike at t=0 belongs to the new lap
}
/** times of every strike in the film: [{t, near}] */
export const STRIKES = (() => { const out = []; let last = Math.floor(2 * phase(0) - 1e-6); for (let i = 1; i <= N; i++) { const h = Math.floor(2 * PH[i] + 1e-9); if (h > last) { out.push({ t: Math.round(i * STEP * 240) / 240, near: h % 2 === 0, n: h }); last = h; } } if (!out.length || out[0].t > 0) out.unshift({ t: 0, near: true, n: 0 }); return out.filter((s) => s.t < DUR - 1e-6); })();

// ---------- load on the unit over a stance (phase in cycles since that foot's strike) ----------
const LOAD = [[0, 0], [0.012, 0.42], [0.03, 0.86], [0.047, 1], [0.058, 0.93], [0.07, 0.95], [0.14, 0.9], [0.1875, 0.55], [0.215, 0.12], [0.228, 0], [0.243, -0.09], [0.258, 0.03], [0.272, 0], [0.4, 0]];
function curve(K, x) { if (x <= K[0][0]) return K[0][1]; for (let i = 0; i + 1 < K.length; i++) if (x <= K[i + 1][0]) { const a = K[i], b = K[i + 1], p = K[Math.max(0, i - 1)], q = K[Math.min(K.length - 1, i + 2)]; const h = b[0] - a[0], u = (x - a[0]) / h; const m0 = ((b[1] - p[1]) / (b[0] - p[0] || 1)) * h, m1 = ((q[1] - a[1]) / (q[0] - a[0] || 1)) * h; const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b[1] + (u3 - u2) * m1; } return K[K.length - 1][1]; }
export const loadAt = (f) => (f < 0 || f > 0.4 ? 0 : curve(LOAD, f));

// ---------- leg pose ----------
const frac = (x) => x - Math.floor(x);
export const hipY = (ph) => -(HIP + 6 * Math.cos(4 * Math.PI * (frac(ph) - 0.16) + Math.PI));
function stancePose(f) { // f in [0, DUTY]
  const gx = X0 - V * f; let pitch = 0, piv = SH.heel;
  if (f < 0.035) { const u = f / 0.035; pitch = -0.245 * (1 - u) * (1 - u); piv = SH.heel; } else if (f > 0.2) { pitch = 1.01 * Math.pow((f - 0.2) / (DUTY - 0.2), 2.4); piv = SH.ball; }
  const M = A.chain(A.tr(gx + piv[0], 0), A.rot(pitch), A.tr(-piv[0], -piv[1]));
  return { M, pitch, ankle: A.ap(M, SH.ankle), ground: true };
}
// swing keys: phase, ankle x (ahead of the hip), ankle height above the ground, shoe pitch
const SW = (() => { const a = stancePose(DUTY - 0.03), b = stancePose(DUTY), c = stancePose(0), d = stancePose(0.03); const k = (f, p) => [f, p.ankle[0], -p.ankle[1], p.pitch];
  return [k(DUTY - 0.03, a), k(DUTY, b), [0.42, -80, 104, 1.42], [0.53, -62, 136, 1.3], [0.66, 0, 120, 0.6], [0.79, 56, 92, -0.06], [0.9, 72, 64, -0.27], [1, c.ankle[0], -c.ankle[1], c.pitch], [1.03, d.ankle[0], -d.ankle[1], d.pitch]]; })();
function swingPose(f) { let i = 1; while (i + 2 < SW.length && f > SW[i + 1][0]) i++; const a = SW[i], b = SW[i + 1], p = SW[i - 1], q = SW[Math.min(SW.length - 1, i + 2)]; const h = b[0] - a[0], u = (f - a[0]) / h, u2 = u * u, u3 = u2 * u; const out = [];
  for (let j = 1; j <= 3; j++) { const m0 = ((b[j] - p[j]) / (b[0] - p[0])) * h, m1 = ((q[j] - a[j]) / ((q[0] - a[0]) || 1)) * h; out.push((2 * u3 - 3 * u2 + 1) * a[j] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b[j] + (u3 - u2) * m1); }
  const ankle = [out[0], -out[1]], pitch = out[2]; const M = A.chain(A.tr(ankle[0], ankle[1]), A.rot(pitch), A.tr(-SH.ankle[0], -SH.ankle[1]));
  return { M, pitch, ankle, ground: false };
}
/** pose of one leg at stride phase ph (cycles): shoe matrix (local -> world, hip at x=0, ground y=0), ankle, knee, hip, load */
export function legPose(ph) {
  const f = frac(ph); const s = f <= DUTY ? stancePose(f) : swingPose(f); const hip = [0, hipY(ph)];
  // keep the leg reachable: if the ankle is too far, slide the hip toward it a touch (never happens with these keys, but be safe)
  const knee = kneeOf(hip, s.ankle);
  return { ...s, hip, knee, f, load: loadAt(f), height: Math.max(0, -A.ap(s.M, [30, 0])[1]) };
}
