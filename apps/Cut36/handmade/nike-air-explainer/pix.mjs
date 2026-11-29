// pix.mjs — a tiny software rasteriser for true pixel art.
// Everything is drawn without anti-aliasing into a 270x480 buffer and scaled x4 by the film.
// Shapes are vector (so the camera can move smoothly, as in the reference) but every frame is
// re-rasterised on the pixel grid with flat tones, ordered dither and 1 px outlines.
import { createCanvas } from '../engine/core.mjs';

// ---------- colour (uint32, ImageData byte order: R,G,B,A little-endian) ----------
export const hex = (h) => { const n = parseInt(h.slice(1), 16); return ((255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | (n >> 16)) >>> 0; };
export function mixc(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b;
  const ar = a & 255, ag = (a >> 8) & 255, ab = (a >> 16) & 255, br = b & 255, bg = (b >> 8) & 255, bb = (b >> 16) & 255;
  return ((255 << 24) | (Math.round(ab + (bb - ab) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ar + (br - ar) * t)) >>> 0;
}
/** screen blend (for glows) */
export function screenc(a, b, t) {
  const ar = a & 255, ag = (a >> 8) & 255, ab = (a >> 16) & 255, br = (b & 255) * t, bg = ((b >> 8) & 255) * t, bb = ((b >> 16) & 255) * t;
  const f = (x, y) => Math.round(255 - ((255 - x) * (255 - y)) / 255);
  return ((255 << 24) | (f(ab, bb) << 16) | (f(ag, bg) << 8) | f(ar, br)) >>> 0;
}

// ---------- affine: [a,b,c,d,e,f] => x' = a x + c y + e, y' = b x + d y + f ----------
export const A = {
  id: () => [1, 0, 0, 1, 0, 0],
  /** apply n first, then m */
  mul: (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]],
  tr: (x, y) => [1, 0, 0, 1, x, y],
  sc: (sx, sy = sx) => [sx, 0, 0, sy, 0, 0],
  rot: (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; },
  ap: (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]],
  inv: (m) => { const det = m[0] * m[3] - m[1] * m[2]; return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]; },
  chain: (...ms) => ms.reduce((acc, m) => A.mul(acc, m)),
};

