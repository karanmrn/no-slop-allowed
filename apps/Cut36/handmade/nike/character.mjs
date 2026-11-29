// handmade/nike/character.mjs — the runner, drawn and rigged in code.
// Character space: 1 unit ≈ 1/1000 of body height, origin on the ground under the hips, y up is negative.
// Side view faces right. Flat cel fills, thin ink line, pink halftone shade — matched to the reference still.
import { Path2D, clamp, lerp, TAU, E, rng } from '../engine/core.mjs';
import { PAL, halftone, swoosh } from '../engine/gfx.mjs';

const INK = '#17141A';
const C = { hoodie: '#F6F0E2', hood: '#F6F0E2', lining: PAL.pink, pants: '#0B0B0D', seam: '#EDE6D6', skin: PAL.blue, skinShade: '#2B33C4', hair: '#0C0B10', beanie: PAL.orange, beanieShade: '#D24C07', shoe: PAL.orange, shoeDark: '#0B0B0D', sole: '#FBF8F0', air: PAL.pink };
const THIGH = 258, SHIN = 232, UPPER = 168, FORE = 150;
const TORSO_DY = 0;  // vertical offset of the hoodie on the hips

const v = (x, y) => [x, y];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const perp = (a) => [a[1], -a[0]]; // for a downward bone this points to +x (forward)
const rot = (a, t) => [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t)];
const mixv = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

/** two-bone IK. bendSign +1 puts the middle joint toward perp() of the root→tip line (forward for a hanging leg) */
function ik(root, tip, a, b, bendSign = 1) {
  const d0 = sub(tip, root); const d = clamp(len(d0), Math.abs(a - b) + 1, a + b - 0.5);
  const dir = norm(d0); const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1); const al = Math.acos(cosA);
  const mid = add(root, add(mul(dir, Math.cos(al) * a), mul(perp(dir), Math.sin(al) * a * bendSign)));
  const tip2 = add(root, mul(dir, d));
  return { mid, tip: tip2 };
}

/** tube through three joints with widths: straight runs, a soft corner at the middle joint.
 *  returns the outline path plus the two rails (L = forward side for a hanging limb). */
function tube(p0, p1, p2, w0, w1, w2, { round0 = true, round2 = false, soft = 0.36 } = {}) {
  const dA = norm(sub(p1, p0)), dB = norm(sub(p2, p1));
  const nA = perp(dA), nB = perp(dB); let nM = norm(add(nA, nB));
  const cosH = clamp(nM[0] * nA[0] + nM[1] * nA[1], 0.7, 1); nM = mul(nM, 1 / cosH);
  const L = [add(p0, mul(nA, w0 / 2)), add(p1, mul(nM, w1 / 2)), add(p2, mul(nB, w2 / 2))];
  const R = [sub(p0, mul(nA, w0 / 2)), sub(p1, mul(nM, w1 / 2)), sub(p2, mul(nB, w2 / 2))];
  const La = mixv(L[0], L[1], 1 - soft), Lb = mixv(L[1], L[2], soft), Ra = mixv(R[0], R[1], 1 - soft), Rb = mixv(R[1], R[2], soft);
  const p = new Path2D();
  p.moveTo(L[0][0], L[0][1]); p.lineTo(La[0], La[1]); p.quadraticCurveTo(L[1][0], L[1][1], Lb[0], Lb[1]); p.lineTo(L[2][0], L[2][1]);
  if (round2) { const c = add(p2, mul(dB, w2 * 0.5)); p.quadraticCurveTo(L[2][0] + dB[0] * w2 * 0.55, L[2][1] + dB[1] * w2 * 0.55, c[0], c[1]); p.quadraticCurveTo(R[2][0] + dB[0] * w2 * 0.55, R[2][1] + dB[1] * w2 * 0.55, R[2][0], R[2][1]); } else p.lineTo(R[2][0], R[2][1]);
  p.lineTo(Rb[0], Rb[1]); p.quadraticCurveTo(R[1][0], R[1][1], Ra[0], Ra[1]); p.lineTo(R[0][0], R[0][1]);
  if (round0) { const c = sub(p0, mul(dA, w0 * 0.42)); p.quadraticCurveTo(R[0][0] - dA[0] * w0 * 0.5, R[0][1] - dA[1] * w0 * 0.5, c[0], c[1]); p.quadraticCurveTo(L[0][0] - dA[0] * w0 * 0.5, L[0][1] - dA[1] * w0 * 0.5, L[0][0], L[0][1]); }
  p.closePath();
  return { path: p, L, R, La, Lb, Ra, Rb, dA, dB, nA, nB, soft };
}
const railPoint = (T, side, u) => { // point on a rail at u in 0..1 (0 = root, 0.5 = joint, 1 = tip)
  const P = side === 'L' ? [T.L[0], T.La, T.L[1], T.Lb, T.L[2]] : [T.R[0], T.Ra, T.R[1], T.Rb, T.R[2]];
  const k0 = 0.5 * (1 - T.soft), k1 = 0.5 + 0.5 * T.soft;
  if (u <= k0) return mixv(P[0], P[1], u / k0);
  if (u >= k1) return mixv(P[3], P[4], (u - k1) / (1 - k1));
  const w = (u - k0) / (k1 - k0); const a = mixv(P[1], P[2], w), b = mixv(P[2], P[3], w); return mixv(a, b, w);
};

