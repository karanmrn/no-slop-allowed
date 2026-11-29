// handmade/nike-ink/film.mjs — INK RUN. 15 s, 1920x1080, 60 fps, 120 BPM.
// A drop of ink becomes a runner; the run crosses 走 RUN (paper), 風 WIND (indigo) and
// 勝 VICTORY (gate, flash, gold leaf, storm), and is spent into one brushstroke: the Swoosh.
// One unbroken journey: worlds change only by an ink-wash front or the flash. See BRIEF.md / TIMING.md.
import { E, seg, clamp, lerp, TAU, rng, layer, cached, createCanvas, Path2D } from '../engine/core.mjs';
import { grain } from '../engine/gfx.mjs';
import { W, H, INK, drawPaper, tooth, brush, brushPath, PROF, blotPath, blot, makeSpatter, drawSpatter, washWipe, frontLR, ripple, rgba, mixHex, hash1, vn, vignette } from './ink.mjs';
import { sprintPose, joints, drawRunner, POSES, mixPose, speedMarks, drawWings } from './runner.mjs';
import { drawSwoosh, swooshAt } from './swoosh.mjs';
import { kanjiBrush, caps } from './kanji.mjs';
import { indigoBG, windField, petals, gale, kumo, cloudDeck, CLOUD_DAY, CLOUD_PINK, CLOUD_STORM, mistBand, skyBG, gateBitmap, GATE, goldLeaf, rays, makeFlakes, flakesBurst, flakesFall, stormBG, bolt, sumiHills, sealBitmap, tag } from './scenery.mjs';

// ---------- the timing sheet (seconds) ----------
export const T = {
  land: 0.25, verm: 0.75, pull: 1.0, go: 1.5, strike0: 1.75, run: 1.75, wash1: 3.0, wind: 3.5, gust: 5.0,
  zin: 5.75, zout: 6.5, rise: 6.75, gate: 7.5, tag: 7.75, tape: 8.5, duo: 8.8334, flash: 8.9167, gold: 9.0,
  wash2: 9.5, vic: 9.58, bolt1: 9.8334, bolt2: 10.3334, whip: 10.6667, bolt3: 11.0834, close: 11.1667,
  wash3: 11.5, stroke: 12.0, strokeEnd: 12.6, col: 12.1, seal: 13.0, jdi: 13.3334, end: 15,
};
const STEP = 0.25, K0 = 1.15, V = 2826 * K0; // ground speed matched to the stance foot

// ---------- small utilities ----------
/** keyframes [[t, v, ease?]]; the ease belongs to the segment that ends on its key */
const kf = (t, keys) => { if (t <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i]; return lerp(v0, v1, (e || E.inOutQuad)((t - t0) / (t1 - t0))); } return keys[keys.length - 1][1]; };
const camApply = (x, c) => { if (!c) return; x.translate(W / 2 + (c.dx || 0), H / 2 + (c.dy || 0)); x.scale(c.k, c.k); if (c.rot) x.rotate(c.rot); x.translate(-c.fx, -c.fy); };
/** draw ink on its own layer, bite it with the paper's tooth, lay it down with a soft bleed */
function inkPass(ctx, key, draw, { mode = 'multiply', toothAmt = 0.5, bleed = 0.5, ox = 0, alpha = 1, shadow = null } = {}) {
  const cw = ctx.canvas.width, ch = ctx.canvas.height, k = cw / W;
  const [c, x] = layer('ink-' + key, cw, ch);
  x.save(); x.scale(k, k); draw(x); x.restore();
  if (toothAmt > 0) tooth(x, toothAmt, ox * k, cw, ch);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (shadow) { // the soft cast shadow the reference gives its hero
    ctx.globalCompositeOperation = shadow.dark ? 'source-over' : 'multiply'; ctx.filter = `${shadow.dark ? 'brightness(0) ' : ''}blur(${Math.max(1, (shadow.blur || 14) * k)}px)`;
    ctx.globalAlpha = alpha * (shadow.alpha || 0.25); ctx.drawImage(c, (shadow.dx || 24) * k, (shadow.dy || 30) * k); ctx.filter = 'none';
  }
  ctx.globalCompositeOperation = mode;
  if (bleed > 0) { ctx.filter = `blur(${Math.max(1, 3 * k)}px)`; ctx.globalAlpha = alpha * bleed; ctx.drawImage(c, 0, 0); ctx.filter = 'none'; }
  ctx.globalAlpha = alpha; ctx.drawImage(c, 0, 0); ctx.restore();
}
const SH_PAPER = { dx: 30, dy: 36, blur: 16, alpha: 0.2 }, SH_DARK = { dx: 26, dy: 32, blur: 15, alpha: 0.34, dark: true };
const fig = (x, pose, px, py, s, o = {}) => { x.save(); x.translate(px, py); x.scale(s, s); if (o.rot) x.rotate(o.rot); const J = joints(pose, { grounded: o.grounded !== false }); if (o.marks) speedMarks(x, J, o.marks); drawRunner(x, J, o); x.restore(); return J; };

