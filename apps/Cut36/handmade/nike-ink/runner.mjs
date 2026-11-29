// handmade/nike-ink/runner.mjs — the sprinter, painted: a pose model (angles in degrees) and a
// brush figure laid over its joints. Local space: x forward, y down, the ground is y = 0, the
// figure stands about 440 units tall. Every stroke keeps its seed so the brush texture holds
// still on the limb while the limb moves.
import { clamp, lerp, TAU, E, rng } from '../engine/core.mjs';
import { INK, brush, brushPath, PROF, hash1, vn, fbm1, mixHex } from './ink.mjs';

const D = Math.PI / 180;
export const LEN = { torso: 150, neck: 46, upper: 80, fore: 76, thigh: 124, shin: 128, foot: 54 };

// ---------- pose ----------
// leg keys through one full cycle (two steps); phase 0 = this foot touches down
const LEG = [
  // ph,  thigh, knee, foot (foot: 0 flat, + toe down)
  [0.00, 34, 16, 12], [0.09, 15, 28, 4], [0.20, -34, 6, 56], [0.30, -38, 60, 84], [0.42, -8, 128, 70],
  [0.55, 40, 126, 34], [0.70, 80, 100, 6], [0.86, 62, 44, -8],
];
function cyc(keys, ph, col) {
  const n = keys.length; ph = ((ph % 1) + 1) % 1;
  let i = n - 1; for (let k = 0; k < n; k++) if (keys[k][0] <= ph) i = k;
  const K = (j) => keys[((j % n) + n) % n], T = (j) => K(j)[0] + Math.floor(j / n);
  const t0 = T(i), t1 = T(i + 1), v0 = K(i)[col], v1 = K(i + 1)[col];
  const m0 = (v1 - K(i - 1)[col]) / (t1 - T(i - 1)), m1 = (K(i + 2)[col] - v0) / (T(i + 2) - t0);
  const h = t1 - t0, u = (ph - t0) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * h * m1;
}
/** full sprint pose at phase ph (0..1 = two steps). near leg lands at ph 0, far leg at 0.5 */
export function sprintPose(ph, { lean = 19, power = 1 } = {}) {
  const leg = (p) => ({ thigh: cyc(LEG, p, 1) * power, knee: cyc(LEG, p, 2), foot: cyc(LEG, p, 3) });
  const arm = (p) => { const s = Math.sin(TAU * p); return { sh: 2 + 66 * s * power, el: 94 + 24 * s }; };
  const fl = (p) => { const q = ((p % 0.5) + 0.5) % 0.5; return q > 0.2 ? Math.pow(Math.sin((Math.PI * (q - 0.2)) / 0.3), 1) : 0; };
  return { lean: lean + 2.2 * Math.cos(TAU * 2 * ph), head: -0.55, legA: leg(ph), legB: leg(ph + 0.5), armA: arm(ph), armB: arm(ph + 0.5), sway: Math.sin(TAU * ph), air: 16 * fl(ph), lift: 0 };
}
export const POSES = {
  /** on the blocks: hips high, hands on the line */
  set: { lean: 96, head: -0.42, legA: { thigh: 52, knee: 86, foot: 42 }, legB: { thigh: 12, knee: 76, foot: 72 }, armA: { sh: 3, el: 2 }, armB: { sh: -3, el: 2 }, sway: 0, air: 0, lift: 0 },
  /** the drive out of the blocks */
  drive: { lean: 52, head: -0.5, legA: { thigh: 84, knee: 96, foot: 0 }, legB: { thigh: -34, knee: 4, foot: 60 }, armA: { sh: -74, el: 70 }, armB: { sh: 78, el: 104 }, sway: -1, air: 0, lift: 0 },
  /** chest through the tape, arms thrown back and up */
  tape: { lean: 30, head: -0.9, legA: { thigh: 62, knee: 70, foot: 0 }, legB: { thigh: -40, knee: 22, foot: 62 }, armA: { sh: -112, el: 18 }, armB: { sh: -96, el: 24 }, sway: 0, air: 26, lift: 0 },
  /** the victory leap: split stride hung in the air, chest open, arms flung wide */
  leap: { lean: 8, head: -1.3, legA: { thigh: 80, knee: 56, foot: -6 }, legB: { thigh: -62, knee: 44, foot: 78 }, armA: { sh: -128, el: -8 }, armB: { sh: 150, el: 14 }, sway: 0, air: 60, lift: 0 },
};
const mixN = (a, b, t) => a + (b - a) * t;
export function mixPose(a, b, t) {
  const L = (x, y) => ({ thigh: mixN(x.thigh, y.thigh, t), knee: mixN(x.knee, y.knee, t), foot: mixN(x.foot, y.foot, t) });
  const A = (x, y) => ({ sh: mixN(x.sh, y.sh, t), el: mixN(x.el, y.el, t) });
  return { lean: mixN(a.lean, b.lean, t), head: mixN(a.head, b.head, t), legA: L(a.legA, b.legA), legB: L(a.legB, b.legB), armA: A(a.armA, b.armA), armB: A(a.armB, b.armB), sway: mixN(a.sway, b.sway, t), air: mixN(a.air, b.air, t), lift: mixN(a.lift || 0, b.lift || 0, t) };
}
/** joints in local space (ground y = 0). */
export function joints(p, { grounded = true } = {}) {
  const dir = (deg) => [Math.sin(deg * D), Math.cos(deg * D)];
  const hipC = [0, 0];
  const leg = (l, hx) => {
    const h = [hipC[0] + hx, hipC[1]], a = dir(l.thigh), b = dir(l.thigh - l.knee);
    const knee = [h[0] + a[0] * LEN.thigh, h[1] + a[1] * LEN.thigh], ankle = [knee[0] + b[0] * LEN.shin, knee[1] + b[1] * LEN.shin];
    const f = l.foot * D, toe = [ankle[0] + Math.cos(f) * LEN.foot, ankle[1] + Math.sin(f) * LEN.foot];
    return { hip: h, knee, ankle, toe };
  };
  const A = leg(p.legA, -5 * p.sway), B = leg(p.legB, 5 * p.sway);
  const low = Math.max(A.toe[1], A.ankle[1] + 9, B.toe[1], B.ankle[1] + 9);
  const hy = grounded ? -low - (p.air || 0) - (p.lift || 0) : -(p.lift || 0);
  const sh = (pt) => [pt[0], pt[1] + hy];
  const hip = [0, hy], td = [Math.sin(p.lean * D), -Math.cos(p.lean * D)];
  const chest = [hip[0] + td[0] * LEN.torso, hip[1] + td[1] * LEN.torso];
  const ha = p.lean * D * (1 + p.head) + 0.12, hd = [Math.sin(ha), -Math.cos(ha)];
  const head = [chest[0] + hd[0] * LEN.neck + td[0] * 6, chest[1] + hd[1] * LEN.neck + td[1] * 6];
  const arm = (a, sx) => {
    const s = [chest[0] - td[0] * 16 + sx, chest[1] - td[1] * 16], u = dir(a.sh), f = dir(a.sh + a.el);
    const elbow = [s[0] + u[0] * LEN.upper, s[1] + u[1] * LEN.upper], wrist = [elbow[0] + f[0] * LEN.fore, elbow[1] + f[1] * LEN.fore];
    return { sh: s, elbow, wrist, fd: f };
  };
  const J = { hip, chest, head, hd, td, lean: p.lean,
    legA: { hip: sh(A.hip), knee: sh(A.knee), ankle: sh(A.ankle), toe: sh(A.toe) }, legB: { hip: sh(B.hip), knee: sh(B.knee), ankle: sh(B.ankle), toe: sh(B.toe) },
    armA: arm(p.armA, 9 * p.sway), armB: arm(p.armB, -9 * p.sway) };
  J.contactA = grounded && Math.max(A.toe[1], A.ankle[1] + 9) > low - 4 && !(p.air > 3);
  J.contactB = grounded && Math.max(B.toe[1], B.ankle[1] + 9) > low - 4 && !(p.air > 3);
  return J;
}

