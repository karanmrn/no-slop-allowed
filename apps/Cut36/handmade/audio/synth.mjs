#!/usr/bin/env node
// handmade/audio/synth.mjs — offline, sample-accurate synthesiser + mixer. Pure Node, no packages, no samples.
//
//   node handmade/audio/synth.mjs <score.mjs> --out <file.wav>
//        [--solo bus,bus] [--mute bus,bus]   render only / all but some buses (reverb returns stay in unless muted)
//        [--stems <dir>]                     also write one WAV per bus (post bus effects, at the master gain, unlimited)
//        [--report <file.json>]              write the mix report and the event log (voice, time) as JSON
//
// Output is always 48 kHz, 16-bit, stereo PCM. Rendering is deterministic: all noise comes from seeded generators.
//
// A SCORE is an ES module whose default export (or named exports) is
//   { bpm, duration, seed?, master?, build(S) }
//     bpm       tempo, only used for the helpers S.beat / S.grid
//     duration  seconds; the file is exactly this long
//     seed      integer, changes every noise source at once
//     master    { lufs: -14 | null, ceiling: -1.0 (dBTP), clip: 0, hp: 20, gain: 1, fade: 0.3, tail: 0.05, release: 0.12 }
//               lufs: integrated loudness target, reached by driving the limiter (null = fixed `gain`)
//               clip: soft-knee clipper before the limiter, knee this many dB under the ceiling (0 = off)
//               hp: high-pass on the mix in Hz, removes DC and subsonics (0 = off)
//               fade/tail: the last `tail` seconds are digital silence, reached by a `fade` seconds raised-cosine
//     build(S)  places sound. S is a Session:
//
//   S.bus(name, { gain, hp, lp, drive, duck: { by: 'kick', depth, attack, hold, release } })   declare a mix bus
//        per bus, in this order: hp/lp filters -> drive (soft clip) -> bus effects -> sidechain duck -> gain
//        duck: the bus dips by `depth` whenever a voice fires the named trigger (every kick fires 'kick')
//   S.reverb(name, { t60, damp, size, predelay, hp, gain })                                    declare a reverb return
//   S.<voice>(t, { ...params, gain, pan, send, bus })       every voice starts on the exact sample round(t * 48000)
//        send: 0.2 (to the first reverb) or { hall: 0.3, room: 0.1 };  pan: -1 .. 1;  bus: overrides the voice default
//        pitch: `note` ('F1', 'Ab3', MIDI number) or `f` in Hz
//   voices (each is documented where it is defined, below):
//        drums   kick  snare  clap  hat({ open })
//        tonal   sub (808 drop)  bass (reese | saw)  stab (detuned saw chord)  pluck  stinger (cold FM bell + sub)
//        motion  riser(t0, t1)  downlifter(t, dur)  revCymbal(tEnd, dur)  whoosh(t0, t1)  scrape(t0, t1)
//        hits    impact  slam (type)  step (sneaker)  shatter (glass)  shutter  blip  tick  lock (target)  boing (spring)
//        quiet   key (keyboard)  rim  bell (mellow FM chime)  vox (vowel chord stab)  air(t0, t1) (noise bed with fades)
//   bus effects, applied at mixdown in the order they were declared (bus may be 'master', before the loudness stage):
//   S.stutter(t, { bus, slice, repeats, from, decay, gain })  glitch: repeat a slice of what is already on the bus
//   S.tapeStop(t, { bus, dur, mute })                       decelerate the bus to a halt, then `mute` seconds of nothing
//   S.automate(bus, [[t, gain], ...])                       gain breakpoints (linear between, held outside)
//   S.fx(bus, (L, R) => { ... })                            anything else, in place
//   helpers: S.beat (seconds), S.grid(from, to, step, fn), S.trigger(name, t), S.rand(tag[, t]) seeded generator
//
//   A score may import { note, hz, db, rng, ... } from this file. The mix report printed after a render says how hard the
//   clipper and limiter worked; handmade/audio/verify.mjs measures the result against the score's sync points.
//
// Everything here is film-agnostic; the picture-specific part lives in the score (see handmade/nike/score.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const SR = 48000;
const TAU = Math.PI * 2;

// ───────────────────────── maths ─────────────────────────
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
/** exponential interpolation, for frequencies */
export const xerp = (a, b, t) => a * Math.pow(b / a, t);
export const db = (d) => Math.pow(10, d / 20);
export const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-12));
export const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'F1' | 'Ab3' | 'C#4' | 60  ->  MIDI number */
export function note(n) {
  if (typeof n === 'number') return n;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  if (!m) throw new Error(`bad note name "${n}"`);
  return SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1);
}
/** voice pitch: o.f in Hz wins, else o.note (name or MIDI), else the default in Hz */
const pitch = (o, def) => (o.f !== undefined ? o.f : o.note !== undefined ? hz(note(o.note)) : def);
const len = (sec) => Math.max(1, Math.ceil(sec * SR));
/** exponential decay that is 60 dB down after T seconds */
export const t60 = (t, T) => Math.exp((-6.9078 * t) / T);
/** gate of `dur` seconds, linear attack/decay to sustain level s, linear release after the gate */
export function adsr(t, dur, a = 0.005, d = 0.1, s = 0.7, r = 0.05) {
  if (t < 0 || t > dur + r) return 0;
  let v = t < a ? t / a : t < a + d ? 1 - ((1 - s) * (t - a)) / d : s;
  if (t > dur) v *= 1 - (t - dur) / r;
  return v;
}
/** tanh saturation normalised so ±1 stays ±1 */
export const softclip = (x, drive = 1) => (drive < 0.02 ? x : Math.tanh(x * drive) / Math.tanh(drive));

/** seeded generator (mulberry32): r() 0..1, r.bi() -1..1, r.range(a,b) */
export function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.bi = () => r() * 2 - 1;
  r.range = (lo, hi) => lo + (hi - lo) * r();
  return r;
}
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ───────────────────────── filters ─────────────────────────
export class OnePole {
  constructor(fc, hp = false) { this.z = 0; this.hp = hp; this.set(fc); }
  set(fc) { this.a = Math.exp((-TAU * clamp(fc, 1, SR * 0.49)) / SR); }
  run(x) { this.z = x + this.a * (this.z - x); return this.hp ? x - this.z : this.z; }
}
/** RBJ biquad: 'lp' | 'hp' | 'bp' (0 dB peak) | 'notch' | 'peak' | 'loshelf' | 'hishelf' */
export class Biquad {
  constructor(type, fc, q = 0.7071, gainDb = 0) { this.z1 = 0; this.z2 = 0; if (type) this.set(type, fc, q, gainDb); }
  static raw(b0, b1, b2, a1, a2) { const f = new Biquad(); Object.assign(f, { b0, b1, b2, a1, a2 }); return f; }
  set(type, fc, q = 0.7071, gainDb = 0) {
    const w = (TAU * clamp(fc, 5, SR * 0.49)) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'notch') { b0 = 1; b1 = -2 * c; b2 = 1; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else if (type === 'loshelf' || type === 'hishelf') {
      const k = 2 * Math.sqrt(A) * al, sg = type === 'loshelf' ? 1 : -1;
      b0 = A * ((A + 1) - sg * (A - 1) * c + k); b1 = sg * 2 * A * ((A - 1) - sg * (A + 1) * c); b2 = A * ((A + 1) - sg * (A - 1) * c - k);
      a0 = (A + 1) + sg * (A - 1) * c + k; a1 = -sg * 2 * ((A - 1) + sg * (A + 1) * c); a2 = (A + 1) + sg * (A - 1) * c - k;
    } else throw new Error(`biquad type "${type}"`);
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
/** state-variable filter (trapezoidal), safe to sweep every sample. run(x) returns the low-pass; .bp (unity peak) and .hp are set too */
export class SVF {
  constructor(fc = 1000, q = 0.7071) { this.c1 = 0; this.c2 = 0; this.lp = 0; this.bp = 0; this.hp = 0; this.set(fc, q); }
  set(fc, q = this.q) { this.q = q; const g = Math.tan((Math.PI * clamp(fc, 10, SR * 0.45)) / SR); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) {
    const v3 = x - this.c2, v1 = this.a1 * this.c1 + this.a2 * v3, v2 = this.c2 + this.a2 * this.c1 + this.a3 * v3;
    this.c1 = 2 * v1 - this.c1; this.c2 = 2 * v2 - this.c2;
    this.lp = v2; this.bp = this.k * v1; this.hp = x - this.k * v1 - v2;
    return v2;
  }
}
class Allpass {
  constructor(n, g = 0.6) { this.buf = new Float64Array(n); this.i = 0; this.g = g; }
  run(x) { const d = this.buf[this.i]; const y = d - this.g * x; this.buf[this.i] = x + this.g * y; if (++this.i === this.buf.length) this.i = 0; return y; }
}

// ───────────────────────── oscillators ─────────────────────────
const blep = (p, dt) => (p < dt ? ((p /= dt), p + p - p * p - 1) : p > 1 - dt ? ((p = (p - 1) / dt), p * p + p + p + 1) : 0);
/** band-limited saw; run(f) advances one sample at frequency f */
export class Saw {
  constructor(phase = 0) { this.p = phase % 1; }
  run(f) { const dt = f / SR; this.p += dt; if (this.p >= 1) this.p -= 1; return 2 * this.p - 1 - blep(this.p, dt); }
}
/** band-limited square */
export class Square {
  constructor(phase = 0) { this.p = phase % 1; }
  run(f) { const dt = f / SR; this.p += dt; if (this.p >= 1) this.p -= 1; let q = this.p + 0.5; if (q >= 1) q -= 1; return (this.p < 0.5 ? 1 : -1) + blep(this.p, dt) - blep(q, dt); }
}
/** the six detuned squares of an analogue hi-hat/cymbal, band-passed into metal, plus hiss. Returns a mono source */
function metal(n, R, tune = 1, hiss = 0.35) {
  const fr = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.5 * tune), ph = fr.map(() => R());
  const b1 = new Biquad('bp', 7100 * Math.sqrt(tune), 1.4), b2 = new Biquad('bp', 3440 * Math.sqrt(tune), 2.2), h1 = new Biquad('hp', 5600, 0.8), h2 = new Biquad('hp', 7800, 0.7);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < 6; k++) { ph[k] += fr[k] / SR; if (ph[k] >= 1) ph[k] -= 1; s += ph[k] < 0.5 ? 1 : -1; }
    s /= 6;
    out[i] = h1.run(b1.run(s) * 1.6 + b2.run(s) * 0.5) * 3 + h2.run(R.bi()) * hiss;
  }
  return out;
}
/** scale buffer(s) so the largest sample is `peak` */
function norm(bufs, peak = 0.9) {
  let m = 0; for (const b of bufs) for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > m) m = a; }
  if (m > 1e-9) { const g = peak / m; for (const b of bufs) for (let i = 0; i < b.length; i++) b[i] *= g; }
  return bufs;
}
const panLR = (p) => { const th = ((clamp(p, -1, 1) + 1) * Math.PI) / 4; return [Math.cos(th) * Math.SQRT2, Math.sin(th) * Math.SQRT2]; };

