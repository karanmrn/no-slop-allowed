// handmade/nike-air-explainer/film.mjs — HOW DOES AIR WORK?  1080x1920, 60 fps, 15.0 s, 120 BPM.
// A pixel-art slow-motion teardown in the manner of the reference reel: one unbroken camera move into
// the heel of a Nike Air runner and back out, a speed HUD that stays true to the stride clock, numbered
// plaques on 2.0 s bars, and a last frame that equals the first.
import { E, seg, clamp, lerp } from '../engine/core.mjs';
import { Pix, A, mixc } from './pix.mjs';
import { C } from './pal.mjs';
import * as UI from './ui.mjs';
import { drawShoe, drawLeg, drawHips, SH, dimPal, unitPts, deformer } from './shoe.mjs';
import { phase, slowFactor, stepCount, STRIKES, legPose, V, DUR, TOTAL_CYCLES } from './stride.mjs';
import { drawTrack, drawShadow, drawSign, compositeFade } from './scene.mjs';

const PW = 270, PH = 480, SCALE = 4;
const pix = new Pix(PW, PH), lay = new Pix(PW, PH);
const SX = 135, SY = 300; // the screen point the camera looks through
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- camera: one unbroken move ----------
const WIDE = { k: 0.88, wx: (135 - 88) / 0.88, wy: -(412 - 300) / 0.88 }; // hip at x=88, ground at y=412
const onShoe = (pose, k, lx, ly) => { const p = A.ap(pose.M, [lx, ly]); return { k, wx: p[0], wy: p[1] }; };
function camera(t, near) {
  const K = [
    [0, WIDE], [1.25, WIDE],
    [2.0, onShoe(near, 3.5, 31, -30)], [3.62, onShoe(near, 3.62, 31, -30)],
    [4.0, onShoe(near, 3.95, 31, -29)], [5.62, onShoe(near, 4.08, 31, -29)],
    [6.0, onShoe(near, 4.55, 29.5, -25)], [7.62, onShoe(near, 4.7, 29.5, -25)],
    [8.0, onShoe(near, 3.6, 32, -30)], [9.55, onShoe(near, 3.7, 32, -30)],
    [10.1, { k: 2.6, wx: 30, wy: -38 }], [12.0, { k: 2.7, wx: 30, wy: -38 }],
    [13.0, WIDE], [DUR + 1, WIDE],
  ];
  let i = 0; while (i + 2 < K.length && t >= K[i + 1][0]) i++;
  const a = K[i][1], b = K[i + 1][1]; const hold = i % 2 === 0; // even segments are holds with a slow push, odd ones are the moves between chapters
  const u0 = seg(t, K[i][0], K[i + 1][0]); const u = hold ? u0 : E.inOutCubic(u0);
  return { k: Math.exp(lerp(Math.log(a.k), Math.log(b.k), u)), wx: lerp(a.wx, b.wx, u), wy: lerp(a.wy, b.wy, u), sx: SX, sy: SY };
}

