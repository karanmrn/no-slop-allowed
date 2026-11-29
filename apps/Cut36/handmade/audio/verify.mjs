#!/usr/bin/env node
// handmade/audio/verify.mjs — measure a rendered score against the picture, because nobody here can listen.
//
//   node handmade/audio/verify.mjs <file.wav> <score.mjs> [--json out.json] [--all] [--shift 0.03]
//        --all lists every sync point, not only the ones that need a look
//        --shift moves every sync point by that many seconds: a control run that should mostly FAIL
//
// The score module must export syncPoints() -> [{ name, t }]; HITS.dip / HITS.shockwave are used when present.
// What it reports:
//   SYNC      for every sync point: (a) the nearest onset listed by handmade/tools/onsets.mjs (three bands), and
//             (b) a direct 48 kHz measurement around the hit: how many dB the 5 ms energy rises in its best band and
//             whether it has an edge of its own within a few ms of the hit (clear / soft / NEIGHBOUR / MISSING). (a) cannot see everything —
//             see the notes it prints; (b) is the stricter test. --shift is the control: off the hits, (b) should fail.
//   LOUDNESS  ffmpeg ebur128 (integrated, true peak), astats (clipping), the dip-before-the-hit check, tail silence,
//             and where the loudest 400 ms and 100 ms of the file are.
//   SPECTRUM  RMS per band through ffmpeg filters.
//   STEREO    L/R correlation overall and per band, side/mid ratio, level lost when folded to mono.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loudness, Biquad } from './synth.mjs';

const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const [wavPath, scorePath] = argv;
if (!wavPath || !scorePath) { console.error('usage: node handmade/audio/verify.mjs <file.wav> <score.mjs> [--json out.json] [--all]'); process.exit(2); }
const TOL = 0.020, showAll = argv.includes('--all'), SHIFT = Number(opt('shift') || 0);   // --shift 0.03: control run, every point moved off its hit
const dB = (x) => 10 * Math.log10(Math.max(x, 1e-12));

// ── read the WAV (16-bit PCM stereo, as synth.mjs writes it) ──
const buf = fs.readFileSync(wavPath);
let off = 12, SR = 48000, ch = 2, dataAt = 44, dataLen = buf.length - 44;
while (off + 8 <= buf.length) { const id = buf.toString('ascii', off, off + 4), sz = buf.readUInt32LE(off + 4); if (id === 'fmt ') { ch = buf.readUInt16LE(off + 10); SR = buf.readUInt32LE(off + 12); } if (id === 'data') { dataAt = off + 8; dataLen = sz; break; } off += 8 + sz + (sz & 1); }
const N = Math.floor(dataLen / (2 * ch)), L = new Float64Array(N), R = new Float64Array(N);
for (let i = 0; i < N; i++) { L[i] = buf.readInt16LE(dataAt + i * 2 * ch) / 32768; R[i] = ch > 1 ? buf.readInt16LE(dataAt + i * 2 * ch + 2) / 32768 : L[i]; }
const mod = await import(pathToFileURL(path.resolve(scorePath)).href), H = mod.HITS || {}, points = (mod.syncPoints ? mod.syncPoints() : []).map((p) => ({ ...p, t: +(p.t + SHIFT).toFixed(4) }));
const out = { file: wavPath, seconds: N / SR, sync: [], notes: [] };
console.log(`\n${wavPath}  ${(N / SR).toFixed(3)} s  ${SR} Hz  ${ch} ch  ·  ${points.length} sync points\n`);

// ── SYNC (a): the project's onset tool ──
const toolPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'onsets.mjs');
const tr = spawnSync('node', [toolPath, wavPath], { encoding: 'utf8', maxBuffer: 1 << 26 });
let tool = null; try { tool = JSON.parse(tr.stdout); } catch { out.notes.push('onsets.mjs did not return JSON'); }
// onsets.mjs hops by round(22050/100) = 221 samples but prints hop/100, so its clock runs 221/220.5 slow (0.23 %: 34 ms by 15 s).
const DRIFT = 221 / 220.5;
const toolOnsets = tool ? [['low', tool.low], ['all', tool.all], ['high', tool.high]].flatMap(([band, a]) => a.map((t) => ({ band, raw: t, t: t * DRIFT }))) : [];

