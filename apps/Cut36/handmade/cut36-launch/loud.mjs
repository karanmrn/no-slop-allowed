// handmade/cut36-launch/loud.mjs — what the studio makes: the bakery film's six shots (as pencil frames and as
// finished frames), the club reference it was built from, and the full-frame film moments.
// Palette and graphic language are the engine's (cream, pink, teal, orange, black; Montserrat Black; halftone).
import { E, seg, clamp, lerp, TAU, rng, cached, shake, Path2D } from '../engine/core.mjs';
import { PAL, FONT, type, fitSize, ringType, halftone, checker, stampRing, micro } from '../engine/gfx.mjs';

const INK = '#17141A';
const PW = 270, PH = 480;                       // poster design space (9:16)
export const SHOTS = [
  { word: '5:58', label: 'Quiet street', ref: 'Quiet exterior', tc: '0:00' },
  { word: 'FLOUR', label: 'Flour-covered hand', ref: 'Wrist stamp', tc: '0:02' },
  { word: 'DROP', label: 'Tray hits counter', ref: 'Record hits turntable', tc: '0:03' },
  { word: 'HOT', label: 'Oven light', ref: 'Strobe', tc: '0:04' },
  { word: 'RISE', label: 'The rise', ref: 'Mirror ball', tc: '0:05' },
  { word: 'DOORS', label: 'Doors open', ref: 'The reveal', tc: '0:06' },
];

// ---------- path builders (each adds to the current path) ----------
const R_ = (x, y, w, h, r = 0) => (c) => c.roundRect(x, y, w, h, r);
const C_ = (cx, cy, r) => (c) => { c.moveTo(cx + r, cy); c.arc(cx, cy, r, 0, TAU); };
const EL_ = (cx, cy, rx, ry) => (c) => { c.moveTo(cx + rx, cy); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); };
const POLY = (pts, close = true) => (c) => { pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (close) c.closePath(); };
const CAP = (cx, cy, w, len, rot) => (c) => { c.save(); c.translate(cx, cy); c.rotate(rot); c.roundRect(-w / 2, -len, w, len + w / 2, w / 2); c.restore(); };
const STAR = (cx, cy, s) => (c) => { c.moveTo(cx, cy - s); c.quadraticCurveTo(cx, cy, cx + s, cy); c.quadraticCurveTo(cx, cy, cx, cy + s); c.quadraticCurveTo(cx, cy, cx - s, cy); c.quadraticCurveTo(cx, cy, cx, cy - s); c.closePath(); };

/**
 * One pen, two hands. 'loud' fills flat colour with ink lines; 'pencil' draws the same shapes as graphite
 * outlines that draw on in order (p 0..1), each line laid down twice a hair apart, dark shapes hatched.
 */
function makePen(ctx, mode, p, seed, N) {
  const R = rng(seed + 5); let k = 0; const G = 'rgba(232,232,236,0.86)';
  const loud = mode === 'loud';
  const prog = () => { const q = seg(p, (k / N) * 0.6, (k / N) * 0.6 + 0.4); k++; return q; };
  const sketch = (build, q, len, hatch) => {
    const jx = R.range(-1, 1), jy = R.range(-1, 1);
    if (q <= 0) return;
    if (hatch && q > 0.55) { ctx.save(); ctx.beginPath(); build(ctx); ctx.clip(); ctx.globalAlpha *= 0.2 * seg(q, 0.55, 1); ctx.strokeStyle = G; ctx.lineWidth = 0.9; ctx.beginPath(); for (let d = -PH; d < PW + PH; d += 6.5) { ctx.moveTo(d, 0); ctx.lineTo(d + PH * 0.55, PH); } ctx.stroke(); ctx.restore(); }
    for (let pass = 0; pass < 2; pass++) {
      ctx.save(); if (pass) ctx.translate(jx, jy); ctx.globalAlpha *= pass ? 0.3 : 0.88;
      ctx.beginPath(); build(ctx); ctx.strokeStyle = G; ctx.lineWidth = pass ? 0.8 : 1.35; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (q < 1) ctx.setLineDash([len * E.outCubic(q), len * 3]);
      ctx.stroke(); ctx.restore();
    }
  };
  return {
    loud,
    bg(color) { if (loud) { ctx.fillStyle = color; ctx.fillRect(-1, -1, PW + 2, PH + 2); } },
    /** a filled shape; ink = outline width in loud mode */
    shape(build, { fill = null, ink = 0, hatch = false, len = 520 } = {}) {
      if (loud) { ctx.beginPath(); build(ctx); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (ink) { ctx.strokeStyle = INK; ctx.lineWidth = ink; ctx.lineJoin = 'round'; ctx.stroke(); } return; }
      sketch(build, prog(), len, hatch);
    },
    /** several shapes that read as one silhouette: ink goes behind all of them */
    group(builds, { fill, ink = 3, len = 320 } = {}) {
      if (loud) { ctx.strokeStyle = INK; ctx.lineWidth = ink * 2; ctx.lineJoin = 'round'; for (const b of builds) { ctx.beginPath(); b(ctx); ctx.stroke(); } ctx.fillStyle = fill; for (const b of builds) { ctx.beginPath(); b(ctx); ctx.fill(); } return; }
      const q = prog(); for (const b of builds) sketch(b, q, len, false);
    },
    line(build, { color = INK, lw = 3, len = 320 } = {}) {
      if (loud) { ctx.beginPath(); build(ctx); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); return; }
      sketch(build, prog(), len, false);
    },
    /** heavy type, fitted to a width; outlined when pencilled */
    word(str, cx, base, width, { fill = PAL.black, max = 100 } = {}) {
      const size = Math.min(max, cached(`c36fit:${str}:${width}`, () => fitSize(ctx, str, width, FONT.black, -0.01)));
      if (loud) { type(ctx, str, cx, base, { size, align: 'center', tracking: -0.01, fill }); return size; }
      const q = prog(); if (q > 0) { ctx.save(); ctx.globalAlpha *= clamp(q * 1.4); type(ctx, str, cx, base, { size, align: 'center', tracking: -0.01, fill: null, stroke: G, lw: 1.2 }); ctx.restore(); }
      return size;
    },
    only(fn) { if (loud) fn(); },
  };
}