// ---------- the run: one clock for the whole film ----------
/** px the world has slid left under the runner */
const scrollAt = (t) => { const r = seg(t, 1.5, 2.1); return t < 2.1 ? V * 0.3 * r * r : V * 0.3 + V * (t - 2.1); };
/** stride phase: near foot lands at whole numbers, far foot at halves; a strike every 0.25 s from 1.75 */
const phaseAt = (t) => 0.5 + (t - T.go) / 0.5;
const XR = (t) => kf(t, [[1.5, 640], [2.4, 860], [3.0, 860], [3.9, 1010], [6.6, 1010], [7.5, 520]]);
const GY = (t) => kf(t, [[6.6, 800], [7.5, 885]]);
const KS = (t) => kf(t, [[6.6, K0], [7.5, 0.9]]);
const SET_UP = { ...POSES.set, lean: 101, legA: { thigh: 50, knee: 76, foot: 42 }, legB: { thigh: 8, knee: 62, foot: 74 } };
const SET_BACK = { ...SET_UP, lean: 104, legA: { thigh: 54, knee: 88, foot: 40 }, legB: { thigh: 14, knee: 74, foot: 70 } };
function runPose(t) {
  if (t < T.go) return mixPose(mixPose(POSES.set, SET_UP, E.inOutQuad(seg(t, 1.24, 1.4))), SET_BACK, E.inOutQuad(seg(t, 1.42, 1.5)));
  const lean = kf(t, [[1.5, 56], [1.75, 44, E.linear], [2.75, 19, E.outCubic], [5.0, 19], [5.7, 26], [6.6, 26], [7.2, 19]]);
  const sp = sprintPose(phaseAt(t), { lean });
  if (t >= 1.84) return sp;
  const drive = mixPose(SET_BACK, POSES.drive, E.outExpo(seg(t, T.go, 1.62)));
  return mixPose(drive, sp, E.inOutCubic(seg(t, 1.6, 1.84)));
}
/** every foot strike: time, world x, screen y */
const STRIKES = (() => { const out = []; for (let n = 0; n < 24; n++) { const tt = T.strike0 + n * STEP; if (tt > 7.3) break; out.push({ n, t: tt, wx: XR(tt) + scrollAt(tt) + 92 * KS(tt), y: GY(tt) }); } return out; })();

// ---------- deterministic particle sets ----------
const SP_LAND = makeSpatter(84, 5, { dMin: 235, dMax: 640, rMax: 13 });
const SP_VERM = makeSpatter(16, 9, { dMin: 46, dMax: 170, rMax: 5 });
const SP_GO = makeSpatter(26, 14, { dMin: 40, dMax: 330, rMax: 8, arc: [Math.PI * 0.95, Math.PI * 1.4] });
const SP_STEP = [0, 1, 2, 3, 4, 5].map((i) => makeSpatter(15, 30 + i, { dMin: 26, dMax: 210, rMax: 6.5, arc: [Math.PI * 1.02, Math.PI * 1.42] }));
const SP_FLICK = makeSpatter(20, 51, { dMin: 26, dMax: 205, rMax: 7, arc: [-0.5, -0.14], bias: 1.5 });
const SP_SEAL = makeSpatter(18, 61, { dMin: 62, dMax: 150, rMax: 4.2, bias: 1.2 });
const FLK_BURST = makeFlakes(210, 3), FLK_FALL = makeFlakes(60, 8);