// ───────────────────────── reverb (8-line feedback delay network) ─────────────────────────
const isPrime = (n) => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
const nextPrime = (n) => { while (!isPrime(n)) n++; return n; };
export function fdnReverb(inL, inR, { t60: T = 1.4, damp = 6000, size = 1, predelay = 0.012, hp = 200 } = {}) {
  const N = inL.length, K = 8;
  const lens = [1087, 1283, 1447, 1663, 1867, 2053, 2251, 2399].map((l) => nextPrime(Math.round(l * size)));
  const lines = lens.map((l) => new Float64Array(l)), idx = new Int32Array(K), lp = new Float64Array(K), v = new Float64Array(K);
  const g = lens.map((l) => Math.pow(10, (-3 * l) / (T * SR)));
  const a = Math.exp((-TAU * damp) / SR), pre = Math.round(predelay * SR);
  const hL = new Biquad('hp', hp), hR = new Biquad('hp', hp);
  const apL = [211, 139, 83, 47].map((n) => new Allpass(n)), apR = [223, 149, 89, 53].map((n) => new Allpass(n));
  const outL = new Float64Array(N), outR = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let xl = i >= pre ? inL[i - pre] : 0, xr = i >= pre ? inR[i - pre] : 0;
    xl = hL.run(xl); xr = hR.run(xr);
    for (let k = 0; k < 4; k++) { xl = apL[k].run(xl); xr = apR[k].run(xr); }
    let sum = 0;
    for (let k = 0; k < K; k++) { const d = lines[k][idx[k]]; lp[k] = d + a * (lp[k] - d); v[k] = lp[k] * g[k]; sum += v[k]; }
    sum *= 2 / K; // Householder reflection: lossless mixing of the eight lines
    let ol = 0, or = 0;
    for (let k = 0; k < K; k++) {
      lines[k][idx[k]] = (k & 1 ? xr : xl) * 0.5 + v[k] - sum; if (++idx[k] === lens[k]) idx[k] = 0;
      if (k & 1) or += k & 2 ? -v[k] : v[k]; else ol += k & 2 ? -v[k] : v[k];
    }
    outL[i] = ol * 0.4; outR[i] = or * 0.4;
  }
  return [outL, outR];
}

// ───────────────────────── metering, limiting ─────────────────────────
/** ITU-R BS.1770 momentary blocks (400 ms, 100 ms hop) and gated integrated loudness, 48 kHz */
export function loudness(L, R) {
  const kw = () => [Biquad.raw(1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), Biquad.raw(1, -2, 1, -1.99004745483398, 0.99007225036621)];
  const [l1, l2] = kw(), [r1, r2] = kw();
  const N = L.length, hop = SR / 10, nb = Math.max(0, Math.floor(N / hop) - 3), e = new Float64Array(Math.ceil(N / hop));
  for (let i = 0; i < N; i++) { const a = l2.run(l1.run(L[i])), b = r2.run(r1.run(R[i])); e[(i / hop) | 0] += a * a + b * b; }
  const z = new Float64Array(nb);
  for (let j = 0; j < nb; j++) z[j] = (e[j] + e[j + 1] + e[j + 2] + e[j + 3]) / (4 * hop);
  const lk = (x) => -0.691 + 10 * Math.log10(Math.max(x, 1e-12));
  const mean = (th) => { let s = 0, c = 0; for (let j = 0; j < nb; j++) if (lk(z[j]) > th) { s += z[j]; c++; } return c ? s / c : 0; };
  const integrated = lk(mean(Math.max(-70, lk(mean(-70)) - 10)));
  return { integrated, momentary: Array.from(z, lk), hop: 0.1 };
}
/** per-sample inter-sample peak: the largest magnitude, over both channels, of each sample and of the three points a 4x
 *  oversampler (24-tap Kaiser-windowed sinc per phase) puts between it and the next. Quiet stretches (below `floor`) are not interpolated */
export function peakEnvelope(L, R, floor = 0) {
  const T = 12, beta = 8.6, i0 = (x) => { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (x / (2 * k)) ** 2; s += t; } return s; };
  const taps = [1, 2, 3].map((p) => { const h = new Float64Array(2 * T); for (let k = -T + 1; k <= T; k++) { const u = p / 4 - k; h[k + T - 1] = (Math.sin(Math.PI * u) / (Math.PI * u)) * (i0(beta * Math.sqrt(Math.max(0, 1 - (u / T) ** 2))) / i0(beta)); } return h; });
  const N = L.length, P = new Float64Array(N);
  for (const x of [L, R]) {
    for (let i = 0; i < N; i++) {
      let a = Math.abs(x[i]);
      if (Math.max(a, Math.abs(x[i - 1] || 0), Math.abs(x[i + 1] || 0), Math.abs(x[i + 2] || 0)) > floor && i >= T && i < N - T) {
        for (let p = 0; p < 3; p++) { const h = taps[p]; let v = 0; for (let k = 0; k < 2 * T; k++) v += x[i + k - T + 1] * h[k]; v = Math.abs(v); if (v > a) a = v; }
      }
      if (a > P[i]) P[i] = a;
    }
  }
  return P;
}
/** inter-sample (true) peak of a stereo pair, linear */
export function truePeak(L, R) { const P = peakEnvelope(L, R); let m = 0; for (let i = 0; i < P.length; i++) if (P[i] > m) m = P[i]; return m; }
/** look-ahead brickwall limiter, in place, acting on the inter-sample peak. Returns gain-reduction statistics */
export function limiter(L, R, ceil, { lookahead = 0.005, release = 0.12 } = {}) {
  const N = L.length, W = Math.round(lookahead * SR), raw = peakEnvelope(L, R, ceil * 0.35), hold = new Float64Array(N);
  for (let i = 0; i < N; i++) raw[i] = raw[i] > ceil ? ceil / raw[i] : 1;
  // hold[i] = min(raw[i .. i+W]): the gain every sample in the window ahead will need
  const dq = new Int32Array(N); let head = 0, tail = 0, j = 0;
  for (let i = 0; i < N; i++) {
    const end = Math.min(N - 1, i + W);
    for (; j <= end; j++) { while (tail > head && raw[dq[tail - 1]] >= raw[j]) tail--; dq[tail++] = j; }
    while (dq[head] < i) head++;
    hold[i] = raw[dq[head]];
  }
  const rc = 1 - Math.exp(-1 / (release * SR)); let g = 1;
  for (let i = 0; i < N; i++) { const h = hold[i]; g = h < g ? h : g + (h - g) * rc; raw[i] = g; }
  // a moving average over the look-ahead turns the instant drop into a ramp that completes before the peak
  let acc = 0, maxGr = 1, busy = 0;
  for (let i = 0; i < N; i++) {
    acc += raw[i]; if (i >= W) acc -= raw[i - W];
    const s = acc / Math.min(i + 1, W);
    L[i] *= s; R[i] *= s; if (s < maxGr) maxGr = s; if (s < 0.944) busy++;
  }
  return { maxReductionDb: -toDb(maxGr), over0p5dB: busy / N };
}
/** soft-knee clipper, in place: untouched below `knee` dB under the ceiling, folded smoothly so nothing passes ceiling + 0.5 dB.
 *  Takes the tops off drum transients so the limiter does not have to duck the whole mix for them. Returns the fraction of samples shaped */
export function softKnee(L, R, ceil, knee) {
  const T = ceil * db(-knee), C = ceil * db(0.5), span = C - T; let n = 0;
  for (const x of [L, R]) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > T) { x[i] = Math.sign(x[i]) * (T + span * Math.tanh((a - T) / span)); n++; } }
  return n / (2 * L.length);
}

