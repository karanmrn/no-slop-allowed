// scene.mjs — the stage: navy void, the warm track (their brown wall is our ground), the trackside sign.
import { Pix, A, mixc, th2, th4, text, measure, ellipsePts, xf } from './pix.mjs';
import { C } from './pal.mjs';
import { SLAB12 } from './fonts.mjs';
import { swooshPts } from './shoe.mjs';

const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** the track: a lit plane seen from a low side angle. G = distance travelled (world units) scrolls the texture */
export function drawTrack(pix, cam, G) {
  const { k, wx, wy, sx, sy } = cam; const yFar = Math.round(sy + k * (-13 - wy)); const y0 = Math.max(0, yFar); if (y0 >= pix.h) return;
  for (let y = y0; y < pix.h; y++) { const w = (y + 0.5 - sy) / k + wy; // world y of this row
    for (let x = 0; x < pix.w; x++) { let c; const t = th2(x, y);
      if (y === yFar) c = C.br0; else if (w < -9.5) c = C.br1; else if (w < -8.5) c = t > 0.5 ? C.br1 : C.br2; else if (w < 24) c = C.br2; else if (w < 30) c = (w - 24) / 6 > t ? C.br3 : C.br2; else if (w < 50) c = C.br3; else if (w < 58) c = (w - 50) / 8 > t ? C.br4 : C.br3; else c = C.br4;
      if (w >= 13 && w < 15.4) c = C.br0; else if (w >= 15.4 && w < 16.2) c = C.br3; // painted lane line and its edge
      pix.buf[y * pix.w + x] = c; } }
  // grit: world-anchored specks that scroll with the ground
  const cell = 9; const xa = (0 - sx) / k + wx + G, xb = (pix.w - sx) / k + wx + G, ya = (y0 - sy) / k + wy, yb = (pix.h - sy) / k + wy;
  for (let j = Math.floor(ya / cell); j <= Math.floor(yb / cell); j++) for (let i = Math.floor(xa / cell); i <= Math.floor(xb / cell); i++) {
    const h = hash(i, j); if (h > 0.62) continue; const gx = (i + hash(i + 31, j)) * cell - G, gy = (j + hash(i, j + 57)) * cell; if (gy < -11 || (gy > 12 && gy < 17)) continue;
    const px = Math.round(sx + k * (gx - wx)), py = Math.round(sy + k * (gy - wy)); if (py <= yFar) continue; const col = h < 0.3 ? (gy > 28 ? C.br4 : C.br3) : gy > 28 ? C.br2 : C.br1; const s = k > 2.6 ? 2 : 1; const len = h < 0.12 ? (k > 2.6 ? 5 : 3) : s;
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < len; dx++) pix.set(px + dx, py + dy, col); }
}
/** contact shadow under a shoe: dithered ellipse that tightens as the foot comes down */
export function drawShadow(pix, cam, x, y, h, far = false) {
  const { k, wx, wy, sx, sy } = cam; const f = Math.max(0.25, 1 - h / 170); const rx = 56 * f * k, ry = Math.max(1.5, 4.6 * f * k); const cx = sx + k * (x - wx), cy = sy + k * (y - wy);
  const pts = ellipsePts(cx, cy, rx, ry, 30); const core = ellipsePts(cx, cy, rx * 0.72, ry * 0.6, 24);
  pix.fill(pts, (px, py) => (th2(px, py) > (far ? 0.7 : 0.4) ? C.br4 : 0)); if (h < 60) pix.fill(core, far ? (px, py) => (th2(px, py) > 0.3 ? C.br4 : 0) : C.br4);
}

