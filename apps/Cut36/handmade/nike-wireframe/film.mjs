// handmade/nike-wireframe/film.mjs — NIKE / a line becomes a shoe. 1080x1920, 60 fps, 15.0 s, 120 BPM.
// White wireframe on black after @ryan_bro0ks' reel: one object, one geometric change per shot, a single
// glowing point that carries the eye from the first frame to the last, small captions word by word.
import { E, seg, clamp, lerp, TAU, layer, cached, rng } from '../engine/core.mjs';
import { W, H, camera, ZBuf, Ink, inkLine, projectAll, occludeP, bloomOnto, drawDust, drawDot, drawCaptions, captionWordBox, CAP, swooshOutline, mix3, ss, pointAt, curve1 } from './wire.mjs';
import { SHOE, soleLines, deform, place, wall, section, U_SEAM, XE, EYE, KNOT, AIR, SWO, airCentre, yB, yT, YHI, silhouetteUV, tongue } from './shoe.mjs';

const F = 2600, CY = 845, FPS = 60;
// two stroke weights, as in the reference: contour and construction
export const STYLE = { bright: { w: 3.4, lum: 1 }, lace: { w: 3.4, lum: 1 }, mid: { w: 1.8, lum: 0.74 }, mesh: { w: 1.8, lum: 0.46 }, thin: { w: 1.8, lum: 0.62 } };

// ---------- timing (seconds, absolute; the beat is 0.5 s) ----------
export const T = {
  dotOn: 0.0, draw0: 0.5, draw1: 1.0,                                   // the point, then the line
  bend0: 1.5, bend1: 2.5, ext0: 3.0, ext1: 3.36,                        // the line closes into the sole outline, then rises
  ribs0: 3.5, ribsDur: 0.8, swoosh0: 4.15, swoosh1: 4.7, tongue: 4.3,   // the upper, rib by rib
  lace0: 4.5, laceBar: 4.62, lace1: 5.38, cinch: 5.5,                   // laces, knot, pull
  lift0: 6.0, air0: 6.3, apex: 6.72, strike: 7.0, release: 7.5, toeOff: 7.85,   // the heel strike and the spring
  run0: 8.5, lastStrike: 10.5, leap: 10.7,                              // strikes at 8.5 9.0 9.5 10.0 10.5
  orbit0: 10.85, orbit1: 11.95, col0: 11.35, lock: 12.0,                // orbit, the mesh pours into the Swoosh
  roll0: 12.08, launch: 12.55, just: 13.0, do: 13.5, it: 13.875, stop: 14.125,
};
const STRIKES = [8.5, 9.0, 9.5, 10.0, 10.5];
const HITS = [[T.draw1, 0.15], [T.bend1, 0.35], [T.ext0, 0.2], [T.cinch, 0.35], [T.strike, 0.9], [T.release, 0.3], ...STRIKES.map((s) => [s, 0.14]), [T.lock, 0.8], [T.stop, 0.2]];
const hitGlow = (t) => { let g = 1; for (const [h, a] of HITS) if (t >= h) g += a * Math.exp(-(t - h) * 7.5); return g; };

export const PHRASES = [
  { words: ['it', 'starts', 'as', 'a', 'line.'], at: [0.25, 0.5, 0.625, 0.75, 0.875], out: 1.36 },
  { words: ['then', 'it', 'learns', 'to', 'bend.'], at: [1.5, 1.75, 2.0, 2.25, 2.5], out: 3.3 },
  { words: ['rib', 'by', 'rib,'], at: [3.5, 3.64, 3.78], out: 4.34 },
  { words: ['it', 'pulls', 'itself', 'together.'], at: [4.5, 4.75, 5.0, 5.5], out: 6.05 },
  { words: ['it', 'takes', 'the', 'hit.'], at: [6.25, 6.5, 6.75, 7.0], out: 7.4, rise: [0.17, 0.17, 0.17, 0.07] },     // the last word lands with the heel
  { words: ['and', 'gives', 'it', 'back.'], at: [7.5, 7.75, 7.875, 8.0], out: 8.52, rise: [0.17, 0.17, 0.17, 0.09] },
  { words: ['so', 'you', 'keep', 'going.'], at: [8.75, 9.0, 9.25, 9.5], out: 10.9 },
  { words: ['just', 'do', 'it'], at: [T.just, T.do, T.it], out: 99, cx: W / 2 - 6 },      // the full stop is the point itself
];

// ---------- small helpers ----------
const key = (keys) => (t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const a = keys[i - 1], b = keys[i], p = (b[2] || E.inOutCubic)(seg(t, a[0], b[0])); return Array.isArray(a[1]) ? mix3(a[1], b[1], p) : lerp(a[1], b[1], p); }
  return keys[keys.length - 1][1];
};
const herm = (s, p0, m0, p1, m1) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1; };