// ---------- the six shots ----------
const POSTERS = [
  // S1 · quiet street, two minutes before doors
  (pen, ctx) => {
    pen.bg(PAL.black);
    pen.only(() => { ctx.save(); ctx.beginPath(); ctx.arc(214, 54, 30, 0, TAU); ctx.clip(); halftone(ctx, { x: 184, y: 24, w: 60, h: 60, color: PAL.pink, pitch: 6, ang: Math.PI / 2, r0: 0.56, r1: 0.12, d0: 26, d1: 84 }); ctx.restore(); });
    pen.shape(C_(214, 54, 30), { len: 200 });
    pen.shape(R_(56, 90, 158, 40, 4), { fill: PAL.cream });
    pen.word('BAKERY', 135, 119.5, 124, { fill: PAL.black, max: 30 });
    for (let i = 0; i < 7; i++) {
      const tl = 30 + 30 * i, bl = 16 + 34 * i;
      pen.shape((c) => { c.moveTo(tl, 142); c.lineTo(tl + 30, 142); c.lineTo(bl + 34, 186); c.arc(bl + 17, 186, 17, 0, Math.PI); c.closePath(); }, { fill: i % 2 ? PAL.cream : PAL.pink, len: 220, hatch: i % 2 === 0 });
    }
    pen.line(R_(34, 220, 58, 84, 2), { color: PAL.cream, lw: 4 });
    pen.line(R_(178, 220, 58, 84, 2), { color: PAL.cream, lw: 4 });
    pen.only(() => { ctx.fillStyle = PAL.cream; for (const [x, w] of [[41, 18], [62, 22], [186, 20], [209, 20]]) { ctx.beginPath(); ctx.roundRect(x, 286, w, 14, [7, 7, 1, 1]); ctx.fill(); } });
    pen.shape(R_(107, 216, 56, 120, 3), { fill: PAL.teal, hatch: true });
    pen.shape((c) => c.roundRect(118, 228, 34, 46, [17, 17, 2, 2]), { fill: PAL.cream, len: 160 });
    pen.shape(C_(153, 286, 3.6), { fill: PAL.cream, len: 30 });
    pen.shape(R_(14, 336, 242, 5, 2), { fill: PAL.cream, len: 500 });
    pen.word('5:58', 135, 446, 214, { fill: PAL.cream, max: 104 });
  },
  // S2 · the wrist stamp becomes a flour-covered hand
  (pen, ctx) => {
    pen.bg(PAL.pink);
    pen.line(C_(135, 200, 100), { color: PAL.black, lw: 9, len: 640 });
    pen.line(C_(135, 200, 84), { color: PAL.black, lw: 2, len: 540 });
    pen.only(() => { const R = rng(12); ctx.fillStyle = PAL.cream; for (let i = 0; i < 34; i++) { const a = R() * TAU, d = R.range(96, 128), s = R.range(1.4, 4.6); ctx.beginPath(); ctx.arc(135 + Math.cos(a) * d, 200 + Math.sin(a) * d * 0.96, s, 0, TAU); ctx.fill(); } });
    ctx.save(); ctx.translate(137, 214); ctx.rotate(-0.15);
    pen.group([R_(-40, -16, 80, 86, 28), CAP(-30, -8, 18, 56, -0.2), CAP(-10, -12, 18, 70, -0.06), CAP(11, -12, 18, 66, 0.07), CAP(31, -6, 17, 50, 0.22), CAP(-38, 34, 21, 44, -1.02)], { fill: PAL.cream, ink: 3.4 });
    pen.only(() => { ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-22, 26); ctx.quadraticCurveTo(0, 42, 24, 22); ctx.moveTo(-18, 46); ctx.quadraticCurveTo(4, 56, 22, 44); ctx.stroke(); });
    ctx.restore();
    pen.word('FLOUR', 135, 446, 218, { fill: PAL.black });
  },
  // S3 · the record hitting the turntable becomes a tray hitting the counter
  (pen, ctx) => {
    pen.bg(PAL.teal);
    pen.shape(R_(-2, 300, 274, 14, 0), { fill: PAL.black, hatch: true, len: 600 });
    for (const [x, d] of [[40, -1], [230, 1]]) for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + d * (0.5 + k * 0.34); pen.line((c) => { c.moveTo(x + Math.cos(a) * 14, 292 + Math.sin(a) * 14); c.lineTo(x + Math.cos(a) * (34 + (k === 1 ? 12 : 0)), 292 + Math.sin(a) * (34 + (k === 1 ? 12 : 0))); }, { color: PAL.cream, lw: 4.5, len: 40 }); }
    ctx.save(); ctx.translate(135, 222); ctx.rotate(-0.1);
    pen.shape(R_(-102, -58, 204, 116, 14), { fill: PAL.black, len: 660 });
    pen.line(R_(-92, -48, 184, 96, 8), { color: PAL.cream, lw: 2.2, len: 560 });
    for (const y of [-23, 23]) for (const x of [-60, 0, 60]) {
      pen.shape(C_(x, y, 21), { fill: PAL.orange, ink: 3, len: 140 });
      pen.only(() => { ctx.strokeStyle = PAL.cream; ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y, 11, 0.5, 4.9); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 1.5, y + 1, 4, 3.4, 7.2); ctx.stroke(); });
    }
    ctx.restore();
    pen.word('DROP', 135, 446, 218, { fill: PAL.cream });
  },
  // S4 · oven light
  (pen, ctx) => {
    pen.bg(PAL.orange);
    for (const x of [92, 135, 178]) pen.line((c) => { c.moveTo(x, 84); c.bezierCurveTo(x - 14, 70, x + 14, 58, x, 44); c.bezierCurveTo(x - 10, 36, x - 2, 28, x + 4, 22); }, { color: PAL.black, lw: 5, len: 90 });
    pen.shape(R_(45, 98, 180, 214, 14), { fill: PAL.black, len: 800 });
    pen.only(() => { ctx.fillStyle = PAL.black; ctx.fillRect(62, 308, 20, 14); ctx.fillRect(188, 308, 20, 14); });
    for (const x of [76, 104, 132]) pen.shape(C_(x, 121, 7), { fill: PAL.cream, len: 50 });
    pen.shape(C_(194, 121, 6), { fill: PAL.pink, len: 40 });
    pen.shape(R_(65, 142, 140, 9, 4.5), { fill: PAL.cream, len: 300 });
    pen.shape(R_(65, 166, 140, 126, 10), { fill: PAL.cream, len: 540 });
    pen.only(() => { ctx.save(); ctx.beginPath(); ctx.roundRect(65, 166, 140, 126, 10); ctx.clip(); halftone(ctx, { x: 65, y: 166, w: 140, h: 126, color: PAL.pink, pitch: 7, ang: Math.PI / 2, r0: 0.04, r1: 0.6, d0: 176, d1: 292 }); ctx.restore(); });
    pen.shape((c) => { c.moveTo(86, 292); c.bezierCurveTo(86, 226, 184, 226, 184, 292); c.closePath(); }, { fill: PAL.orange, ink: 3.2, len: 300 });
    pen.only(() => { ctx.strokeStyle = PAL.cream; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.beginPath(); for (const x of [112, 135, 158]) { ctx.moveTo(x - 7, 264); ctx.quadraticCurveTo(x, 250, x + 8, 254); } ctx.stroke(); });
    pen.word('HOT', 135, 446, 200, { fill: PAL.black, max: 104 });
  },
  // S5 · the rise (the mirror ball is a loaf)
  (pen, ctx) => {
    pen.bg(PAL.cream);
    pen.shape(R_(133.5, -2, 3, 116, 0), { fill: PAL.black, len: 240 });
    pen.shape(C_(135, 196, 84), { fill: PAL.pink, ink: 4, len: 540 });
    for (const f of [-0.62, -0.3, 0, 0.3, 0.62]) pen.line((c) => { const y = 196 + 84 * f, rx = 84 * Math.sqrt(1 - f * f); c.moveTo(135 - rx, y); c.quadraticCurveTo(135, y + rx * 0.24, 135 + rx, y); }, { color: INK, lw: 1.7, len: 200 });
    for (const k of [0.34, 0.72]) pen.line(EL_(135, 196, 84 * k, 84), { color: INK, lw: 1.7, len: 520 });
    pen.line((c) => { c.moveTo(135, 112); c.lineTo(135, 280); }, { color: INK, lw: 1.7, len: 180 });
    pen.only(() => { ctx.fillStyle = PAL.cream; for (const [x, y, s] of [[104, 158, 9], [152, 176, 7], [118, 226, 6]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(0.2); ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore(); } });
    for (const [x, y, s] of [[44, 104, 15], [228, 132, 20], [222, 268, 11], [50, 262, 9]]) pen.shape(STAR(x, y, s), { fill: PAL.teal, len: 90 });
    pen.only(() => checker(ctx, 0, 318, PW, 40, 20, PAL.black, null, 5, 0));
    pen.shape(R_(-2, 318, 274, 40, 0), { hatch: true, len: 640 });
    pen.word('RISE', 135, 446, 214, { fill: PAL.black, max: 104 });
  },
  // S6 · the reveal: doors open
  (pen, ctx) => {
    pen.bg(PAL.cream);
    pen.shape(R_(46, 40, 178, 250, 4), { fill: PAL.black, len: 860 });
    pen.shape(R_(58, 52, 154, 238, 0), { fill: PAL.pink, len: 780 });
    pen.only(() => { ctx.save(); ctx.beginPath(); ctx.rect(58, 52, 154, 238); ctx.clip(); ctx.strokeStyle = PAL.cream; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); for (let k = 0; k < 7; k++) { const a = Math.PI + (k + 0.5) * (Math.PI / 7); ctx.moveTo(135 + Math.cos(a) * 64, 290 + Math.sin(a) * 64); ctx.lineTo(135 + Math.cos(a) * 240, 290 + Math.sin(a) * 240); } ctx.stroke(); ctx.restore(); });
    pen.shape((c) => { c.moveTo(85, 290); c.arc(135, 290, 50, Math.PI, TAU); c.closePath(); }, { fill: PAL.orange, ink: 3.2, len: 260 });
    pen.shape(POLY([[58, 52], [100, 74], [100, 270], [58, 290]]), { fill: PAL.teal, ink: 3, hatch: true, len: 520 });
    pen.shape(POLY([[212, 52], [170, 74], [170, 270], [212, 290]]), { fill: PAL.teal, ink: 3, hatch: true, len: 520 });
    pen.shape(C_(93, 182, 3.4), { fill: PAL.cream, len: 30 });
    pen.shape(C_(177, 182, 3.4), { fill: PAL.cream, len: 30 });
    pen.shape(R_(20, 290, 230, 5, 2), { fill: PAL.black, len: 480 });
    pen.word('DOORS', 135, 372, 218, { fill: PAL.black });
    pen.word('6AM', 135, 450, 180, { fill: PAL.pink, max: 96 });
  },
];
const COUNTS = [22, 6, 20, 14, 18, 12];

