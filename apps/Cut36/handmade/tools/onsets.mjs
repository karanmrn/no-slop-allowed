// Onset + tempo read of an audio/video file. usage: node onsets.mjs <file> [--json out.json]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const file = process.argv[2];
const SR = 22050;
const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'], { maxBuffer: 1 << 30 });
const pcm = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1);
const hop = Math.round(SR / 100); // 10 ms
const n = Math.floor(pcm.length / hop);
// crude 3-band split with one-pole filters
let lp = 0, lp2 = 0; const aLow = Math.exp(-2 * Math.PI * 150 / SR), aMid = Math.exp(-2 * Math.PI * 2500 / SR);
const eL = new Float64Array(n), eM = new Float64Array(n), eH = new Float64Array(n), eA = new Float64Array(n);
for (let i = 0; i < n * hop; i++) {
  const x = pcm[i] / 32768;
  lp = aLow * lp + (1 - aLow) * x; lp2 = aMid * lp2 + (1 - aMid) * x;
  const low = lp, mid = lp2 - lp, high = x - lp2; const k = (i / hop) | 0;
  eL[k] += low * low; eM[k] += mid * mid; eH[k] += high * high; eA[k] += x * x;
}
const flux = (e) => { const f = new Float64Array(n); for (let i = 1; i < n; i++) { const a = Math.log1p(1000 * e[i] / hop), b = Math.log1p(1000 * e[i - 1] / hop); f[i] = Math.max(0, a - b); } return f; };
const fL = flux(eL), fA = flux(eA), fH = flux(eH);
const peaks = (f, minGap = 8, rel = 0.35) => { const mx = Math.max(...f); const out = []; for (let i = 2; i < n - 2; i++) { if (f[i] > rel * mx && f[i] >= f[i - 1] && f[i] >= f[i + 1] && f[i] >= f[i - 2] && f[i] >= f[i + 2]) { if (!out.length || i - out[out.length - 1].i >= minGap) out.push({ i, t: +((i * hop) / SR).toFixed(3), v: +(f[i] / mx).toFixed(2) }); else if (f[i] > f[out[out.length - 1].i]) out[out.length - 1] = { i, t: +((i * hop) / SR).toFixed(3), v: +(f[i] / mx).toFixed(2) }; } } return out; };
// tempo by autocorrelation of broadband flux
let best = [];
for (let bpm = 70; bpm <= 190; bpm += 0.5) { const lag = (60 * SR) / (bpm * hop); let s = 0; for (let i = 0; i + lag < n; i++) { const j = i + lag; const j0 = Math.floor(j), w = j - j0; s += fA[i] * ((1 - w) * fA[j0] + w * (fA[j0 + 1] || 0)); } best.push({ bpm, s }); }
best.sort((a, b) => b.s - a.s);
const rms = []; for (let i = 0; i < n; i += 50) { let s = 0; for (let k = i; k < Math.min(n, i + 50); k++) s += eA[k]; rms.push(+(10 * Math.log10(s / (50 * hop) + 1e-9)).toFixed(1)); }
const out = { dur: +((n * hop) / SR).toFixed(2), tempo: best.slice(0, 6).map((b) => `${b.bpm}:${b.s.toFixed(1)}`), low: peaks(fL, 10, 0.3).map((p) => p.t), all: peaks(fA, 8, 0.3).map((p) => p.t), high: peaks(fH, 8, 0.45).map((p) => p.t), rmsPerHalfSec: rms };
const j = process.argv.indexOf('--json'); if (j > 0) fs.writeFileSync(process.argv[j + 1], JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