// ---------- the first line and how it bends ----------
// The sole's ground outline, walked from the seam; a curl of 0 straightens it into one line of the same
// length, a curl of 1 is the outline. Every state in between is a true bend: no segment changes length.
const CURL = (() => {
  const N = 300, pts = [];
  for (let i = 0; i <= N; i++) { const p = wall(U_SEAM + i / N, 0, 0); pts.push([p[0], p[2]]); }
  const ds = [], th = [];
  for (let i = 0; i < N; i++) { const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1]; ds.push(Math.hypot(dx, dz)); th.push(Math.atan2(dz, dx)); }
  for (let i = 1; i < N; i++) { while (th[i] - th[i - 1] > Math.PI) th[i] -= TAU; while (th[i] - th[i - 1] < -Math.PI) th[i] += TAU; }
  const P = ds.reduce((a, b) => a + b, 0); let acc = 0, a = 0; while (acc + ds[a] < P / 2) { acc += ds[a]; a++; }
  const mid = [(pts[a][0] + pts[a + 1][0]) / 2, (pts[a][1] + pts[a + 1][1]) / 2];
  const d = th[a] - Math.PI; return { N, ds, th, a, mid, P, psi0: -Math.atan2(Math.sin(d), Math.cos(d)) };
})();
function curl(k) {
  const { N, ds, th, a, mid } = CURL, out = new Array(N + 1), h = (i) => th[a] + k * (th[i] - th[a]);
  let x = mid[0] + 0.5 * ds[a] * Math.cos(th[a]), z = mid[1] + 0.5 * ds[a] * Math.sin(th[a]);
  out[a + 1] = [x, 0, z];
  for (let i = a + 1; i < N; i++) { x += ds[i] * Math.cos(h(i)); z += ds[i] * Math.sin(h(i)); out[i + 1] = [x, 0, z]; }
  x = mid[0] - 0.5 * ds[a] * Math.cos(th[a]); z = mid[1] - 0.5 * ds[a] * Math.sin(th[a]);
  out[a] = [x, 0, z];
  for (let i = a - 1; i >= 0; i--) { x -= ds[i] * Math.cos(h(i)); z -= ds[i] * Math.sin(h(i)); out[i] = [x, 0, z]; }
  return out;
}
const curlK = (t) => (t <= T.bend1 ? E.inOutCubic(seg(t, T.bend0, T.bend1)) : 1 - 0.028 * Math.exp(-10 * (t - T.bend1)) * Math.sin(22 * (t - T.bend1)));
const extAt = (t) => (t < T.ext0 ? 0 : t >= T.ext1 + 0.2 ? 1 : E.outBack(seg(t, T.ext0, T.ext1), 1.5));

// ---------- the shoe's motion ----------
// Everything after 6.0 s lives in a "runner" frame: the belt moves under it at V, the ball of the foot is at xBall.
const X_REST = 60, OXO = X_REST - 200;               // where the shoe stands while it is being built
const V = 1200, TC = 0.5, TS = 0.2, XS = 120, FLEX = 0.75, X_FLOAT = 30;
const beltV = (t) => V * ss(T.release, T.release + 0.5, t);
const G = (t) => { const p = clamp((t - T.release) / 0.5); return V * 0.5 * (p * p * p - (p * p * p * p) / 2) + V * Math.max(0, t - T.release - 0.5); };
const SW_PITCH = curve1([[0, 0], [0.25, -0.95], [0.55, -0.55], [0.8, 0.08], [1, 0.24]]);
const SW_CLEAR = curve1([[0, 0], [0.12, 34], [0.38, 150], [0.7, 96], [0.9, 28], [1, 0]]);
const LEAP_PITCH = curve1([[0, 0], [0.22, -0.6], [0.6, -0.24], [1, -0.05]]);
const strikeComp = (tau) => (tau < 0 ? 0 : 0.92 * (1 - Math.exp(-14 * tau) * Math.cos(26 * tau)));
/** { xBall, clear, pitch, flex, comp } at time t */
function pose(t) {
  const P = { xBall: X_REST, clear: 0, pitch: 0, flex: 0, comp: 0 };
  if (t < T.lift0) return P;
  if (t < T.strike) {                                   // lift, hang, drop on the heel
    const e = E.inOutCubic(seg(t, T.lift0, T.apex)), d = E.inQuad(seg(t, T.apex, T.strike));
    P.clear = 78 * e * (1 - d); P.pitch = 0.3 * e - 0.03 * d; P.xBall = X_REST - 14 * e * (1 - d); return P;
  }
  if (t < T.release) {                                  // heel strike, roll flat, sit on the air
    P.pitch = 0.27 * (1 - E.outCubic(seg(t, T.strike, T.strike + 0.26)));
    P.comp = strikeComp(t - T.strike) + 0.1 * E.inQuad(seg(t, T.release - 0.09, T.release)); return P;
  }
  const rel = t - T.release, spring = Math.exp(-9 * rel) * Math.cos(24 * rel);
  if (t < T.toeOff) {                                   // the air gives it back: heel-off on the moving belt
    P.comp = 1.02 * spring; P.xBall = X_REST - G(t); P.flex = FLEX * E.inOutQuad(seg(t, T.release + 0.02, T.toeOff)); return P;
  }
  if (t < T.run0) {                                     // the first, longer swing
    const s = seg(t, T.toeOff, T.run0), dur = T.run0 - T.toeOff;
    P.comp = 1.02 * spring; P.xBall = herm(s, X_REST - G(T.toeOff), -beltV(T.toeOff) * dur, XS, -V * dur);
    P.pitch = SW_PITCH(s); P.clear = SW_CLEAR(s); P.flex = FLEX * (1 - E.outCubic(clamp(s / 0.3))); return P;
  }
  const k = Math.min(Math.floor((t - T.run0) / TC + 1e-9), STRIKES.length - 1), tau = t - (T.run0 + k * TC), p = tau / TC;
  if (tau <= TS) {                                      // stance: locked to the belt
    P.xBall = XS - V * tau; P.pitch = 0.24 * (1 - E.outCubic(clamp(p / 0.15)));
    P.flex = FLEX * E.inOutQuad(clamp((p - 0.2) / 0.2)); P.comp = 0.95 * E.bump(Math.pow(clamp(tau / 0.17), 0.6)); return P;
  }
  if (k < STRIKES.length - 1) {                         // swing
    const s = (p - 0.4) / 0.6, dur = TC - TS;
    P.xBall = herm(s, XS - V * TS, -V * dur, XS, -V * dur); P.pitch = SW_PITCH(s); P.clear = SW_CLEAR(s); P.flex = FLEX * (1 - E.outCubic(clamp(s / 0.3))); return P;
  }
  const s = seg(t, T.leap, T.col0), dur = T.col0 - T.leap;     // the last toe-off does not come down
  P.xBall = herm(s, XS - V * TS, -V * dur * 0.9, X_FLOAT, 0); P.clear = 212 * E.outCubic(s); P.pitch = LEAP_PITCH(s) * (1 - seg(t, T.col0, T.col0 + 0.4)); P.flex = FLEX * (1 - E.outCubic(clamp(s / 0.3)));
  return P;
}
const BOTTOM = (() => { const o = []; for (let x = -4; x <= 300; x += 5) o.push([148 + (x - 148) * 1.016, yB(x), 0]); return o; })();
/** deformation + rigid placement for a pose, with the lowest point of the sole resting `clear` above the ground */
function placement(ps) {
  const D = { comp: ps.comp, flex: ps.flex }, Tm = { pitch: ps.pitch, px: 200, py: 0, x: ps.xBall - 200, y: 0 };
  if (ps.pitch || ps.flex) { let m = 1e9; for (const b of BOTTOM) { const q = place(deform(b, D), Tm); if (q[1] < m) m = q[1]; } Tm.y = ps.clear - m; } else Tm.y = ps.clear;
  const still = !ps.comp && !ps.flex;
  return { D, T: Tm, tx: still ? (p) => place(p, Tm) : (p) => place(deform(p, D), Tm) };
}

