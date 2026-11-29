// handmade/engine/gfx.mjs — the graphic vocabulary: type, halftone, checker, stamp rings,
// shards, barcodes, UI ticks, paper grain. Everything is drawn, nothing is a bitmap asset.
import { createCanvas, Path2D, cached, rng, TAU, clamp, lerp, E } from './core.mjs';

export const PAL = {
  cream: '#EFE7D5', paper: '#F5EFE1', black: '#0A0A0B', ink: '#141314',
  pink: '#E40475', teal: '#17B389', orange: '#F2600F', blue: '#3D46E3',
  ghost: '#F1AFBA', white: '#FFFFFF', brown: '#A6642B',
};
export const FONT = { cond: 'Anton Regular', black: 'Montserrat Black', xbold: 'Montserrat ExtraBold', bold: 'Montserrat Bold', semi: 'Montserrat SemiBold', med: 'Montserrat Medium', mono: 'JBMono', monoB: 'JBMono Bold', ui: 'Inter' };

// ---------- type ----------
export function setFont(ctx, size, family = FONT.black) { ctx.font = `${size}px "${family}"`; }
/** per-glyph layout with tracking (em). returns { glyphs:[{ch,x,w}], width } with x from 0 */
export function layout(ctx, str, size, family = FONT.black, tracking = 0) {
  setFont(ctx, size, family);
  const glyphs = []; let x = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]; const w = ctx.measureText(ch).width;
    // kerning-aware advance: width of pair minus width of next
    let adv = w;
    if (i + 1 < str.length) adv = ctx.measureText(ch + str[i + 1]).width - ctx.measureText(str[i + 1]).width;
    glyphs.push({ ch, x, w });
    x += adv + tracking * size;
  }
  const width = glyphs.length ? glyphs[glyphs.length - 1].x + glyphs[glyphs.length - 1].w : 0;
  return { glyphs, width, size, family };
}
/** cap height / metrics for vertical placement of all-caps display type */
export function capMetrics(ctx, size, family = FONT.black) {
  setFont(ctx, size, family);
  const m = ctx.measureText('HNE');
  return { ascent: m.actualBoundingBoxAscent, descent: m.actualBoundingBoxDescent, cap: m.actualBoundingBoxAscent };
}
/** font size so that `str` spans `width` */
export function fitSize(ctx, str, width, family = FONT.black, tracking = 0) {
  const L = layout(ctx, str, 1000, family, tracking);
  return (1000 * width) / L.width;
}
/** draw text; align: left|center|right, y is the baseline. opts.each(g,i) may return {dx,dy,sx,sy,rot,alpha,fill} per glyph */
export function type(ctx, str, x, y, { size = 100, family = FONT.black, fill = PAL.black, stroke, lw = 4, align = 'left', tracking = 0, each, hs = 1 } = {}) {
  const L = layout(ctx, str, size, family, tracking);
  if (hs !== 1) { // condense or extend the whole line about its anchor
    ctx.save(); ctx.translate(x, 0); ctx.scale(hs, 1); ctx.translate(-x, 0);
    const r = type(ctx, str, x, y, { size, family, fill, stroke, lw: lw / hs, align, tracking, each });
    ctx.restore(); return { ...r, x0: x + (r.x0 - x) * hs, width: r.width * hs, hs };
  }
  const x0 = align === 'center' ? x - L.width / 2 : align === 'right' ? x - L.width : x;
  setFont(ctx, size, family);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const cap = capMetrics(ctx, size, family).cap;
  L.glyphs.forEach((g, i) => {
    const m = each ? each(g, i, L) || {} : {};
    if (m.skip) return;
    ctx.save();
    const gx = x0 + g.x + g.w / 2, gy = y; // pivot: bottom-centre of glyph
    ctx.translate(gx + (m.dx || 0), gy + (m.dy || 0));
    if (m.rot) { ctx.translate(0, -cap / 2); ctx.rotate(m.rot); ctx.translate(0, cap / 2); }
    if (m.sx != null || m.sy != null) ctx.scale(m.sx ?? 1, m.sy ?? 1);
    if (m.alpha != null) ctx.globalAlpha *= m.alpha;
    const f = m.fill || fill;
    if (f) { ctx.fillStyle = f; ctx.fillText(g.ch, -g.w / 2, 0); }
    const s = m.stroke || stroke;
    if (s) { ctx.strokeStyle = s; ctx.lineWidth = m.lw || lw; ctx.lineJoin = 'round'; ctx.strokeText(g.ch, -g.w / 2, 0); }
    ctx.restore();
  });
  return { x0, width: L.width, cap, glyphs: L.glyphs };
}
/** text on a circle, reading clockwise, centred on angle a0 (radians, 0 = top) */
export function ringType(ctx, str, cx, cy, r, a0, { size = 80, family = FONT.black, fill = PAL.black, tracking = 0.02, inside = false } = {}) {
  const L = layout(ctx, str, size, family, tracking);
  setFont(ctx, size, family); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center'; ctx.fillStyle = fill;
  const total = L.width / r;
  L.glyphs.forEach((g) => {
    const a = a0 - total / 2 + (g.x + g.w / 2) / r;
    ctx.save();
    ctx.translate(cx + Math.sin(a) * r, cy - Math.cos(a) * r);
    ctx.rotate(a + (inside ? Math.PI : 0));
    ctx.fillText(g.ch, 0, 0);
    ctx.restore();
  });
  return total;
}

