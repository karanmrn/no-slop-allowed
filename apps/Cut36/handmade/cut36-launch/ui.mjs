// handmade/cut36-launch/ui.mjs — the Cut36 studio interface as vectors.
// Every component is drawn in CSS pixels with the numbers from ui/styles.css; scenes scale them (ctx.scale(u, u)).
// Nothing here is a screenshot.
import { E, seg, clamp, lerp, TAU, rng, cached, Path2D } from '../engine/core.mjs';

export const T = {
  bg0: '#09090B', bg1: '#0F0F11', bg2: '#151518', bg3: '#1C1C20', bg4: '#26262B',
  border: 'rgba(255,255,255,0.08)', borderStrong: 'rgba(255,255,255,0.16)',
  t1: '#EDEDEF', t2: '#A1A1AA', t3: '#6B6B76', inv: '#09090B',
  accent: '#7C6CFF', accentSoft: 'rgba(124,108,255,0.16)', accentText: '#C9C2FF',
  ok: '#3DD68C', warn: '#F5A524',
  edge: '#F0A63C', film: '#050506',
};
export const MONO = 'JBMono', MONOB = '"JBMono Bold"', SANS = 'Inter';

// ---------- primitives ----------
/** device pixels per user unit under the current transform (shadows are not transformed by canvas) */
export const kScale = (ctx) => { const m = ctx.getTransform(); return Math.hypot(m.a, m.b); };
export function setShadow(ctx, { blur = 16, y = 4, color = 'rgba(0,0,0,0.45)' } = {}) { const k = kScale(ctx); ctx.shadowColor = color; ctx.shadowBlur = blur * k; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = y * k; }
export function noShadow(ctx) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
export function setFont(ctx, size, weight = 400, family = SANS, ls = 0) { ctx.font = family === SANS ? `${weight} ${size}px Inter` : `${size}px ${family}`; ctx.letterSpacing = `${ls * size}px`; }
/** visual width of a string */
export function tw(ctx, str, size, weight = 400, family = SANS, ls = 0) { ctx.save(); setFont(ctx, size, weight, family, ls); const w = ctx.measureText(str).width - (str.length ? ls * size : 0); ctx.restore(); return w; }
/** text; y is the baseline */
export function txt(ctx, str, x, y, size, { weight = 400, family = SANS, fill = T.t1, align = 'left', ls = 0, alpha = 1 } = {}) {
  if (alpha <= 0 || !str) return;
  ctx.save(); setFont(ctx, size, weight, family, ls); ctx.textBaseline = 'alphabetic'; ctx.fillStyle = fill; ctx.globalAlpha *= alpha;
  let xx = x; if (align !== 'left') { const w = ctx.measureText(str).width - ls * size; xx = align === 'center' ? x - w / 2 : x - w; }
  ctx.textAlign = 'left'; ctx.fillText(str, xx, y); ctx.restore();
}
export function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (w <= 0 || h <= 0) return; ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); }
/** a CSS box: fill, an inside border, an optional soft shadow */
export function box(ctx, x, y, w, h, r, { fill, stroke, lw = 1, shadow, alpha = 1 } = {}) {
  if (alpha <= 0 || w <= 0 || h <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha;
  if (fill) { if (shadow) setShadow(ctx, shadow); rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); noShadow(ctx); }
  if (stroke) { rr(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(0, r - lw / 2)); ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  ctx.restore();
}
/** scale about a point for pops */
export function pop(ctx, cx, cy, s, fn) { if (s <= 0.001) return; ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); fn(); ctx.restore(); }
/** damped spring 0 -> 1: fast attack, one overshoot of about 9 %, settled by p = 1 */
export const spring = (p, a = 6, b = 7) => { if (p <= 0) return 0; if (p >= 1) return 1; const v = 1 - Math.exp(-a * p) * Math.cos(b * p); return p > 0.85 ? lerp(v, 1, (p - 0.85) / 0.15) : v; };
/** strong ease-out used for UI arrivals: cubic-bezier(.16, 1, .3, 1) is close to outExpo */
export const out = E.outExpo;