// ---------- the final Swoosh ----------
const DF = 1300, SW_W = 620, TRACK = 0.72;
const FIN = (() => {
  const pl = placement(pose(T.lock)), C = pl.tx([148, 58, 0]), S = (SW_W * DF) / (F * 24);
  const pt = (xs, ys) => [C[0] - (xs - 12) * S, C[1] - (ys - 12) * S, 0];
  const out = swooshOutline(), n = out.length;
  let iHook = 0, best = 1e9; out.forEach(([x, y], i) => { const d = Math.hypot(x - 3.39, y - 7.828); if (d < best) { best = d; iHook = i; } });
  // The shoe's side silhouette maps onto the Swoosh as a ribbon between two chains that both run from the
  // tail tip to the hook tip: the under edge (ground line of the shoe) and the top edge (its top line).
  // Heel goes to the tail, toe curls into the hook.
  const near = (cx, cy, arr) => { let k = 0, bd = 1e9; arr.forEach(([x, y], i) => { const d = Math.hypot(x - cx, y - cy); if (d < bd) { bd = d; k = i; } }); return k; };
  const chain = (arr, iSplit) => { const cum = [0]; for (let i = 1; i < arr.length; i++) cum.push(cum[i - 1] + Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]));
    const at = (d) => { let i = 1; while (i < arr.length - 1 && cum[i] < d) i++; const f = clamp((d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)); return [lerp(arr[i - 1][0], arr[i][0], f), lerp(arr[i - 1][1], arr[i][1], f)]; };
    const P1 = 0.6; return (p) => at(p <= P1 ? (p / P1) * cum[iSplit] : cum[iSplit] + ((p - P1) / (1 - P1)) * (cum[arr.length - 1] - cum[iSplit])); };
  const lowArr = out.slice(0, iHook + 1), upArr = [out[0], ...out.slice(iHook).reverse()];
  const lower = chain(lowArr, near(6.442, 15.276, lowArr)), upper = chain(upArr, near(6.666, 12.448, upArr));
  const fromUV = ([u, v]) => { const a = lower(u), b = upper(u); return pt(lerp(a[0], b[0], v), lerp(a[1], b[1], v)); };
  const line = out.map(([x, y]) => pt(x, y)); line.push(line[0].slice());
  return { C, S, pt, fromUV, line, out, iHook };
})();
// the mesh breathes out a little, then is pulled in, toe first; the heel snaps into the tail tip exactly on the lock
const colEase = (t, u) => { const tau = (t - T.col0) / (T.lock - T.col0); if (tau <= 0) return 0; if (tau >= 1) return 1; const x = clamp((tau - 0.16 * (1 - u)) / 0.84); return E.inBack(x, 1.25); };

