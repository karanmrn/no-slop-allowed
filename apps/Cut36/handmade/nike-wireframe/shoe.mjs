// handmade/nike-wireframe/shoe.mjs — a running shoe as 3D curves and cross-sections.
// Units are millimetres. x runs heel (0) to toe (300), y is up from the ground, z is across; lateral is +z.
// The model is a set of named polylines (what gets drawn) plus a triangle skin (what hides lines behind it).
import { clamp, lerp, TAU, cached } from '../engine/core.mjs';
import { spline, curve1, resample, ss, swooshOutline, mix3 } from './wire.mjs';

export const LEN = 300;

// ---------- sole ----------
// plan of the feather line (where upper meets midsole): heel → lateral side → toe → medial side
const OUT = [[-4, 0], [4, 21], [24, 36], [58, 41], [98, 40], [140, 42], [180, 49], [214, 54], [246, 51], [272, 41], [290, 24],
  [300, -2], [295, -24], [279, -41], [252, -50], [216, -53], [180, -48], [145, -39], [110, -34], [75, -36], [42, -39], [18, -33], [3, -18]];
const NU = 360;
const LOOP = resample(spline(OUT, 16, true), NU, true);          // [x, z], equal steps of length, u = i / NU
let iToe = 0; for (let i = 0; i < NU; i++) if (LOOP[i][0] > LOOP[iToe][0]) iToe = i;
export const U_TOE = iToe / NU;
/** plan point of the feather line at u in [0,1) */
export function PU(u) { u = ((u % 1) + 1) % 1; const f = u * NU, i = Math.floor(f), t = f - i, a = LOOP[i % NU], b = LOOP[(i + 1) % NU]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
function uAtX(x, i0, i1) { // x is monotone between sample i0 and i1
  const inc = LOOP[i1 % NU][0] > LOOP[i0][0];
  let lo = i0, hi = i1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((LOOP[m % NU][0] < x) === inc) lo = m; else hi = m; }
  const a = LOOP[lo % NU][0], b = LOOP[hi % NU][0]; return (lo + clamp((x - a) / ((b - a) || 1))) / NU;
}
export const uLat = (x) => uAtX(x, 0, iToe);
export const uMed = (x) => uAtX(x, iToe, NU);
export const uSide = (x, sgn) => (sgn > 0 ? uLat(x) : uMed(x));
const zLat = (x) => PU(uLat(x))[1], zMed = (x) => PU(uMed(x))[1];
const ZC = (x) => (zLat(x) + zMed(x)) / 2;

export const yB = (x) => 16 * clamp((60 - x) / 66) ** 2 + 32 * clamp((x - 176) / 126) ** 2;       // heel bevel, toe spring
export const thick = (x) => lerp(40, 23, ss(30, 215, x)) - 9 * ss(235, 302, x);                 // midsole + outsole
export const yT = (x) => yB(x) + thick(x);
const flare = (x) => 1.07 + 0.08 * ss(170, 20, x);
/** a point on the midsole wall: eta 0 = outsole edge on the ground, 1 = feather line. ext < 1 is the extrusion still rising. */
export function wall(u, eta, ext = 1) {
  const [x, z] = PU(u), pe = Math.min(1, ext), e = eta * pe;
  const xb = 148 + (x - 148) * 1.016, zb = z * flare(x);
  return [lerp(xb, x, e), yB(x) * pe + thick(x) * eta * ext, lerp(zb, z, e)];
}