/** draw shot i into a w x h box at the origin (clipped by the caller). mode 'pencil' | 'loud'; p = pencil draw-on */
export function poster(ctx, i, w, h, { mode = 'loud', p = 1, zoom = 1, ox = 0, oy = 0 } = {}) {
  const s = Math.max(w / PW, h / PH) * zoom;
  ctx.save(); ctx.translate(w / 2 + ox, h / 2 + oy); ctx.scale(s, s); ctx.translate(-PW / 2, -PH / 2);
  POSTERS[i](makePen(ctx, mode, p, i * 7 + 1, COUNTS[i]), ctx);
  ctx.restore();
}
/** the bakery film's burnt-in caption on shot 6: v1 fights the title, v2 sits on a clean strip */
export function shotCaption(ctx, w, h, version, a = 1) {
  const s = Math.max(w / PW, h / PH); ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-PW / 2, -PH / 2); ctx.globalAlpha *= a;
  const str = 'first tray out at six';
  if (version === 1) type(ctx, str, 135, 352, { size: 19.5, family: FONT.bold, align: 'center', fill: PAL.cream });
  else { ctx.fillStyle = PAL.black; ctx.beginPath(); ctx.roundRect(28, 300, 214, 30, 6); ctx.fill(); type(ctx, str, 135, 321.5, { size: 17.5, family: FONT.bold, align: 'center', fill: PAL.cream }); }
  ctx.restore();
}
/** where that caption sits, in the same w x h box: [x, y, w, h] */
export function captionBox(w, h, version) { const s = Math.max(w / PW, h / PH); const ox = w / 2 - (PW / 2) * s, oy = h / 2 - (PH / 2) * s; const b = version === 1 ? [22, 332, 226, 30] : [22, 296, 226, 38]; return [ox + b[0] * s, oy + b[1] * s, b[2] * s, b[3] * s]; }
/** a landscape crop of a shot for timeline blocks */
export function posterStrip(ctx, i, w, h) {
  const s = w / PW; const focus = [250, 210, 222, 210, 196, 180][i];
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  if (w / h < PW / PH * 2.2) { const k = Math.max(w / PW, h / (PH * 0.5)); ctx.translate(w / 2, h / 2); ctx.scale(k, k); ctx.translate(-PW / 2, -focus); POSTERS[i](makePen(ctx, 'loud', 1, i * 7 + 1, COUNTS[i]), ctx); }
  else { ctx.translate(0, h / 2 - focus * s); ctx.scale(s, s); POSTERS[i](makePen(ctx, 'loud', 1, i * 7 + 1, COUNTS[i]), ctx); }
  ctx.restore();
}

