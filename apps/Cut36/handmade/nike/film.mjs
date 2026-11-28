// handmade/nike/film.mjs — NIKE / hyper motion graphics, 13 cuts in 15 s at 120 BPM.
// Structure, palette and graphic language follow the saved reference cut for cut; the subject is Nike.
// v2: after the art director's first review (handmade/out/ad-review-v1.md): the frame is filled, hits are hard
// colour swaps instead of white veils, the hero beat is staged, and the character is rebuilt.
import { E, seg, clamp, lerp, TAU, rng, shake, runCuts, createCanvas, cached, Path2D } from '../engine/core.mjs';
import { PAL, FONT, type, layout, capMetrics, ringType, bg, checker, halftone, barcode, micro, brackets, cross, grain, flash, rgbSplit, swoosh } from '../engine/gfx.mjs';
import { drawSide, walkPose, runPose, POSES, mixPose, drawSneaker } from './character.mjs';
import { drawBust, drawFront, drawSole } from './figures.mjs';

const W = 1920, H = 1080;
const WORD = 'NIKE';
export const CUTS_AT = [0, 1.0, 2.0, 3.1, 4.0, 5.1, 6.0, 7.0, 8.0, 9.0, 10.1, 11.1, 13.0];
const FR = 1 / 60;
/** every sync time the score needs, in absolute seconds; the cut functions read the same numbers */
export const TIMING = {
  cuts: CUTS_AT,
  c1: { letters: [0.0, 0.1, 0.2, 0.3], stamp: [0.36, 0.41, 0.46], pull: 0.86 },
  c2: { punch: 1.15, glance: [1.30, 1.47], shatter: 1.57 },
  c3: { steps: [2.19, 2.43], crouch: 2.40, slide: 2.50, whip: 2.90 },
  c4: { panels: [3.10, 3.15, 3.20], pops: [3.20, 3.25, 3.30] },
  c5: { snap: [4.60, 4.74], hit: 4.74 },
  c6: { slash: 5.12, impact: 5.30, load: 5.72, launch: 5.80 },
  c7: { words: [6.0, 6.5], strobe: 0.105 },
  c8: { swaps: Array.from({ length: 12 }, (_, i) => +(7 + i / 12).toFixed(4)), words: [7.0, 7.1667, 7.5], step: 7.667 },
  c9: { lock: 8.5 },
  c10: { bursts: [9.0, 9.2, 9.4, 9.6], thrust: 9.55, wipe: [9.84, 10.1] },
  c11: { slams: [10.10, 10.145, 10.19, 10.235], swaps: [10.267, 10.434, 10.601, 10.768, 10.935] },
  c12: { steps: [11.21, 11.40], wave: 11.48, rings: [11.48, 11.563, 11.647, 11.73, 11.813], white: [12.70, 12.95] },
  c13: { card: 13.0, ghost: 13.32, bar: 13.64, sweep: [13.92, 14.34], checker: [14.40, 14.55], lockup: 14.55 },
};

// ---------- small helpers ----------
const on2 = (t) => Math.floor(t * 30 + 1e-6) / 30;       // step on twos: 30 poses a second under a 60 fps camera
const side = (ctx, pose, x, y, s, o = {}) => { ctx.save(); ctx.translate(x, y); ctx.scale(o.flip ? -s : s, s); drawSide(ctx, pose, { px: s, ...o }); ctx.restore(); };
const front = (ctx, x, y, s, o = {}) => { ctx.save(); ctx.translate(x, y); ctx.scale(s * (o.sx ?? 1), s); drawFront(ctx, { px: s, ...o }); ctx.restore(); };
const bust = (ctx, x, y, s, o = {}) => { ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.scale(s, s); drawBust(ctx, { px: s, ...o }); ctx.restore(); };
const cam = (ctx, cx, cy, k, dx = 0, dy = 0, rot = 0) => { ctx.translate(cx + dx, cy + dy); ctx.rotate(rot); ctx.scale(k, k); ctx.translate(-cx, -cy); };
const sumShake = (t, hits, amp = 16, dur = 0.2) => hits.reduce((a, h, i) => { const s = shake(t, h, amp, dur, i + 1); return [a[0] + s[0], a[1] + s[1]]; }, [0, 0]);
/** an impact frame: the picture goes to its negative for two frames, at full density */
const negative = (ctx, env, lt, at) => { if (lt < at || lt >= at + 2 * FR) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); };
/** pink print dust: a solid splat core under a halftone puff, p 0..1 */
function dust(ctx, x, y, p, { r = 120, color = PAL.pink, dir = -1, core = true } = {}) {
  if (p <= 0 || p >= 1) return;
  const R = r * E.outCubic(p), a = 1 - E.inQuad(p);
  if (core && p < 0.5) { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x + dir * R * 0.3, y - R * 0.08, R * 0.5 * (1 - p * 1.6), R * 0.14 * (1 - p * 1.6), 0, 0, TAU); ctx.fill(); }
  ctx.save(); ctx.beginPath(); ctx.ellipse(x + dir * R * 0.5, y - R * 0.22, R, R * 0.36, 0, 0, TAU); ctx.clip();
  halftone(ctx, { x: x - R * 1.6, y: y - R, w: R * 3.2, h: R * 1.4, color, pitch: 12, ang: Math.PI / 2, r0: 0.05, r1: 0.52 * a, d0: y - R * 0.7, d1: y, rot: 0.5 });
  ctx.restore();
}
/** a held pose still breathes: weight shift, hem, strings and hair keep moving a little */
const alive = (pose, t, k = 0, amt = 1) => ({ ...pose, hip: [pose.hip[0], pose.hip[1] + 3.5 * amt * Math.sin(2.3 * t + k)], lean: pose.lean + 0.012 * amt * Math.sin(1.7 * t + k), head: (pose.head || 0) + 0.02 * amt * Math.sin(2.1 * t + k + 1),
  armNear: { up: pose.armNear.up + 0.035 * amt * Math.sin(2.6 * t + k), bend: pose.armNear.bend }, armFar: { up: pose.armFar.up - 0.03 * amt * Math.sin(2.6 * t + k), bend: pose.armFar.bend },
  sec: { hem: (pose.sec?.hem || 0) + 6 * amt * Math.sin(3.1 * t + k), hood: (pose.sec?.hood || 0) + 4 * amt * Math.sin(2.7 * t + k + 0.6), str: (pose.sec?.str || 0) + 0.1 * amt * Math.sin(3.4 * t + k + 0.3), hair: (pose.sec?.hair || 0) + 3 * amt * Math.sin(3 * t + k + 0.9) } });
const frameLines = (ctx, col = PAL.black) => { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.strokeRect(30, 30, W - 60, H - 60); };

// display type: the wide black face, condensed a little so four letters can stand 570 px tall
const CAP = 570, HS = 0.87, TRK = -0.02;
const sizeFor = (ctx, cap, family = FONT.black) => cached(`size:${family}:${cap}`, () => cap / (capMetrics(ctx, 1000, family).cap / 1000));
/** the hero word; each(g,i) as in type(). returns per-letter centres in screen x */
function hero(ctx, word, cx, base, { cap = CAP, fill = PAL.black, each, hs = HS, family = FONT.black, tracking = TRK, stroke, lw } = {}) {
  return type(ctx, word, cx, base, { size: sizeFor(ctx, cap, family), family, align: 'center', tracking, fill, each, hs, stroke, lw });
}
const heroLayout = (ctx, word, cx, { cap = CAP, hs = HS, family = FONT.black, tracking = TRK } = {}) => cached(`hl:${word}:${cx}:${cap}:${hs}:${family}`, () => { const L = layout(ctx, word, sizeFor(ctx, cap, family), family, tracking); return L.glyphs.map((g) => ({ x: cx + (g.x - L.width / 2) * hs, w: g.w * hs, c: cx + (g.x + g.w / 2 - L.width / 2) * hs })); });