// ---------- upper ----------
const soft = (d, r) => (d > 0 ? (d * d) / (d + r) : 0);
const AX = (x) => x + 0.7 * soft(46 - x, 12) - 0.55 * soft(x - 244, 12);      // where a rib's far end sits on the centre line
const HC = curve1([[-4, 126], [10, 119], [30, 106], [50, 100], [68, 96], [88, 99], [104, 104], [118, 110], [140, 99], [165, 88], [190, 78], [212, 70], [244, 62], [258, 57], [276, 52]]);
const HV = (x) => HC(x <= 244 ? x : AX(x));
const KE = (x) => lerp(0.8, 0.72, ss(40, 130, x)) + 0.12 * ss(200, 270, x);
export const RO = (x) => (x < 100 ? 0.56 : x < 120 ? lerp(0.56, 0.40, ss(100, 120, x)) : x < 198 ? lerp(0.40, 0.30, (x - 120) / 78) : x < 209 ? 0.30 * Math.sqrt(1 - ((x - 198) / 11) ** 2) : 0);
/** the upper's cross-section starting at feather-line param u: at(phi) climbs from the feather line (0) to the rim or the crown (pm) */
export function section(u) {
  const [x, z] = PU(u), yt = yT(x), ax = AX(x), az = ZC(ax), hv = HV(x), k = KE(x), ro = RO(x);
  const pm = ro > 0 ? Math.acos(Math.pow(ro, 1 / k)) : Math.PI / 2;
  const at = (phi) => { const c = Math.pow(Math.max(0, Math.cos(phi)), k), s = Math.pow(Math.max(0, Math.sin(phi)), k); return [ax + (x - ax) * c, yt + (hv - yt) * s, az + (z - az) * c]; };
  const phiAtY = (y) => Math.min(pm, Math.asin(Math.pow(clamp((y - yt) / (hv - yt)), 1 / k)));
  return { x, z, yt, ax, az, hv, k, ro, pm, at, phiAtY };
}
const ribPts = (u, n = 36) => { const s = section(u), o = []; for (let i = 0; i <= n; i++) o.push(s.at((i / n) * s.pm)); return o; };

// stations
export const XE = [197, 181, 165, 149, 133];                                     // eyelet rows, toe to collar
const XR = [37, 69, 101, 133, 165, 197, 229];                                    // rib stations along each side
const fan = (u0, u1, n) => { const o = []; for (let k = 1; k < n; k++) o.push(u0 + (u1 - u0) * k / n); return o; };
const RIBS = [];                                                                 // { u, x, side, kind }
for (const x of XR) { RIBS.push({ u: uLat(x), x, side: 1 }); RIBS.push({ u: uMed(x), x, side: -1 }); }
for (const u of fan(uMed(37) - 1, uLat(37), 4)) RIBS.push({ u: (u + 1) % 1, x: PU(u)[0], side: 0, fan: 'heel' });
export const U_SEAM = uLat(XE[0]);                                               // where the first line closes on itself

// tongue
const TX0 = 96, TX1 = 209;
const roW = (x) => { const q = Math.max(x, 120); return RO(q) * (zLat(q) - zMed(q)) / 2 + 0.6; };
const tongueW = (x) => lerp(17.5, roW(x), ss(108, 124, x));
const tongueTop = (x) => (x >= 118 ? HC(x) - 1.2 : HC(118) - 1.2 + (118 - x) * 0.6);
const tongueSag = (x) => { const s = section(uLat(Math.max(x, 120))); return lerp(5, (s.hv - s.yt) * (1 - Math.pow(Math.sin(s.pm), s.k)) + 0.5, ss(108, 124, x)); };
const tongue = (x, f) => { const w = tongueW(x); return [x, tongueTop(x) - tongueSag(x) * f * f, ZC(x) + w * f]; };     // f in -1..1 across

// eyelets and laces
function eyelet(x, sgn) {
  const u = uSide(x, sgn), s = section(u), phi = Math.acos(Math.pow(s.ro + 0.095, 1 / s.k)), c = s.at(phi);
  const s2 = section(uSide(x + 2, sgn)), c2 = s2.at(Math.acos(Math.pow(s2.ro + 0.095, 1 / s2.k)));
  const a = s.at(phi - 0.03), b = s.at(phi + 0.03);
  const t1 = nrm([c2[0] - c[0], c2[1] - c[1], c2[2] - c[2]]), t2 = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  return { c, t1, t2 };
}
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const EYE = { L: XE.map((x) => eyelet(x, 1)), M: XE.map((x) => eyelet(x, -1)) };
export { HC, ZC, AX, tongue, EYE, TX0, TX1 };
export const KNOT = [124, HC(124) + 4.5, ZC(124)];
function laceSeg(a, b, n = 10) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, p = mix3(a, b, t); const tg = tongue(clamp(p[0], TX0, TX1), clamp((p[2] - ZC(p[0])) / tongueW(p[0]), -1, 1)); p[1] = Math.max(p[1], tg[1] + 1.6) + 1.6 * Math.sin(Math.PI * t); o.push(p); } return o; }
function lacePath(first, startSide) { // zig-zag up the eyelets, ends at the knot
  const o = [...first]; let side = startSide;
  for (let k = 0; k < XE.length - 1; k++) { const a = (side > 0 ? EYE.L : EYE.M)[k].c, b = (side > 0 ? EYE.M : EYE.L)[k + 1].c; const s = laceSeg(a, b); o.push(...(o.length ? s.slice(1) : s)); side = -side; }
  const last = (side > 0 ? EYE.L : EYE.M)[XE.length - 1].c; o.push(...laceSeg(last, KNOT, 6).slice(1));
  return o;
}