function ink(ctx, path, lw) { ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(path); }
function fillInk(ctx, path, fill, lw) { ctx.fillStyle = fill; ctx.fill(path); if (lw) ink(ctx, path, lw); }

// ---------------------------------------------------------------- sneaker
/** Sneaker in foot space: origin at the ankle, toe toward +x, sole bottom at y = +56. A retro runner: orange upper,
 *  black overlays, white Swoosh, white midsole with a pink air window. */
export function drawSneaker(ctx, { lw = 3.2, detail = 1 } = {}) {
  const sole = new Path2D('M-76 18 C-83 32 -82 48 -74 56 L102 56 C120 56 133 48 136 35 C136 31 133 29 128 30 L62 33 C22 33 -20 26 -76 18 Z');
  const outsole = new Path2D('M-79 47 C-78 53 -76 56 -72 56 L102 56 C116 56 128 51 134 42 L131 39 C124 46 114 49 102 49 L-72 49 Z');
  const upper = new Path2D('M-76 19 C-84 -2 -82 -32 -72 -54 C-67 -63 -57 -62 -52 -54 C-44 -42 -30 -39 -19 -44 L-6 -68 C0 -79 15 -80 22 -69 L30 -58 C58 -32 82 -10 104 3 C120 9 132 19 135 31 C135 34 132 35 128 35 L62 35 C22 35 -20 28 -76 19 Z');
  // tongue pokes out above the collar
  fillInk(ctx, new Path2D('M-10 -60 C-6 -84 16 -88 24 -70 L16 -52 L-4 -50 Z'), C.sole, lw * 0.8);
  ctx.fillStyle = C.shoe; ctx.fill(upper);
  ctx.save(); ctx.clip(upper);
  ctx.fillStyle = C.shoeDark;
  ctx.fill(new Path2D('M54 38 C68 20 92 10 110 3 L144 26 L144 44 Z'));                      // toe mudguard
  ctx.fill(new Path2D('M-90 4 C-50 16 4 24 58 26 L58 42 L-90 34 Z'));                       // rand along the midsole
  ctx.fill(new Path2D('M-92 30 L-92 -72 L-54 -72 C-60 -42 -56 -12 -42 22 Z'));             // heel counter
  ctx.fill(new Path2D('M-4 -76 L26 -70 L102 2 L88 14 L18 -44 C8 -50 -2 -48 -10 -40 Z'));   // eyestay
  ctx.restore();
  swoosh(ctx, 12, -2, 124, { fill: '#FFFFFF', stroke: INK, lw: lw * 0.75, flip: true, rot: -0.12 });
  ink(ctx, upper, lw);
  // collar lining
  fillInk(ctx, new Path2D('M-52 -54 C-44 -40 -30 -37 -19 -42 L-12 -54 C-26 -48 -40 -50 -50 -58 Z'), C.sole, lw * 0.7);
  // laces: short bars across the eyestay
  if (detail > 0.3) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) { const u = i / 4; const x = lerp(20, 80, u), y = lerp(-52, -6, u);
      ctx.lineWidth = 9.5; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(x - 6, y + 7); ctx.lineTo(x + 7, y - 6); ctx.stroke();
      ctx.lineWidth = 5.2; ctx.strokeStyle = '#FFFFFF'; ctx.beginPath(); ctx.moveTo(x - 6, y + 7); ctx.lineTo(x + 7, y - 6); ctx.stroke(); }
  }
  // sole on top
  fillInk(ctx, sole, C.sole, 0);
  ctx.fillStyle = C.shoeDark; ctx.fill(outsole);
  fillInk(ctx, new Path2D('M-58 31 C-61 38 -58 44 -52 45 L2 45 C9 44 10 39 6 36 C-14 35 -36 34 -58 31 Z'), C.air, lw * 0.65);
  if (detail > 0.6) {
    ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(22, 42); ctx.quadraticCurveTo(72, 44, 124, 39); ctx.stroke();
    for (let i = 0; i < 4; i++) { const x = -44 + i * 13; ctx.beginPath(); ctx.moveTo(x, 34 + i * 0.4); ctx.lineTo(x - 1, 44); ctx.stroke(); }
  }
  ink(ctx, sole, lw);
}

