// Steps list — numbered rows on hairlines; the current step is lit, the rest sit back.
export const meta = {
  label: 'Steps list',
  description: 'Numbered steps (2–6) on hairline rows. Rows rise in order, then an accent marker travels to the current step, which is lit while the others recede. With current = 0 the marker walks through every step across the duration.',
  bestFor: ['how-it-works', 'process', 'agenda', 'recap', 'tutorial'],
  alpha: false,
  props: {
    steps: { type: 'string[]', default: ['Write the brief', 'Pick a look', 'Direct the cut', 'Ship it'], description: '2–6 short steps, max ~22 characters each' },
    current: { type: 'number', default: 0, description: '1-based step to highlight; 0 walks through all of them' },
    title: { type: 'string', default: 'How it works', description: 'small label above the list' },
    exit: { type: 'boolean', default: true, description: 'fade away in the last 0.3s' },
  },
};

export default async function build({ root, props, tl, duration, h, W }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const steps = (props.steps && props.steps.length ? props.steps : meta.props.steps.default).slice(0, 6).map(String);
  const n = steps.length;
  const current = Math.min(n, Math.max(0, Math.round(Number(props.current) || 0)));
  const title = props.title === undefined ? meta.props.title.default : String(props.title || '');
  root.classList.add('grain');

  const wrap = h.el('div', { class: 'safe', style: { display: 'flex', flexDirection: 'column', justifyContent: 'center' } });
  let head = null;
  if (title) {
    head = h.el('div', { parent: wrap, style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '36px' } });
    h.el('div', { parent: head, class: 'mono nowrap', text: title, style: { fontSize: '30px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--muted)' } });
    h.el('div', { parent: head, class: 'mono nowrap', text: `${String(n).padStart(2, '0')} steps`, style: { fontSize: '30px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--muted)' } });
  }
  const list = h.el('div', { parent: wrap, style: { position: 'relative', borderTop: '2px solid color-mix(in srgb, var(--fg) 18%, transparent)' } });
  const rowH = Math.min(190, Math.floor(1040 / n));
  const numW = 136;
  const textW = W - 84 * 2 - numW - 8;
  const rows = steps.map((s, i) => {
    const row = h.el('div', { parent: list, style: { height: rowH + 'px', display: 'flex', alignItems: 'center', borderBottom: '2px solid color-mix(in srgb, var(--fg) 18%, transparent)', overflow: 'hidden' } });
    const inner = h.el('div', { parent: row, style: { display: 'flex', alignItems: 'baseline', width: '100%' } });
    const num = h.el('div', { parent: inner, class: 'mono', text: String(i + 1).padStart(2, '0'), style: { width: numW + 'px', flex: 'none', fontSize: '34px', letterSpacing: '0.06em', color: 'var(--muted)', paddingLeft: '28px' } });
    const text = h.el('div', { parent: inner, class: 'display nowrap', text: s, style: { fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: '1.1', paddingBottom: '0.06em' } });
    return { row, inner, num, text };
  });
  let size = 400;
  for (const r of rows) size = Math.min(size, h.fit(r.text, textW, rowH * 0.62, { min: 40, max: 88 }));
  for (const r of rows) {
    r.text.style.fontSize = size + 'px';
    if (r.text.scrollWidth > textW + 1) Object.assign(r.text.style, { maxWidth: textW + 'px', overflow: 'hidden', textOverflow: 'ellipsis' });
  }
  // the marker: an accent bar on the left edge that travels between rows
  const marker = h.el('div', { parent: list, style: { position: 'absolute', left: '0', top: '0', width: '8px', height: rowH + 'px', background: 'var(--accent)', transformOrigin: '50% 50%' } });

  // --- motion ---
  const inDur = Math.min(0.6, duration * 0.28);
  const stagger = Math.min(0.09, (duration * 0.22) / n);
  const settled = 0.05 + (n - 1) * stagger + inDur * 0.7;
  const dim = 0.34;
  if (head) tl.from(head, { opacity: 0, duration: 0.4 }, 0);
  tl.from(list, { clipPath: 'inset(0% 100% 0% 0%)', duration: Math.min(0.7, duration * 0.3), ease: 'c36.inOut' }, 0);
  tl.from(rows.map((r) => r.inner), { yPercent: 130, duration: inDur, stagger }, 0.05);
  for (const r of rows) r.inner.style.opacity = String(dim);
  tl.from(marker, { scaleY: 0, duration: 0.3, ease: 'c36.snap' }, Math.max(0.05, settled - 0.25));

  const light = (i, at, d) => {
    rows.forEach((r, j) => {
      tl.to(r.inner, { opacity: j === i ? 1 : dim, duration: d, ease: 'power2.out' }, at);
      tl.to(r.num, { color: j === i ? 'var(--accent)' : 'var(--muted)', duration: d }, at);
    });
    tl.to(marker, { y: i * rowH, duration: d, ease: 'c36.inOut' }, at); // tweens never overlap, so any frame can be seeked directly
  };
  const end = props.exit !== false && duration > 1.4 ? duration - 0.32 : duration;
  if (current > 0) {
    // step through quickly to the target so the eye is led there, then hold
    const hop = Math.min(0.22, (duration * 0.25) / Math.max(1, current));
    for (let i = 0; i < current; i++) light(i, settled - 0.2 + i * hop, hop * 0.95);
  } else {
    const span = Math.max(0.3, end - settled - 0.15);
    for (let i = 0; i < n; i++) light(i, settled - 0.2 + (i * span) / n, Math.min(0.35, (span / n) * 0.6));
  }
  if (end < duration) tl.to(wrap, { opacity: 0, y: -24, duration: 0.3, ease: 'c36.in' }, end);
}
