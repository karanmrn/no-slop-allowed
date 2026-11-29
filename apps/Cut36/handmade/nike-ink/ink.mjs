// handmade/nike-ink/ink.mjs — the ink engine: washi paper, sumi blots, spatter, brush strokes
// (textured ribbons with pressure, bristle streaks, flyaway hairs), paper tooth and the
// jagged ink-wash wipe that changes worlds. Everything is a pure function of its arguments.
import { createCanvas, Path2D, cached, layer, rng, clamp, lerp, TAU, E } from '../engine/core.mjs';

export const W = 1920, H = 1080;

// ---------- palette (sampled from the reference frames) ----------
export const INK = {
  paper: '#EDE7CF', paperMid: '#E6DFC6', paperDark: '#D9D2B9',
  sumi: '#2A2826', sumiEdge: '#1F1E1B', sumiSoft: '#3E3D39', wash: '#8F8B7F', dried: '#9A958A',
  verm: '#C5321F', vermDeep: '#941F0E', vermHot: '#DD5A2C', sun: '#CF4322', seal: '#B92F25', capRed: '#8E2B21',
  indigo: '#28456F', indigoDeep: '#183056', indigoLite: '#30496C', line: '#9DB7D9', lineGold: '#C9A44E',
  cream: '#F3E8D3', gofun: '#FBF5DB', gold: '#DDC181', goldSub: '#E2C56A',
  petal: '#EA9BAD', petalPale: '#F3CBD3',
  skyTop: '#E9DBAC', skyMid: '#DFC89C', skyLow: '#D2A27C', skyHot: '#D98A5E',
  roof: '#394F66', roofDark: '#2B3B50', trim: '#C9A03C', mtn: '#7C7682', mtnLite: '#A39AA6', mtnDark: '#5F5A66', rock: '#131E2B',
  cloud: '#E6D2B6', cloudLite: '#F8EED9', cloudPink: '#CDA9A0', cloudShade: '#B79688',
  leaf: '#E2BD6A', leafLite: '#F0D784', leafDark: '#C8A057', leafHot: '#FFFFCB', leafInk: '#6F6548',
  navy: '#1A1B29', navyBlue: '#1C2540', storm: '#2B3670', stormLite: '#3D4C93', goldLine: '#D0A53F', kanjiGold: '#D9A53A', bolt: '#FEFDF4',
  disc: '#E7D5AF', mtnWash: '#BEBBA8',
};

// ---------- noise ----------
const fract = (x) => x - Math.floor(x);
export const hash1 = (n, s = 0) => fract(Math.sin(n * 127.1 + s * 311.7 + 0.5) * 43758.5453123);
export const hash2 = (x, y, s = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7 + 0.5) * 43758.5453123);
/** smooth 1-D value noise, 0..1 */
export const vn = (x, s = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i, s) * (1 - u) + hash1(i + 1, s) * u; };
/** fractal 1-D noise, about 0..1 */
export const fbm1 = (x, s = 0, oct = 3) => { let a = 0, amp = 0.5, tot = 0; for (let o = 0; o < oct; o++) { a += amp * vn(x * (1 << o), s + o * 13.7); tot += amp; amp *= 0.5; } return a / tot; };
/** smooth 2-D value noise, 0..1; px = wrap period in x (cells) or 0 */
export function vn2(x, y, s = 0, px = 0, py = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const w = (i) => (px ? ((i % px) + px) % px : i), wy = (i) => (py ? ((i % py) + py) % py : i);
  const a = hash2(w(ix), wy(iy), s), b = hash2(w(ix + 1), wy(iy), s), c = hash2(w(ix), wy(iy + 1), s), d = hash2(w(ix + 1), wy(iy + 1), s);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}