// Why a hit is not listed: the tool's own flux, recomputed here with its exact arithmetic, read at the hit.
const why = (() => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', wavPath, '-ac', '1', '-ar', '22050', '-f', 's16le', '-'], { maxBuffer: 1 << 30 });
  const pcm = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1), hp = 221, n = Math.floor(pcm.length / hp);
  const a1 = Math.exp((-2 * Math.PI * 150) / 22050), a2 = Math.exp((-2 * Math.PI * 2500) / 22050), e = [new Float64Array(n), new Float64Array(n), new Float64Array(n)]; let lp = 0, lp2 = 0;
  for (let i = 0; i < n * hp; i++) { const x = pcm[i] / 32768; lp = a1 * lp + (1 - a1) * x; lp2 = a2 * lp2 + (1 - a2) * x; const k = (i / hp) | 0, hi = x - lp2; e[0][k] += lp * lp; e[1][k] += x * x; e[2][k] += hi * hi; }
  const fl = e.map((b) => { const f = new Float64Array(n); for (let i = 1; i < n; i++) f[i] = Math.max(0, Math.log1p((1000 * b[i]) / hp) - Math.log1p((1000 * b[i - 1]) / hp)); return f; }), mx = fl.map((f) => Math.max(...f)), need = [0.3, 0.3, 0.45], gap = [10, 8, 8], nm = ['low', 'all', 'high'];
  return (t) => {
    const k0 = Math.round((t * 22050) / hp); let best = { v: 0 };
    for (let b = 0; b < 3; b++) for (let k = Math.max(2, k0 - 2); k <= Math.min(n - 3, k0 + 2); k++) { const v = fl[b][k] / mx[b]; if (v / need[b] > (best.v / (best.need || 1))) best = { v, need: need[b], band: nm[b], b, k }; }
    if (k0 < 2) return 'the tool cannot list anything in its first 20 ms';
    if (!best.band) return 'no flux at all';
    if (best.v < best.need) return `flux ${Math.round(best.v * 100)} % of the file's largest in ${best.band} (needs ${best.need * 100} %)`;
    let big = null; for (let k = best.k - gap[best.b]; k <= best.k + gap[best.b]; k++) if (k >= 0 && k < n && k !== best.k && fl[best.b][k] > fl[best.b][best.k]) big = k;
    return big !== null ? `flux ${Math.round(best.v * 100)} % in ${best.band}, but a larger peak ${Math.abs(big - best.k) * 10} ms away takes the slot (one per ${gap[best.b] * 10} ms)` : `flux ${Math.round(best.v * 100)} % in ${best.band}: not a local maximum over +-20 ms`;
  };
})();

