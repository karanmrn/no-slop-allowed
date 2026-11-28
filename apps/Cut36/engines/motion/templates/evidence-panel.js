// Evidence panel — "presenter in the lower half, proof in the upper half".
// A solid rounded panel springs in over the top ~46% of the frame and shows one piece of evidence.
export const meta = {
  label: 'Evidence panel',
  description: 'For talking-head shots: a rounded panel springs in over the upper ~46% of the frame (the presenter stays visible below) holding ONE piece of proof — an image (cover-fit, slow push), a bullet list revealed one by one, a pull quote, or a single big stat. Optional title strip. Solid plate, so it reads over any footage.',
  bestFor: ['proof', 'talking-head', 'explainer', 'source', 'receipts', 'screenshot'],
  alpha: true,
  props: {
    kind: { type: 'string', default: '', description: '"image" | "bullets" | "quote" | "stat" — inferred from whichever content prop is set when omitted' },
    title: { type: 'string', default: '', description: 'short label for the title strip (e.g. "THE RECEIPTS", "Source: Nature, 2024")' },
    image: { type: 'string', default: '', description: 'image path or URL (cover-fit inside the panel)' },
    bullets: { type: 'string[]', default: ['Shot on one laptop', 'No stock footage', 'Edited in 36 seconds'], description: '2–5 short bullets, revealed one by one across the shot (max ~34 characters each)' },
    quote: { type: 'string', default: '', description: 'pull quote, max ~110 characters' },
    source: { type: 'string', default: '', description: 'attribution under the quote (e.g. "The Verge")' },
    stat: { type: 'object', default: null, description: '{ value: "73%", label: "of viewers leave in 3 seconds" } — numeric values count up' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s (set false if the next shot hard-cuts on a held frame)' },
  },
};

const fontsReady = () => Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
const hair = (a = 14) => `color-mix(in srgb, var(--fg) ${a}%, transparent)`;

export default async function build({ props, tl, duration, h, W, H, style }) {
  await fontsReady();
  const pixel = style.id === 'pixel';
  const kinds = ['image', 'bullets', 'quote', 'stat'];
  const kind = kinds.includes(props.kind) ? props.kind : props.image ? 'image' : props.quote ? 'quote' : props.stat ? 'stat' : 'bullets';
  const PX = 56, TOP = 140, PH = Math.round(H * 0.448);
  const PW = W - PX * 2;

  const panel = h.el('div', { class: 'abs', style: { left: PX + 'px', top: TOP + 'px', width: PW + 'px', height: PH + 'px', background: 'var(--panel)', borderRadius: 'var(--radius)', overflow: 'hidden', display: 'flex', flexDirection: 'column',
    border: pixel ? '6px solid var(--fg)' : `2px solid ${hair(16)}`,
    boxShadow: pixel ? '18px 18px 0 0 rgba(0,0,0,0.5)' : '0 50px 110px -20px rgba(0,0,0,0.6), 0 14px 34px rgba(0,0,0,0.32)' } });

  let strip = null, stripBits = [];
  if (props.title) {
    strip = h.el('div', { parent: panel, style: { flex: 'none', height: '98px', padding: '0 44px', display: 'flex', alignItems: 'center', gap: '22px', borderBottom: `2px solid ${hair(14)}`, position: 'relative', zIndex: 2, background: 'var(--panel)' } });
    const dot = h.el('div', { parent: strip, style: { flex: 'none', width: '16px', height: '16px', borderRadius: pixel ? '0' : '50%', background: 'var(--accent)' } });
    const label = h.el('div', { parent: strip, class: 'mono nowrap', text: props.title, style: { fontSize: '30px', letterSpacing: '0.14em', textTransform: 'uppercase', color: 'color-mix(in srgb, var(--fg) 82%, transparent)', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0' } });
    stripBits = [dot, label];
  }
  const body = h.el('div', { parent: panel, style: { position: 'relative', flex: '1', minHeight: '0', display: 'flex', flexDirection: 'column', justifyContent: 'center' } });
  const bodyH = PH - (strip ? 98 : 0) - 4;
  const pad = 60;
  const innerW = PW - pad * 2 - 4, innerH = bodyH - pad * 2 + 8;

  const inDur = Math.min(0.7, Math.max(0.32, duration * 0.3));
  const tIn = inDur * 0.5; // content starts while the panel is still settling
  const exits = props.exit !== false && duration > 1.2;
  const holdEnd = duration - (exits ? 0.32 : 0);

  // --- panel spring ---
  tl.fromTo(panel, { scale: 0.88, y: 80 }, { scale: 1, y: 0, duration: inDur, ease: 'back.out(1.6)', transformOrigin: '50% 60%' }, 0);
  tl.fromTo(panel, { opacity: 0 }, { opacity: 1, duration: Math.min(0.22, inDur * 0.5), ease: 'power1.out' }, 0);
  if (strip) {
    tl.from(stripBits[0], { scale: 0, duration: 0.4, ease: 'back.out(2.6)' }, tIn);
    tl.from(stripBits[1], { opacity: 0, x: -18, duration: 0.45 }, tIn + 0.04);
  }

  if (kind === 'image') {
    body.style.background = `repeating-linear-gradient(135deg, transparent 0 22px, ${hair(5)} 22px 24px)`;
    if (props.image) {
      const img = h.el('img', { parent: body, attrs: { src: h.asset(props.image), alt: '' }, style: { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover' } });
      tl.fromTo(img, { scale: 1.14 }, { scale: 1.02, duration, ease: 'none' }, 0);
      tl.fromTo(img, { opacity: 0 }, { opacity: 1, duration: Math.min(0.4, duration * 0.2), ease: 'power1.out' }, tIn * 0.6);
      h.el('div', { parent: body, style: { position: 'absolute', inset: '0', boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.06), inset 0 -120px 120px -80px rgba(0,0,0,0.35)' } });
    }
  } else if (kind === 'bullets') {
    const items = (Array.isArray(props.bullets) && props.bullets.length ? props.bullets : meta.props.bullets.default).map(String).filter(Boolean).slice(0, 5);
    body.style.padding = `0 ${pad}px`;
    const list = h.el('div', { parent: body, style: { width: innerW + 'px' } });
    const rows = items.map((text, i) => {
      const row = h.el('div', { parent: list, style: { display: 'grid', gridTemplateColumns: '1.9em 1fr', alignItems: 'baseline', padding: '0.46em 0 0.5em', borderTop: i ? `2px solid ${hair(12)}` : 'none' } });
      const num = h.el('div', { parent: row, class: 'mono', text: String(i + 1).padStart(2, '0'), style: { fontSize: '0.56em', color: 'var(--accent)', letterSpacing: '0.04em' } });
      const txt = h.el('div', { parent: row, text, style: { fontWeight: '600', letterSpacing: '-0.015em', lineHeight: '1.14', textWrap: 'balance' } });
      return { row, num, txt };
    });
    // prefer one line per bullet; only wrap when that would make the type too small
    for (const r of rows) r.txt.style.whiteSpace = 'nowrap';
    h.fit(list, innerW, innerH + 30, { min: 46, max: 78 });
    if (list.scrollWidth > innerW + 1) {
      for (const r of rows) r.txt.style.whiteSpace = 'normal';
      h.fit(list, innerW, innerH + 30, { min: 34, max: 60 });
    }
    const n = rows.length;
    const gap = h.clamp((holdEnd - tIn - Math.max(0.45, duration * 0.22)) / n, 0.1, 0.9);
    const d = Math.min(0.5, Math.max(0.22, gap * 1.2));
    rows.forEach(({ row, num, txt }, i) => {
      const at = tIn + 0.08 + i * gap;
      tl.fromTo(row, { opacity: 0 }, { opacity: 1, duration: d * 0.7, ease: 'power1.out' }, at);
      tl.from(txt, { x: 34, duration: d, ease: 'c36.out' }, at);
      tl.from(num, { scale: 0.4, opacity: 0, duration: d, ease: 'back.out(2.2)', transformOrigin: '0% 70%' }, at);
    });
  } else if (kind === 'quote') {
    body.style.padding = `${pad - 8}px ${pad}px ${pad}px`;
    const mark = h.el('div', { parent: body, style: { flex: 'none', display: 'flex', gap: '14px', marginBottom: '40px' } });
    // drawn quote mark: two accent blocks with a notch — identical in every kit, no glyph fallback
    for (let i = 0; i < 2; i++) h.el('div', { parent: mark, style: { width: '46px', height: '58px', background: 'var(--accent)', borderRadius: pixel ? '0' : '6px', clipPath: 'polygon(0 0, 100% 0, 100% 55%, 46% 100%, 46% 55%, 0 55%)' } });
    const q = h.el('div', { parent: body, class: 'display', style: { width: innerW + 'px', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: pixel ? '1.4' : '1.06', letterSpacing: pixel ? '0' : '-0.02em', textWrap: 'balance' } });
    const text = String(props.quote || 'It made the edit feel inevitable.');
    const words = text.split(/\s+/).filter(Boolean).map((w, i, arr) => { const s = h.el('span', { parent: q, class: 'word', text: w }); if (i < arr.length - 1) q.append(' '); return s; });
    const srcH = props.source ? 86 : 0;
    h.fit(q, innerW, innerH - 98 - srcH, { min: 36, max: 112 });
    let src = null;
    if (props.source) {
      src = h.el('div', { parent: body, style: { flex: 'none', display: 'flex', alignItems: 'center', gap: '20px', marginTop: '44px' } });
      h.el('div', { parent: src, style: { width: '44px', height: '3px', background: 'var(--accent)' } });
      h.el('div', { parent: src, class: 'mono nowrap', text: props.source, style: { fontSize: '30px', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)' } });
    }
    tl.from(mark.children, { scaleY: 0, duration: 0.4, ease: 'back.out(2)', transformOrigin: '50% 0%', stagger: 0.07 }, tIn);
    const st = Math.min(0.05, (duration * 0.3) / Math.max(1, words.length));
    tl.from(words, { opacity: 0, y: '0.32em', duration: Math.min(0.5, Math.max(0.24, duration * 0.2)), ease: 'power3.out', stagger: st }, tIn + 0.1);
    if (src) tl.from(src, { opacity: 0, x: -16, duration: 0.45 }, Math.min(holdEnd - 0.5, tIn + 0.2 + words.length * st));
  } else {
    const stat = props.stat && typeof props.stat === 'object' ? props.stat : { value: '73%', label: 'of viewers decide in the first three seconds' };
    body.style.padding = `0 ${pad}px`;
    const raw = String(stat.value ?? '');
    const m = raw.match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
    const val = h.el('div', { parent: body, class: 'display nowrap', style: { display: 'inline-block', alignSelf: 'flex-start', fontWeight: 'var(--display-weight)', lineHeight: '0.9', fontVariantNumeric: 'tabular-nums', padding: '0.04em 0' } });
    let numEl = null;
    if (m) {
      if (m[1]) h.el('span', { parent: val, class: 'accent', text: m[1] });
      numEl = h.el('span', { parent: val, text: m[2] });
      if (m[3]) h.el('span', { parent: val, class: 'accent', text: m[3] });
    } else val.textContent = raw;
    h.fit(val, innerW, innerH * 0.6, { min: 80, max: 400 });
    const rule = h.el('div', { parent: body, style: { width: '104px', height: '4px', background: 'var(--accent)', margin: '34px 0 34px' } });
    const label = h.el('div', { parent: body, text: String(stat.label || ''), style: { fontSize: '50px', fontWeight: '500', lineHeight: '1.18', letterSpacing: '-0.012em', color: 'color-mix(in srgb, var(--fg) 84%, transparent)', maxWidth: innerW + 'px', textWrap: 'balance' } });
    h.fit(label, innerW, Math.max(70, innerH * 0.4 - 72), { min: 32, max: 50 });
    const cd = Math.min(1.3, Math.max(0.4, duration * 0.42));
    tl.from(val, { yPercent: 24, opacity: 0, duration: Math.min(0.5, cd), ease: 'c36.out' }, tIn);
    if (numEl) {
      const target = parseFloat(m[2].replace(/,/g, ''));
      const dec = (m[2].split('.')[1] || '').length;
      const commas = m[2].includes(',');
      const fmt = (v) => (commas ? v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec));
      const o = { v: 0 };
      numEl.textContent = fmt(0);
      tl.to(o, { v: target, duration: cd, ease: 'power3.out', onUpdate: () => { numEl.textContent = fmt(o.v); } }, tIn);
    }
    tl.from(rule, { scaleX: 0, duration: 0.5, ease: 'c36.inOut', transformOrigin: '0% 50%' }, tIn + cd * 0.35);
    if (stat.label) tl.from(label, { opacity: 0, y: 22, duration: 0.5 }, tIn + cd * 0.45);
  }

  if (exits) {
    tl.to(panel, { scale: 0.94, y: -36, duration: 0.28, ease: 'c36.in' }, duration - 0.3);
    tl.to(panel, { opacity: 0, duration: 0.22, ease: 'power1.in' }, duration - 0.24);
  }
}
