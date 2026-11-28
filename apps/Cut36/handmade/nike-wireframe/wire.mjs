// handmade/nike-wireframe/wire.mjs — a small hidden-line wireframe renderer on the handmade engine.
// White strokes on black, real 3D: perspective camera, software depth buffer for hidden lines,
// depth-cued luminance, bloom in three radii measured off the reference, word-by-word captions.
// All drawing happens on fixed 1080x1920 layers, so sheets and stills look exactly like the film.
import { createCanvas, layer, clamp, lerp, TAU, rng, cached } from '../engine/core.mjs';

export const W = 1080, H = 1920;

// ---------- vectors ----------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------- camera ----------
/** orbit camera: yaw 0 looks down -z (x to the right), positive yaw swings the camera toward +x. f in px. */
export function camera({ target = [0, 0, 0], yaw = 0, pitch = 0, dist = 1000, f = 2600, cx = W / 2, cy = 845, roll = 0 }) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const pos = [target[0] + dist * Math.sin(yaw) * cp, target[1] + dist * sp, target[2] + dist * Math.cos(yaw) * cp];
  const fwd = norm(sub(target, pos));
  let right = norm(cross(fwd, [0, 1, 0]));
  let up = cross(right, fwd);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll); const r2 = add(mul(right, c), mul(up, s)); up = add(mul(up, c), mul(right, -s)); right = r2; }
  return { pos, fwd, right, up, f, cx, cy, dist, target,
    project(p) {
      const dx = p[0] - pos[0], dy = p[1] - pos[1], dz = p[2] - pos[2];
      const z = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      const k = f / Math.max(z, 1e-3);
      return [cx + (dx * right[0] + dy * right[1] + dz * right[2]) * k, cy - (dx * up[0] + dy * up[1] + dz * up[2]) * k, z];
    } };
}
/** blend two camera parameter sets (angles lerp linearly) */
export function mixCam(a, b, t) {
  const o = {};
  for (const k of ['yaw', 'pitch', 'dist', 'f', 'cx', 'cy', 'roll']) o[k] = lerp(a[k] ?? DEF[k], b[k] ?? DEF[k], t);
  o.target = mix3(a.target, b.target, t);
  return o;
}
const DEF = { yaw: 0, pitch: 0, dist: 1000, f: 2600, cx: W / 2, cy: 845, roll: 0 };

// ---------- depth buffer (half resolution) ----------
export class ZBuf {
  constructor(s = 0.5) { this.s = s; this.w = Math.ceil(W * s); this.h = Math.ceil(H * s); this.z = new Float32Array(this.w * this.h); this.empty = true; }
  clear() { this.z.fill(Infinity); this.empty = true; }
  /** a, b, c: projected [x, y, depth] */
  tri(a, b, c) {
    if (a[2] < 5 || b[2] < 5 || c[2] < 5) return;
    const s = this.s, x0 = a[0] * s, y0 = a[1] * s, x1 = b[0] * s, y1 = b[1] * s, x2 = c[0] * s, y2 = c[1] * s;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) return;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;
    const inv = 1 / area, z0 = a[2], z1 = b[2], z2 = c[2], zb = this.z, w = this.w, e = -0.02;
    this.empty = false;
    for (let py = minY; py <= maxY; py++) {
      const Y = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const X = px + 0.5;
        const w0 = ((x1 - X) * (y2 - Y) - (x2 - X) * (y1 - Y)) * inv;
        if (w0 < e) continue;
        const w1 = ((x2 - X) * (y0 - Y) - (x0 - X) * (y2 - Y)) * inv;
        if (w1 < e) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < e) continue;
        const z = w0 * z0 + w1 * z1 + w2 * z2, i = py * w + px;
        if (z < zb[i]) zb[i] = z;
      }
    }
  }
  /** is a point at depth z (screen x,y) in front of everything near it? */
  visible(x, y, z, bias) {
    if (this.empty) return true;
    const px = Math.floor(x * this.s), py = Math.floor(y * this.s), w = this.w, h = this.h, zb = this.z;
    if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) return true;
    const zz = z - bias, i = py * w + px;
    return zz <= zb[i] || zz <= zb[i - 1] || zz <= zb[i + 1] || zz <= zb[i - w] || zz <= zb[i + w];
  }
}