// ───────────────────────── bus effects ─────────────────────────
function stutterFx(L, R, { at, slice, repeats, from = at, decay = 1, gain = 1, fade = 0.0015 }) {
  const n = Math.round(slice * SR), s0 = Math.round(from * SR), d0 = Math.round(at * SR), nf = Math.max(1, Math.min(n >> 1, Math.round(fade * SR))), N = L.length, end = d0 + repeats * n;
  const sl = new Float64Array(n), sr = new Float64Array(n);
  for (let i = 0; i < n; i++) { const j = s0 + i; if (j >= 0 && j < N) { sl[i] = L[j]; sr[i] = R[j]; } }
  const keepL = L.slice(Math.max(0, end - nf), Math.max(0, end)), keepR = R.slice(Math.max(0, end - nf), Math.max(0, end));   // what the region ends on, to cross back into
  for (let r = 0; r < repeats; r++) {
    const g = gain * Math.pow(decay, r);
    for (let i = 0; i < n; i++) { const j = d0 + r * n + i; if (j < 0 || j >= N) continue; const w = Math.min(1, (i + 1) / nf, (n - i) / nf) * g; L[j] = sl[i] * w; R[j] = sr[i] * w; }
  }
  // the last slice fades out while the untouched audio fades in, so the region ends exactly on the original (a hit placed there keeps its attack)
  for (let i = 0; i < keepL.length; i++) { const j = end - nf + i; if (j >= 0 && j < N) { L[j] += keepL[i] * (i / nf); R[j] += keepR[i] * (i / nf); } }
}
function tapeStopFx(L, R, { at, dur, mute = 0, curve = 1.6 }) {
  const i0 = Math.round(at * SR), n = Math.round(dur * SR), N = L.length, m = Math.round(mute * SR), nf = Math.min(m, Math.round(0.002 * SR));
  const sl = L.slice(i0, i0 + n + 1), sr = R.slice(i0, i0 + n + 1);
  let pos = 0;
  for (let i = 0; i < n && i0 + i < N; i++) {
    const x = i / n, k = pos | 0, fr = pos - k, a = Math.sqrt(1 - x);
    L[i0 + i] = ((sl[k] || 0) * (1 - fr) + (sl[k + 1] || 0) * fr) * a; R[i0 + i] = ((sr[k] || 0) * (1 - fr) + (sr[k + 1] || 0) * fr) * a;
    pos += Math.pow(1 - x, curve);
  }
  // silence for `mute`, its last 2 ms easing back in so that whatever starts at the end of the mute is untouched
  for (let i = 0; i < m && i0 + n + i < N; i++) { const w = i < m - nf ? 0 : (i - (m - nf)) / nf; L[i0 + n + i] *= w; R[i0 + n + i] *= w; }
}
function automateFx(L, R, pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0]); let k = 0;
  for (let i = 0; i < L.length; i++) {
    const t = i / SR; while (k < p.length - 1 && t >= p[k + 1][0]) k++;
    const g = t <= p[0][0] ? p[0][1] : k >= p.length - 1 ? p[p.length - 1][1] : lerp(p[k][1], p[k + 1][1], (t - p[k][0]) / (p[k + 1][0] - p[k][0]));
    L[i] *= g; R[i] *= g;
  }
}

// ───────────────────────── session ─────────────────────────
export class Session {
  constructor({ bpm = 120, duration, seed = 1, solo = null, mute = null }) {
    Object.assign(this, { sr: SR, bpm, beat: 60 / bpm, duration, seed, solo, mute });
    this.n = Math.round(duration * SR);
    this.buses = new Map(); this.masterPost = []; this.triggers = {}; this.events = []; this._count = {};
  }
  bus(name, o = {}) {
    if (!this.buses.has(name)) this.buses.set(name, { name, kind: 'bus', L: new Float64Array(this.n), R: new Float64Array(this.n), post: [], o: {} });
    const b = this.buses.get(name); Object.assign(b.o, o); return b;
  }
  reverb(name, o = {}) { const b = this.bus(name, o); if (b.kind !== 'reverb') { b.kind = 'reverb'; this.firstReverb ||= name; } return b; }
  live(name) { const b = this.buses.get(name), rev = b && b.kind === 'reverb'; return (rev || !this.solo || this.solo.includes(name)) && !(this.mute && this.mute.includes(name)); }
  /** a fresh deterministic noise source. Voices pass their start time, so a sound's noise depends only on what and when it is:
   *  adding or moving one event never changes the grain of another. Without a time, successive calls with the same tag differ */
  rand(tag, t) { const key = t === undefined ? tag : `${tag}@${Math.round(t * SR)}`, c = (this._count[key] = (this._count[key] || 0) + 1); return rng(hash(`${key}#${c}`) ^ Math.imul(this.seed | 0, 0x9E3779B1)); }
  log(voice, t, more) { this.events.push({ voice, t: +t.toFixed(5), ...more }); }
  trigger(name, t, amount = 1) { (this.triggers[name] ||= []).push([t, amount]); }
  /** call fn(t, k) for every grid point phase + k*step inside [from, to) */
  grid(from, to, step, fn, phase = 0) { for (let k = Math.ceil((from - phase) / step - 1e-9); phase + k * step < to - 1e-9; k++) fn(+(phase + k * step).toFixed(6), k); }
  /** mix a rendered buffer into a bus at time t (mono: pass R = null). The first sample lands on round(t * 48000) */
  put(busName, t, L, R, { gain = 1, pan = 0, send = 0, fadeOut = 0.004 } = {}) {
    if (!this.live(busName)) return;
    const b = this.bus(busName), N = this.n, n = L.length, i0 = Math.round(t * SR), nf = Math.min(n, Math.round(fadeOut * SR));
    let gl, gr;
    if (R) { gl = gain * Math.min(1, 1 - pan); gr = gain * Math.min(1, 1 + pan); } else { const p = panLR(pan); gl = gain * p[0]; gr = gain * p[1]; R = L; }
    const sends = (typeof send === 'number' ? (send && this.firstReverb ? [[this.firstReverb, send]] : []) : Object.entries(send)).filter(([nm, a]) => a && this.live(nm)).map(([nm, a]) => [this.reverb(nm), a]);
    for (const [rv] of sends) { rv.inL ||= new Float64Array(N); rv.inR ||= new Float64Array(N); }
    for (let i = 0; i < n; i++) {
      const j = i0 + i; if (j < 0) continue; if (j >= N) break;
      const f = i >= n - nf ? (n - 1 - i) / nf : 1, l = L[i] * gl * f, r = R[i] * gr * f;
      b.L[j] += l; b.R[j] += r;
      for (let s = 0; s < sends.length; s++) { sends[s][0].inL[j] += l * sends[s][1]; sends[s][0].inR[j] += r * sends[s][1]; }
    }
  }
  _post(bus, fn) { if (bus === 'master') this.masterPost.push(fn); else this.bus(bus).post.push(fn); }
  fx(bus, fn) { this._post(bus, fn); }
  automate(bus, pts) { this._post(bus, (L, R) => automateFx(L, R, pts)); }
  stutter(t, { bus = 'master', slice = 0.03, repeats = 4, from = t, decay = 1, gain = 1, fade = 0.0015 } = {}) {
    this._post(bus, (L, R) => stutterFx(L, R, { at: t, slice, repeats, from, decay, gain, fade }));
    for (let r = 0; r < repeats; r++) this.log('stutter', t + r * slice, { bus });
  }
  tapeStop(t, { bus = 'master', dur = 0.25, mute = 0, curve = 1.6 } = {}) { this._post(bus, (L, R) => tapeStopFx(L, R, { at: t, dur, mute, curve })); this.log('tapeStop', t, { bus }); }