// =====================================================================================
// 1 · PAPER — the drop, the blot, the sprinter, 走 RUN
// =====================================================================================
const DROP0 = [395, 40], BLOT_C = [735, 592], HEAD0 = [866, 542];
function scenePaper(ctx, t, env) {
  const S = scrollAt(t);
  drawPaper(ctx, S, 4, INK.paper, seg(t, 1.5, 2.1));
  // faint water ring the drop pushed out
  if (t > T.land) { const a = 0.2 * seg(t, T.land, 0.5) * (1 - 0.4 * seg(t, 1.2, 2)); ctx.save(); ctx.translate(-S, 0); ripple(ctx, BLOT_C[0], BLOT_C[1], lerp(250, 395, E.outCubic(seg(t, T.land, 0.8))), { color: '#B9B29A', alpha: a, lw: 3, gaps: 2, seed: 2 }); ripple(ctx, BLOT_C[0], BLOT_C[1], lerp(190, 305, E.outCubic(seg(t, T.land, 0.8))), { color: '#B9B29A', alpha: a * 0.6, lw: 2, gaps: 3, seed: 5 }); ctx.restore(); }
  // the falling drop: seen from above it shrinks toward the sheet; its shadow tightens under it
  if (t < T.land - 0.01) {
    const u = seg(t, -0.02, T.land - 0.015), e = E.inQuad(u), x = lerp(DROP0[0], BLOT_C[0], lerp(u, e, 0.3)), y = lerp(DROP0[1], BLOT_C[1], lerp(u, e, 0.3)), r = lerp(100, 20, Math.pow(u, 0.75));
    ctx.save(); ctx.globalAlpha = 0.34 * u; ctx.fillStyle = '#6E6A5F'; ctx.filter = `blur(${lerp(26, 6, u)}px)`; ctx.beginPath(); ctx.ellipse(BLOT_C[0] + (1 - u) * 60, BLOT_C[1] + (1 - u) * 40, lerp(110, 26, u), lerp(84, 22, u), 0.5, 0, TAU); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(BLOT_C[1] - DROP0[1], BLOT_C[0] - DROP0[0]) - Math.PI / 2);
    const g = ctx.createRadialGradient(-r * 0.25, r * 0.1, r * 0.1, 0, 0, r * 1.5); g.addColorStop(0, '#34323A'); g.addColorStop(1, '#151417'); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, -r * 2.5); ctx.bezierCurveTo(r * 0.35, -r * 1.2, r * 1.05, -r * 0.5, r, r * 0.25); ctx.arc(0, r * 0.25, r, 0, Math.PI); ctx.bezierCurveTo(-r * 1.05, -r * 0.5, -r * 0.35, -r * 1.2, 0, -r * 2.5); ctx.fill();
    ctx.restore();
  }
  inkPass(ctx, 'a', (x) => {
    x.save(); x.translate(-S, 0);
    // --- the blot: lands, blooms, then is drawn out into the figure ---
    if (t >= T.land - 0.02) {
      const pull = E.inOutCubic(seg(t, T.pull, 1.42));
      const r = lerp(0, 138, E.outBack(seg(t, T.land - 0.02, 0.36), 2.2)) + 62 * E.outCubic(seg(t, 0.32, 1.0));
      // dried tide-line the blot leaves behind
      if (pull > 0) { x.save(); x.globalAlpha = 0.2 * pull; x.strokeStyle = INK.wash; x.lineWidth = 2.5; x.stroke(blotPath(BLOT_C[0], BLOT_C[1], 200, { seed: 3 })); x.globalAlpha = 0.045 * pull; x.fillStyle = INK.wash; x.fill(blotPath(BLOT_C[0], BLOT_C[1], 200, { seed: 3 })); x.restore(); }
      if (pull < 1) blot(x, blotPath(BLOT_C[0] + 30 * pull, BLOT_C[1] - 18 * pull, r * Math.pow(1 - pull, 0.8), { seed: 3, sx: 1 + 0.5 * pull, sy: 1 - 0.4 * pull, rot: -0.1 * pull }), { mottle: 0.55, ox: S, fringe: 0.5 + 1.2 * seg(t, 0.36, 1.0) });
      drawSpatter(x, SP_LAND, BLOT_C[0], BLOT_C[1], seg(t, T.land, 0.43), { dry: seg(t, 1.0, 2.2) });
    }
    // --- vermilion: a second, smaller drop lands where the head will be ---
    if (t > 0.58 && t < T.verm) { const u = seg(t, 0.58, T.verm), r = lerp(26, 9, u); x.fillStyle = INK.verm; x.beginPath(); x.ellipse(lerp(690, HEAD0[0], u), lerp(250, HEAD0[1], E.inQuad(u)), r * 0.8, r * 1.5, -0.5, 0, TAU); x.fill(); }
    if (t >= T.verm) {
      const gone = seg(t, 1.2, 1.44), r = (lerp(0, 30, E.outBack(seg(t, T.verm, 0.86), 2)) + 14 * E.outCubic(seg(t, 0.84, 1.1))) * (1 - gone);
      if (r > 0.5) blot(x, blotPath(HEAD0[0], HEAD0[1], r, { seed: 8, lobes: 0.14 }), { color: INK.verm, mottle: 0.15, fringe: 0.8 });
      drawSpatter(x, SP_VERM, HEAD0[0], HEAD0[1], seg(t, T.verm, 0.9), { color: INK.verm, dryColor: '#C98B7C', dry: seg(t, 1.4, 2.4) * 0.7 });
    }
    // --- the gun: ink kicked back off the blocks ---
    if (t >= T.go) drawSpatter(x, SP_GO, 505, 784, seg(t, T.go, 1.72), { dry: seg(t, 2.0, 2.8) });
    // --- each strike: a pressed dab, a fan of spatter thrown back ---
    for (const k of STRIKES) {
      if (t < k.t || k.wx - S < -400 || k.t > 3.4) continue; const a = t - k.t;
      const dab = blotPath(k.wx - 20, k.y + 6, 30 * E.outCubic(seg(a, 0, 0.07)), { seed: 20 + k.n, sx: 2.3, sy: 0.3, lobes: 0.16 });
      x.save(); x.globalAlpha = 1 - 0.45 * seg(a, 0.2, 0.9); x.fillStyle = mixHex(INK.sumi, INK.dried, seg(a, 0.25, 1.0)); x.fill(dab); x.restore();
      drawSpatter(x, SP_STEP[k.n % SP_STEP.length], k.wx - 14, k.y, seg(a, 0, 0.17), { dry: seg(a, 0.3, 1.0) });
    }
    x.restore();
    // --- chapter mark ---
    if (t >= T.run) kanjiBrush(x, '走', 1438, 168, 264, seg(t, T.run, 2.1), { seed: 3, weight: 10.4 });
  }, { ox: S });
  // --- the runner ---
  if (t >= T.pull) inkPass(ctx, 'r', (x) => {
    const build = t < T.go ? seg(t, T.pull, 1.43) : 1;
    fig(x, runPose(t), XR(t), GY(t), KS(t), { t, wind: 0.34 + 0.66 * clamp(seg(t, 1.5, 1.9)), build, seed: 1, speed: t < T.go ? 0.25 : 1, hair: 0.45 + 0.55 * seg(t, 1.5, 1.8), marks: t > 1.62 ? { alpha: 0.42 * seg(t, 1.62, 1.9), t, len: 1, n: 4, color: INK.sumiSoft } : null, dry: 0.3 });
  }, { ox: S, shadow: { ...SH_PAPER, alpha: 0.2 * seg(t, 1.2, 1.6) } });
  if (t > 2.02) caps(ctx, 'RUN', 1570, 500, { color: INK.capRed, size: 40, track: 0.62, p: seg(t, 2.02, 2.3) });
}

