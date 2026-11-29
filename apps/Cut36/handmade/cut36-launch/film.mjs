// handmade/cut36-launch/film.mjs — CUT36 / "A roll of thirty-six": 36 beats at 120 BPM and a four-beat hold.
// Quiet studio, loud films. See BRIEF.md for the board and TIMING.md for every hit.
import { E, seg, clamp, lerp, TAU, shake, createCanvas, layer } from '../engine/core.mjs';
import { PAL, grain } from '../engine/gfx.mjs';
import * as nikeFilm from '../nike/film.mjs';
const nike = nikeFilm.default;
import { T, MONO, MONOB, SANS, setFont, tw, txt, rr, box, pop, spring, out, icon, spinner, pointer, typeTimes, typedCount, blink, tcChip, role,
  composer, starters, CMP, critNote, verCard, stepRow, segControl, timeline, fmtTc, filmBands, counter, headline, kScale } from './ui.mjs';
import { poster, posterStrip, shotCaption, captionBox, refFrame, loudDoors, humanLed, launch, SHOTS } from './loud.mjs';

const W = 1920, H = 1080, BEAT = 0.5;
/** start time of beat n (1-based) */
export const B = (n) => (n - 1) * BEAT;
export const DURATION = 20;
let ROOT_K = 1;                                   // device pixels per film pixel for the frame being drawn

// ---------- shared helpers ----------
const cam = (ctx, cx, cy, z, fn) => { ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-cx, -cy); fn(); ctx.restore(); };
const bez = (a, b, c, p) => [(1 - p) * (1 - p) * a[0] + 2 * (1 - p) * p * b[0] + p * p * c[0], (1 - p) * (1 - p) * a[1] + 2 * (1 - p) * p * b[1] + p * p * c[1]];
const ring = (t, t0, a = 9, b = 26) => (t < t0 ? 0 : Math.exp(-a * (t - t0)) * Math.cos(b * (t - t0)));   // a struck thing ringing down
const decay = (t, t0, a = 10) => (t < t0 ? 0 : Math.exp(-a * (t - t0)));
/** the studio's field: near-black, a little lift in the middle, a dot field that moves at a third of the camera */
function quietBg(ctx, px = 0, py = 0) {
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(960, 470, 0, 960, 470, 1150); g.addColorStop(0, 'rgba(255,255,255,0.032)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const P = 48; const ox = (((-px * 0.33) % P) + P) % P, oy = (((-py * 0.33) % P) + P) % P;
  ctx.fillStyle = 'rgba(255,255,255,0.055)';
  for (let y = oy - P; y < H + P; y += P) for (let x = ox - P; x < W + P; x += P) ctx.fillRect(x, y, 2, 2);
}
function vignette(ctx, a = 0.4) { const g = ctx.createRadialGradient(960, 540, 520, 960, 540, 1180); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
/** per-character x positions (kerning-aware), last entry = full width */
const xsCache = new Map();
function charXs(ctx, str, size, weight, ls) {
  const key = `${str}|${size}|${weight}|${ls}`; let v = xsCache.get(key);
  if (!v) { ctx.save(); setFont(ctx, size, weight, SANS, ls); v = []; for (let i = 0; i < str.length; i++) v.push(ctx.measureText(str.slice(0, i + 1)).width - ctx.measureText(str[i]).width); v.push(ctx.measureText(str).width - ls * size); ctx.restore(); xsCache.set(key, v); }
  return v;
}
/** a whip between two scenes: 0..1 with a small overshoot on arrival */
const whipP = (t, t0, t1) => E.inOutExpo(seg(t, t0, t1)) + 0.016 * E.bump(seg(t, t1 - 0.04, t1 + 0.22)) * (t > t1 - 0.04 ? 1 : 0);
const WHIP_D = 1980;
function corners(ctx, x, y, w, h, len, color, lw) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { ctx.moveTo(cx + sx * len, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * len); } ctx.stroke(); ctx.restore(); }

// =====================================================================================================
// BEATS 01-08 · cold open, the composer, the brief
// =====================================================================================================
const U1 = 2.4; const CX0 = 960 - (CMP.w * U1) / 2, CY0 = 412;
const H1 = 'What are we cutting?'; const BRIEF = 'Launch my bakery like a club opening.';
const H1T = typeTimes(H1, 0.5, 0.72, 11); const BT = typeTimes(BRIEF, 2.06, 1.08, 5);
const SEND = [CX0 + CMP.send[0] * U1, CY0 + CMP.send[1] * U1];
const PRESS = 3.75, RELEASE = 4.0;
const CAM_SEND = [1560, 640, 2.3];                 // the close-up the press is seen in
function openCam(t) {
  const pull = E.inOutCubic(seg(t, 0.92, 1.72));
  let z = lerp(lerp(1.74, 1.62, seg(t, 0, 0.92)), 1.0, pull) - 0.012 * E.bump(seg(t, 1.66, 2.0)); let cx = 960, cy = lerp(326, 540, pull);
  const push = E.inOutQuad(seg(t, 2.0, 3.15)); z = lerp(z, 1.1, push); cx = lerp(cx, 935, push); cy = lerp(cy, 522, push);
  const fol = E.inOutCubic(seg(t, 3.1, 3.68)); z = lerp(z, CAM_SEND[2], fol); cx = lerp(cx, CAM_SEND[0], fol); cy = lerp(cy, CAM_SEND[1], fol);
  z += 0.06 * E.outQuad(seg(t, PRESS - 0.03, RELEASE));
  return { cx, cy, z };
}
function sceneOpen(ctx, t) {
  const c = openCam(t);
  quietBg(ctx, c.cx - 960, c.cy - 540);
  cam(ctx, c.cx, c.cy, c.z, () => {
    ctx.save(); ctx.translate(CX0, CY0); ctx.scale(U1, U1);
    // the headline types itself
    const xs = charXs(ctx, H1, 28, 600, -0.02); const hw = xs[H1.length]; const hx = CMP.w / 2 - hw / 2; const n = typedCount(H1T, t);
    ctx.save(); setFont(ctx, 28, 600, SANS, -0.02); ctx.fillStyle = T.t1; ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < n; i++) { ctx.globalAlpha = seg(t, H1T[i], H1T[i] + 0.045); ctx.fillText(H1[i], hx + xs[i], CMP.h1Y + (1 - out(seg(t, H1T[i], H1T[i] + 0.12))) * 5); }
    ctx.restore();
    // one caret: it blinks, writes the headline, then drops into the composer
    if (t < 1.44) { const on = t < 0.5 ? (t < 0.27 ? 1 : 0) : 1; ctx.fillStyle = T.t1; ctx.globalAlpha = on; ctx.fillRect(hx + xs[n] + 2.5, CMP.h1Y - 24, 2, 29); ctx.globalAlpha = 1; }
    // the composer draws itself: outline, surface, placeholder, then the controls 40 ms apart
    const dr = out(seg(t, 1.28, 1.82));
    if (dr > 0) {
      const nb = typedCount(BT, t); const first = BT[0], last = BT[BT.length - 1];
      const down = seg(t, PRESS - 0.03, PRESS + 0.01);
      const typing = t >= first - 0.03 && t < last + 0.14;
      composer(ctx, { text: BRIEF.slice(0, nb), caret: t < 1.6 ? 0 : typing ? 1 : blink(t, t < first ? 1.6 : last + 0.14), phAlpha: seg(t, 1.5, 1.74), draw: dr, fillA: seg(t, 1.32, 1.6),
        parts: [1.5, 1.54, 1.58, 1.64].map((a) => spring(seg(t, a, a + 0.38))), sendOn: out(seg(t, first, first + 0.18)),
        sendScale: (1 + 0.16 * E.bump(seg(t, first, first + 0.26))) * (1 - 0.15 * E.outCubic(down)), sendDown: down, focus: seg(t, 1.6, 1.8) });
    }
    starters(ctx, CMP.w / 2, CMP.chipsY, [0, 1, 2].map((i) => seg(t, 1.72 + i * 0.05, 1.72 + i * 0.05 + 0.32)));
    ctx.restore();
    // the pointer comes up on an arc and presses send
    const pp = seg(t, 3.14, 3.66);
    if (pp > 0) { const [x, y] = bez([1500, 1090], [1480, 800], [SEND[0] + 9, SEND[1] + 15], E.inOutCubic(pp)); pointer(ctx, x, y + 3 * E.outCubic(seg(t, PRESS - 0.03, PRESS + 0.01)), 2.5, { press: seg(t, PRESS - 0.03, PRESS + 0.01), alpha: seg(t, 3.14, 3.22) }); }
  });
}