/** dry-brush ring: streaks that run along the stroke, cached as a bitmap */
function brushRing(r, thick, color, seed = 3) {
  return cached(`brush:${r}:${thick}:${color}:${seed}`, () => {
    const S = Math.ceil((r + thick) * 2 + 12); const cv = createCanvas(S, S); const x = cv.getContext('2d'); const R = rng(seed);
    x.translate(S / 2, S / 2); x.strokeStyle = color; x.lineCap = 'butt';
    const n = Math.round(thick * 5.5);
    for (let i = 0; i < n; i++) { const rr = r + R.range(-thick / 2, thick / 2); const edge = 1 - Math.abs(rr - r) / (thick / 2); const a0 = R() * TAU; const len = R.range(0.5, 3.6) * (0.4 + edge); x.globalAlpha = R.range(0.5, 1); x.lineWidth = R.range(1.2, 5.5); x.beginPath(); x.arc(0, 0, rr, a0, a0 + len); x.stroke(); }
    x.globalAlpha = 1; x.lineWidth = thick * 0.5; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke();   // a solid core so it reads as one stroke
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n * 0.5; i++) { const rr = r + R.range(-thick / 2, thick / 2); const a0 = R() * TAU; x.lineWidth = R.range(0.8, 2.6); x.globalAlpha = R.range(0.5, 1); x.beginPath(); x.arc(0, 0, rr, a0, a0 + R.range(0.1, 0.9)); x.stroke(); }
    return cv;
  });
}
const drawRing = (ctx, cx, cy, r, thick, color, seed, rot = 0) => { const c = brushRing(r, thick, color, seed); ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore(); };

/** shards that point where they fly: {a, d, s, col, delay(frames)} */
function makeDarts(n, seed, colors, { rMin = 300, rMax = 1300, sMin = 220, sMax = 620 } = {}) {
  const R = rng(seed);
  return Array.from({ length: n }, (_, i) => { const d = R.range(rMin, rMax); return { a: (i / n) * TAU + R.range(-0.16, 0.16), d, s: R.range(sMin, sMax), w: R.range(0.26, 0.44), skew: R.range(-0.25, 0.25), col: colors[i % colors.length], delay: Math.round((d - rMin) / (rMax - rMin) * 3) }; });
}
function drawDarts(ctx, darts, cx, cy, t, t0, { dur = 0.45, rim = PAL.cream, start = 0.18, alpha = 1, scale = 1 } = {}) {
  for (const s of darts) {
    const p = E.outExpo(seg(on2(t) - t0 - s.delay * FR, 0, dur)); if (t < t0 + s.delay * FR) continue;
    const d = s.d * (start + (1 - start) * p);
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(cx + Math.cos(s.a) * d, cy + Math.sin(s.a) * d); ctx.rotate(s.a + s.skew * (1 - p)); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.moveTo(s.s * 0.6, 0); ctx.lineTo(-s.s * 0.4, s.s * s.w); ctx.lineTo(-s.s * 0.4, -s.s * s.w * 0.8); ctx.closePath();
    if (rim) { ctx.strokeStyle = rim; ctx.lineWidth = 12; ctx.lineJoin = 'miter'; ctx.stroke(); }
    ctx.fillStyle = s.col; ctx.fill(); ctx.restore();
  }
}

// ---------- CUT 01 · the word is there on frame one ----------
const C1 = { base: 830, cx: 960, stamp: [1408, 520] };
function wordCard(ctx, lt, { settled = false } = {}) {
  bg(ctx, { width: W, height: H }, PAL.cream);
  const hits = TIMING.c1.letters; const G = heroLayout(ctx, WORD, C1.cx);
  if (!settled) {
    // a slab of checker under the first letter for the first twelve frames; two pink bars cross
    if (lt < 12 * FR) checker(ctx, 40, 150, 756, 756, 126, PAL.teal, null);
    for (const [y, t0, d] of [[130, 0.03, 1], [900, 0.08, -1]]) { const p = seg(lt, t0, t0 + 0.24); if (p > 0 && p < 1) { const head = lerp(-1000, W + 1000, E.inOutCubic(p)); ctx.fillStyle = PAL.pink; ctx.fillRect(d > 0 ? head - 1000 : W - head, y, 1000, 90); } }
  }
  hero(ctx, WORD, C1.cx, C1.base, { each: (g, i) => {
    if (settled) return {};
    const f = (lt - hits[i]) * 60; if (f < 0) return { skip: true };
    // each landing shoves the letters already down, one frame later per letter of distance
    let dx = 0; for (let j = i + 1; j < hits.length; j++) { const fj = (lt - hits[j]) * 60 - (j - i - 1); if (fj >= 0 && fj < 7) dx -= 14 * (1 - E.outCubic(fj / 7)); }
    const s = f < 3 ? lerp(1.12, 1, f / 3) : 1; const sy = f < 3 ? 1 : f < 5 ? 0.9 : f < 8 ? lerp(1.03, 1, (f - 5) / 3) : 1;
    return { dx, sx: s * (1 + (1 - sy) * 0.6), sy: s * sy, rot: f < 3 ? lerp([-0.05, 0.05, -0.04, 0.05][i], 0, f / 3) : 0, fill: f < 3 ? PAL.pink : PAL.black };
  } });
  const tk = settled || lt > 0.3;
  if (tk) { brackets(ctx, 64, 56, 170, 50, 12, PAL.black, 2.5); micro(ctx, 'NK—01 / AIR', 78, 89, { size: 17 }); micro(ctx, 'EST. 1972 · BEAVERTON', W - 70, H - 60, { size: 17, align: 'right' }); cross(ctx, W - 120, 96, 12); cross(ctx, 120, H - 96, 12); }
  // the stamp: dry-brush ring and mark, flickers on over the K|E join
  const [s0, s1, s2] = TIMING.c1.stamp;
  const on = settled || (lt >= s0 && lt < s0 + 2 * FR) || (lt >= s1 && lt < s1 + 2 * FR) || lt >= s2;
  if (on) { const pop = settled ? 1 : lerp(1.3, 1, E.outExpo(seg(lt, s2, s2 + 0.12))); ctx.save(); ctx.translate(C1.stamp[0], C1.stamp[1]); ctx.scale(pop, pop); drawRing(ctx, 0, 0, 150, 44, '#D9500F', 3, settled ? 0.3 : (lt - s2) * 0.7); swoosh(ctx, 2, 0, 190, { fill: '#D9500F' }); ctx.restore(); }
  void G;
}
function cut1(ctx, lt, env) {
  const sh = sumShake(lt, TIMING.c1.letters, 16, 0.12);
  const pull = (1 + 0.025 * seg(lt, 0.46, 0.86)) * (1 - 0.05 * E.inOutQuad(seg(lt, 0.86, 1.0)));
  ctx.save(); cam(ctx, C1.stamp[0], C1.stamp[1], pull, sh[0], sh[1]);
  wordCard(ctx, lt);
  ctx.restore();
}