// ---------- surfaces ----------
/** flat fill of the whole frame */
export function bg(ctx, env, color) { ctx.fillStyle = color; ctx.fillRect(-50, -50, env.width + 100, env.height + 100); }

/** checkerboard, cell px, with optional pixel offset */
export function checker(ctx, x, y, w, h, cell, a, b, ox = 0, oy = 0) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (b) { ctx.fillStyle = b; ctx.fillRect(x, y, w, h); }
  ctx.fillStyle = a;
  const i0 = Math.floor((-ox) / cell) - 1, j0 = Math.floor((-oy) / cell) - 1;
  for (let j = j0; j * cell + oy < h + cell; j++) for (let i = i0; i * cell + ox < w + cell; i++) {
    if ((i + j) & 1) continue;
    ctx.fillRect(Math.round(x + i * cell + ox), Math.round(y + j * cell + oy), cell, cell);
  }
  ctx.restore();
}

/** halftone dot field inside the current clip. grad: dot radius goes r0 → r1 along direction `ang` between d0..d1 (px along that axis) */
export function halftone(ctx, { x, y, w, h, color = PAL.pink, pitch = 9, ang = 0, r0 = 0.5, r1 = 0, d0 = 0, d1 = 100, rot = Math.PI / 4, alpha = 1 }) {
  ctx.save(); ctx.fillStyle = color; ctx.globalAlpha *= alpha;
  const cx = x + w / 2, cy = y + h / 2, R = Math.hypot(w, h) / 2 + pitch;
  const ca = Math.cos(rot), sa = Math.sin(rot), ga = Math.cos(ang), gs = Math.sin(ang);
  ctx.beginPath();
  for (let v = -R; v <= R; v += pitch) for (let u = -R; u <= R; u += pitch) {
    const px = cx + u * ca - v * sa, py = cy + u * sa + v * ca;
    if (px < x - pitch || px > x + w + pitch || py < y - pitch || py > y + h + pitch) continue;
    const d = px * ga + py * gs;
    const k = clamp((d - d0) / (d1 - d0));
    const r = lerp(r0, r1, k) * pitch;
    if (r < 0.35) continue;
    ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU);
  }
  ctx.fill(); ctx.restore();
}