// ---------- the sign: a gold riveted frame on two posts, navy panel, Swoosh and the line ----------
const SW = 98, SHT = 106; let signPix = null;
function buildSign() {
  const p = new Pix(SW, SHT); p.clear(0);
  // frame
  p.rect(0, 0, SW, SHT, C.signDark); p.rect(1, 1, SW - 2, SHT - 2, C.sign); p.rect(1, 1, SW - 2, 1, C.signHi); p.rect(1, 1, 1, SHT - 2, C.signHi); p.rect(2, SHT - 3, SW - 3, 2, C.signLo); p.rect(SW - 3, 2, 2, SHT - 4, C.signLo);
  p.rect(7, 7, SW - 14, SHT - 14, C.signDeep); p.rect(8, 8, SW - 16, SHT - 16, C.signNavy);
  // faint blueprint grid, as on their panel
  for (let y = 8; y < SHT - 8; y++) for (let x = 8; x < SW - 8; x++) if (((x - 8) % 9 === 4 || (y - 8) % 9 === 4) && ((x + y) & 1)) p.set(x, y, C.signNavyHi);
  p.rect(9, 9, SW - 18, 1, C.signLo); p.rect(9, SHT - 10, SW - 18, 1, C.signLo); p.rect(9, 9, 1, SHT - 18, C.signLo); p.rect(SW - 10, 9, 1, SHT - 18, C.signLo);
  // rivets
  const rivet = (x, y) => { p.rect(x, y, 3, 3, C.signDark); p.rect(x, y, 2, 2, C.g0); p.set(x + 1, y + 1, C.g2); };
  for (let i = 0; i < 9; i++) { const x = 3 + Math.round(i * (SW - 9) / 8); rivet(x, 2); rivet(x, SHT - 5); } for (let i = 1; i < 9; i++) { const y = 2 + Math.round(i * (SHT - 7) / 9); rivet(2, y); rivet(SW - 5, y); }
  // Swoosh with a drop shadow
  const sm = (dx, dy) => swooshPts(A.chain(A.tr(SW / 2 + dx, 30 + dy), A.sc(2.75, 2.75), A.tr(-12, -12)));
  p.fill(sm(2, 2), C.shadow); p.fill(sm(0, 0), C.signCream, { outline: undefined });
  // divider with a diamond
  p.rect(22, 54, SW - 44, 1, C.signLo); for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) p.set(SW / 2 + dx, 54 + dy, C.sign);
  // the line, in the plaque face, yellow with a shadow like their FOLLOW
  const l1 = 'JUST', l2 = 'DO IT.'; const w1 = measure(SLAB12, l1), w2 = measure(SLAB12, l2);
  const shade = (x, y, r) => (r < 2 ? C.signHi : r > 9 ? C.signLo : C.sign);
  text(p, SLAB12, l1, Math.round(SW / 2 - w1 / 2), 61, shade, { shadow: [1, 2, C.shadow] }); text(p, SLAB12, l2, Math.round(SW / 2 - w2 / 2) + 1, 78, shade, { shadow: [1, 2, C.shadow] });
  return p;
}
export const SIGN = { x: 95.5, y: -288.6, w: SW, h: SHT, k0: 0.88 }; // world placement of the board (top-left); 1:1 pixels at the wide scale k0
/** lit 0..1: unlit boards sink toward the stage colour; flash adds a white pop */
export function drawSign(pix, cam, lit = 1, flash = 0) {
  if (!signPix) signPix = buildSign(); const { k, wx, wy, sx, sy } = cam;
  const s = k / SIGN.k0; const X0 = Math.round(sx + k * (SIGN.x - wx)), Y0 = Math.round(sy + k * (SIGN.y - wy)), X1 = X0 + s * SW, Y1 = Y0 + s * SHT; if (X0 >= pix.w || Y0 >= pix.h || X1 < 0) return;
  const dim = (c) => { let o = lit >= 1 ? c : mixc(c, C.bg, 0.88 * (1 - lit)); if (flash > 0) o = mixc(o, C.white, flash); return o; };
  // posts down to the far edge of the track
  const yG = sy + k * (-13 - wy); if (k < 1.9) for (const px of [16, SW - 20]) { const xa = Math.round(X0 + s * px), w = Math.max(2, Math.round(4 * s)); for (let y = Math.max(0, Math.round(Y1)); y < Math.min(pix.h, yG); y++) for (let x = 0; x < w; x++) pix.set(xa + x, y, dim(x === 0 ? C.signLo : x >= w - 1 ? C.signDark : C.signDeep)); }
  const xa = Math.max(0, Math.round(X0)), xb = Math.min(pix.w, Math.round(X1)), ya = Math.max(0, Math.round(Y0)), yb = Math.min(pix.h, Math.round(Y1));
  for (let y = ya; y < yb; y++) { const v = Math.min(SHT - 1, Math.floor((y + 0.5 - Y0) / s)); for (let x = xa; x < xb; x++) { const u = Math.min(SW - 1, Math.floor((x + 0.5 - X0) / s)); const c = signPix.buf[v * SW + u]; if (c) pix.buf[y * pix.w + x] = dim(c); } }
}

/** composite the runner layer with a dithered fade into the stage above the knees (world y between y0 and y1) */
export function compositeFade(pix, lay, cam, yStart = -262, yEnd = -312) {
  const { k, wy, sy } = cam; const W = pix.w;
  for (let y = 0; y < pix.h; y++) { const w = (y + 0.5 - sy) / k + wy; const f = (yStart - w) / (yStart - yEnd); const o = y * W;
    if (f <= 0) { for (let x = 0; x < W; x++) { const c = lay.buf[o + x]; if (c) pix.buf[o + x] = c; } continue; }
    if (f >= 1) continue;
    for (let x = 0; x < W; x++) { const c = lay.buf[o + x]; if (!c) continue; const q = 1 + Math.floor(f * 3); pix.buf[o + x] = mixc(c, pix.buf[o + x], q / 4); } } // flat steps, like a spotlight falling off
}