  /** bus effects, reverbs, ducking, sum, loudness, limiter, tail. Returns { L, R, report, stems } */
  mix(master = {}) {
    const { lufs = -14, ceiling = -1.0, gain = 1, clip = 0, hp = 20, fade = 0.3, tail = 0.05, release = 0.12 } = master;
    const N = this.n, mL = new Float64Array(N), mR = new Float64Array(N), report = { buses: {} }, stems = {};
    for (const b of this.buses.values()) {
      const o = b.o;
      if (b.kind === 'reverb') { if (!b.inL) continue; [b.L, b.R] = fdnReverb(b.inL, b.inR, o); }
      for (const [type, fc] of [['hp', o.hp], ['lp', o.lp]]) { if (!fc || b.kind === 'reverb') continue; const fl = new Biquad(type, fc), fr = new Biquad(type, fc); for (let i = 0; i < N; i++) { b.L[i] = fl.run(b.L[i]); b.R[i] = fr.run(b.R[i]); } }
      if (o.drive) for (let i = 0; i < N; i++) { b.L[i] = softclip(b.L[i], o.drive); b.R[i] = softclip(b.R[i], o.drive); }
      for (const fn of b.post) fn(b.L, b.R);
      if (o.duck) {
        const { by = 'kick', depth = 0.7, attack = 0.006, hold = 0.02, release: rel = 0.22 } = o.duck, env = new Float32Array(N), na = Math.round(attack * SR), nh = Math.round(hold * SR), tau = (rel / 4) * SR, nr = Math.round(rel * 1.6 * SR);
        for (const [t, amt] of this.triggers[by] || []) {
          const i0 = Math.round(t * SR);
          for (let i = -na; i < nh + nr; i++) { const j = i0 + i; if (j < 0 || j >= N) continue; const e = (i < 0 ? (i + na) / na : i < nh ? 1 : Math.exp(-(i - nh) / tau)) * amt; if (e > env[j]) env[j] = e; }
        }
        for (let i = 0; i < N; i++) { const g = 1 - depth * env[i]; b.L[i] *= g; b.R[i] *= g; }
      }
      const g = o.gain ?? 1; let pk = 0, sq = 0;
      for (let i = 0; i < N; i++) { const l = b.L[i] * g, r = b.R[i] * g; mL[i] += l; mR[i] += r; const a = Math.max(Math.abs(l), Math.abs(r)); if (a > pk) pk = a; sq += l * l + r * r; }
      report.buses[b.name] = { peakDb: +toDb(pk).toFixed(1), rmsDb: +(10 * Math.log10(sq / (2 * N) + 1e-12)).toFixed(1) };
      stems[b.name] = { L: b.L, R: b.R, gain: g };
    }
    for (const fn of this.masterPost) fn(mL, mR);
    if (hp) { const fl = new Biquad('hp', hp), fr = new Biquad('hp', hp); for (let i = 0; i < N; i++) { mL[i] = fl.run(mL[i]); mR[i] = fr.run(mR[i]); } }   // no DC, no subsonic ballast
    // the end: a raised-cosine fade into `tail` seconds of exact zeros
    const iz = N - Math.round(tail * SR), nfd = Math.round(fade * SR);
    for (let i = Math.max(0, iz - nfd); i < N; i++) { const w = i >= iz ? 0 : 0.5 * (1 + Math.cos((Math.PI * (i - (iz - nfd))) / nfd)); mL[i] *= w; mR[i] *= w; }
    // loudness: raise the gain into the clipper + limiter until the integrated level sits on the target, the inter-sample peak under the ceiling
    const ceil = db(ceiling - 0.3), tpMax = db(ceiling - 0.2); let g = gain, L, R, lim, loud, tp, shaped = 0;
    for (let it = 0; it < 12; it++) {
      L = new Float64Array(N); R = new Float64Array(N); for (let i = 0; i < N; i++) { L[i] = mL[i] * g; R[i] = mR[i] * g; }
      if (clip) shaped = softKnee(L, R, ceil, clip);
      lim = limiter(L, R, ceil, { release }); loud = loudness(L, R);
      if (lufs === null || lufs === undefined || Math.abs(loud.integrated - lufs) < 0.03 || !isFinite(loud.integrated)) break;
      g *= db((lufs - loud.integrated) * 0.9);
    }
    tp = truePeak(L, R);
    if (tp > tpMax) { const k = tpMax / tp; for (let i = 0; i < N; i++) { L[i] *= k; R[i] *= k; } tp = tpMax; loud = loudness(L, R); }
    let iMax = 0; loud.momentary.forEach((v, i) => { if (v > loud.momentary[iMax]) iMax = i; });
    const shaved = []; for (let w = 0; w * SR / 2 < N; w++) { let a = 0, b = 0; for (let i = w * SR / 2; i < Math.min(N, (w + 1) * SR / 2); i++) { a = Math.max(a, Math.abs(mL[i]), Math.abs(mR[i])); b = Math.max(b, Math.abs(L[i]), Math.abs(R[i])); } shaved.push(+(b > 1e-6 ? Math.max(0, toDb(a * g) - toDb(b)) : 0).toFixed(1)); }
    Object.assign(report, { masterGainDb: +toDb(g).toFixed(2), integratedLufs: +loud.integrated.toFixed(2), truePeakDb: +toDb(tp).toFixed(2), clippedFraction: +shaped.toFixed(4), limiter: { maxReductionDb: +lim.maxReductionDb.toFixed(2), fractionOver0p5dB: +lim.over0p5dB.toFixed(4) }, peakShavedPerHalfSecondDb: shaved, loudestMomentary: { lufs: +(loud.momentary[iMax] ?? -120).toFixed(2), window: [+(iMax * 0.1).toFixed(1), +(iMax * 0.1 + 0.4).toFixed(1)] } });
    for (const s of Object.values(stems)) s.gain *= g;
    return { L, R, report, stems };
  }
}

// ───────────────────────── voices ─────────────────────────
// Each voice renders into a private buffer and hands it to S.put, so its first sample is exactly at t.
// Low end stays coherent by convention: every pitch-swept low voice (kick, sub, impact, slam) starts at the phase that makes it
// equal sin(2*pi*f*(time since t)) once its sweep has settled. Layer any of them on the same note at the same instant and
// their tails add instead of cancelling, whatever the sweep settings.
const V = {};
/** cycles a glide of `drop` semitones with time constant `glide` adds on top of f*t: f * glide * sum((drop/12*ln2)^n / (n*n!)) */
const glideTurns = (f, drop, glide) => { const a = (drop / 12) * Math.LN2; let s = 0, term = 1; for (let n = 1; n < 40; n++) { term *= a / n; s += term / n; } return f * glide * s; };

/** kick: pitch-swept sine + click. f0 body pitch, f1 start of the sweep, decay = time to -60 dB. Registers a 'kick' duck trigger */
V.kick = function (t, o = {}) {
  const { f0 = 47, f1 = 200, sweep = 0.03, snap = 420, decay = 0.4, click = 0.5, drive = 1.8, gain = 1, pan = 0, send = 0, bus = 'drums', duck = 1 } = o;
  const n = len(decay + 0.01), b = new Float64Array(n), R = this.rand('kick', t), hp = new OnePole(3200, true); let ph = -((f1 - f0) * sweep + snap * 0.003);
  for (let i = 0; i < n; i++) {
    const tt = i / SR; ph += (f0 + (f1 - f0) * Math.exp(-tt / sweep) + snap * Math.exp(-tt / 0.003)) / SR;
    b[i] = softclip(Math.sin(TAU * ph) * t60(tt, decay) * Math.min(1, i / 16), drive) * 0.9 + hp.run(R.bi()) * Math.exp(-tt / 0.003) * click;
  }
  this.put(bus, t, b, null, { gain, pan, send }); if (duck) this.trigger('kick', t, Math.min(1, duck * gain)); this.log('kick', t, { bus });
};