/** rough rubber-stamp ring (cached bitmap), like a coffee-ring / ink stamp */
export function stampRing(ctx, cx, cy, r, thick, color, seed = 3, alpha = 1) {
  const key = `stamp:${Math.round(r)}:${Math.round(thick)}:${color}:${seed}`;
  const c = cached(key, () => {
    const S = Math.ceil((r + thick) * 2 + 8); const cv = createCanvas(S, S); const x = cv.getContext('2d'); const R = rng(seed);
    x.translate(S / 2, S / 2);
    // body: many overlapping arcs with wobbling radius and width
    x.strokeStyle = color; x.lineCap = 'butt';
    for (let i = 0; i < 260; i++) {
      const a = R() * TAU, len = R.range(0.05, 0.5);
      x.globalAlpha = R.range(0.35, 1);
      x.lineWidth = thick * R.range(0.25, 1.0);
      x.beginPath(); x.arc(R.range(-1.5, 1.5), R.range(-1.5, 1.5), r + R.range(-thick * 0.28, thick * 0.28), a, a + len); x.stroke();
    }
    // wear: punch speckles and scratches out of it
    x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 1;
    const specks = Math.round(260 + r * 2.2);
    for (let i = 0; i < specks; i++) {
      const a = R() * TAU, rr = r + R.range(-thick * 0.75, thick * 0.75), s = R.range(0.6, Math.min(4.5, thick * 0.1));
      x.beginPath(); x.arc(Math.cos(a) * rr, Math.sin(a) * rr, s, 0, TAU); x.fill();
    }
    for (let i = 0; i < 40; i++) {
      const a = R() * TAU, rr = r + R.range(-thick * 0.6, thick * 0.6);
      x.lineWidth = R.range(0.8, 2.4); x.beginPath(); x.arc(0, 0, rr, a, a + R.range(0.05, 0.3)); x.stroke();
    }
    return cv;
  });
  ctx.save(); ctx.globalAlpha *= alpha; ctx.drawImage(c, cx - c.width / 2, cy - c.height / 2); ctx.restore();
}

/** barcode block */
export function barcode(ctx, x, y, w, h, seed = 7, color = PAL.black, density = 1) {
  const R = rng(seed); ctx.fillStyle = color; let px = x;
  while (px < x + w) { const bw = R.pick([2, 2, 3, 4, 6, 8]) * density; const gap = R.pick([2, 3, 3, 5]) * density; if (px + bw > x + w) break; ctx.fillRect(Math.round(px), y, Math.round(bw), h); px += bw + gap; }
}

/** tiny technical label */
export function micro(ctx, str, x, y, { size = 13, fill = PAL.black, family = FONT.monoB, align = 'left', alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.font = `${size}px "${family}"`; ctx.fillStyle = fill; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(str, x, y); ctx.restore();
}
/** corner brackets around a box */
export function brackets(ctx, x, y, w, h, len = 26, color = PAL.black, lw = 3) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'butt'; ctx.beginPath();
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { ctx.moveTo(cx + sx * len, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * len); }
  ctx.stroke(); ctx.restore();
}
/** registration cross */
export function cross(ctx, x, y, s = 10, color = PAL.black, lw = 2) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke(); ctx.restore(); }

// ---------- shards ----------
/** deterministic set of triangle shards around (0,0). each: {a, d, s, rot, col, spin, pts} */
export function makeShards(n, seed, colors, { rMin = 80, rMax = 900, sMin = 40, sMax = 260 } = {}) {
  const R = rng(seed); const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + R.range(-0.25, 0.25); const s = R.range(sMin, sMax);
    const pts = [0, 1, 2].map((k) => { const pa = (k / 3) * TAU + R.range(-0.5, 0.5); const pr = s * R.range(0.45, 1); return [Math.cos(pa) * pr, Math.sin(pa) * pr * R.range(0.5, 1)]; });
    out.push({ a, d: R.range(rMin, rMax), s, rot: R.range(0, TAU), spin: R.range(-3, 3), col: colors[i % colors.length], pts, z: R() });
  }
  return out;
}
/** p: 0 = packed at centre, 1 = fully flown out */
export function drawShards(ctx, shards, cx, cy, p, { scale = 1, alpha = 1, outline = false, dist = 1 } = {}) {
  for (const s of shards) {
    const d = s.d * dist * p; const x = cx + Math.cos(s.a) * d, y = cy + Math.sin(s.a) * d;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.rotate(s.rot + s.spin * p); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.moveTo(s.pts[0][0], s.pts[0][1]); ctx.lineTo(s.pts[1][0], s.pts[1][1]); ctx.lineTo(s.pts[2][0], s.pts[2][1]); ctx.closePath();
    ctx.fillStyle = s.col; ctx.fill();
    if (outline) { ctx.strokeStyle = PAL.black; ctx.lineWidth = 2.5 / scale; ctx.lineJoin = 'round'; ctx.stroke(); }
    ctx.restore();
  }
}