// Air unit: a pill-shaped chamber through the heel of the midsole
export const AIR = { x0: 33, x1: 105, y0: 9.5, y1: 30.5 };
AIR.xc = (AIR.x0 + AIR.x1) / 2; AIR.yc = (AIR.y0 + AIR.y1) / 2; AIR.r = (AIR.y1 - AIR.y0) / 2;
function stadium(inset = 0, n = 10) { // [x, y] loop, starts at top-left of the straight, clockwise seen from +z
  const r = AIR.r - inset, xa = AIR.x0 + AIR.r, xb = AIR.x1 - AIR.r, o = [];
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 - (i / n) * Math.PI; o.push([xb + r * Math.cos(a), AIR.yc + r * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 - (i / n) * Math.PI; o.push([xa + r * Math.cos(a), AIR.yc + r * Math.sin(a)]); }
  return o;
}
const onWall = (x, y, sgn, inset = 0) => { const p = wall(uSide(x, sgn), clamp((y - yB(x)) / thick(x))); p[1] = y; p[2] -= sgn * inset; return p; };

// the top silhouette in side view, for mapping the shoe onto other shapes
export const YHI = curve1([[-4, 121], [8, 120], [30, 102], [66, 92], [96, 108], [108, 123], [120, 111], [165, 89], [209, 72], [246, 62], [276, 53], [300, 54]]);

// ---------- model ----------
/** sole lines for a given extrusion (0 = flat outline on the ground, 1 = full midsole) */
export function soleLines(ext = 1) {
  const L = [], loop = (eta, n = 180) => { const o = []; for (let i = 0; i <= n; i++) o.push(wall(i / n, eta, ext)); return o; };
  L.push({ key: 'sole.bottom', kind: 'bright', group: 'sole', pts: loop(0) });
  if (ext > 0.001) {
    L.push({ key: 'sole.top', kind: 'bright', group: 'sole', pts: loop(1) });
    L.push({ key: 'sole.mid', kind: 'mid', group: 'sole', pts: loop(0.15) });
    { const us = []; for (let x = 252; x >= 34; x -= 4) us.push(uLat(x)); const ua = uLat(34), ub = uMed(34) - 1; for (let i = 1; i < 30; i++) us.push((lerp(ua, ub, i / 30) + 1) % 1); for (let x = 34; x <= 252; x += 4) us.push(uMed(x));
      L.push({ key: 'sole.sculpt', kind: 'mid', group: 'sculpt', pts: us.map((u) => wall(u, lerp(0.87, 0.34, ss(108, 222, PU(u)[0])), ext)) }); }
    for (const r of RIBS) L.push({ key: `sole.strut.${r.u.toFixed(4)}`, kind: 'mesh', group: 'strut', x: r.x, side: r.side, pts: [wall(r.u, 0, ext), wall(r.u, 1, ext)] });
    for (const x of XR) L.push({ key: `sole.deck.${x}`, kind: 'mesh', group: 'deck', x, pts: [wall(uLat(x), 1, ext), wall(uMed(x), 1, ext)] });
  }
  for (let x = 15; x <= 285; x += 18) L.push({ key: `sole.tread.${x}`, kind: 'mesh', group: 'tread', x, pts: [wall(uLat(x), 0, ext), wall(uMed(x), 0, ext)] });
  return L;
}

function buildUpper() {
  const L = [];
  // ribs
  for (const r of RIBS) L.push({ key: `rib.${r.u.toFixed(4)}`, kind: 'mesh', group: 'rib', x: r.x, side: r.side, fan: r.fan, pts: ribPts(r.u) });
  // the opening: collar, both eyestay edges and the U at the throat, as one loop (starts at the throat U, lateral side first)
  { const us = []; const add = (xa, xb, sgn, step) => { const n = Math.ceil(Math.abs(xb - xa) / step); for (let i = 0; i <= n; i++) us.push(uSide(lerp(xa, xb, i / n), sgn)); };
    add(208.99, 198, 1, 0.6); add(197, 40, 1, 3);
    const ua = uLat(40), ub = uMed(40) - 1; for (let i = 1; i < 40; i++) us.push(((lerp(ua, ub, i / 40)) + 1) % 1);
    add(40, 197, -1, 3); add(198, 208.99, -1, 0.6);
    const pts = us.map((u) => { const s = section(u); return s.at(s.pm); }); pts.push(pts[0].slice());
    L.push({ key: 'rim', kind: 'bright', group: 'rim', pts }); }
  // crown from the throat to the toe, then down the nose
  { const pts = []; for (let x = 209; x <= AX(300) + 0.01; x += 3) pts.push([x, HC(x), ZC(x)]); const s = section(U_TOE); for (let i = 14; i >= 0; i--) pts.push(s.at((i / 14) * s.pm)); L.push({ key: 'crown', kind: 'mesh', group: 'crown', pts }); }
  // toe bumper: a short line round the tip, a third of the way up
  { const pts = [], ua = uLat(258), ub = uMed(258); for (let i = 0; i <= 40; i++) { const s = section(lerp(ua, ub, i / 40)); pts.push(s.at(0.36 * s.pm)); } L.push({ key: 'bumper', kind: 'mid', group: 'detail', pts }); }
  // heel counter, both sides
  for (const sgn of [1, -1]) { const pts = []; for (let i = 0; i <= 18; i++) { const e = i / 18, x = 50 - 20 * Math.pow(e, 1.5), s = section(uSide(x, sgn)); pts.push(s.at(e * s.pm)); } L.push({ key: `counter.${sgn}`, kind: 'mid', group: 'detail', side: sgn, pts }); }
  // tongue
  { const pts = []; const y = (x, f) => tongue(x, f);
    for (let x = 122; x >= 103; x -= 3) pts.push(y(x, 1));
    for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push(tongue(103 - 7 * Math.sin(a), 1 - 0.3 * (1 - Math.cos(a)))); }
    for (let i = 1; i < 10; i++) pts.push(tongue(96, lerp(0.7, -0.7, i / 10)));
    for (let i = 6; i >= 0; i--) { const a = (i / 6) * Math.PI / 2; pts.push(tongue(103 - 7 * Math.sin(a), -(1 - 0.3 * (1 - Math.cos(a))))); }
    for (let x = 106; x <= 122; x += 3) pts.push(y(x, -1));
    L.push({ key: 'tongue', kind: 'bright', group: 'tongue', pts });
    L.push({ key: 'tongue.under', kind: 'mid', group: 'tongue', pts: pts.filter((p) => p[0] <= 119).map((p) => [p[0] + 2.2, p[1] - 5, p[2] * 0.96]) });
    const mid = []; for (let x = 96; x <= 122; x += 3) mid.push(tongue(x, 0)); L.push({ key: 'tongue.mid', kind: 'mesh', group: 'tongue', pts: mid }); }
  // eyelets
  for (const [nm, arr] of [['L', EYE.L], ['M', EYE.M]]) arr.forEach((e, i) => { const pts = []; for (let k = 0; k <= 12; k++) { const a = (k / 12) * TAU; pts.push([e.c[0] + 2.5 * (Math.cos(a) * e.t1[0] + Math.sin(a) * e.t2[0]), e.c[1] + 2.5 * (Math.cos(a) * e.t1[1] + Math.sin(a) * e.t2[1]) + 0.4, e.c[2] + 2.5 * (Math.cos(a) * e.t1[2] + Math.sin(a) * e.t2[2])]); } L.push({ key: `eye.${nm}${i}`, kind: 'thin', group: 'eyelet', i, pts }); });
  // laces: a bar across the first row, then two strands crossing up to the knot
  const bar = laceSeg(EYE.L[0].c, EYE.M[0].c);
  L.push({ key: 'lace.A', kind: 'lace', group: 'lace', pts: lacePath(bar, -1) });          // the strand the point draws: L0 → M0 → L1 → M2 → …
  L.push({ key: 'lace.B', kind: 'lace', group: 'lace', pts: lacePath([], 1) });            // its mirror: L0 → M1 → L2 → …
  // bow
  for (const sgn of [1, -1]) {
    const k = KNOT, loopc = [[k[0], k[1], k[2]], [k[0] - 2, k[1] + 2.5, k[2] + sgn * 7], [k[0] - 1, k[1] - 1, k[2] + sgn * 16], [k[0] + 5, k[1] - 5, k[2] + sgn * 19], [k[0] + 8, k[1] - 5, k[2] + sgn * 12], [k[0] + 2.5, k[1] - 1, k[2] + sgn * 3]];
    L.push({ key: `bow.loop.${sgn}`, kind: 'lace', group: 'bow', side: sgn, pts: spline(loopc, 8, false) });
    const endc = [[k[0], k[1], k[2]], [k[0] + 7, k[1] - 2, k[2] + sgn * 6], [k[0] + 14, k[1] - 7, k[2] + sgn * 14], [k[0] + 17, k[1] - 14, k[2] + sgn * 20]];
    L.push({ key: `bow.end.${sgn}`, kind: 'lace', group: 'bow', side: sgn, pts: spline(endc, 8, false) });
  }
  // Swoosh on both sides (hook toward the toe, tail to the heel)
  for (const sgn of [1, -1]) L.push({ key: `swoosh.${sgn}`, kind: 'bright', group: 'swoosh', side: sgn, pts: sideSwoosh(sgn) });
  return L;
}
export const SWO = { xh: 201, sx: 6.0, y0: 33.5, sy: 4.2 };
export function sideSwoosh(sgn) {
  const o = swooshOutline().map(([xs, ys]) => { const x = SWO.xh - SWO.sx * xs, y = SWO.y0 + SWO.sy * (16.2 - ys); const s = section(uSide(x, sgn)); const p = s.at(Math.max(0.02, Math.min(s.phiAtY(y), s.pm * 0.96))); p[2] += sgn * 0.8; return p; });
  o.push(o[0].slice()); return o;
}
function buildAir() {
  const L = [];
  for (const sgn of [1, -1]) {
    const win = stadium(0).map(([x, y]) => onWall(x, y, sgn)); win.push(win[0].slice());
    L.push({ key: `air.win.${sgn}`, kind: 'bright', group: 'air', side: sgn, air: 1, pts: win });
    const cap = stadium(3.2).map(([x, y]) => onWall(x, y, sgn, 5)); cap.push(cap[0].slice());
    L.push({ key: `air.cap.${sgn}`, kind: sgn > 0 ? 'mid' : 'mesh', group: 'air', side: sgn, air: 1, pts: cap });
  }
  // three pillars on the centre plane of the chamber: they shorten and bow when it is loaded
  for (const x of [51, 69, 87]) L.push({ key: `air.pillar.${x}`, kind: 'mid', group: 'air', air: 1, pts: [[x, AIR.y0 + 3.2, ZC(x)], [x, AIR.yc, ZC(x)], [x, AIR.y1 - 3.2, ZC(x)]] });
  return L;
}
export const airCentre = () => [AIR.xc, AIR.yc, ZC(AIR.xc)];