// ---------- camera ----------
const KICKS = [[T.strike, 16], [T.strike + 0.24, 5], ...STRIKES.map((s) => [s, 4.5])];        // the frame takes the hit too
const driftW = (t) => ss(1.5, 2.5, t) * (1 - ss(10.9, 11.6, t));
const yawK = key([[1.5, CURL.psi0], [2.5, 0.1], [3.0, 0.1], [3.5, 0.5], [6.0, 0.58, E.inOutQuad], [6.9, 0.12], [7.6, 0.14, E.inOutQuad], [8.3, 0.16], [10.85, 0.2, E.inOutQuad], [11.95, Math.PI]]);
const pitchK = key([[1.5, 0.95], [2.5, 0.8], [3.0, 0.8], [3.5, 0.42], [6.0, 0.42], [6.9, 0.09], [7.6, 0.09], [8.3, 0.16], [10.85, 0.16], [11.9, 0]]);
const yawAt = (t) => yawK(t) + 0.035 * Math.sin(0.55 * t + 1.2) * driftW(t);
const pitchAt = (t) => pitchK(t) + 0.012 * Math.sin(0.8 * t) * driftW(t);
function autoFit(t) {            // while there is only a line: keep it centred and the same width on screen
  const k = curlK(t), yaw = yawAt(t), pts = curl(k), c = Math.cos(yaw), s = Math.sin(yaw);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, r0 = 1e9, r1 = -1e9;
  for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2]; const r = p[0] * c - p[2] * s; if (r < r0) r0 = r; if (r > r1) r1 = r; }
  return { target: [(x0 + x1) / 2 + OXO, 0, (z0 + z1) / 2], dist: (F * (r1 - r0)) / lerp(670, 640, k), pts };
}
const A3 = autoFit(T.ext0);
const distK = key([[3.0, A3.dist], [3.5, 1040], [6.0, 1040], [6.9, 680], [7.6, 680], [8.3, 1400], [10.85, 1400], [11.3, 1060], [11.8, DF]]);
const targK = key([[3.0, A3.target], [3.5, [OXO + 148, 44, 0]], [4.2, [OXO + 148, 52, 0]], [6.0, [OXO + 148, 52, 0]], [6.9, [OXO + 110, 38, 0]], [7.6, [OXO + 110, 38, 0]], [8.3, [-52, 64, 0]], [10.75, [-52, 64, 0]]]);
function camAt(t) {
  let target, dist;
  if (t < T.ext0) { const a = autoFit(t); target = a.target; dist = a.dist; }
  else {
    dist = distK(t); target = targK(t);
    if (t > T.lift0 && t < 8.3) { const lift = pose(t).clear * (1 - ss(7.6, 8.3, t)); target = [target[0], target[1] + 0.6 * lift, target[2]]; }
    const tw = ss(7.9, 8.45, t) * (1 - ss(T.leap, 11.0, t));                 // through the run the camera half-follows the foot
    if (tw > 0) { let sx = 0; for (const d of [-0.05, -0.025, 0, 0.025, 0.05]) sx += pose(t + d).xBall; target = [target[0] + TRACK * tw * sx / 5, target[1], target[2]]; }
    if (t > T.leap) target = mix3(target, placement(pose(Math.min(t, T.lock))).tx([148, 58, 0]), E.inOutCubic(seg(t, T.leap, 11.2)));
  }
  let kick = 0; for (const [h, a] of KICKS) { const d = t - h; if (d >= 0 && d < 0.5) kick += a * Math.exp(-11 * d) * Math.sin(38 * d); }
  return camera({ target, yaw: yawAt(t), pitch: pitchAt(t), dist, f: F, cy: CY + kick });
}

// ---------- model, prepared ----------
const sweepT = (x) => T.ribs0 + (T.ribsDur * Math.abs(x - XE[0])) / 201;
const PREP = cached('nw-prep', () => {
  const prep = (l) => { const n = l.pts.length, ta = new Float32Array(n), uv = new Array(n);
    for (let i = 0; i < n; i++) { const p = l.pts[i], hf = clamp((p[1] - yT(p[0])) / Math.max(8, YHI(p[0]) - yT(p[0]))); ta[i] = sweepT(p[0]) + 0.2 * hf; uv[i] = silhouetteUV(p); }
    return { ...l, ta, uv }; };
  const upper = SHOE.upper.map(prep), air = SHOE.air.map(prep), sole = soleLines(1).map(prep);
  // the Swoosh is an empty shape: ribs and seams stop at its edge (tested in side elevation)
  const poly = swooshOutline().map(([xs, ys]) => [SWO.xh - SWO.sx * xs, SWO.y0 + SWO.sy * (16.2 - ys)]);
  const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (const l of upper) if ((l.group === 'rib' && l.side) || l.key.startsWith('counter')) { l.sw = new Float32Array(l.pts.length); l.pts.forEach((q, i) => { l.sw[i] = inside(q[0], q[1]) ? 1 : 0; }); }
  const lace = {}; for (const l of upper) if (l.group === 'lace') { const cum = [0]; for (let i = 1; i < l.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1], l.pts[i][2] - l.pts[i - 1][2])); lace[l.key] = cum.map((c) => c / cum[cum.length - 1]); }
  const sk = SHOE.skin, upT = sk.upperT.map(([x, r]) => sweepT(x) + 0.2 * r + 0.07);
  return { upper, air, sole, lace, upT };
});
// lace progress: the strand pauses a hair at every eyelet, like a stitch
function laceP(t, keyName) {
  const fr = PREP.lace[keyName], isA = keyName === 'lace.A', nodes = isA ? [0, 10, 20, 30, 40, 50, 56] : [0, 10, 20, 30, 40, 46];
  if (isA && t < T.laceBar) return fr[10] * E.inOutQuad(seg(t, T.lace0, T.laceBar));
  if (t < T.laceBar) return 0;
  const first = isA ? 1 : 0, n = nodes.length - 1 - first, q = seg(t, T.laceBar, T.lace1) * n, i = Math.min(n - 1, Math.floor(q)), f = E.inOutQuad(q - i);
  return lerp(fr[nodes[first + i]], fr[nodes[first + i + 1]], f);
}
const AIR_C = airCentre();

// ---------- city and belt ----------
const CITY = (() => { const R = rng(31), o = []; let x = 700; while (x < 7600) { const w = R.range(44, 92), d = R.range(60, 110); o.push({ x: x + w / 2, z: -R.range(500, 620), w, d, h: R.pick([22, 30, 42, 56, 72, 92]) * R.range(0.9, 1.1), k: R() }); x += w + (R() < 0.16 ? R.range(110, 260) : R.range(5, 16)); } return o; })();
const SLAT = 75, RAIL_Z = 150;