/** greyscale fbm canvas (value 0..255), optionally tileable in x */
export function noiseCanvas(w, h, { cells = 6, oct = 4, seed = 1, wrap = false, wrapY = false, lo = 0, hi = 255, gamma = 1, alphaOnly = false } = {}) {
  const cv = createCanvas(w, h), x = cv.getContext('2d'), id = x.createImageData(w, h), d = id.data;
  const cy = cells * (h / w);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v = 0, amp = 0.5, tot = 0;
    for (let o = 0; o < oct; o++) { const f = 1 << o; v += amp * vn2((i / w) * cells * f, (j / h) * cy * f, seed + o * 7.3, wrap ? cells * f : 0, wrapY ? Math.round(cy * f) : 0); tot += amp; amp *= 0.5; }
    v = Math.pow(clamp(v / tot), gamma);
    const g = Math.round(lerp(lo, hi, v)), k = (j * w + i) * 4;
    if (alphaOnly) { d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = g; } else { d[k] = d[k + 1] = d[k + 2] = g; d[k + 3] = 255; }
  }
  x.putImageData(id, 0, 0); return cv;
}

export const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgba = (c, a = 1) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };
export const mixHex = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); };

// ---------- washi paper ----------
/** horizontally tileable washi sheet, W x H: cloudy mottle, long fibres, flecks. */
export function paperSheet(seed = 4, base = INK.paper) {
  return cached(`paper:${seed}:${base}`, () => {
    const cv = createCanvas(W, H), x = cv.getContext('2d'), R = rng(seed);
    x.fillStyle = base; x.fillRect(0, 0, W, H);
    // cloudy mottle, two scales (darker pools and lighter pulp)
    const m1 = noiseCanvas(480, 270, { cells: 5, oct: 4, seed: seed + 1, wrap: true, lo: 40, hi: 215, gamma: 1.05 });
    x.globalCompositeOperation = 'soft-light'; x.globalAlpha = 0.62; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(m1, 0, 0, W, H);
    const m2 = noiseCanvas(480, 270, { cells: 16, oct: 3, seed: seed + 9, wrap: true, lo: 96, hi: 168 });
    x.globalAlpha = 0.3; x.drawImage(m2, 0, 0, W, H);
    x.globalCompositeOperation = 'source-over';
    // fibres: long pale hairs and a few darker ones, drawn wrapped so the sheet tiles in x
    const fibre = (col, a, lw, len) => {
      const px = R() * W, py = R() * H; let ang = R() * TAU; const n = Math.round(len / 9);
      for (const ox of [0, -W, W]) {
        let cx = px + ox, cy = py, aa = ang; const RR = rng(Math.floor(px * 7 + py * 13) + 3);
        x.beginPath(); x.moveTo(cx, cy);
        for (let i = 0; i < n; i++) { aa += RR.range(-0.42, 0.42); cx += Math.cos(aa) * 9; cy += Math.sin(aa) * 9; x.lineTo(cx, cy); }
        x.strokeStyle = col; x.globalAlpha = a; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round'; x.stroke();
      }
    };
    for (let i = 0; i < 620; i++) fibre('#FFFDF2', R.range(0.2, 0.5), R.range(0.6, 1.4), R.range(30, 190));
    for (let i = 0; i < 260; i++) fibre('#B4AB90', R.range(0.1, 0.26), R.range(0.5, 1.1), R.range(18, 110));
    // flecks of bark
    for (let i = 0; i < 150; i++) { x.globalAlpha = R.range(0.12, 0.4); x.fillStyle = R() < 0.6 ? '#8E866E' : '#FFFEF4'; const px = R() * W, py = R() * H, s = R.range(0.6, 1.9); x.beginPath(); x.ellipse(px, py, s * R.range(1, 2.4), s, R() * TAU, 0, TAU); x.fill(); }
    x.globalAlpha = 1;
    return cv;
  });
}
/** soft vignette that darkens the corners of a paper frame, like the reference */
export function vignette(ctx, color = INK.paperDark, a = 0.55, inner = 0.42, outer = 1.08) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * inner, W / 2, H / 2, W * 0.5 * outer);
  g.addColorStop(0, rgba(color, 0)); g.addColorStop(1, rgba(color, a));
  ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
}
/** the same sheet smeared along x: what a 180-degree shutter sees while the sheet races past */
export function paperSheetStreaked(seed = 4, base = INK.paper, px = 52) {
  return cached(`paper-streak:${seed}:${base}:${px}`, () => {
    const src = paperSheet(seed, base), cv = createCanvas(W, H), x = cv.getContext('2d'), n = 18;
    for (let i = 0; i < n; i++) { const o = (i / (n - 1) - 0.5) * px; x.globalAlpha = 1 / (i + 1); x.drawImage(src, o, 0); x.drawImage(src, o - W, 0); x.drawImage(src, o + W, 0); }
    return cv;
  });
}
/** draw the paper, scrolled by ox (world moves left as ox grows). streak 0..1: how fast it is passing */
export function drawPaper(ctx, ox = 0, seed = 4, base = INK.paper, streak = 0) {
  const o = ((-ox % W) + W) % W, put = (p, a) => { ctx.globalAlpha = a; ctx.drawImage(p, o - W, 0); if (o < W) ctx.drawImage(p, o, 0); };
  ctx.save(); put(paperSheet(seed, base), 1); if (streak > 0.01) put(paperSheetStreaked(seed, base), clamp(streak)); ctx.restore();
  vignette(ctx);
}