// ---------- icons (ui/icons.js, 16 px box, 1.5 px round stroke) ----------
const ICONS = {
  plus: 'M8 3.5v9M3.5 8h9',
  plug: 'M6 2.5v3M10 2.5v3M4.5 5.5h7V8a3.5 3.5 0 0 1-7 0zM8 11.5V14',
  up: 'M8 12.5v-9M4 7.5l4-4 4 4',
  check: 'M3.5 8.5l3 3 6-6.5',
  play: 'M5.25 3.5v9l7.25-4.5z',
  pause: 'M5.5 3.75v8.5M10.5 3.75v8.5',
  volume: 'M2.75 6.5h2l3-2.5v8l-3-2.5h-2zM10.5 6a3 3 0 0 1 0 4M12.25 4.25a5.5 5.5 0 0 1 0 7.5',
  compare: 'M3.25 3h2.5A1.25 1.25 0 0 1 7 4.25v7.5A1.25 1.25 0 0 1 5.75 13h-2.5A1.25 1.25 0 0 1 2 11.75v-7.5A1.25 1.25 0 0 1 3.25 3zM10.25 3h2.5A1.25 1.25 0 0 1 14 4.25v7.5A1.25 1.25 0 0 1 12.75 13h-2.5A1.25 1.25 0 0 1 9 11.75v-7.5A1.25 1.25 0 0 1 10.25 3z',
  download: 'M8 2.5v8M4.5 7.25L8 10.75l3.5-3.5M3 13.5h10',
  bolt: 'M8.9 2L3.75 9h3.75l-.6 5 5.35-7.25H8.4z',
  right: 'M6 4l4 4-4 4',
};
export function icon(ctx, name, cx, cy, size = 16, color = T.t2, { lw = 1.5, fill = false, alpha = 1 } = {}) {
  if (alpha <= 0) return;
  const p = cached('c36ic:' + name, () => new Path2D(ICONS[name]));
  const s = size / 16;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(s, s);
  ctx.lineWidth = name === 'pause' ? 2.25 : lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color;
  if (fill || name === 'play') { ctx.fillStyle = color; ctx.fill(p); }
  ctx.stroke(p); ctx.restore();
}
/** .spin: 1.5 px ring, bright top, 0.9 s a turn */
export function spinner(ctx, cx, cy, size, t, { alpha = 1, color = T.t1 } = {}) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  ctx.strokeStyle = T.borderStrong; ctx.beginPath(); ctx.arc(cx, cy, size / 2 - 0.75, 0, TAU); ctx.stroke();
  const a = (t / 0.9) * TAU; ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(cx, cy, size / 2 - 0.75, a - 1.2, a); ctx.stroke(); ctx.restore();
}
/** the mouse pointer (hot spot at x, y) */
export function pointer(ctx, x, y, s = 1, { alpha = 1, press = 0 } = {}) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); const k = s * (1 - 0.1 * press); ctx.scale(k, k);
  const p = cached('c36ptr', () => new Path2D('M0 0V17.2L4.5 13.3L7.3 19.9L9.9 18.8L7.1 12.3H12.6Z'));
  setShadow(ctx, { blur: 5, y: 1.5, color: 'rgba(0,0,0,0.6)' }); ctx.fillStyle = '#FFFFFF'; ctx.fill(p); noShadow(ctx);
  ctx.strokeStyle = '#0B0B0D'; ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; ctx.stroke(p); ctx.restore();
}

// ---------- type-on ----------
/** key-down time for every character: bursts inside words, small pauses at spaces, a longer one after punctuation */
export function typeTimes(str, t0, dur, seed = 3) {
  const R = rng(seed); const w = [];
  for (let i = 0; i < str.length; i++) { const prev = str[i - 1]; let k = R.range(0.65, 1.35); if (prev === ' ') k *= 1.7; if (prev === '.' || prev === ',' || prev === '?') k *= 2.4; if (i === 0) k = 0; w.push(k); }
  const sum = w.reduce((a, b) => a + b, 0) || 1; let acc = 0;
  return w.map((k) => { acc += k; return t0 + (acc / sum) * dur; });
}
export const typedCount = (times, t) => { let n = 0; while (n < times.length && times[n] <= t) n++; return n; };
/** caret: solid while typing, otherwise a 1.06 s blink that starts lit at `since` */
export const blink = (t, since = 0) => (((t - since) % 1.06) + 1.06) % 1.06 < 0.53 ? 1 : 0;