// ---------- HUD script ----------
const CHIPS = [[0, 'REAL SPEED', 'real'], [1.25, 'SLOWING...', 'slow'], [2, '64x SLOWER', 'slow'], [6, 'x2 FASTER!', 'fast'], [6.5, '32x SLOWER', 'slow'], [10, 'x2 FASTER!', 'fast'], [10.5, '2x SLOWER', 'slow'], [13, 'REAL SPEED', 'real']];
const TITLE = [[['HOW DOES', 'ink']], [['AIR', 'red'], ['WORK?', 'ink']]];
const PLAQUES = [
  { at: 1.25, to: 2, lines: [[['TOO FAST TO SEE', 'ink']]] },
  { at: 2, to: 4, num: 1, lines: [[['WHAT IS INSIDE?', 'ink']]], sub: 'A BAG OF PRESSURISED GAS' },
  { at: 4, to: 6, num: 2, lines: [[['WHAT TAKES THE HIT?', 'ink']]], sub: 'THE AIR UNIT COMPRESSES' },
  { at: 6, to: 8, num: 3, lines: [[['WHAT PUSHES BACK?', 'ink']]], sub: 'THE GAS INSIDE' },
  { at: 8, to: 10, num: 4, lines: [[['DOES IT STAY FLAT?', 'ink']]], sub: 'IT SPRINGS BACK TO SHAPE' },
  { at: 10, to: 12, lines: [[['STEP AFTER STEP', 'ink']]], sub: 'IT DOES NOT PACK DOWN' },
  { at: 12, to: 13, lines: [[['ALL TOGETHER', 'ink']]] },
  { at: 14.5, to: 16.25, lines: TITLE, sub: 'NIKE AIR, IN SLOW MOTION', subKind: 'red', subAt: 14.75 },
];
function drawHUD(t, env) {
  // speed chip: blanks to a bar for two frames on every change, then springs open
  let ci = 0; while (ci + 1 < CHIPS.length && t >= CHIPS[ci + 1][0]) ci++; const [ct, cs, ck] = CHIPS[ci]; const u = t - ct;
  const open = ci === 0 ? 1 : u < 2 / 60 ? 0.14 : 0.14 + 0.86 * E.outBack(seg(u, 2 / 60, 0.15), 2.2);
  UI.speedChip(pix, cs, ck, open);
  UI.barMeter(pix, clamp(Math.round(11 - Math.log2(slowFactor(t))), 1, 11));
  let fl = 0; for (const s of STRIKES) { const d = (((t - s.t) % DUR) + DUR) % DUR; if (d < 0.1) fl = 1 - d / 0.1; }
  UI.counter(pix, stepCount(t), { flash: fl }); UI.credit(pix);
  // plaque: the title is on screen across the loop (it returns at 14.5 and is simply there at 0)
  const tt = t < 1.25 ? t + DUR : t;
  for (const p of PLAQUES) { if (tt < p.at || tt >= p.to) continue; const a = tt - p.at; const flash = a < 2 / 60; const dy = lerp(-6, 0, E.outBack(seg(a, 0, 0.16), 2.4));
    const glint = flash ? 0 : a < 0.45 ? 1 - a / 0.45 : 0; // the gold catches the light as the plaque lands
    const box = UI.plaque(pix, p.lines, { num: flash ? 0 : p.num, flash, dy, glint });
    if (p.sub) { const sa = tt - (p.subAt ?? p.at + 0.5); if (sa >= 0) UI.subchip(pix, p.sub, box, { kind: p.subKind || 'cream', dy: lerp(-5, 0, E.outBack(seg(sa, 0, 0.14), 2.4)) }); } }
}

/** screen time and stride phase elapsed since a strike, wrapping across the loop point */
function since(s, t, ph) { let d = t - s.t, dph = ph - phase(s.t); if (d < 0) { d += DUR; dph += TOTAL_CYCLES; } return { d, dph }; }

// ---------- pixel arrows ----------
function arrow(p, x, y, dir, len, col, edge = C.ink) { // tip at (x,y); dir 1 = pointing down, -1 = up; head 7x4, shaft 3 wide
  x = Math.round(x); y = Math.round(y); len = Math.max(6, Math.round(len)); const put = (dx, dy, c) => p.set(x + dx, y - dir * dy, c); // dy runs back from the tip
  for (let j = -1; j <= 4; j++) { const hw = Math.min(4, j + 1); for (let i = -hw; i <= hw; i++) put(i, j, edge); }
  for (let j = 4; j <= len; j++) for (let i = -2; i <= 2; i++) put(i, j, edge);
  for (let j = 0; j < 4; j++) for (let i = -j; i <= j; i++) put(i, j, col);
  for (let j = 4; j < len; j++) for (let i = -1; i <= 1; i++) put(i, j, col);
}

// ---------- labels ----------
// each: text, on/off times, box position, anchor in shoe-local units, tab colour
const LABELS = [
  { s: 'AIR UNIT', a: 2.5, b: 3.95, box: [88, 436], at: [38, -8.4], tab: C.tabBlue },
  { s: 'GAS', a: 3.0, b: 3.95, box: [8, 436], at: [17, -12], tab: C.tabYellow },
  { s: 'MIDSOLE', a: 3.25, b: 3.95, box: [184, 436], at: [55, -9], tab: C.tabOrange },
  { s: 'GAS PRESSURE', a: 6.5, b: 7.95, box: [128, 438], at: [36, -11], tab: C.tabYellow },
  { s: 'ORIGINAL SHAPE', a: 8.25, b: 9.6, box: [110, 438], at: [41, -19.7], tab: C.tabBlue, rest: true },
];