// ---------- paper tooth: punch tiny flecks out of an ink layer so pigment sits in the grain ----------
function toothTile() {
  return cached('tooth', () => {
    const S = 512, cv = createCanvas(S, S), x = cv.getContext('2d'), id = x.createImageData(S, S), d = id.data, R = rng(41);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      // flecks gather where the paper's grain is coarse: density follows a cloudy field (tileable)
      const c = vn2((i / S) * 7, (j / S) * 7, 3, 7, 7) * 0.65 + vn2((i / S) * 19, (j / S) * 19, 8, 19, 19) * 0.35;
      const dens = Math.pow(clamp((c - 0.32) / 0.5), 1.6), v = R();
      const a = v > 1 - 0.085 * dens ? 255 : v > 1 - 0.2 * dens ? 110 : 0; const k = (j * S + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = a;
    }
    x.putImageData(id, 0, 0);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
    for (let i = 0; i < 46; i++) { x.globalAlpha = R.range(0.25, 0.6); x.lineWidth = R.range(0.5, 1.1); const px = R() * S, py = R() * S, a = R() * TAU, l = R.range(6, 26); x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + R.range(-4, 4), py + Math.sin(a) * l * 0.5 + R.range(-4, 4), px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    for (let i = 0; i < 60; i++) { x.globalAlpha = R.range(0.3, 0.8); const px = R() * S, py = R() * S, r = R.range(0.7, 1.8); x.beginPath(); x.ellipse(px, py, r * R.range(1, 2), r, R() * TAU, 0, TAU); x.fill(); }
    return cv;
  });
}
/** erode whatever is on ctx (an offscreen ink layer) with the paper's tooth. ox scrolls with the paper. */
export function tooth(x, amount = 0.5, ox = 0, w = W, h = H) {
  const t = toothTile(); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-out'; x.globalAlpha = amount;
  const o = -(((ox % 512) + 512) % 512);
  for (let yy = 0; yy < h; yy += 512) for (let xx = o; xx < w; xx += 512) x.drawImage(t, xx, yy);
  x.restore();
}

// ---------- curves ----------
/** Catmull-Rom through control points -> dense polyline */
export function spline(ctrl, per = 10) {
  const n = ctrl.length; if (n < 3) { const out = []; const [a, b] = [ctrl[0], ctrl[n - 1]]; for (let i = 0; i <= per; i++) out.push([lerp(a[0], b[0], i / per), lerp(a[1], b[1], i / per)]); return out; }
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(n - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push([ctrl[n - 1][0], ctrl[n - 1][1]]);
  return out;
}
/** resample a polyline to m points evenly spaced by arc length; returns {P:[[x,y]], T:[[tx,ty]], len} */
export function resample(poly, m) {
  const n = poly.length, cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
  const len = cum[n - 1] || 1e-6, P = [], T = [];
  let j = 1;
  for (let i = 0; i < m; i++) {
    const d = (i / (m - 1)) * len; while (j < n - 1 && cum[j] < d) j++;
    const a = poly[j - 1], b = poly[j], seg = cum[j] - cum[j - 1] || 1e-6, u = clamp((d - cum[j - 1]) / seg);
    P.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
  }
  for (let i = 0; i < m; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; T.push([dx / l, dy / l]); }
  return { P, T, len };
}

// ---------- brush ----------
/** width profiles: s 0..1 along the stroke -> 0..1 of full width */
export const PROF = {
  /** loaded brush set down, travels, lifts to a point */
  press: (s) => (s < 0.3 ? lerp(1, 0.9, s / 0.3) : s < 0.58 ? 0.9 : 0.9 * Math.pow(1 - (s - 0.58) / 0.42, 0.8)),
  /** set down and dragged off still broad: the dry exit */
  drag: (s) => (s < 0.25 ? lerp(1, 0.92, s / 0.25) : lerp(0.92, 0.62, Math.pow((s - 0.25) / 0.75, 1.4))),
  /** thin entry, belly, thin exit */
  leaf: (s) => Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8)), 0.8),
  /** blunt both ends (kaisho horizontal): heads swell slightly */
  bone: (s) => 0.8 + 0.2 * Math.pow(Math.abs(2 * s - 1), 2.4),
  /** blunt head then a long taper to a hair (left-falling stroke, limb) */
  taper: (s) => Math.pow(1 - s, 0.62),
  /** thin start swelling to a heavy foot with a short flick (right-falling stroke) */
  na: (s) => (s < 0.74 ? lerp(0.3, 1, Math.pow(s / 0.74, 1.5)) : Math.pow(1 - (s - 0.74) / 0.26, 0.9)),
  /** teardrop dot */
  dot: (s) => Math.pow(Math.sin(Math.PI * Math.pow(s, 1.7)), 0.7),
  flat: () => 1,
};
/**
 * Build a brush stroke as one Path2D. ctrl: [[x,y]...] centreline (splined unless o.raw).
 *  w        full width in px at profile 1
 *  prof     width profile fn
 *  a, b     drawn range (write-on): 0..1
 *  dry      0..1 how much the brush runs out; dryFrom where it starts to break (0..1)
 *  wob      edge wobble (fraction of width); hairs: number of flyaway bristles off the tail
 *  seed     keeps the texture locked to the stroke from frame to frame
 */