// ---------- one frame of line art (no bloom, no captions) ----------
const zb = new ZBuf();
function renderArt(ax, t) {
  ax.setTransform(1, 0, 0, 1, 0, 0); ax.globalCompositeOperation = 'source-over'; ax.globalAlpha = 1; ax.fillStyle = '#000'; ax.fillRect(0, 0, W, H);
  const cam = camAt(t);
  drawDust(ax, camera({ target: [0, 0, 0], yaw: yawAt(t) + 0.02 * t, pitch: pitchAt(t), dist: 1000, f: F }));
  const ink = new Ink(); zb.clear();
  const view = { cam, zb, near: cam.dist - 175, far: cam.dist + 175, farLum: 0.55, ghost: 0.055, occ: ss(3.3, 3.5, t) * (1 - ss(T.col0, T.col0 + 0.12, t)), bias: 4 };
  const lines = [];
  const pxmm = F / cam.dist, meshK = lerp(0.55, 1, clamp((pxmm - 1.5) / 0.9));     // fewer photons in the mesh when the shoe is small
  let dot = null;        // { p:[x,y,z] world } or { s:[x,y] screen }, r, ring…

  if (t < T.ext0) {
    // ----- a point, a line, a bend -----
    const k = curlK(t), pts = (k === 0 ? A0 : curl(k)).map((p) => [p[0] + OXO, 0, p[2]]);
    const drawn = E.inOutCubic(seg(t, T.draw0, T.draw1));
    const closed = t >= T.bend1 + 0.3;
    if (drawn > 0) lines.push({ pts: closed ? [...pts.slice(0, -1), pts[0]] : pts, ...STYLE.bright, trim: drawn < 1 ? [1 - drawn, 1] : null, noZ: true, flat: true });
    const n = pts.length - 1, a = pts[n], b = pts[0];
    const back = -0.035 * E.bump(seg(t, 0.3, 0.52));                         // the point leans back before it goes
    dot = { p: mix3(a, b, drawn + back) };
  } else if (t < T.lock) {
    // ----- the shoe -----
    const ps = pose(t), pl = placement(ps);
    let tx = pl.tx;
    const cz = t - T.cinch;
    if (cz >= 0 && cz < 0.7) { const q = 1.3 * Math.exp(-7 * cz) * Math.sin(22 * cz); const base = tx; tx = (p) => { const up = clamp((p[1] - yT(p[0])) / 40); return base([p[0], p[1] + 1.6 * q * up, p[2] * (1 - 0.075 * q * up)]); }; }
    // skin
    if (view.occ > 0) {
      const sk = SHOE.skin, P = projectAll(cam, sk.verts.map(tx));
      occludeP(zb, P, sk.wall); occludeP(zb, P, sk.faces);
      if (t < T.air0 + 0.2) occludeP(zb, P, sk.wallWin);
      if (t >= T.ribs0 + T.ribsDur + 0.4) occludeP(zb, P, sk.upper);
      else if (t >= T.ribs0) { const up = sk.upper, uT = PREP.upT; for (let q = 0; q < uT.length; q++) if (t >= uT[q]) { const i = q * 6; zb.tri(P[up[i]], P[up[i + 1]], P[up[i + 2]]); zb.tri(P[up[i + 3]], P[up[i + 4]], P[up[i + 5]]); } }
      if (t >= T.tongue + 0.3) occludeP(zb, P, sk.tongue);
    }
    const collapsing = t >= T.col0, J = jiggle(t);
    const push = (l, o = {}) => {
      let src = o.local || l.pts;
      if (J && l.group === 'bow') src = src.map((p) => [p[0], p[1] + J.bow * clamp(Math.abs(p[2] - KNOT[2]) / 16), p[2]]);
      else if (J && l.group === 'tongue') src = src.map((p) => { const w = clamp((122 - p[0]) / 26); return [p[0] + 0.4 * J.tongue * w, p[1] + J.tongue * w, p[2]]; });
      else if (J && l.group === 'lace') src = src.map((p) => [p[0], p[1] + J.lace, p[2]]);
      const st = STYLE[l.kind]; let pts = src.map(tx), mask = o.mask || null, lum = st.lum * (o.lum ?? 1) * (l.kind === 'mesh' ? meshK : 1);
      if (collapsing) {
        const keep = l.key === 'swoosh.-1', n = pts.length, m2 = new Float32Array(n);
        for (let i = 0; i < n; i++) { const c = colEase(t, l.uv[i][0]); pts[i] = mix3(pts[i], keep ? FIN.line[i] : FIN.fromUV(l.uv[i]), c); m2[i] = (mask ? mask[i] : 1) * (keep ? 1 : 1 - ss(0.7, 1.0, c)); }
        mask = m2;
      }
      lines.push({ pts, w: st.w, lum, mask, trim: o.trim || null, ghost: l.kind === 'mesh' ? 0.05 : 0 });
    };
    const ext = extAt(t);
    for (const l of (ext === 1 ? PREP.sole : soleLines(ext))) {
      if (l.group === 'tread' && t < T.ext1 + 0.2) continue;
      if (l.group === 'sculpt') { const p = E.inOutCubic(seg(t, T.cinch, T.cinch + 0.42)); if (p > 0) push(l, { trim: p < 1 ? [0.5 - p / 2, 0.5 + p / 2] : null }); continue; }
      if (l.group === 'strut' || (l.group === 'deck' && t < T.ext1 + 0.5)) { const a = ss(0, 0.12, t - T.ext0 - 0.03 - 0.22 * clamp((l.x + 4) / 304)) * (l.group === 'strut' ? 1 - ss(T.cinch, T.cinch + 0.32, t) : 1); if (a > 0) push(l, { lum: a }); continue; }
      push(l);
    }
    if (t >= T.ribs0) for (const l of PREP.upper) {
      if (l.group === 'lace') { const p = laceP(t, l.key); if (p > 0) push(l, { trim: [0, p] }); continue; }
      if (l.group === 'bow') { const loop = l.key.startsWith('bow.loop'), p = E.outCubic(seg(t, T.lace1 + (loop ? 0 : 0.03), T.cinch + (loop ? 0 : 0.04))); if (p > 0) push(l, { trim: [0, p] }); continue; }
      if (l.group === 'swoosh') { const p = E.inOutCubic(seg(t, T.swoosh0, T.swoosh1)); if (p > 0) push(l, { trim: p < 1 ? [0, p] : null }); continue; }
      if (l.group === 'tongue') { const s = E.outBack(seg(t, T.tongue, T.tongue + 0.28), 1.6); if (s <= 0) continue; push(l, s === 1 ? {} : { local: l.pts.map((p) => { const h = tongue(122, clamp((p[2] - 2) / 17.5, -1, 1)); return mix3([122, h[1] - 2, p[2]], p, s); }) }); continue; }
      if (l.group === 'eyelet') { const a = ss(0, 0.12, t - sweepT(XE[l.i]) - 0.24); if (a > 0) push(l, { lum: a }); continue; }
      const cut = l.sw ? ss(T.swoosh0 + 0.15, T.swoosh1, t) : 0;
      if (t < T.ribs0 + T.ribsDur + 0.42 || (cut > 0 && cut < 1)) { const n = l.pts.length, m = new Float32Array(n); let any = 0; for (let i = 0; i < n; i++) { m[i] = ss(l.ta[i], l.ta[i] + 0.08, t) * (1 - cut * (l.sw ? l.sw[i] : 0)); any += m[i]; } if (any > 0) push(l, { mask: m }); }
      else push(l, l.sw ? { mask: l.swm || (l.swm = l.sw.map((v) => 1 - v)) } : {});
    }
    if (t >= T.air0) for (const l of PREP.air) {
      if (l.key.startsWith('air.win')) { const p = E.inOutCubic(seg(t, T.air0, T.air0 + 0.28)); push(l, { trim: p < 1 ? [0, p] : null }); continue; }
      const s = E.outBack(seg(t, T.air0 + 0.16, T.air0 + 0.44), 1.8); if (s <= 0) continue;
      const hot = 1 + 0.5 * clamp(ps.comp);                                            // the chamber lights up when it is loaded
      push(l, { lum: Math.min(1.25, hot * (l.kind === 'thin' ? 1 : 1.05)), local: s === 1 ? null : l.pts.map((p) => [AIR.xc + (p[0] - AIR.xc) * lerp(0.6, 1, s), AIR.yc + (p[1] - AIR.yc) * s, p[2]]) });
    }
    // ----- the point -----
    if (t < T.ribs0) dot = { p: tx(wall(U_SEAM, 1, ext)) };
    else if (t < T.lace0) { const s = section(U_SEAM), e = EYE.L[0].c, phiE = s.phiAtY(e[1]); dot = { p: tx(s.at(phiE * E.inOutCubic(seg(t, T.ribs0, T.ribs0 + 0.3)))) }; }
    else if (t < T.lift0) { const A = PREP.upper.find((l) => l.key === 'lace.A'); dot = { p: tx(pointAt(A.pts, laceP(t, 'lace.A'))) }; }
    else if (t < T.col0) {
      const home = tx(AIR_C), hop = E.inOutCubic(seg(t, T.lift0 + 0.02, T.air0 + 0.2));
      if (hop < 1) { const from = tx(KNOT), m = mix3(from, home, hop); m[1] += 46 * Math.sin(Math.PI * hop); m[2] += 95 * Math.sin(Math.PI * hop); dot = { p: m }; } else dot = { p: home };
    } else dot = { p: mix3(tx(AIR_C), FIN.line[0], colEase(t, 0)) };

    // ----- ground: ripples, belt, city -----
    if (t >= T.strike && t < 11.3) worldLines(lines, t, cam);
  } else {
    // ----- the Swoosh, and the point comes down the ramp -----
    const s = lockScale(t);
    lines.push({ pts: FIN.line.map((p) => [FIN.C[0] + (p[0] - FIN.C[0]) * s, FIN.C[1] + (p[1] - FIN.C[1]) * s, 0]), ...STYLE.bright, noZ: true, flat: true });
    dot = ballAt(t, ax, cam);
  }

  for (const l of lines) inkLine(ink, l, view);
  ink.flush(ax);
  if (dot) {
    const s = dot.s || cam.project(dot.p);
    let r = dot.r ?? lerp(lerp(10, 7, ss(T.lift0 + 0.1, T.air0 + 0.2, t)), 10, ss(T.col0, T.lock, t)), ring = 0, ringR = 0;
    r *= E.outBack(seg(t, T.dotOn - 0.07, T.dotOn + 0.26), 2.2) * (1 + 0.045 * Math.sin(7.3 * t) * (t < T.launch ? 1 : 0));
    const inAir = t > T.air0 + 0.2 && t < T.col0;
    for (const [h, a, rg = 1] of DOT_HITS) { const d = t - h; if (d >= 0 && d < 0.5) { r += (inAir ? 1.6 : 2.4) * a * Math.exp(-d * 9); const pr = E.outCubic(d / 0.5); if (rg && (1 - pr) * a > ring) { ring = (1 - pr) * Math.min(1, a * 1.2); ringR = (16 + 44 * pr * (0.6 + 0.4 * a)) * (inAir && t > T.release ? 0.6 : 1); } } }
    if (r > 0.3) drawDot(ax, s[0], s[1], { r, ring, ringR, halo: dot.halo ?? (inAir ? 0.5 : 0.62) });
  }
}
const A0 = curl(0);
// small parts settle after the body: laces, bow and tongue ring on a few frames behind every impact
const JIG = [[T.cinch, 0.5], [T.strike, 1], [T.release, 0.5], ...STRIKES.map((s) => [s, 0.6]), [T.leap, 0.5]];
function jiggle(t) {
  const f = (d) => (d > 0 && d < 0.6 ? Math.exp(-9 * d) * Math.sin(30 * d) : 0); let b = 0, g = 0, l = 0;
  for (const [h, a] of JIG) { b += a * f(t - h - 0.07); g += a * f(t - h - 0.05); l += a * f(t - h - 0.035); }
  return (b || g || l) ? { bow: -4.2 * b, tongue: -3 * g, lace: -1.1 * l } : null;
}
const DOT_HITS = [[0.02, 0.8], [T.draw1, 0.6], [T.bend1, 1], [T.ext0, 0.6], [T.cinch, 1], [T.air0 + 0.2, 0.7], [T.strike, 1.2], [T.release, 0.6], ...STRIKES.map((s) => [s, 0.8]), [T.lock, 1.2], [T.just, 0.35, 0], [T.do, 0.35, 0], [T.it, 0.35, 0], [T.stop, 0.5, 0]];