// ---------- the reference: a club-opening reel (someone else's edit, so its own night palette) ----------
const NIGHT = { ink: '#07060F', indigo: '#1B1140', plum: '#3B1466', mag: '#FF2E97', cyan: '#35E0FF', warm: '#FFB15C' };
const REFS = [
  // quiet exterior
  (ctx, t) => {
    let g = ctx.createLinearGradient(0, 0, 0, PH); g.addColorStop(0, '#0A0820'); g.addColorStop(0.55, '#1A103C'); g.addColorStop(1, '#0B0918'); ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
    ctx.fillStyle = '#0B0918'; ctx.fillRect(0, 110, PW, 260);
    ctx.fillStyle = 'rgba(255,255,255,0.03)'; for (let y = 124; y < 360; y += 14) ctx.fillRect(0, y, PW, 1);
    ctx.fillStyle = '#05040C'; ctx.fillRect(101, 236, 68, 134);
    g = ctx.createLinearGradient(0, 236, 0, 370); g.addColorStop(0, 'rgba(255,177,92,0.0)'); g.addColorStop(1, 'rgba(255,177,92,0.55)'); ctx.fillStyle = g; ctx.fillRect(107, 242, 56, 128);
    ctx.save(); ctx.shadowColor = NIGHT.mag; ctx.shadowBlur = 22 * Math.hypot(ctx.getTransform().a, ctx.getTransform().b); ctx.strokeStyle = NIGHT.mag; ctx.lineWidth = 5; ctx.globalAlpha *= 0.86 + 0.14 * Math.sin(t * 23); ctx.beginPath(); ctx.arc(135, 180, 30, 0, TAU); ctx.stroke(); ctx.restore();
    g = ctx.createLinearGradient(0, 370, 0, PH); g.addColorStop(0, '#0A0916'); g.addColorStop(1, '#17102F'); ctx.fillStyle = g; ctx.fillRect(0, 370, PW, 110);
    g = ctx.createLinearGradient(0, 370, 0, PH); g.addColorStop(0, 'rgba(255,177,92,0.5)'); g.addColorStop(1, 'rgba(255,177,92,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(107, 370); ctx.lineTo(163, 370); ctx.lineTo(206, PH); ctx.lineTo(64, PH); ctx.closePath(); ctx.fill();
    g = ctx.createLinearGradient(0, 372, 0, 440); g.addColorStop(0, 'rgba(255,46,151,0.35)'); g.addColorStop(1, 'rgba(255,46,151,0)'); ctx.fillStyle = g; ctx.fillRect(110, 372, 50, 70);
  },
  // wrist stamp
  (ctx, t) => {
    let g = ctx.createLinearGradient(0, 0, PW, PH); g.addColorStop(0, '#10091F'); g.addColorStop(1, '#34113F'); ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
    ctx.save(); ctx.translate(135, 250); ctx.rotate(0.62);
    g = ctx.createLinearGradient(-80, 0, 80, 0); g.addColorStop(0, '#5E3550'); g.addColorStop(0.35, '#C58267'); g.addColorStop(0.8, '#E3A17F'); g.addColorStop(1, '#74D7EE'); ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(-76, -420, 152, 760, 60); ctx.fill();
    ctx.restore();
    const pr = 1 + 0.5 * (1 - E.outExpo(seg(t, 0, 0.16)));
    ctx.save(); ctx.translate(140, 246); ctx.rotate(-0.3); ctx.scale(pr, pr); ctx.globalAlpha *= 0.9; ctx.strokeStyle = NIGHT.mag; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 42, 0, TAU); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 32, 0, TAU); ctx.stroke();
    ctx.fillStyle = NIGHT.mag; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * TAU) / 10, r = k % 2 ? 9 : 22; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.restore();
  },
  // record hits the turntable
  (ctx, t) => {
    ctx.fillStyle = '#0C0A13'; ctx.fillRect(0, 0, PW, PH);
    const drop = 1 + 0.16 * (1 - E.outExpo(seg(t, 0, 0.14)));
    ctx.fillStyle = '#1B1924'; ctx.beginPath(); ctx.arc(135, 246, 126, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(135, 246); ctx.scale(drop, drop);
    ctx.fillStyle = '#040405'; ctx.beginPath(); ctx.arc(0, 0, 114, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1; for (let r = 50; r < 112; r += 6) { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); }
    ctx.save(); ctx.rotate(t * 3.4); ctx.fillStyle = 'rgba(255,255,255,0.09)'; for (const a of [0, Math.PI]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 114, a - 0.26, a + 0.26); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = NIGHT.mag; ctx.beginPath(); ctx.arc(0, 0, 38, 0, TAU); ctx.fill(); ctx.fillStyle = '#12050C'; ctx.fillRect(-22, -5, 44, 4); ctx.fillRect(-14, 6, 28, 3); ctx.restore();
    ctx.fillStyle = '#0C0A13'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#C9CAD6'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(238, 92); ctx.lineTo(190, 196); ctx.stroke();
    ctx.fillStyle = '#E5E6EE'; ctx.save(); ctx.translate(186, 204); ctx.rotate(0.42); ctx.fillRect(-9, -6, 18, 28); ctx.restore();
    ctx.fillStyle = '#2A2833'; ctx.beginPath(); ctx.arc(238, 92, 15, 0, TAU); ctx.fill();
  },
  // the reveal
  (ctx, t) => {
    const g = ctx.createRadialGradient(135, 60, 10, 135, 120, 420); g.addColorStop(0, '#FF7CC0'); g.addColorStop(0.35, '#7A1F8F'); g.addColorStop(1, '#0B0920'); ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const baseA = ctx.globalAlpha;
    [[-0.62, NIGHT.cyan], [-0.3, NIGHT.mag], [0.02, '#FFFFFF'], [0.34, NIGHT.cyan], [0.66, NIGHT.mag]].forEach(([a0, col], k) => { const a = a0 + 0.1 * Math.sin(t * 5 + k * 1.7); ctx.fillStyle = col; ctx.globalAlpha = baseA * 0.2; ctx.beginPath(); ctx.moveTo(135, 20); ctx.lineTo(135 + Math.sin(a - 0.07) * 620, 20 + Math.cos(a - 0.07) * 620); ctx.lineTo(135 + Math.sin(a + 0.07) * 620, 20 + Math.cos(a + 0.07) * 620); ctx.closePath(); ctx.fill(); });
    ctx.restore();
    const R = rng(4); ctx.fillStyle = '#05040B'; ctx.strokeStyle = '#05040B'; ctx.lineCap = 'round';
    for (let row = 0; row < 2; row++) for (let i = 0; i < 7; i++) { const x = 8 + i * 43 + (row ? 20 : 0) + R.range(-6, 6), y = 392 + row * 44 + R.range(-8, 8) - 5 * Math.abs(Math.sin(t * 9 + i)); const r = 17 + row * 5; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.roundRect(x - r * 1.6, y + r * 0.8, r * 3.2, 140, r); ctx.fill(); if ((i + row) % 3 === 0) { ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(x + r, y + r); ctx.lineTo(x + r * 1.7, y - r * 2.4); ctx.stroke(); } }
  },
];
export const REF_LABELS = ['Quiet exterior', 'Wrist stamp', 'Record hits turntable', 'The reveal'];
/** reference frame i in a w x h box; lt = seconds since this reel cut began */
export function refFrame(ctx, i, w, h, lt = 0.3) {
  const s = Math.max(w / PW, h / PH) * (1 + 0.05 * clamp(lt / 0.6));
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-PW / 2, -PH / 2);
  REFS[i](ctx, lt); ctx.restore();
}