// ---------- paths ----------
const pathCache = new Map();
/** SVG path (M L H V C S Q Z, absolute or relative; arcs become chords) -> contours of [x,y], curves flattened */
export function parsePath(d, seg = 10) {
  const key = d + '|' + seg; if (pathCache.has(key)) return pathCache.get(key);
  const tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g); const out = []; let cur = null; let i = 0; let x = 0, y = 0, sx = 0, sy = 0, cmd = 'M', px = 0, py = 0;
  const num = () => parseFloat(tok[i++]);
  const cubic = (x1, y1, x2, y2, x3, y3) => { for (let k = 1; k <= seg; k++) { const t = k / seg, u = 1 - t; cur.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]); } px = x2; py = y2; x = x3; y = y3; };
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase() && cmd !== 'z'; const ox = rel ? x : 0, oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': x = ox + num(); y = oy + num(); cur = [[x, y]]; out.push(cur); sx = x; sy = y; cmd = rel ? 'l' : 'L'; px = x; py = y; break;
      case 'L': x = ox + num(); y = oy + num(); cur.push([x, y]); px = x; py = y; break;
      case 'H': x = ox + num(); cur.push([x, y]); px = x; py = y; break;
      case 'V': y = oy + num(); cur.push([x, y]); px = x; py = y; break;
      case 'C': { const a = num(), b = num(), c = num(), e = num(), f = num(), g = num(); cubic(ox + a, oy + b, ox + c, oy + e, ox + f, oy + g); break; }
      case 'S': { const c = num(), e = num(), f = num(), g = num(); cubic(2 * x - px, 2 * y - py, ox + c, oy + e, ox + f, oy + g); break; }
      case 'Q': { const a = num(), b = num(), f = num(), g = num(); const qx = ox + a, qy = oy + b, ex = ox + f, ey = oy + g; cubic(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey); break; }
      case 'A': { num(); num(); num(); num(); num(); x = ox + num(); y = oy + num(); cur.push([x, y]); px = x; py = y; break; }
      case 'Z': x = sx; y = sy; px = x; py = y; break;
      default: throw new Error('path cmd ' + cmd);
    }
  }
  pathCache.set(key, out); return out;
}
/** split long edges so a non-linear deformation bends them smoothly */
export function densify(contours, maxLen = 2) {
  return contours.map((c) => { const o = []; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; o.push(p); const L = Math.hypot(q[0] - p[0], q[1] - p[1]); const n = Math.ceil(L / maxLen); for (let k = 1; k < n; k++) o.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); } return o; });
}
export const mapPts = (contours, fn) => contours.map((c) => c.map(fn));
export const xf = (contours, m) => contours.map((c) => c.map((p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]));
/** closed polygon of an ellipse */
export function ellipsePts(cx, cy, rx, ry, n = 28, rot = 0) { const o = []; const c = Math.cos(rot), s = Math.sin(rot); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; const x = Math.cos(a) * rx, y = Math.sin(a) * ry; o.push([cx + x * c - y * s, cy + x * s + y * c]); } return [o]; }
/** rounded rectangle polygon */
export function rrectPts(x, y, w, h, r, n = 5) { const o = []; const corner = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * (Math.PI / 2); o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } }; corner(x + w - r, y + r, -Math.PI / 2); corner(x + w - r, y + h - r, 0); corner(x + r, y + h - r, Math.PI / 2); corner(x + r, y + r, Math.PI); return [o]; }
/** polygon of a thick polyline (butt caps) */
export function strokePts(pts, w) { const L = [], R = []; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; L.push([pts[i][0] + (nx * w) / 2, pts[i][1] + (ny * w) / 2]); R.push([pts[i][0] - (nx * w) / 2, pts[i][1] - (ny * w) / 2]); } return [L.concat(R.reverse())]; }

// ---------- dither ----------
const B2 = [0.125, 0.625, 0.875, 0.375];
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const th2 = (x, y) => B2[((y & 1) << 1) | (x & 1)];
export const th4 = (x, y) => B4[((y & 3) << 2) | (x & 3)];
/** tone bands along a line a->b (screen px). cols.length = at.length + 1; dw = dither width in s units */
export function bands(a, b, cols, at, dw = 0.12, th = th2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; const kx = dx / L2, ky = dy / L2, k0 = -(a[0] * kx + a[1] * ky); const n = at.length;
  return (x, y) => { const s = (x + 0.5) * kx + (y + 0.5) * ky + k0; let i = 0; for (let k = 0; k < n; k++) { const d = (s - at[k]) / dw + 0.5; if (d >= 1) i = k + 1; else if (d > 0 && d > th(x, y)) i = k + 1; } return cols[i]; };
}
/** tone bands by distance from a point */
export function radial(c, r, cols, at, dw = 0.12, th = th2) {
  const n = at.length;
  return (x, y) => { const s = Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]) / r; let i = 0; for (let k = 0; k < n; k++) { const d = (s - at[k]) / dw + 0.5; if (d >= 1) i = k + 1; else if (d > 0 && d > th(x, y)) i = k + 1; } return cols[i]; };
}