// ---------------------------------------------------------------- poses
const HIP_Y = -546; // hip joint height when standing (legs 490 + ankle 56)
const FOOT = { heel: [-70, 56], toe: [112, 56], ankleH: 56 };
/** ankle position so that the shoe touches the ground: foot angle th (rad, + = heel up / toe down) with contact at ground x */
function plant(contactX, th) {
  const pivot = th >= 0 ? FOOT.toe : FOOT.heel; // toe-off pivots on the toe, heel-strike on the heel
  const r = rot(pivot, th); return [contactX - r[0], -r[1]];
}

/** Walk cycle. phase 0..1 (near leg heel-strikes at 0). Returns a pose with the hip at x = 0. */
export function walkPose(phase, { stride = 560, lift = 66, duty = 0.6, lean = 0.06, arm = 0.62, swagger = 1 } = {}) {
  const leg = (ph) => {
    ph = ((ph % 1) + 1) % 1;
    if (ph < duty) { // stance: planted, sliding back under the hip
      const u = ph / duty; const cx = lerp(stride / 2, -stride / 2, u);
      let th = 0;
      if (u < 0.16) th = lerp(-0.42, 0, E.outQuad(u / 0.16));          // heel strike → flat
      else if (u > 0.58) th = lerp(0, 1.0, E.inQuad((u - 0.58) / 0.42)); // heel peels up
      // contact x: heel when striking, toe when pushing off
      const a = th >= 0 ? plant(cx + FOOT.toe[0], th) : plant(cx + FOOT.heel[0], th);
      return { ankle: a, foot: th };
    }
    const u = (ph - duty) / (1 - duty); // swing
    const x = lerp(-stride / 2, stride / 2, E.inOutQuad(u));
    const th = u < 0.35 ? lerp(1.0, 0.5, u / 0.35) : lerp(0.5, -0.42, E.inOutQuad((u - 0.35) / 0.65));
    const y0 = lerp(plant(-stride / 2 + FOOT.toe[0], 1.0)[1], plant(stride / 2 + FOOT.heel[0], -0.42)[1], u);
    return { ankle: [x + lerp(FOOT.toe[0] * 0.25, 0, u), y0 - lift * Math.sin(Math.PI * Math.pow(u, 0.85))], foot: th };
  };
  const near = leg(phase), far = leg(phase + 0.5);
  const c2 = Math.cos(2 * TAU * phase); // +1 at both heel strikes
  // the hips ride as high as the legs allow: they drop at contact because the front leg has to reach, and rise at passing
  const reach = (THIGH + SHIN) * 0.985; const stand = -(HIP_Y + 10);
  const allow = (leg) => -leg.ankle[1] + Math.sqrt(Math.max(1, reach * reach - (Math.abs(leg.ankle[0]) + 9) ** 2));
  const dn = Math.max(0, stand - allow(near)), df = Math.max(0, stand - allow(far));
  const hipY = -(stand - Math.pow(dn ** 4 + df ** 4, 0.25));
  const sw = Math.sin(TAU * phase + 0.35);             // + while near leg is behind → near arm forward
  return {
    hip: [0, hipY], lean: lean + 0.018 * c2 * swagger,
    near, far,
    armNear: { up: -arm * 0.15 + arm * 0.72 * sw, bend: 0.38 + 0.38 * Math.max(0, sw) + 0.1 },
    armFar: { up: -arm * 0.15 - arm * 0.72 * sw, bend: 0.38 + 0.38 * Math.max(0, -sw) + 0.1 },
    head: -0.03 - 0.02 * c2, look: 0.3,
    sec: { hem: 6 * Math.sin(2 * TAU * phase - 0.9), hood: 7 * Math.sin(2 * TAU * phase - 1.2), str: 0.2 * Math.sin(2 * TAU * phase - 1.5) - 0.06, hair: 4 * Math.sin(2 * TAU * phase - 1.1) },
  };
}