// =====================================================================================
// 2 · INDIGO — 風 WIND: wind lines part round the runner; the gale; the close-up
// =====================================================================================
const WIND0 = scrollAt(T.wash1);
function indigoCam(t) {
  const k = kf(t, [[T.zin, 1], [5.93, 2.1, E.inOutCubic], [T.zout, 2.3, E.linear], [6.63, 1, E.inOutCubic]]);
  if (k <= 1.001) return null;
  const u = (k - 1) / 1.1; return { k, fx: lerp(W / 2, XR(t) + 40, clamp(u * 1.25)), fy: lerp(H / 2, 470, clamp(u * 1.25)), dx: 0, dy: 0 };
}
function sceneIndigo(ctx, t, env, yOff = 0) {
  const S = scrollAt(t), cam = indigoCam(t), gust = seg(t, T.gust, 5.6) * (1 - seg(t, 6.75, 7.2));
  const rx = XR(t), ry = GY(t) - 290;
  ctx.save(); camApply(ctx, cam);
  ctx.drawImage(indigoBG(), 0, yOff, W, H);
  windField(ctx, { scroll: (S - WIND0) * 0.2 + 300, t, gust, runner: { x: rx, y: ry + yOff }, yOff });
  petals(ctx, { scroll: (S - WIND0) * 0.34 + gust * 0, t, n: 54, yOff });
  gale(ctx, { t, amt: gust, yOff });
  // each strike rings the surface he runs on
  for (const k of STRIKES) {
    const a = t - k.t; if (a < 0 || a > 0.9 || k.t < T.wash1 - 0.3) continue; const x = k.wx - S - 16;
    for (let j = 0; j < 3; j++) { const aa = a - j * 0.07; if (aa <= 0) continue; ripple(ctx, x, k.y + 8 + yOff, 30 + 210 * E.outCubic(aa / 0.85), { alpha: 0.6 * (1 - aa / 0.85), flat: 0.2, lw: 2.2 - j * 0.4, seed: k.n * 3 + j, gaps: 3 }); }
  }
  ctx.restore();
  inkPass(ctx, 'b', (x) => {
    camApply(x, cam);
    // spray off each strike
    for (const k of STRIKES) { const a = t - k.t; if (a < 0 || a > 0.5 || k.t < T.wash1 - 0.3) continue; drawSpatter(x, SP_STEP[k.n % SP_STEP.length], k.wx - S - 14, k.y + yOff, seg(a, 0, 0.2), { color: INK.gofun, alpha: 1 - seg(a, 0.25, 0.5) }); }
    // the gale breaks white over his head and shoulders and streams off behind: each lick is laid and carried away
    if (gust > 0.3) for (let i = 0; i < 8; i++) { const cyc = 0.26 + 0.12 * hash1(i, 3), ph = t / cyc + hash1(i, 4), f = Math.floor(ph), u = ph - f, h1 = hash1(i, f), h2 = hash1(i, f + 3);
      const sx = rx + 110 + 50 * h1, sy = ry - 200 + i * 42 + yOff, L = 300 + 300 * h2, up = (i < 3 ? -1 : 1) * (26 + 30 * h1);
      brush(x, [[sx, sy], [sx - L * 0.25, sy + up * 0.9], [sx - L * 0.6, sy + up * 1.25], [sx - L, sy + up * 1.05]], { w: 7 + 9 * h2, prof: PROF.leaf, seed: 70 + i + f * 5, color: INK.gofun, alpha: 0.66 * ((gust - 0.3) / 0.7) * Math.sin(Math.PI * u), dry: 0.7, dryFrom: 0.15, a: Math.max(0, u * 1.5 - 0.5), b: Math.min(1, u * 2.4) }); }
    // chapter mark
    if (t >= T.wind && t < 5.3) kanjiBrush(x, '風', 150, 262, 264, seg(t, T.wind, 3.86), { seed: 5, color: INK.cream, weight: 9.6, alpha: 1 - seg(t, 5.05, 5.25), dry: 0.2 });
  }, { mode: 'source-over', toothAmt: 0.3, bleed: 0.35 });
  inkPass(ctx, 'r', (x) => { camApply(x, cam);
    fig(x, runPose(t), rx, GY(t) + yOff, KS(t), { t, ink: INK.gofun, far: '#A9B7CF', hairCol: '#1C1B1E', shade: '#CBD5E4', rough: cam ? clamp((cam.k - 1) / 1.1) : 0, seed: 1, marks: { alpha: 0.45, t, color: '#DCE7F5', len: 1 + gust }, dry: 0.3 + 0.25 * gust, wind: 1 + 0.3 * gust });
  }, { mode: 'source-over', toothAmt: 0.3, bleed: 0.35, shadow: SH_DARK });
  if (t > 3.78 && t < 5.3) caps(ctx, 'WIND', 284, 598, { color: INK.goldSub, size: 40, track: 0.62, p: seg(t, 3.78, 4.06), alpha: 1 - seg(t, 5.05, 5.25) });
}