// ---------- the buffer ----------
export class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.buf = new Uint32Array(w * h); this.stampBuf = new Uint32Array(w * h); this.stamp = 0; this.masks = []; this.maskUsed = 0; this.canvas = null; }
  clear(c) { this.buf.fill(c); this.maskUsed = 0; }
  newMask() { let m = this.masks[this.maskUsed]; if (!m) { m = new Uint8Array(this.w * this.h); this.masks.push(m); } else m.fill(0); this.maskUsed++; return m; }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.buf[y * this.w + x] : 0; }
  mix(x, y, c, a) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) { const i = y * this.w + x; this.buf[i] = mixc(this.buf[i], c, a); } }
  rect(x, y, w, h, c) { x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h); const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h); for (let j = y0; j < y1; j++) { const o = j * this.w; for (let i = x0; i < x1; i++) this.buf[o + i] = c; } }
  rectMix(x, y, w, h, c, a) { const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h); for (let j = y0; j < y1; j++) { const o = j * this.w; for (let i = x0; i < x1; i++) this.buf[o + i] = mixc(this.buf[o + i], c, a); } }
  /** 1 px Bresenham line */
  line(x0, y0, x1, y1, c, dash = 0, phase = 0) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy, n = 0;
    for (;;) { if (!dash || ((n + phase) % (dash * 2) + dash * 2) % (dash * 2) < dash) this.set(x0, y0, c); n++; if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
  }
  /** 1 px circle outline (optionally dashed by angle, optionally alpha-mixed) */
  ring(cx, cy, r, c, { alpha = 1, dots = 0, phase = 0 } = {}) {
    if (r < 0.5) return; const n = Math.max(12, Math.ceil(r * 6.4)); let lx = null, ly = null;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; const x = Math.round(cx + Math.cos(a) * r - 0.5), y = Math.round(cy + Math.sin(a) * r - 0.5); if (x === lx && y === ly) continue; lx = x; ly = y; if (dots) { const u = ((a / (Math.PI * 2)) * dots + phase) % 1; if (((u % 1) + 1) % 1 > 0.5) continue; } if (alpha >= 1) this.set(x, y, c); else this.mix(x, y, c, alpha); }
  }
  /** soft additive glow, smooth at the art-pixel level like the reference's light blooms */
  glow(cx, cy, r, c, k = 1) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r; if (d >= 1) continue; const a = k * (1 - d) * (1 - d); const i = y * this.w + x; this.buf[i] = screenc(this.buf[i], c, Math.min(1, a)); }
  }
  /**
   * Fill polygon contours (even-odd), pixel centres, no AA.
   * paint: colour or (x,y)=>colour (0 = skip). opt.outline: 1 px inner edge colour.
   * opt.clip: mask that limits the shape. opt.out: mask that receives the shape. opt.alpha: mix.
   * opt.rimTop: outline colour for edge pixels lit from above (selective outlining).
   */
  fill(contours, paint, opt = {}) {
    const W = this.w, H = this.h; let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9; const edges = [];
    for (const c of contours) { const n = c.length; for (let i = 0; i < n; i++) { const p = c[i], q = c[(i + 1) % n]; if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; if (p[1] === q[1]) continue; if (p[1] < q[1]) edges.push(p[0], p[1], q[0], q[1]); else edges.push(q[0], q[1], p[0], p[1]); } }
    const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(H - 1, Math.ceil(maxY)), bx0 = Math.max(0, Math.floor(minX) - 1), bx1 = Math.min(W - 1, Math.ceil(maxX) + 1);
    if (y1 < y0 || bx1 < bx0) return;
    const st = ++this.stamp, sb = this.stampBuf, clip = opt.clip, xs = [];
    for (let j = y0; j <= y1; j++) {
      const yc = j + 0.5; xs.length = 0;
      for (let e = 0; e < edges.length; e += 4) { const ya = edges[e + 1], yb = edges[e + 3]; if (yc >= ya && yc < yb) xs.push(edges[e] + ((yc - ya) * (edges[e + 2] - edges[e])) / (yb - ya)); }
      if (xs.length < 2) continue; xs.sort((a, b) => a - b); const o = j * W;
      for (let k = 0; k + 1 < xs.length; k += 2) { let xa = Math.ceil(xs[k] - 0.5), xb = Math.ceil(xs[k + 1] - 0.5) - 1; if (xa < 0) xa = 0; if (xb > W - 1) xb = W - 1; for (let i = xa; i <= xb; i++) if (!clip || clip[o + i]) sb[o + i] = st; }
    }
    const fn = typeof paint === 'function' ? paint : null, ol = opt.outline, al = opt.alpha, out = opt.out, buf = this.buf, rt = opt.rimTop;
    for (let j = y0; j <= y1; j++) { const o = j * W; for (let i = bx0; i <= bx1; i++) { if (sb[o + i] !== st) continue; if (out) out[o + i] = 1;
      let c;
      if (ol !== undefined && (i === 0 || sb[o + i - 1] !== st || i === W - 1 || sb[o + i + 1] !== st || j === 0 || sb[o + i - W] !== st || j === H - 1 || sb[o + i + W] !== st) && !(opt.noEdge && (i === 0 || i === W - 1 || j === 0 || j === H - 1))) c = rt !== undefined && j > 0 && sb[o + i - W] !== st ? rt : ol; else c = fn ? fn(i, j) : paint;
      if (!c) continue; buf[o + i] = al === undefined ? c : mixc(buf[o + i], c, al); } }
  }
  /** copy another buffer through a per-pixel test */
  copyFrom(src, test) { const W = this.w; for (let j = 0; j < this.h; j++) for (let i = 0; i < W; i++) if (test(i, j)) this.buf[j * W + i] = src.buf[j * W + i]; }
  /** draw to a canvas context at integer scale, hard pixels */
  blit(ctx, scale = 4, smooth = false) {
    if (!this.canvas) { this.canvas = createCanvas(this.w, this.h); this.cx = this.canvas.getContext('2d'); this.id = this.cx.createImageData(this.w, this.h); this.u8 = new Uint8Array(this.buf.buffer); }
    this.id.data.set(this.u8); this.cx.putImageData(this.id, 0, 0);
    ctx.save(); ctx.imageSmoothingEnabled = smooth; if (smooth) ctx.imageSmoothingQuality = 'high'; ctx.drawImage(this.canvas, 0, 0, this.w * scale, this.h * scale); ctx.restore();
  }
}