// ── SYNC (b): direct measurement. Three bands split like the tool's (150 Hz, 2.5 kHz one-poles), 5 ms energy every 1 ms ──
const hop = SR / 1000, nf = Math.floor(N / hop), aL = Math.exp((-2 * Math.PI * 150) / SR), aM = Math.exp((-2 * Math.PI * 2500) / SR);
const e1 = [new Float64Array(nf), new Float64Array(nf), new Float64Array(nf)];
{ let lp = 0, lp2 = 0; for (let i = 0; i < nf * hop; i++) { const x = (L[i] + R[i]) / 2; lp = aL * lp + (1 - aL) * x; lp2 = aM * lp2 + (1 - aM) * x; const k = (i / hop) | 0, lo = lp, mi = lp2 - lp, hi = x - lp2; e1[0][k] += lo * lo; e1[1][k] += mi * mi; e1[2][k] += hi * hi; } }
const env = e1.map((e) => { const o = new Float64Array(nf); let s = 0; for (let k = 0; k < nf; k++) { s += e[k]; if (k >= 5) s -= e[k - 5]; o[k] = s / (5 * hop); } return o; });   // o[k] = mean energy of the 5 ms ending at k+1 ms
const BAND = ['low', 'mid', 'high'];
function measure(t) {
  const k0 = Math.round(t * 1000), step = (b, k) => dB(env[b][k] + 1e-10) - dB((k >= 3 ? env[b][k - 3] : 0) + 1e-10);   // dB gained in 3 ms
  // mid and high bands carry the attack: level across the hit, and the steepest 3 ms step that starts within -4 .. +6 ms of it
  const per = [];
  for (const b of [1, 2]) {
    let pre = 0, c = 0; for (let k = k0 - 22; k <= k0 - 2; k += 5) if (k >= 4) { pre += env[b][k]; c++; } pre = c ? pre / c : 0;
    let post = 0; for (let k = k0 + 4; k <= k0 + 24 && k < nf; k++) post = Math.max(post, env[b][k]);
    if (post < 1e-9) continue;   // nothing there in this band (below -90 dBFS)
    let edge = 0, ke = k0 + 2; for (let k = Math.max(0, k0 - 2); k <= k0 + 8 && k < nf; k++) { const d = step(b, k); if (d > edge) { edge = d; ke = k; } }
    const rise = Math.min(60, dB(post) - dB(Math.max(pre, 1e-10)));
    per.push({ rise, edge: Math.min(60, edge), band: BAND[b], offsetMs: t < 0.003 ? 0 : ke - 2 - k0, score: Math.min(rise, 1.5 * edge) });
  }
  const best = per.sort((a, b) => b.score - a.score)[0] || { rise: -99, edge: 0, band: '-', offsetMs: 0 };
  // the low band cannot be timed to the millisecond (one cycle of 50 Hz is 20 ms): 20 ms of energy after the hit against the 35 ms before it
  const sum = (a, b2) => { let s2 = 0, c = 0; for (let k = Math.max(0, a); k < b2 && k < nf; k++) { s2 += e1[0][k]; c++; } return c ? s2 / (c * hop) : 0; };
  const lowRise = Math.min(60, dB(sum(k0 + 2, k0 + 22) + 1e-10) - dB(sum(k0 - 40, k0 - 5) + 1e-10));
  const verdict = best.rise >= 6 && best.edge >= 4 ? 'clear' : best.rise >= 3 && best.edge >= 2 ? 'soft' : lowRise >= 6 ? 'low only' : best.rise >= 3 || lowRise >= 3 ? 'NEIGHBOUR' : 'MISSING';
  return { ...best, lowRise, verdict };
}
let fail = 0, soft = 0, unlisted = 0;
const rows = points.map((p) => {
  const near = toolOnsets.reduce((a, o) => (!a || Math.abs(o.t - p.t) < Math.abs(a.t - p.t) ? o : a), null), m = measure(p.t);
  const toolOk = !!near && Math.abs(near.t - p.t) <= TOL, direct = m.verdict;
  if (!toolOk) unlisted++; if (direct === 'MISSING' || direct === 'NEIGHBOUR') fail++; else if (direct !== 'clear') soft++;
  const row = { name: p.name, t: p.t, tool: toolOk ? { band: near.band, printed: near.raw, deltaMs: +((near.t - p.t) * 1000).toFixed(1) } : null, why: toolOk ? undefined : why(p.t), direct: { riseDb: +m.rise.toFixed(1), edgeDb: +m.edge.toFixed(1), band: m.band, offsetMs: m.offsetMs, lowRiseDb: +m.lowRise.toFixed(1), verdict: direct } };
  out.sync.push(row); return row;
});
console.log('SYNC   hit                  time     onsets.mjs          direct 48 kHz: rise | own edge | band | offset | low-band rise      why onsets.mjs does not list it');
for (const r of rows) {
  if (!showAll && r.tool && r.direct.verdict === 'clear') continue;
  console.log(`       ${r.name.padEnd(18)} ${r.t.toFixed(3).padStart(7)}   ${(r.tool ? `${r.tool.band.padEnd(4)} ${String(r.tool.deltaMs).padStart(6)} ms` : 'not listed').padEnd(18)}  +${String(r.direct.riseDb).padStart(4)} dB | +${String(r.direct.edgeDb).padStart(4)} dB/3ms | ${String(r.direct.band).padEnd(4)} | ${String(r.direct.offsetMs).padStart(2)} ms | low ${(r.direct.lowRiseDb >= 0 ? '+' : '') + r.direct.lowRiseDb} dB  ${r.direct.verdict.padEnd(9)}${r.tool ? '' : '  <- ' + r.why}`);
}
const listed = rows.length - unlisted;
console.log(`       ${rows.length} points · onsets.mjs lists an onset within ${TOL * 1000} ms for ${listed} · direct measurement: ${rows.length - fail - soft} clear, ${soft} soft or low-only, ${fail} not distinct${showAll ? '' : '   (rows that pass both are hidden; --all shows them)'}`);
console.log('       direct verdicts: clear = above 150 Hz (mid or high band) the 5 ms energy rises >= 6 dB across the hit AND steps >= 4 dB within 3 ms, starting -4..+6 ms from it;');
console.log('              soft = 3 dB and 2 dB; low only = no such attack, but the band below 150 Hz rises >= 6 dB (good to ~10 ms, not to the frame);');
console.log('              NEIGHBOUR = the level rises but the edge is another event\'s; MISSING = no rise of 3 dB.');
console.log(`       notes: onsets.mjs prints hop/100 while hopping 221 samples at 22050 Hz, so its times read ${((DRIFT - 1) * 100).toFixed(2)} % early (corrected above);`);
console.log('              it lists a peak only above 30-45 % of the file\'s largest flux and at most one per 80-100 ms, so quiet hits and close neighbours are never listed.');
if (tool) console.log(`       onsets.mjs tempo estimate: ${tool.tempo.slice(0, 3).join('  ')}`);
Object.assign(out, { syncSummary: { points: rows.length, toolListed: listed, clear: rows.length - fail - soft, soft, missing: fail }, tempo: tool?.tempo });