// ---------- full frames ----------
/** BEAT 20 · the finished frame takes the whole picture. lt 0..0.5 */
export function loudDoors(ctx, lt, env) {
  const W = 1920, H = 1080; const hits = [0, 0.1];
  const sh = hits.reduce((a, h, i) => { const s = shake(lt, h, 22, 0.16, i + 1); return [a[0] + s[0], a[1] + s[1]]; }, [0, 0]);
  ctx.save(); ctx.translate(sh[0], sh[1]);
  const neg = lt < 2 / 60 - 1e-6;                                  // the hit is a hard swap: two frames of negative, never a veil
  ctx.fillStyle = neg ? PAL.black : PAL.cream; ctx.fillRect(-60, -60, W + 120, H + 120);
  // the sun comes up behind the hour
  const sun = E.outBack(seg(lt, 0.12, 0.4), 1.4);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, 910); ctx.clip();
  ctx.fillStyle = PAL.orange; ctx.beginPath(); ctx.arc(1500, 910, 300 * sun, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.lineCap = 'butt'; ctx.beginPath(); for (let k = 0; k < 9; k++) { const a = Math.PI + (k + 0.5) * (Math.PI / 9); const r0 = 345 * sun + 20, r1 = r0 + (k % 2 ? 80 : 130) * seg(lt, 0.2, 0.4); ctx.moveTo(1500 + Math.cos(a) * r0, 910 + Math.sin(a) * r0); ctx.lineTo(1500 + Math.cos(a) * r1, 910 + Math.sin(a) * r1); } ctx.stroke();
  ctx.restore();
  // teal checker and the pink bar: noise before the type lands
  ctx.save(); ctx.translate(250, 250); const ck = lerp(1.5, 1, E.outExpo(seg(lt, 0, 0.12))); ctx.scale(ck, ck); ctx.rotate(lerp(-0.12, 0, E.outExpo(seg(lt, 0, 0.14)))); checker(ctx, -150, -150, 300, 300, 50, PAL.teal, null, (lt * 100) % 100, 0); ctx.restore();
  const bar = E.outExpo(seg(lt, 0.02, 0.22)); ctx.fillStyle = PAL.pink; ctx.fillRect(W - 1500 * bar, 180, 1500 * bar - 110, 40);
  ctx.fillStyle = PAL.black; ctx.fillRect(110, 910, (W - 220) * E.outExpo(seg(lt, 0.05, 0.3)), 6);
  const s1 = cached('c36:doorsA', () => fitSize(ctx, 'DOORS', 1500, FONT.black, -0.015));
  const s2 = s1;
  const slam = (h) => { const p = seg(lt, h, h + 0.1); return lt < h ? 0 : lerp(1.42, 1, E.outExpo(p)); };
  let k = slam(hits[0]);
  if (k) { ctx.save(); ctx.translate(960, 500); ctx.scale(k, k * (1 - 0.06 * E.bump(seg(lt, hits[0] + 0.03, hits[0] + 0.18)))); type(ctx, 'DOORS', 110 - 960, 0, { size: s1, tracking: -0.015, fill: neg ? PAL.cream : lt < hits[0] + 5 / 60 ? PAL.pink : PAL.black }); ctx.restore(); }
  k = slam(hits[1]);
  if (k) { ctx.save(); ctx.translate(700, 880); ctx.scale(k, k * (1 - 0.06 * E.bump(seg(lt, hits[1] + 0.03, hits[1] + 0.18)))); type(ctx, '6AM', 110 - 700, 0, { size: s2, tracking: -0.015, fill: lt < hits[1] + 3 / 60 ? PAL.black : PAL.pink }); ctx.restore(); }
  // the stamp
  const st = seg(lt, 0.05, 0.16);
  if (st > 0) { const pk = lerp(1.5, 1, E.outExpo(st)); ctx.save(); ctx.translate(1650, 300); ctx.scale(pk, pk); ctx.rotate(-0.22 + (lt - 0.05) * 0.4); stampRing(ctx, 0, 0, 118, 24, PAL.teal, 9); ringType(ctx, 'FRESH · LOUD · EARLY ·', 0, 0, 78, 0, { size: 27, fill: PAL.teal, tracking: 0.08 }); type(ctx, '6', 0, 24, { size: 70, align: 'center', fill: PAL.teal }); ctx.restore(); }
  micro(ctx, 'BAKERY — DOORS 6AM — NO GUEST LIST', 112, 960, { size: 20, fill: PAL.black, alpha: neg ? 0 : 1 });
  micro(ctx, 'S6 / THE REVEAL', W - 112, 960, { size: 20, fill: PAL.black, align: 'right', alpha: neg ? 0 : 1 });
  ctx.restore();
  void env;
}