function buildSkin() {
  const verts = [], G = { upper: [], upperT: [], wall: [], wallWin: [], faces: [], tongue: [] };
  const quad = (arr, a, b, c, d) => { arr.push(a, b, c, a, c, d); };
  // upper: each quad remembers its station (x) and row so the skin can grow with the ribs
  { const n = 180, m = 8, base = verts.length;
    for (let i = 0; i < n; i++) { const s = section(i / n); for (let j = 0; j <= m; j++) verts.push(s.at((j / m) * s.pm)); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = base + ((i + 1) % n) * (m + 1) + j; quad(G.upper, a, b, b + 1, a + 1); G.upperT.push([PU((i + 0.5) / n)[0], (j + 1) / m]); } }
  // midsole wall; the quads that cover the Air window are kept apart so the window can be opened
  { const n = 180, base = verts.length, eLo = (x) => (AIR.y0 - yB(x)) / thick(x), eHi = (x) => (AIR.y1 - yB(x)) / thick(x);
    for (let i = 0; i < n; i++) { const u = i / n, x = PU(u)[0]; verts.push(wall(u, 0), wall(u, clamp(eLo(x))), wall(u, clamp(eHi(x))), wall(u, 1)); }
    for (let i = 0; i < n; i++) { const a = base + i * 4, b = base + ((i + 1) % n) * 4, xa = PU(i / n)[0], xb = PU((i + 1) / n)[0];
      const inWin = xa > AIR.x0 + 1 && xa < AIR.x1 - 1 && xb > AIR.x0 + 1 && xb < AIR.x1 - 1;
      quad(G.wall, a, b, b + 1, a + 1); quad(inWin ? G.wallWin : G.wall, a + 1, b + 1, b + 2, a + 2); quad(G.wall, a + 2, b + 2, b + 3, a + 3); } }
  // deck and outsole
  for (const eta of [0, 1]) { const base = verts.length, xs = []; for (let x = -3; x <= 299; x += 6) xs.push(x);
    for (const x of xs) verts.push(wall(uLat(x), eta), wall(uMed(x), eta));
    for (let i = 0; i < xs.length - 1; i++) { const a = base + i * 2; quad(G.faces, a, a + 2, a + 3, a + 1); } }
  // tongue
  { const base = verts.length, xs = []; for (let x = TX0; x < TX1; x += 5) xs.push(x); xs.push(TX1);
    for (const x of xs) for (let j = 0; j <= 4; j++) verts.push(tongue(x, -1 + j / 2));
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < 4; j++) { const a = base + i * 5 + j; quad(G.tongue, a, a + 5, a + 6, a + 1); } }
  return { verts, ...G };
}

