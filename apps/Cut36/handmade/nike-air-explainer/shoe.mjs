// shoe.mjs — the hero: a red Nike Air runner, the window cut into its heel, the Air unit, and the leg.
// Local shoe space: x toward the toe, y down, ground at y = 0, heel at x ~ 0, toe at x ~ 106.
// Everything is vector, bent by one load field, then rasterised per frame on the pixel grid.
import { A, parsePath, densify, xf, mapPts, bands, rrectPts, ellipsePts, strokePts, mixc, th2 } from './pix.mjs';
import { C } from './pal.mjs';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

export const SH = { ankle: [20, -40], ball: [78, 0], heel: [3, 0], unit: [27.8, -13.8], len: 106, winC: [32, -14] };
export const DELTA = 4.7; // how far the unit's top sinks at full load

const P = (d, seg) => densify(parsePath(d, seg), 2.2);
const PATHS = {
  outsole: P('M1 -7 C2 -3 5 0 10 0 L66 0 C80 0 94 -1.2 104.5 -5.5 C106.2 -6.5 106.8 -8.6 106.2 -10.2 L104.5 -9 C97 -5.6 82 -4 66 -4 L10 -4 C6 -4 3 -6 1.5 -9 Z'),
  midsole: P('M1.5 -9 C0.5 -13 0 -18 1 -24 C14 -25 30 -23 44 -20 C58 -17 70 -12.5 82 -11 C92 -9.6 100 -9.4 106.2 -10.2 L104.5 -9 C97 -5.6 82 -4 66 -4 L10 -4 C6 -4 3 -6 1.5 -9 Z'),
  upper: P('M1 -24 C-1 -30 -1.5 -39 1.5 -45 C2 -47 4 -47.5 6 -47 C10 -46 13 -42.5 19 -40.5 C25 -39 30 -41 34 -46 C35.5 -49 38 -52.5 42 -52 C44 -51.5 45.5 -50.5 47 -49 C57 -41.5 67 -34.5 76 -29.5 C84 -27.6 93 -25.6 99 -21.8 C103.2 -19 105.6 -15.5 106.2 -11.6 L106.2 -10.2 C100 -9.4 92 -9.6 82 -11 C70 -12.5 58 -17 44 -20 C30 -23 14 -25 1 -24 Z'),
  mudguard: P('M-4 -29 C14 -30.5 30 -28 44 -25 C56 -22.5 64 -20.3 70 -20.5 C75.5 -20.7 78.5 -24 80 -28 L84 -37 L112 -37 L112 0 L-4 0 Z'),
  heelPanel: P('M-4 -29.5 L11 -30.5 C14.5 -35 14 -42 10 -49 L-4 -50 Z'),
  eyestay: P('M33.5 -44.5 L47 -49.5 L77 -28.6 L72.5 -22.4 L44.5 -42 L37.5 -40.8 Z'),
  collar: P('M6 -47 C10 -46 13 -42.5 19 -40.5 C25 -39 30 -41 34 -46 L33.6 -42.8 C29.6 -37.8 24.6 -36 18.6 -37.6 C13 -39.2 9.6 -42.6 6.4 -43.8 Z'),
  tongue: P('M34 -46 C35.5 -49 38 -52.5 42 -52 C44 -51.5 45.5 -50.5 47 -49 L44.5 -44.5 L37.5 -42.5 Z'),
  toeShine: P('M88 -24.2 C93 -23 97.5 -20.6 100.5 -17.6 C97 -19.6 92.5 -21.4 87.6 -22.4 Z'),
  winExt: P('M12 -20 L40 -19 C44.5 -18.8 46.5 -16 45.5 -13 L44.5 -9.5 C44 -8 42.5 -7 41 -7 L12 -7 C9.5 -7 8 -8.5 8 -11 L8 -16 C8 -18.5 9.5 -20 12 -20 Z'),
};
const GROOVE = densify(parsePath('M50 -9.6 C62 -9.2 76 -7.6 88 -7 C94 -6.8 99 -7 103 -7.8'), 2)[0];
const STITCH2 = densify(parsePath('M1 -32.4 L9.4 -33 C12.4 -36.5 12 -42 9.2 -46.6'), 0.5)[0];
const STITCH = densify(parsePath('M2 -27.2 C14 -28.6 30 -26.1 44 -23.1 C56 -20.6 64 -18.5 70 -18.7 C76.5 -19 80.5 -23 82 -26.4'), 0.5)[0];
const SWOOSH = parsePath('M24 7.8L6.442 15.276c-1.456.616-2.679.925-3.668.925-1.12 0-1.933-.392-2.437-1.177-.317-.504-.41-1.143-.28-1.918.13-.775.476-1.6 1.036-2.478.467-.71 1.232-1.643 2.297-2.8l-.784 1.848c-.28 1.195-.028 2.072.756 2.632.373.261.886.392 1.54.392.522 0 1.11-.084 1.764-.252L24 7.8z', 8);
/** the Swoosh as polygon contours through an affine (24-unit box, centre 12,12) */
export const swooshPts = (m) => xf(SWOOSH, m);
const SWOOSH_ON_SHOE = densify(xf(SWOOSH, A.chain(A.tr(36, -29.2), A.rot(0.13), A.sc(-2.02, 2.02), A.tr(-12, -12))), 2.2);
// the window cut into the heel of the midsole (rest shape)
const WIN = { x: 3.8, y: -22.9, w: 57.5, h: 17.9, r: 5.2 };