/** the baker, cel-drawn. local space: face centre at the origin, face about 250 units tall */
function baker(ctx, { talk = 0, px = 1, blinkK = 0 } = {}) {
  const lw = clamp(4.6 / px, 3.4, 12); const skin = PAL.orange, shade = '#D24C07';
  const fill = (d, col, w = lw) => { const p = typeof d === 'string' ? cached('c36bk:' + d, () => new Path2D(d)) : d; if (col) { ctx.fillStyle = col; ctx.fill(p); } if (w) { ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(p); } return p; };
  // bun behind the head
  ctx.fillStyle = '#0C0B10'; ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(8, -168, 54, 0, TAU); ctx.fill(); ctx.stroke();
  // shoulders (black tee), apron straps and bib
  fill('M -330 520 C -330 330 -230 252 -92 226 L 92 226 C 230 252 330 330 330 520 Z', '#0B0B0D');
  fill('M -66 222 L -40 222 L -86 326 L -118 326 Z', PAL.cream); fill('M 66 222 L 40 222 L 86 326 L 118 326 Z', PAL.cream);
  const bib = fill('M -126 318 L 126 318 L 142 520 L -142 520 Z', PAL.cream, 0);
  ctx.save(); ctx.clip(bib); halftone(ctx, { x: -150, y: 310, w: 300, h: 220, color: PAL.pink, pitch: 12, ang: 0, r0: 0, r1: 0.5, d0: 10, d1: 150, alpha: 0.9 }); ctx.restore(); fill(bib, null);
  // neck
  const neck = fill('M -44 118 L -48 232 C -22 252 22 252 48 232 L 44 118 Z', skin, 0);
  ctx.save(); ctx.clip(neck); ctx.fillStyle = shade; ctx.beginPath(); ctx.ellipse(0, 132, 70, 46, 0, 0, TAU); ctx.fill(); ctx.restore(); fill(neck, null);
  // ears, head
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 112, 16, 17, 26, 0, 0, TAU); ctx.fillStyle = skin; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke(); }
  const head = new Path2D(); head.ellipse(0, 6, 112, 134, 0, 0, TAU); fill(head, skin, 0);
  ctx.save(); ctx.clip(head); ctx.fillStyle = shade; ctx.beginPath(); ctx.ellipse(-150, 40, 90, 170, 0.1, 0, TAU); ctx.fill();
  // hair cap and a pink band
  ctx.fillStyle = '#0C0B10'; ctx.beginPath(); ctx.ellipse(0, -132, 150, 96, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = PAL.pink; ctx.beginPath(); ctx.moveTo(-130, -40); ctx.quadraticCurveTo(0, -100, 130, -40); ctx.lineTo(130, -12); ctx.quadraticCurveTo(0, -72, -130, -12); ctx.closePath(); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.8; ctx.stroke();
  ctx.restore(); fill(head, null);
  // face
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineCap = 'round';
  const ey = 18, eh = lerp(13, 1.5, blinkK);
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 42, ey, 10, eh, 0, 0, TAU); ctx.fill(); if (blinkK < 0.5) { ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.arc(sx * 42 + 3, ey - 4, 3, 0, TAU); ctx.fill(); ctx.fillStyle = INK; } }
  ctx.lineWidth = lw * 1.25; ctx.beginPath(); ctx.moveTo(-62, -10 - 4 * talk); ctx.quadraticCurveTo(-42, -22 - 6 * talk, -22, -12); ctx.moveTo(62, -10 - 4 * talk); ctx.quadraticCurveTo(42, -22 - 6 * talk, 22, -12); ctx.stroke();
  ctx.lineWidth = lw * 0.9; ctx.beginPath(); ctx.moveTo(4, 30); ctx.quadraticCurveTo(14, 52, 0, 58); ctx.stroke();
  const mo = lerp(7, 30, talk), mw = lerp(34, 28, talk);
  const mouth = new Path2D(); mouth.moveTo(-mw, 88); mouth.quadraticCurveTo(0, 88 - 6, mw, 88); mouth.quadraticCurveTo(mw * 0.8, 88 + mo * 1.5, 0, 88 + mo * 1.5); mouth.quadraticCurveTo(-mw * 0.8, 88 + mo * 1.5, -mw, 88); mouth.closePath();
  ctx.fillStyle = '#2A0A14'; ctx.fill(mouth); ctx.save(); ctx.clip(mouth); ctx.fillStyle = PAL.cream; ctx.fillRect(-mw, 82, mw * 2, 6 + 4 * talk); ctx.fillStyle = PAL.pink; ctx.beginPath(); ctx.ellipse(0, 88 + mo * 1.5, mw * 0.6, mo * 0.6, 0, 0, TAU); ctx.fill(); ctx.restore(); ctx.lineWidth = lw; ctx.stroke(mouth);
  // flour on the cheek
  const R = rng(6); ctx.fillStyle = PAL.cream; for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(66 + R.range(-20, 20), 58 + R.range(-14, 14), R.range(1.6, 4.4), 0, TAU); ctx.fill(); }
}