// =====================================================================================================
// BEATS 09-12 · the crew wakes
// =====================================================================================================
const U3 = 2.2;
const CREW = [
  { name: 'SCOUT', text: 'Ranking what earned attention', x: 180, y: 236, w: 770, h: 362 },
  { name: 'DIRECTOR', text: 'Choosing a pitch', x: 970, y: 236, w: 375, h: 362 },
  { name: 'WRITER', text: 'Writing the story', x: 1365, y: 236, w: 375, h: 362 },
  { name: 'ARTIST', text: 'Drawing every shot', x: 180, y: 618, w: 375, h: 362 },
  { name: 'EDITOR', text: 'Cutting on the beat', x: 575, y: 618, w: 770, h: 362 },
  { name: 'CRITIC', text: 'Watching the export', x: 1365, y: 618, w: 375, h: 362 },
];
const SCOUT_TILE = [CREW[0].x + 30 + 53, CREW[0].y + 134 + 94];
/** the cards wake one after another, a sixteenth apart, in the order the work is done */
const WAKES = [4.5, 4.625, 4.75, 4.875, 5.0, 5.125];
const PICK = 5.25;
const CREW_VIS = [
  // SCOUT: three reels scanned, then the signal ranked: shares x4, comments x2, likes x1
  (ctx, lt, t) => {
    for (let k = 0; k < 3; k++) {
      const x = 30 + k * 122, y = 134, w = 106, h = 188; const a = seg(lt, k * 0.05, 0.1 + k * 0.05); if (a <= 0) continue;
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y + (1 - out(seg(lt, k * 0.05, 0.3 + k * 0.05))) * 12); rr(ctx, 0, 0, w, h, 12); ctx.clip(); refFrame(ctx, [0, 2, 3][k], w, h, 0.2 + ((t * 0.5 + k * 0.3) % 0.6));
      const sp = seg(lt, 0.1 + k * 0.14, 0.42 + k * 0.14);
      if (sp > 0 && sp < 1) { const sy = sp * h; const g = ctx.createLinearGradient(0, sy - 70, 0, sy); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.34)'); ctx.fillStyle = g; ctx.fillRect(0, sy - 70, w, 70); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, sy - 1, w, 2.5); }
      if (sp <= 0) { ctx.fillStyle = 'rgba(9,9,11,0.45)'; ctx.fillRect(0, 0, w, h); }
      ctx.restore();
      ctx.save(); ctx.globalAlpha *= a; rr(ctx, x + 1, y + 1, w - 2, h - 2, 11); ctx.strokeStyle = T.border; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
    const rows = [['shares', '×4', 1], ['comments', '×2', 0.5], ['likes', '×1', 0.25]];
    rows.forEach(([name, wgt, len], k) => {
      const y = 172 + k * 62; const a = seg(lt, 0.2 + k * 0.07, 0.32 + k * 0.07);
      txt(ctx, name, 420, y, 26, { weight: 500, fill: T.t2, alpha: a }); txt(ctx, wgt, 740, y, 23, { family: MONO, fill: T.t1, align: 'right', alpha: a });
      box(ctx, 420, y + 16, 320, 8, 4, { fill: T.bg4, alpha: a });
      const p = spring(seg(lt, 0.3 + k * 0.09, 0.8 + k * 0.09)); if (p > 0) box(ctx, 420, y + 16, Math.max(8, 320 * len * p), 8, 4, { fill: '#D4D4D8' });
    });
  },
  // DIRECTOR: two pitches, one chosen (the only violet on the board: "selected")
  (ctx, lt, t) => {
    const sel = seg(t, PICK, PICK + 0.1);
    for (let k = 0; k < 2; k++) {
      const x = 30 + k * 165, y = 134, w = 150, h = 198; const a = seg(lt, k * 0.08, 0.14 + k * 0.08);
      ctx.save(); ctx.translate(0, (1 - out(seg(lt, k * 0.08, 0.3 + k * 0.08))) * 14); ctx.globalAlpha *= a * (k === 0 ? lerp(1, 0.5, sel) : 1);
      box(ctx, x, y, w, h, 16, { fill: T.bg1, stroke: T.border, lw: 2 });
      txt(ctx, k ? 'Pitch B' : 'Pitch A', x + 16, y + 38, 23, { weight: 600 });
      [[104, 60], [118, 80], [76, 100]].forEach(([bw, by]) => box(ctx, x + 16, y + by, bw, 8, 4, { fill: T.bg4 }));
      for (let m = 0; m < 2; m++) { txt(ctx, '→', x + 16, y + 148 + m * 24, 18, { family: MONO, fill: T.t3 }); box(ctx, x + 40, y + 137 + m * 24, m ? 64 : 84, 7, 3.5, { fill: T.bg3 }); }
      ctx.restore();
      if (k === 1 && sel > 0) {
        ctx.save(); ctx.globalAlpha *= sel; rr(ctx, x + 1.5, y + 1.5, w - 3, h - 3, 14.5); ctx.strokeStyle = T.accent; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
        pop(ctx, x + w - 26, y + 28, spring(seg(t, PICK, PICK + 0.36)), () => { ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(x + w - 26, y + 28, 13, 0, TAU); ctx.fill(); icon(ctx, 'check', x + w - 26, y + 28, 18, '#FFFFFF', { lw: 1.7 }); });
      }
    }
  },
  // WRITER: hook, problem, reveal, payoff
  (ctx, lt) => {
    ['HOOK', 'PROBLEM', 'REVEAL', 'PAYOFF'].forEach((lab, k) => {
      const y = 160 + k * 48; const a = seg(lt, k * 0.04, 0.12 + k * 0.04);
      txt(ctx, lab, 30, y + 7, 20, { family: MONO, fill: T.t3, ls: 0.02, alpha: a });
      const wp = seg(lt, 0.1 + k * 0.17, 0.3 + k * 0.17); const full = [196, 150, 184, 122][k];
      if (wp > 0) { box(ctx, 150, y - 5, Math.max(10, full * wp), 10, 5, { fill: 'rgba(237,237,239,0.3)' }); if (wp < 1) { ctx.fillStyle = T.t1; ctx.fillRect(150 + full * wp + 4, y - 11, 2.5, 22); } }
    });
  },
  // ARTIST: the shots, pencilled
  (ctx, lt) => {
    for (let k = 0; k < 3; k++) {
      const x = 30 + k * 109, y = 134, w = 97, h = 172; const a = seg(lt, k * 0.06, 0.12 + k * 0.06);
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y + (1 - out(seg(lt, k * 0.06, 0.3 + k * 0.06))) * 12); rr(ctx, 0, 0, w, h, 10); ctx.fillStyle = T.bg3; ctx.fill(); ctx.save(); rr(ctx, 0, 0, w, h, 10); ctx.clip(); poster(ctx, [0, 2, 5][k], w, h, { mode: 'pencil', p: seg(lt, 0.06 + k * 0.13, 0.6 + k * 0.13) }); ctx.restore();
      rr(ctx, 1, 1, w - 2, h - 2, 9); ctx.strokeStyle = T.border; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
  },
  // EDITOR: blocks land on the grid, the playhead runs
  (ctx, lt, t) => {
    const spans = [[0, 2], [2, 4], [4, 8], [8, 10], [10, 12], [12, 16]];
    ctx.save(); ctx.globalAlpha *= seg(lt, 0, 0.1); ctx.translate(30, 126); ctx.scale(2, 2);
    timeline(ctx, 355, { trackH: 40, waveH: 30, grid: 1, rulerA: 1, t, playhead: clamp((lt - 0.16) * 10, 0, 16) % 16.001,
      clips: spans.map(([a, b], i) => ({ a, b, tag: 'S' + (i + 1), land: seg(lt, 0.04 + i * 0.085, 0.4 + i * 0.085), filmA: 1, paint: (c, w, h) => { c.fillStyle = T.bg4; c.fillRect(0, 0, w, h); } })) });
    ctx.restore();
  },
  // CRITIC: timecoded notes
  (ctx, lt) => {
    ['0:01.6', '0:04.2', '0:07.0'].forEach((tc, k) => {
      const y = 138 + k * 64; const a = seg(lt, 0.04 + k * 0.15, 0.12 + k * 0.15); if (a <= 0) return;
      const sp = spring(seg(lt, 0.04 + k * 0.15, 0.42 + k * 0.15));
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(0, (1 - sp) * 16);
      box(ctx, 30, y, 315, 52, 12, { fill: T.bg1, stroke: T.border, lw: 2 });
      ctx.save(); ctx.translate(44, y + 8); ctx.scale(2, 2); const cw = tcChip(ctx, 0, 0, tc); ctx.restore();
      box(ctx, 44 + cw * 2 + 16, y + 22, [118, 84, 132][k], 8, 4, { fill: T.bg4 });
      ctx.restore();
    });
  },
];
function crewCam(t) {
  const back = out(seg(t, RELEASE, 4.38));
  let z = lerp(CAM_SEND[2] + 0.06, 1, back) - 0.012 * E.bump(seg(t, 4.3, 4.66)), cx = lerp(CAM_SEND[0], 960, back), cy = lerp(CAM_SEND[1], 540, back);
  z *= 1 + 0.012 * seg(t, 4.5, 5.6);
  z *= 1 - 0.028 * E.inOutQuad(seg(t, 5.52, 5.78));                 // a breath out before the push
  const aim = E.inOutCubic(seg(t, 5.6, 5.93)), push = E.inExpo(seg(t, 5.74, 6.0)); z = lerp(z, 7.4, push); cx = lerp(cx, SCOUT_TILE[0], aim); cy = lerp(cy, SCOUT_TILE[1], aim);
  return { cx, cy, z };
}
const bubbleW = (ctx) => tw(ctx, BRIEF, 15, 400, SANS, -0.01) * U3 + 32 * U3;
function sceneCrew(ctx, t) {
  const c = crewCam(t);
  quietBg(ctx, c.cx - 960, c.cy - 540);
  cam(ctx, c.cx, c.cy, c.z, () => {
    // what is left of the first screen
    const gone = seg(t, RELEASE, RELEASE + 0.065);
    if (gone < 1) {
      ctx.save(); ctx.translate(CX0, CY0 - 34 * E.inCubic(gone)); ctx.scale(U1, U1); ctx.globalAlpha = 1 - gone;
      txt(ctx, H1, CMP.w / 2, CMP.h1Y, 28, { weight: 600, ls: -0.02, align: 'center' }); ctx.restore();
      ctx.save(); ctx.translate(CX0, CY0 + 30 * E.inCubic(gone)); ctx.scale(U1, U1); ctx.globalAlpha = 1 - gone; starters(ctx, CMP.w / 2, CMP.chipsY); ctx.restore();
    }
    // the composer folds into the user's bubble
    const m = out(seg(t, RELEASE, RELEASE + 0.36)); const bw = bubbleW(ctx);
    const A = [CX0, CY0, CMP.w * U1, CMP.h * U1, 20 * U1], Bx = [1740 - bw, 102, bw, 44 * U3, 18 * U3];
    const r = A.map((a, i) => lerp(a, Bx[i], m));
    box(ctx, r[0], r[1], r[2], r[3], r[4], { fill: T.bg2, shadow: { blur: 30, y: 8, color: `rgba(0,0,0,${0.45 * (1 - m)})` } });
    box(ctx, r[0], r[1], r[2], r[3], r[4], { fill: T.bg3, alpha: m });
    box(ctx, r[0], r[1], r[2], r[3], r[4], { stroke: T.borderStrong, lw: 2, alpha: 1 - m });
    const ts = lerp(15 * U1, 15 * U3, m);
    txt(ctx, BRIEF, lerp(CX0 + CMP.textX * U1, Bx[0] + 16 * U3, m), lerp(CY0 + CMP.textY * U1, Bx[1] + 28 * U3, m), ts, { ls: -0.01 });
    if (gone < 1) { ctx.save(); ctx.translate(CX0, CY0); ctx.scale(U1, U1); composer(ctx, { draw: 0, fillA: 0, phAlpha: 0, text: '', ctrlAlpha: 1 - gone, sendOn: 1, sendScale: lerp(0.85, 1.2, out(seg(t, RELEASE, RELEASE + 0.1))) }); ctx.restore();
      pointer(ctx, SEND[0] + 9 + 60 * gone, SEND[1] + 18 + 90 * gone, 2.5, { alpha: 1 - gone }); }
    headline(ctx, [['A', 0], ['crew', 1], ['goes', 0], ['to', 0], ['work.', 0]], 180, 172, t, 4.2);
    // six cards, 50 ms apart; contents follow their card
    const lean = seg(t, 5.5, 5.76);
    CREW.forEach((cd, i) => {
      const t0 = 4.06 + i * 0.05; const p = seg(t, t0, t0 + 0.58); if (p <= 0) return;
      const sp = spring(p); const hot = Math.max(i === 0 ? lean : 0, decay(t, WAKES[i], 6));
      const wk = t - WAKES[i]; const awake = seg(wk, 0, 0.1);
      ctx.save(); ctx.translate(cd.x + cd.w / 2, cd.y + cd.h / 2 + (1 - sp) * 96); const s = lerp(0.9, 1, sp) * (1 + 0.012 * (i === 0 ? lean : 0) + 0.016 * ring(t, WAKES[i], 10, 21)); ctx.scale(s, s); ctx.translate(-cd.w / 2, -cd.h / 2);
      ctx.globalAlpha *= seg(t, t0, t0 + 0.1) * (i === 0 ? 1 : lerp(1, 0.42, lean));
      box(ctx, 0, 0, cd.w, cd.h, 30, { fill: T.bg2, stroke: `rgba(255,255,255,${lerp(0.08, 0.24, clamp(hot))})`, lw: 2, shadow: { blur: 34, y: 12, color: 'rgba(0,0,0,0.38)' } });
      const ca = seg(t, t0 + 0.14, t0 + 0.32);
      // asleep: a dot and grey text. awake: the spinner turns and the line lights up
      ctx.save(); ctx.globalAlpha *= ca; ctx.scale(2, 2);
      if (awake < 1) { ctx.save(); ctx.globalAlpha *= 1 - awake; ctx.fillStyle = T.t3; ctx.beginPath(); ctx.arc(22, 22.5, 2.5, 0, TAU); ctx.fill(); ctx.restore(); }
      spinner(ctx, 22, 22.5, 14, t + i * 0.137, { alpha: awake }); role(ctx, 38, 26.5, cd.name, { fill: awake > 0.5 ? T.t2 : T.t3 });
      txt(ctx, cd.text, 15, 53, 13.5, { weight: 500, fill: T.t3, alpha: 1 - awake }); txt(ctx, cd.text, 15, 53, 13.5, { weight: 500, alpha: awake }); ctx.restore();
      if (wk > 0) CREW_VIS[i](ctx, wk, t);
      ctx.restore();
    });
  });
}

