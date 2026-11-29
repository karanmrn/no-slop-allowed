// ui.mjs — the reference's HUD kit rebuilt pixel for pixel on the 270x480 grid:
// speed chip, bar meter, counter, plaque + numbered disc, sub-chip, part label + leader, ring pulse.
import { text, measure, mixc } from './pix.mjs';
import { SLAB12, SLAB9, HUD9, SUB7, TINY5, NUM7 } from './fonts.mjs';
import { C } from './pal.mjs';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ---------- speed chip (x 6..83, y 53..69) ----------
/** kind: 'real' | 'slow' | 'fast'; open 0..1 = height of the yellow body (it blanks to a bar on change) */
export function speedChip(pix, str, kind, open = 1) {
  const x0 = 11, x1 = 82, cy = 61; const hh = Math.round(7 * clamp(open, 0.14, 1.15));
  const top = cy - hh, bot = cy + hh;
  // outline
  pix.rect(x0 - 1, top - 1, x1 - x0 + 3, bot - top + 3, C.shadow);
  // body
  pix.rect(x0, top, x1 - x0 + 1, bot - top + 1, C.chip);
  pix.rect(x0, top, x1 - x0 + 1, 1, C.chipHi);
  if (hh > 2) { pix.rect(x0, bot - 1, x1 - x0 + 1, 1, C.chipLo); pix.rect(x0, bot, x1 - x0 + 1, 1, C.chipDeep); }
  // rounded corners
  for (const [x, y] of [[x0, top], [x1, top], [x0, bot], [x1, bot]]) pix.set(x, y, C.shadow);
  for (const [x, y] of [[x0 - 1, top - 1], [x1 + 1, top - 1], [x0 - 1, bot + 1], [x1 + 1, bot + 1]]) pix.set(x, y, C.bg);
  if (hh < 6) return;
  // tab
  const tab = kind === 'slow' ? C.tealTab : C.red, tabLo = kind === 'slow' ? C.teal : C.redDeep;
  pix.rect(6, top, 5, bot - top + 1, C.shadow); pix.rect(7, top + 1, 3, bot - top - 1, tab); pix.rect(7, bot - 2, 3, 2, tabLo); pix.set(7, top + 1, C.shadow); pix.set(7, bot - 1, C.shadow);
  pix.set(6, top, C.bg); pix.set(6, bot, C.bg);
  const col = kind === 'slow' ? C.teal : kind === 'fast' ? C.red : C.maroon;
  const w = measure(HUD9, str);
  text(pix, HUD9, str, Math.round((x0 + x1 + 1) / 2 - w / 2), cy - 4, col);
}

// ---------- bar meter (x 90..169, y 47..72): lit = 11 - log2(slow factor) ----------
export function barMeter(pix, lit) {
  pix.rect(90, 47, 80, 26, C.panel); pix.rect(90, 47, 80, 1, C.panelHi); pix.rect(89, 48, 1, 24, C.shadow); pix.rect(170, 48, 1, 25, C.shadow); pix.rect(90, 73, 81, 1, C.shadow);
  for (let i = 0; i < 11; i++) {
    const x = 94 + i * 7, h = 4 + i, on = i < lit, gold = i === 10;
    const a = gold ? (on ? C.barGold : C.barGoldOff) : on ? C.barOn : C.barOff, b = gold ? (on ? C.barGoldLo : C.goldDeep) : on ? C.barOnLo : C.panelHi, hi = gold ? (on ? C.chipHi : C.barGoldOff) : on ? C.white : C.barOffHi;
    pix.rect(x, 68 - h, 3, h, a); pix.rect(x + 2, 68 - h + 1, 1, h - 1, b); pix.set(x, 68 - h, hi); pix.set(x + 1, 68 - h, hi);
    for (let y = 68 - h + 2; y < 68; y += 2) pix.set(x + 1, y, b); // ribbing, as on their bars
    pix.set(x, 68 - h - 0, a); pix.set(x + 2, 68 - h, C.panel); // rounded cap
  }
  pix.rect(92, 68, 76, 1, C.chipHi); pix.rect(92, 69, 76, 1, C.chip); pix.rect(92, 70, 76, 1, C.chipLo);
}