/** sub hit / 808 drop: saturated sine that glides down `drop` semitones onto the note, held for dur, then decays */
V.sub = function (t, o = {}) {
  const { drop = 12, glide = 0.04, dur = 0.4, decay = 0.9, drive = 2.2, click = 0.2, attack = 0.003, release = 0.05, gain = 1, pan = 0, send = 0, bus = 'bass' } = o;
  const f = pitch(o, hz(29)), n = len(dur + release), b = new Float64Array(n), R = this.rand('sub', t), hp = new OnePole(2500, true); let ph = -glideTurns(f, drop, glide);
  for (let i = 0; i < n; i++) {
    const tt = i / SR; ph += (f * Math.pow(2, (drop / 12) * Math.exp(-tt / glide))) / SR;
    const e = Math.min(1, tt / attack) * t60(tt, decay) * (tt > dur ? 1 - (tt - dur) / release : 1);
    b[i] = softclip(Math.sin(TAU * ph) * e, drive) * 0.9 + hp.run(R.bi()) * Math.exp(-tt / 0.002) * click;
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('sub', t, { bus });
};

/** snare: two swept sine partials + shaped noise + a 1 ms crack */
V.snare = function (t, o = {}) {
  const { tone = 190, decay = 0.2, noise = 1, body = 0.8, hp: hpf = 1400, gain = 1, pan = 0, send = 0.08, bus = 'drums' } = o;
  const n = len(decay + 0.02), b = new Float64Array(n), R = this.rand('snare', t), h = new Biquad('hp', hpf, 0.8), l = new OnePole(9500), pk = new Biquad('peak', 3800, 1.1, 5); let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR, fm = 1 + 0.9 * Math.exp(-tt / 0.008); p1 += (tone * fm) / SR; p2 += (tone * 1.62 * fm) / SR;
    const bd = (Math.sin(TAU * p1) + 0.5 * Math.sin(TAU * p2)) * t60(tt, 0.12) * body;
    const w = R.bi(), ns = pk.run(l.run(h.run(w))) * (0.6 * t60(tt, decay * 0.45) + 0.4 * t60(tt, decay)) * noise;
    b[i] = softclip((bd + ns) * 0.75 + w * Math.exp(-tt / 0.001) * 0.5, 1.5);
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('snare', t, { bus });
};

/** clap: band-passed noise, three tight pre-bursts `spread` apart, then the body */
V.clap = function (t, o = {}) {
  const { f = 1350, q = 1.3, spread = 0.0105, decay = 0.22, gain = 1, pan = 0, send = 0.12, bus = 'drums' } = o;
  const n = len(3 * spread + decay + 0.02), b = new Float64Array(n), R = this.rand('clap', t), bp = new Biquad('bp', f, q), h = new Biquad('hp', 650), air = new Biquad('hp', 3800);
  for (let i = 0; i < n; i++) {
    const tt = i / SR, w = R.bi(); let e = 0;
    for (let k = 0; k < 3; k++) { const d = tt - k * spread; if (d >= 0) e = Math.max(e, Math.exp(-d / 0.0035)); }
    const d = tt - 3 * spread; if (d >= 0) e = Math.max(e, t60(d, decay));
    b[i] = (h.run(bp.run(w)) * 3.2 + air.run(w) * 0.35) * e;
  }
  norm([b], 0.85); this.put(bus, t, b, null, { gain, pan, send }); this.log('clap', t, { bus });
};

/** hi-hat: open:false is a tight tick, open:true rings. tune scales the metal */
V.hat = function (t, o = {}) {
  const { open = false, decay = open ? 0.32 : 0.045, tune = 1, gain = 1, pan = 0, send = 0, bus = 'drums' } = o;
  const n = len(decay + 0.005), b = metal(n, this.rand('hat', t), tune);
  for (let i = 0; i < n; i++) b[i] *= t60(i / SR, decay);
  norm([b], 0.6); this.put(bus, t, b, null, { gain, pan, send }); this.log('hat', t, { bus });
};

/** bass note. type 'reese' (three detuned saws) or 'saw'; low-pass moves cut[0] -> cut[1] over the note
 *  (or with time constant cutTime); a clean sine carries the fundamental under the high-passed saws */
V.bass = function (t, o = {}) {
  const { dur = 0.25, type = 'reese', detune = 16, cut = [1400, 260], cutTime = 0, q = 1.1, drive = 2.6, sub = 0.8, grit = 1, wob = 0, wobDepth = 1, a = 0.004, r = 0.03, gain = 1, pan = 0, send = 0, bus = 'bass' } = o;
  const f = pitch(o, hz(41)), n = len(dur + r), b = new Float64Array(n), R = this.rand('bass', t);
  const dets = type === 'reese' ? [-detune, 0, detune] : [0], saws = dets.map(() => new Saw(R())), lp = new SVF(cut[0], q), hp = new Biquad('hp', f * 1.6, 0.7); let ph = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR; let fc = cutTime ? cut[1] + (cut[0] - cut[1]) * Math.exp(-tt / cutTime) : xerp(cut[0], cut[1], Math.min(1, tt / dur));
    if (wob) fc *= Math.pow(2, wobDepth * 0.5 * (Math.sin(TAU * wob * tt - Math.PI / 2) + 1) - wobDepth * 0.5);
    if (!(i & 7)) lp.set(fc, q);
    let s = 0; for (let k = 0; k < saws.length; k++) s += saws[k].run(f * Math.pow(2, dets[k] / 1200)); s /= saws.length;
    ph += f / SR;
    b[i] = (softclip(hp.run(lp.run(s)) * 1.4, drive) * 0.6 * grit + Math.sin(TAU * ph) * sub) * adsr(tt, dur, a, 0.05, 0.85, r);
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('bass', t, { bus });
};

/** detuned saw stab / chord (supersaw), stereo. notes: MIDI numbers or names. cut[0] -> cut[1] with time constant cutTime */
V.stab = function (t, o = {}) {
  const { notes = [53, 56, 60], dur = 0.2, voices = 5, detune = 20, cut = [6000, 900], cutTime = 0.12, q = 0.8, a = 0.002, d = 0.1, s = 0.65, r = 0.06, width = 0.85, drive = 1.3, gain = 1, pan = 0, send = 0.12, bus = 'music' } = o;
  const n = len(dur + r), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('stab', t), osc = [];
  for (const nt of notes) for (let v = 0; v < voices; v++) { const u = voices > 1 ? v / (voices - 1) : 0.5, p = panLR(width * Math.sin(osc.length * 2.399963 + 0.7)); osc.push({ o: new Saw(R()), f: hz(note(nt)) * Math.pow(2, ((2 * u - 1) * detune) / 1200), gl: p[0], gr: p[1] }); }
  const fl = new SVF(cut[0], q), fr = new SVF(cut[0], q), k = 1.5 / Math.sqrt(osc.length);
  for (let i = 0; i < n; i++) {
    const tt = i / SR; if (!(i & 7)) { const fc = cutTime ? cut[1] + (cut[0] - cut[1]) * Math.exp(-tt / cutTime) : xerp(cut[0], cut[1], Math.min(1, tt / dur)); fl.set(fc, q); fr.set(fc, q); }
    let l = 0, rr = 0; for (let j = 0; j < osc.length; j++) { const x = osc[j].o.run(osc[j].f); l += x * osc[j].gl; rr += x * osc[j].gr; }
    const e = adsr(tt, dur, a, d, s, r);
    L[i] = softclip(fl.run(l * k), drive) * e; Rt[i] = softclip(fr.run(rr * k), drive) * e;
  }
  this.put(bus, t, L, Rt, { gain, pan, send }); this.log('stab', t, { bus });
};

/** pluck: saw + square through a fast-closing low-pass */
V.pluck = function (t, o = {}) {
  const { decay = 0.22, cut = [7500, 500], cutTime = 0.045, q = 1.8, shape = 0.4, detune = 7, gain = 1, pan = 0, send = 0.15, bus = 'music' } = o;
  const f = pitch(o, 523.25), n = len(decay + 0.01), b = new Float64Array(n), R = this.rand('pluck', t), s1 = new Saw(R()), s2 = new Saw(R()), sq = new Square(R()), lp = new SVF(cut[0], q);
  for (let i = 0; i < n; i++) {
    const tt = i / SR; if (!(i & 3)) lp.set(cut[1] + (cut[0] - cut[1]) * Math.exp(-tt / cutTime), q);
    const x = (s1.run(f * Math.pow(2, detune / 1200)) + s2.run(f * Math.pow(2, -detune / 1200))) * 0.5 * (1 - shape) + sq.run(f) * shape;
    b[i] = lp.run(x) * t60(tt, decay) * Math.min(1, tt / 0.0008);
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('pluck', t, { bus });
};

/** riser t0 -> t1: band-passed noise opening f[0] -> f[1] plus a detuned saw climbing tone[0] -> tone[1] Hz; cut dead at t1 */
V.riser = function (t0, t1, o = {}) {
  const { f = [400, 10000], tone = [220, 880], noise = 1, toneGain = 0.45, curve = 2, q = 2.2, trem = 0, width = 0.7, gain = 1, pan = 0, send = 0.1, bus = 'lift' } = o;
  const n = len(t1 - t0), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('riser', t0), fl = new SVF(f[0], q), fr = new SVF(f[0], q), sa = new Saw(R()), sb = new Saw(R());
  for (let i = 0; i < n; i++) {
    const x = i / n, tt = i / SR; if (!(i & 7)) { const fc = xerp(f[0], f[1], x); fl.set(fc, q); fr.set(fc, q); }
    const c = R.bi(), sd = R.bi() * width; fl.run(c + sd); fr.run(c - sd);
    let e = Math.pow(x, curve); if (trem) e *= 0.55 + 0.45 * Math.tanh(4 * Math.sin(TAU * trem * tt));
    const ft = tone ? xerp(tone[0], tone[1], x) : 0, ta = tone ? sa.run(ft * 1.004) * toneGain : 0, tb = tone ? sb.run(ft * 0.996) * toneGain : 0;
    L[i] = ((fl.bp + fl.hp * 0.15) * noise + ta) * e; Rt[i] = ((fr.bp + fr.hp * 0.15) * noise + tb) * e;
  }
  norm([L, Rt], 0.8); this.put(bus, t0, L, Rt, { gain, pan, send, fadeOut: 0.003 }); this.log('riser', t0, { bus, end: t1 });
};

/** downlifter from t for dur: low-passed noise closing f[0] -> f[1] with a falling tone */
V.downlifter = function (t, dur = 0.5, o = {}) {
  const { f = [9000, 180], tone = [900, 70], noise = 1, toneGain = 0.35, curve = 1.6, q = 1.6, width = 0.7, gain = 1, pan = 0, send = 0.15, bus = 'lift' } = o;
  const n = len(dur), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('down', t), fl = new SVF(f[0], q), fr = new SVF(f[0], q); let ph = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n, tt = i / SR; if (!(i & 7)) { const fc = xerp(f[0], f[1], Math.pow(x, 0.7)); fl.set(fc, q); fr.set(fc, q); }
    const c = R.bi(), sd = R.bi() * width, e = Math.pow(1 - x, curve) * Math.min(1, tt / 0.004);
    ph += (tone ? xerp(tone[0], tone[1], Math.pow(x, 0.6)) : 0) / SR; const tn = tone ? Math.sin(TAU * ph) * toneGain : 0;
    L[i] = (fl.run(c + sd) * noise + tn) * e; Rt[i] = (fr.run(c - sd) * noise + tn) * e;
  }
  norm([L, Rt], 0.8); this.put(bus, t, L, Rt, { gain, pan, send }); this.log('downlifter', t, { bus });
};

/** reverse cymbal: a crash rendered backwards so that it swells INTO t and stops there */
V.revCymbal = function (t, dur = 0.5, o = {}) {
  const { tune = 1, shape = 1, width = 0.6, gain = 1, pan = 0, send = 0.05, bus = 'lift' } = o;
  const n = len(dur), a = metal(n, this.rand('rev', t), tune, 0.5), b = metal(n, this.rand('rev', t), tune * 1.07, 0.5), L = new Float64Array(n), Rt = new Float64Array(n);
  for (let i = 0; i < n; i++) { const k = n - 1 - i, e = t60(k / SR, dur * 0.75 * shape) * Math.min(1, i / 240); L[i] = (a[k] + b[k] * (1 - width)) * e; Rt[i] = (b[k] + a[k] * (1 - width)) * e; }
  norm([L, Rt], 0.7); this.put(bus, t - dur, L, Rt, { gain, pan, send, fadeOut: 0.002 }); this.log('revCymbal', t, { bus, start: t - dur });
};

/** impact / boom: low thud + knock + noise crack + a rumbling stereo tail. size scales the lengths */
V.impact = function (t, o = {}) {
  const { size = 1, f = 42, decay = 0.9, crack = 0.6, body = 1, rumble = 0.5, tail = 1.3, drive = 2, gain = 1, pan = 0, send = 0.2, bus = 'fx', duck = 0 } = o;
  const n = len(Math.max(decay, rumble ? tail : 0) * size + 0.03), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('impact', t);
  const l1 = new OnePole(2800), h1 = new OnePole(4500, true), ra = [new OnePole(240), new OnePole(240)], rb = [new OnePole(240), new OnePole(240)]; let p1 = -f * 3 * 0.03, p2 = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR; p1 += (f * (1 + 3 * Math.exp(-tt / 0.03))) / SR; p2 += (f * 2.3 * (1 + 1.5 * Math.exp(-tt / 0.012))) / SR;
    const thud = softclip(Math.sin(TAU * p1) * t60(tt, decay * size) * Math.min(1, i / 16), drive) * body + Math.sin(TAU * p2) * t60(tt, 0.13) * 0.5 * body;
    const w = R.bi(), ck = (l1.run(w) * t60(tt, 0.11 * size) * 1.2 + h1.run(w) * Math.exp(-tt / 0.006)) * crack;
    const e = t60(tt, tail * size) * Math.min(1, tt / 0.01) * rumble * 5;
    L[i] = thud + ck + rb[0].run(ra[0].run(R.bi())) * e; Rt[i] = thud + ck + rb[1].run(ra[1].run(R.bi())) * e;
  }
  norm([L, Rt], 0.95); this.put(bus, t, L, Rt, { gain, pan, send }); if (duck) this.trigger('kick', t, duck); this.log('impact', t, { bus });
};