// ---------- CUT 02 · through the stamp: the glance, then it breaks ----------
const SH2 = makeDarts(26, 21, [PAL.pink, PAL.teal, PAL.pink, PAL.teal, PAL.orange, PAL.pink, PAL.teal, PAL.black], { rMin: 420, rMax: 1250 });
function cut2(ctx, lt, env) {
  if (lt < 0.15) { // punch through the stamp
    const k = lerp(0.975, 11, E.inExpo(seg(lt, 0, 0.15)));
    ctx.save(); cam(ctx, C1.stamp[0], C1.stamp[1], k); wordCard(ctx, 1, { settled: true }); ctx.restore();
    return;
  }
  const T = 0.57; const settle = lerp(1.2, 1, E.outExpo(seg(lt, 0.15, 0.4)));
  const sh = sumShake(lt, [0.15, T], 20, 0.2);
  ctx.save(); cam(ctx, 960, 540, settle * (1 + 0.03 * seg(lt, 0.4, 1)), sh[0], sh[1]);
  bg(ctx, env, PAL.cream);
  // what is left of the giant letters, outside the stamp
  ctx.fillStyle = PAL.black; ctx.fillRect(-80, -80, 300, 520); ctx.fillRect(1700, 560, 320, 620); ctx.fillRect(-80, 820, 230, 340);
  const R = 800, TH = 150;
  ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.arc(960, 540, R + 40, 0, TAU); ctx.fill();
  if (lt >= T) drawDarts(ctx, SH2, 960, 560, lt, T, { dur: 0.42 });
  const look = lerp(-0.85, 0.9, E.inOutCubic(seg(lt, 0.3, 0.47)));
  bust(ctx, 990, 590 + 12 * seg(lt, 0.15, 1), 1.42 * (1 + 0.06 * E.outQuad(seg(lt, 0.15, 1))), { look, blink: E.bump(seg(lt, 0.22, 0.3)), wind: 0.3 + 0.7 * seg(lt, T, T + 0.1), rot: 0.02 * Math.sin((lt - 0.15) * 3.2), smirk: seg(lt, 0.48, 0.56) });
  // the ring: whole until the hit, then it leaves as seven pieces, still at full density
  const ring = brushRing(R, TH, '#D9500F', 5);
  if (lt < T) { ctx.save(); ctx.translate(960, 540); ctx.rotate(0.2 + lt * 0.12); ctx.drawImage(ring, -ring.width / 2, -ring.height / 2); ctx.restore(); }
  else { const p = E.outExpo(seg(on2(lt) - T, 0, 0.4)); const N = 7; const Rr = rng(9);
    for (let k = 0; k < N; k++) { const a0 = (k / N) * TAU + 0.2, a1 = ((k + 1) / N) * TAU + 0.2, am = (a0 + a1) / 2; const fly = Rr.range(500, 1100) * p, spin = Rr.range(-0.5, 0.5) * p;
      ctx.save(); ctx.translate(960 + Math.cos(am) * fly, 540 + Math.sin(am) * fly); ctx.translate(Math.cos(am) * R, Math.sin(am) * R); ctx.rotate(spin); ctx.translate(-Math.cos(am) * R, -Math.sin(am) * R);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R + TH, a0, a1); ctx.closePath(); ctx.clip(); ctx.rotate(0.2 + T * 0.12); ctx.drawImage(ring, -ring.width / 2, -ring.height / 2); ctx.restore(); } }
  ctx.restore();
  if (lt >= T - FR && lt < T + 3 * FR) { const snap = (env.__snap ||= createCanvas(ctx.canvas.width, ctx.canvas.height)); rgbSplit(ctx, env, snap, 30 * (1 - seg(lt, T - FR, T + 3 * FR))); }
}

// ---------- CUT 03 · black field: walk in, crouch on the move, power-slide through the letters ----------
const SLIDE_A = POSES.slide;
const SLIDE_B = { ...POSES.slide, hip: [-40, -300], lean: -0.2, near: { ankle: [420, -68], foot: -0.4 }, far: { ankle: [-260, -70], foot: 0.7 }, armNear: { up: -0.8, bend: 0.6 }, armFar: { up: 1.0, bend: 0.7 }, head: 0.1, sec: { hem: 4, hood: 0, str: 0.2, hair: 2 } };
const CROUCH_GO = { ...POSES.crouch, armNear: { up: -1.2, bend: 0.6 }, armFar: { up: -0.9, bend: 0.7 } };
const CHUNKS3 = (() => { const R = rng(41); return Array.from({ length: 14 }, (_, i) => ({ x: 330 + i * 92 + R.range(-20, 20), w: R.range(90, 150), h: R.range(60, 110), s: R.range(90, 220), vx: -R.range(260, 900), vy: -R.range(700, 1500), spin: R.range(-9, 9), n: R.int(3, 5), seed: i + 1 })); })();
function cut3(ctx, lt, env) {
  const base = 860, ground = 866, s = 0.68; const tq = on2(lt);
  // where the runner is: walking, then crouching without stopping, then the slide
  const slideU = (t) => { const u = clamp((t - 0.5) / 0.4); const v = u < 0.125 ? (u * u) / 0.25 : u - 0.0625; return E.outQuad(v / 0.9375); };
  const xAt = (t) => (t < 0.4 ? lerp(-150, 420, t / 0.4) : t < 0.5 ? lerp(420, 520, (t - 0.4) / 0.1) : t < 0.9 ? lerp(520, 1500, slideU(t)) : 1500 + (t - 0.9) * 1500);
  const x = xAt(tq);
  let pose;
  if (tq < 0.4) pose = walkPose(0.1 + tq * 2.1, { stride: 600, arm: 0.8 });
  else if (tq < 0.5) pose = mixPose(walkPose(0.1 + 0.4 * 2.1, { stride: 600 }), CROUCH_GO, E.outCubic(seg(tq, 0.4, 0.5)));
  else pose = mixPose(mixPose(CROUCH_GO, SLIDE_A, E.outBack(seg(tq, 0.5, 0.62), 1.3)), SLIDE_B, E.inOutQuad(seg(tq, 0.62, 0.92)));
  const whip = E.inCubic(seg(lt, 0.9, 1.1));
  const sh = sumShake(lt, [0.5], 16, 0.18);
  const G = heroLayout(ctx, WORD, 960);
  const pass = (ox, alpha) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(-whip * 2600 + ox + sh[0], sh[1]);
    hero(ctx, WORD, 960, base, { fill: PAL.cream, each: (g, i) => { const d = (x - G[i].c) / 260; const k = lt > 0.5 ? Math.exp(-d * d) : 0; return { dy: -22 * k, rot: 0.025 * k * (i % 2 ? 1 : -1) }; } });
    if (lt > 0.5) {
      // pink print laid along the baseline behind him
      ctx.save(); ctx.beginPath(); ctx.rect(G[0].x - 40, base - 70, Math.max(0, x - G[0].x + 40), 84); ctx.clip();
      halftone(ctx, { x: G[0].x - 40, y: base - 70, w: 1900, h: 84, color: PAL.pink, pitch: 11, ang: Math.PI / 2, r0: 0.08, r1: 0.5, d0: base - 70, d1: base + 4 }); ctx.restore();
      // bites torn out of the letter feet, and the pieces
      for (const c of CHUNKS3) { const tb = 0.5 + 0.4 * clamp((c.x - 520) / 980); const born = Math.min(0.9, Math.max(0.5, tb)); if (xAt(lt) < c.x || lt < born) continue; const age = on2(lt) - born;
        ctx.fillStyle = PAL.black; const R = rng(c.seed); ctx.beginPath(); ctx.moveTo(c.x - c.w / 2, base + 6); for (let k = 0; k <= c.n; k++) ctx.lineTo(c.x - c.w / 2 + (k / c.n) * c.w, base - c.h * R.range(0.45, 1)); ctx.lineTo(c.x + c.w / 2, base + 6); ctx.closePath(); ctx.fill();
        if (age >= 0 && age < 0.6) { const px = c.x + c.vx * age, py = base - 30 + c.vy * age + 2800 * age * age; ctx.save(); ctx.translate(px, py); ctx.rotate(c.spin * age); ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.moveTo(-c.s / 2, c.s * 0.3); ctx.lineTo(-c.s * 0.2, -c.s * 0.4); ctx.lineTo(c.s * 0.5, -c.s * 0.2); ctx.lineTo(c.s * 0.3, c.s * 0.36); ctx.closePath(); ctx.fill(); ctx.restore(); } }
      // small chips
      const R2 = rng(8); ctx.fillStyle = PAL.cream;
      for (let i = 0; i < 22; i++) { const born = 0.5 + R2() * 0.4; const age = on2(lt) - born; const bx = xAt(born); const vx = -R2.range(200, 900), vy = -R2.range(300, 900); const sz = R2.range(8, 30); if (age < 0 || age > 0.45) continue; ctx.save(); ctx.translate(bx + vx * age, ground - 20 + vy * age + 2600 * age * age); ctx.rotate(age * R2.range(-14, 14)); ctx.fillRect(-sz / 2, -sz / 2, sz, sz * R2.range(0.4, 1)); ctx.restore(); }
      // speed lines: short-lived, re-seeded every four frames, only behind him
      const blk = Math.floor(lt * 15); const R3 = rng(100 + blk); const lp = (lt * 15) % 1; ctx.strokeStyle = PAL.cream; ctx.lineCap = 'butt';
      for (let i = 0; i < 12; i++) { const yy = ground - R3.range(60, 620), L = R3.range(180, 640), x0 = x - R3.range(160, 900) - lp * 120; ctx.lineWidth = R3.range(2, 8); ctx.globalAlpha = alpha * (1 - seg(lt, 0.84, 0.92)); ctx.beginPath(); ctx.moveTo(x0 - L, yy); ctx.lineTo(x0, yy); ctx.stroke(); }
      ctx.globalAlpha = alpha;
      for (let k = 0; k < 5; k++) dust(ctx, xAt(0.52 + k * 0.07) - 60, ground + 6, seg(lt, 0.52 + k * 0.07, 0.52 + k * 0.07 + 0.36), { r: 150, dir: -1 });
    }
    side(ctx, pose, x, ground, s);
    ctx.restore();
  };
  bg(ctx, env, PAL.black);
  if (whip > 0.02) { for (let k = 4; k >= 1; k--) pass(k * whip * 190, 0.22); }
  pass(0, 1);
}