// =====================================================================================================
// BEATS 13-16 · the reference becomes a shot map
// =====================================================================================================
const MAP_ROWS = [{ si: 0, ri: 0, at: 6.25 }, { si: 1, ri: 1, at: 6.5 }, { si: 2, ri: 2, at: 6.75 }, { si: 5, ri: 3, at: 7.0 }];
const REEL_CUTS = [6.0, 6.5, 6.75, 7.0];
const MAP_OK = 7.5;                                 // beat 16: the map is confirmed, row by row
function sceneRef(ctx, t, ox = 0) {
  const k = out(seg(t, 6.0, 6.46)); const z = lerp(1.64, 1, k) * (1 + 0.014 * seg(t, 6.46, 7.9)) - 0.008 * E.bump(seg(t, 6.3, 6.7)), cx = lerp(372, 960, k), cy = lerp(566, 540, k);
  cam(ctx, cx - ox, cy, z, () => {
    headline(ctx, [['It', 0], ['studies', 0], ['an', 0], ['edit', 0], ['that', 0], ['already', 1], ['works.', 1]], 180, 172, t, 6.16);
    // the reference reel, chosen
    const rx = 180, ry = 236, rw = 380, rh = 676; let ri = 0; while (ri < 3 && t >= REEL_CUTS[ri + 1]) ri++;
    box(ctx, rx, ry, rw, rh, 22, { fill: '#000', shadow: { blur: 40, y: 14, color: 'rgba(0,0,0,0.5)' } });
    ctx.save(); ctx.translate(rx, ry); rr(ctx, 0, 0, rw, rh, 22); ctx.clip();
    refFrame(ctx, ri, rw, rh, t - REEL_CUTS[ri] + (ri === 0 ? 0.5 : 0));
    const g = ctx.createLinearGradient(0, rh - 170, 0, rh); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.84)'); ctx.fillStyle = g; ctx.fillRect(0, rh - 170, rw, 170);
    txt(ctx, 'Club opening', 20, rh - 52, 27, { weight: 600, fill: '#FFFFFF' }); txt(ctx, 'from the curated library', 20, rh - 20, 24, { fill: 'rgba(255,255,255,0.72)' });
    ctx.restore();
    const pk = seg(t, 6.12, 6.5); const ps = spring(pk);
    if (pk > 0) {
      ctx.save(); ctx.globalAlpha *= clamp(pk * 4); rr(ctx, rx - 2.2, ry - 2.2, rw + 4.4, rh + 4.4, 24.2); ctx.strokeStyle = T.accent; ctx.lineWidth = 4.4; ctx.stroke(); ctx.restore();
      pop(ctx, rx + 14, ry + 30, ps, () => { const bw = tw(ctx, 'Director’s pick', 23, 600) + 26; box(ctx, rx + 14, ry + 14, bw, 36, 10, { fill: 'rgba(9,9,11,0.8)' }); txt(ctx, 'Director’s pick', rx + 27, ry + 40, 23, { weight: 600 }); });
      pop(ctx, rx + rw - 34, ry + 34, ps, () => { ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(rx + rw - 34, ry + 34, 20, 0, TAU); ctx.fill(); icon(ctx, 'check', rx + rw - 34, ry + 34, 26, '#FFFFFF', { lw: 1.6 }); });
    }
    // its beats, ticked under it
    const ty = ry + rh + 34; const ph = seg(t, 6.0, 8.0);
    for (let i = 0; i <= 8; i++) { const x = rx + (i * rw) / 8; const major = i % 2 === 0; const passed = i / 8 <= ph + 0.001; ctx.fillStyle = passed ? (major ? T.t1 : T.t2) : major ? T.t3 : T.borderStrong; ctx.fillRect(x - 1, ty - (major ? 14 : 8), 2, major ? 14 : 8); }
    ctx.fillStyle = T.t1; ctx.beginPath(); ctx.arc(rx + rw * ph, ty + 10, 5, 0, TAU); ctx.fill();
    // the shot map
    const mx = 620, my = 236, mw = 1120, mh = 676; const ca = seg(t, 6.04, 6.2); const cs = out(seg(t, 6.04, 6.5));
    ctx.save(); ctx.translate((1 - cs) * 90, 0); ctx.globalAlpha *= ca;
    box(ctx, mx, my, mw, mh, 30, { fill: T.bg2, stroke: T.border, lw: 2, shadow: { blur: 40, y: 14, color: 'rgba(0,0,0,0.4)' } });
    txt(ctx, 'Shot map', mx + 36, my + 60, 31, { weight: 600 }); txt(ctx, 'reference beat  →  your shot', mx + mw - 36, my + 58, 25, { fill: T.t3, align: 'right' });
    MAP_ROWS.forEach((row, i) => {
      const y0 = my + 92 + i * 144; const sh = SHOTS[row.si];
      ctx.fillStyle = T.border; ctx.fillRect(mx + 36, y0, mw - 72, 2);
      if (t < row.at) return;
      const a = seg(t, row.at, row.at + 0.07), dx = (1 - out(seg(t, row.at, row.at + 0.3))) * 46;
      const hl = 1 - seg(t, row.at, row.at + 0.32); if (hl > 0) { ctx.fillStyle = `rgba(255,255,255,${0.07 * hl})`; ctx.fillRect(mx + 2, y0 + 2, mw - 4, 142); }
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(dx, 0);
      ctx.save(); ctx.translate(mx + 36, y0 + 52); ctx.scale(2.2, 2.2); tcChip(ctx, 0, 0, sh.tc); ctx.restore();
      ctx.save(); ctx.translate(mx + 146, y0 + 12); rr(ctx, 0, 0, 68, 120, 8); ctx.clip(); refFrame(ctx, row.ri, 68, 120, 0.3); ctx.restore();
      txt(ctx, sh.ref, mx + 234, y0 + 83, 30, { weight: 500, fill: T.t2 });
      ctx.restore();
      const pa = out(seg(t, row.at + 0.07, row.at + 0.3));
      const ok = ring(t, MAP_OK + i * 0.045, 11, 22);
      if (pa > 0) { const ax = mx + 574 + 9 * ok, ay = y0 + 73, al = 58 * pa; ctx.strokeStyle = T.t3; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + al, ay); ctx.moveTo(ax + al - 10, ay - 9); ctx.lineTo(ax + al, ay); ctx.lineTo(ax + al - 10, ay + 9); ctx.stroke(); }
      const rp = seg(t, row.at + 0.12, row.at + 0.44);
      if (rp > 0) {
        const rs = spring(rp);
        ctx.save(); ctx.globalAlpha *= clamp(rp * 4); ctx.translate(mx + 662, y0 + 12 + (1 - rs) * 14); rr(ctx, 0, 0, 68, 120, 8); ctx.fillStyle = T.bg3; ctx.fill(); ctx.save(); rr(ctx, 0, 0, 68, 120, 8); ctx.clip(); poster(ctx, row.si, 68, 120, { mode: 'pencil', p: seg(t, row.at + 0.14, row.at + 0.62) }); ctx.restore(); rr(ctx, 1, 1, 66, 118, 7); ctx.strokeStyle = `rgba(255,255,255,${0.16 + 0.6 * decay(t, MAP_OK + i * 0.045, 9)})`; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
        txt(ctx, sh.label, mx + 752, y0 + 84 + (1 - out(rp)) * 12, 32, { weight: 600, alpha: clamp(rp * 3) });
      }
    });
    ctx.restore();
  });
}