// ---------- bitmap text ----------
export function measure(font, str) { let w = 0; for (let i = 0; i < str.length; i++) { const ch = str[i]; if (ch === ' ') { w += font.space; continue; } const g = font.glyphs[ch]; if (!g) continue; w += g[0].length; if (i + 1 < str.length && str[i + 1] !== ' ') w += font.tight && font.tight.includes(ch) ? font.gap - 1 : font.gap; } return w; }
/** draw text with its top-left at (x,y). opt.outline draws a 1 px border colour, opt.shadow a 1 px drop (dx,dy,col), opt.slant shears right by one px every n rows */
export function text(pix, font, str, x, y, col, opt = {}) {
  x = Math.round(x); y = Math.round(y);
  const put = (dx, dy, c) => { let cx = x + dx; for (let i = 0; i < str.length; i++) { const ch = str[i]; if (ch === ' ') { cx += font.space; continue; } const g = font.glyphs[ch]; if (!g) continue; for (let r = 0; r < g.length; r++) { const row = g[r]; const sh = opt.slant ? Math.floor((font.h - 1 - r) / opt.slant) : 0; for (let k = 0; k < row.length; k++) if (row[k] === '#') pix.set(cx + k + sh, y + dy + r, typeof c === 'function' ? c(cx + k + sh, y + dy + r, r) : c); } cx += g[0].length; if (i + 1 < str.length && str[i + 1] !== ' ') cx += font.tight && font.tight.includes(ch) ? font.gap - 1 : font.gap; } };
  if (opt.outline !== undefined) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) put(dx, dy, opt.outline);
  if (opt.shadow) put(opt.shadow[0], opt.shadow[1], opt.shadow[2]);
  put(0, 0, col);
  return measure(font, str);
}