/** Run cycle: flight phase, high knees, big lean, bent elbows. */
export function runPose(phase, { stride = 600, lift = 150, lean = 0.26, bob = 26 } = {}) {
  const leg = (ph) => {
    ph = ((ph % 1) + 1) % 1; const duty = 0.34;
    if (ph < duty) { const u = ph / duty; const cx = lerp(stride * 0.3, -stride * 0.42, u); const th = u < 0.2 ? lerp(-0.12, 0.05, u / 0.2) : lerp(0.05, 1.05, E.inQuad((u - 0.2) / 0.8)); return { ankle: plant(cx + (th >= 0 ? FOOT.toe[0] : FOOT.heel[0]), th), foot: th }; }
    const u = (ph - duty) / (1 - duty);
    // recovery: heel kicks up behind, knee drives forward, foot reaches down
    const x = lerp(-stride * 0.42, stride * 0.3, E.inOutQuad(u)) + 40 * Math.sin(Math.PI * u);
    const y = -70 - lift * Math.sin(Math.PI * Math.pow(u, 0.7)) - 120 * Math.sin(Math.PI * clamp(u * 1.6));
    const th = u < 0.4 ? lerp(1.05, 1.5, u / 0.4) : lerp(1.5, -0.12, E.inOutQuad((u - 0.4) / 0.6));
    return { ankle: [x, Math.min(y, -FOOT.ankleH)], foot: th };
  };
  const near = leg(phase), far = leg(phase + 0.5);
  const c2 = Math.cos(2 * TAU * (phase - 0.08));
  const sw = Math.sin(TAU * phase + 0.5);
  return { hip: [0, HIP_Y + 44 + bob * (c2 * 0.5 + 0.5)], lean: lean + 0.03 * c2, near, far,
    armNear: { up: 0.95 * sw - 0.1, bend: 1.45 + 0.25 * sw }, armFar: { up: -0.95 * sw - 0.1, bend: 1.45 - 0.25 * sw },
    head: -0.1, look: 0.4, sec: { hem: 10 * Math.sin(2 * TAU * phase - 0.9), hood: 14 * Math.sin(2 * TAU * phase - 1.2) - 10, str: 0.35 * Math.sin(2 * TAU * phase - 1.5) - 0.3, hair: 8 * Math.sin(2 * TAU * phase - 1.1) - 6 } };
}

export const POSES = {
  stand: { hip: [0, HIP_Y + 2], lean: 0.02, near: { ankle: [34, -56], foot: 0 }, far: { ankle: [-46, -56], foot: 0 }, armNear: { up: 0.06, bend: 0.22 }, armFar: { up: -0.1, bend: 0.2 }, head: 0, look: 0.2, sec: { hem: 0, hood: 0, str: 0, hair: 0 } },
  // low power-slide: front leg long, back knee folded, torso thrown back
  slide: { hip: [-60, -280], lean: -0.34, near: { ankle: [370, -70], foot: -0.55 }, far: { ankle: [-170, -64], foot: 0.5 }, armNear: { up: -1.1, bend: 0.5 }, armFar: { up: 1.25, bend: 0.5 }, head: 0.18, look: 0.6, sec: { hem: -18, hood: -22, str: -0.6, hair: -14 } },
  // crouch before a launch
  crouch: { hip: [-10, -366], lean: 0.42, near: { ankle: [70, -56], foot: 0 }, far: { ankle: [-120, -80], foot: 0.5 }, armNear: { up: -0.9, bend: 0.9 }, armFar: { up: 0.7, bend: 1.2 }, head: -0.2, look: 0.5, sec: { hem: 8, hood: 6, str: 0.3, hair: 4 } },
  // freeze: fist raised
  armUp: { hip: [0, HIP_Y + 30], lean: -0.03, near: { ankle: [200, -70], foot: -0.3 }, far: { ankle: [-210, -110], foot: 0.8 }, armNear: { up: -0.42, bend: 0.5 }, armFar: { up: 2.5, bend: 0.5 }, head: -0.14, look: 0.3, sec: { hem: 0, hood: -4, str: -0.1, hair: 0 } },
  // freeze: mid stride, hands in the pocket
  pocket: { hip: [0, HIP_Y + 34], lean: 0.05, near: { ankle: [-220, -116], foot: 0.85 }, far: { ankle: [210, -72], foot: -0.34 }, armNear: { up: -0.36, bend: 1.2 }, armFar: { up: -0.2, bend: 1.0 }, head: 0.04, look: 0.1, sec: { hem: 4, hood: 0, str: 0.05, hair: 2 }, pocket: true },
  // mid-air leap
  leap: { hip: [0, HIP_Y - 60], lean: 0.2, near: { ankle: [330, -330], foot: -0.3 }, far: { ankle: [-330, -380], foot: 1.2 }, armNear: { up: -1.5, bend: 0.5 }, armFar: { up: 1.8, bend: 0.7 }, head: -0.1, look: 0.5, sec: { hem: -10, hood: -26, str: -0.7, hair: -14 } },
};