/** the load field: everything above the unit sinks with it, the forefoot barely moves, the heel wall bulges */
export function deformer(c) {
  if (!c) return (p) => p;
  return (p) => { const wy = sstep((-7.5 - p[1]) / 12.5), wx = 1 - 0.78 * sstep((p[0] - 46) / 36); const bulge = Math.max(0, 1 - Math.abs(p[1] + 13.75) / 8) * sstep((16 - p[0]) / 14); return [p[0] - c * 0.9 * bulge, p[1] + c * DELTA * wy * wx]; };
}
/** Air unit outline at load c: a capsule that gets flatter, longer and rounder-ended */
export function unitPts(c, inset = 0) {
  const yb = -7.6 - inset, yt = -20 + DELTA * c + inset, x0 = 9.6 - 1.2 * c + inset, x1 = 46 + 1.5 * c - inset; const h = yb - yt; const r = Math.max(0.5, Math.min(h / 2, lerp(4.6, h / 2, clamp(c)) - inset * 0.3));
  return { pts: rrectPts(x0, yt, x1 - x0, h, r, 6), x0, x1, yt, yb, h };
}

/** dimmed copy of the palette (far leg, unlit sign) */
const dimCache = new Map();
export function dimPal(d, to = C.bgLo) { const k = Math.round(clamp(d) * 16); if (k <= 0) return C; if (!dimCache.has(k)) dimCache.set(k, Object.fromEntries(Object.entries(C).map(([n, v]) => [n, mixc(v, to, k / 16)]))); return dimCache.get(k); }

/**
 * Draw the shoe. M: local -> screen. o.c load (-0.1..1), o.cut 0..1 how far the heel window is open,
 * o.pal palette, o.k screen px per unit, o.tau gas clock, o.press 0..1 brightens the gas,
 * o.ghost 0..1 dotted original shape, o.glow 0..1.
 */