// ---------- counter (x 174..262, y 53..69) ----------
const MINI_SWOOSH = ['.......##', '#....###.', '##.####..', '######...', '.###.....'];
export function counter(pix, value, { flash = 0 } = {}) {
  const x0 = 175, x1 = 249, top = 54, bot = 68;
  pix.rect(x0 - 1, top - 1, x1 - x0 + 3, bot - top + 3, C.shadow);
  pix.rect(x0, top, x1 - x0 + 1, bot - top + 1, C.chip); pix.rect(x0, top, x1 - x0 + 1, 1, C.chipHi); pix.rect(x0, bot - 1, x1 - x0 + 1, 1, C.chipLo); pix.rect(x0, bot, x1 - x0 + 1, 1, C.chipDeep);
  for (const [x, y] of [[x0, top], [x0, bot]]) pix.set(x, y, C.shadow);
  pix.set(x0 - 1, top - 1, C.bg); pix.set(x0 - 1, bot + 1, C.bg);
  // two-line caption
  const cx = 190; text(pix, TINY5, 'STEP', cx - Math.round(measure(TINY5, 'STEP') / 2), 56, C.maroon); text(pix, TINY5, 'COUNT', cx - Math.round(measure(TINY5, 'COUNT') / 2), 62, C.maroon);
  // LCD
  pix.rect(205, 55, 42, 13, C.lcdInk); pix.rect(206, 56, 40, 11, flash > 0 ? mixc(C.lcd, C.white, clamp(flash) * 0.8) : C.lcd); pix.rect(206, 56, 40, 1, C.lcdHi);
  const s = String(Math.max(0, Math.round(value))).padStart(5, '0'); let lead = true;
  for (let i = 0; i < 5; i++) { const ch = s[i]; if (ch !== '0' || i === 4) lead = false; text(pix, HUD9, ch, 208 + i * 7 + (i > 0 ? 1 : 0), 57, lead ? C.lcdGhost : C.lcdInk); }
  // icon button with a small Swoosh (their lightning bolt)
  pix.rect(251, 54, 13, 15, C.shadow); pix.rect(252, 55, 11, 13, C.button); pix.rect(252, 55, 11, 1, C.buttonHi); pix.set(252, 55, C.shadow); pix.set(262, 55, C.shadow); pix.set(252, 67, C.shadow); pix.set(262, 67, C.shadow);
  MINI_SWOOSH.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') pix.set(253 + i, 59 + j, C.chip); });
}
export function credit(pix, str = 'CUT36') { const w = measure(TINY5, str); text(pix, TINY5, str, 264 - w, 72, C.g1); }