export function mixPose(a, b, k) {
  const L = (x, y) => lerp(x, y, k); const V = (x, y) => [L(x[0], y[0]), L(x[1], y[1])];
  const leg = (x, y) => ({ ankle: V(x.ankle, y.ankle), foot: L(x.foot, y.foot) });
  const armm = (x, y) => ({ up: L(x.up, y.up), bend: L(x.bend, y.bend) });
  return { hip: V(a.hip, b.hip), lean: L(a.lean, b.lean), near: leg(a.near, b.near), far: leg(a.far, b.far), armNear: armm(a.armNear, b.armNear), armFar: armm(a.armFar, b.armFar), head: L(a.head, b.head), look: L(a.look ?? 0, b.look ?? 0),
    sec: { hem: L(a.sec.hem, b.sec.hem), hood: L(a.sec.hood, b.sec.hood), str: L(a.sec.str, b.sec.str), hair: L(a.sec.hair, b.sec.hair) }, pocket: k > 0.5 ? b.pocket : a.pocket };
}

// ---------------------------------------------------------------- side view
/**
 * Draw the runner in character space (apply your own translate/scale first).
 * opts.tint: flat silhouette colour (stroboscopic ghosts). opts.px: on-screen px per unit, to keep line weight sane.
 */
export function drawSide(ctx, pose, { tint = null, px = 0.75, parts = 'all', shoe = 0.92 } = {}) {
  const lw = clamp(3.3 / px, 2.6, 6.5);       // contour weight in units: about 3.3 px on screen, bounded
  const hip = pose.hip; const lean = pose.lean;
  const T = (p) => add(hip, rot(p, lean));    // torso-local → character space
  const legs = [['far', -9], ['near', 9]].map(([k, dx]) => {
    const root = add(hip, [dx, 6]); const r = ik(root, pose[k].ankle, THIGH, SHIN, 1);
    return { k, root, knee: r.mid, ankle: r.tip, foot: pose[k].foot };
  });
  const sh = T([-12, -284 + TORSO_DY]);
  const arms = [['armFar', 'far'], ['armNear', 'near']].map(([k, side]) => {
    const a = pose[k]; const base = lean * 0.6;
    const u = [Math.sin(a.up + base), Math.cos(a.up + base)]; const f = [Math.sin(a.up + a.bend + base), Math.cos(a.up + a.bend + base)];
    const root = add(sh, side === 'far' ? [10, 4] : [-6, 0]);
    const elbow = add(root, mul(u, UPPER)); const wrist = add(elbow, mul(f, FORE));
    return { side, root, elbow, wrist, f };
  });
  const flat = (path, fill, w = lw) => { if (tint) { ctx.fillStyle = tint; ctx.fill(path); } else fillInk(ctx, path, fill, w); };

  const drawShoe = (L) => { ctx.save(); ctx.translate(L.ankle[0], L.ankle[1]); ctx.rotate(L.foot); ctx.translate(8, 56); ctx.scale(shoe, shoe); ctx.translate(-8, -56); if (tint) { ctx.fillStyle = tint; ctx.fill(new Path2D('M-74 20 C-80 0 -78 -26 -66 -50 L22 -60 L131 31 L134 40 L104 56 L-70 56 Z')); } else drawSneaker(ctx, { lw, detail: px > 0.9 ? 1 : px > 0.45 ? 0.7 : 0.3 }); ctx.restore(); };
  const drawLeg = (L) => {
    const sd = norm(sub(L.ankle, L.knee)); const hem = add(L.ankle, mul(sd, -6));
    const Tb = tube(L.root, L.knee, hem, 126, 118, 140, { round0: true, soft: 0.2 });
    flat(Tb.path, C.pants, tint ? 0 : lw * 0.6);
    if (tint) return;
    // hem edge + stitched outer seam
    ctx.strokeStyle = C.seam; ctx.lineWidth = lw * 0.8; ctx.lineCap = 'round';
    ctx.beginPath(); if (px > 1.1) ctx.setLineDash([16, 12]);
    for (let q = 0; q <= 16; q++) { const u = lerp(0.05, 0.97, q / 16); const P = mixv(railPoint(Tb, 'L', u), railPoint(Tb, 'R', u), 0.2); q ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]); }
    ctx.stroke(); ctx.setLineDash([]);
    // knee + hem folds
    ctx.lineWidth = lw * 0.6; ctx.globalAlpha = 0.9;
    const f1 = mixv(railPoint(Tb, 'R', 0.5), railPoint(Tb, 'L', 0.5), 0.12), f2 = mixv(railPoint(Tb, 'R', 0.6), railPoint(Tb, 'L', 0.6), 0.5);
    ctx.beginPath(); ctx.moveTo(f1[0], f1[1]); ctx.quadraticCurveTo(f2[0], f2[1] - 14, f2[0] + 6, f2[1] + 10); ctx.stroke();
    const h1 = mixv(Tb.L[2], Tb.R[2], 0.5), h0 = mixv(railPoint(Tb, 'L', 0.86), railPoint(Tb, 'R', 0.86), 0.3);
    ctx.beginPath(); ctx.moveTo(h0[0], h0[1]); ctx.quadraticCurveTo(h1[0] - 12, h1[1] - 30, h1[0] + 4, h1[1] - 6); ctx.stroke(); ctx.globalAlpha = 1;
  };
  const drawArm = (A) => {
    const Ts = tube(A.root, A.elbow, A.wrist, 116, 106, 88, { round0: true });
    // hand first (peeks out of the cuff)
    const hidden = !!pose.pocket;
    const hc = add(A.wrist, mul(A.f, hidden ? -30 : 26)); const hp = new Path2D(); hp.ellipse(hc[0], hc[1], 27, 31, Math.atan2(A.f[1], A.f[0]) - Math.PI / 2, 0, TAU);
    flat(hp, C.skin, lw * 0.8);
    if (!tint) { const th = add(hc, add(mul(A.f, 6), mul(perp(A.f), 20))); const tp = new Path2D(); tp.ellipse(th[0], th[1], 10, 16, Math.atan2(A.f[1], A.f[0]) - Math.PI / 2 - 0.5, 0, TAU); fillInk(ctx, tp, C.skin, lw * 0.7); }
    flat(Ts.path, C.hoodie, lw);
    if (tint) return;
    // shade the underside of the sleeve
    ctx.save(); ctx.clip(Ts.path);
    const bb = [Math.min(A.root[0], A.elbow[0], A.wrist[0]) - 70, Math.min(A.root[1], A.elbow[1], A.wrist[1]) - 70, Math.max(A.root[0], A.elbow[0], A.wrist[0]) + 70, Math.max(A.root[1], A.elbow[1], A.wrist[1]) + 70];
    const n = norm(add(Ts.nA, Ts.nB)); const ang = Math.atan2(-n[1], -n[0]); // toward the back rail
    const mid = add(A.elbow, mul(n, 0)); const dmid = mid[0] * Math.cos(ang) + mid[1] * Math.sin(ang);
    halftone(ctx, { x: bb[0], y: bb[1], w: bb[2] - bb[0], h: bb[3] - bb[1], color: PAL.pink, pitch: 8.5, ang, r0: 0, r1: A.side === 'far' ? 0.46 : 0.4, d0: dmid + (A.side === 'far' ? -16 : 16), d1: dmid + 60, alpha: 0.9 });
    ctx.restore();
    // cuff
    const cu0 = add(A.wrist, mul(A.f, -20)); const cuff = tube(cu0, mixv(cu0, A.wrist, 0.5), add(A.wrist, mul(A.f, 4)), 92, 88, 80, { round0: false });
    fillInk(ctx, cuff.path, C.hoodie, lw * 0.8);
    ink(ctx, Ts.path, lw);
    // elbow fold
    ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.55; const e1 = mixv(Ts.R[1], Ts.L[1], 0.15), e2 = mixv(Ts.R[1], Ts.L[1], 0.6);
    ctx.beginPath(); ctx.moveTo(e1[0], e1[1]); ctx.quadraticCurveTo((e1[0] + e2[0]) / 2 + 8, (e1[1] + e2[1]) / 2 - 12, e2[0], e2[1]); ctx.stroke();
  };

  // ---- back to front
  if (parts === 'all' || parts === 'upper') drawArm(arms[0]);
  if (parts === 'all' || parts === 'legs') { drawShoe(legs[0]); drawLeg(legs[0]); drawShoe(legs[1]); drawLeg(legs[1]); }
  if (parts === 'legs') { // close-up: just the hoodie hem above the legs
    ctx.save(); ctx.translate(hip[0], hip[1]); ctx.rotate(lean); ctx.translate(0, TORSO_DY); drawTorso(ctx, pose, lw, tint, true); ctx.restore(); return;
  }
  ctx.save(); ctx.translate(hip[0], hip[1]); ctx.rotate(lean); ctx.translate(0, TORSO_DY);
  drawTorso(ctx, pose, lw, tint, false);
  drawHead(ctx, pose, lw, tint);
  ctx.restore();
  drawArm(arms[1]);
  if (!tint) { // sleeve swoosh on the near upper arm
    const A = arms[1]; const m = mixv(A.root, A.elbow, 0.58); const a = Math.atan2(A.elbow[1] - A.root[1], A.elbow[0] - A.root[0]);
    swoosh(ctx, m[0], m[1], 58, { fill: INK, rot: a - Math.PI / 2 - 0.25, flip: true });
  }
}