export function drawShoe(pix, M, o = {}) {
  const { c = 0, cut = 0, pal = C, k = 1, tau = 0, press = 0, ghost = 0, glow = 0 } = o;
  const D = deformer(c); const S = (pts) => xf(mapPts(pts, D), M); const L = (p) => A.ap(M, D(p)); const lin = (p0, p1, cols, at, dw) => bands(A.ap(M, p0), A.ap(M, p1), cols, at, dw);
  // ---- sole
  pix.fill(S(PATHS.outsole), lin([0, -4.5], [0, 0], [pal.g3, pal.g4, pal.g5], [0.3, 0.72], 0.2), { outline: pal.g7, rimTop: pal.g2 });
  if (k > 1.3) for (let x = 12; x < 98; x += 6) { const y0 = x > 66 ? -((x - 66) * (x - 66)) / 280 : 0; pix.fill(S([[[x, y0 - 1.5], [x + 1.6, y0 - 1.5], [x + 1.6, y0 + 0.4], [x, y0 + 0.4]]]), pal.g7); } // tread
  pix.fill(S(PATHS.midsole), lin([0, -24 + DELTA * c], [0, -4], [pal.m0, pal.m1, pal.m2, pal.m3], [0.16, 0.66, 0.93], 0.12), { outline: pal.m3, rimTop: pal.white });
  { const gr = GROOVE.map(L); for (let i = 0; i + 1 < gr.length; i++) pix.line(gr[i][0] - 0.5, gr[i][1] - 0.5, gr[i + 1][0] - 0.5, gr[i + 1][1] - 0.5, pal.m2); }
  // the visible Air window of the real shoe
  const U = unitPts(c);
  if (cut < 0.98) { const wm = pix.newMask(); pix.fill(S(PATHS.winExt), pal.g8, { outline: pal.m3, out: wm }); drawUnit(pix, M, U, { pal, k, tau, c, clip: wm, small: true }); }
  // ---- upper: mesh base, suede overlays, Swoosh on top
  const um = pix.newMask();
  const base = lin([40, -52], [52, -18], [pal.r0, pal.r1, pal.r2, pal.r3], [0.07, 0.24, 0.8], 0.09);
  const mesh = k > 0.9 ? (x, y) => { const b = base(x, y); return b === pal.r2 && ((x + 2 * y) % 4 === 0) ? pal.r1 : b; } : base;
  pix.fill(S(PATHS.upper), mesh, { outline: pal.r4, rimTop: pal.r1, out: um });
  pix.fill(S(PATHS.heelPanel), lin([4, -50], [4, -30], [pal.r2, pal.r3, pal.r4], [0.2, 0.84], 0.08), { outline: pal.r4, rimTop: pal.r1, clip: um });
  pix.fill(S(PATHS.mudguard), lin([50, -29], [50, -15], [pal.r3, pal.r4], [0.62], 0.1), { outline: pal.r4, rimTop: pal.r2, clip: um });
  pix.fill(S(PATHS.toeShine), pal.r1, { clip: um });
  // stitching just inside the mudguard edge
  { const st = STITCH.map(L); for (let i = 0; i < st.length; i++) if (i % 6 < 3) { const x = Math.round(st[i][0] - 0.5), y = Math.round(st[i][1] - 0.5); if (x >= 0 && y >= 0 && x < pix.w && y < pix.h && um[y * pix.w + x]) pix.set(x, y, pal.r1); } }
  { const st = STITCH2.map(L); for (let i = 0; i < st.length; i++) if (i % 6 < 3) { const x = Math.round(st[i][0] - 0.5), y = Math.round(st[i][1] - 0.5); if (x >= 0 && y >= 0 && x < pix.w && y < pix.h && um[y * pix.w + x]) pix.set(x, y, pal.r2); } }
  pix.fill(S(PATHS.eyestay), lin([47, -49.5], [44.5, -42], [pal.r2, pal.r3], [0.3], 0.3), { outline: pal.r4, rimTop: pal.r1, clip: um });
  for (let i = 0; i < 5; i++) { const u = i / 4; const a = [lerp(49.5, 73, u), lerp(-46.6, -29.6, u)]; const lace = strokePts([[a[0] - 3.4, a[1] + 4.6], [a[0] + 0.8, a[1] - 1.0]], 2.3); pix.fill(S(lace), pal.m0, { outline: k > 1.6 ? pal.r5 : undefined, clip: um }); }
  pix.fill(xf(mapPts(SWOOSH_ON_SHOE, D), M), lin([22, -40], [52, -22], [pal.m0, pal.g1], [0.86], 0.16), { outline: pal.r5, clip: um });
  pix.fill(S(PATHS.tongue), lin([38, -52], [42, -43], [pal.r0, pal.r1], [0.5], 0.3), { outline: pal.r4, rimTop: pal.white, clip: um });
  pix.fill(S(PATHS.collar), lin([20, -42], [20, -37], [pal.r0, pal.r1], [0.5], 0.4), { outline: pal.r4, rimTop: pal.white, clip: um });
  // ---- the cutaway: a window in the heel of the midsole, the unit seated in the foam
  if (cut > 0.02) {
    const wc = SH.winC; const grow = (pts, f) => mapPts(pts, (p) => [wc[0] + (p[0] - wc[0]) * f, wc[1] + (p[1] - wc[1]) * f]);
    const Wo = densify(grow(rrectPts(WIN.x, WIN.y, WIN.w, WIN.h, WIN.r, 6), cut), 2.2), Wi = densify(grow(rrectPts(WIN.x + 1.1, WIN.y + 1.1, WIN.w - 2.2, WIN.h - 2.2, WIN.r - 1, 6), cut), 2.2);
    pix.fill(S(Wo), lin([0, -23 + DELTA * c], [0, -5], [pal.g0, pal.m0, pal.m2], [0.3, 0.8], 0.1), { outline: pal.m3 }); // the cut wall, lit from above
    const wm = pix.newMask();
    const face = k > 1.4 ? (x, y) => ((x * 5 + y * 9) % 13 === 0 ? pal.m3 : ((x * 3 + y * 7) % 11 === 0 ? pal.m1 : pal.foam)) : pal.foam; // cut foam with open cells
    pix.fill(S(Wi), face, { outline: pal.m3, out: wm });
    const pocket = unitPts(c, -0.8); pix.fill(xf(pocket.pts, M), pal.g8, { clip: wm });
    drawUnit(pix, M, U, { pal, k, tau, c, clip: wm, press, glow });
    if (ghost > 0) { const g = unitPts(0); const pts = xf(densify(g.pts, 0.5), M)[0]; const ph = Math.floor(tau * 5); let lx = -1, ly = -1, n = 0; for (const p of pts) { const x = Math.round(p[0] - 0.5), y = Math.round(p[1] - 0.5); if (x === lx && y === ly) continue; lx = x; ly = y; n++; if (((n + ph) % 4) < 2 && x >= 0 && y >= 0 && x < pix.w && y < pix.h) pix.set(x, y, pal.b5); } }
  }
}