// ---------- CUT 04 · triptych: three freezes, the line running in the gutters ----------
function cut4(ctx, lt, env) {
  bg(ctx, env, PAL.black);
  ctx.save(); cam(ctx, 960, 620, 1 + 0.04 * seg(lt, 0.2, 0.9));
  const cols = [PAL.cream, PAL.teal, PAL.pink];
  const size = 168; const cap = cached('c4cap', () => capMetrics(ctx, 168, FONT.black).cap); const tq = on2(lt);
  const poses = [walkPose(0.02 + tq * 0.5, { stride: 600 }), alive(POSES.armUp, tq, 0.4, 1.4), alive(POSES.pocket, tq, 2.1, 1.4)];
  for (let i = 0; i < 3; i++) {
    const t0 = i * 0.05; const p = E.outExpo(seg(lt, t0, t0 + 0.2)); const dirY = i % 2 ? 1 : -1;
    ctx.save(); ctx.translate(0, dirY * (1 - p) * H); ctx.beginPath(); ctx.rect(i * 640, 0, 640, H); ctx.clip(); ctx.fillStyle = cols[i]; ctx.fillRect(i * 640, 0, 640, H); ctx.restore();
  }
  for (const [gx, dir] of [[640, -1], [1280, 1]]) {
    const p = E.outExpo(seg(lt, 0.1, 0.3)); if (p <= 0) continue;
    ctx.save(); ctx.beginPath(); ctx.rect(gx - cap - 22, 0, cap + 22, H); ctx.clip();
    ctx.translate(gx - 14, 0); ctx.rotate(-Math.PI / 2);
    const str = 'JUST DO IT  '; const L = cached('c4L', () => layout(ctx, str, size, FONT.black, 0).width + size * 0.2);
    const off = ((lt * 520 * dir) % L + L) % L;
    for (let k = -3; k < 3; k++) type(ctx, str, -H + k * L + off - 200, 0, { size, fill: PAL.black });
    ctx.restore();
  }
  for (let i = 0; i < 3; i++) {
    const t0 = 0.1 + i * 0.05; const p = seg(lt, t0, t0 + 0.14); if (p <= 0) continue;
    const s = 0.76 * lerp(0.86, 1, E.outBack(p, 2.2)); const gx = 320 + i * 640, gy = 1000;
    ctx.fillStyle = PAL.black; ctx.fillRect(gx - 230, gy + 2, 460, 4);
    side(ctx, poses[i], gx - (i === 0 ? 20 : 10), gy, s);
  }
  ctx.restore();
}

// ---------- CUT 05 · the ring of type, then the snap-zoom to the face ----------
function cut5(ctx, lt, env) {
  bg(ctx, env, PAL.cream);
  const [z0, z1] = [0.6, 0.74];
  if (lt < z1) {
    const push = 1 + 0.14 * E.inOutQuad(seg(lt, 0, z0));
    const snap = lerp(1, 5.6, E.inExpo(seg(lt, z0, z1)));
    ctx.save(); cam(ctx, 972, 290, push * snap, 0, lerp(0, 50, seg(lt, z0, z1)));
    const a = lt * 0.95 - 0.5;
    ctx.strokeStyle = PAL.black; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(960, 540, 328, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(960, 540, 588, 0, TAU); ctx.stroke();
    ringType(ctx, 'JUST DO IT', 960, 540, 398, a, { size: 153 });
    ringType(ctx, 'NO FINISH LINE', 960, 540, 398, a + Math.PI, { size: 153 });
    side(ctx, walkPose(0.3 + on2(lt) * 1.5, { stride: 560 }), 950, 874, 0.64);
    ctx.restore();
    return;
  }
  const p = seg(lt, z1, 1.1); const k = lerp(1.22, 1, E.outExpo(seg(lt, z1, 1.0)));
  ctx.save(); cam(ctx, 960, 540, k);
  ctx.save(); ctx.translate(960, 1500); ctx.rotate(-0.5 + p * 0.22);
  ctx.strokeStyle = PAL.black; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 1180, 0, TAU); ctx.stroke();
  ringType(ctx, 'JUST DO IT', 0, 0, 1260, 0.1, { size: 330 });
  ctx.restore();
  bust(ctx, 1000, 590, 1.66 * (1 + 0.05 * p), { rot: lerp(-0.045, 0.02, E.outCubic(p)), look: lerp(0.75, 0.0, E.inOutCubic(seg(lt, 0.8, 0.98))), wind: 0.6 + 0.4 * Math.sin(lt * 14), smirk: seg(lt, 0.92, 1.06), blink: E.bump(seg(lt, 1.0, 1.07)) * 0.9 });
  ctx.restore();
}