// ---------- chips, pills, tags ----------
export function chipW(ctx, label, { size = 13, pad = 12, weight = 500 } = {}) { return Math.round(tw(ctx, label, size, weight) + pad * 2); }
/** .chip (30 px high). returns its width */
export function chip(ctx, x, y, label, { on = false, quiet = false, alpha = 1, h = 30, size = 13 } = {}) {
  const w = chipW(ctx, label, { size });
  box(ctx, x, y, w, h, 8, { fill: on ? T.accentSoft : null, stroke: on ? 'rgba(124,108,255,0.55)' : T.border, alpha });
  txt(ctx, label, x + 12, y + h / 2 + size * 0.36, size, { weight: 500, fill: on ? T.accentText : quiet ? T.t3 : T.t2, alpha });
  return w;
}
/** .tc: mono timecode on the soft accent */
export function tcChip(ctx, x, y, label, { alpha = 1 } = {}) {
  const w = tw(ctx, label, 11, 500, MONO) + 12;
  box(ctx, x, y, w, 18, 4, { fill: T.accentSoft, alpha });
  txt(ctx, label, x + 6, y + 13, 11, { family: MONO, fill: T.accentText, alpha });
  return w;
}
/** .tag */
export function tag(ctx, x, y, label, { alpha = 1 } = {}) {
  const w = tw(ctx, label, 11, 500) + 16;
  box(ctx, x, y, w, 20, 6, { fill: T.accentSoft, alpha });
  txt(ctx, label, x + 8, y + 14, 11, { weight: 500, fill: T.accentText, alpha });
  return w;
}
/** .role: mono caps label */
export function role(ctx, x, y, label, { fill = T.t3, alpha = 1, size = 11 } = {}) { txt(ctx, label, x, y, size, { family: MONO, fill, ls: 0.02, alpha }); }
/** .card */
export function card(ctx, x, y, w, h, { r = 14, fill = T.bg2, stroke = T.border, shadow = null, alpha = 1, lw = 1 } = {}) { box(ctx, x, y, w, h, r, { fill, stroke, shadow, alpha, lw }); }
/** .bubble (the user's message) — returns { w, h } */
export function bubble(ctx, xRight, y, text, { alpha = 1 } = {}) {
  const w = tw(ctx, text, 15, 400, SANS, -0.01) + 32, h = 44;
  box(ctx, xRight - w, y, w, h, 18, { fill: T.bg3, alpha });
  txt(ctx, text, xRight - w + 16, y + 28, 15, { ls: -0.01, alpha });
  return { w, h };
}

// ---------- composer ----------
export const CMP = { w: 680, h: 112, textX: 17, textY: 31.5, plus: [24, 85], plug: [60, 85], autoX: 84, autoY: 71, send: [652, 85], h1Y: -35, chipsY: 126 };
export const STARTERS = ['Make it look like a trending reel', 'Cut it to the beat', 'Launch teaser for my product'];
export const PLACEHOLDER = 'Describe the edit, or just drop a clip…';
/**
 * The centred composer, origin at its top-left. All progress values are 0..1 (springs may pass 1).
 * box: outline draw-on; fillA: surface fade; parts: [plus, plug, auto, send] pop scales
 */