// ground plane things, all in the runner frame. Nothing reaches the frame edge: the ground is a strip of
// light under the shoe, not a horizon.
function worldLines(lines, t, cam) {
  const g = G(t), out = 1 - ss(T.leap + 0.05, 11.2, t), back = ss(7.6, 8.25, t);
  const xc = X_REST - 200 + 8;                                    // where the heel came down
  const lit = (xb) => ss(0, 0.16, t - T.strike - Math.abs(xb - xc) / 1500) * out;
  const edge = (p) => { const s = cam.project(p)[0]; return ss(10, 200, s) * ss(1070, 880, s); };
  // belt slats
  const off = g % SLAT;
  for (let k = -11; k <= 11; k++) { const xb = k * SLAT - off + (xc % SLAT), a = lit(xb) * edge([xb, 0, 0]); if (a > 0.02) lines.push({ pts: [[xb, 0, -RAIL_Z], [xb, 0, RAIL_Z]], w: 1.8, lum: 0.36 * a, ghost: 0 }); }
  // rails: the near one from the strike, the far one only once the camera has pulled back
  for (const z of [-RAIL_Z, RAIL_Z]) { const k = z < 0 ? back : 1; if (k <= 0) continue; const pts = [], m = []; for (let xb = -800; xb <= 760; xb += 20) { pts.push([xb, 0, z]); m.push(lit(xb) * edge([xb, 0, z]) * k); } lines.push({ pts, mask: m, w: 1.8, lum: 0.6, ghost: 0 }); }
  // ripples from every strike
  const ring = (x0, t0, R, life, lum) => { const d = t - t0; if (d < 0 || d > life) return; const p = d / life, r = R * E.outCubic(p), cx = x0 - (G(t) - G(t0)), pts = [], m = []; for (let i = 0; i <= 64; i++) { const a = (i / 64) * TAU, q = [cx + r * Math.cos(a), 0, r * Math.sin(a) * 0.9]; pts.push(q); m.push(edge(q)); } lines.push({ pts, mask: m, w: 1.8, lum: lum * (1 - p) * (1 - p), ghost: 0 }); };
  for (let i = 0; i < 3; i++) ring(xc, T.strike + i * 0.07, 330 - i * 60, 0.75, 0.9 - i * 0.2);
  ring(xc + 190, T.strike + 0.24, 120, 0.4, 0.45);                    // the forefoot slaps down
  for (const s of STRIKES) { ring(XS - 190, s, 170, 0.34, 0.7); ring(XS - 190, s + 0.05, 110, 0.3, 0.4); }
  // a low city on the far side, dim and thin: it is there to be passed
  const rise0 = T.release + 0.15;
  for (const b of CITY) {
    const xb = b.x - g - 300; if (xb < -1100 || xb > 1300) continue;
    const h = b.h * E.outBack(seg(t, rise0 + b.k * 0.5, rise0 + b.k * 0.5 + 0.4), 1.4) * out; if (h < 2) continue;
    const a = 0.16 * edge([xb, 0, b.z]); if (a < 0.01) continue;
    const x0 = xb - b.w / 2, x1 = xb + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    lines.push({ pts: [...c, c[0]].map(([x, z]) => [x, h, z]), w: 1.4, lum: a, ghost: 0, flat: true });
    lines.push({ pts: [...c, c[0]].map(([x, z]) => [x, 0, z]), w: 1.4, lum: a, ghost: 0, flat: true });
    for (const [x, z] of c) lines.push({ pts: [[x, 0, z], [x, h, z]], w: 1.4, lum: a, ghost: 0, flat: true });
    const P = [...c.map(([x, z]) => cam.project([x, 0, z])), ...c.map(([x, z]) => cam.project([x, h, z]))];
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0]]) { zb.tri(P[i], P[j], P[j + 4]); zb.tri(P[i], P[j + 4], P[i + 4]); }
    zb.tri(P[4], P[5], P[6]); zb.tri(P[4], P[6], P[7]);
  }
}