// =====================================================================================================
// BEATS 17-19 · storyboard to shots
// =====================================================================================================
export const FILLS = [0, 1, 2, 3, 4, 5].map((i) => 8.5 + i / 6);
function sceneBoard(ctx, t, ox = 0) {
  const z = 1 + 0.012 * seg(t, 8.1, 9.2) + 0.03 * E.inQuad(seg(t, 9.3, 9.5));
  cam(ctx, 960 - ox, 540, z, () => {
    headline(ctx, [['It', 0], ['draws', 1], ['every', 1], ['shot', 1], ['first.', 0]], 180, 172, t, 8.06);
    for (let i = 0; i < 6; i++) {
      const x = 182 + i * 264, y = 318, w = 236, h = 420; const tIn = 7.9 + i * 0.03; const pin = seg(t, tIn, tIn + 0.46); if (pin <= 0) continue; const tPen = 8.03 + i * 0.045;
      const F = FILLS[i]; const filled = t >= F; const sp = spring(pin);
      const kick = filled ? 0.07 * ring(t, F, 9, 24) : 0;
      ctx.save(); ctx.translate(x + w / 2, y + h / 2 + (1 - sp) * 60 - (filled ? 12 * ring(t, F, 8, 20) : 0)); ctx.scale(lerp(0.92, 1, sp) * (1 + kick), lerp(0.92, 1, sp) * (1 + kick)); ctx.translate(-w / 2, -h / 2);
      ctx.globalAlpha *= seg(t, tIn, tIn + 0.08);
      box(ctx, 0, 0, w, h, 18, { fill: T.bg3, shadow: { blur: filled ? 44 : 26, y: 12, color: `rgba(0,0,0,${filled ? 0.55 : 0.35})` } });
      ctx.save(); rr(ctx, 0, 0, w, h, 18); ctx.clip();
      if (!filled) poster(ctx, i, w, h, { mode: 'pencil', p: seg(t, tPen, tPen + 0.42) });
      else if (t < F + 2 / 60 - 1e-6) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h); }
      else poster(ctx, i, w, h, { zoom: lerp(1.2, 1, out(seg(t, F + 2 / 60, F + 0.2))) });
      ctx.restore();
      if (!filled) { rr(ctx, 1, 1, w - 2, h - 2, 17); ctx.strokeStyle = T.borderStrong; ctx.lineWidth = 2; ctx.stroke(); }
      const on = filled ? seg(t, F, F + 0.1) : 0;
      txt(ctx, 'S' + (i + 1), 2, h + 38, 22, { family: MONO, fill: on > 0.5 ? T.t1 : T.t2 }); txt(ctx, SHOTS[i].tc, w - 2, h + 38, 22, { family: MONO, fill: T.t3, align: 'right' });
      txt(ctx, SHOTS[i].label, 2, h + 72, 24, { weight: 500, fill: on > 0.5 ? T.t1 : T.t2 });
      ctx.restore();
    }
  });
}