/** the Air unit: a clear blue bag, bright skin on top, weld seams, and gas dots that crowd as it squashes */
function drawUnit(pix, M, U, { pal, k, tau, c, clip, small = false, press = 0, glow = 0 }) {
  const top = A.ap(M, [0, U.yt]), bot = A.ap(M, [0, U.yb]);
  const um = pix.newMask();
  pix.fill(xf(U.pts, M), bands(top, bot, [pal.b0, pal.b1, pal.b2, pal.b3], [0.1, 0.36, 0.84], 0.14), { outline: pal.b4, clip, out: um });
  if (small && k < 1.6) return;
  // weld seams split the bag into chambers; they shorten with the bag
  for (const sx of [0.3, 0.52, 0.74]) { const x = lerp(U.x0, U.x1, sx); pix.fill(xf(strokePts([[x, U.yt + 1.2], [x, U.yb - 1.2]], 0.45), M), pal.b3, { clip: um }); }
  // gas: the same number of dots in less room when loaded
  const n = small ? 12 : 30; for (let i = 0; i < n; i++) {
    const a = i * 12.9898, sp = 0.5 + ((i * 7) % 5) * 0.16; const tri = (v) => { const f = ((v % 2) + 2) % 2; return f < 1 ? f : 2 - f; };
    const u = tri(a * 0.37 + tau * sp * 0.9), v = tri(a * 0.61 + tau * sp * 1.3 + i);
    const p = A.ap(M, [lerp(U.x0 + 2.2, U.x1 - 2.2, u), lerp(U.yt + 1.6, U.yb - 1.6, v)]); const x = Math.round(p[0] - 0.5), y = Math.round(p[1] - 0.5);
    const s = k > 3 ? 2 : 1; const col = (i % 3 === 0 || press > 0.5) ? pal.white : pal.b0;
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < pix.w && yy < pix.h && um[yy * pix.w + xx]) pix.set(xx, yy, col); }
  }
  // specular streak along the top skin
  pix.fill(xf(strokePts([[U.x0 + 3.2, U.yt + 1.5], [lerp(U.x0, U.x1, 0.42), U.yt + 1.5]], 0.7), M), pal.white, { clip: um });
  if (glow > 0) { const cc = A.ap(M, [(U.x0 + U.x1) / 2, (U.yt + U.yb) / 2]); pix.glow(cc[0], cc[1], 22 * k, pal.b1, 0.45 * glow); }
}