// ── LOUDNESS ──
const ff = (args) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wavPath, ...args, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }); return r.stderr || ''; };
const eb = ff(['-af', 'ebur128=peak=true']), summary = eb.slice(eb.lastIndexOf('Summary:'));
const I = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]), LRA = Number(/LRA:\s+(-?[\d.]+) LU/.exec(summary)?.[1]), TP = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
const as = ff(['-af', 'astats=measure_perchannel=none']), stat = (k) => Number(new RegExp(`${k}:\\s+(-?[\\d.]+)`).exec(as)?.[1]);
let full = 0, pk = 0; for (let i = 0; i < N; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > pk) pk = a; if (a >= 32767 / 32768) full++; }
const rms = (a, b) => { let s = 0; const i0 = Math.max(0, Math.round(a * SR)), i1 = Math.min(N, Math.round(b * SR)); for (let i = i0; i < i1; i++) s += L[i] * L[i] + R[i] * R[i]; return dB(s / (2 * Math.max(1, i1 - i0))); };
const peakIn = (a, b) => { let m = 0; for (let i = Math.max(0, Math.round(a * SR)); i < Math.min(N, Math.round(b * SR)); i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i])); return 20 * Math.log10(Math.max(m, 1e-9)); };
const lk = loudness(L, R); let im = 0; lk.momentary.forEach((v, i) => { if (v > lk.momentary[im]) im = i; });
let r100 = { v: -200, t: 0 }; for (let t = 0; t + 0.1 <= N / SR; t += 0.01) { const v = rms(t, t + 0.1); if (v > r100.v) r100 = { v, t }; }
const tailMax = peakIn(N / SR - 0.05, N / SR), lastNonZero = (() => { for (let i = N - 1; i >= 0; i--) if (L[i] !== 0 || R[i] !== 0) return i / SR; return 0; })();
const ok = (c) => (c ? 'ok  ' : 'FAIL');
console.log('\nLOUDNESS');
console.log(`  ${ok(I >= -15 && I <= -13)} integrated ${I} LUFS (target -15 .. -13) · range ${LRA} LU   [ffmpeg ebur128]`);
console.log(`  ${ok(TP <= -1.0)} true peak ${TP} dBTP (limit -1.0)   [ffmpeg ebur128]   sample peak ${(20 * Math.log10(pk)).toFixed(2)} dBFS`);
console.log(`  ${ok(full === 0)} samples at full scale: ${full} · astats: peak ${stat('Peak level dB')} dB, RMS ${stat('RMS level dB')} dB, flat factor ${stat('Flat factor')}, DC ${stat('DC offset')}`);
console.log(`  ${ok(tailMax < -120)} last 50 ms peak ${tailMax <= -179 ? 'digital zero' : tailMax.toFixed(1) + ' dBFS'} · last non-zero sample at ${lastNonZero.toFixed(4)} s`);
const top = []; for (let t = 0; t + 0.1 <= N / SR; t += 0.01) top.push({ t, v: rms(t, t + 0.1) }); top.sort((a, b) => b.v - a.v); const tops = []; for (const x of top) { if (tops.every((y) => Math.abs(y.t - x.t) > 0.3)) tops.push(x); if (tops.length === 6) break; }
console.log(`  loudest 400 ms (BS.1770 momentary): ${lk.momentary[im].toFixed(1)} LUFS at ${(im * 0.1).toFixed(1)}-${(im * 0.1 + 0.4).toFixed(1)} s`);
console.log(`  loudest 100 ms windows (RMS dBFS @ start): ${tops.map((x) => `${x.v.toFixed(1)} @ ${x.t.toFixed(2)}`).join(' · ')}`);
Object.assign(out, { loudness: { integrated: I, range: LRA, truePeak: TP, samplePeakDb: +(20 * Math.log10(pk)).toFixed(2), fullScaleSamples: full, tailPeakDb: tailMax, lastNonZero, loudest400ms: { lufs: +lk.momentary[im].toFixed(2), from: +(im * 0.1).toFixed(1) }, loudest100ms: { rmsDb: +r100.v.toFixed(2), at: +r100.t.toFixed(2) } } });
{ const strong = points.filter((p) => !p.light).map((p) => ({ name: p.name, t: p.t, m: lk.momentary[Math.min(lk.momentary.length - 1, Math.round(p.t * 10))] ?? -99, r: rms(p.t, p.t + 0.1) })).sort((a, b) => b.r - a.r).slice(0, 8);
  console.log('  biggest hits by the 100 ms after them (RMS dBFS | 400 ms LUFS): ' + strong.map((x) => `${x.name} ${x.r.toFixed(1)}|${x.m.toFixed(1)}`).join(' · ')); out.biggestHits = strong; }