// ---------- plaque ----------
/** lines: [{ words: [[str, 'ink'|'red'], ...] }] one or two lines. Returns the box {x,y,w,h}. */
export function plaque(pix, lines, { y = 88, num = 0, flash = false, dy = 0, glint = 0 } = {}) {
  y += Math.round(dy);
  const widths = lines.map((ln) => measure(SLAB12, ln.map((w) => w[0]).join(' ')));
  const tw = Math.max(...widths), inner = tw + 12, w = inner + 16 + 6, h = lines.length === 1 ? 29 : 46, x = Math.round(135 - w / 2);
  // drop shadow, then the three-line gold border
  pix.rect(x + 1, y + 1, w, h, C.shadow);
  pix.rect(x, y, w, h, C.goldLo); pix.rect(x, y, w - 1, 1, C.goldHi); pix.rect(x, y, 1, h - 1, C.goldHi);
  pix.rect(x + 1, y + 1, w - 2, h - 2, C.gold); pix.rect(x + 1, y + h - 2, w - 2, 1, C.goldLo);
  pix.rect(x + 2, y + 2, w - 4, h - 4, C.goldDeep);
  pix.rect(x + 3, y + 3, w - 6, h - 6, C.cream); pix.rect(x + 3, y + 3, w - 6, 1, C.creamHi); pix.rect(x + 3, y + h - 4, w - 6, 1, C.creamLo);
  if (!flash) for (const cx of [x + 3, x + w - 11]) { // hazard-stripe end caps
    for (let j = 0; j < h - 6; j++) for (let i = 0; i < 8; i++) pix.set(cx + i, y + 3 + j, (((i - j) % 6) + 6) % 6 < 3 ? C.chip : C.ink);
    pix.rect(cx === x + 3 ? cx + 8 : cx - 1, y + 3, 1, h - 6, C.goldDeep);
  }
  lines.forEach((ln, k) => { let cx = Math.round(135 - widths[k] / 2); const ty = y + 6 + k * 17;
    ln.forEach((wd, i) => { const col = flash ? C.red : wd[1] === 'red' ? C.red : C.inkNavy; cx += text(pix, SLAB12, wd[0], cx, ty, col) + (i + 1 < ln.length ? SLAB12.space + SLAB12.gap : 0); }); });
  if (num) badge(pix, x + 1, y + 1, num);
  if (glint > 0) for (const [gx, gy] of num ? [[x + w - 1, y + h - 1]] : [[x, y], [x + w - 1, y + h - 1]]) { // a glint on the gold corners, as on theirs
    const r = glint > 0.66 ? 3 : glint > 0.33 ? 2 : 1; for (let i = -r; i <= r; i++) { pix.set(gx + i, gy, C.white); pix.set(gx, gy + i, C.white); } }
  return { x, y, w, h };
}
export function badge(pix, cx, cy, n) {
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const d = Math.hypot(i, j); if (d > 8.6) continue; let c; if (d > 7.6) c = C.shadow; else if (d > 6.4) c = i + j < 0 ? C.goldHi : C.gold; else if (d > 5.6) c = C.goldDeep; else c = i + j < -4 ? C.redHi : i + j > 6 ? C.redDeep : C.red; pix.set(cx + i, cy + j, c); }
  const g = String(n); const w = measure(NUM7, g); text(pix, NUM7, g, cx - Math.floor(w / 2), cy - 3, C.white, { shadow: [1, 1, C.redDeep] });
}

// ---------- sub-chip, hanging from the plaque on two wires ----------
export function subchip(pix, str, box, { kind = 'cream', dy = 0 } = {}) {
  const tw = measure(SUB7, str), w = tw + 16, h = 15, x = Math.round(135 - w / 2), y = box.y + box.h + 3 + Math.round(dy);
  const wx = Math.max(x + 6, box.x + 22), wx2 = Math.min(x + w - 7, box.x + box.w - 23);
  for (const xx of [wx, wx2]) { pix.rect(xx, box.y + box.h, 1, y - box.y - box.h, C.gold); pix.rect(xx + 1, box.y + box.h, 1, y - box.y - box.h, C.shadow); }
  pix.rect(x + 1, y + 1, w, h, C.shadow);
  pix.rect(x, y, w, h, kind === 'red' ? C.chipHi : C.gold); pix.rect(x + 1, y + 1, w - 2, h - 2, kind === 'red' ? C.redDeep : C.subDeep);
  pix.rect(x + 2, y + 2, w - 4, h - 4, kind === 'red' ? C.red : C.cream); if (kind !== 'red') pix.rect(x + 2, y + 2, w - 4, 1, C.creamHi); else pix.rect(x + 2, y + 2, w - 4, 1, C.redHi);
  text(pix, SUB7, str, x + 8, y + 4, kind === 'red' ? C.creamHi : C.red);
  return { x, y, w, h };
}

// ---------- part label with leader ----------
/** box top-left at (x,y); anchor = the pixel on the part; grow 0..1 draws the leader out from the part, then the box */
export function label(pix, str, x, y, anchor, { tab = C.tabOrange, grow = 1, flash = 0 } = {}) {
  x = Math.round(x); y = Math.round(y); const tw = measure(SLAB9, str), w = tw + 12, h = 16;
  const ax = Math.round(anchor[0]), ay = Math.round(anchor[1]);
  // leader leaves the box from the corner nearest the anchor
  const bx = ax < x + w / 2 ? x + 5 : x + w - 3, by = ay < y ? y : y + h - 1;
  const g = clamp(grow / 0.6); const ex = Math.round(ax + (bx - ax) * g), ey = Math.round(ay + (by - ay) * g);
  pix.line(ax + 1, ay, ex + 1, ey, C.ink); pix.line(ax, ay, ex, ey, C.lead);
  // marker: 3x3 on the part
  pix.rect(ax - 2, ay - 2, 5, 5, C.ink); pix.rect(ax - 1, ay - 1, 3, 3, C.label); pix.set(ax, ay, tab);
  if (grow < 0.6) return;
  pix.rect(x + 1, y + 1, w, h, C.shadow);
  pix.rect(x, y, w, h, C.ink); pix.rect(x + 1, y + 1, 3, h - 2, tab); pix.rect(x + 5, y + 1, w - 6, h - 2, flash > 0 ? C.white : C.label);
  if (flash <= 0) pix.rect(x + 5, y + h - 2, w - 6, 1, C.creamLo);
  text(pix, SLAB9, str, x + 8, y + 5, flash > 0 ? C.red : C.ink);
}