/** HUMAN-LED · a baker to camera, captions on the words, a punch-in on the word that matters */
export function humanLed(ctx, w, h, lt) {
  const u = Math.min(w / 1920, h / 1080) * (w < h ? 1.55 : 1); const cx = w / 2;
  const WORDS = ['WE', 'OPEN', 'AT', 'SIX.']; const wi = Math.min(3, Math.floor(lt / 0.125));
  const punch = lt >= 0.375 ? lerp(1.3, 1.2, E.outExpo(seg(lt, 0.375, 0.47))) : 1 + 0.02 * (lt / 0.375);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.fillStyle = PAL.teal; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.translate(cx, h * 0.4); ctx.scale(punch, punch); ctx.translate(-cx, -h * 0.4);
  // the wall behind her: a cream disc and a shelf of loaves
  ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.arc(cx + 30 * u, h * 0.4, 330 * u, 0, TAU); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx + 30 * u, h * 0.4, 330 * u, 0, TAU); ctx.clip(); halftone(ctx, { x: cx - 320 * u, y: h * 0.4 - 340 * u, w: 720 * u, h: 700 * u, color: PAL.pink, pitch: 15 * u, ang: 0, r0: 0, r1: 0.46, d0: cx + 40 * u, d1: cx + 360 * u }); ctx.restore();
  if (w > h) { ctx.fillStyle = PAL.black; ctx.fillRect(0, h * 0.5, cx - 420 * u, 8 * u); ctx.fillRect(cx + 470 * u, h * 0.5, w, 8 * u);
    for (const [x, rw, col] of [[190, 120, PAL.orange], [420, 90, PAL.cream], [1560, 130, PAL.orange], [1790, 96, PAL.cream]]) { ctx.beginPath(); ctx.ellipse((x * w) / 1920, h * 0.5, rw * u, rw * 0.62 * u, 0, Math.PI, TAU); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5 * u; ctx.lineJoin = 'round'; ctx.stroke(); } }
  const l2 = Math.floor(lt * 30 + 1e-6) / 30;                      // character on twos
  const talk = 0.5 + 0.5 * Math.sin(l2 * 50 + 0.6);
  const s = u * 1.36; ctx.save(); ctx.translate(cx, h * 0.4 + 6 * u * Math.sin(l2 * 14)); ctx.rotate(0.02 * Math.sin(l2 * 11)); ctx.scale(s, s); baker(ctx, { talk, px: s }); ctx.restore();
  ctx.restore();
  // captions: the spoken word sits in a pink block
  const lines = w > h ? [WORDS] : [WORDS.slice(0, 2), WORDS.slice(2)];
  const size = w > h ? 104 * u : 118 * u; const gap = size * 0.3; let idx = 0;
  lines.forEach((ln, li) => {
    ctx.font = `${size}px "${FONT.black}"`; const ws = ln.map((s2) => ctx.measureText(s2).width); const total = ws.reduce((a, b) => a + b, 0) + gap * (ln.length - 1);
    let x = cx - total / 2; const y = (w > h ? h * 0.845 : h * 0.84) + li * size * 1.12;
    ln.forEach((s2, k) => {
      const on = idx === wi; const pk = on ? lerp(1.22, 1, E.outExpo(seg(lt - wi * 0.125, 0, 0.09))) : 1;
      ctx.save(); ctx.translate(x + ws[k] / 2, y - size * 0.36); ctx.scale(pk, pk); ctx.translate(-(x + ws[k] / 2), -(y - size * 0.36));
      if (on) { ctx.fillStyle = PAL.pink; ctx.beginPath(); ctx.roundRect(x - size * 0.14, y - size * 0.9, ws[k] + size * 0.28, size * 1.12, size * 0.12); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = size * 0.05; ctx.stroke(); }
      ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = size * 0.13; ctx.font = `${size}px "${FONT.black}"`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      if (!on) ctx.strokeText(s2, x, y); ctx.fillStyle = idx <= wi ? PAL.cream : 'rgba(239,231,213,0.5)'; ctx.fillText(s2, x, y);
      ctx.restore(); x += ws[k] + gap; idx++;
    });
  });
  ctx.restore();
}