// =====================================================================================
// 3 · THE RISE AND THE GATE
// =====================================================================================
const riseAt = (t) => 1500 * E.inOutCubic(seg(t, T.rise, T.gate));
const gateU = (t) => seg(t, T.gate, T.tape);
const gateRunner = (t) => { const u = E.outQuad(gateU(t)), v = seg(t, T.tape, 8.9); return { x: lerp(520, 950, u) + 30 * v, gy: lerp(885, 652, Math.pow(u, 1.5)) - 6 * v, k: lerp(0.9, 0.62, Math.pow(u, 1.2)) * (1 - 0.06 * v) }; };
function gateCam(t) { const k = lerp(1, 1.9, E.inCubic(seg(t, 8.42, 8.9))); return k > 1.001 ? { k, fx: lerp(W / 2, GATE.cx, clamp((k - 1) * 2)), fy: lerp(H / 2, 470, clamp((k - 1) * 2)) } : null; }
const MISTS_FAR = [[150, 186, 520, 42, 1], [1330, 168, 450, 38, 2], [1585, 442, 340, 30, 3], [100, 506, 280, 28, 4]];
const MISTS_NEAR = [[-20, 676, 590, 62, 5], [1180, 652, 740, 58, 6], [120, 770, 540, 52, 7], [1290, 800, 500, 46, 8]];
function sceneGate(ctx, t, env, yOff = 0) {
  const cam = gateCam(t), dt = t - T.gate, glow = seg(t, 8.2, 8.72);
  ctx.save(); camApply(ctx, cam); ctx.translate(0, yOff);
  ctx.drawImage(skyBG(), 0, 0);
  for (const [x, y, w, h, s] of MISTS_FAR) mistBand(ctx, x + 12 * dt * (s % 2 ? 1 : -1), y, w, h, { seed: s });
  ctx.drawImage(gateBitmap(), GATE.cx - 600, 0);
  // light gathers in the opening
  if (glow > 0) {
    ctx.save(); ctx.beginPath(); ctx.rect(GATE.openL - 2, GATE.beamY, GATE.openR - GATE.openL + 4, GATE.groundY - GATE.beamY); ctx.clip();
    const g = ctx.createRadialGradient(GATE.cx, 500, 10, GATE.cx, 500, 300); g.addColorStop(0, rgba('#FFFBE2', 0.98 * glow)); g.addColorStop(0.4, rgba('#FFD98A', 0.8 * glow)); g.addColorStop(1, rgba('#F08A3C', 0.0)); ctx.fillStyle = g; ctx.fillRect(GATE.openL - 4, GATE.beamY, 400, 340);
    ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(9px)'; ctx.fillStyle = rgba('#FFF7D0', 0.38 * glow); for (let i = 0; i < 7; i++) { const x = GATE.openL + 30 + i * 50 + 10 * Math.sin(t * 9 + i); ctx.fillRect(x, GATE.beamY, 10 + 8 * hash1(i, 3), 340); }
    ctx.restore();
  }
  // the finishing tape, pillar to pillar
  drawTape(ctx, t);
  for (const [x, y, w, h, s] of MISTS_NEAR) mistBand(ctx, x + 18 * dt * (s % 2 ? 1 : -1), y, w, h, { seed: s });
  ctx.restore();
}
function drawTape(ctx, t) {
  const y = GATE.tapeY, L = GATE.openL - 4, R = GATE.openR + 4, hit = t - T.tape;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const ribbon = (pts) => { ctx.strokeStyle = 'rgba(40,22,16,0.55)'; ctx.lineWidth = 9; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); ctx.strokeStyle = '#FFF8E4'; ctx.lineWidth = 6; ctx.stroke(); };
  if (hit < 0.07) { // whole: a little sag, a tremble; the chest drives it in as he arrives
    const push = hit > 0 ? E.outCubic(hit / 0.07) : 0, pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24, tri = 1 - Math.abs(2 * u - 1); pts.push([lerp(L, R, u), y + 7 * Math.sin(Math.PI * u) + 1.5 * Math.sin(u * 14 + t * 20) - 34 * push * Math.pow(tri, 1.4)]); } ribbon(pts);
  } else { // snapped: two ends whip back to the pillars
    const a = hit - 0.07;
    for (const sgn of [-1, 1]) { const px = sgn < 0 ? L : R, len = 178 * (1 - 0.5 * seg(a, 0, 0.5)), pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12, ang = (sgn < 0 ? 0 : Math.PI) + sgn * (-0.5 + 1.9 * E.outCubic(seg(a, 0, 0.3))) * u + 0.5 * Math.sin(a * 24 - u * 5) * u; pts.push([px + Math.cos(ang) * len * u * 0.95, y + Math.sin(ang) * len * u + 40 * u * u * seg(a, 0.1, 0.5) - 30 * (1 - u) * 0 ]); } ribbon(pts); }
  }
  ctx.restore();
}
/** everything from the climb out of the indigo to the instant before the flash */
function sceneRise(ctx, t, env) {
  const R = riseAt(t), atGate = R >= 1499.5, cam = atGate ? gateCam(t) : null;
  if (R > 420) sceneGate(ctx, t, env, R - 1500);
  if (R < H + 2) { ctx.save(); ctx.beginPath(); ctx.rect(0, R - 190, W, H + 190); ctx.clip(); ctx.fillStyle = '#16294E'; ctx.fillRect(0, R - 190, W, 200); sceneIndigoBack(ctx, t, env, R); ctx.restore(); }
  // the cloud deck between the two worlds; it becomes the cloud sea under the gate
  const cl = cloudDeck(W + 500, 880, { seed: 4, pal: CLOUD_DAY, rows: 3, cw: 660, ch: 300, under: true, key: 'day' });
  const cl2 = cloudDeck(W + 500, 430, { seed: 9, pal: CLOUD_PINK, rows: 1, cw: 760, ch: 330, key: 'pink' });
  const drift = 22 * (t - T.gate);
  ctx.save(); camApply(ctx, cam);
  ctx.drawImage(cl2, -260 + drift * 0.6, R - 1500 + 640);
  ctx.drawImage(cl, -220 - drift, R - 1500 + 715);
  ctx.restore();
  // the runner: white pigment below the deck, sumi above it
  const above = seg(R, 600, 668), g = gateRunner(t), run = t < T.gate ? { x: XR(t), gy: GY(t), k: KS(t) } : g;
  const gold = seg(t, 8.64, 8.76);
  const pose = t < 8.42 ? runPose(t) : mixPose(runPose(t), POSES.tape, E.outCubic(seg(t, 8.42, 8.56)));
  if (above < 1) inkPass(ctx, 'r', (x) => { fig(x, pose, run.x, run.gy, run.k, { t, ink: INK.gofun, far: '#AFBCD2', hairCol: '#1C1B1E', seed: 1, marks: { alpha: 0.4, t, color: '#DCE7F5' } }); }, { mode: 'source-over', toothAmt: 0.3, bleed: 0.35, alpha: 1 - above, shadow: SH_DARK });
  if (above > 0) inkPass(ctx, 'a', (x) => { camApply(x, cam);
    fig(x, pose, run.x, run.gy, run.k, { t, ink: mixHex(INK.sumi, '#F4D873', gold), far: mixHex('#5B5750', '#D9B257', gold), band: mixHex(INK.verm, '#FFE9A0', gold * 0.7), seed: 1 });
  }, { mode: 'source-over', toothAmt: 0.3 * (1 - gold), bleed: 0.25, alpha: above, shadow: { ...SH_PAPER, alpha: 0.3 * (1 - gold), dx: 22 * run.k, dy: 28 * run.k, blur: 10 } });
  // sparks of light round the gate as it wakes
  if (t > 8.36) { ctx.save(); camApply(ctx, cam); const R2 = rng(4); for (let i = 0; i < 9; i++) { const sx = GATE.cx + R2.range(-330, 330), sy = R2.range(120, 600), ph = R2() * TAU, a = Math.max(0, Math.sin((t - 8.36) * 14 + ph)) * seg(t, 8.36, 8.5), s = R2.range(8, 20) * a; if (s < 1) continue; ctx.fillStyle = '#FFFDF0'; ctx.beginPath(); ctx.moveTo(sx, sy - s); ctx.quadraticCurveTo(sx, sy, sx + s, sy); ctx.quadraticCurveTo(sx, sy, sx, sy + s); ctx.quadraticCurveTo(sx, sy, sx - s, sy); ctx.quadraticCurveTo(sx, sy, sx, sy - s); ctx.fill(); }
    // rings of light spinning in the opening
    const ga = seg(t, 8.4, 8.6); if (ga > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = rgba('#FFF4C8', 0.85 * ga); ctx.lineCap = 'round'; for (let i = 0; i < 3; i++) { ctx.lineWidth = 7 - i * 1.5; const a0 = t * (9 + i * 3) + i * 2; ctx.beginPath(); ctx.ellipse(GATE.cx, 500, 96 + i * 34, 84 + i * 28, 0.2, a0, a0 + 2.2 + i * 0.5); ctx.stroke(); } }
    ctx.restore(); }
  // the tag
  if (t >= T.tag && t < 8.62) tag(ctx, 'THE VICTORY GATE', 38, 66, (t - T.tag) / 0.5, { alpha: 1 - seg(t, 8.45, 8.6) });
}
/** the indigo world as it falls away beneath (no camera, no label) */
function sceneIndigoBack(ctx, t, env, yOff) {
  const S = scrollAt(t), gust = seg(t, T.gust, 5.6) * (1 - seg(t, 6.75, 7.2));
  ctx.drawImage(indigoBG(), 0, yOff, W, H);
  windField(ctx, { scroll: (S - WIND0) * 0.2 + 300, t, gust, runner: { x: XR(t), y: GY(t) - 290 }, yOff });
  petals(ctx, { scroll: (S - WIND0) * 0.34, t, n: 54, yOff });
  gale(ctx, { t, amt: gust, yOff });
}