export function composer(ctx, o = {}) {
  const { w = CMP.w, h = CMP.h, text = '', textAlpha = 1, caret = 0, caretX = null, placeholder = PLACEHOLDER, phAlpha = 1,
    draw = 1, fillA = 1, parts = [1, 1, 1, 1], sendOn = 0, sendScale = 1, sendDown = 0, focus = 0, ctrlAlpha = 1, radius = 20, fill = T.bg2, textSize = 15 } = o;
  // surface
  if (fillA > 0) box(ctx, 0, 0, w, h, radius, { fill, shadow: { blur: 16, y: 4, color: `rgba(0,0,0,${0.45 * fillA})` }, alpha: fillA });
  // border, drawn on clockwise from the top-left corner
  if (draw > 0) {
    const per = 2 * (w + h) - 8 * radius + TAU * radius;
    ctx.save(); rr(ctx, 0.5, 0.5, w - 1, h - 1, radius - 0.5);
    ctx.strokeStyle = focus > 0 ? `rgba(255,255,255,${lerp(0.08, 0.16, focus)})` : T.border; ctx.lineWidth = 1;
    if (draw < 1) { ctx.setLineDash([per * draw, per]); ctx.strokeStyle = `rgba(255,255,255,${lerp(0.5, 0.08, E.inQuad(draw))})`; }
    ctx.stroke(); ctx.restore();
  }
  // text row
  if (text) txt(ctx, text, CMP.textX, CMP.textY, textSize, { ls: -0.01, alpha: textAlpha });
  else if (phAlpha > 0) txt(ctx, placeholder, CMP.textX, CMP.textY, textSize, { ls: -0.01, fill: T.t3, alpha: phAlpha });
  if (caret > 0) { const cx = caretX ?? (CMP.textX + (text ? tw(ctx, text, textSize, 400, SANS, -0.01) : 0)); ctx.save(); ctx.globalAlpha *= caret; ctx.fillStyle = T.t1; ctx.fillRect(cx + 0.5, CMP.textY - 14.5, 1.25, 19); ctx.restore(); }
  // controls
  const [pPlus, pPlug, pAuto, pSend] = parts;
  ctx.save(); ctx.globalAlpha *= ctrlAlpha;
  pop(ctx, CMP.plus[0], CMP.plus[1], pPlus, () => icon(ctx, 'plus', CMP.plus[0], CMP.plus[1], 16, T.t2, { alpha: clamp(pPlus * 2) }));
  pop(ctx, CMP.plug[0], CMP.plug[1], pPlug, () => icon(ctx, 'plug', CMP.plug[0], CMP.plug[1], 16, T.t2, { alpha: clamp(pPlug * 2) }));
  const aw = autoW(ctx);
  pop(ctx, CMP.autoX + aw / 2, CMP.autoY + 14, pAuto, () => autoPill(ctx, CMP.autoX, CMP.autoY, { alpha: clamp(pAuto * 2) }));
  pop(ctx, CMP.send[0], CMP.send[1], pSend * sendScale, () => sendButton(ctx, CMP.send[0], CMP.send[1], { on: sendOn, down: sendDown, alpha: clamp(pSend * 2) }));
  ctx.restore();
}
export const autoW = (ctx) => Math.round(8 + 14 + 5 + tw(ctx, 'Autonomous', 12.5, 500) + 10);
export function autoPill(ctx, x, y, { alpha = 1 } = {}) {
  const w = autoW(ctx);
  box(ctx, x, y, w, 28, 14, { stroke: T.border, alpha });
  icon(ctx, 'bolt', x + 8 + 7, y + 14, 14, T.t3, { alpha });
  txt(ctx, 'Autonomous', x + 8 + 14 + 5, y + 14 + 12.5 * 0.36, 12.5, { weight: 500, fill: T.t3, alpha });
}
/** .send: white disc, dark arrow; 30 % until there is something to send */
export function sendButton(ctx, cx, cy, { on = 1, down = 0, alpha = 1, r = 16 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha * lerp(0.3, 1, clamp(on));
  ctx.fillStyle = down > 0 ? '#D4D4D8' : '#FFFFFF'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  ctx.restore();
  icon(ctx, 'up', cx, cy, 16, T.inv, { alpha: alpha * lerp(0.55, 1, clamp(on)), lw: 1.6 });
}
/** the three starter chips, centred on cx; prog: per-chip 0..1 */
export function starters(ctx, cx, y, prog = [1, 1, 1]) {
  const ws = STARTERS.map((s) => chipW(ctx, s)); const total = ws.reduce((a, b) => a + b, 0) + 8 * (ws.length - 1);
  let x = cx - total / 2;
  STARTERS.forEach((s, i) => { const p = clamp(prog[i]); if (p > 0) { ctx.save(); ctx.translate(0, (1 - out(p)) * 8); chip(ctx, Math.round(x), y, s, { quiet: true, alpha: clamp(p * 1.6) }); ctx.restore(); } x += ws[i] + 8; });
}

// ---------- thread items ----------
/** .crit-note — tc chip, bold observation, grey evidence, lighter fix. returns height */
export function critNote(ctx, x, y, w, { tc, title, detail, fix, shot, alpha = 1, fixAlpha = 1, detailAlpha = 1, hot = 0 } = {}) {
  const h = 10 + 20 + (detail ? 18 : 0) + (fix ? 18 : 0) + 10;
  box(ctx, x, y, w, h, 8, { fill: T.bg2, stroke: hot > 0 ? `rgba(255,255,255,${lerp(0.08, 0.2, hot)})` : T.border, alpha, shadow: hot > 0 ? { blur: 18, y: 6, color: `rgba(0,0,0,${0.5 * hot})` } : null });
  const cw = tcChip(ctx, x + 12, y + 11, tc, { alpha });
  const tx = x + 12 + cw + 10; let ty = y + 10 + 14.5;
  txt(ctx, title, tx, ty, 13.5, { weight: 500, alpha });
  if (detail) { ty += 18; txt(ctx, detail, tx, ty, 12, { fill: T.t3, alpha: alpha * detailAlpha }); }
  if (fix) { ty += 18; txt(ctx, fix, tx, ty, 12, { fill: T.t2, alpha: alpha * fixAlpha }); }
  if (shot) txt(ctx, shot, x + w - 12, y + 10 + 13, 10, { family: MONO, fill: T.t3, align: 'right', alpha });
  return h;
}
/** .ver-card */
export function verCard(ctx, x, y, w, { v = 'v2', note = '', meta = '', viewing = true, alpha = 1, thumb } = {}) {
  box(ctx, x, y, w, 64, 12, { fill: T.bg2, stroke: viewing ? 'rgba(124,108,255,0.6)' : T.border, alpha });
  ctx.save(); ctx.globalAlpha *= alpha; rr(ctx, x + 8, y + 8, 27, 48, 5); ctx.fillStyle = T.bg3; ctx.fill();
  if (thumb) { ctx.save(); rr(ctx, x + 8, y + 8, 27, 48, 5); ctx.clip(); ctx.translate(x + 8, y + 8); thumb(27, 48); ctx.restore(); }
  ctx.restore();
  const tx = x + 8 + 27 + 12;
  txt(ctx, v, tx, y + 29, 14, { weight: 600, alpha });
  txt(ctx, ' — ' + note, tx + tw(ctx, v, 14, 600), y + 29, 14, { fill: T.t2, alpha });
  txt(ctx, meta, tx, y + 46, 11.5, { family: MONO, fill: T.t3, alpha });
  if (viewing) { const gw = tw(ctx, 'Viewing', 11, 500) + 16; tag(ctx, x + w - 14 - gw, y + 22, 'Viewing', { alpha }); }
}
/** a .step row: glyph (spinner or check), ROLE, text */
export function stepRow(ctx, x, y, t, { roleName, text, done = 0, alpha = 1, textFill = T.t2 } = {}) {
  if (done < 1) spinner(ctx, x + 8, y + 16, 14, t, { alpha: alpha * (1 - done) });
  if (done > 0) pop(ctx, x + 8, y + 16, spring(done), () => icon(ctx, 'check', x + 8, y + 16, 16, T.t3, { alpha }));
  role(ctx, x + 24, y + 20, roleName, { alpha });
  txt(ctx, text, x + 24 + 64, y + 20.5, 13.5, { weight: 500, fill: textFill, alpha });
}

// ---------- right panel ----------
/** .seg — options with one "on"; onPos may be fractional while the pill slides. returns width */
export function segControl(ctx, x, y, opts, onPos, { alpha = 1 } = {}) {
  const ws = opts.map((o) => Math.round(tw(ctx, o, 12, 600) + 20)); const total = ws.reduce((a, b) => a + b, 0) + (opts.length - 1) + 4;
  box(ctx, x, y, total, 28, 8, { fill: T.bg3, alpha });
  const xs = []; let cx = x + 2; ws.forEach((w) => { xs.push(cx); cx += w + 1; });
  const i0 = Math.floor(clamp(onPos, 0, opts.length - 1)), i1 = Math.min(opts.length - 1, i0 + 1), f = clamp(onPos - i0);
  box(ctx, lerp(xs[i0], xs[i1], f), y + 2, lerp(ws[i0], ws[i1], f), 24, 6, { fill: T.bg4, alpha });
  opts.forEach((o, i) => { const on = 1 - clamp(Math.abs(onPos - i)); txt(ctx, o, xs[i] + 10, y + 14 + 12 * 0.36, 12, { weight: 600, fill: on > 0.5 ? T.t1 : T.t2, alpha }); });
  return total;
}
/** .big-play */
export function bigPlay(ctx, cx, cy, { alpha = 1, r = 28 } = {}) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = 'rgba(9,9,11,0.55)'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.restore();
  icon(ctx, 'play', cx + 1.5, cy, 18, '#FFFFFF', { alpha });
}
export const fmtTc = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s * 10) % 10)}`;

/**
 * The timeline (.tl): ruler, one track of shot blocks, and (for the film) a waveform lane under it.
 * Origin top-left, width w. o.clips: [{ a, b, tag, paint(ctx, w, h), land (0..1+), changed }] with a/b in beats.
 */
export function timeline(ctx, w, o) {
  const { beats = 16, clips = [], trackH = 48, waveH = 0, waveA = 1, rulerA = 1, rulerSize = 9, tagSize = 10, playhead = null, range = null, rerender = null, filmA = 0.38, grid = 0, kicks = [], t = 0, dur = 8, bed = 1 } = o;
  const bw = w / beats; const y0 = 18;
  // ruler: a tick per half second, a label every two seconds
  if (rulerA > 0) {
    ctx.save(); ctx.globalAlpha *= rulerA;
    for (let s = 0; s <= dur * 2; s++) { const x = (s / (dur * 2)) * w; const major = s % 4 === 0; ctx.fillStyle = major ? T.t3 : T.borderStrong; ctx.fillRect(Math.min(w - 1, x), y0 - 2 - (major ? 5 : 3), 1, major ? 5 : 3); if (major && s < dur * 2) txt(ctx, `0:0${s / 2}`, x + 3, y0 - 7, rulerSize, { family: MONO, fill: T.t3 }); }
    ctx.restore();
  }
  // beat grid behind everything
  if (grid > 0) { ctx.save(); ctx.globalAlpha *= grid; for (let b = 0; b <= beats; b++) { const x = Math.min(w - 0.5, b * bw); ctx.fillStyle = b % 2 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.05)'; ctx.fillRect(x - 0.25, y0, 0.6, trackH + (waveH > 0 ? 8 + waveH : 0)); } ctx.restore(); }
  // track bed
  box(ctx, 0, y0, w, trackH, 6, { fill: 'rgba(255,255,255,0.025)', alpha: bed });
  // blocks
  for (const c of clips) {
    const land = c.land ?? 1; if (land <= 0) continue;
    const x = c.a * bw + 1, bwid = (c.b - c.a) * bw - 2;
    ctx.save();
    const s = clamp(land); const dy = (1 - spring(s)) * -trackH * 0.9; const sq = 1 - 0.1 * E.bump(seg(land, 0.32, 0.75));
    ctx.translate(x + (1 - out(s)) * bw * 0.22, y0 + dy + trackH * (1 - sq)); ctx.scale(1, sq); ctx.globalAlpha *= clamp(s * 5);
    rr(ctx, 0, 0, bwid, trackH, 6); ctx.fillStyle = T.bg3; ctx.fill();
    if (c.paint) { ctx.save(); rr(ctx, 0, 0, bwid, trackH, 6); ctx.clip(); ctx.globalAlpha *= c.filmA ?? filmA; c.paint(ctx, bwid, trackH); ctx.restore(); }
    if (c.stripe) { ctx.save(); rr(ctx, 0, 0, bwid, trackH, 6); ctx.clip(); ctx.fillStyle = c.stripe; ctx.fillRect(0, 0, bwid, 2); ctx.restore(); }
    if (c.changed > 0) { ctx.save(); rr(ctx, 0, 0, bwid, trackH, 6); ctx.clip(); ctx.fillStyle = T.accent; ctx.globalAlpha *= c.changed; ctx.fillRect(0, trackH - 2, bwid, 2); ctx.restore(); }
    if (c.tag) { ctx.save(); setShadow(ctx, { blur: 2, y: 1, color: 'rgba(0,0,0,0.8)' }); txt(ctx, c.tag, 6 * (tagSize / 10), 7 * (tagSize / 10) + tagSize * 0.9, tagSize, { family: MONO, fill: T.t1 }); ctx.restore(); }
    ctx.restore();
  }
  // re-render stripes over a block (.tl-rerender)
  if (rerender && rerender.a > 0) {
    const x = rerender.from * bw + 1, ww = (rerender.to - rerender.from) * bw - 2;
    ctx.save(); ctx.globalAlpha *= rerender.a; rr(ctx, x, y0, ww, trackH, 6); ctx.clip();
    ctx.fillStyle = 'rgba(9,9,11,0.45)'; ctx.fillRect(x, y0, ww, trackH);
    ctx.strokeStyle = 'rgba(124,108,255,0.5)'; ctx.lineWidth = 4; const off = ((t / 0.8) * 11.3) % 11.3;
    ctx.beginPath(); for (let k = -trackH; k < ww + trackH; k += 11.3) { ctx.moveTo(x + k + off, y0 + trackH + 4); ctx.lineTo(x + k + off + trackH + 8, y0 - 4); } ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.globalAlpha *= rerender.a; rr(ctx, x + 0.75, y0 + 0.75, ww - 1.5, trackH - 1.5, 5.5); ctx.strokeStyle = 'rgba(124,108,255,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  }
  // selected range (.tl-range) with handles
  if (range && range.a > 0) {
    const xa = range.from * bw, xb = lerp(range.from, range.to, clamp(range.grow ?? 1)) * bw;
    ctx.save(); ctx.globalAlpha *= range.a;
    box(ctx, xa, y0, Math.max(2, xb - xa), trackH, 6, { fill: T.accentSoft, stroke: T.accent, lw: 1.5 });
    for (const hx of [xa - 6, xb - 4]) { box(ctx, hx, y0 + trackH / 2 - 12, 10, 24, 3, { fill: T.accent }); box(ctx, hx + 4, y0 + trackH / 2 - 5, 2, 10, 1, { fill: 'rgba(255,255,255,0.8)' }); }
    if (range.label && (range.grow ?? 1) > 0.9) txt(ctx, range.label, xb - 10, y0 + trackH - 7, 11, { family: MONO, fill: T.accentText, align: 'right' });
    ctx.restore();
  }
  // waveform lane: the track's own audio, kicks on the beat lines
  if (waveH > 0 && waveA > 0) {
    const wy = y0 + trackH + 8; ctx.save(); ctx.globalAlpha *= waveA;
    const N = Math.round(beats * 12); const R = rng(41); const mid = wy + waveH / 2;
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) * (w / N); const ph = (i % 12) / 12; const noise = R.range(0.12, 0.34);
      const kick = Math.exp(-ph * 7.5) * ((Math.floor(i / 12) % 2) ? 0.62 : 0.95); const off = ph >= 0.5 ? Math.exp(-(ph - 0.5) * 12) * 0.34 : 0;
      const a = clamp(noise + kick + off, 0, 1); const hh = Math.max(1, a * waveH * 0.5);
      const pulse = kicks.length ? Math.max(0, ...kicks.map((k) => (Math.floor(i / 12) === k.beat ? k.a * Math.exp(-ph * 4) : 0))) : 0;
      const played = playhead != null && x <= playhead * bw;
      ctx.fillStyle = pulse > 0.02 ? `rgba(237,237,239,${lerp(0.3, 0.95, pulse)})` : played ? 'rgba(237,237,239,0.42)' : 'rgba(237,237,239,0.2)';
      ctx.fillRect(x - w / N * 0.3, mid - hh, w / N * 0.6, hh * 2);
    }
    ctx.restore();
  }
  // playhead
  if (playhead != null) {
    const x = clamp(playhead, 0, beats) * bw; const bottom = y0 + trackH + (waveH > 0 ? 8 + waveH * waveA : 0);
    ctx.fillStyle = T.t1; ctx.fillRect(x - 0.5, y0 - 5, 1, bottom - y0 + 5); ctx.beginPath(); ctx.arc(x, y0 - 6, 4, 0, TAU); ctx.fill();
  }
}

// ---------- film edge: sprocket holes, edge print, the counter ----------
export const BAND = 72;
/**
 * Black film edges top and bottom. g: 0 off-frame .. 1 fully in. shift: px the perforations have advanced.
 * holes: what shows through the perforations.
 */
export function filmBands(ctx, W, H, g, { holes = '#1A1A1E', shift = 0, line = 'rgba(255,255,255,0.06)', printTop = null, printBottom = null, printA = 1 } = {}) {
  if (g <= 0) return;
  const off = (1 - g) * (BAND + 4); const pitch = 80, hw = 44, hh = 24;
  for (const top of [true, false]) {
    ctx.save(); ctx.translate(0, top ? -off : off);
    const y = top ? 0 : H - BAND;
    ctx.fillStyle = T.film; ctx.fillRect(-4, top ? y - 4 : y, W + 8, BAND + 4);
    ctx.fillStyle = line; ctx.fillRect(0, top ? BAND - 1 : y, W, 1);
    const hy = top ? 12 : H - 12 - hh; ctx.fillStyle = holes;
    const s = ((shift % pitch) + pitch) % pitch;
    for (let x = -pitch + 18 - s; x < W + pitch; x += pitch) { rr(ctx, x, hy, hw, hh, 6); ctx.fill(); }
    const print = top ? printTop : printBottom;
    if (print) for (const p of print) txt(ctx, p.text, p.x, top ? 59 : H - BAND + 27, 19, { family: MONOB, fill: T.edge, ls: 0.1, align: p.align || 'left', alpha: (p.alpha ?? 1) * printA * 0.92 });
    ctx.restore();
  }
}
/** CUT36 ▸ 07 — the frame number rolls up on each beat. bt: seconds since this beat began. */
export function counter(ctx, n, bt, { x = 64, y = 1035, color = T.edge, alpha = 1, prev = n - 1 } = {}) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha * 0.95;
  const size = 19; const lead = 'CUT36'; txt(ctx, lead, x, y, size, { family: MONOB, fill: color, ls: 0.1 });
  let cx = x + tw(ctx, lead, size, 400, MONOB, 0.1) + 15;
  // the arrow kicks on the beat
  const k = 1 + 0.35 * (1 - out(seg(bt, 0, 0.18))); ctx.fillStyle = color;
  ctx.save(); ctx.translate(cx + 5, y - 6.5); ctx.scale(k, k); ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(6, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore();
  cx += 22;
  const p = out(seg(bt, 0, 0.14)); const a = String(n).padStart(2, '0'), b = String(Math.max(0, prev)).padStart(2, '0');
  const dw = tw(ctx, '0', size, 400, MONOB, 0.1) + size * 0.1;
  ctx.save(); ctx.beginPath(); ctx.rect(cx - 2, y - 17, dw * 2 + 6, 22); ctx.clip();
  for (let i = 0; i < 2; i++) {
    const same = a[i] === b[i];
    if (same || p >= 1) txt(ctx, a[i], cx + i * dw, y, size, { family: MONOB, fill: color });
    else { txt(ctx, b[i], cx + i * dw, y - p * 22, size, { family: MONOB, fill: color }); txt(ctx, a[i], cx + i * dw, y + (1 - p) * 22, size, { family: MONOB, fill: color }); }
  }
  ctx.restore(); ctx.restore();
}

// ---------- headline: grey statement, white key words, each word rising from behind the baseline ----------
/** words: [[text, emphasised]] ; t0: when the first word starts ; tOut: when the line wipes up and away */
export function headline(ctx, words, x, y, t, t0, { size = 62, tOut = 1e9, stagger = 0.055, dur = 0.34, weight = 600, ls = -0.028, dim = T.t2, bright = T.t1, align = 'left' } = {}) {
  if (t < t0 || t > tOut + 0.2) return 0;
  ctx.save(); setFont(ctx, size, weight, SANS, ls); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const space = size * 0.235; const ws = words.map(([w]) => ctx.measureText(w).width - ls * size);
  const total = ws.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  let cx = align === 'center' ? x - total / 2 : x;
  ctx.beginPath(); ctx.rect(cx - 20, y - size * 1.02, total + 60, size * 1.3); ctx.clip();
  const po = E.inCubic(seg(t, tOut, tOut + 0.16)); const baseA = ctx.globalAlpha;
  words.forEach(([w, em], i) => {
    const p = out(seg(t, t0 + i * stagger, t0 + i * stagger + dur));
    if (p > 0) { ctx.globalAlpha = baseA * clamp(p * 3) * (1 - po); ctx.fillStyle = em ? bright : dim; ctx.fillText(w, cx, y + (1 - p) * size * 1.05 - po * size * 1.1); }
    cx += ws[i] + space;
  });
  ctx.restore();
  return total;
}