if (H.dip && H.shockwave !== undefined) {
  const [d0, d1] = H.dip, dip = rms(d0, d1), hit = rms(H.shockwave, H.shockwave + 0.2), dipPk = peakIn(d0, d1), hitPk = peakIn(H.shockwave, H.shockwave + 0.2), mAt = (t) => lk.momentary[Math.round(t * 10)];
  const hitM = mAt(H.shockwave + 0.05), rivals = lk.momentary.map((v, i) => ({ v, t: i * 0.1 })).filter((x) => Math.abs(x.t - H.shockwave) > 0.45).sort((a, b) => b.v - a.v)[0];
  console.log(`  ${ok(hit - dip >= 12)} dip ${d0}-${d1} s: RMS ${dip.toFixed(1)} dBFS (peak ${dipPk.toFixed(1)}) · hit ${H.shockwave} s +200 ms: RMS ${hit.toFixed(1)} dBFS (peak ${hitPk.toFixed(1)}) -> ${(hit - dip).toFixed(1)} dB apart (need >= 12)`);
  console.log(`  ${ok(hitM > rivals.v)} the hit is the loudest moment: 400 ms from ${(H.shockwave + 0.05).toFixed(1)} s = ${hitM.toFixed(1)} LUFS · loudest 400 ms elsewhere = ${rivals.v.toFixed(1)} LUFS at ${rivals.t.toFixed(1)} s`);
  out.dip = { dipRmsDb: +dip.toFixed(2), hitRmsDb: +hit.toFixed(2), apartDb: +(hit - dip).toFixed(2), hitMomentary: +hitM.toFixed(2), loudestElsewhere: { lufs: +rivals.v.toFixed(2), at: rivals.t } };
}
console.log('  momentary LUFS, 400 ms windows starting every 0.5 s: ' + lk.momentary.filter((_, i) => i % 5 === 0).map((v) => v.toFixed(0)).join(' '));
console.log('  RMS per half second (dBFS): ' + Array.from({ length: Math.ceil(N / SR / 0.5) }, (_, i) => rms(i * 0.5, i * 0.5 + 0.5).toFixed(0)).join(' '));