// ---------- CUT 06 · AIR: the shoe lands on the I; the letter loads, then throws it back ----------
function cut6(ctx, lt, env) {
  const hit = 0.2, L0 = 0.62, L1 = 0.70, rest = 0.34; const base = 1010, capH = 680, hs = 0.92;
  const compAt = (t) => { const q = t - hit; if (q < 0) return 0; let c = E.outCubic(seg(q, 0, 0.05)) * (rest + 0.3 * Math.exp(-5.2 * q) * Math.cos(TAU * 2.4 * q));
    if (t >= L0) c += 0.14 * E.outQuad(seg(t, L0, L1)); const u = t - L1; if (u >= 0) c = u < 0.05 ? lerp(rest + 0.14, -0.12, E.outCubic(u / 0.05)) : -0.12 * Math.exp(-11 * (u - 0.05)) * Math.cos(TAU * 3.2 * (u - 0.05)); return c; };
  const comp = compAt(lt), compN = compAt(lt - 2 * FR); const q = lt - hit, u = lt - L1;
  const sh = sumShake(lt, [hit, L1], 26, 0.22);
  ctx.save(); ctx.translate(sh[0], sh[1]);
  bg(ctx, env, PAL.cream); frameLines(ctx);
  micro(ctx, 'NIKE AIR — VISIBLE CUSHIONING', W - 60, H - 44, { size: 17, align: 'right' });
  ctx.save(); ctx.translate(58, 60); ctx.rotate(Math.PI / 2); micro(ctx, 'NK-87 / UNIT 01 / 1987', 0, 0, { size: 15 }); ctx.restore();
  const G = heroLayout(ctx, 'AIR', 960, { cap: capH, hs, tracking: 0.01 }); const ix = G[1].c;
  hero(ctx, 'AIR', 960, base, { cap: capH, hs, tracking: 0.01, each: (g, i) => {
    if (i === 1) return { sy: 1 - comp, sx: 1 + comp * 0.9 };
    const d = i === 0 ? -1 : 1; return { dx: d * 110 * compN / hs, rot: d * 0.07 * compN, sx: 1 + 0.12 * compN };
  } });
  const top = base - capH * (1 - comp);
  if (comp > 0.08) { ctx.strokeStyle = PAL.cream; ctx.lineWidth = 10; const hw = (G[1].w * (1 + comp * 0.9)) / 2 + 2; for (let k = 1; k <= 2; k++) { const y = lerp(top, base, k / 3); ctx.beginPath(); ctx.moveTo(ix - hw, y); ctx.lineTo(ix + hw, y); ctx.stroke(); } }
  // the slash: lands fat, thins in six frames
  const sp = E.outExpo(seg(lt, 0.02, 0.2)); ctx.strokeStyle = PAL.orange; ctx.lineWidth = lerp(80, 5, E.outCubic(seg(lt, 0.02, 0.02 + 6 * FR))); ctx.beginPath(); ctx.moveTo(30, H - 30); ctx.lineTo(lerp(30, W - 30, sp), lerp(H - 30, 30, sp)); ctx.stroke();
  for (let k = 0; k < 2; k++) dust(ctx, ix + (k ? 250 : -250), top + 50, seg(q, 0, 0.45), { r: 280, dir: k ? 1 : -1 });
  if (q > 0 && q < 0.34) { const R = rng(3); ctx.fillStyle = PAL.black; for (let i = 0; i < 18; i++) { const a = -Math.PI * R(), v = R.range(600, 1700), sz = R.range(10, 34); const px = ix + Math.cos(a) * v * q, py = top + Math.sin(a) * v * q + 2400 * q * q; ctx.save(); ctx.translate(px, py); ctx.rotate(q * R.range(-20, 20)); ctx.fillRect(-sz / 2, -sz / 2, sz, sz * 0.6); ctx.restore(); } }
  // the shoe: stretched on the way down, squashed on contact, riding the letter, then thrown
  const S = 3.4; const fall = E.inQuad(seg(lt, 0, hit)); const f = q * 60;
  let y = lt < hit ? lerp(-560, top, fall) : top;
  let sx = 1, sy = 1, tilt = -0.05, k = 1;
  if (lt < hit) { sy = 1 + 0.18 * fall; sx = 1 / sy; tilt = lerp(-0.5, -0.05, fall); }
  else if (f < 2) { sy = 0.78; sx = 1.15; }
  else if (f < 8) { const r = (f - 2) / 6; sy = lerp(1.06, 1, r); sx = lerp(0.96, 1, r); }
  if (lt >= hit) tilt = -0.05 + 0.08 * Math.exp(-5 * q) * Math.sin(TAU * 2.4 * q) + 0.07 * seg(lt, L0, L1);
  if (lt >= L0 && u < 0) { sy *= 1 - 0.08 * seg(lt, L0, L1); }
  if (u >= 0) { y = top - 4300 * u; tilt = 0.02 - 5.5 * u; k = 1 + 0.25 * seg(u, 0, 0.12); sy = 1 + 0.16 * seg(u, 0, 0.04) * (1 - seg(u, 0.04, 0.12)); sx = 1 / sy;
    ctx.strokeStyle = PAL.black; ctx.lineCap = 'butt'; const len = 300 * (1 - seg(u, 0, 6 * FR)); for (let n = -1; n <= 1; n++) { ctx.lineWidth = 8 - Math.abs(n) * 2; const lx = ix - 190 + n * 60; ctx.beginPath(); ctx.moveTo(lx, y + 30); ctx.lineTo(lx, y + 30 + len); ctx.stroke(); } }
  ctx.save(); ctx.translate(ix, y); ctx.rotate(tilt); ctx.scale(S * sx * k, S * sy * k); ctx.translate(-30, -56); drawSneaker(ctx, { lw: 1.9, detail: 1 }); ctx.restore();
  ctx.restore();
  negative(ctx, env, lt, hit);
}

// ---------- CUT 07 · pink field, teal stripe, stroboscopic run, outline type ----------
function cut7(ctx, lt, env) {
  bg(ctx, env, PAL.pink);
  const ang = 0.2;
  ctx.save(); ctx.translate(960, 820); ctx.rotate(ang); ctx.fillStyle = PAL.teal; ctx.fillRect(-1700, -40, 3400, 250); ctx.restore();
  const word = lt < 0.5 ? 'RUN' : 'FAST'; const wt = lt < 0.5 ? lt : lt - 0.5;
  const k = lerp(1.26, 1.04, E.outExpo(seg(wt, 0, 0.12))) * (1 - 0.04 * seg(wt, 0.12, 0.5));
  ctx.save(); cam(ctx, 960, 560, k, 0, 0, lerp(word === 'RUN' ? -0.05 : 0.05, 0, E.outExpo(seg(wt, 0, 0.16))));
  hero(ctx, word, 960, 980, { cap: 860, hs: word === 'RUN' ? 1.1 : 0.98, family: FONT.cond, tracking: 0.01, fill: null, stroke: '#FFFFFF', lw: 7 });
  ctx.restore();
  const s = 0.74; const posAt = (t) => { const d = lerp(-330, 540, t); return [960 + Math.cos(ang) * d, 820 + Math.sin(ang) * d + 6]; };
  const step = TIMING.c7.strobe; const tq = Math.floor(lt / step) * step;
  const tints = [PAL.orange, PAL.teal, PAL.cream];
  for (let g = 3; g >= 1; g--) { const tg = tq - g * step; if (tg < 0) continue; const [gx, gy] = posAt(tg); side(ctx, runPose(tg * 2.5), gx, gy, s, { tint: tints[g - 1] }); }
  const t2 = on2(lt); const [x, y] = posAt(t2); side(ctx, runPose(t2 * 2.5), x, y, s);
}

// ---------- CUT 08 · the barrage: the type is fast, the stride is slow ----------
const B8 = [
  { bg: PAL.cream, word: 'FAST', fill: PAL.black }, { bg: PAL.black, word: 'FAST', fill: PAL.cream },
  { bg: PAL.cream, word: 'LOUD', fill: PAL.orange }, { bg: PAL.cream, word: 'LOUD', fill: PAL.teal }, { bg: PAL.black, word: 'LOUD', fill: PAL.cream }, { bg: PAL.black, word: 'LOUD', fill: PAL.pink },
  { bg: PAL.orange, word: 'NIKE', fill: PAL.cream }, { bg: PAL.cream, word: 'NIKE', fill: PAL.black }, { bg: PAL.pink, word: 'NIKE', fill: PAL.cream }, { bg: PAL.cream, word: 'NIKE', fill: PAL.teal },
  { bg: PAL.cream, word: 'NIKE', fill: null, per: [PAL.orange, PAL.black, PAL.teal, PAL.teal] }, { bg: PAL.cream, word: 'NIKE', fill: PAL.black },
];
function cut8(ctx, lt, env) {
  const n = Math.min(11, Math.floor(lt * 12 + 1e-6)); const st = B8[n]; const wt = lt - n / 12;
  const stepAt = TIMING.c8.step - 7; const sh = sumShake(lt, [0, 2 / 12, 6 / 12, stepAt], 10, 0.12);
  ctx.save(); ctx.translate(sh[0], sh[1]);
  bg(ctx, env, st.bg);
  const k = lerp(1.22, 1.1, E.outExpo(seg(wt, 0, 5 * FR)));
  ctx.save(); cam(ctx, 960, 600, k);
  hero(ctx, st.word, 960, 880, { cap: 620, hs: 1.25, family: FONT.cond, tracking: 0.012, fill: st.fill, each: st.per ? (g, i) => ({ fill: st.per[i] }) : undefined });
  ctx.restore();
  const gy = 1000, s = 2.0; const tq = on2(lt); const x = lerp(820, 940, lt);
  ctx.fillStyle = st.bg === PAL.black ? PAL.cream : PAL.black; ctx.fillRect(0, gy + 3, W, 5);
  dust(ctx, x + 420, gy + 6, seg(lt, stepAt, stepAt + 0.4), { r: 300, dir: -1 });
  side(ctx, walkPose(0.3 + tq * 0.3, { stride: 640, lift: 80 }), x, gy, s, { parts: 'legs', shoe: 1.16 });
  ctx.restore();
}