// ---------- line batches ----------
/** stroke buckets keyed by width and grey level; drawn with 'lighten' so overlaps never add up */
export class Ink {
  constructor() { this.b = new Map(); }
  path(w, q) { const k = w * 100 + q; let p = this.b.get(k); if (!p) { p = { w, q, seg: [] }; this.b.set(k, p); } return p.seg; }
  flush(ctx, levels = 24) {
    ctx.save(); ctx.globalCompositeOperation = 'lighten'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const { w, q, seg } of this.b.values()) {
      if (!q) continue;
      const g = Math.round(255 * q / levels); ctx.strokeStyle = `rgb(${g},${g},${g})`; ctx.lineWidth = w;
      ctx.beginPath();
      for (const s of seg) { ctx.moveTo(s[0], s[1]); for (let i = 2; i < s.length; i += 2) ctx.lineTo(s[i], s[i + 1]); }
      ctx.stroke();
    }
    ctx.restore(); this.b.clear();
  }
}
const LEVELS = 24;

/**
 * Add one 3D polyline to the ink.
 * line: { pts:[[x,y,z]..], w (px), lum (0..1), trim:[a,b] (fraction of length), noZ, ghost, bias, dash:[on,off] px }
 * view: { cam, zb, near, far, farLum, ghost, occ } — occ 0 = see-through wireframe, 1 = hidden lines drop to `ghost`
 */