export function brushPath(ctrl, o = {}) {
  const { w = 30, prof = PROF.press, seed = 1, dry = 0, dryFrom = 0.5, a = 0, b = 1, wob = 0.07, hairs = 0, raw = false, skew = 0, capLen = 0.75, slant = 0.35 } = o;
  const path = new Path2D(); if (b <= a + 1e-4) return path;
  const poly = raw ? ctrl : spline(ctrl, 10);
  let plen = 0; for (let i = 1; i < poly.length; i++) plen += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
  const M = Math.round(clamp(plen / 5, 12, 140));
  const { P, T, len } = resample(poly, M);
  const writing = b < 0.999;
  const tipLen = writing ? Math.min(0.14, (w * 0.5) / len) : 0;
  const tailLen = a > 0.001 ? Math.min(0.2, (w * 1.2) / len) : 0;
  const wAt = (s) => { let v = w * prof(s); if (tipLen > 0 && s > b - tipLen) v *= Math.sqrt(clamp((b - s) / tipLen)); if (tailLen > 0 && s < a + tailLen) v *= clamp((s - a) / tailLen); return v; };
  const eL = (s) => 1 + wob * (fbm1(s * 9 + seed * 3.1, seed, 3) - 0.5) * 2 + skew;
  const eR = (s) => 1 + wob * (fbm1(s * 9 + seed * 5.7 + 40, seed + 9, 3) - 0.5) * 2 - skew;
  const at = (i, v) => { const s = i / (M - 1), hw = wAt(s) / 2; const k = v < 0 ? eL(s) : eR(s); return [P[i][0] - T[i][1] * v * hw * k, P[i][1] + T[i][0] * v * hw * k]; };
  const i0 = Math.max(0, Math.floor(a * (M - 1))), i1 = Math.min(M - 1, Math.ceil(b * (M - 1)));
  const dryOn = dry > 0.01 && dryFrom < b;
  const iBody = dryOn ? Math.min(i1, Math.max(i0 + 1, Math.round(dryFrom * (M - 1)) + 1)) : i1;
  /** rounded, slightly slanted cap around sample i, facing dir (-1 = behind the head, +1 = past the tail) */
  const cap = (i, dir) => {
    const s = i / (M - 1), hw = wAt(s) / 2; if (hw < 1.6) return;
    const n = 7, kL = eL(s), kR = eR(s);
    for (let j = 1; j < n; j++) {
      const ph = (dir < 0 ? 1 - j / n : j / n) * Math.PI - Math.PI / 2; // lateral -1..1 as sin
      const lat = Math.sin(ph), fwd = Math.cos(ph);
      const k = lat < 0 ? kL : kR, wig = 1 + 0.1 * (hash1(j, seed + i) - 0.5);
      const ax = dir * fwd * hw * capLen * wig + lat * hw * slant * dir * -0.6;
      path.lineTo(P[i][0] + T[i][0] * ax - T[i][1] * lat * hw * k, P[i][1] + T[i][1] * ax + T[i][0] * lat * hw * k);
    }
  };
  // wet body
  if (iBody > i0) {
    let p = at(i0, -1); path.moveTo(p[0], p[1]);
    for (let i = i0 + 1; i <= iBody; i++) { p = at(i, -1); path.lineTo(p[0], p[1]); }
    if (!dryOn && !writing && iBody === M - 1) cap(M - 1, 1);
    for (let i = iBody; i >= i0; i--) { p = at(i, 1); path.lineTo(p[0], p[1]); }
    if (i0 === 0 && a <= 0.001) cap(0, -1);
    path.closePath();
  }
  // dry bristles: K tracks, each lifting off and catching again as the brush empties
  if (dryOn) {
    const K = Math.round(clamp(w / 2.4, 6, 46));
    const iD = Math.max(i0, iBody - 2);
    for (let k = 0; k < K; k++) {
      const v = -1 + ((k + 0.5) * 2) / K + (hash1(k, seed + 3) - 0.5) * (0.9 / K);
      const edge = Math.pow(Math.abs(v), 3) * 0.3, f = 1.4 + hash1(k, seed + 5) * 2.6, ph = hash1(k, seed + 7) * 40;
      const endI = Math.min(i1, Math.round((M - 1) * (1 - hash1(k, seed + 12) * hash1(k, seed + 13) * 0.16 * (dry > 0.3 ? 1 : 0.3))));
      let run = -1;
      const hb = (s) => (wAt(s) / K) * 0.7;
      const pt = (i, sgn, hbk) => { const s = i / (M - 1), hw = wAt(s) / 2; const kk = v < 0 ? eL(s) : eR(s); const c = [P[i][0] - T[i][1] * v * hw * kk * 0.97, P[i][1] + T[i][0] * v * hw * kk * 0.97]; return [c[0] - T[i][1] * sgn * hbk, c[1] + T[i][0] * sgn * hbk]; };
      const flush = (j0, j1) => {
        if (j1 - j0 < 1) return;
        const endTaper = (i) => (i === j0 && j0 > iD ? 0.2 : i === j1 ? 0.12 : 1);
        let p = pt(j0, -1, hb(j0 / (M - 1)) * endTaper(j0)); path.moveTo(p[0], p[1]);
        for (let i = j0 + 1; i <= j1; i++) { p = pt(i, -1, hb(i / (M - 1)) * endTaper(i)); path.lineTo(p[0], p[1]); }
        for (let i = j1; i >= j0; i--) { p = pt(i, 1, hb(i / (M - 1)) * endTaper(i)); path.lineTo(p[0], p[1]); }
        path.closePath();
      };
      for (let i = iD; i <= endI; i++) {
        const s = i / (M - 1), q = clamp((s - dryFrom) / Math.max(1e-3, 1 - dryFrom));
        const thr = lerp(-0.1, dry, Math.pow(q, 1.25)) + edge * q * dry;
        const nz = clamp((fbm1(s * f + ph, seed + k * 1.7, 2) - 0.24) / 0.52);
        const on = nz > thr;
        if (on && run < 0) run = i; if ((!on || i === endI) && run >= 0) { flush(run, on ? i : i - 1); run = -1; }
      }
    }
  }
  // flyaway hairs off the tail
  if (hairs > 0 && b > 0.97) {
    const t = T[M - 1], R = rng(seed * 31 + 7);
    for (let h = 0; h < hairs; h++) {
      const iS = Math.round(lerp(M * 0.86, M - 1, R())), v = R.range(-0.9, 0.9), s = iS / (M - 1), hw = wAt(s) / 2;
      const st = [P[iS][0] - T[iS][1] * v * hw, P[iS][1] + T[iS][0] * v * hw];
      const L = (1 - s) * len + w * R.range(0.12, 0.6), bend = R.range(-0.16, 0.16), hw0 = R.range(0.8, 1.9);
      const n = 6; const L1 = [], L2 = [];
      for (let i = 0; i <= n; i++) { const u = i / n, ang = Math.atan2(t[1], t[0]) + bend * u, px = st[0] + Math.cos(ang) * L * u, py = st[1] + Math.sin(ang) * L * u, hh = hw0 * (1 - u * 0.9); L1.push([px - Math.sin(ang) * hh, py + Math.cos(ang) * hh]); L2.push([px + Math.sin(ang) * hh, py - Math.cos(ang) * hh]); }
      path.moveTo(L1[0][0], L1[0][1]); for (let i = 1; i <= n; i++) path.lineTo(L1[i][0], L1[i][1]); for (let i = n; i >= 0; i--) path.lineTo(L2[i][0], L2[i][1]); path.closePath();
    }
  }
  return path;
}
/** fill a brush stroke. color; alpha; wet: darker pooled edge 0..1 */
export function brush(ctx, ctrl, o = {}) {
  const p = brushPath(ctrl, o);
  ctx.save(); if (o.alpha != null) ctx.globalAlpha *= o.alpha; ctx.fillStyle = o.color || INK.sumi; ctx.fill(p, 'nonzero');
  if (o.wet) { ctx.globalAlpha *= o.wet; ctx.strokeStyle = o.edge || INK.sumiEdge; ctx.lineWidth = o.wetW || 1.6; ctx.lineJoin = 'round'; ctx.stroke(p); }
  ctx.restore(); return p;
}
/** point + tangent at fraction s of a control polyline (for placing things on a stroke) */
export function along(ctrl, s, raw = false) { const poly = raw ? ctrl : spline(ctrl, 10); const { P, T } = resample(poly, 64); const i = clamp(Math.round(s * 63), 0, 63); return { p: P[i], t: T[i] }; }