export const SHOE = cached('shoe-model', () => {
  const upper = buildUpper(), air = buildAir(), skin = buildSkin();
  return { upper, air, skin, ribs: RIBS, eye: EYE };
});

// ---------- deformation ----------
/**
 * D: { comp (Air unit compression 0..1, may go negative on the rebound), flex (rad, heel lifts about the ball), ext }
 * Compression happens in the band of the Air chamber, weighted toward the heel; everything above rides down with it.
 */
export function deform(p, D) {
  let x = p[0], y = p[1], z = p[2];
  const c = D.comp || 0;
  if (c) {
    const wx = ss(175, 105, x), b = yB(x), lo = b + AIR.y0, hi = b + AIR.y1, h = hi - lo, k = c * 0.38 * wx;
    if (y > lo) {
      const band = y < hi ? (y - lo) / h : 1;
      if (y < hi) { const inx = ss(AIR.x0 - 8, AIR.x0 + 6, x) * ss(AIR.x1 + 8, AIR.x1 - 6, x), bell = Math.sin(Math.PI * band); x += (x - AIR.xc) * 0.11 * c * bell * inx; z *= 1 + 0.07 * c * bell * wx; }
      y -= k * h * band;
    }
  }
  const f = D.flex || 0;
  if (Math.abs(f) > 1e-4) {
    const x2 = 222, x1 = 178, y0 = 4;
    if (x < x2) {
      const R = (x2 - x1) / f, th = x <= x1 ? f : f * (x2 - x) / (x2 - x1), rr = R - (y - y0);
      const bx = x2 - rr * Math.sin(th), by = y0 + R - rr * Math.cos(th);
      if (x <= x1) { const d = x1 - x; x = bx - d * Math.cos(f); y = by + d * Math.sin(f); } else { x = bx; y = by; }
    }
  }
  return [x, y, z];
}
/** rigid placement: pitch (toe up positive) about a pivot in shoe space, then offset */
export function place(p, T) {
  if (!T) return p;
  let x = p[0], y = p[1]; const z = p[2];
  if (T.pitch) { const c = Math.cos(T.pitch), s = Math.sin(T.pitch), dx = x - T.px, dy = y - T.py; x = T.px + dx * c - dy * s; y = T.py + dx * s + dy * c; }
  return [x + (T.x || 0), y + (T.y || 0), z + (T.z || 0)];
}
/** where a shoe point sits in the side silhouette: [0..1 heel→toe, 0..1 ground→top line] */
export const silhouetteUV = (p) => [clamp((p[0] + 4) / 304), clamp((p[1] - yB(p[0])) / (YHI(p[0]) - yB(p[0])))];