// =====================================================================================================
// BEATS 21-28 · the cut (timeline close-up), then the critic (pull back to the player and the thread)
// =====================================================================================================
const PWc = 330, PHc = 502, FRW = 185.625, FRH = 330, FRX = (PWc - FRW) / 2, FRY = 48, TLX = 16, TLY = 422, TLW = PWc - 32;
const U7 = 1.9, PX7 = 1740 - PWc * U7, PY7 = 63; const U6 = 1560 / TLW, PX6 = 180 - TLX * U6, PY6 = 302 - TLY * U6;
const SPANS = [[0, 2], [2, 4], [4, 8], [8, 10], [10, 12], [12, 16]];
export const LANDS = SPANS.map(([a]) => 10 + a / 8);            // each clip lands as the playhead reaches its first frame
const NOTE = 12.5, RANGE = 13.0, SWAP = 13.5;
const clipAt = (b) => { let i = 0; while (i < 5 && b >= SPANS[i][1]) i++; return i; };
function sceneCut(ctx, t, ox = 0) {
  const k = out(seg(t, 12.0, 12.46)); const u = U6 * Math.pow(U7 / U6, k); const k2 = (u - U6) / (U7 - U6);
  const hit = LANDS.reduce((a, L) => a + decay(t, L, 16) * (t < 12 ? 1 : 0), 0);
  const drift = t < 12 ? -10 * seg(t, 10, 12) : 0;
  const px = lerp(PX6, PX7, k2) + drift, py = lerp(PY6, PY7, k2) + 6 * hit;
  const ph = t < 12 ? 8 * (t - 10) : t < 12.1 ? lerp(16, 12, out(seg(t, 12.0, 12.1))) : lerp(12, 14, seg(t, 12.1, NOTE));   // back to the top of S6, then it plays to 0:07
  const z7 = 1 + 0.022 * E.inOutQuad(seg(t, 12.5, 13.9));
  cam(ctx, 960 - ox, 540, t < 12 ? 1 : z7, () => {
    headline(ctx, [['It', 0], ['cuts', 0], ['on', 1], ['the', 1], ['beat.', 1]], 180, 172, t, 10.08, { tOut: 11.86 });
    if (t >= 12) headline(ctx, [['Then', 0], ['it', 0], ['watches', 1], ['its', 1], ['own', 1], ['film.', 1]], 180, 172, t, 12.12);
    // running timecode under the close-up
    const ra = seg(t, 10.0, 10.1) * (1 - seg(t, 11.9, 12.0));
    if (ra > 0) { txt(ctx, fmtTc(ph / 2), 180 + drift, 912, 34, { family: MONO, alpha: ra }); txt(ctx, ' / 0:08.0', 180 + drift + tw(ctx, '0:00.0', 34, 400, MONO), 912, 34, { family: MONO, fill: T.t3, alpha: ra }); }
    // the thread: what the critic says, what the editor does about it
    if (t >= 12.1) {
      ctx.save(); ctx.translate(180, 256); ctx.scale(2.2, 2.2);
      const sa = seg(t, 12.16, 12.3);
      ctx.save(); ctx.translate(0, (1 - out(seg(t, 12.16, 12.44))) * 8); stepRow(ctx, 0, 0, t, { roleName: 'CRITIC', text: 'Watching v1 against the reference', done: seg(t, NOTE, NOTE + 0.14), alpha: sa, textFill: t < NOTE ? T.t1 : T.t2 }); ctx.restore();
      if (t >= NOTE) { const np = spring(seg(t, NOTE, NOTE + 0.46)); ctx.save(); ctx.translate(190, 44 + 38 + (1 - np) * 22); ctx.scale(lerp(0.9, 1, np), lerp(0.9, 1, np)); ctx.translate(-190, -38);
        critNote(ctx, 0, 0, 380, { tc: '0:07.0', title: 'Caption unreadable.', detail: 'Cream on cream, across the title.', fix: 'Move it to a clean strip.', shot: 'S6', alpha: seg(t, NOTE, NOTE + 0.06), detailAlpha: seg(t, NOTE + 0.1, NOTE + 0.22), fixAlpha: seg(t, NOTE + 0.18, NOTE + 0.32), hot: 1 - seg(t, RANGE - 0.1, RANGE + 0.3) }); ctx.restore(); }
      if (t >= RANGE) { ctx.save(); ctx.translate(0, (1 - out(seg(t, RANGE, RANGE + 0.3))) * 8); stepRow(ctx, 0, 132, t, { roleName: 'EDITOR', text: 'Re-rendering 1 shot', done: seg(t, SWAP, SWAP + 0.14), alpha: seg(t, RANGE, RANGE + 0.1), textFill: t < SWAP ? T.t1 : T.t2 }); ctx.restore(); }
      if (t >= SWAP) { const vp = spring(seg(t, SWAP, SWAP + 0.46)); ctx.save(); ctx.translate(190, 172 + 32 + (1 - vp) * 22); ctx.scale(lerp(0.9, 1, vp), lerp(0.9, 1, vp)); ctx.translate(-190, -32);
        verCard(ctx, 0, 0, 380, { v: 'v2', note: 'Caption fixed', meta: '0:08 · changed S6', alpha: seg(t, SWAP, SWAP + 0.06), thumb: (w, h) => poster(ctx, 5, w, h) }); ctx.restore(); }
      ctx.restore();
    }
    // the panel; in the close-up only its timeline is in frame
    ctx.save(); ctx.translate(px, py); ctx.scale(u, u);
    const chrome = seg(t, 12.0, 12.14);
    if (chrome > 0) {
      box(ctx, 0, 0, PWc, PHc, 14, { fill: T.bg1, stroke: T.border, alpha: chrome, shadow: { blur: 22, y: 8, color: 'rgba(0,0,0,0.5)' } });
      segControl(ctx, 8, 8, ['Reference', 'v1', 'v2'], lerp(1, 2, out(seg(t, SWAP, SWAP + 0.22))), { alpha: chrome });
      icon(ctx, 'compare', PWc - 50, 22, 16, T.t2, { alpha: chrome }); icon(ctx, 'download', PWc - 24, 22, 16, T.t2, { alpha: chrome });
      // the player
      const si = clipAt(ph); const v2 = t >= SWAP;
      ctx.save(); ctx.globalAlpha *= chrome; ctx.translate(FRX, FRY); rr(ctx, 0, 0, FRW, FRH, 12); ctx.fillStyle = '#000'; ctx.fill(); rr(ctx, 0, 0, FRW, FRH, 12); ctx.clip();
      poster(ctx, si, FRW, FRH, { zoom: 1.02 + 0.03 * seg(t, 12.2, 14) + (v2 ? 0.06 * decay(t, SWAP, 14) : 0) });
      if (si === 5) shotCaption(ctx, FRW, FRH, v2 ? 2 : 1);
      if (v2 && t < SWAP + 2 / 60 - 1e-6) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, FRW, FRH); }
      ctx.restore();
      // the critic's eye: brackets on the flaw, then on the fix
      if (t >= NOTE) { const cb = captionBox(FRW, FRH, v2 ? 2 : 1); const bp = out(seg(t, v2 ? SWAP : NOTE, (v2 ? SWAP : NOTE) + 0.2)); const grow = lerp(14, 3, bp); const a = clamp(bp * 4) * (1 - seg(t, 13.82, 13.98));
        ctx.save(); ctx.globalAlpha *= a; corners(ctx, FRX + cb[0] - grow, FRY + cb[1] - grow, cb[2] + grow * 2, cb[3] + grow * 2, 8, v2 ? T.ok : T.accent, 1.6); ctx.restore(); }
      // transport
      icon(ctx, t < NOTE ? 'pause' : 'play', 22, 400, 16, T.t2, { alpha: chrome });
      txt(ctx, fmtTc(ph / 2), 40, 404.5, 12, { family: MONO, alpha: chrome }); txt(ctx, ' / 0:08.0', 40 + tw(ctx, '0:00.0', 12, 400, MONO), 404.5, 12, { family: MONO, fill: T.t3, alpha: chrome });
      icon(ctx, 'volume', PWc - 24, 400, 16, T.t2, { alpha: chrome });
    }
    // the timeline (the one object both shots share)
    ctx.save(); ctx.translate(TLX, TLY);
    timeline(ctx, TLW, { trackH: lerp(44, 48, k), waveH: 30, waveA: 1 - k, rulerSize: lerp(5.6, 9, k), tagSize: lerp(5.4, 10, k), grid: 1 - k, filmA: lerp(0.96, 0.6, k), t, playhead: ph, bed: 1,
      kicks: t < 12 ? SPANS.map(([a], i) => ({ beat: a, a: t >= LANDS[i] ? 1 - seg(t, LANDS[i], LANDS[i] + 0.36) : 0 })) : [],
      clips: SPANS.map(([a, b], i) => ({ a, b, tag: 'S' + (i + 1), land: seg(t, LANDS[i] - 0.09, LANDS[i] + 0.32), paint: (c, w, h) => posterStrip(c, i, w, h), changed: i === 5 ? seg(t, SWAP, SWAP + 0.12) : 0 })),
      range: { a: seg(t, RANGE, RANGE + 0.04) * (1 - seg(t, SWAP - 0.02, SWAP + 0.08)), from: 12, to: 16, grow: out(seg(t, RANGE, RANGE + 0.24)), label: '2.0s' },
      rerender: { a: seg(t, RANGE + 0.16, RANGE + 0.26) * (1 - seg(t, SWAP - 0.02, SWAP + 0.06)), from: 12, to: 16 } });
    // the grid line the clip snapped to rings white for a moment
    if (t < 12) LANDS.forEach((L, i) => { const a = t >= L ? 1 - seg(t, L, L + 0.22) : 0; if (a > 0) { ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`; ctx.fillRect(SPANS[i][0] * (TLW / 16) - 0.3, 12, 0.6, 44 + 8 + 30 + 12); } });
    ctx.restore();
    ctx.restore();
  });
}

// =====================================================================================================
// BEATS 29-32 · three kinds of film
// =====================================================================================================
const nikeEnvs = new Map();
/** the Nike film at its own time nt, rendered to an offscreen frame pxW device pixels wide */
function nikeFrame(nt, pxW) {
  const w = Math.max(96, Math.round(pxW / 2) * 2), h = Math.round((w * 9) / 16 / 2) * 2;
  const [cv, x] = layer('c36-nike', w, h); x.setTransform(w / 1920, 0, 0, w / 1920, 0, 0);
  let env = nikeEnvs.get(w); if (!env) { env = { width: 1920, height: 1080, fps: 60, duration: 15, quality: 'final' }; nikeEnvs.set(w, env); }
  env.frame = Math.round(nt * 60); x.save(); nike.draw(x, nt, env); x.restore();
  return cv;
}
const KINDS = ['Human-led', 'Launch', 'Motion graphics'];
const PHONES = [13.96, 14.02, 14.08];              // the phones land as the whip arrives
function scenePhones(ctx, t, ox = 0) {
  const z = 1 + 0.02 * seg(t, 14.1, 14.5);
  cam(ctx, 960 - ox, 540, z, () => {
    headline(ctx, [['Three', 1], ['kinds', 0], ['of', 0], ['film.', 0]], 180, 172, t, 13.99, { stagger: 0.04, dur: 0.26 });
    for (let i = 0; i < 3; i++) {
      const cx = 500 + i * 460, w = 330, h = 574, y = 232; const t0 = PHONES[i]; const p = seg(t, t0, t0 + 0.42); if (p <= 0) continue;
      const sp = spring(p);
      ctx.save(); ctx.translate(cx, y + h / 2 + (1 - sp) * 80); ctx.scale(lerp(0.88, 1, sp), lerp(0.88, 1, sp)); ctx.translate(-w / 2, -h / 2);
      box(ctx, 0, 0, w, h, 42, { fill: '#000', stroke: T.borderStrong, lw: 2, shadow: { blur: 50, y: 18, color: 'rgba(0,0,0,0.6)' } });
      ctx.save(); ctx.translate(8, 8); rr(ctx, 0, 0, w - 16, h - 16, 34); ctx.clip();
      const lt = t - 14.0;
      if (i === 0) humanLed(ctx, w - 16, h - 16, lt % 0.5);
      else if (i === 1) launch(ctx, w - 16, h - 16, Math.min(0.49, lt));
      else { const sw = (h - 16) * (16 / 9); const cv = nikeFrame(6.02 + lt, sw * ROOT_K); ctx.drawImage(cv, (w - 16) / 2 - sw / 2, 0, sw, h - 16); }
      ctx.restore();
      ctx.restore();
      headline(ctx, [[KINDS[i], 1]], cx, y + h + 66, t, t0 + 0.16, { size: 38, align: 'center', ls: -0.02 });
    }
  });
}
function slate(ctx, label, lt) {
  const p = out(seg(lt, 0, 0.09)); if (p <= 0) return;
  ctx.save(); setFont(ctx, 30, 400, MONOB, 0.1); const w = ctx.measureText(label).width - 3 + 40;
  ctx.beginPath(); ctx.rect(64, 920, w * p, 60); ctx.clip();
  ctx.fillStyle = T.film; ctx.fillRect(64, 924, w, 54);
  txt(ctx, label, 84, 962, 30, { family: MONOB, fill: T.edge, ls: 0.1 });
  ctx.restore();
}
function sceneKinds(ctx, t, env) {
  if (t < 15.0) { humanLed(ctx, W, H, t - 14.5); slate(ctx, 'HUMAN-LED', t - 14.5); }
  else if (t < 15.5) { launch(ctx, W, H, t - 15.0 + 0.05); slate(ctx, 'LAUNCH', t - 15.0); }
  else { const cv = nikeFrame(NIKE_T0 + (t - 15.5), W * ROOT_K); ctx.drawImage(cv, 0, 0, W, H); slate(ctx, 'MOTION GRAPHICS', t - 15.5); }
}

// =====================================================================================================
// BEATS 33-36 + hold · the contact sheet, the wordmark, the cut
// =====================================================================================================
const SH = { fw: 200, fh: 112.5, gap: 10, pad: 17, padX: 14, sgap: 9 };
const STRIP_W = 6 * SH.fw + 5 * SH.gap + 2 * SH.padX, STRIP_H = SH.fh + 2 * SH.pad, SHEET_H = 6 * STRIP_H + 5 * SH.sgap;
const SHEET_X = (W - STRIP_W) / 2, SHEET_Y = (H - SHEET_H) / 2;
const WORD = 'Cut36', WORD_SIZE = 236, WORD_BASE = 536, TAG_BASE = 650, SMALL_BASE = 722;
const COLLAPSE = 17.0, CUT = 17.5;
/** which moment of each beat goes on the sheet, and the crop that makes it read at 200 px: [t, cx, cy, zoom] */
const THUMBS = [
  [0.3, 560, 420, 2.2], [0.95, 960, 470, 1.8], [1.36, 960, 520, 1.3], [1.95, 960, 540, 1.15], [2.42, 700, 510, 1.9], [2.9, 780, 510, 1.9],
  [3.3, 860, 520, 1.7], [3.9, 960, 540, 1], [4.4, 960, 560, 1.12], [4.9, 565, 417, 2.3], [5.4, 960, 800, 2.3], [5.72, 960, 560, 1.12],
  [6.4, 372, 574, 1.5], [6.9, 372, 574, 2.0], [7.4, 1180, 560, 1.6], [7.8, 372, 574, 2.2], [8.44, 700, 548, 1.9], [8.74, 540, 548, 2.2],
  [9.4, 960, 548, 1.25], [9.9, 960, 540, 1], [10.4, 520, 540, 2.0], [10.9, 800, 540, 1.8], [11.4, 1100, 540, 1.6], [11.9, 960, 560, 1.15],
  [12.4, 1426, 420, 1.9], [12.9, 600, 420, 2.0], [13.4, 1426, 860, 2.2], [13.9, 1426, 440, 1.9], [14.44, 960, 560, 1.25], [14.92, 960, 540, 1],
  [15.45, 960, 540, 1], [15.75, 960, 540, 1],
];
const thumbSets = new Map();
function wordmark(ctx, alpha = 1, fill = T.t1) { txt(ctx, WORD, 960, WORD_BASE, WORD_SIZE, { weight: 650, ls: -0.045, align: 'center', fill, alpha }); }
const wordGeom = (ctx) => { const xs = charXs(ctx, WORD, WORD_SIZE, 650, -0.045); const w = xs[WORD.length]; const x0 = 960 - w / 2; const split = x0 + xs[3] - WORD_SIZE * 0.012; return { x0, w, split }; };
function endThumb(ctx, i) {
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  if (i < 34) { for (let r = 0; r < 6; r++) { ctx.fillStyle = '#17171B'; ctx.fillRect(SHEET_X, SHEET_Y + r * (STRIP_H + SH.sgap), STRIP_W, STRIP_H); for (let j = 0; j < 6; j++) { ctx.fillStyle = (r * 6 + j) % 5 === (i === 32 ? 1 : 3) ? '#EDEDEF' : ['#2A2A30', '#3A3A44', '#24242A'][(r + j) % 3]; ctx.fillRect(SHEET_X + SH.padX + j * (SH.fw + SH.gap), SHEET_Y + r * (STRIP_H + SH.sgap) + SH.pad, SH.fw, SH.fh); } } return; }
  wordmark(ctx);
  if (i === 35) { const g = wordGeom(ctx); ctx.strokeStyle = T.edge; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(g.split + 27, WORD_BASE - 236); ctx.lineTo(g.split - 27, WORD_BASE + 50); ctx.stroke(); }
}
function buildThumbs(kpx) {
  const key = Math.round(SH.fw * kpx); if (thumbSets.has(key)) return thumbSets.get(key);
  const w = Math.max(16, key), h = Math.max(9, Math.round((w * 9) / 16)); const set = [];
  const env = { width: W, height: H, fps: 60, duration: DURATION, quality: 'thumb', frame: 0 };
  const saved = ROOT_K; ROOT_K = w / W;
  for (let i = 0; i < 36; i++) { const c = createCanvas(w, h), x = c.getContext('2d'); x.setTransform(w / W, 0, 0, w / W, 0, 0); x.save(); if (i < 32) { const [tt, cx, cy, z] = THUMBS[i]; x.translate(W / 2, H / 2); x.scale(z, z); x.translate(-cx, -cy); drawCore(x, tt, env); } else endThumb(x, i); x.restore(); set.push(c); }
  ROOT_K = saved;
  thumbSets.set(key, set); return set;
}
function sceneEnd(ctx, t, env) {
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  const hold = E.inOutQuad(seg(t, CUT, 20)); const zin = lerp(1.09, 1, out(seg(t, 16.0, 16.5)));
  const sh = shake(t, CUT, 7, 0.16, 5);
  cam(ctx, 960 - sh[0], 540 - sh[1], (t < COLLAPSE + 0.15 ? zin : 1) * (1 + 0.03 * hold), () => {
    if (t < COLLAPSE + 0.16) {
      // six strips of six: the 36 beats of this film
      const thumbs = buildThumbs(ROOT_K); const col = E.inCubic(seg(t, COLLAPSE, COLLAPSE + 0.15));
      const scan = (t - 16.5) / 0.44 * 36;
      for (let r = 0; r < 6; r++) {
        const t0 = 16.0 + r * 0.035; const ap = t >= t0 ? 1 : 0; if (ap <= 0) continue;
        const sx = (1 - out(seg(t, t0, t0 + 0.34))) * (r % 2 ? 110 : -110);
        const yc = SHEET_Y + r * (STRIP_H + SH.sgap) + STRIP_H / 2;
        ctx.save(); ctx.translate(960 + sx * (1 - col), lerp(yc, WORD_BASE - 86, col)); ctx.scale(lerp(1, 0.5, col), lerp(1, 0.035, col)); ctx.translate(-STRIP_W / 2, -STRIP_H / 2); ctx.globalAlpha *= ap;
        ctx.fillStyle = '#1B1B20'; ctx.fillRect(0, 0, STRIP_W, STRIP_H);
        ctx.fillStyle = T.bg0; const pitch = (SH.fw + SH.gap) / 8;
        for (let x = SH.padX - SH.gap / 2 + pitch / 2 - 5.5; x < STRIP_W - 8; x += pitch) { rr(ctx, x, 5, 11, 7, 2); ctx.fill(); rr(ctx, x, STRIP_H - 12, 11, 7, 2); ctx.fill(); }
        for (let j = 0; j < 6; j++) {
          const i = r * 6 + j; const fx = SH.padX + j * (SH.fw + SH.gap); const te = t0 + j * 0.022;
          const sc = t >= 16.5 && t < COLLAPSE ? clamp(1 - Math.abs(scan - i - 0.5) / 1.7) : 0;
          ctx.save(); if (sc > 0) { ctx.translate(fx + SH.fw / 2, SH.pad + SH.fh / 2); ctx.scale(1 + 0.11 * sc, 1 + 0.11 * sc); ctx.translate(-(fx + SH.fw / 2), -(SH.pad + SH.fh / 2)); }
          ctx.save(); rr(ctx, fx, SH.pad, SH.fw, SH.fh, 2); ctx.clip();
          if (t < te) { ctx.fillStyle = '#0B0B0D'; ctx.fillRect(fx, SH.pad, SH.fw, SH.fh); }
          else if (t < te + 2 / 60 - 1e-6) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(fx, SH.pad, SH.fw, SH.fh); }
          else ctx.drawImage(thumbs[i], fx, SH.pad, SH.fw, SH.fh);
          ctx.restore();
          if (sc > 0.02) { ctx.globalAlpha *= clamp(sc * 1.6); rr(ctx, fx - 1, SH.pad - 1, SH.fw + 2, SH.fh + 2, 3); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.5; ctx.stroke(); }
          ctx.restore();
        }
        const wo = seg(col, 0.8, 1); if (wo > 0) { ctx.fillStyle = `rgba(255,255,255,${wo})`; ctx.fillRect(0, 0, STRIP_W, STRIP_H); }
        ctx.restore();
      }
    }
    if (t >= COLLAPSE + 0.13) {
      // the line opens into the wordmark
      const g = wordGeom(ctx); const op = seg(t, COLLAPSE + 0.13, COLLAPSE + 0.5); const sy = Math.max(0.03, spring(op)); const cyW = WORD_BASE - 86;
      const kx = t >= CUT ? ring(t, CUT, 8, 21) : 0; const top = [g.split + 27, WORD_BASE - 236], bot = [g.split - 27, WORD_BASE + 50];
      const dl = Math.hypot(bot[0] - top[0], bot[1] - top[1]); const d = [(bot[0] - top[0]) / dl, (bot[1] - top[1]) / dl];
      const white = t < COLLAPSE + 0.2 ? 1 : 0;
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(960, cyW); ctx.scale(lerp(0.94, 1, out(op)), sy); ctx.translate(-960, -cyW);
        if (t >= CUT) { ctx.beginPath(); if (side < 0) { ctx.moveTo(-200, -200); ctx.lineTo(top[0], -200); ctx.lineTo(top[0], top[1]); ctx.lineTo(bot[0], bot[1]); ctx.lineTo(bot[0], H + 200); ctx.lineTo(-200, H + 200); } else { ctx.moveTo(W + 200, -200); ctx.lineTo(top[0], -200); ctx.lineTo(top[0], top[1]); ctx.lineTo(bot[0], bot[1]); ctx.lineTo(bot[0], H + 200); ctx.lineTo(W + 200, H + 200); } ctx.closePath(); ctx.clip(); ctx.translate(-side * d[0] * 9 * kx + side * 3.2 * seg(t, CUT, CUT + 0.05), -side * d[1] * 9 * kx); }
        else if (side > 0) { ctx.restore(); continue; }
        wordmark(ctx, 1, white > 0 ? '#FFFFFF' : T.t1);
        ctx.restore();
      }
      if (t < COLLAPSE + 0.165) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(960 - STRIP_W * 0.25, cyW - 2.5, STRIP_W * 0.5, 5); }
      // the tagline rises; the small line follows
      const total = headline(ctx, [['One', 0], ['prompt.', 0], ['A', 1], ['finished', 1], ['cut.', 1]], 960, TAG_BASE, t, COLLAPSE + 0.17, { size: 46, weight: 500, ls: -0.022, align: 'center', stagger: 0.035, dur: 0.2 });
      const sa = seg(t, CUT + 0.14, CUT + 0.34);
      txt(ctx, 'a roll of thirty-six frames', 960, SMALL_BASE + (1 - out(sa)) * 10, 21, { family: MONOB, fill: T.edge, ls: 0.14, align: 'center', alpha: sa * 0.92 });
      // the razor
      if (t >= CUT) {
        const dp = out(seg(t, CUT, CUT + 0.075)); const fade = lerp(1, 0.62, seg(t, CUT + 0.3, CUT + 1.2));
        ctx.save(); ctx.strokeStyle = T.edge; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.globalAlpha = fade;
        ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(lerp(top[0], bot[0], dp), lerp(top[1], bot[1], dp)); ctx.stroke();
        for (const g0 of [18.55, 19.5]) { const gp = seg(t, g0, g0 + 0.36); if (gp > 0 && gp < 1) { const a = E.inOutQuad(gp); ctx.globalAlpha = E.bump(gp); ctx.strokeStyle = '#FFF3DA'; ctx.lineWidth = 4.4; ctx.beginPath(); ctx.moveTo(lerp(top[0], bot[0], clamp(a - 0.14)), lerp(top[1], bot[1], clamp(a - 0.14))); ctx.lineTo(lerp(top[0], bot[0], clamp(a + 0.14)), lerp(top[1], bot[1], clamp(a + 0.14))); ctx.stroke(); } }
        ctx.restore();
      }
      // the caret is back: your turn
      if (t >= 18.0 && total) { ctx.fillStyle = T.t1; ctx.globalAlpha = blink(t, 18.0); ctx.fillRect(960 + total / 2 + 10, TAG_BASE - 37, 3, 45); ctx.globalAlpha = 1; }
    }
  });
  void env;
}

// =====================================================================================================
// the cut
// =====================================================================================================
const WHIPS = [[7.87, 8.13], [13.87, 14.13]];
/** draws the picture for time t (no film edge, no counter, no grain). returns true when the frame is a "film" frame */
function drawCore(ctx, t, env) {
  if (t < RELEASE) { sceneOpen(ctx, t); return false; }
  if (t < 6.0) { sceneCrew(ctx, t); return false; }
  if (t < WHIPS[0][0]) { quietBg(ctx, 0, 0); sceneRef(ctx, t); return false; }
  if (t < WHIPS[0][1] + 0.24) { const p = whipP(t, ...WHIPS[0]); quietBg(ctx, p * WHIP_D, 0); if (p < 1) sceneRef(ctx, t, -p * WHIP_D); sceneBoard(ctx, t, (1 - p) * WHIP_D); return false; }
  if (t < 9.5) { quietBg(ctx, WHIP_D, 0); sceneBoard(ctx, t); return false; }
  if (t < 10.0) { loudDoors(ctx, t - 9.5, env); return true; }
  if (t < WHIPS[1][0]) { quietBg(ctx, 0, 0); sceneCut(ctx, t); return false; }
  if (t < WHIPS[1][1] + 0.24 && t < 14.5) { const p = whipP(t, ...WHIPS[1]); quietBg(ctx, p * WHIP_D, 0); if (p < 1) sceneCut(ctx, t, -p * WHIP_D); scenePhones(ctx, t, (1 - p) * WHIP_D); return false; }
  if (t < 14.5) { quietBg(ctx, WHIP_D, 0); scenePhones(ctx, t); return false; }
  if (t < 16.0) { sceneKinds(ctx, t, env); return true; }
  sceneEnd(ctx, t, env); return false;
}
/** how far the film edges are in: 1 at the open, on every film frame, and on the end card */
const bandsIn = (t) => (t < 2.0 ? 1 : t < 2.3 ? 1 - E.inCubic(seg(t, 2.0, 2.28)) : t >= 9.5 && t < 10 ? 1 : t >= 14.5 && t < 16 ? 1 : t >= COLLAPSE ? out(seg(t, COLLAPSE + 0.04, COLLAPSE + 0.44)) : 0);

export default {
  width: W, height: H, fps: 60, duration: DURATION,
  /** motion blur only where the camera whips */
  blur(t) { return (t > 7.92 && t < 8.1) || (t > 13.92 && t < 14.1) ? 16 : t > 5.84 && t < 6.08 ? 12 : (t > 12.0 && t < 12.12) || (t > 4.0 && t < 4.1) ? 10 : 0; },
  draw(ctx, t, env) {
    ROOT_K = kScale(ctx);
    const loud = drawCore(ctx, t, env);
    const quietEnd = t >= 16;
    if (!loud) vignette(ctx, quietEnd ? 0.3 : 0.42);
    const beat = clamp(Math.floor(t / BEAT + 1e-6) + 1, 1, 36); const bt = t - B(beat);
    const g = bandsIn(t);
    if (g > 0) filmBands(ctx, W, H, g, { holes: loud ? PAL.cream : '#17171B', shift: 80 * (beat - 1 + out(seg(bt, 0, 0.16))), line: loud ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,0.06)',
      printTop: [{ text: 'CUT36 SAFETY FILM', x: 1856, align: 'right' }], printBottom: [{ text: String(beat).padStart(2, '0') + 'A', x: 1856, align: 'right' }] });
    counter(ctx, beat, bt, { prev: beat === 1 ? 1 : beat - 1 });
    grain(ctx, env, { amount: loud ? 0.055 : 0.04, tooth: 0 });
  },
};
export { drawCore };

/** every sync time the score needs, absolute seconds. The scenes above read the same constants. */
const NIKE_T0 = 7 + 2 / 12;                       // the Nike film's LOUD barrage starts on its own swap grid
export const TIMING = {
  bpm: 120, beat: BEAT, beats: Array.from({ length: 40 }, (_, i) => i * BEAT),
  open: { caret: [0, 0.27, 0.5], type: [H1T[0], H1T[H1T.length - 1]], keys: H1T, box: [1.28, 1.82], parts: [1.5, 1.54, 1.58, 1.64], chips: [1.72, 1.77, 1.82], edgesOut: [2.0, 2.28] },
  brief: { type: [BT[0], BT[BT.length - 1]], keys: BT, sendWakes: BT[0], pointer: [3.14, 3.66], press: PRESS, release: RELEASE },
  crew: { fold: [RELEASE, RELEASE + 0.36], cards: CREW.map((_, i) => +(4.06 + i * 0.05).toFixed(3)), wakes: WAKES, pick: PICK, push: [5.74, 6.0] },
  ref: { land: 6.0, pick: 6.12, reelCuts: REEL_CUTS.slice(1), rows: MAP_ROWS.map((r) => r.at), confirm: MAP_OK, whip: WHIPS[0] },
  board: { pencil: [8.03, 8.68], fills: FILLS.map((x) => +x.toFixed(4)) },
  doors: { cut: 9.5, slams: [9.5, 9.6], stamp: 9.55 },
  cut: { cut: 10.0, lands: LANDS, playhead: [10.0, 12.0], pull: [12.0, 12.46] },
  critic: { note: NOTE, range: RANGE, swap: SWAP, whip: WHIPS[1] },
  kinds: { phones: PHONES, cuts: [14.5, 15.0, 15.5], words: [14.5, 14.625, 14.75, 14.875], punch: 14.875, loaf: 15.07,
    swaps: (nikeFilm.TIMING?.c8?.swaps || []).filter((x) => x > NIKE_T0 + 0.01 && x < NIKE_T0 + 0.49).map((x) => +(15.5 + x - NIKE_T0).toFixed(4)) },
  end: { cut: 16.0, strips: [0, 1, 2, 3, 4, 5].map((r) => +(16.0 + r * 0.035).toFixed(3)), scan: [16.5, 16.94], collapse: COLLAPSE, open: COLLAPSE + 0.13, tagline: COLLAPSE + 0.17, razor: CUT, small: CUT + 0.14, caret: 18.0, glints: [18.55, 19.5], out: DURATION },
};