/** hoodie body in torso-local space (origin at the hips, +x forward, -y up) */
function drawTorso(ctx, pose, lw, tint, hemOnly) {
  const s = pose.sec || {}; const hem = s.hem || 0;
  const body = new Path2D(`M 112 38 C 134 -40 142 -150 120 -250 C 110 -292 88 -322 46 -334 L -46 -340 C -112 -334 -150 -286 -156 -200 C -162 -110 -150 -30 ${-130 + hem} 38 Z`);
  const rib = new Path2D(`M ${-132 + hem} 32 C -60 48 44 50 114 32 L 116 66 C 44 84 -60 82 ${-134 + hem} 66 Z`);
  if (tint) { ctx.fillStyle = tint; ctx.fill(body); ctx.fill(rib); return; }
  fillInk(ctx, body, C.hoodie, 0);
  ctx.save(); ctx.clip(body);
  // shade: a band down the back and under the belly, in halftone
  halftone(ctx, { x: -180, y: -350, w: 340, h: 440, color: PAL.pink, pitch: 8.5, ang: Math.PI, r0: 0, r1: 0.46, d0: 78, d1: 168, alpha: 0.9 });
  halftone(ctx, { x: -180, y: -80, w: 340, h: 150, color: PAL.pink, pitch: 8.5, ang: Math.PI / 2, r0: 0, r1: 0.36, d0: -40, d1: 50, alpha: 0.85 });
  ctx.restore();
  ink(ctx, body, lw);
  fillInk(ctx, rib, C.hoodie, lw);
  if (hemOnly) return;
  // pocket + folds
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(120, -50); ctx.quadraticCurveTo(70, -94, 20, -84); ctx.quadraticCurveTo(-6, -50, -4, 32); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-70, -262); ctx.quadraticCurveTo(-36, -186, -80, -120); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(66, -272); ctx.quadraticCurveTo(92, -216, 82, -160); ctx.stroke();
  // hood: a soft sack behind the neck, pink lining at the mouth
  const hd = s.hood || 0;
  const hood = new Path2D(`M 34 -326 C 6 -352 -34 -366 -64 -362 C ${-124 + hd} ${-372 - hd * 0.3} ${-164 + hd} -334 ${-152 + hd} -286 C -140 -256 -104 -252 -72 -268 C -34 -290 10 -310 34 -326 Z`);
  fillInk(ctx, hood, C.hood, 0);
  ctx.save(); ctx.clip(hood);
  halftone(ctx, { x: -220, y: -390, w: 270, h: 170, color: PAL.pink, pitch: 8.5, ang: Math.PI / 2, r0: 0, r1: 0.4, d0: -312, d1: -250, alpha: 0.9 });
  ctx.restore(); ink(ctx, hood, lw);
  fillInk(ctx, new Path2D('M 38 -328 C 10 -354 -30 -370 -68 -366 C -38 -350 -6 -326 8 -306 Z'), C.lining, lw * 0.8);
  // drawstrings
  const st = s.str || 0; ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.7;
  for (const [x0, l] of [[50, 104], [70, 90]]) { const ex = x0 + Math.sin(st) * l, ey = -312 + Math.cos(st) * l; ctx.beginPath(); ctx.moveTo(x0, -316); ctx.quadraticCurveTo(x0 + Math.sin(st) * l * 0.2, -316 + l * 0.6, ex, ey); ctx.stroke(); ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(ex, ey + 4, 4, 9, -st, 0, TAU); ctx.fill(); }
}