/** whoosh t0 -> t1: band-passed noise sweeping f[0] -> f[1] (at `peak`, 0..1 of the length) -> f[2], panning pan[0] -> pan[1] */
V.whoosh = function (t0, t1, o = {}) {
  const { f = [300, 2600, 900], peak = 0.65, q = 1.3, pan = [-0.6, 0.6], shape = [2.2, 1.6], air = 0.25, gain = 1, send = 0.1, bus = 'lift' } = o;
  const n = len(t1 - t0), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('whoosh', t0), bp = new SVF(f[0], q), bp2 = new SVF(f[0] * 2.1, q * 1.5), hp = new OnePole(5200, true);
  for (let i = 0; i < n; i++) {
    const x = i / n, fc = x < peak ? xerp(f[0], f[1], x / peak) : xerp(f[1], f[2], (x - peak) / (1 - peak));
    if (!(i & 7)) { bp.set(fc, q); bp2.set(fc * 2.1, q * 1.5); }
    const w = R.bi(); bp.run(w); bp2.run(w);
    const e = (x < peak ? Math.pow(x / peak, shape[0]) : Math.pow(1 - (x - peak) / (1 - peak), shape[1])) * Math.min(1, i / 48);
    const s = (bp.bp + bp2.bp * 0.4 + hp.run(w) * air) * e, p = panLR(lerp(pan[0], pan[1], x));
    L[i] = s * p[0]; Rt[i] = s * p[1];
  }
  norm([L, Rt], 0.8); this.put(bus, t0, L, Rt, { gain, send, fadeOut: 0.003 }); this.log('whoosh', t0, { bus, end: t1, peak: +(t0 + peak * (t1 - t0)).toFixed(4) });
};

/** glass shatter: a crack, high-passed debris, then a spray of short resonant pings thinning out over `spread` seconds */
V.shatter = function (t, o = {}) {
  const { pings = 30, spread = 0.5, f = [1800, 11000], decay = [0.03, 0.16], burst = 1, width = 0.9, gain = 1, pan = 0, send = 0.2, bus = 'fx' } = o;
  const n = len(Math.max(spread + decay[1], 0.3) + 0.02), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('shatter', t), hl = new Biquad('hp', 2400, 0.8), hr = new Biquad('hp', 2400, 0.8);
  for (let i = 0, m = Math.min(n, len(0.28)); i < m; i++) {
    const tt = i / SR, ck = R.bi() * Math.exp(-tt / 0.004) * 0.9, e = 0.6 * t60(tt, 0.08) + 0.22 * t60(tt, 0.26);
    L[i] = (ck + hl.run(R.bi()) * e) * burst; Rt[i] = (ck + hr.run(R.bi()) * e) * burst;
  }
  for (let k = 0; k < pings; k++) {
    const u = R(), tk = k < 3 ? R() * 0.004 : spread * u * u, fk = xerp(f[0], f[1], R()), dk = xerp(decay[0], decay[1], R()), ak = (0.25 + 0.75 * R()) * (1 - (0.6 * tk) / spread) * 0.55;
    const p = panLR(R.bi() * width), i0 = Math.round(tk * SR), m = len(dk), w1 = (TAU * fk) / SR, w2 = (TAU * Math.min(fk * 1.48, 20000)) / SR, ph = R() * TAU;
    for (let j = 0; j < m && i0 + j < n; j++) { const s = (Math.sin(w1 * j + ph) + 0.45 * Math.sin(w2 * j)) * t60(j / SR, dk) * Math.min(1, j / 20) * ak; L[i0 + j] += s * p[0]; Rt[i0 + j] += s * p[1]; }
  }
  norm([L, Rt], 0.9); this.put(bus, t, L, Rt, { gain, pan, send }); this.log('shatter', t, { bus });
};

/** type slam: tight low thump (kept centre) + click and a mid 'tok' (these follow pan) */
V.slam = function (t, o = {}) {
  const { f = 58, f1 = 190, decay = 0.16, click = 0.7, tok = 1900, drive = 2.2, gain = 1, pan = 0, send = 0.05, bus = 'fx', duck = 0 } = o;
  const n = len(decay + 0.01), lo = new Float64Array(n), hi = new Float64Array(n), R = this.rand('slam', t), hp = new OnePole(2200, true), bp = new Biquad('bp', tok, 2.5); let ph = -(f1 - f) * 0.018;
  for (let i = 0; i < n; i++) {
    const tt = i / SR; ph += (f + (f1 - f) * Math.exp(-tt / 0.018)) / SR;
    lo[i] = softclip(Math.sin(TAU * ph) * t60(tt, decay) * Math.min(1, i / 16), drive) * 0.8;
    const w = R.bi(); hi[i] = (hp.run(w) * Math.exp(-tt / 0.002) * 0.7 + bp.run(w) * Math.exp(-tt / 0.007) * 1.8) * click;
  }
  this.put(bus, t, lo, null, { gain, send: 0 }); this.put(bus, t, hi, null, { gain, pan, send });
  if (duck) this.trigger('kick', t, duck); this.log('slam', t, { bus });
};

/** sneaker footstep: soft thump + a 'pat' of mid noise + rubber scuff; slap adds the bright crack of a sole landing flat, squeak a short court chirp */
V.step = function (t, o = {}) {
  const { weight = 1, f = 70, scuff = 0.5, slap = 0, squeak = 0, gain = 1, pan = 0, send = 0.08, bus = 'fx' } = o;
  const n = len(0.16 * Math.max(1, weight)), b = new Float64Array(n), R = this.rand('step', t), pat = new Biquad('bp', 850, 1.2), sc = new Biquad('bp', 2700, 0.9), sh = new Biquad('hp', 1600, 0.8); let ph = 0, pq = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR, w = R.bi(); ph += (f * (1 + 1.3 * Math.exp(-tt / 0.01))) / SR;
    let s = softclip(Math.sin(TAU * ph) * t60(tt, 0.1 * weight), 1.8) * 0.9 * weight + pat.run(w) * t60(tt, 0.04) * 2.2 + sc.run(w) * Math.min(1, tt / 0.003) * t60(tt, 0.075) * 1.6 * scuff + sh.run(w) * Math.exp(-tt / 0.007) * 1.5 * slap;
    const d = tt - 0.012; if (squeak && d > 0 && d < 0.06) { pq += xerp(2500, 3500, d / 0.06) / SR; s += Math.sin(TAU * pq) * Math.sin((Math.PI * d) / 0.06) * 0.3 * squeak; }
    b[i] = s * 0.6;
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('step', t, { bus });
};

/** friction scrape t0 -> t1 (a slide): rough band-passed noise whose pitch and roughness fall as it slows, with a thin squeal */
V.scrape = function (t0, t1, o = {}) {
  const { f = [2400, 900], q = 2.6, rough = [95, 38], squeal = 0.3, pan = [-0.3, 0.3], gain = 1, send = 0.08, bus = 'fx' } = o;
  const n = len(t1 - t0), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('scrape', t0), bp = new SVF(f[0], q), bp2 = new SVF(f[0] * 2.7, q); let pr = 0, ps = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n, tt = i / SR; if (!(i & 7)) { const fc = xerp(f[0], f[1], x); bp.set(fc, q); bp2.set(fc * 2.7, q); }
    const w = R.bi(); bp.run(w); bp2.run(w); pr += xerp(rough[0], rough[1], x) / SR; pr -= Math.floor(pr);
    ps += (xerp(f[0] * 1.3, f[1] * 1.3, x) * (1 + 0.012 * Math.sin(TAU * 31 * tt))) / SR;
    const e = Math.min(1, tt / 0.008) * Math.pow(1 - x, 0.8), s = ((bp.bp + bp2.bp * 0.5) * (0.35 + 0.65 * (1 - pr)) + Math.sin(TAU * ps) * 0.12 * squeal) * e, p = panLR(lerp(pan[0], pan[1], x));
    L[i] = s * p[0]; Rt[i] = s * p[1];
  }
  norm([L, Rt], 0.7); this.put(bus, t0, L, Rt, { gain, send }); this.log('scrape', t0, { bus, end: t1 });
};