export function inkLine(ink, line, view) {
  const { cam, zb } = view;
  let pts = line.pts; if (!pts || pts.length < 2) return;
  const lum0 = line.lum ?? 1; if (lum0 <= 0.004) return;
  if (line.trim && (line.trim[0] > 0 || line.trim[1] < 1)) { pts = trimLine(pts, line.trim[0], line.trim[1]); if (!pts || pts.length < 2) return; }
  const w = line.w ?? 3.4, ghost = line.ghost ?? view.ghost ?? 0.14, occ = line.noZ ? 0 : (view.occ ?? 1), bias = line.bias ?? view.bias ?? 4;
  const near = view.near ?? cam.dist - 180, far = view.far ?? cam.dist + 180, farLum = line.flat ? 1 : (view.farLum ?? 0.55);
  // project and subdivide to <= 6 px steps
  const sx = [], sy = [], sz = [], sm = line.mask ? [] : null, mask = line.mask;
  let prev = null, pm = 1;
  for (let i = 0; i < pts.length; i++) {
    const p = cam.project(pts[i]), m = mask ? mask[i] : 1;
    if (p[2] < 20) { prev = null; sx.push(NaN); sy.push(NaN); sz.push(0); if (sm) sm.push(0); continue; }
    if (prev) {
      const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      const n = Math.min(400, Math.ceil(d / 6));
      for (let k = 1; k < n; k++) { const t = k / n; sx.push(prev[0] + (p[0] - prev[0]) * t); sy.push(prev[1] + (p[1] - prev[1]) * t); sz.push(prev[2] + (p[2] - prev[2]) * t); if (sm) sm.push(pm + (m - pm) * t); }
    }
    sx.push(p[0]); sy.push(p[1]); sz.push(p[2]); if (sm) sm.push(m); prev = p; pm = m;
  }
  const n = sx.length; if (n < 2) return;
  // visibility, smoothed along the line
  const vis = new Float32Array(n);
  if (occ > 0 && zb && !zb.empty) { for (let i = 0; i < n; i++) vis[i] = Number.isNaN(sx[i]) ? 0 : (zb.visible(sx[i], sy[i], sz[i], bias) ? 1 : 0); } else vis.fill(1);
  const q = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(sx[i])) { q[i] = 255; continue; }
    const v = occ > 0 ? (vis[Math.max(0, i - 1)] + 2 * vis[i] + vis[Math.min(n - 1, i + 1)]) / 4 : 1;
    const cue = lerp(1, farLum, clamp((sz[i] - near) / (far - near)));
    const l = lum0 * cue * lerp(1, lerp(ghost, 1, v), occ) * (sm ? sm[i] : 1);
    q[i] = Math.max(0, Math.min(LEVELS, Math.round(l * LEVELS)));
  }
  // runs of equal grey; each run ends on the first vertex of the next so the stroke never breaks
  const dash = line.dash; let acc = 0, i = 0;
  while (i < n - 1) {
    if (q[i] === 255) { i++; continue; }
    const lv = q[i], s = [sx[i], sy[i]]; let j = i + 1;
    while (j < n && q[j] !== 255) { s.push(sx[j], sy[j]); if (q[j] !== lv) break; j++; }
    if (s.length >= 4 && lv > 0) { if (dash) dashInto(ink.path(w, lv), s, dash, acc); else ink.path(w, lv).push(s); }
    if (dash) for (let k = 2; k < s.length; k += 2) acc += Math.hypot(s[k] - s[k - 2], s[k + 1] - s[k - 1]);
    if (j >= n) break;
    i = q[j] === 255 ? j + 1 : j;
  }
}
function dashInto(out, s, [on, off], acc0) {
  const period = on + off; let acc = acc0, cur = null;
  for (let k = 2; k < s.length; k += 2) {
    const x0 = s[k - 2], y0 = s[k - 1], x1 = s[k], y1 = s[k + 1], d = Math.hypot(x1 - x0, y1 - y0); if (d < 1e-6) continue;
    let t = 0;
    while (t < d) {
      const ph = acc % period, inOn = ph < on, left = (inOn ? on - ph : period - ph), step = Math.min(left, d - t);
      if (inOn) { if (!cur) cur = [x0 + (x1 - x0) * (t / d), y0 + (y1 - y0) * (t / d)]; cur.push(x0 + (x1 - x0) * ((t + step) / d), y0 + (y1 - y0) * ((t + step) / d)); if (step === left) { out.push(cur); cur = null; } }
      t += step; acc += step;
    }
  }
  if (cur) out.push(cur);
}
/** cut a polyline to the [a,b] fraction of its length */
export function trimLine(pts, a, b) {
  a = clamp(a); b = clamp(b); if (b - a < 1e-5) return null;
  const n = pts.length, cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  const L = cum[n - 1]; if (L < 1e-9) return null;
  const la = a * L, lb = b * L, out = [];
  for (let i = 0; i < n - 1; i++) {
    const c0 = cum[i], c1 = cum[i + 1]; if (c1 < la || c0 > lb) continue;
    const d = c1 - c0 || 1;
    if (!out.length) out.push(c0 >= la ? pts[i] : mix3(pts[i], pts[i + 1], (la - c0) / d));
    out.push(c1 <= lb ? pts[i + 1] : mix3(pts[i], pts[i + 1], (lb - c0) / d));
  }
  return out;
}
/** point at fraction f of a polyline's length */
export function pointAt(pts, f) {
  const n = pts.length; f = clamp(f);
  let L = 0; const seg = new Float64Array(n);
  for (let i = 1; i < n; i++) { seg[i] = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); L += seg[i]; }
  let d = f * L;
  for (let i = 1; i < n; i++) { if (d <= seg[i] || i === n - 1) return mix3(pts[i - 1], pts[i], seg[i] ? clamp(d / seg[i]) : 0); d -= seg[i]; }
  return pts[n - 1];
}
export function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return L; }

/** rasterise an indexed triangle mesh (verts already in world space) into the depth buffer */
export function occlude(zb, cam, verts, tris) { occludeP(zb, projectAll(cam, verts), tris); }
export function projectAll(cam, verts) { const n = verts.length, P = new Array(n); for (let i = 0; i < n; i++) P[i] = cam.project(verts[i]); return P; }
export function occludeP(zb, P, tris, n = tris.length) { for (let i = 0; i < n; i += 3) zb.tri(P[tris[i]], P[tris[i + 1]], P[tris[i + 2]]); }