/** head in torso-local space; profile facing +x */
function drawHead(ctx, pose, lw0, tint) {
  let lw = lw0;
  const s = pose.sec || {};
  ctx.save(); ctx.translate(14, -334); ctx.rotate((pose.head || 0) - pose.lean * 0.55); ctx.translate(8, -68); ctx.scale(0.81, 0.81); lw = lw / 0.81;
  // neck
  const neck = new Path2D('M -34 30 L -30 96 L 26 96 L 20 44 Z');
  // face profile (origin = head centre)
  const face = new Path2D('M -6 -62 C 26 -64 50 -46 54 -20 C 55 -12 56 -6 60 0 L 73 12 C 76 16 73 19 67 19 L 62 20 C 66 25 65 28 61 30 C 64 34 62 38 59 40 C 61 52 52 62 36 64 C 16 66 -4 60 -20 44 L -44 20 C -64 -10 -40 -60 -6 -62 Z');
  const hairDx = s.hair || 0;
  const hair = new Path2D(`M 0 -70 C -50 -74 -82 -40 -80 6 C ${-80 + hairDx * 0.4} 30 ${-86 + hairDx} 54 ${-78 + hairDx} 76 C ${-56 + hairDx} 86 ${-30 + hairDx} 84 ${-16 + hairDx * 0.6} 70 C -8 44 -8 18 -2 -6 C 16 -10 38 -14 57 -22 C 58 -40 40 -68 0 -70 Z`);
  const beanie = new Path2D('M -84 -34 C -88 -84 -56 -120 -6 -122 C 40 -122 68 -94 66 -44 C 30 -60 -40 -58 -84 -34 Z');
  const cuff = new Path2D('M -88 -8 C -92 -22 -90 -36 -84 -42 C -40 -66 30 -68 66 -52 C 72 -40 72 -26 68 -14 C 30 -34 -40 -30 -88 -8 Z');
  if (tint) { ctx.fillStyle = tint; for (const p of [neck, face, hair, beanie, cuff]) ctx.fill(p); ctx.restore(); return; }
  fillInk(ctx, neck, C.skin, lw * 0.8);
  ctx.save(); ctx.clip(neck); ctx.fillStyle = C.skinShade; ctx.fillRect(-40, 28, 80, 26); ctx.restore();
  fillInk(ctx, face, C.skin, lw);
  // eye + brow + lips
  const lk = (pose.look || 0) * 4;
  fillInk(ctx, new Path2D('M 26 -6 C 34 -14 46 -14 53 -7 C 46 -1 34 0 26 -6 Z'), '#FFFFFF', lw * 0.5);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(42 + lk, -7, 5.2, 5.6, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.1; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(24, -7); ctx.quadraticCurveTo(38, -17, 55, -9); ctx.stroke();
  ctx.lineWidth = lw * 0.7; ctx.beginPath(); ctx.moveTo(63, 30); ctx.lineTo(50, 31); ctx.stroke();
  ctx.fillStyle = C.skinShade; ctx.beginPath(); ctx.moveTo(60, 31); ctx.quadraticCurveTo(54, 40, 46, 37); ctx.quadraticCurveTo(52, 33, 60, 31); ctx.fill();
  fillInk(ctx, hair, C.hair, lw * 0.6);
  // hair shine
  ctx.strokeStyle = '#3A3550'; ctx.lineWidth = lw * 0.8; ctx.beginPath(); ctx.moveTo(-52, 6); ctx.quadraticCurveTo(-56, 36, -44, 62); ctx.stroke();
  fillInk(ctx, beanie, C.beanie, lw);
  ctx.strokeStyle = C.beanieShade; ctx.lineWidth = lw * 0.9;
  for (let i = 0; i < 7; i++) { const x = -62 + i * 19; ctx.beginPath(); ctx.moveTo(x, -62 - 4 * Math.sin((i / 6) * Math.PI)); ctx.quadraticCurveTo(x * 0.7 - 2, -98, x * 0.22 - 5, -119); ctx.stroke(); }
  fillInk(ctx, cuff, C.beanie, lw);
  ctx.strokeStyle = C.beanieShade; ctx.lineWidth = lw * 0.8;
  for (let i = 0; i < 12; i++) { const u = i / 11; const x = lerp(-80, 62, u); const yT = -42 - 22 * Math.sin(u * Math.PI) + (u > 0.8 ? 6 : 0); ctx.beginPath(); ctx.moveTo(x, yT + 5); ctx.lineTo(x - 1, yT + 25); ctx.stroke(); }
  swoosh(ctx, 22, -38, 40, { fill: '#FFFFFF', rot: 0.1 });
  ctx.restore();
}