/** camera shutter: two mechanical clicks `gap` apart */
V.shutter = function (t, o = {}) {
  const { gap = 0.036, f = 3300, gain = 1, pan = 0, send = 0.05, bus = 'fx' } = o;
  const n = len(gap + 0.04), b = new Float64Array(n), R = this.rand('shutter', t);
  for (const [d, fq, a] of [[0, f, 1], [gap, f * 0.72, 0.7]]) {
    const bp = new Biquad('bp', fq, 2.8), i0 = Math.round(d * SR); let ph = 0;
    for (let i = 0; i0 + i < n; i++) { const tt = i / SR; ph += xerp(760, 300, Math.min(1, tt / 0.01)) / SR; b[i0 + i] += (bp.run(R.bi()) * Math.exp(-tt / 0.0045) * 4 + R.bi() * Math.exp(-tt / 0.0008) * 0.5 + Math.sin(TAU * ph) * Math.exp(-tt / 0.006) * 0.5) * a; }
  }
  norm([b], 0.8); this.put(bus, t, b, null, { gain, pan, send }); this.log('shutter', t, { bus });
};

/** UI blip: a short pitched beep. shape 'sine' | 'square'; glide in semitones across its length */
V.blip = function (t, o = {}) {
  const { dur = 0.03, shape = 'sine', glide = 0, gain = 1, pan = 0, send = 0.05, bus = 'fx' } = o;
  const f = pitch(o, 1760), n = len(dur + 0.006), b = new Float64Array(n), sq = new Square(0); let ph = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR, fi = f * Math.pow(2, (glide / 12) * Math.min(1, tt / dur)); ph += fi / SR;
    b[i] = (shape === 'square' ? sq.run(fi) * 0.6 : Math.sin(TAU * ph)) * Math.min(1, tt / 0.0006) * (tt > dur ? Math.max(0, 1 - (tt - dur) / 0.006) : 1) * 0.7;
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('blip', t, { bus });
};

/** data tick: a sub-millisecond click exciting a short damped resonance at f */
V.tick = function (t, o = {}) {
  const { decay = 0.014, gain = 1, pan = 0, send = 0, bus = 'fx' } = o;
  const f = pitch(o, 5200), n = len(decay + 0.002), b = new Float64Array(n), R = this.rand('tick', t);
  for (let i = 0; i < n; i++) { const tt = i / SR; b[i] = (Math.sin(TAU * f * tt) + 0.5 * Math.sin(TAU * f * 1.51 * tt)) * t60(tt, decay) * 0.5 + R.bi() * Math.exp(-tt / 0.0004) * 0.6; }
  this.put(bus, t, b, null, { gain, pan, send, fadeOut: 0.001 }); this.log('tick', t, { bus });
};

/** target-lock: `pre` short approach beeps before t, then the confirm tone ON t (root + fifth, slightly hollow) */
V.lock = function (t, o = {}) {
  const { pre = 0, gap = 0.0625, dur = 0.16, gain = 1, pan = 0, send = 0.12, bus = 'fx' } = o;
  const f = pitch(o, 2093);
  for (let k = pre; k >= 1; k--) this.blip(t - k * gap, { f, dur: 0.018, shape: 'square', gain: gain * 0.4, pan, send, bus });
  const n = len(dur + 0.01), b = new Float64Array(n), s1 = new Square(0), s2 = new Square(0.25);
  for (let i = 0; i < n; i++) { const tt = i / SR; b[i] = (s1.run(f) * 0.5 + s2.run(f * 1.5) * 0.3 + Math.sin(TAU * f * 2 * tt) * 0.2) * Math.min(1, tt / 0.0005) * (0.75 + 0.25 * Math.exp(-tt / 0.03)) * (tt > dur ? Math.max(0, 1 - (tt - dur) / 0.01) : 1) * 0.7; }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('lock', t, { bus });
};

/** spring 'boing': a bright tone whose pitch and formant wobble at `wobble` Hz, the wobble dying away over dur.
 *  depth in semitones; settle = time constant of the wobble's decay; flutter adds the fast wire shimmer of a real spring */
V.boing = function (t, o = {}) {
  const { wobble = 2.4, depth = 7, dur = 0.6, settle = dur * 0.45, flutter = 0.25, flutterHz = 23, formant = 1300, gain = 1, pan = 0, send = 0.1, bus = 'fx' } = o;
  const f = pitch(o, 196), n = len(dur + 0.04), b = new Float64Array(n), bp = new SVF(formant, 4), saw = new Saw(0.5); let ph = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR, w = Math.exp(-tt / settle), lfo = Math.cos(TAU * wobble * tt) * w + flutter * Math.sin(TAU * flutterHz * tt) * Math.exp(-tt / (settle * 0.6));
    const fi = f * Math.pow(2, (depth / 12) * lfo); ph += fi / SR;
    const src = Math.sin(TAU * ph) * 0.7 + saw.run(fi) * 0.6;
    if (!(i & 7)) bp.set(formant * Math.pow(2, 1.1 * lfo), 4); bp.run(src);
    b[i] = (src * 0.4 + bp.bp * 1.1) * (0.2 + 0.8 * w) * Math.min(1, tt / 0.002) * (tt > dur ? Math.max(0, 1 - (tt - dur) / 0.04) : 1);
  }
  norm([b], 0.8); this.put(bus, t, b, null, { gain, pan, send }); this.log('boing', t, { bus });
};

/** logo stinger: cold FM bell per note (carrier : modulator = 1 : ratio, index falling as it rings), a sub underneath, a breath of air */
V.stinger = function (t, o = {}) {
  const { notes = [53, 60, 67], dur = 2.2, ratio = 3.5, index = 2.2, sub = 0.6, air = 0.3, cents = 4, gain = 1, pan = 0, send = 0.3, bus = 'logo' } = o;
  const ms = notes.map(note), n = len(dur), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('stinger', t), hp = new OnePole(7000, true);
  const fs = o.subF ?? (o.subNote !== undefined ? hz(note(o.subNote)) : hz(Math.min(...ms) - 24)), dt = Math.pow(2, cents / 1200), k = 0.5 / Math.sqrt(ms.length);
  for (let i = 0; i < n; i++) {
    const tt = i / SR, I = index * (0.12 + 0.88 * Math.exp(-tt / 0.16)), at = Math.min(1, tt / 0.0008); let l = 0, r = 0;
    for (let j = 0; j < ms.length; j++) {
      const f = hz(ms[j]), e = t60(tt, dur * (1 - 0.1 * j)), strike = Math.sin(TAU * f * 4.07 * tt) * Math.exp(-tt / 0.07) * 0.2;
      l += (Math.sin(TAU * (f / dt) * tt + I * Math.sin(TAU * (f / dt) * ratio * tt)) + strike) * e;
      r += (Math.sin(TAU * f * dt * tt + I * Math.sin(TAU * f * dt * ratio * tt)) + strike) * e;
    }
    const lo = Math.sin(TAU * fs * tt) * t60(tt, Math.min(dur, 1.1)) * Math.min(1, tt / 0.004) * sub * 0.8, a = hp.run(R.bi()) * Math.exp(-tt / 0.012) * air;
    L[i] = (l * k + lo + a) * at; Rt[i] = (r * k + lo + a) * at;
  }
  this.put(bus, t, L, Rt, { gain, pan, send, fadeOut: 0.03 }); this.log('stinger', t, { bus });
};

/** keyboard key: soft and tactile — a low 'thock', a filtered contact tick, and a quieter release `upAfter` seconds later.
 *  Every key differs a little in pitch and level (seeded by its time), so a typed line never sounds like a machine gun */
V.key = function (t, o = {}) {
  const { tone = 1, body = 1, bright = 1, up = 0.35, upAfter = 0.07, vary = 1, gain = 1, pan = 0, send = 0.1, bus = 'fx' } = o;
  const R = this.rand('key', t), v = 1 + vary * 0.24 * (R() - 0.5), lv = 1 + vary * 0.4 * (R() - 0.5), n = len(upAfter + 0.04), b = new Float64Array(n);
  const bp = new Biquad('bp', 2600 * v * tone, 1.4), hp = new OnePole(5000, true), bu = new Biquad('bp', 3400 * v * tone, 1.6), iu = Math.round(upAfter * SR), w = (TAU * 240 * tone * v) / SR;
  for (let i = 0; i < n; i++) {
    const tt = i / SR, x = R.bi();
    let y = Math.sin(w * i) * t60(tt, 0.03) * Math.min(1, i / 12) * 0.7 * body + (bp.run(x) * Math.exp(-tt / 0.0035) * 2.2 + hp.run(x) * Math.exp(-tt / 0.0006) * 0.25) * bright;
    if (i >= iu) y += bu.run(R.bi()) * Math.exp(-(tt - upAfter) / 0.0025) * 1.6 * up * bright;
    b[i] = y * lv * 0.6;
  }
  this.put(bus, t, b, null, { gain, pan, send }); this.log('key', t, { bus });
};

