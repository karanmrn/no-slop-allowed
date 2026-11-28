// Canvas film — a whole motion-graphics film as ONE continuous world with a moving camera.
// Every script beat is a section laid out on a large canvas; the camera glides, pushes in and turns
// from one to the next, so there are no joins to hide. Each shot of the film renders a time window
// of the same world, which makes consecutive shots frame-continuous across a straight cut.
// The film plan comes from server/playbook.js (content only); everything drawn here is fixed code.
import { useBrand, displayStyle, deviceFrame, ending, lum, contrast, mix } from '../runtime/brandkit.js';

export const meta = {
  label: 'Canvas film',
  description: 'Internal: one continuous motion-graphics film (built by server/playbook.js). Each shot renders a window of it. Not for hand-authoring.',
  bestFor: [],
  alpha: false,
  internal: true,
  props: {
    film: { type: 'object', default: null, description: 'film plan from server/playbook.js canvasShots()' },
    window: { type: 'number[]', default: [0, 3], description: '[start, duration] of this shot inside the film, seconds' },
  },
};

const FIELDS = {
  editorial: { statement: ['paper', 'ink', 'paper', 'tint'], strike: ['paper'], screen: ['tint'], list: ['paper'], product: ['tint'], stat: ['accent'], end: ['paper'] },
  poster: { statement: ['ink', 'accent', 'ink', 'paper'], strike: ['ink'], screen: ['ink'], list: ['paper'], product: ['accent'], stat: ['accent'], end: ['ink'] },
  blueprint: { statement: ['night'], strike: ['night'], screen: ['night'], list: ['night'], product: ['night'], stat: ['night'], end: ['night'] },
};
const MOVES = {
  editorial: ['down', 'in', 'right', 'down', 'in', 'down', 'right', 'down', 'in'],
  poster: ['right', 'turn', 'down', 'in', 'right', 'turn', 'down', 'right', 'in'],
  blueprint: ['in', 'right', 'down', 'in', 'right', 'down', 'in', 'right', 'down'],
};
const MOVE_T = { editorial: 0.95, poster: 0.62, blueprint: 0.8 };