/** a bloomer loaf, base centred on the origin, about 440 wide */
function loaf(ctx, lw) {
  const body = new Path2D('M -220 0 C -252 -130 -150 -204 0 -204 C 150 -204 252 -130 220 0 Z');
  ctx.fillStyle = PAL.orange; ctx.fill(body);
  ctx.save(); ctx.clip(body); ctx.fillStyle = '#D24C07'; ctx.beginPath(); ctx.ellipse(40, 40, 300, 90, 0, 0, TAU); ctx.fill();
  halftone(ctx, { x: -240, y: -210, w: 480, h: 220, color: PAL.cream, pitch: 13, ang: Math.PI, r0: 0, r1: 0.46, d0: 30, d1: 250, alpha: 0.85 });
  ctx.strokeStyle = PAL.cream; ctx.lineWidth = 15; ctx.lineCap = 'round'; ctx.beginPath(); for (const x of [-120, -30, 60, 150]) { ctx.moveTo(x - 26, -70); ctx.quadraticCurveTo(x - 4, -140, x + 34, -150); } ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.7; ctx.beginPath(); for (const x of [-120, -30, 60, 150]) { ctx.moveTo(x - 26, -70); ctx.quadraticCurveTo(x - 4, -140, x + 34, -150); } ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(body);
}
/** LAUNCH · the product, lit, withheld for a moment, then named */
export function launch(ctx, w, h, lt) {
  const u = w < h ? w / 1000 : Math.min(w / 1920, h / 1080) * 1.18; const cx = w / 2; const cy = h * (w < h ? 0.4 : 0.415);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.fillStyle = PAL.black; ctx.fillRect(0, 0, w, h);
  const sh = shake(lt, 0.12, 16 * u, 0.18, 3); ctx.translate(sh[0], sh[1]);
  const disc = E.outBack(seg(lt, 0, 0.3), 1.3);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, 470 * u * disc, 0, TAU); ctx.clip(); halftone(ctx, { x: cx - 480 * u, y: cy - 480 * u, w: 960 * u, h: 960 * u, color: PAL.pink, pitch: 16 * u, ang: Math.PI / 2, r0: 0.5, r1: 0.04, d0: cy - 100 * u, d1: cy + 470 * u, rot: 0.5 }); ctx.restore();
  ctx.fillStyle = PAL.pink; ctx.beginPath(); ctx.arc(cx, cy, 300 * u * disc, 0, TAU); ctx.fill();
  // plinth
  const py = cy + 196 * u; ctx.fillStyle = '#CFC6B0'; ctx.strokeStyle = INK; ctx.lineWidth = 6 * u; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(cx - 330 * u, py); ctx.lineTo(cx - 330 * u, py + 74 * u); ctx.ellipse(cx, py + 74 * u, 330 * u, 46 * u, 0, Math.PI, 0, true); ctx.lineTo(cx + 330 * u, py); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.ellipse(cx, py, 330 * u, 46 * u, 0, 0, TAU); ctx.fill(); ctx.stroke();
  // the loaf drops, squashes, settles
  const hit = 0.12; const fall = E.inQuad(seg(lt, 0, hit)); const q = lt - hit;
  const sq = q < 0 ? 1 + 0.12 * fall : 1 - 0.16 * Math.exp(-14 * q) * Math.cos(34 * q);
  ctx.fillStyle = 'rgba(23,20,26,0.28)'; ctx.beginPath(); ctx.ellipse(cx, py + 2 * u, 230 * u * lerp(0.5, 1, fall), 26 * u * lerp(0.5, 1, fall), 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(cx, py - 6 * u + lerp(-760 * u, 0, fall)); ctx.scale(u * (2 - sq), u * sq); loaf(ctx, 6.5); ctx.restore();
  if (q > 0 && q < 0.2) { ctx.strokeStyle = PAL.cream; ctx.lineWidth = 6 * u; ctx.lineCap = 'butt'; ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI + (k + 0.5) * (Math.PI / 8); const r0 = (300 + q * 900) * u, r1 = r0 + 80 * u * (1 - q / 0.2); ctx.moveTo(cx + Math.cos(a) * r0, py - 60 * u + Math.sin(a) * r0 * 0.8); ctx.lineTo(cx + Math.cos(a) * r1, py - 60 * u + Math.sin(a) * r1 * 0.8); } ctx.stroke(); }
  // name
  const lines = w > h ? ['THE 6AM LOAF'] : ['THE 6AM', 'LOAF'];
  const size = w > h ? 142 * u : 178 * u; const tp = seg(lt, 0.1, 0.22);
  lines.forEach((ln, li) => { const y = (w > h ? h * 0.905 : h * 0.82) + li * size * 1.0; type(ctx, ln, cx, y, { size, align: 'center', tracking: lerp(0.12, -0.01, E.outExpo(tp)), fill: PAL.cream, each: () => ({ alpha: clamp(tp * 3) }) }); });
  type(ctx, 'INTRODUCING', cx, w > h ? h * 0.125 : h * 0.1, { size: 26 * u, family: FONT.bold, align: 'center', tracking: 0.46, fill: PAL.cream, each: (g, i) => ({ alpha: seg(lt, 0.02 + i * 0.012, 0.1 + i * 0.012) }) });
  ctx.restore();
}