/** rim shot / side stick: two short damped partials and a click. Dry and precise */
V.rim = function (t, o = {}) {
  const { f = 480, f2 = 1740, decay = 0.045, click = 0.6, gain = 1, pan = 0, send = 0.08, bus = 'drums' } = o;
  const n = len(decay + 0.004), b = new Float64Array(n), R = this.rand('rim', t), hp = new OnePole(3000, true);
  for (let i = 0; i < n; i++) { const tt = i / SR; b[i] = (Math.sin(TAU * f * tt) * 0.5 * t60(tt, decay) + Math.sin(TAU * f2 * tt) * 0.6 * t60(tt, decay * 0.6)) * Math.min(1, i / 8) + hp.run(R.bi()) * Math.exp(-tt / 0.0012) * click; }
  this.put(bus, t, b, null, { gain, pan, send, fadeOut: 0.002 }); this.log('rim', t, { bus });
};

const VOWELS = { a: [800, 1150, 2900], e: [530, 1840, 2480], i: [270, 2290, 3010], o: [450, 800, 2830], u: [325, 700, 2700] };
/** vowel stab: a detuned saw chord sung through three formants — a voice-like chop. vowel: 'a' | 'e' | 'i' | 'o' | 'u' or [f1, f2, f3] in Hz;
 *  `to` is a second vowel to slide into over the note. breath adds air to the source */
V.vox = function (t, o = {}) {
  const { notes = [60, 64, 67], dur = 0.2, vowel = 'a', to = null, voices = 3, detune = 14, q = 9, breath = 0.12, a = 0.006, d = 0.08, s = 0.8, r = 0.05, width = 0.6, drive = 1.5, gain = 1, pan = 0, send = 0.15, bus = 'music' } = o;
  const F0 = Array.isArray(vowel) ? vowel : VOWELS[vowel] || VOWELS.a, F1 = to ? (Array.isArray(to) ? to : VOWELS[to] || F0) : F0;
  const n = len(dur + r), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('vox', t), osc = [];
  for (const nt of notes) for (let v = 0; v < voices; v++) { const u = voices > 1 ? v / (voices - 1) : 0.5, p = panLR(width * Math.sin(osc.length * 2.399963 + 0.7)); osc.push({ o: new Saw(R()), f: hz(note(nt)) * Math.pow(2, ((2 * u - 1) * detune) / 1200), gl: p[0], gr: p[1] }); }
  const fl = F0.map((f) => new SVF(f, q)), fr = F0.map((f) => new SVF(f, q)), body = [new OnePole(700), new OnePole(700)], amp = [1, 0.7, 0.4], k = 1.5 / Math.sqrt(osc.length);
  for (let i = 0; i < n; i++) {
    const tt = i / SR; if (!(i & 15)) { const x = Math.min(1, tt / dur); for (let j = 0; j < 3; j++) { const f = xerp(F0[j], F1[j], x); fl[j].set(f, q); fr[j].set(f, q); } }
    let l = 0, rr = 0; for (let j = 0; j < osc.length; j++) { const x = osc[j].o.run(osc[j].f); l += x * osc[j].gl; rr += x * osc[j].gr; }
    l = l * k + R.bi() * breath; rr = rr * k + R.bi() * breath;
    let yl = body[0].run(l) * 0.25, yr = body[1].run(rr) * 0.25;
    for (let j = 0; j < 3; j++) { fl[j].run(l); fr[j].run(rr); yl += fl[j].bp * amp[j] * 2.2; yr += fr[j].bp * amp[j] * 2.2; }
    const e = adsr(tt, dur, a, d, s, r);
    L[i] = softclip(yl, drive) * e; Rt[i] = softclip(yr, drive) * e;
  }
  this.put(bus, t, L, Rt, { gain, pan, send }); this.log('vox', t, { bus });
};

/** air: a bed of soft band-passed noise from t0 to t1 with its own fade in (a) and out (r) — room tone, breath, a quiet whoosh.
 *  f sweeps f[0] -> f[1]; level is set by RMS, not peak, so beds of any length sit at the same loudness for the same gain */
V.air = function (t0, t1, o = {}) {
  const { f = [600, 600], q = 0.7, a = 0.2, r = 0.3, pan = [0, 0], width = 0.8, gain = 1, send = 0, bus = 'lift' } = o;
  const n = len(t1 - t0), L = new Float64Array(n), Rt = new Float64Array(n), R = this.rand('air', t0), fl = new SVF(f[0], q), fr = new SVF(f[0], q), na = Math.max(1, Math.round(a * SR)), nr = Math.max(1, Math.round(r * SR)); let sq = 0;
  for (let i = 0; i < n; i++) {
    if (!(i & 15)) { const fc = xerp(f[0], f[1], i / n); fl.set(fc, q); fr.set(fc, q); }
    const c = R.bi(), sd = R.bi() * width; fl.run(c + sd); fr.run(c - sd); L[i] = fl.bp; Rt[i] = fr.bp; sq += fl.bp * fl.bp + fr.bp * fr.bp;
  }
  const g = 0.2 / Math.sqrt(sq / (2 * n) + 1e-12);
  for (let i = 0; i < n; i++) { const e = Math.min(1, 0.5 - 0.5 * Math.cos((Math.PI * Math.min(i, na)) / na), 0.5 - 0.5 * Math.cos((Math.PI * Math.min(n - 1 - i, nr)) / nr)) * g, p = panLR(lerp(pan[0], pan[1], i / n)); L[i] *= e * p[0]; Rt[i] *= e * p[1]; }
  this.put(bus, t0, L, Rt, { gain, send, fadeOut: 0.002 }); this.log('air', t0, { bus, end: t1 });
};

/** bell: the stinger's FM bell on its own (no sub, no air) and mellow by default — chimes, dings, interface tones.
 *  ratio 1 is warm (electric-piano), 2 hollow, 3.5 cold; index is the brightness of the strike */
V.bell = function (t, o = {}) { V.stinger.call(this, t, { ratio: 1, index: 1.2, sub: 0, air: 0, dur: 0.6, send: 0.2, bus: 'fx', ...o }); };

Object.assign(Session.prototype, V);
export const VOICES = Object.keys(V);

// ───────────────────────── render + file ─────────────────────────
export function writeWav(file, L, R) {
  const N = L.length, buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(clamp(L[i], -1, 1) * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(clamp(R[i], -1, 1) * 32767), 46 + i * 4); }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); fs.writeFileSync(file, buf);
}
/** build and mix a score object. Returns { L, R, report, stems, events } */
export function render(score, { solo = null, mute = null } = {}) {
  if (!score || typeof score.build !== 'function' || !(score.duration > 0)) throw new Error('a score needs { duration, build(S) }');
  const S = new Session({ bpm: score.bpm, duration: score.duration, seed: score.seed ?? 1, solo, mute });
  score.build(S);
  const out = S.mix(score.master || {});
  S.events.sort((a, b) => a.t - b.t);
  return { ...out, events: S.events };
}

// The command line. No top-level await: a score imports this module for its helpers, so it must finish loading first.
async function main(argv) {
  const opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; }, list = (k) => (opt(k) ? opt(k).split(',') : null);
  if (!argv[0] || argv[0].startsWith('--') || !opt('out')) { console.error('usage: node handmade/audio/synth.mjs <score.mjs> --out <file.wav> [--solo a,b] [--mute a,b] [--stems dir] [--report file.json]'); process.exit(2); }
  const t0 = Date.now(), mod = await import(`${pathToFileURL(path.resolve(argv[0])).href}?v=${t0}`), score = mod.default ?? mod;
  const { L, R, report, stems, events } = render(score, { solo: list('solo'), mute: list('mute') });
  writeWav(opt('out'), L, R);
  if (opt('stems')) for (const [name, s] of Object.entries(stems)) writeWav(path.join(opt('stems'), `${name}.wav`), s.L.map((x) => x * s.gain), s.R.map((x) => x * s.gain));
  if (opt('report')) fs.writeFileSync(opt('report'), JSON.stringify({ ...report, events }, null, 1));
  console.log(`wav ${opt('out')}  ${score.duration}s  ${events.length} events  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`  integrated ${report.integratedLufs} LUFS · true peak ${report.truePeakDb} dBTP · master gain ${report.masterGainDb} dB · clipper shaped ${(report.clippedFraction * 100).toFixed(2)}% of samples · limiter max ${report.limiter.maxReductionDb} dB (${(report.limiter.fractionOver0p5dB * 100).toFixed(1)}% of samples > 0.5 dB)`);
  console.log(`  peak taken off per half second (dB): ${report.peakShavedPerHalfSecondDb.join(' ')}`);
  console.log(`  loudest 400 ms: ${report.loudestMomentary.lufs} LUFS at ${report.loudestMomentary.window[0]}–${report.loudestMomentary.window[1]} s`);
  console.log('  buses (pre-master): ' + Object.entries(report.buses).map(([k, v]) => `${k} pk ${v.peakDb} rms ${v.rmsDb}`).join(' · '));
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