// ---------- CUT 09 · wireframe city, the crossing, target lock ----------
function cut9(ctx, lt, env) {
  bg(ctx, env, PAL.black);
  const f = 900, vp = [1080, 330], camH = 1.7, lock = TIMING.c9.lock - 8;
  const P = (x, y, z) => { const zz = Math.max(0.3, z); return [vp[0] + (f * x) / zz, vp[1] - (f * (y - camH)) / zz, zz]; };
  const zr = lerp(6.5, 3.7, E.outCubic(seg(on2(lt), 0, lock)));
  const g = P(0, 0, zr); const s = (f / g[2]) * 0.0020; const air = 40 * seg(lt, lock - 0.12, lock);   // he hangs off the ground on the lock
  const push = 1 + 0.5 * E.outCubic(seg(lt, lock, 1));
  const sh = sumShake(lt, [lock], 18, 0.2);
  ctx.save(); cam(ctx, g[0], g[1] - s * 520, push, sh[0], sh[1]); cam(ctx, 960, 620, 1, 0, 0, -0.26);
  const seg3 = (a, b) => { const p = P(...a), q = P(...b); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1.3; ctx.beginPath();
  for (let x = -60; x <= 60; x += 2.6) seg3([x, 0, 0.6], [x, 0, 160]);
  for (let z = 2; z <= 160; z += 2.6) seg3([-60, 0, z], [60, 0, z]);
  ctx.stroke();
  // separate towers with black sky between them, far ones first
  const R = rng(17); const B = [];
  for (let i = 0; i < 14; i++) { const sgn = i % 2 ? 1 : -1; const z0 = 3 + Math.floor(i / 2) * 8 + R.range(0, 2.4); B.push({ sgn, z0, d: R.range(3.4, 5), w: R.range(4, 7), h: R.range(9, 30), x0: sgn * R.range(4.8, 7.4) }); }
  B.sort((a, b) => b.z0 - a.z0);
  ctx.strokeStyle = 'rgba(255,255,255,0.72)'; ctx.lineWidth = 1.6;
  for (const b of B) {
    const { x0, z0, d, h } = b; const x1 = x0 + b.sgn * b.w;
    const pts = [[x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0], [x0, 0, z0 + d], [x0, h, z0 + d]].map((p) => P(...p));
    ctx.fillStyle = PAL.black;
    for (const qd of [[0, 1, 2, 3], [0, 4, 5, 3]]) { ctx.beginPath(); qd.forEach((k, n) => (n ? ctx.lineTo(pts[k][0], pts[k][1]) : ctx.moveTo(pts[k][0], pts[k][1]))); ctx.closePath(); ctx.fill(); }
    ctx.beginPath();
    for (let y = 0; y <= h + 0.01; y += 2.6) { seg3([x0, y, z0], [x1, y, z0]); seg3([x0, y, z0], [x0, y, z0 + d]); }
    for (let k = 0; k <= 3; k++) { const xx = lerp(x0, x1, k / 3); seg3([xx, 0, z0], [xx, h, z0]); const zz = lerp(z0, z0 + d, k / 3); seg3([x0, 0, zz], [x0, h, zz]); }
    ctx.stroke();
  }
  ctx.fillStyle = PAL.cream;
  for (let z = 1.0; z < 80; z += 1.5) { const a = P(-2.3, 0, z), b = P(2.3, 0, z), c = P(2.3, 0, z + 0.8), d = P(-2.3, 0, z + 0.8); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill(); }
  // the runner: comes at the lens, and hangs mid-step on the lock with her shadow left on the crossing
  const ph = Math.min(on2(lt), lock) * 3.0 + 0.1;
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.ellipse(g[0], g[1] + 4, s * 240, s * 44, 0, 0, TAU); ctx.fill();
  front(ctx, g[0], g[1] - air * s * 2.4, s, { run: ph, look: 0 });
  if (lt >= lock) {
    const fr = (lt - lock) * 60; const r0 = s * 700; const cy = g[1] - s * 540; const gcol = '#39E07A';
    // the ring draws on in five frames, blinks off for one, then snaps on
    if (fr < 5) { ctx.strokeStyle = PAL.orange; ctx.lineWidth = 9 / push; ctx.beginPath(); ctx.arc(g[0], cy, r0 * 1.25, -Math.PI / 2, -Math.PI / 2 + TAU * ((fr + 1) / 5)); ctx.stroke(); }
    else if (fr >= 6) { const r = r0 * lerp(1.25, 1, E.outBack(seg(fr, 6, 10), 2)); ctx.strokeStyle = PAL.orange; ctx.lineWidth = 9 / push; ctx.beginPath(); ctx.arc(g[0], cy, r, 0, TAU); ctx.stroke();
      ctx.lineWidth = 2 / push; ctx.beginPath(); ctx.arc(g[0], cy, r * 1.08, -0.4 + lt * 1.4, 0.9 + lt * 1.4); ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; for (let k = 0; k < 4; k++) { const a = k * (TAU / 4) + 0.7 + (lt - lock) * 0.9; ctx.beginPath(); ctx.arc(g[0] + Math.cos(a) * r, cy + Math.sin(a) * r, 11 / push, 0, TAU); ctx.fill(); }
      brackets(ctx, g[0] - r * 1.2, cy - r * 1.2, r * 2.4, r * 2.4, 44 / push, gcol, 4 / push);
      if (fr >= 10) { const tx = g[0] + r * 1.28; const fs = 1 / push; micro(ctx, 'LOCK 31.7', tx, cy - r * 0.5, { size: 30 * fs, fill: gcol }); micro(ctx, 'NK—AIR / 0.52s', tx, cy - r * 0.5 + 38 * fs, { size: 21 * fs, fill: gcol }); micro(ctx, `Z ${(zr + (lt - lock) * 0.3).toFixed(2)}`, tx, cy - r * 0.5 + 68 * fs, { size: 21 * fs, fill: gcol }); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(tx, cy + r * 0.2, 80 * fs, 6 * fs); ctx.fillRect(g[0] - r * 1.28 - 80 * fs, cy - r * 0.2, 80 * fs, 6 * fs); } }
  }
  ctx.restore();
  negative(ctx, env, lt, lock);
}

// ---------- CUT 10 · release: the word builds behind her, she puts a sole in the lens ----------
const SH10 = [0, 1, 2, 3].map((k) => makeDarts(11, 40 + k, [PAL.pink, PAL.teal, PAL.orange, PAL.black, PAL.pink, PAL.teal], { rMin: 520, rMax: 1350, sMin: 200, sMax: 520 }));
function cut10(ctx, lt, env) {
  bg(ctx, env, PAL.cream);
  const stage = Math.min(3, Math.floor(lt / 0.2 + 1e-6)); const wt = lt - stage * 0.2;
  const sh = sumShake(lt, [0, 0.2, 0.4, 0.6], 16, 0.12);
  ctx.save(); ctx.translate(sh[0], sh[1]);
  for (let st = 0; st <= stage; st++) drawDarts(ctx, SH10[st], 960, 600, lt, st * 0.2, { dur: 0.4, start: 0.3 });
  const word = WORD.slice(0, stage + 1); const cap = [320, 420, 500, 570][stage];
  const k = lerp(1.16, 1, E.outExpo(seg(wt, 0, 0.1)));
  ctx.save(); cam(ctx, 960, 540, k); hero(ctx, word, 960, 540 + cap * 0.5, { cap }); ctx.restore();
  // she leans in from the left, head toward the top right
  const bp = E.outCubic(seg(lt, 0, 0.8));
  bust(ctx, lerp(760, 880, bp), lerp(640, 720, bp), lerp(0.9, 1.32, bp), { rot: lerp(0.16, 0.34, bp), look: 0.2, wind: 1, smirk: 1 });
  ctx.restore();
  soleThrust(ctx, 9.0 + lt);
}
/** the sole comes at the lens from the thrust, keeps coming, and its black Swoosh fills the frame across the cut */
function soleThrust(ctx, T) {
  const t0 = TIMING.c10.thrust - 0.5, t1 = TIMING.c10.wipe[0], t2 = TIMING.c10.wipe[1] + 0.02;
  if (T < t0 || T > t2 + 0.14) return;
  let s, x, y, r;
  if (T < t1) { const p = E.outExpo(seg(T, t0, t0 + 0.55)); s = lerp(0.4, 1.75, p); x = lerp(1250, 1330, p); y = lerp(900, 640, p); r = lerp(0.5, 0.22, p); }
  else { const p = E.inCubic(seg(T, t1, t2)); s = lerp(1.75, 30, p); x = lerp(1330, 960 + 70 * 30 * 0.2, p); y = lerp(640, 540 + 60 * 30, p); r = lerp(0.22, 0.1, p); }
  if (T > t2) { ctx.fillStyle = PAL.black; ctx.fillRect(-50, -50, W + 100, H + 100); return; }
  ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.scale(s, s); drawSole(ctx, 4 / Math.min(s, 3)); ctx.restore();
}

// ---------- CUT 11 · poster montage 01–04 ----------
const P11 = [
  [[PAL.orange, PAL.cream, PAL.teal], [PAL.cream, PAL.pink, PAL.pink], [PAL.teal, PAL.cream, PAL.teal], [PAL.black, PAL.cream, PAL.cream]],
  [[PAL.orange, PAL.cream, PAL.teal], [PAL.pink, PAL.cream, PAL.pink], [PAL.cream, PAL.black, PAL.teal], [PAL.black, PAL.cream, PAL.cream]],
  [[PAL.orange, PAL.cream, PAL.pink], [PAL.black, PAL.pink, PAL.cream], [PAL.cream, PAL.teal, PAL.black], [PAL.black, PAL.cream, PAL.cream]],
  [[PAL.pink, PAL.cream, PAL.pink], [PAL.black, PAL.cream, PAL.teal], [PAL.black, PAL.cream, PAL.orange], [PAL.black, PAL.cream, PAL.cream]],
  [[PAL.orange, PAL.cream, PAL.teal], [PAL.black, PAL.cream, PAL.pink], [PAL.cream, PAL.black, PAL.orange], [PAL.black, PAL.cream, PAL.cream]],
  [[PAL.orange, PAL.cream, PAL.pink], [PAL.cream, PAL.pink, PAL.teal], [PAL.teal, PAL.cream, PAL.orange], [PAL.black, PAL.cream, PAL.cream]],
];
function cut11(ctx, lt, env) {
  bg(ctx, env, PAL.black);
  const st = Math.min(P11.length - 1, Math.floor(lt / 0.167 + 1e-6)); const scheme = P11[st];
  const cw = 480, band = 500;
  const poses = [walkPose(0.03, { stride: 600 }), POSES.armUp, POSES.pocket];
  for (let i = 0; i < 4; i++) {
    const t0 = i * 0.045; const p = E.outExpo(seg(lt, t0, t0 + 0.16)); if (p <= 0) continue;
    const [numCol, topBg, field] = scheme[i]; const x0 = i * cw;
    ctx.save(); ctx.translate(0, (1 - p) * (i % 2 ? -H : H)); ctx.beginPath(); ctx.rect(x0, 0, cw, H); ctx.clip();
    ctx.fillStyle = topBg; ctx.fillRect(x0, 0, cw, band);
    ctx.fillStyle = field; ctx.fillRect(x0, band, cw, H - band);
    hero(ctx, `0${i + 1}`, x0 + cw / 2, 466, { cap: 430, hs: 0.9, family: FONT.cond, tracking: -0.01, fill: numCol === topBg ? PAL.black : numCol });
    if (i < 3) {
      checker(ctx, x0, band, cw, 40, 20, i === 1 ? PAL.cream : PAL.black, null, (st * 20) % 40, 0);
      ctx.save(); ctx.translate(x0 + cw - 22, 1040); ctx.rotate(-Math.PI / 2); micro(ctx, ['PEGASUS / ROAD', 'AIR MAX / STREET / 1987', 'DUNK / COURT / 1985'][i], 0, 0, { size: 17, fill: field === PAL.black ? PAL.cream : PAL.black }); ctx.restore();
      side(ctx, poses[i], x0 + cw / 2 - (i === 0 ? 30 : 10), 1062, 0.96, { flip: i === 2 });
    } else {
      ctx.fillStyle = PAL.pink; for (let k = 0; k < 26; k++) { const bw = [6, 10, 4, 14, 8][(k + st) % 5]; ctx.fillRect(x0 + 44 + k * 15.4, band + 44, bw, 170); }
      ctx.fillStyle = PAL.orange; for (let k = 0; k < 9; k++) ctx.fillRect(x0 + 44 + ((k * 47 + st * 31) % 390), band + 44, 5, 170);
      barcode(ctx, x0 + 44, band + 240, 392, 150, 5 + st, PAL.black, 1.6);
      swoosh(ctx, x0 + cw / 2, 970, 260, { fill: PAL.black });
      micro(ctx, 'JUST DO IT.', x0 + 44, 1050, { size: 22 }); micro(ctx, 'NK 0' + (st + 1) + ' / 04', x0 + cw - 44, 1050, { size: 22, align: 'right' });
    }
    ctx.restore();
    ctx.fillStyle = PAL.black; if (i) ctx.fillRect(x0 - 2, 0, 4, H * p);
  }
  soleThrust(ctx, 10.1 + lt);
}

// ---------- CUT 12 · hero: two strides, the turn, the wave, white ----------
const SH12 = makeDarts(16, 77, [PAL.pink, PAL.teal, PAL.orange, PAL.pink, PAL.teal], { rMin: 500, rMax: 1300, sMin: 90, sMax: 200 });
const FR12 = (() => { const R = rng(31); return Array.from({ length: 24 }, (_, i) => ({ a: (i % 2 ? -Math.PI * (0.03 + 0.3 * ((i >> 1) / 11)) : -Math.PI * (0.97 - 0.3 * ((i >> 1) / 11))) + R.range(-0.05, 0.05), d: R.range(520, 1250), rot: R.range(0, TAU), spin: R.range(-3, 3), kind: R.int(0, 3), sz: R.range(120, 240) })); })();
function fragments(ctx, cx, cy, p, lift, behind) { // broken letterforms: bars, L, T and wedge pieces
  ctx.fillStyle = PAL.black;
  for (const fr of FR12) { const d = fr.d * p; if (!behind) continue; ctx.save(); ctx.translate(cx + Math.cos(fr.a) * d, cy + Math.sin(fr.a) * d * 0.72 - lift); ctx.rotate(fr.rot + fr.spin * p); const z = fr.sz * (0.5 + 0.5 * Math.min(1, p * 4));
    if (fr.kind === 0) ctx.fillRect(-z / 2, -z * 0.17, z, z * 0.34);
    else if (fr.kind === 1) { ctx.fillRect(-z / 2, -z / 2, z * 0.34, z); ctx.fillRect(-z / 2, z / 2 - z * 0.34, z, z * 0.34); }
    else if (fr.kind === 2) { ctx.fillRect(-z / 2, -z / 2, z, z * 0.32); ctx.fillRect(-z * 0.17, -z / 2, z * 0.34, z); }
    else { ctx.beginPath(); ctx.moveTo(-z / 2, z / 2); ctx.lineTo(z / 2, z / 2); ctx.lineTo(z * 0.1, -z / 2); ctx.lineTo(-z * 0.2, -z / 2); ctx.closePath(); ctx.fill(); }
    ctx.restore(); }
}
function cut12(ctx, lt, env) {
  bg(ctx, env, PAL.cream);
  const gy = 930, s = 0.7; const T0 = TIMING.c12.wave - 11.1;   // 0.38: feet land, the first ring leaves
  const sh = sumShake(lt, [T0], 24, 0.24);
  ctx.save(); cam(ctx, 960, 760, lerp(1.0, 1.08, E.inOutQuad(seg(lt, 0, 1.6))), sh[0], sh[1]);
  const q = lt - T0;
  // the wave: rings born at her feet one at a time, flat on the floor, never above the knee
  if (q >= 0) { const cols = [PAL.pink, PAL.teal, PAL.pink, PAL.teal, PAL.pink];
    for (let k = 0; k < 5; k++) { const qk = q - k * 5 * FR; if (qk < 0) continue; const p = E.outExpo(seg(qk, 0, 0.6)); const r = 1300 * p * (1 - k * 0.13) + qk * 40; const th = lerp(70, 30, p);
      const ri = Math.max(0, r - th * 2.4); ctx.fillStyle = cols[k]; ctx.beginPath(); ctx.ellipse(960, gy + 6, r, r * 0.13, 0, 0, TAU); ctx.ellipse(960, gy + 6, ri, ri * 0.13, 0, 0, TAU); ctx.fill('evenodd'); } }
  // two strides in
  const walkEnd = T0 - 0.08; const tq = on2(lt); const cyc = 0.9 * E.outQuad(seg(tq, 0, walkEnd)); const adv = (600 / 0.6) * s; const x = 960 - (0.9 - cyc) * adv;
  if (q < 0) { ctx.fillStyle = 'rgba(10,10,11,0.16)'; ctx.beginPath(); ctx.ellipse(x, gy + 8, 170, 16, 0, 0, TAU); ctx.fill(); }
  const fq = on2(lt) - T0; const lift = Math.max(0, q) * 50;
  if (q >= 4 * FR) fragments(ctx, 960, gy - 40, E.outExpo(seg(fq - 4 * FR, 0, 0.7)) + Math.max(0, q) * 0.05, lift, true);
  // the runner: profile until the feet land, then she straightens and turns to camera over fourteen frames
  const turnF = (lt - T0) * 60;
  if (turnF < 7) {
    const pose = tq < walkEnd ? walkPose(0.1 + cyc, { stride: 600 }) : mixPose(walkPose(0.1 + 0.9, { stride: 600 }), POSES.stand, E.inOutCubic(seg(lt, walkEnd, T0 + 4 * FR)));
    const sq = 1 - 0.86 * E.inCubic(clamp(turnF / 7));
    ctx.save(); ctx.translate(x, gy); ctx.scale(turnF > 0 ? sq : 1, 1); ctx.translate(-x, -gy); side(ctx, pose, x, gy, s); ctx.restore();
  } else {
    const open = lerp(0.14, 1, E.outBack(clamp((turnF - 7) / 7), 1.4)); const settle = 1 - seg(q, 0.25, 0.9);
    front(ctx, 960, gy, s * 1.02, { sx: open, wind: Math.sin(lt * 9) * (0.3 + 0.7 * settle), sway: 0.6 * Math.sin((turnF - 11) / 9) * Math.exp(-(turnF - 7) / 14), look: 0 });
  }
  if (q >= 2 * FR) { ctx.save(); ctx.translate(0, -lift * 0.6); drawDarts(ctx, SH12, 960, gy - 300, lt, T0 + 2 * FR, { dur: 0.6, start: 0.34, rim: null, alpha: 1 - seg(q, 0.8, 1.2) }); ctx.restore(); }
  if (q >= 4 * FR) fragments(ctx, 960, gy - 40, E.outExpo(seg(fq - 4 * FR, 0, 0.7)) + Math.max(0, q) * 0.05, lift, false);
  ctx.restore();
  negative(ctx, env, lt, T0);
  const [w0, w1] = TIMING.c12.white.map((t) => t - 11.1);
  flash(ctx, env, '#FFFFFF', lt >= w1 ? 1 : E.inQuad(seg(lt, w0, w1)));
}

// ---------- CUT 13 · identity: she stands in front of the I ----------
function cut13(ctx, lt, env) {
  const T = TIMING.c13; const tg = T.ghost - 13, tb = T.bar - 13, [s0, s1] = T.sweep.map((t) => t - 13), [c0, c1] = T.checker.map((t) => t - 13);
  const chk = lt >= c0 && lt < c1; const after = lt >= c1; const base = 770;
  bg(ctx, env, PAL.cream);
  if (chk) checker(ctx, 0, 0, W, H, 120, PAL.teal, PAL.cream, lt - c0 >= 5 * FR ? 120 : 0, 0);
  const settle = lerp(1.07, 1, E.outExpo(seg(lt, 0, 0.3))) * (1 + 0.02 * seg(lt, 0.3, 2));
  ctx.save(); cam(ctx, 960, 560, settle);
  const G = heroLayout(ctx, WORD, 960); const ix = G[1].c;
  const kx = ctx.canvas.width / W;
  // ghost word: big, off to the lower right, printed in by its dots
  if (lt >= tg && !chk && !after) {
    const gc = (env.__ghost ||= createCanvas(ctx.canvas.width, ctx.canvas.height)); const g = gc.getContext('2d');
    g.setTransform(kx, 0, 0, kx, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
    g.save(); g.translate(960 + 150, 560 + 90); g.scale(1.9, 1.9); g.translate(-960, -560); hero(g, WORD, 960, base, { fill: '#000' }); g.restore();
    g.globalCompositeOperation = 'source-in'; const dot = 0.42 * clamp((lt - tg) * 60 / 6);
    g.fillStyle = PAL.ghost; g.globalAlpha = clamp((lt - tg) * 60 / 6) * 0.85; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    halftone(g, { x: 0, y: 0, w: W, h: H, color: '#E77E9A', pitch: 13, ang: 0.4, r0: dot, r1: dot, d0: 0, d1: 1, alpha: 1 });
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(gc, 0, 0); ctx.restore();
  }
  // teal bar behind her, full height, with a darker print over it
  if (lt >= tb && !chk && !after) { const bp = E.outExpo(seg(lt, tb, tb + 0.2)); ctx.save(); ctx.beginPath(); ctx.rect(ix - 115, -80, 190, 1240 * bp); ctx.clip(); ctx.fillStyle = PAL.teal; ctx.fillRect(ix - 115, -80, 190, 1240); halftone(ctx, { x: ix - 115, y: -80, w: 190, h: 1240, color: '#0E8F6C', pitch: 10, ang: Math.PI / 2, r0: 0.12, r1: 0.46, d0: 0, d1: 1080 }); ctx.restore(); }
  // the word, all four letters, with a teal print pulse sweeping through
  const wc = (env.__word ||= createCanvas(ctx.canvas.width, ctx.canvas.height)); const w2 = wc.getContext('2d');
  w2.setTransform(kx, 0, 0, kx, 0, 0); w2.globalCompositeOperation = 'source-over'; w2.clearRect(0, 0, W, H);
  hero(w2, WORD, 960, base, {});
  const sp = seg(lt, s0, s1);
  if (sp > 0 && sp < 1 && !after) { const sx = lerp(-300, W + 300, E.inOutQuad(sp)); w2.globalCompositeOperation = 'source-atop'; w2.save(); w2.beginPath(); w2.rect(sx - 260, 0, 520, H); w2.clip();
    halftone(w2, { x: sx - 260, y: base - CAP - 20, w: 520, h: CAP + 40, color: PAL.teal, pitch: 10, ang: 0, r0: 0.0, r1: 0.6, d0: sx - 260, d1: sx, alpha: 1 });
    halftone(w2, { x: sx, y: base - CAP - 20, w: 260, h: CAP + 40, color: PAL.teal, pitch: 10, ang: 0, r0: 0.6, r1: 0.0, d0: sx, d1: sx + 260, alpha: 1 }); w2.restore(); }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(wc, 0, 0); ctx.restore();
  // she stands in front of the I, a little left of its centre
  front(ctx, ix - 20, base + 30, 720 / 1022, { wind: Math.sin(lt * 7) * 0.6, look: 0, sway: 0.25 * Math.sin(lt * 2.2) });
  ctx.restore();
  // the sign-off arrives with the clean card, after the checker
  if (after) { swoosh(ctx, 960, 905, 420, { fill: PAL.black }); type(ctx, 'JUST DO IT.', 960, 1030, { size: 46, family: FONT.xbold, align: 'center', tracking: 0.22 }); }
}

const CUTS = [cut1, cut2, cut3, cut4, cut5, cut6, cut7, cut8, cut9, cut10, cut11, cut12, cut13].map((draw, i) => ({ name: `cut${i + 1}`, at: CUTS_AT[i], draw }));

export default {
  width: W, height: H, fps: 60, duration: 15,
  draw(ctx, t, env) {
    runCuts(CUTS, ctx, t, env);
    grain(ctx, env, { amount: 0.055, tooth: 0 });
  },
};