export default async function build(ctx) {
  const { root, props, gsap, h, W, H, duration, onFrame } = ctx;
  const film = props.film || {}; const start = Number((props.window || [0])[0]) || 0;
  const look = FIELDS[film.look] ? film.look : 'editorial';
  const B = await useBrand(ctx, film.brand, { look });
  const dsp = displayStyle(B, look);
  const secs = (film.sections || []).filter((s) => s && s.play);
  if (!secs.length) return;
  const M = gsap.timeline({ paused: true, defaults: { ease: 'c36.out', duration: 0.6 } });
  const X = 84, TOP = 220, BOT = 420;

  // ---------- stage, world, decoration
  const stage = h.el('div', { style: { position: 'absolute', inset: '0', overflow: 'hidden', fontFamily: B.body } });
  const world = h.el('div', { parent: stage, style: { position: 'absolute', left: '0', top: '0', width: '0', height: '0', transformOrigin: '0 0' } });
  const deco = h.el('div', { parent: world, style: { position: 'absolute', left: '-30000px', top: '-30000px', width: '60000px', height: '60000px', pointerEvents: 'none' } });
  if (look === 'blueprint') Object.assign(deco.style, { backgroundImage: 'linear-gradient(rgba(255,255,255,.055) 1.5px, transparent 1.5px), linear-gradient(90deg, rgba(255,255,255,.055) 1.5px, transparent 1.5px)', backgroundSize: '120px 120px' });
  h.el('div', { parent: stage, html: '<svg width="0" height="0" style="position:absolute"><filter id="cf-edge" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feGaussianBlur stdDeviation="1.1"/><feConvolveMatrix order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true"/><feComponentTransfer><feFuncR type="linear" slope="5" intercept="-0.06"/><feFuncG type="linear" slope="5" intercept="-0.06"/><feFuncB type="linear" slope="5" intercept="-0.06"/></feComponentTransfer></filter></svg>' });

  // ---------- where every section sits, and the field (colours) it is set on
  const count = {}; const fields = secs.map((s) => { const list = (FIELDS[look][s.play] || FIELDS[look].statement); const k = count[s.play] = (count[s.play] || 0) + 1; return B.field(s.field || list[(k - 1) % list.length]); });
  const place = [{ cx: 0, cy: 0, r: 0, s: 1 }]; const moves = [null]; let turn = 1;
  for (let i = 1; i < secs.length; i++) {
    const c = place[i - 1]; let m = secs[i].move || MOVES[look][(i - 1) % MOVES[look].length];
    if (secs[i].play === 'end' && m === 'turn') m = 'down';
    const rad = (c.r * Math.PI) / 180; const ux = [Math.cos(rad), Math.sin(rad)], uy = [-Math.sin(rad), Math.cos(rad)];
    let n;
    if (m === 'in' && c.s < 0.14) m = 'out';
    if (m === 'down') n = { cx: c.cx + uy[0] * H * c.s * 1.1, cy: c.cy + uy[1] * H * c.s * 1.1, r: c.r, s: c.s };
    else if (m === 'right') n = { cx: c.cx + ux[0] * W * c.s * 1.14, cy: c.cy + ux[1] * W * c.s * 1.14, r: c.r, s: c.s };
    else if (m === 'turn') { const d = (W / 2 + H / 2) * c.s * 1.04; n = { cx: c.cx + ux[0] * d, cy: c.cy + ux[1] * d, r: c.r + 90 * turn, s: c.s }; turn = -turn; }
    else if (m === 'out') { const s2 = Math.min(1, c.s / 0.3); n = { cx: c.cx - (ux[0] * W * 0.17 - uy[0] * H * 0.1) * s2, cy: c.cy - (ux[1] * W * 0.17 - uy[1] * H * 0.1) * s2, r: c.r, s: s2 }; }
    else { const ox = W * 0.17 * c.s, oy = -H * 0.1 * c.s; n = { cx: c.cx + ux[0] * ox + uy[0] * oy, cy: c.cy + ux[1] * ox + uy[1] * oy, r: c.r, s: c.s * 0.3 }; }
    place.push(n); moves.push(m);
  }
  const mvT = MOVE_T[look]; const ease = gsap.parseEase(look === 'poster' ? 'power4.inOut' : 'expo.inOut');
  const mvStart = secs.map((s, i) => (i === 0 ? -10 : Math.max(0, s.start - mvT * 0.42)));
  const total = secs[secs.length - 1].start + secs[secs.length - 1].dur;

  // ---------- plays
  const mask = (parent, style = {}) => h.el('span', { parent, style: { display: 'block', overflow: 'hidden', padding: '0.12em 0.06em 0.2em', margin: '-0.12em -0.06em -0.2em', ...style } });
  const parse = (text) => { const out = []; let em = false; for (const raw of String(text || '').replace(/\s*\/\s*/g, ' \n ').split(/[ \t]+/)) { if (raw === '\n') { out.push({ br: true }); continue; } let w = raw; if (!w) continue; let e = em; if (w.startsWith('*')) { e = true; em = true; w = w.slice(1); } if (w.endsWith('*') || /\*[.,!?;:]?$/.test(w)) { em = false; w = w.replace(/\*/g, ''); } w = w.replace(/\*/g, ''); if (w) out.push({ w, em: e }); } return out; };
  const toLines = (text, tight) => {
    const toks = parse(text);
    if (toks.some((t) => t.br)) {
      const lines = [[]]; for (const t of toks) { if (t.br) lines.push([]); else lines[lines.length - 1].push(t); }
      const lim = tight ? 10 : 15; const out = [];
      for (const l of lines.filter((x) => x.length)) { const n = l.reduce((a, t) => a + t.w.length + 1, 0); if (n <= lim || l.length < 2) { out.push(l); continue; } const parts = Math.ceil(n / lim); const target = n / parts; let cur = 0; out.push([]); for (const t of l) { const k = t.w.length + 1; if (cur > 0 && cur + k / 2 > target) { out.push([]); cur = 0; } out[out.length - 1].push(t); cur += k; } }
      return out.slice(0, 5);
    }
    const len = toks.reduce((n, t) => n + t.w.length + 1, 0); const n = tight ? (len <= 8 ? 1 : len <= 17 ? 2 : len <= 28 ? 3 : 4) : (len <= 11 ? 1 : len <= 24 ? 2 : len <= 38 ? 3 : 4);
    const target = len / n; const lines = [[]]; let cur = 0;
    for (const t of toks) { const l = t.w.length + 1; if (cur > 0 && cur + l / 2 > target && lines.length < n) { lines.push([]); cur = 0; } lines[lines.length - 1].push(t); cur += l; }
    return lines.filter((l) => l.length);
  };
  /** Lines of display type inside `parent`. Returns { block, rows, bars }. */
  const type = (parent, text, F, { maxW = W - X * 2, maxH = 900, max = 236, min = 60, mode = look === 'poster' ? 'block' : 'color', justify = look === 'poster', align = 'left', style = {} } = {}) => {
    const block = h.el('div', { parent, style: { ...dsp, color: F.fg, textAlign: align, transformOrigin: align === 'center' ? '50% 50%' : '0 50%', ...style } });
    const colorOk = contrast(F.accent, F.bg) >= 2.4; const bars = []; const rows = [];
    let lines = toLines(text, look === 'poster');
    const toks = parse(text).filter((t) => !t.br); const cw = /Anton|Bebas/.test(dsp.fontFamily) ? 0.43 : 0.56;
    // statements set flush left are broken into short lines so the type is big enough to own the frame
    if (!justify && max >= 200 && toks.length >= 3) {
      const splitN = (n) => { const len = toks.reduce((a, t) => a + t.w.length + 1, 0); const target = len / n; const out = [[]]; let cur = 0; for (const t of toks) { const k = t.w.length + 1; if (cur > 0 && cur + k / 2 > target && out.length < n) { out.push([]); cur = 0; } out[out.length - 1].push(t); cur += k; } return out.filter((l) => l.length); };
      for (let n = 1; n <= Math.min(4, toks.length); n++) { const cand = splitN(n); const widest = Math.max(...cand.map((l) => l.reduce((x, t) => x + t.w.length + 1, -1))); const px = Math.min(max, maxW / (cw * Math.max(2, widest))); if (px * 1.08 * cand.length > maxH) break; lines = cand; if (px >= max * 0.78) break; }
    }
    if (justify) {
      const split = (n) => { const len = toks.reduce((a, t) => a + t.w.length + 1, 0); const target = len / n; const out = [[]]; let cur = 0; for (const t of toks) { const k = t.w.length + 1; if (cur > 0 && cur + k / 2 > target && out.length < n) { out.push([]); cur = 0; } out[out.length - 1].push(t); cur += k; } return out.filter((l) => l.length); };
      for (let n = Math.min(5, toks.length); n >= 1; n--) { const cand = split(n); const hsum = cand.reduce((a, l) => a + Math.min(max * 1.5, maxW / (cw * Math.max(2, l.reduce((x, t) => x + t.w.length + 1, -1)))) * 0.96, 0); lines = cand; if (hsum <= maxH) break; }
    }
    for (const words of lines) {
      const m = mask(block); const row = h.el('span', { parent: m, style: { display: 'inline-block', whiteSpace: 'nowrap' } });
      words.forEach((t, i) => {
        const sp = h.el('span', { parent: row, text: t.w, style: { display: 'inline-block', position: 'relative', isolation: 'isolate', marginRight: i < words.length - 1 ? '0.24em' : '0' } });
        if (!t.em) return;
        if (mode === 'color' && colorOk) { sp.style.color = F.accent; const u = h.el('i', { parent: sp, style: { position: 'absolute', left: '0', right: '0', bottom: '-0.02em', height: '0.06em', background: F.accent, transformOrigin: '0 50%', borderRadius: '99px' } }); bars.push(u); }
        else { sp.style.color = F.onAccent; sp.style.padding = '0 0.14em'; sp.style.margin = `0 ${i < words.length - 1 ? '0.14em' : '-0.14em'} 0 -0.14em`; const bg = h.el('i', { parent: sp, style: { position: 'absolute', left: '0', right: '0', top: '-0.05em', bottom: '-0.12em', background: F.accent, zIndex: '-1', transformOrigin: '0 50%' } }); bars.push(bg); }
      });
      rows.push(row);
    }
    if (justify && rows.length > 1) {
      // poster: every line is set to the full measure, so the block is a wall of type
      let hsum = 0; for (const r of rows) { const px = h.fit(r, maxW, 9999, { min, max: max * 1.5 }); hsum += px * 0.98; }
      if (hsum > maxH) { const k = maxH / hsum; for (const r of rows) r.style.fontSize = Math.floor(parseFloat(r.style.fontSize) * k) + 'px'; }
    } else h.fit(block, maxW, maxH, { min, max });
    return { block, rows, bars };
  };
  const revealType = (ty, t, { stagger = 0.09, d = 0.75 } = {}) => { ty.rows.forEach((r, i) => M.from(r, { yPercent: 122, duration: d, ease: 'c36.out' }, t + i * stagger)); ty.bars.forEach((b, i) => M.from(b, { scaleX: 0, duration: 0.5, ease: 'c36.snap' }, t + 0.34 + i * 0.1)); };
  const kicker = (parent, s, F, i) => { const txt = [look === 'blueprint' ? `FIG. ${String(i + 1).padStart(2, '0')}` : String(i + 1).padStart(2, '0'), String(s.kicker || '').trim().toUpperCase()].filter(Boolean).join('  —  '); const k = h.el('div', { parent, style: { display: 'flex', alignItems: 'center', gap: '22px', marginBottom: '46px', font: `500 30px/1 ${B.mono}`, letterSpacing: '0.18em', color: F.muted, whiteSpace: 'nowrap' } }); h.el('i', { parent: k, style: { width: '56px', height: '3px', background: F.accent, display: 'block' } }); h.el('span', { parent: k, text: txt }); return k; };
  const column = (sec, justify = 'center') => h.el('div', { parent: sec, style: { position: 'absolute', left: `${X}px`, right: `${X}px`, top: `${TOP}px`, bottom: `${BOT}px`, display: 'flex', flexDirection: 'column', justifyContent: justify, alignItems: 'flex-start' } });
  const picture = (parent, s, F, { w, hgt }) => {
    const img = h.el('img', { parent, attrs: { src: h.asset(s.asset) }, style: s.cutout
      ? { width: `${w}px`, height: `${hgt}px`, objectFit: 'contain', filter: 'drop-shadow(0 50px 60px rgba(0,0,0,.3))' }
      : { width: `${w}px`, height: `${hgt}px`, objectFit: 'cover', borderRadius: look === 'blueprint' ? '0' : '44px', boxShadow: look === 'blueprint' ? 'none' : '0 70px 120px -50px rgba(0,0,0,.5), 0 0 0 1px rgba(0,0,0,.06)' } });
    if (look === 'blueprint') { img.style.filter = 'url(#cf-edge)'; img.style.mixBlendMode = 'screen'; }
    return img;
  };

  const PLAY = {
    statement(sec, s, F, t, D, i) {
      const col = column(sec); const k = s.kicker || look !== 'poster' ? kicker(col, s, F, i) : null;
      const ty = type(col, s.text, F, { maxH: look === 'poster' ? 1180 : 1040, max: look === 'poster' ? 300 : 236 });
      if (k) M.from(k, { autoAlpha: 0, x: -24, duration: 0.5 }, t);
      revealType(ty, t + 0.06);
      M.fromTo(ty.block, { scale: 1 }, { scale: 1.035, duration: D + 0.6, ease: 'none' }, t);
    },
    strike(sec, s, F, t, D, i) {
      const col = column(sec); const k = kicker(col, s, F, i);
      const old = type(col, s.text, F, { maxH: 430, max: 150, mode: 'color', justify: false });
      const lines = old.rows.map((r) => h.el('i', { parent: r, style: { position: 'absolute', left: '-2%', right: '-2%', top: '50%', height: '0.085em', marginTop: '-0.02em', background: F.accent, transformOrigin: '0 50%', borderRadius: '99px' } }));
      old.rows.forEach((r) => { r.style.position = 'relative'; });
      const next = type(col, s.to || '', F, { maxH: 560, max: 230, style: { marginTop: '70px' } });
      const tStrike = t + Math.max(0.75, Math.min(1.5, D * 0.28)), tNew = t + Math.max(1.1, Math.min(2.2, D * 0.42));
      M.from(k, { autoAlpha: 0, x: -24, duration: 0.5 }, t);
      revealType(old, t + 0.06);
      lines.forEach((l, j) => M.from(l, { scaleX: 0, duration: 0.42, ease: 'c36.snap' }, tStrike + j * 0.1));
      M.to(old.block, { opacity: 0.36, duration: 0.5 }, tStrike + 0.25);
      revealType(next, tNew);
    },
    screen(sec, s, F, t, D) {
      const portrait = (s.ar || 1.7) > 1.15; const focus = Array.isArray(s.focus) ? s.focus : [0.5, 0.25];
      const head = h.el('div', { parent: sec, style: { position: 'absolute', left: `${X}px`, right: `${X}px`, top: `${TOP + 16}px`, height: '250px', display: 'flex', alignItems: 'center' } });
      const ty = type(head, s.text, F, { maxH: 250, max: 150, min: 60, justify: false });
      const hold = h.el('div', { parent: sec, style: { position: 'absolute', left: portrait ? '0' : `${X}px`, right: portrait ? '0' : 'auto', top: portrait ? '530px' : '560px', display: 'flex', justifyContent: portrait ? 'center' : 'flex-start', perspective: '1900px' } });
      const pw = 720, innerW = pw - pw * 0.044; const ph = Math.round(Math.min(1330, innerW * (s.ar || 1.777) + pw * 0.044 + pw * 0.1));
      const ww = 1560, wh = Math.round(Math.min(1040, Math.max(700, ww * (s.ar || 0.625) + 58)));
      const dev = deviceFrame(h, hold, s.asset, portrait ? { kind: 'phone', width: pw, height: ph, field: F, focus } : { kind: 'window', width: ww, height: wh, field: F, focus });
      if (look === 'blueprint') { dev.img.style.filter = 'grayscale(1) contrast(1.15)'; }
      revealType(ty, t + 0.04);
      M.from(dev.frame, { autoAlpha: 0, y: 170, rotateX: 13, duration: 0.95, ease: 'c36.out' }, t + 0.16);
      M.fromTo(dev.img, { scale: 1 }, { scale: 1.1, duration: D + 0.6, ease: 'none' }, t);
      if (s.callout) {
        const fw = portrait ? pw : ww, fh = portrait ? ph : wh;
        const seen = portrait ? fw : W - X - 40; // a window bleeds off the right edge: point only at what is in frame
        const px = Math.max(70, Math.min(seen - 70, focus[0] * fw)), py = Math.max(130, Math.min(fh - 190, focus[1] * fh));
        const ring = h.el('i', { parent: dev.frame, style: { position: 'absolute', left: `${px - 46}px`, top: `${py - 46}px`, width: '92px', height: '92px', borderRadius: '50%', border: `6px solid ${F.accent}`, boxSizing: 'border-box', zIndex: '4' } });
        const right = px < seen * 0.5;
        const tag = h.el('div', { parent: dev.frame, text: String(s.callout).slice(0, 34), style: { position: 'absolute', [right ? 'left' : 'right']: `${right ? Math.max(16, px - 30) : Math.max(16 + (fw - seen), fw - px - 30)}px`, top: `${py + 64}px`, padding: '20px 30px', borderRadius: '18px', background: F.accent, color: F.onAccent, font: `600 40px/1.1 ${B.body}`, letterSpacing: '-0.01em', whiteSpace: 'nowrap', boxShadow: '0 24px 50px -18px rgba(0,0,0,.5)', zIndex: '5', transformOrigin: right ? '10% 0' : '90% 0' } });
        const tc = t + Math.max(0.95, Math.min(1.7, D * 0.36));
        M.fromTo(ring, { autoAlpha: 0, scale: 0.3 }, { autoAlpha: 1, scale: 1, duration: 0.45, ease: 'back.out(2)' }, tc);
        M.from(tag, { autoAlpha: 0, scale: 0.6, y: -14, duration: 0.45, ease: 'back.out(1.7)' }, tc + 0.14);
      }
    },
    list(sec, s, F, t, D, i) {
      const col = column(sec);
      const k = kicker(col, s, F, i); const ty = type(col, s.text, F, { maxH: 320, max: 150, min: 60, justify: false });
      const items = (s.items || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 3);
      const rows = h.el('div', { parent: col, style: { width: '100%', marginTop: '64px' } });
      const step = Math.max(0.28, Math.min(0.9, (D - 1.5) / Math.max(1, items.length)));
      M.from(k, { autoAlpha: 0, x: -24, duration: 0.5 }, t); revealType(ty, t + 0.06);
      items.forEach((txt, j) => {
        const row = h.el('div', { parent: rows, style: { display: 'flex', alignItems: 'center', gap: '40px', padding: '50px 0', borderTop: `2px solid ${F.line}` } });
        const ic = h.el('div', { parent: row, style: { width: '104px', height: '104px', borderRadius: look === 'blueprint' ? '0' : '50%', background: look === 'blueprint' ? 'transparent' : F.accent, border: look === 'blueprint' ? `2px solid ${F.accent}` : '0', color: look === 'blueprint' ? F.accent : F.onAccent, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', boxSizing: 'border-box' } });
        ic.innerHTML = '<svg width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L19.5 7"/></svg>';
        h.el('div', { parent: row, text: txt, style: { font: `600 66px/1.12 ${B.body}`, letterSpacing: '-0.02em', color: F.fg, textWrap: 'balance' } });
        const at = t + 0.5 + j * step;
        M.from(row, { autoAlpha: 0, x: -56, duration: 0.6 }, at); M.from(ic, { scale: 0.4, duration: 0.5, ease: 'back.out(2)' }, at + 0.05);
      });
    },
    product(sec, s, F, t, D) {
      const wordBox = h.el('div', { parent: sec, style: { position: 'absolute', left: '44px', right: '44px', top: `${TOP + 10}px`, height: '420px', display: 'flex', alignItems: 'center', justifyContent: 'center' } });
      const mover = h.el('div', { parent: wordBox });
      const ty = type(mover, s.text, F, { maxW: W - 88, maxH: 410, max: 420, min: 90, justify: false, align: 'center', mode: 'color', style: look === 'editorial' ? {} : { fontFamily: B.poster.family, fontWeight: String(B.poster.weight), textTransform: 'uppercase', letterSpacing: '0em', lineHeight: '0.9' } });
      const hold = h.el('div', { parent: sec, style: { position: 'absolute', left: '0', right: '0', top: s.cutout ? '560px' : '676px', display: 'flex', justifyContent: 'center' } });
      const card = h.el('div', { parent: hold, style: { position: 'relative', overflow: s.cutout || look === 'blueprint' ? 'visible' : 'hidden', borderRadius: '44px' } });
      const ar = s.ar || 1; const cw = 880, chh = Math.round(Math.max(520, Math.min(s.cutout ? 980 : 900, cw * ar)));
      const img = picture(card, s, F, { w: cw, hgt: chh });
      if (look === 'blueprint') { const fr = h.el('div', { parent: card, style: { position: 'absolute', inset: '-18px', border: '2px solid rgba(255,255,255,.3)', pointerEvents: 'none' } }); M.from(fr, { autoAlpha: 0, scale: 1.06, duration: 0.6 }, t + 0.3); }
      revealType(ty, t + 0.02);
      M.fromTo(mover, { x: -26 }, { x: 26, duration: D + 0.6, ease: 'none' }, t);
      M.from(card, { autoAlpha: 0, y: 150, scale: 0.93, duration: 0.95, ease: 'c36.out' }, t + 0.14);
      M.fromTo(img, { scale: 1.0 }, { scale: 1.07, duration: D + 0.6, ease: 'none' }, t);
    },
    stat(sec, s, F, t, D, i) {
      const col = column(sec); const k = kicker(col, s, F, i);
      const m = mask(col); const big = h.el('span', { parent: m, text: String(s.value || ''), style: { display: 'inline-block', whiteSpace: 'nowrap', fontFamily: B.poster.family, fontWeight: String(B.poster.weight), lineHeight: '0.9', color: F.fg } });
      h.fit(big, W - X * 2, 560, { min: 120, max: 560 });
      const lab = h.el('div', { parent: col, text: String(s.text || ''), style: { font: `600 66px/1.1 ${B.body}`, letterSpacing: '-0.02em', color: F.fg, marginTop: '40px', maxWidth: '860px', textWrap: 'balance' } });
      M.from(k, { autoAlpha: 0, x: -24, duration: 0.5 }, t); M.from(big, { yPercent: 118, duration: 0.8 }, t + 0.06); M.from(lab, { autoAlpha: 0, y: 30, duration: 0.5 }, t + 0.5);
    },
    end(sec, s, F, t, D) {
      ending({ h, W, H }, sec, { variant: s.variant, name: film.name, cta: s.line, handle: s.handle || film.handle, product: s.product, cutout: s.cutout, screen: s.screen, screenPortrait: (s.ar || 1.7) > 1.15, bg: s.bg, look, field: F }, B, M, t + 0.05, D);
    },
  };

  // ---------- build every section
  const els = secs.map((s, i) => {
    const p = place[i];
    const el = h.el('div', { parent: world, style: { position: 'absolute', left: `${-W / 2}px`, top: `${-H / 2}px`, width: `${W}px`, height: `${H}px`, transform: `translate(${p.cx}px, ${p.cy}px) rotate(${p.r}deg) scale(${p.s})`, transformOrigin: '50% 50%', color: fields[i].fg } });
    if (look === 'editorial') h.el('div', { parent: el, style: { position: 'absolute', inset: '-55% -70%', pointerEvents: 'none', backgroundImage: `radial-gradient(circle, ${mix(fields[i].fg, fields[i].bg, 0.84)} 2.4px, transparent 2.9px)`, backgroundSize: '72px 72px', backgroundPosition: '36px 36px' } });
    const inner = h.el('div', { parent: el, style: { position: 'absolute', inset: '0' } });
    (PLAY[s.play] || PLAY.statement)(inner, s, fields[i], Math.max(0.04, s.start - 0.1), s.dur, i);
    return el;
  });

  // ---------- camera, colour field and section visibility are pure functions of time
  const rest = (i, t) => { const a = Math.max(0, secs[i].start), b = i < secs.length - 1 ? mvStart[i + 1] : total; const q = Math.max(0, Math.min(1, (t - a) / Math.max(0.2, b - a))); return { ...place[i], z: (1 / place[i].s) * (1 + 0.035 * q) }; };
  const apply = (t) => {
    let i = 0; for (let j = 1; j < secs.length; j++) if (t >= mvStart[j]) i = j;
    let cam = rest(i, t); let bg = fields[i].bg;
    if (i > 0) {
      const p = Math.max(0, Math.min(1, (t - mvStart[i]) / mvT));
      if (p < 1) { const e = ease(p); const a = rest(i - 1, mvStart[i]), b = rest(i, secs[i].start); const lz = Math.log(a.z) + (Math.log(b.z) - Math.log(a.z)) * e; cam = { cx: a.cx + (b.cx - a.cx) * e, cy: a.cy + (b.cy - a.cy) * e, r: a.r + (b.r - a.r) * e, z: Math.exp(lz) }; bg = mix(fields[i - 1].bg, fields[i].bg, Math.max(0, Math.min(1, (p - 0.15) / 0.6))); }
    }
    world.style.transform = `translate(${W / 2}px, ${H / 2}px) scale(${cam.z}) rotate(${-cam.r}deg) translate(${-cam.cx}px, ${-cam.cy}px)`;
    stage.style.background = bg;
    els.forEach((el, j) => {
      const tin = j === 0 ? 1 : Math.max(0, Math.min(1, (t - mvStart[j]) / (mvT * 0.45)));
      const tout = j < secs.length - 1 ? Math.max(0, Math.min(1, (t - mvStart[j + 1] - mvT * 0.25) / (mvT * 0.5))) : 0;
      const a = tin * (1 - tout);
      el.style.opacity = a.toFixed(3); el.style.visibility = a < 0.004 ? 'hidden' : 'visible';
    });
  };
  const lead = duration < 0.9 ? 0.5 : duration < 1.3 ? 0.28 : 0; // the runtime adds this to short shots; a film window must not shift
  const go = (tt) => { const t = Math.max(0, Math.min(total, start + tt - lead)); M.time(Math.min(t, M.duration()), false); apply(t); };
  onFrame((tt) => go(tt));
  go(lead);
}