// ---------- the leg ----------
export const THIGH = 114, SHIN = 110;
/** limb outline from a to b: wf/wb = front/back half-width profiles [[u, w], ...] */
function limbPts(a, b, wf, wb, n = 12) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux; // n points to the runner's back when the limb hangs down
  const prof = (pr, u) => { for (let i = 0; i + 1 < pr.length; i++) if (u <= pr[i + 1][0]) { const t = sstep((u - pr[i][0]) / (pr[i + 1][0] - pr[i][0])); return lerp(pr[i][1], pr[i + 1][1], t); } return pr[pr.length - 1][1]; };
  const F = [], B = []; for (let i = 0; i <= n; i++) { const u = i / n, px = a[0] + dx * u, py = a[1] + dy * u; const f = prof(wf, u), bk = prof(wb, u); F.push([px - nx * f, py - ny * f]); B.push([px + nx * bk, py + ny * bk]); }
  return { pts: [F.concat(B.reverse())], n: [nx, ny] };
}
/** knee from hip and ankle (two-bone IK, knee forward) */
export function kneeOf(hip, ankle) {
  let dx = ankle[0] - hip[0], dy = ankle[1] - hip[1]; let d = Math.hypot(dx, dy); const dm = THIGH + SHIN - 0.5; if (d > dm) { dx *= dm / d; dy *= dm / d; d = dm; }
  const a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d), h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a)); const ux = dx / d, uy = dy / d;
  return [hip[0] + ux * a + uy * h, hip[1] + uy * a - ux * h];
}
/** draw thigh (with the leg of the shorts), shin and sock in world space through camera Mc */
export function drawLeg(pix, Mc, hip, ankle, { pal = C, k = 1 } = {}) {
  const knee = kneeOf(hip, ankle); const W = (pts) => xf(pts, Mc); const w = (p) => A.ap(Mc, p);
  const shin = limbPts(knee, ankle, [[0, 10.5], [0.25, 9], [0.7, 7], [1, 6.6]], [[0, 10.5], [0.3, 15.5], [0.55, 12], [0.78, 7.8], [1, 7]], 16);
  const sA = [knee[0] - shin.n[0] * 10, knee[1] - shin.n[1] * 10], sB = [knee[0] + shin.n[0] * 15, knee[1] + shin.n[1] * 15];
  pix.fill(W(shin.pts), bands(w(sA), w(sB), [pal.s0, pal.s1, pal.s2], [0.34, 0.72], 0.14), { outline: pal.s3, noEdge: true });
  const thigh = limbPts(hip, knee, [[0, 20], [0.5, 17], [1, 11]], [[0, 21], [0.45, 18], [1, 10.8]], 14);
  const tA = [knee[0] - thigh.n[0] * 15, knee[1] - thigh.n[1] * 15], tB = [knee[0] + thigh.n[0] * 17, knee[1] + thigh.n[1] * 17];
  pix.fill(W(thigh.pts), bands(w(tA), w(tB), [pal.s0, pal.s1, pal.s2], [0.36, 0.74], 0.14), { outline: pal.s3, noEdge: true });
  pix.fill(W(ellipsePts(knee[0], knee[1], 10.4, 10.4, 16)), bands(w(tA), w(tB), [pal.s0, pal.s1, pal.s2], [0.4, 0.78], 0.14), {});
  // shorts: a looser sleeve over the top half of the thigh
  const hem = [lerp(hip[0], knee[0], 0.5), lerp(hip[1], knee[1], 0.5)]; const sh = limbPts(hip, hem, [[0, 23], [1, 19.5]], [[0, 24], [1, 20.5]], 6);
  pix.fill(W(sh.pts), bands(w([hem[0] - thigh.n[0] * 19, hem[1] - thigh.n[1] * 19]), w([hem[0] + thigh.n[0] * 20, hem[1] + thigh.n[1] * 20]), [pal.g5, pal.g6, pal.g7], [0.3, 0.72], 0.14), { outline: pal.g8, noEdge: true });
  // sock: the last fifth of the shin, a little proud of the skin, two red bands at the cuff
  const u0 = 0.8; const s0 = [lerp(knee[0], ankle[0], u0), lerp(knee[1], ankle[1], u0)]; const ext = [ankle[0] + (ankle[0] - knee[0]) * 0.07, ankle[1] + (ankle[1] - knee[1]) * 0.07];
  const sock = limbPts(s0, ext, [[0, 7.8], [1, 8.2]], [[0, 8.4], [1, 8.4]], 3); const sm = pix.newMask();
  pix.fill(W(sock.pts), bands(w([s0[0] - shin.n[0] * 7, s0[1] - shin.n[1] * 7]), w([s0[0] + shin.n[0] * 7.6, s0[1] + shin.n[1] * 7.6]), [pal.g0, pal.g1, pal.g2], [0.4, 0.78], 0.14), { outline: pal.g4, out: sm });
  if (k > 2.4) { const cuff = limbPts(s0, [lerp(s0[0], ankle[0], 0.42), lerp(s0[1], ankle[1], 0.42)], [[0, 7.8], [1, 8]], [[0, 8.4], [1, 8.4]], 2); const ax = A.ap(Mc, s0), bx = A.ap(Mc, [s0[0] + shin.n[0], s0[1] + shin.n[1]]); const ux = bx[0] - ax[0], uy = bx[1] - ax[1]; pix.fill(W(cuff.pts), (x, y) => (Math.floor(((x - ax[0]) * ux + (y - ax[1]) * uy) / (ux * ux + uy * uy) * (k * 0.5)) & 1 ? pal.g1 : 0), { clip: sm }); }
  if (k > 1.6) for (const u of [0.1, 0.24]) { const c = [lerp(s0[0], ankle[0], u), lerp(s0[1], ankle[1], u)]; pix.fill(W(strokePts([[c[0] - shin.n[0] * 9, c[1] - shin.n[1] * 9], [c[0] + shin.n[0] * 9, c[1] + shin.n[1] * 9]], 1.5)), pal.r2, { clip: sm }); }
  return knee;
}
/** hips and the start of the torso, in the dark of the shorts: it only has to carry the legs into the shadow */
export function drawHips(pix, Mc, hip, { pal = C } = {}) {
  const W = (pts) => xf(pts, Mc); const top = [hip[0] + 16, hip[1] - 120];
  const torso = limbPts([hip[0] + 2, hip[1] + 6], top, [[0, 24], [1, 21]], [[0, 25], [1, 20]], 5);
  pix.fill(W(torso.pts), bands(A.ap(Mc, [hip[0] + 26, hip[1]]), A.ap(Mc, [hip[0] - 24, hip[1]]), [pal.g8, pal.g8], [0.3], 0.14), { outline: pal.g8, noEdge: true });
  pix.fill(W(ellipsePts(hip[0], hip[1] + 2, 25, 24, 22)), bands(A.ap(Mc, [hip[0] + 24, hip[1] - 10]), A.ap(Mc, [hip[0] - 22, hip[1] + 14]), [pal.g5, pal.g6, pal.g7], [0.26, 0.7], 0.14), {});
}