// ---------- blots ----------
/** closed blot outline: radius wobbles with periodic harmonics; rough adds fine tooth */
export function blotPath(cx, cy, r, { seed = 1, lobes = 0.1, rough = 0.012, sx = 1, sy = 1, rot = 0, n = 260, spikes = 0, spikeSeed = 0 } = {}) {
  const R = rng(seed), Hm = []; for (let k = 2; k <= 7; k++) Hm.push([k, R.range(0.35, 1) / (k * 0.55), R() * TAU]);
  const p = new Path2D(), ca = Math.cos(rot), sa = Math.sin(rot);
  const per = (u, f, s) => { const x = u * f, i = Math.floor(x), fr = x - i, w = fr * fr * (3 - 2 * fr); return hash1(i % f, s) * (1 - w) + hash1((i + 1) % f, s) * w; }; // periodic noise on the circle
  for (let i = 0; i <= n; i++) {
    const u = (i % n) / n, th = u * TAU; let m = 0; for (const [k, amp, ph] of Hm) m += amp * Math.cos(k * th + ph);
    let rr = r * (1 + lobes * m + rough * ((per(u, 23, seed + 2) - 0.5) * 2.2 + (per(u, 61, seed + 5) - 0.5) * 1.3 + (per(u, 131, seed + 6) - 0.5) * 0.6));
    if (spikes) { const tri = (f, s) => { const x = u * f, i = Math.floor(x), fr = x - i; return Math.pow(1 - Math.abs(2 * fr - 1), 2.4) * Math.pow(hash1(i % f, s), 1.6); }; rr *= 1 + spikes * (tri(41, spikeSeed + 1) * 1.25 + tri(97, spikeSeed + 4) * 0.7 + Math.pow(per(u, 14, spikeSeed + 6), 2) * 0.35); }
    const x = Math.cos(th) * rr * sx, y = Math.sin(th) * rr * sy;
    const px = cx + x * ca - y * sa, py = cy + x * sa + y * ca;
    if (i === 0) p.moveTo(px, py); else p.lineTo(px, py);
  }
  p.closePath(); return p;
}
function mottleTile() {
  return cached('blot-mottle', () => {
    const S = 512, cv = createCanvas(S, S), x = cv.getContext('2d');
    const n = noiseCanvas(256, 256, { cells: 5, oct: 4, seed: 77, wrap: true, wrapY: true, lo: 0, hi: 255, gamma: 1.35, alphaOnly: true });
    x.imageSmoothingEnabled = true; x.drawImage(n, 0, 0, S, S);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = '#7C7F8A'; x.fillRect(0, 0, S, S);
    return cv;
  });
}
/** pooled sumi: dark core, cloudy lighter pools, granulation, a soft bleed fringe */
export function blot(ctx, path, { color = INK.sumi, mottle = 0.5, fringe = 0.5, alpha = 1, ox = 0, oy = 0 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha;
  if (fringe > 0) { ctx.save(); ctx.globalAlpha *= 0.3 * fringe; ctx.strokeStyle = color; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.filter = 'blur(3px)'; ctx.stroke(path); ctx.restore(); }
  ctx.fillStyle = color; ctx.fill(path);
  if (mottle > 0) {
    ctx.save(); ctx.clip(path); ctx.globalAlpha *= mottle; const t = mottleTile();
    const o = [(((ox % 512) + 512) % 512), (((oy % 512) + 512) % 512)];
    for (let yy = -o[1]; yy < H; yy += 512) for (let xx = -o[0]; xx < W; xx += 512) ctx.drawImage(t, xx, yy);
    ctx.restore();
  }
  ctx.restore();
}

// ---------- spatter ----------
/** deterministic droplets around a point. each: {a, d, r, el, born} with d the landing distance */
export function makeSpatter(n, seed, { dMin = 60, dMax = 420, rMin = 1.2, rMax = 9, arc = [0, TAU], bias = 2.2 } = {}) {
  const R = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const a = lerp(arc[0], arc[1], R()), u = Math.pow(R(), bias), d = lerp(dMin, dMax, u);
    const r = lerp(rMax, rMin, Math.pow(R(), 0.45)) * lerp(1, 0.45, u);
    out.push({ a, d, r, el: R() < 0.45 ? R.range(1.6, 3.6) : R.range(1, 1.35), j: R(), k: R() });
  }
  return out;
}
/** p 0..1: droplets fly from the centre and land (elongated while flying). dryness 0..1 fades them to grey */
export function drawSpatter(ctx, drops, cx, cy, p, { color = INK.sumi, dry = 0, dryColor = INK.dried, scale = 1, alpha = 1 } = {}) {
  if (p <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha;
  for (const s of drops) {
    const q = clamp((p - s.j * 0.25) / 0.75); if (q <= 0) continue;
    const e = E.outCubic(q), d = s.d * e * scale, x = cx + Math.cos(s.a) * d, y = cy + Math.sin(s.a) * d;
    const fly = 1 - q, el = s.el * (1 + fly * 2.2), r = s.r * scale * (0.75 + 0.25 * q);
    ctx.fillStyle = dry > 0 ? mixHex(color, dryColor, clamp(dry * (0.6 + 0.4 * s.k))) : color;
    ctx.beginPath(); ctx.ellipse(x, y, r * el, r / Math.sqrt(Math.max(1, el * 0.6)), s.a, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ---------- ink-wash wipe ----------
/** spiky wash front: radius r around (cx,cy). returns Path2D of the wet region */
export function washFront(cx, cy, r, seed = 3, spikes = 0.34) { return blotPath(cx, cy, r, { seed, lobes: 0.07, rough: 0.01, n: 720, spikes, spikeSeed: seed + 11 }); }
/**
 * Reveal `drawB` through a growing wash front over what is already on ctx.
 * rim: colour of the dark bleeding edge.
 */
export function washWipe(ctx, env, cx, cy, r, drawB, { seed = 3, rim = INK.indigoDeep, rimW = 46, soft = 7, spikes = 0.34, invert = false, front: given = null } = {}) {
  const k = ctx.canvas.width / W; // preview scale
  const [mc, mx] = layer('wash-b', ctx.canvas.width, ctx.canvas.height);
  mx.save(); mx.scale(k, k); drawB(mx); mx.restore();
  const front = given || washFront(cx, cy, r, seed, spikes);
  // mask
  const [kc, kx] = layer('wash-k', ctx.canvas.width, ctx.canvas.height);
  kx.save(); kx.scale(k, k); kx.filter = `blur(${soft}px)`; kx.fillStyle = '#000';
  if (invert) { const p = new Path2D(); p.rect(-200, -200, W + 400, H + 400); p.addPath(front); kx.fill(p, 'evenodd'); } else kx.fill(front);
  kx.restore();
  mx.save(); mx.setTransform(1, 0, 0, 1, 0, 0); mx.globalCompositeOperation = 'destination-in'; mx.drawImage(kc, 0, 0); mx.restore();
  // dark bleeding rim under the new world
  ctx.save(); ctx.filter = `blur(${soft * 1.6}px)`; ctx.strokeStyle = rim; ctx.lineWidth = rimW; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.9; ctx.stroke(front); ctx.restore();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(mc, 0, 0); ctx.restore();
  // the wet edge darkens the new world too, just inside the front
  ctx.save(); ctx.clip(front); ctx.filter = `blur(${soft * 2}px)`; ctx.strokeStyle = rim; ctx.lineWidth = rimW * 0.9; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.6; ctx.stroke(front); ctx.restore();
}

/** a wash front sweeping left to right: everything left of a jagged, bleeding edge at x */
export function frontLR(x, seed = 3) {
  const p = new Path2D(); p.moveTo(-300, -80);
  const tri = (y, per, s) => { const v = y / per, i = Math.floor(v), fr = v - i; return Math.pow(1 - Math.abs(2 * fr - 1), 2.2) * Math.pow(hash1(i, s), 1.5); };
  for (let y = -80; y <= H + 80; y += 3) { const lob = (fbm1(y * 0.006, seed, 3) - 0.5) * 260; p.lineTo(x + lob + tri(y, 58, seed + 1) * 230 + tri(y, 23, seed + 4) * 110, y); }
  p.lineTo(-300, H + 80); p.closePath(); return p;
}

// ---------- small shared bits ----------
/** teardrop petal with a soft shadow, as on the reference's water */
export function petal(ctx, x, y, s, rot, { color = INK.petal, shadow = 0.28, alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha;
  if (shadow > 0) { ctx.save(); ctx.translate(x + s * 0.5, y + s * 0.6); ctx.rotate(rot); ctx.fillStyle = `rgba(8,16,40,${shadow})`; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.95, s * 0.62, 0, 0, TAU); ctx.fill(); ctx.restore(); }
  ctx.translate(x, y); ctx.rotate(rot);
  const g = ctx.createLinearGradient(-s, 0, s, 0); g.addColorStop(0, INK.petalPale); g.addColorStop(1, color);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-s * 1.05, 0); ctx.bezierCurveTo(-s * 0.4, -s * 0.85, s * 0.8, -s * 0.8, s, -s * 0.12); ctx.lineTo(s * 0.78, 0); ctx.lineTo(s, s * 0.12); ctx.bezierCurveTo(s * 0.8, s * 0.8, -s * 0.4, s * 0.85, -s * 1.05, 0); ctx.fill();
  ctx.restore();
}
/** thin broken ring (ripple), optionally flattened */
export function ripple(ctx, cx, cy, r, { color = '#DCE7F5', alpha = 0.5, lw = 2, flat = 1, seed = 1, gaps = 3 } = {}) {
  if (r <= 0 || alpha <= 0) return; const R = rng(seed);
  ctx.save(); ctx.strokeStyle = color; ctx.globalAlpha *= alpha; ctx.lineWidth = lw; ctx.lineCap = 'round';
  let a = R() * TAU; for (let i = 0; i < gaps; i++) { const span = (TAU / gaps) * R.range(0.55, 0.9); ctx.beginPath(); ctx.ellipse(cx, cy, r, r * flat, 0, a, a + span); ctx.stroke(); a += TAU / gaps; }
  ctx.restore();
}