// ---------- small yellow meter panel (their FORCE panel): caption + bars, no number ----------
export function meterPanel(pix, str, x, y, level, n = 6, anchor = null) {
  const tw = measure(SUB7, str), w = tw + 10 + n * 4 + 3, h = 15;
  if (anchor) { const ax = Math.round(anchor[0]), ay = Math.round(anchor[1]); const bx = ax < x + w / 2 ? x + 2 : x + w - 3, by = ay < y ? y : y + h - 1; pix.line(ax + 1, ay, bx + 1, by, C.ink); pix.line(ax, ay, bx, by, C.lead); pix.rect(ax - 2, ay - 2, 5, 5, C.ink); pix.rect(ax - 1, ay - 1, 3, 3, C.label); pix.set(ax, ay, C.red); }
  pix.rect(x + 1, y + 1, w, h, C.shadow); pix.rect(x, y, w, h, C.ink); pix.rect(x + 1, y + 1, w - 2, h - 2, C.chip); pix.rect(x + 1, y + 1, w - 2, 1, C.chipHi); pix.rect(x + 1, y + h - 2, w - 2, 1, C.chipLo);
  text(pix, SUB7, str, x + 4, y + 4, C.ink);
  for (let i = 0; i < n; i++) { const bh = 3 + i, bx = x + tw + 8 + i * 4, on = i < level; pix.rect(bx, y + h - 3 - bh, 3, bh, on ? C.red : C.chipLo); if (on) pix.rect(bx, y + h - 3 - bh, 3, 1, C.redHi); }
  return { w, h };
}

// ---------- ring pulse: bright and thick at birth, thin cream as it grows, then gone ----------
export function ringPulse(pix, cx, cy, p, rMax, r0 = 4) {
  if (p <= 0 || p >= 1) return; const e = 1 - Math.pow(1 - p, 3); const r = r0 + (rMax - r0) * e; const a = p < 0.15 ? 1 : 1 - (p - 0.15) / 0.85;
  if (p < 0.22) { pix.ring(cx, cy, r + 1, C.white, { alpha: 0.9 }); pix.ring(cx, cy, r, C.white); }
  else pix.ring(cx, cy, r, C.lead, { alpha: clamp(a * 1.1) });
  if (p > 0.1 && p < 0.7) pix.ring(cx, cy, r * 0.72, C.lead, { alpha: 0.5 * (1 - p / 0.7), dots: Math.round(r * 0.9), phase: p * 3 });
}

// ---------- impact word (their red italic "REAL SPEED") ----------
export function impactWord(pix, lines, x, y, { col = C.red } = {}) {
  lines.forEach((s, k) => { const xx = x + (lines.length - 1 - k) * 3, yy = y + k * 14; text(pix, SLAB12, s, xx + 1, yy + 2, C.shadow, { outline: C.shadow, slant: 3 }); text(pix, SLAB12, s, xx, yy, (px, py, r) => (r < 5 ? C.redHi : col), { outline: C.white, slant: 3 }); });
}
/** small floating "x2" tag */
export function x2tag(pix, x, y) { text(pix, HUD9, 'x2', x + 1, y + 1, C.shadow, { outline: C.shadow, slant: 4 }); text(pix, HUD9, 'x2', x, y, C.chip, { outline: C.creamHi, slant: 4 }); }

/** tiny square sparkles and plus-shaped glints */
export function spark(pix, x, y, c, big = false) { x = Math.round(x); y = Math.round(y); pix.set(x, y, c); if (big) { pix.set(x - 1, y, c); pix.set(x + 1, y, c); pix.set(x, y - 1, c); pix.set(x, y + 1, c); } }