const lockScale = (t) => { const tau = t - T.lock; return 1 + 0.036 * Math.exp(-9 * tau) * Math.sin(24 * tau) + 0.003 * Math.sin(1.7 * tau) * ss(0.6, 1.4, tau); };
// the point after the lock: it rides the stroke from the tail tip along the top edge, round the hook,
// lets go at the lowest point moving right, and skips from word to word until it is the full stop
const BALL = { g: 5200, r: 10 };
function ballAt(t, ctx, cam) {
  const B = cached('nw-ball', () => {
    const scr = FIN.out.map(([x, y]) => { const p = cam.project(FIN.pt(x, y)); return [p[0], p[1]]; }), n = scr.length;
    let iLow = 0; for (let i = 0; i < n; i++) if (scr[i][1] > scr[iLow][1]) iLow = i;          // lowest point of the hook
    const path = [scr[0]]; for (let i = n - 1; i >= iLow; i--) path.push(scr[i]);
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const L = cum[cum.length - 1], at = (s) => { s = clamp(s, 0, L); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const f = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [lerp(path[i - 1][0], path[i][0], f), lerp(path[i - 1][1], path[i][1], f)]; };
    const lip = at(L);
    // landings: on top of each word, then the full stop after "it"
    const ph = PHRASES[PHRASES.length - 1]; ctx.save(); ctx.font = `${CAP.size}px "${CAP.family}"`;
    const m = ctx.measureText('.'), dotR = (m.actualBoundingBoxRight + m.actualBoundingBoxLeft) / 2 - CAP.erode / 2, dotCx = (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, asc = ctx.measureText('d').actualBoundingBoxAscent; ctx.restore();
    const boxes = ph.words.map((_, i) => captionWordBox(ctx, ph, i));
    const land = boxes.map((b) => [b.x + b.w / 2, b.base - asc - BALL.r - 3]);
    const stop = [boxes[2].right + CAP.tracking * CAP.size + dotCx, boxes[2].base - dotR];
    const dt = T.just - T.launch, v0 = [(land[0][0] - lip[0]) / dt, (land[0][1] - lip[1] - 0.5 * BALL.g * dt * dt) / dt];
    const c = cam.project(FIN.C);
    return { at, L, lip, v0, vExit: Math.hypot(v0[0], v0[1]), land, stop, dotR, c };
  });
  const ride = (p) => { const k = lockScale(t); return [B.c[0] + (p[0] - B.c[0]) * k, B.c[1] + (p[1] - B.c[1]) * k]; };       // stay on the stroke while it rings
  if (t < T.roll0) return { s: ride(B.at(0)), r: BALL.r };
  if (t < T.launch) { const dur = T.launch - T.roll0, s = seg(t, T.roll0, T.launch); return { s: ride(B.at(herm(s, 0, 150 * dur, B.L, B.vExit * dur))), r: BALL.r }; }
  const hop = (a, b, t0, t1, tt) => { const dt = t1 - t0, u = tt - t0, vy = (b[1] - a[1] - 0.5 * BALL.g * dt * dt) / dt; return [a[0] + (b[0] - a[0]) * (u / dt), a[1] + vy * u + 0.5 * BALL.g * u * u]; };
  if (t < T.just) { const u = t - T.launch; return { s: [B.lip[0] + B.v0[0] * u, B.lip[1] + B.v0[1] * u + 0.5 * BALL.g * u * u], r: BALL.r }; }
  if (t < T.do) return { s: hop(B.land[0], B.land[1], T.just, T.do, t), r: BALL.r };
  if (t < T.it) return { s: hop(B.land[1], B.land[2], T.do, T.it, t), r: BALL.r };
  if (t < T.stop) { const p = seg(t, T.it, T.stop); return { s: hop(B.land[2], B.stop, T.it, T.stop, t), r: lerp(BALL.r, B.dotR, ss(0.4, 1, p)), halo: lerp(0.62, 0.5, p) }; }
  return { s: B.stop, r: B.dotR, halo: 0.5 };
}

// ---------- motion blur: how many sub-frames does this frame need? ----------
const SHUTTER = 0.42;
function probe(t) {
  const cam = camAt(t), o = [];
  if (t < T.ext0) { const k = curlK(t), pts = k === 0 ? A0 : curl(k); for (const i of [0, 75, 150, 225, 300]) o.push(cam.project([pts[i][0] + OXO, 0, pts[i][2]])); const d = E.inOutCubic(seg(t, T.draw0, T.draw1)); o.push(cam.project(mix3([pts[300][0] + OXO, 0, pts[300][2]], [pts[0][0] + OXO, 0, pts[0][2]], d))); }
  else if (t < T.lock) {
    const pl = placement(pose(t));
    for (const p of [[-4, 0, 0], [300, 30, 0], [0, 118, 0], [148, 60, 55], [148, 60, -55], [200, 0, 0], AIR_C]) { let q = pl.tx(p); if (t > T.col0) q = mix3(q, FIN.fromUV(silhouetteUV(p)), colEase(t, silhouetteUV(p)[0])); o.push(cam.project(q)); }
    if (t > T.release && t < 11.2) o.push(cam.project([-(G(t) % 4000) + 2000, 0, 150]));
    if (t > T.lift0 && t < T.air0 + 0.2) { const hop = E.inOutCubic(seg(t, T.lift0 + 0.02, T.air0 + 0.2)), m = mix3(pl.tx(KNOT), pl.tx(AIR_C), hop); m[1] += 46 * Math.sin(Math.PI * hop); m[2] += 95 * Math.sin(Math.PI * hop); o.push(cam.project(m)); }
  }
  return o;
}
function subframes(t, env) {
  const h = (SHUTTER / 2) / FPS, a = probe(t - h), b = probe(t + h); let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) d = Math.max(d, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
  if (t >= T.lock && t < T.stop) d = Math.max(d, 14);
  return clamp(Math.ceil(d / 2.2), 1, env.quality === 'preview' ? 8 : 22);
}

// ---------- film ----------
export default { width: W, height: H, fps: FPS, duration: 15,
  draw(ctx, t, env) {
    const n = subframes(t, env);
    let art;
    if (n <= 1) { const [a, ax] = layer('nw-art', W, H); renderArt(ax, t); art = a; }
    else {
      const [acc, cx] = layer('nw-acc', W, H); cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 1 / n;
      for (let k = 0; k < n; k++) { const [a, ax] = layer('nw-art', W, H); renderArt(ax, t + ((k + 0.5) / n - 0.5) * (SHUTTER / FPS)); cx.drawImage(a, 0, 0); }
      art = acc;
    }
    const [fin, fx] = layer('nw-final', W, H);
    bloomOnto(fx, art, hitGlow(t));
    drawCaptions(fx, t, PHRASES);
    ctx.drawImage(fin, 0, 0, W, H);
  } };