// ---------- speed lines ----------
export function speedLines(ctx, x, y, w, h, t, { n = 22, color = PAL.black, seed = 5, dir = -1, len = [120, 520], lw = [2, 7], speed = 3200, alpha = 1 } = {}) {
  const R = rng(seed); ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const yy = y + R() * h, L = R.range(len[0], len[1]), ph = R(), sp = speed * R.range(0.6, 1.4), span = w + L * 2;
    let xx = ((ph * span + t * sp) % span) - L; if (dir < 0) xx = w - xx - L;
    ctx.lineWidth = R.range(lw[0], lw[1]); ctx.beginPath(); ctx.moveTo(x + xx, yy); ctx.lineTo(x + xx + L, yy); ctx.stroke();
  }
  ctx.restore();
}

// ---------- finishing ----------
/** paper tooth + print grain over the whole frame; boils every 3 frames */
export function grain(ctx, env, { amount = 0.07, tooth = 0.05 } = {}) {
  const tile = cached('grain-tile', () => {
    const S = 512; const cv = createCanvas(S, S); const x = cv.getContext('2d'); const id = x.createImageData(S, S); const R = rng(99);
    for (let i = 0; i < S * S; i++) { const v = 128 + (R() + R() + R() - 1.5) * 150; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = clamp(v, 0, 255); id.data[i * 4 + 3] = 255; }
    x.putImageData(id, 0, 0); return cv;
  });
  const f = Math.floor((env.frame || 0) / 3); const R = rng(f + 11);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = amount;
  const ox = -Math.floor(R() * 512), oy = -Math.floor(R() * 512);
  for (let y = oy; y < H; y += 512) for (let x = ox; x < W; x += 512) ctx.drawImage(tile, x, y);
  if (tooth > 0) { // static, larger paper fibre
    ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = tooth;
    ctx.drawImage(tile, 0, 0, 512, 512, 0, 0, W, H);
  }
  ctx.restore();
}
/** full-frame flash (shutter / overexpose) */
export function flash(ctx, env, color, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = color; ctx.fillRect(-50, -50, env.width + 100, env.height + 100); ctx.restore(); }

/** cheap RGB split of whatever has been drawn so far on ctx (uses a snapshot canvas) */
export function rgbSplit(ctx, env, snap, dx, a = 1) {
  if (Math.abs(dx) < 0.5) return;
  const W = ctx.canvas.width, H = ctx.canvas.height, k = W / env.width;
  const sx = snap.getContext('2d'); sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'copy'; sx.drawImage(ctx.canvas, 0, 0, W, H, 0, 0, snap.width, snap.height);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a;
  // red channel right, cyan left, via multiply-tinted copies composited with 'lighter' over black
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const tint = (col, off) => { const [tc, tx] = [snap.__t || (snap.__t = createCanvas(snap.width, snap.height)), null]; const t2 = tc.getContext('2d'); t2.setTransform(1, 0, 0, 1, 0, 0); t2.globalCompositeOperation = 'copy'; t2.drawImage(snap, 0, 0); t2.globalCompositeOperation = 'multiply'; t2.fillStyle = col; t2.fillRect(0, 0, tc.width, tc.height); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(tc, off * k, 0, W, H); };
  tint('#ff0000', dx); tint('#00ff00', 0); tint('#0000ff', -dx);
  ctx.restore();
}

// ---------- brand marks ----------
/** Nike Swoosh as a path in a 24-unit box (y from 7.8 to 16.2). */
const SWOOSH_D = 'M24 7.8L6.442 15.276c-1.456.616-2.679.925-3.668.925-1.12 0-1.933-.392-2.437-1.177-.317-.504-.41-1.143-.28-1.918.13-.775.476-1.6 1.036-2.478.467-.71 1.232-1.643 2.297-2.8a6.122 6.122 0 00-.784 1.848c-.28 1.195-.028 2.072.756 2.632.373.261.886.392 1.54.392.522 0 1.11-.084 1.764-.252L24 7.8z';
export function swoosh(ctx, cx, cy, w, { fill = PAL.black, stroke, lw = 3, rot = 0, flip = false } = {}) {
  const p = cached('swoosh', () => new Path2D(SWOOSH_D));
  const s = w / 24;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(flip ? -s : s, s); ctx.translate(-12, -12);
  if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw / s; ctx.lineJoin = 'round'; ctx.stroke(p); }
  ctx.restore();
}