// =====================================================================================
// 4 · FLASH AND GOLD LEAF
// =====================================================================================
function victoryPose(t) { return mixPose(POSES.tape, POSES.leap, E.outCubic(seg(t, 8.92, 9.34))); }
function sceneGold(ctx, t, env) {
  const k = lerp(1.28, 1.0, E.outCubic(seg(t, T.gold - 0.08, T.wash2 + 0.2))), cam = { k, fx: W / 2, fy: H / 2 };
  const leaf = goldLeaf(Math.round(W * 1.34), Math.round(H * 1.34), 176, 3);
  ctx.save(); camApply(ctx, cam);
  ctx.drawImage(leaf, -W * 0.17, -H * 0.17);
  ctx.save(); ctx.filter = 'blur(5px)'; rays(ctx, 960, 470, { rot: (t - 9) * 0.3, a: 1 - 0.45 * seg(t, 9.0, 9.5) }); ctx.restore();
  flakesBurst(ctx, FLK_BURST, 960, 470, t - 8.9, { alpha: 1, size: 1.7 });
  ctx.restore();
  inkPass(ctx, 'a', (x) => { camApply(x, cam);
    fig(x, victoryPose(t), 930, 1010, 1.9, { t, ink: '#4A4230', far: '#6E6444', band: mixHex('#4A4230', INK.verm, seg(t, 9.1, 9.3)), seed: 1, wings: wingsOpen(t), wingCol: '#5A5036', wind: 1.1 });
  }, { mode: 'multiply', toothAmt: 0.35, bleed: 0.5 });
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(960, 470, 0, 960, 470, 700); g.addColorStop(0, rgba('#FFF8D0', 0.5 * (1 - seg(t, 9, 9.5)))); g.addColorStop(1, 'rgba(255,248,208,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
}

// =====================================================================================
// 5 · NAVY STORM — 勝 VICTORY
// =====================================================================================
const panAt = (t) => 2400 * E.inOutCubic(seg(t, T.whip, 11.08)) + 150 * Math.max(0, t - 11.08);
const stormRunner = (t) => ({ x: kf(t, [[9.55, 930], [10.25, 1350], [T.whip, 1360], [11.08, 1010, E.inOutCubic], [T.wash3, 1050], [T.stroke, 196, E.inOutCubic]]), gy: kf(t, [[9.55, 1010], [10.25, 930], [T.wash3, 930], [T.stroke, 688, E.inOutCubic]]), k: kf(t, [[9.55, 1.9], [10.25, 1.5], [T.wash3, 1.5], [T.stroke, 0.8, E.inOutCubic]]) });
const wingsOpen = (t) => E.outBack(seg(t, 9.0, 9.4), 1.3) * (0.92 + 0.08 * Math.sin(t * 5)) * (1 - seg(t, 11.7, T.stroke));
function stormCam(t) { const k = kf(t, [[10.86, 1], [11.12, 1.9, E.inOutCubic], [T.wash3, 2.0, E.linear], [T.stroke, 1, E.outCubic]]); if (k <= 1.001) return null; const u = clamp((k - 1) / 0.9), r = stormRunner(t); return { k, fx: lerp(W / 2, r.x + 80, u), fy: lerp(H / 2, r.gy - 520, u) }; }
function stormPose(t) {
  const slow = sprintPose(0.12 + (t - T.wash2) * 0.42, { lean: 10, power: 1.05 }), fast = sprintPose(phaseAt(t), { lean: 24 });
  let p = mixPose(POSES.leap, { ...slow, air: 46 }, E.inOutQuad(seg(t, 9.6, 10.3)) * 0.8);
  p = mixPose(p, fast, E.inOutQuad(seg(t, 10.6, 10.9)));
  return mixPose(p, { ...POSES.tape, lean: 30 }, E.inOutCubic(seg(t, 11.72, T.stroke)));
}
function goldKanji(ctx, t, x, y, size) {
  const p = seg(t, T.vic, 10.02); if (p <= 0) return;
  const k = ctx.canvas.width / W, S = Math.ceil((size + 120) * k), [gc, gx] = layer('gold-kanji', S, S);
  gx.save(); gx.scale(k, k); kanjiBrush(gx, '勝', 60, 60, size, p, { color: '#fff', seed: 7, weight: 10, dry: 0.1 }); gx.restore();
  gx.globalCompositeOperation = 'source-in'; gx.drawImage(goldLeaf(760, 760, 84, 9, true), 0, 0, S, S);
  ctx.save(); ctx.filter = 'brightness(0) blur(5px)'; ctx.globalAlpha = 0.7; ctx.drawImage(gc, 0, 0, S, S, x - 60 + 4, y - 60 + 7, S / k, S / k); ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.drawImage(gc, 0, 0, S, S, x - 60, y - 60, S / k, S / k); ctx.restore();
}
const STORM_CLOUDS = [[900, 60, 3, 1.0], [-80, 640, 5, 1.15], [1380, 600, 7, 1.0], [2250, 120, 11, 1.1], [2900, 600, 13, 1.0], [3500, 90, 15, 1.2], [4100, 560, 17, 1.0]];
function sceneStorm(ctx, t, env) {
  const P = panAt(t), cam = stormCam(t), r = stormRunner(t);
  ctx.save(); camApply(ctx, cam);
  ctx.drawImage(stormBG(), -30 - P * 0.25, -100);
  for (const [wx, y, sd, sc] of STORM_CLOUDS) { const x = wx - P * 0.62; if (x > W + 100 || x < -1300) continue; const c = kumo(1150, 400, { seed: sd, pal: CLOUD_STORM, n: 13, wisps: 2, key: 'storm' }); ctx.drawImage(c, x, y + 10 * Math.sin(t * 0.8 + sd), 1150 * sc, 400 * sc); }
  bolt(ctx, 1420 - P, -30, 1352 - P, 430, (t - T.bolt1) / 0.3, 3);
  goldKanji(ctx, t, 112 - P, 214, 640);
  bolt(ctx, 262 - P, -30, 338 - P, 590, (t - T.bolt2) / 0.32, 7);
  bolt(ctx, r.x + 330, -260, r.x + 250, 760, (t - 11.2) / 0.26, 11); bolt(ctx, r.x - 380, -200, r.x - 250, 300, (t - 11.36) / 0.22, 13);
  if (t > 9.86 && t < 11) caps(ctx, 'VICTORY', 432 - P, 946, { color: '#D8CFB8', size: 46, track: 0.6, p: seg(t, 9.86, 10.2), weight: 600 });
  flakesBurst(ctx, FLK_BURST, 960 - P * 0.8, 470, t - 8.9, { alpha: 1 - seg(t, 10.2, 11), size: 1.7 });
  flakesFall(ctx, FLK_FALL, t - 9.5, { alpha: seg(t, 9.6, 10.2), n: 46, speed: 120, size: 1.3 });
  ctx.restore();
  for (const tb of [T.bolt1, T.bolt2, 11.2, 11.36]) { const a = t - tb; if (a >= 0 && a < 0.14) fill(ctx, '#AEB8E6', 0.3 * (1 - a / 0.14) * (Math.floor(a * 60) % 3 === 1 ? 0.4 : 1)); }
  inkPass(ctx, 'b', (x) => { camApply(x, cam);
    const rot = -0.1 * seg(t, 10.6, 10.9) * (1 - seg(t, 11.6, T.stroke));
    fig(x, stormPose(t), r.x, r.gy, r.k, { t, ink: INK.gofun, far: '#A9B3D0', hairCol: '#1C1B1E', shade: '#CBD3E6', rough: cam ? clamp((cam.k - 1) / 0.9) : 0.3, seed: 1, wings: wingsOpen(t), wingCol: INK.kanjiGold, wind: 1.1, rot, marks: t > 10.6 ? { alpha: 0.5 * seg(t, 10.6, 10.8), t, color: '#DCE7F5', len: 1.6 } : null });
  }, { mode: 'source-over', toothAmt: 0.25, bleed: 0.4, shadow: { ...SH_DARK, alpha: 0.4 } });
}

// =====================================================================================
// 6 · PAPER — the stroke, the column, the seal
// =====================================================================================
const SW = { cx: 668, cy: 492, w: 1120 };
const strokeP = (t) => { const a = seg(t, T.stroke, 12.2), b = seg(t, 12.2, T.strokeEnd); return 0.19 * E.inOutQuad(a) + 0.81 * (b * b * (2.4 - 1.4 * b)); };
const SEAL = { x: 1728, y: 716, s: 112 };
function sceneCard(ctx, t, env) {
  const cam = stormCam(t), r = stormRunner(t), hold = seg(t, 12.6, 15), push = t > 12.6 ? { k: 1 + 0.03 * E.inOutQuad(hold), fx: W / 2 - 12 * E.inOutQuad(hold), fy: H / 2 } : cam;
  const pan = r.x - 196; // the camera overtakes him: sheet and hills slide with him until he plants
  ctx.save(); camApply(ctx, push); drawPaper(ctx, 400 - pan, 6, INK.paper, Math.sin(Math.PI * seg(t, 11.52, 11.98))); ctx.restore();
  ctx.save(); camApply(ctx, push);
  // sumi hills bloom along the foot of the sheet
  ctx.globalAlpha = E.outCubic(seg(t, 11.58, 12.5)); { const hy = H - 330 + 30 * (1 - E.outCubic(seg(t, 11.58, 12.6))), hx = ((pan % W) + W) % W; ctx.drawImage(sumiHills(), hx, hy); if (hx > 0) ctx.drawImage(sumiHills(), hx - W, hy); }
  ctx.globalAlpha = 1; flakesFall(ctx, FLK_FALL, t - 9.5, { alpha: 0.9 * seg(t, 12.2, 12.8), n: 13, speed: 34, size: 0.95, sway: 26 });
  ctx.restore();
  const p = strokeP(t), gone = seg(t, T.stroke, 12.2);
  inkPass(ctx, 'a', (x) => { camApply(x, push);
    // the runner, in sumi again, runs himself into the brush
    if (gone < 1) { x.save(); x.globalAlpha = 1 - E.inQuad(gone);
      const rot = -0.1 * seg(t, 10.6, 10.9) * (1 - seg(t, 11.6, T.stroke));
      fig(x, stormPose(t), r.x, r.gy, r.k, { t, seed: 1, band: gone > 0 ? null : INK.verm, wings: wingsOpen(t), wingCol: INK.wash, rot, wind: 1.1, hair: 1 - gone, marks: { alpha: 0.5 * (1 - seg(t, 11.7, 11.95)), t, color: INK.sumiSoft, len: 1.6 } });
      x.restore(); }
    // the one stroke
    if (p > 0) { drawSwoosh(x, SW.cx, SW.cy, SW.w, p, { wet: 1 - seg(t, 12.7, 14.2) });
      if (t >= T.strokeEnd - 0.03) { const e = swooshAt(SW.w, 1); x.save(); x.translate(SW.cx + e.x, SW.cy + e.y); drawSpatter(x, SP_FLICK, 0, 0, seg(t, T.strokeEnd - 0.03, 12.78), { dry: seg(t, 13.2, 14.6) * 0.5 }); x.restore(); }
      if (t >= T.stroke) { const e = swooshAt(SW.w, 0.1); drawSpatter(x, SP_GO, SW.cx + e.x + 40, SW.cy + e.y + 90, seg(t, T.stroke + 0.04, 12.24), { scale: 0.7, dry: seg(t, 13, 14.5) * 0.5 }); } }
    // the column, top to bottom
    kanjiBrush(x, '勝', 1470, 96, 176, seg(t, T.col, 12.55), { seed: 11, weight: 8.4, dry: 0.6 });
    kanjiBrush(x, '利', 1470, 290, 176, seg(t, 12.5, 12.9), { seed: 12, weight: 9.2, dry: 0.6 });
  }, { ox: 400 - pan, toothAmt: 0.55 });
  // the headband leaves him and crosses the sheet to become the seal
  ctx.save(); camApply(ctx, push);
  if (t >= T.stroke && t < T.seal) {
    const u = seg(t, T.stroke, T.seal - 0.02), e = E.inOutCubic(u), hx = lerp(290, SEAL.x, e), hy = lerp(310, SEAL.y, e) - 230 * Math.sin(Math.PI * e) * (1 - 0.2 * e), sc = lerp(0.8, 0.5, e);
    inkPass(ctx, 'c', (x) => { camApply(x, push); for (let k = 0; k < 2; k++) { const pts = []; const L = (k ? 150 : 200) * sc, dir = Math.atan2(-Math.cos(Math.PI * e) * 0.6, -1); for (let i = 0; i <= 7; i++) { const v = i / 7; pts.push([hx + Math.cos(dir) * L * v, hy + Math.sin(dir) * L * v + Math.sin(t * 15 - v * 5.6 + k * 1.9) * (4 + 16 * v) * sc + (k ? 10 : -6) * v]); } brush(x, pts, { w: (k ? 10 : 13) * sc * 1.1, prof: (s) => (0.5 + 0.5 * Math.sin(Math.PI * Math.pow(s, 0.55))) * (1 - 0.5 * s), seed: 62 + k, color: INK.verm, dry: 0.6, dryFrom: 0.5, hairs: 2, capLen: 0.4 }); } }, { toothAmt: 0.4, bleed: 0.4 });
  }
  if (t >= T.seal - 0.02) {
    const a = t - T.seal + 0.02, s = lerp(1.55, 1, E.outExpo(seg(a, 0, 0.1))), sb = sealBitmap(SEAL.s);
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.translate(SEAL.x, SEAL.y); ctx.rotate(lerp(0.2, -0.045, E.outExpo(seg(a, 0, 0.1)))); ctx.scale(s, s); ctx.globalAlpha = seg(a, 0, 0.035); ctx.drawImage(sb, -sb.width / 2, -sb.height / 2); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = INK.seal; for (const d of SP_SEAL) { const q = E.outCubic(clamp((seg(a, 0.02, 0.2) - d.j * 0.25) / 0.75)); if (q <= 0) continue; ctx.beginPath(); ctx.arc(SEAL.x + Math.cos(d.a) * d.d * q, SEAL.y + Math.sin(d.a) * d.d * q, d.r * (0.6 + 0.4 * q), 0, TAU); ctx.fill(); } ctx.restore();
  }
  ctx.restore();
  ctx.save(); camApply(ctx, push);
  if (t > 12.95) caps(ctx, 'NIKE  ·  GODDESS OF VICTORY', 1558, 540, { color: INK.capRed, size: 27, track: 0.17, p: seg(t, 12.95, 13.3), weight: 600 });
  if (t > T.jdi) caps(ctx, 'JUST DO IT.', 1478, 734, { color: INK.sumi, size: 45, track: 0.2, p: seg(t, T.jdi, 13.7), weight: 700 });
  ctx.restore();
}

// =====================================================================================
// the film
// =====================================================================================
function duotone(ctx) { // gold and black, as on the frames before the reference's flash
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = '#3A3A3A'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#585858'; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#F0D277'; ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
const fill = (ctx, c, a) => { if (a <= 0) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(a); ctx.fillStyle = c; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); };

function draw(ctx, t, env) {
  if (t < 2.92) scenePaper(ctx, t, env);
  else if (t < 3.17) { scenePaper(ctx, t, env); washWipe(ctx, env, XR(t) + 30, GY(t) - 270, 1500 * Math.pow(seg(t, 2.92, 3.16), 1.55) + 10, (x) => sceneIndigo(x, t, env), { seed: 3, rim: '#0C1630', rimW: 60, spikes: 0.3 }); }
  else if (t < 6.7) sceneIndigo(ctx, t, env);
  else if (t < T.duo) sceneRise(ctx, t, env);
  else if (t < T.flash) { sceneRise(ctx, t, env); duotone(ctx); }
  else if (t < 8.949) fill(ctx, '#FFFBE4', 1);
  else if (t < 9.45) { sceneGold(ctx, t, env); fill(ctx, '#FFFBE4', 1 - E.outCubic(seg(t, 8.95, 9.16))); }
  else if (t < 9.7) { sceneGold(ctx, t, env); washWipe(ctx, env, 960, 520, 1500 * Math.pow(seg(t, 9.45, 9.69), 1.5) + 10, (x) => sceneStorm(x, t, env), { seed: 5, rim: '#05060C', rimW: 64, spikes: 0.3 }); }
  else if (t < T.wash3) { sceneStorm(ctx, t, env); fill(ctx, '#C6CAD8', 0.86 * (t >= T.bolt3 ? 1 - seg(t, T.bolt3 + 0.034, T.bolt3 + 0.16) : 0)); }
  else if (t < 11.84) { sceneStorm(ctx, t, env); washWipe(ctx, env, 0, 0, 0, (x) => sceneCard(x, t, env), { rim: '#07080F', rimW: 54, front: frontLR(lerp(-260, W + 420, E.inOutQuad(seg(t, T.wash3, 11.83))), 7) }); }
  else sceneCard(ctx, t, env);
  grain(ctx, env, { amount: 0.04, tooth: 0.025 });
}
export default {
  width: W, height: H, fps: 60, duration: 15, draw,
  /** shutter samples: only the whips and the falling drop are blurred */
  blur(t) { return t < 0.24 ? 6 : (t > 5.74 && t < 5.96) || (t > 6.48 && t < 6.66) || (t > 10.64 && t < 11.1) ? 14 : 1; },
};