// ── SPECTRUM (ffmpeg filters) ──
const bands = [['sub  < 60 Hz', 'lowpass=f=60,lowpass=f=60'], ['bass 60-250', 'highpass=f=60,highpass=f=60,lowpass=f=250,lowpass=f=250'], ['mid  250-2k', 'highpass=f=250,highpass=f=250,lowpass=f=2000,lowpass=f=2000'], ['pres 2k-8k', 'highpass=f=2000,highpass=f=2000,lowpass=f=8000,lowpass=f=8000'], ['air  > 8k', 'highpass=f=8000,highpass=f=8000']];
const wide = stat('RMS level dB'); out.spectrum = {};
console.log(`\nSPECTRUM   RMS per band, relative to the full-band RMS (${wide} dBFS)   [ffmpeg highpass/lowpass + astats]`);
for (const [name, f] of bands) { const s = ff(['-af', `${f},astats=measure_perchannel=none`]), v = Number(/RMS level dB:\s+(-?[\d.]+)/.exec(s)?.[1]); out.spectrum[name] = +(v - wide).toFixed(1); console.log(`  ${name.padEnd(13)} ${(v - wide).toFixed(1).padStart(6)} dB  ${'#'.repeat(Math.max(0, Math.round(40 + (v - wide))))}`); }
const sp = out.spectrum, lowSum = dB(10 ** (sp['sub  < 60 Hz'] / 10) + 10 ** (sp['bass 60-250'] / 10)), hiSum = dB(10 ** (sp['pres 2k-8k'] / 10) + 10 ** (sp['air  > 8k'] / 10));
console.log(`  ${ok(lowSum - hiSum < 22 && lowSum - hiSum > 0)} below 250 Hz vs above 2 kHz: ${(lowSum - hiSum).toFixed(1)} dB (mud if far above ~20, hiss if below 0)`);

// ── STEREO ──
const corr = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / Math.sqrt(aa * bb + 1e-20); };
const filt = (x, type, fc) => { const f1 = new Biquad(type, fc), f2 = new Biquad(type, fc), o = new Float64Array(x.length); for (let i = 0; i < x.length; i++) o[i] = f2.run(f1.run(x[i])); return o; };
let mm = 0, ss = 0, ll = 0, rr = 0, diff = 0; for (let i = 0; i < N; i++) { const m = (L[i] + R[i]) / 2, s = (L[i] - R[i]) / 2; mm += m * m; ss += s * s; ll += L[i] * L[i]; rr += R[i] * R[i]; if (L[i] !== R[i]) diff++; }
const c = corr(L, R), cLow = corr(filt(L, 'lp', 150), filt(R, 'lp', 150)), cHigh = corr(filt(L, 'hp', 2500), filt(R, 'hp', 2500)), monoLoss = dB(mm / N) - dB((ll + rr) / (2 * N));
console.log('\nSTEREO');
console.log(`  ${ok(diff > N * 0.5 && c < 0.995)} channels differ in ${((diff / N) * 100).toFixed(0)} % of samples · correlation ${c.toFixed(3)} (1 = mono) · side/mid ${(dB(ss) - dB(mm)).toFixed(1)} dB · L ${dB(ll / N).toFixed(1)} / R ${dB(rr / N).toFixed(1)} dBFS`);
console.log(`  ${ok(c > 0.3 && monoLoss > -1.5 && cLow > 0.9)} mono fold-down loses ${(-monoLoss).toFixed(2)} dB · correlation below 150 Hz ${cLow.toFixed(3)} · above 2.5 kHz ${cHigh.toFixed(3)}`);
Object.assign(out, { stereo: { correlation: +c.toFixed(3), sideMidDb: +(dB(ss) - dB(mm)).toFixed(1), monoLossDb: +(-monoLoss).toFixed(2), corrLow: +cLow.toFixed(3), corrHigh: +cHigh.toFixed(3) } });
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(out, null, 1));
console.log('');