export default {
  width: PW * SCALE, height: PH * SCALE, fps: 60, duration: DUR,
  draw(ctx, t, env) {
    t = clamp(t, 0, DUR - 1e-6);
    const ph = phase(t); const near = legPose(ph), far = legPose(ph + 0.5);
    const cam = camera(t, near); const k = cam.k; const camM = A.chain(A.tr(cam.sx, cam.sy), A.sc(k), A.tr(-cam.wx, -cam.wy));
    const G = V * ph; // ground travelled
    const cut = t < 1.9 ? 0 : t < 12.5 ? E.outBack(seg(t, 1.94, 2.2), 1.4) : 1 - E.inCubic(seg(t, 12.6, 12.95));
    const tau = t * 0.6; // gas clock runs on screen time: the dots are a picture of pressure, not a measurement
    const lit = t < 2 || t >= 13 ? 1 : (t >= 12.8 && t < 12.84) || (t >= 12.9 && t < 12.94) ? 0.5 : 0; // two stutters before the sign catches

    // ---- stage
    pix.clear(C.bg);
    for (let i = 0; i < 16; i++) { // drifting specks behind everything; every motion is a whole number of cycles in 15 s so the loop is clean
      const w = (Math.PI * 2) / DUR; const x = 8 + rnd(i + 40) * 254 + 14 * Math.sin(w * t * (1 + (i % 2)) + i * 1.7), y = 96 + rnd(i + 80) * 300 + 10 * Math.sin(w * t * (1 + (i % 3)) + i * 0.9); const tw = Math.sin(w * t * (5 + (i % 7)) + i * 2.1);
      if (tw > -0.3) UI.spark(pix, x, y, i % 3 ? C.spark : C.sparkHi, i % 5 === 0 && tw > 0.75); }
    if (lit > 0 || k < 1.95) drawSign(pix, cam, lit, t >= 13 ? 0.85 * (1 - seg(t, 13, 13.12)) : 0);
    if (lit === 1 && k < 1.2) { const w = (Math.PI * 2) / DUR; for (let i = 0; i < 5; i++) { const tw = Math.sin(w * t * (9 + i * 2) + i * 1.9); if (tw < 0.55) continue; const gx = [171, 266, 174, 262, 218][i], gy = [161, 164, 260, 256, 158][i]; UI.spark(pix, gx, gy, C.white, tw > 0.8); } }
    drawTrack(pix, cam, G);
    const farY = -5;
    drawShadow(pix, cam, A.ap(far.M, [50, 0])[0], farY + 1.5, far.height, true); drawShadow(pix, cam, A.ap(near.M, [50, 0])[0], 2, near.height);

    // ---- the runner, on its own layer so the thighs can fade into the stage
    lay.clear(0);
    const farDim = dimPal(lerp(lerp(0.42, 0.9, seg(k, 1.6, 3)), 0.28, seg(t, 9.6, 10.1) * (1 - seg(t, 12.4, 13))));
    const farM = A.mul(camM, A.tr(0, farY));
    drawLeg(lay, farM, far.hip, far.ankle, { pal: farDim, k }); drawShoe(lay, A.mul(farM, far.M), { c: far.load, cut, pal: farDim, k, tau: tau + 3, ghost: t >= 10.1 && t < 12.5 ? 1 : 0 });
    if (k < 2.2) drawHips(lay, camM, near.hip);
    const press = seg(t, 6, 6.3) * (1 - seg(t, 7.9, 8.2));
    const ghost = (t >= 4 && t < 9.7) || (t >= 10.1 && t < 12.5) ? 1 : 0;
    drawLeg(lay, camM, near.hip, near.ankle, { k }); const nearM = A.mul(camM, near.M);
    drawShoe(lay, nearM, { c: near.load, cut, k, tau, press, ghost });
    compositeFade(pix, lay, cam);

    // ---- mechanism overlays, in the shoe's own frame
    const D = deformer(near.load); const S = (p) => A.ap(nearM, D(p)); const R = (p) => A.ap(nearM, p);
    const U = unitPts(near.load); const uc = R([(U.x0 + U.x1) / 2, (U.yt + U.yb) / 2]);
    if (k > 2.4) {
      // light in the bag when it is working
      const gl = Math.max(0, near.load) * seg(t, 4, 4.4) * (1 - seg(t, 9, 9.6)); if (gl > 0.02) pix.glow(uc[0], uc[1], 13 * k, C.b1, 0.24 * gl);
      for (const bt of [2.0, 6.0, 8.0, 9.0]) { const d = t - bt; if (d >= 0 && d < 0.3) pix.glow(uc[0], uc[1], (bt === 2.0 ? 26 : 16) * k, C.creamHi, 0.75 * (1 - d / 0.3) * (1 - d / 0.3)); } // bloom on each reveal, as their parts light up
      // LOAD: arrows driving down through the heel
      const la = seg(t, 4.0, 4.25) * (1 - seg(t, 8.5, 8.8)); if (la > 0) for (let i = 0; i < 3; i++) { const lx = 14 + i * 12; const tip = S([lx, -27.5]); const bob = 2 * Math.sin(t * 12.566 - i * 0.9); arrow(pix, tip[0], tip[1] - 3 + bob - (1 - la) * 10, 1, 9 + 12 * Math.max(0, near.load), C.chip); }
      // GAS PRESSURE: arrows inside the bag, pushing out on every beat
      const pa = seg(t, 6.0, 6.2) * (1 - seg(t, 8.3, 8.6)); if (pa > 0) { for (let i = 0; i < 4; i++) { const beat = (((t - i * 0.04) * 2) % 1 + 1) % 1; const pulse = E.outCubic(seg(beat, 0, 0.18)) * (1 - seg(beat, 0.18, 0.9)); const lx = lerp(U.x0 + 5.5, U.x1 - 5.5, i / 3); const tip = R([lx, U.yt + 2.4]); arrow(pix, tip[0], tip[1] - Math.round(2 * pulse) + (1 - pa) * 6, -1, Math.max(5, (U.h - 4.4) * k * 0.62), C.creamHi, C.b5); } }
    }
    // ring pulses: every landing, the reveal, and the bar lines while we are inside
    for (const s of STRIKES) { const { d, dph } = since(s, t, ph); if (d > 0.5) continue; const lp = legPose(phase(s.t) + (s.near ? 0 : 0.5)); const hp = A.ap(camM, [A.ap(lp.M, [8, 0])[0] - V * dph, s.near ? 0 : farY]); UI.ringPulse(pix, hp[0], hp[1], d / 0.5, (s.near ? 30 : 22) * Math.pow(k, 0.8), 3); }
    for (const [bt, rm] of [[2.0, 150], [6.0, 110], [6.5, 60], [7.0, 60], [7.5, 60], [8.0, 110], [9.0, 80]]) { const d = t - bt; if (d >= 0 && d < 0.55) UI.ringPulse(pix, uc[0], uc[1], d / 0.55, rm, 6); }
    // dust kicked up at each landing, moving on the stride clock so it hangs in slow motion
    for (const s of STRIKES) { const { dph } = since(s, t, ph); const age = dph * 0.5; if (age > 0.22) continue; const lp = legPose(phase(s.t) + (s.near ? 0 : 0.5)); const x0 = A.ap(lp.M, [6, 0])[0];
      for (let i = 0; i < 9; i++) { const vx = 120 - 380 * rnd(i + s.n * 13), vy = -(120 + 400 * rnd(i * 3 + s.n * 7)); const wx = x0 + vx * age - V * dph, wy = (s.near ? 0 : farY) + vy * age + 1700 * age * age; if (wy > 0.5) continue; const p = A.ap(camM, [wx, wy]); UI.spark(pix, p[0], p[1], i % 2 ? C.br0 : C.sparkHi, k > 2.4 && i % 3 === 0); } }

    // ---- labels and panels
    for (const L of LABELS) { if (t < L.a || t >= L.b) continue; const an = L.rest ? R(L.at) : S(L.at); UI.label(pix, L.s, L.box[0], L.box[1], an, { tab: L.tab, grow: seg(t, L.a, L.a + 0.17), flash: t - L.a > 0.1 && t - L.a < 0.15 ? 1 : 0 }); }
    if (t >= 4 && t < 9.55) { const an = S([5, -36]); const pop = E.outBack(seg(t, 4, 4.14), 2.2); UI.meterPanel(pix, 'LOAD', 4, 202 - Math.round(4 * (1 - pop)), clamp(Math.round(near.load * 6), 0, 6), 6, an); }
    if ((t >= 6 && t < 6.5) || (t >= 10 && t < 10.5)) { const a = t >= 10 ? t - 10 : t - 6; UI.x2tag(pix, t >= 10 ? 22 : 226, (t >= 10 ? 300 : 250) - Math.round(3 * E.outBack(seg(a, 0, 0.14)))); }
    if (t >= 13 && t < 13.95) { const a = t - 13; UI.impactWord(pix, ['REAL', 'SPEED'], 18 + Math.round(lerp(-8, 0, E.outBack(seg(a, 0, 0.14), 2.6))), 430); }
    drawHUD(t, env);
    const eff = ctx.getTransform().a * SCALE; pix.blit(ctx, SCALE, Math.abs(eff - Math.round(eff)) > 1e-3); // hard pixels whenever the output is a whole multiple of the art grid
  },
};