// ---------- brush figure ----------
const mid = (a, b, t = 0.5, off = 0) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [lerp(a[0], b[0], t) - (dy / l) * off, lerp(a[1], b[1], t) + (dx / l) * off]; };
const ext = (a, b, k) => [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k];
/**
 * Paint the runner.
 *  ink: main colour; far: colour of the far-side limbs; band: headband colour (or null)
 *  t: time for the cloth; wind: 0..1.5 how hard the tails stream; dry: extra dryness 0..1
 *  build: 0..1 write-on of the whole figure (strokes appear in painting order)
 *  wings: 0..1 Nike's wings open off the shoulders; wingCol
 */
export function drawRunner(ctx, J, o = {}) {
  const { ink = INK.sumi, far = '#6F6B63', band = INK.verm, t = 0, wind = 1, dry = 0.3, build = 1, seed = 1, wings = 0, wingCol = INK.kanjiGold, wet = 0, edge, tails = 1, speed = 1, fade = 0.0, hair = 1, hairCol = null, sash = 1, shade = null, rough = 0 } = o;
  let order = 0; const N = 17;
  const win = () => { const k = order++; return clamp(build * (N + 1.5) - k, 0, 1); }; // each stroke takes its turn
  const st = (pts, opt) => { const b = win(); if (b <= 0) return; brush(ctx, pts, { ...opt, b: opt.b != null ? opt.b * b : b, wet: wet || opt.wet, edge });
    if (shade && opt.shade !== false && opt.w > 16) { // a cooler tone down the side away from the light
      const a0 = pts[0], a1 = pts[pts.length - 1]; let nx = -(a1[1] - a0[1]), ny = a1[0] - a0[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; if (nx * 0.5 + ny * 0.85 < 0) { nx = -nx; ny = -ny; }
      const d = opt.w * 0.27; brush(ctx, pts.map((q) => [q[0] + nx * d, q[1] + ny * d]), { ...opt, w: opt.w * 0.4, color: shade, seed: (opt.seed || 1) + 500, dry: 0.5, dryFrom: 0.2, hairs: 0, alpha: 0.75, b: opt.b != null ? opt.b * b : b, capLen: 0.5 }); } };
  /** one stroke for a whole limb: loaded at the root, a pressed turn at the joint, running dry to the end */
  const limb = (a, k, e, wA, wK, wB, wE, sd, col, bow, o2 = {}) => {
    const l1 = Math.hypot(k[0] - a[0], k[1] - a[1]), l2 = Math.hypot(e[0] - k[0], e[1] - k[1]), sk = l1 / (l1 + l2);
    const pts = [a, mid(a, k, 0.5, bow), mid(a, k, 0.9, bow * 0.3), mid(k, e, 0.1, -bow * 0.2), mid(k, e, 0.45, -bow * 1.1), e];
    const prof = (s) => {
      if (s < sk) { const u = s / sk; return lerp(1, wK / wA, Math.pow(u, 1.25)) * (u < 0.1 ? lerp(0.8, 1, u / 0.1) : 1); }
      const u = (s - sk) / (1 - sk); const belly = Math.sin(Math.PI * Math.min(1, u / 0.62)) * (wB - wK) / wA;
      return lerp(wK / wA, wE / wA, Math.pow(u, 1.15)) + Math.max(0, belly) * (1 - u);
    };
    st(pts, { w: wA, prof, seed: sd, color: col, wob: 0.085, dry: 0.3 + dry * 0.6 + rough * 0.2, dryFrom: 0.22 - 0.12 * rough, hairs: 0, ...o2 });
  };
  const foot = (L, sd, col) => { const heel = ext(L.toe, L.ankle, 0.2); st([heel, mid(L.ankle, L.toe, 0.4, 3.5), ext(L.ankle, L.toe, 0.12)], { w: 22, prof: (s) => (s < 0.3 ? lerp(0.66, 1, s / 0.3) : Math.pow(1 - (s - 0.3) / 0.7, 0.6)), seed: sd, color: col, dry: dry * 0.8, dryFrom: 0.6, capLen: 0.9 }); };
  const fist = (A, sd, col) => { const e = [A.wrist[0] + A.fd[0] * 21, A.wrist[1] + A.fd[1] * 21]; st([mid(A.elbow, A.wrist, 0.82), mid(A.wrist, e, 0.4, 2.5), e], { w: 21, prof: (s) => 0.62 + 0.38 * Math.pow(Math.sin(Math.PI * Math.pow(s, 1.5)), 0.7), seed: sd, color: col, capLen: 0.8, shade: false }); };

  ctx.save();
  // --- far side first: thinner, in diluted ink ---
  limb(J.armB.sh, J.armB.elbow, J.armB.wrist, 24, 17, 18, 11, seed + 40, far, -5, { shade: false }); fist(J.armB, seed + 43, far);
  limb(J.legB.hip, J.legB.knee, J.legB.ankle, 42, 25, 30, 10, seed + 50, far, 7, { shade: false }); foot(J.legB, seed + 53, far);
  // --- wings (behind the torso) ---
  if (wings > 0) drawWings(ctx, J, { open: wings, col: wingCol, t, seed: seed + 200 });
  // --- torso: one loaded stroke, shoulders to seat, bowed like a drawn bow ---
  const back = mid(J.chest, J.hip, 0.45, 15);
  const top = ext(J.hip, J.chest, 0.1), seat = ext(J.chest, J.hip, 0.12);
  st([top, back, seat], { w: 66, prof: (s) => (s < 0.14 ? lerp(0.6, 1, Math.sin((s / 0.14) * Math.PI / 2)) : lerp(1, 0.6, Math.pow((s - 0.14) / 0.86, 1.1))), seed: seed + 1, color: ink, wob: 0.08, skew: 0.05, capLen: 0.6, dry: 0.12 + dry * 0.2 + rough * 0.22, dryFrom: 0.1 });
  // --- sash: a vermilion band at the waist and its tail ---
  if (band && sash > 0) { const wc = mid(J.chest, J.hip, 0.7), tx = J.td[1], ty = -J.td[0], a = [wc[0] + tx * 30 + 6, wc[1] + ty * 30], b = [wc[0] - tx * 31 + 4, wc[1] - ty * 31];
    st([a, mid(a, b, 0.5, 4), b], { w: 13, prof: PROF.bone, seed: seed + 70, color: band, capLen: 0.4, shade: false });
    const pts = [a]; for (let i = 1; i <= 5; i++) { const u = i / 5; pts.push([a[0] - 104 * u * sash * (0.5 + 0.5 * clamp(wind)), a[1] + 8 * u + Math.sin(t * 16 * speed - u * 4.6) * (3 + 13 * u) * (0.4 + 0.6 * clamp(wind)) + (1 - clamp(wind)) * 70 * u * u]); }
    st(pts, { w: 12, prof: (s) => (0.55 + 0.45 * Math.sin(Math.PI * Math.pow(s, 0.6))) * (1 - 0.55 * s), seed: seed + 71, color: band, dry: 0.6, dryFrom: 0.45, hairs: 2, capLen: 0.4 }); }
  // --- near leg ---
  limb(J.legA.hip, J.legA.knee, J.legA.ankle, 50, 28, 34, 10, seed + 10, ink, 8); foot(J.legA, seed + 13, ink);
  // --- head: a pressed dab, chin forward; a dry flick of hair off the crown ---
  const hd = J.hd, hp = J.head, nx = -hd[1], ny = hd[0]; // nx,ny: toward the face
  const neckBase = mid(J.chest, hp, 0.02);
  st([neckBase, mid(J.chest, hp, 0.6)], { w: 21, prof: PROF.flat, seed: seed + 21, color: ink, capLen: 0.3 });
  st([[hp[0] - hd[0] * 19 + nx * 5, hp[1] - hd[1] * 19 + ny * 5], [hp[0] + nx * 1, hp[1] + ny * 1], [hp[0] + hd[0] * 20 - nx * 3, hp[1] + hd[1] * 20 - ny * 3]], { w: 41, prof: (s) => 0.74 + 0.26 * Math.sin(Math.PI * Math.pow(s, 1.15)), seed: seed + 20, color: ink, capLen: 0.95, wob: 0.05 });
  if (hair > 0) { const c = [hp[0] + hd[0] * 24 - nx * 4, hp[1] + hd[1] * 24 - ny * 4]; st([[c[0] + nx * 16, c[1] + ny * 16], c, [c[0] - 34 * hair, c[1] - 10 + 3 * Math.sin(t * 17)], [c[0] - 84 * hair, c[1] - 1 + 8 * Math.sin(t * 15 + 1)]], { w: 25, prof: (s) => (s < 0.3 ? lerp(0.7, 1, s / 0.3) : Math.pow(1 - (s - 0.3) / 0.7, 0.7)), seed: seed + 22, color: hairCol || ink, dry: 0.7, dryFrom: 0.25, hairs: 4, capLen: 0.6 }); }
  // --- near arm over the torso ---
  limb(J.armA.sh, J.armA.elbow, J.armA.wrist, 29, 19, 21, 12.5, seed + 30, ink, -6); fist(J.armA, seed + 33, ink);
  // --- headband and its two tails ---
  if (band) {
    const b0 = [hp[0] + hd[0] * 23 + nx * 17, hp[1] + hd[1] * 23 + ny * 17], b1 = [hp[0] + hd[0] * 15 - nx * 21, hp[1] + hd[1] * 15 - ny * 21];
    st([b0, mid(b0, b1, 0.5, -3), b1], { w: 9.5, prof: PROF.bone, seed: seed + 60, color: band, capLen: 0.5 });
    if (tails > 0) for (let k = 0; k < 2; k++) {
      const L = (k ? 170 : 225) * tails, n = 7, pts = [b1];
      const a0 = Math.atan2(-0.2 + (k ? 0.2 : -0.04), -1); // streaming back
      for (let i = 1; i <= n; i++) {
        const u = i / n, wv = Math.sin(t * (13 + k * 2.2) * speed - u * 5.6 + k * 1.9) * (5 + 19 * u) * (0.45 + 0.55 * wind);
        const droop = (1 - clamp(wind)) * 95 * u * u;
        pts.push([b1[0] + Math.cos(a0) * L * u * (0.55 + 0.45 * clamp(wind)), b1[1] + Math.sin(a0) * L * u + wv + droop + (k ? 12 : -8) * u]);
      }
      st(pts, { w: k ? 11 : 14, prof: (s) => (0.5 + 0.5 * Math.sin(Math.PI * Math.pow(s, 0.55))) * (1 - 0.5 * s), seed: seed + 61 + k, color: band, dry: 0.6, dryFrom: 0.5, hairs: 2, capLen: 0.4 });
    }
  }
  ctx.restore();
}
/** Nike's wings: a fan of long tapering feather strokes off the shoulder blades */
export function drawWings(ctx, J, { open = 1, col = INK.kanjiGold, t = 0, seed = 200, n = 7, len = 300, alpha = 1 } = {}) {
  const root = [J.chest[0] - J.td[0] * 30 - 16, J.chest[1] - J.td[1] * 30 + 4];
  const base = Math.atan2(J.td[1], J.td[0]) + Math.PI; // down the back
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), a = base + lerp(1.9, 0.5, u) * open + 0.05 * Math.sin(t * 5 + i), L = len * lerp(1, 0.52, u) * (0.4 + 0.6 * open);
    const p1 = [root[0] + Math.cos(a - 0.22) * L * 0.5, root[1] + Math.sin(a - 0.22) * L * 0.5], p2 = [root[0] + Math.cos(a) * L, root[1] + Math.sin(a) * L + 10 * Math.sin(t * 6 + i * 0.8)];
    brush(ctx, [root, p1, p2], { w: lerp(30, 20, u), prof: (s) => Math.pow(Math.sin(Math.PI * Math.pow(s, 0.5)), 0.9) * (1 - 0.3 * s), seed: seed + i, color: col, alpha, dry: 0.5, dryFrom: 0.5, hairs: 2 });
  }
}
/** dry-brush speed marks shed behind the figure: each is laid, slides back and thins away (local space) */
export function speedMarks(ctx, J, { color = INK.sumi, alpha = 0.55, seed = 9, n = 5, t = 0, len = 1 } = {}) {
  for (let i = 0; i < n; i++) {
    const cyc = 0.3 + 0.16 * hash1(i, seed), ph = t / cyc + hash1(i, seed + 1), f = Math.floor(ph), u = ph - f;
    const y = lerp(J.head[1] + 20, -40, hash1(i, seed + f * 3.1)), L = (150 + 250 * hash1(i, seed + f * 7.7)) * len, x0 = J.hip[0] - 80 - 40 * hash1(i, seed + f) - u * 190;
    const a = alpha * Math.sin(Math.PI * Math.pow(u, 0.7)); if (a < 0.02) continue;
    brush(ctx, [[x0, y], [x0 - L * 0.5, y + 3], [x0 - L, y + 1]], { w: 5 + 9 * hash1(i, seed + 5 + f), prof: PROF.leaf, seed: seed + i + f, color, alpha: a, dry: 0.7, dryFrom: 0.1, b: Math.min(1, 0.25 + u * 2.2) });
  }
}