// ---------- focal point ----------
/** the glowing point: solid core, optional thin ring; drawn on the art layer so the bloom picks it up */
export function drawDot(ctx, x, y, { r = 9, lum = 1, ring = 0, ringR = 30, ringLum = 0.55, halo = 1 } = {}) {
  if (lum <= 0 || r <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighten';
  if (halo > 0) { // tight extra halo so the focal point always out-glows the linework
    const R = r * 4.2, g = ctx.createRadialGradient(x, y, r * 0.6, x, y, R); const a = Math.round(120 * lum * halo);
    g.addColorStop(0, `rgb(${a},${a},${a})`); g.addColorStop(0.35, `rgb(${a >> 1},${a >> 1},${a >> 1})`); g.addColorStop(1, 'rgb(0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
  }
  const g = Math.round(255 * clamp(lum)); ctx.fillStyle = `rgb(${g},${g},${g})`;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  if (ring > 0) { const q = Math.round(255 * ringLum * ring); ctx.strokeStyle = `rgb(${q},${q},${q})`; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(x, y, ringR, 0, TAU); ctx.stroke(); }
  ctx.restore();
}

// ---------- bloom ----------
/** dst gets the art layer plus three blurred copies (radii and gains fitted to the reference's stroke profile) */
export const BLOOM = [[4, 0.5], [9, 0.5], [21, 0.52]];
export function bloomOnto(dst, art, gain = 1, passes = BLOOM) {
  dst.save(); dst.setTransform(1, 0, 0, 1, 0, 0); dst.globalCompositeOperation = 'source-over'; dst.globalAlpha = 1; dst.filter = 'none';
  dst.drawImage(art, 0, 0);
  const [hc, hx] = layer('bloom-half', W / 2, H / 2); hx.drawImage(art, 0, 0, W / 2, H / 2);
  const [qc, qx] = layer('bloom-quarter', W / 4, H / 4); qx.drawImage(hc, 0, 0, W / 4, H / 4);
  dst.globalCompositeOperation = 'lighter';
  for (const [sigma, g] of passes) {
    const small = sigma > 12; const src = small ? qc : hc, k = small ? 4 : 2;
    const [bc, bx] = layer(`bloom-b${k}`, src.width, src.height);
    bx.fillStyle = '#000'; bx.fillRect(0, 0, src.width, src.height);
    bx.filter = `blur(${(sigma / k).toFixed(2)}px)`; bx.drawImage(src, 0, 0); bx.filter = 'none';
    dst.globalAlpha = clamp(g * gain); dst.drawImage(bc, 0, 0, W, H);
  }
  dst.restore();
}

// ---------- captions ----------
// The reference sets its captions in Poppins Regular. The closest face on this machine is Montserrat
// Medium, which is heavier, so each word is drawn once into a bitmap and its edge is eaten back by `erode`.
export const CAP = { family: 'Montserrat Medium', size: 50, base: 1542, cx: W / 2, tracking: -0.04, erode: 1.15 };
const capLayout = (ctx, words) => cached(`cap:${words.join(' ')}`, () => {
  ctx.save(); ctx.font = `${CAP.size}px "${CAP.family}"`;
  const tr = CAP.tracking * CAP.size, sp = ctx.measureText(' ').width + tr;
  const out = []; let x = 0;
  for (const wd of words) { let ww = 0; const gl = []; for (let i = 0; i < wd.length; i++) { const adv = i + 1 < wd.length ? ctx.measureText(wd[i] + wd[i + 1]).width - ctx.measureText(wd[i + 1]).width : ctx.measureText(wd[i]).width; gl.push(ww); ww += adv + (i + 1 < wd.length ? tr : 0); } out.push({ x, w: ww, gl }); x += ww + sp; }
  ctx.restore();
  const width = x - sp; return { words: out, width };
});
const PAD = 24;
const wordBitmap = (wd, lay) => cached(`capbmp:${wd}:${lay.w.toFixed(1)}`, () => {
  const c = createCanvas(Math.ceil(lay.w) + PAD * 2, Math.ceil(CAP.size * 1.7)), x = c.getContext('2d'), by = Math.round(CAP.size * 1.15);
  x.font = `${CAP.size}px "${CAP.family}"`; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillStyle = '#fff';
  for (let k = 0; k < wd.length; k++) x.fillText(wd[k], PAD + lay.gl[k], by);
  if (CAP.erode > 0) { x.globalCompositeOperation = 'destination-out'; x.lineWidth = CAP.erode; x.lineJoin = 'round'; x.strokeStyle = '#000'; for (let k = 0; k < wd.length; k++) x.strokeText(wd[k], PAD + lay.gl[k], by); }
  return { c, by };
});
/**
 * phrases: [{ words:['it','starts',...], at:[t...], out: tOut, rise?:[s...] }] — each word resolves from a dim blur
 * in place (the whole phrase is laid out centred from the start), the phrase leaves word by word in a blur.
 */
export function drawCaptions(ctx, t, phrases, { rise = 0.17, fall = 0.17, stagger = 0.022 } = {}) {
  for (const ph of phrases) {
    if (t < ph.at[0] - 0.01 || t > ph.out + fall + stagger * ph.words.length) continue;
    const L = capLayout(ctx, ph.words), x0 = (ph.cx ?? CAP.cx) - L.width / 2;
    ph.words.forEach((wd, i) => {
      const tin = (t - ph.at[i]) / (ph.rise?.[i] ?? rise), tout = (t - (ph.out + i * stagger)) / fall;
      if (tin <= 0 || tout >= 1) return;
      const a = clamp(tin), b = clamp(tout);
      const alpha = (1 - Math.pow(1 - a, 2)) * (1 - b) * lerp(0.5, 1, a) * (1 - 0.35 * b), blur = 8 * Math.pow(1 - a, 1.5) + 9 * b * b;
      const bm = wordBitmap(wd, L.words[i]);
      ctx.save(); ctx.globalAlpha = alpha; ctx.filter = blur > 0.25 ? `blur(${blur.toFixed(2)}px)` : 'none';
      ctx.drawImage(bm.c, Math.round(x0 + L.words[i].x) - PAD, (ph.base ?? CAP.base) - bm.by);
      ctx.restore();
    });
  }
}
/** screen box of a word (for things that land on it) */
export function captionWordBox(ctx, phrase, i) {
  const L = capLayout(ctx, phrase.words), x0 = (phrase.cx ?? CAP.cx) - L.width / 2;
  return { x: x0 + L.words[i].x, w: L.words[i].w, base: phrase.base ?? CAP.base, right: x0 + L.words[i].x + L.words[i].w, width: L.width, x0 };
}

// ---------- dust ----------
/** a few dim specks far away; they slide with camera rotation only, like the reference's sparse particles */
export function drawDust(ctx, cam, { n = 150, seed = 4, lum = 1 } = {}) {
  const P = cached(`dust:${n}:${seed}`, () => { const R = rng(seed); const o = []; for (let i = 0; i < n; i++) { const u = R() * 2 - 1, a = R() * TAU, s = Math.sqrt(1 - u * u); o.push({ d: [s * Math.cos(a), u * 0.9, s * Math.sin(a)], l: R.range(0.07, 0.3), r: R.range(0.7, 1.5) }); } return o; });
  ctx.save(); ctx.globalCompositeOperation = 'lighten';
  for (const p of P) {
    const z = dot(p.d, cam.fwd); if (z < 0.5) continue;
    const k = cam.f * 0.62 / z, x = W / 2 + dot(p.d, cam.right) * k, y = H / 2 - dot(p.d, cam.up) * k;
    if (x < -5 || x > W + 5 || y < -5 || y > H + 5) continue;
    const g = Math.round(255 * p.l * lum); ctx.fillStyle = `rgb(${g},${g},${g})`; ctx.beginPath(); ctx.arc(x, y, p.r, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ---------- curves ----------
/** uniform Catmull-Rom through points (any dimension), closed or open; `per` samples per span */
export function spline(ctrl, per = 12, closed = false) {
  const n = ctrl.length, dim = ctrl[0].length, out = [];
  const get = (i) => closed ? ctrl[((i % n) + n) % n] : ctrl[Math.max(0, Math.min(n - 1, i))];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t, p = new Array(dim);
      for (let d = 0; d < dim; d++) p[d] = 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3);
      out.push(p);
    }
  }
  if (!closed) out.push(ctrl[n - 1].slice());
  return out;
}
/** y(x) through knots [[x,y]..] with smooth (Catmull-Rom style, non-uniform) tangents; clamped outside */
export function curve1(knots) {
  const n = knots.length, m = new Array(n);
  for (let i = 0; i < n; i++) { const a = knots[Math.max(0, i - 1)], b = knots[Math.min(n - 1, i + 1)]; m[i] = (b[1] - a[1]) / ((b[0] - a[0]) || 1); }
  return (x) => {
    if (x <= knots[0][0]) return knots[0][1]; if (x >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0; while (i < n - 2 && x > knots[i + 1][0]) i++;
    const x0 = knots[i][0], x1 = knots[i + 1][0], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * knots[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
/** resample a polyline (2D or 3D) to n points equally spaced by length; closed loops return n points without the duplicate */
export function resample(pts, n, closed = false) {
  const src = closed ? [...pts, pts[0]] : pts, m = src.length, dim = src[0].length, cum = new Float64Array(m);
  for (let i = 1; i < m; i++) { let s = 0; for (let d = 0; d < dim; d++) s += (src[i][d] - src[i - 1][d]) ** 2; cum[i] = cum[i - 1] + Math.sqrt(s); }
  const L = cum[m - 1], out = []; let j = 0;
  const cnt = closed ? n : n - 1;
  for (let k = 0; k < n; k++) {
    const d = (k / cnt) * L; while (j < m - 2 && cum[j + 1] < d) j++;
    const t = (d - cum[j]) / ((cum[j + 1] - cum[j]) || 1), p = new Array(dim);
    for (let q = 0; q < dim; q++) p[q] = src[j][q] + (src[j + 1][q] - src[j][q]) * clamp(t);
    out.push(p);
  }
  return out;
}

// ---------- the Swoosh as points ----------
// The path is the one in engine/gfx.mjs (24-unit box, y from 7.8 to 16.2), flattened here because the
// film needs its outline as geometry: a stroke in 3D, a morph target and a ramp for the ball.
const SW = [['M', 24, 7.8], ['L', 6.442, 15.276], ['c', -1.456, .616, -2.679, .925, -3.668, .925], ['c', -1.12, 0, -1.933, -.392, -2.437, -1.177],
  ['c', -.317, -.504, -.41, -1.143, -.28, -1.918], ['c', .13, -.775, .476, -1.6, 1.036, -2.478], ['c', .467, -.71, 1.232, -1.643, 2.297, -2.8],
  ['a', 6.122, 6.122, 0, 0, 0, -.784, 1.848], ['c', -.28, 1.195, -.028, 2.072, .756, 2.632], ['c', .373, .261, .886, .392, 1.54, .392], ['c', .522, 0, 1.11, -.084, 1.764, -.252], ['L', 24, 7.8]];
/** closed outline, [x,y] in the 24-unit box (y down). Starts at the tail tip, runs along the under edge, round the hook and back along the top edge. */
export function swooshOutline(per = 14) {
  return cached(`swoosh-pts:${per}`, () => {
    const out = []; let x = 0, y = 0;
    for (const c of SW) {
      if (c[0] === 'M') { x = c[1]; y = c[2]; out.push([x, y]); }
      else if (c[0] === 'L') { const n = Math.max(2, Math.round(Math.hypot(c[1] - x, c[2] - y) * 2.2)); for (let k = 1; k <= n; k++) out.push([x + (c[1] - x) * k / n, y + (c[2] - y) * k / n]); x = c[1]; y = c[2]; }
      else if (c[0] === 'c') { const x1 = x + c[1], y1 = y + c[2], x2 = x + c[3], y2 = y + c[4], x3 = x + c[5], y3 = y + c[6]; for (let k = 1; k <= per; k++) { const t = k / per, u = 1 - t; out.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]); } x = x3; y = y3; }
      else if (c[0] === 'a') { // circular arc, endpoint form (rx = ry, no rotation)
        const r = c[1], sweep = c[5], x3 = x + c[6], y3 = y + c[7], mx = (x + x3) / 2, my = (y + y3) / 2, dx = x3 - x, dy = y3 - y, d = Math.hypot(dx, dy), hgt = Math.sqrt(Math.max(0, r * r - d * d / 4));
        const sgn = (c[4] !== sweep) ? 1 : -1, ccx = mx + sgn * hgt * (-dy / d), ccy = my + sgn * hgt * (dx / d);
        let a0 = Math.atan2(y - ccy, x - ccx), a1 = Math.atan2(y3 - ccy, x3 - ccx);
        if (sweep && a1 < a0) a1 += TAU; if (!sweep && a1 > a0) a1 -= TAU;
        for (let k = 1; k <= per; k++) { const a = a0 + (a1 - a0) * k / per; out.push([ccx + r * Math.cos(a), ccy + r * Math.sin(a)]); }
        x = x3; y = y3;
      }
    }
    out.pop(); // last point repeats the first
    return out;
  });
}

export { createCanvas, layer, clamp, lerp, TAU };
