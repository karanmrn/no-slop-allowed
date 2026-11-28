// Treatment label — a small plate that names the current look while footage plays underneath.
export const meta = {
  label: 'Treatment label',
  description: 'Small title plate naming the current look ("Liquid Chrome") with an optional index "03 / 12" and a hairline progress tick. Wipes in fast, holds, wipes out. Sits just inside the top (or bottom) safe zone over footage.',
  bestFor: ['label', 'montage', 'style-showcase', 'chapter-marker'],
  alpha: true,
  props: {
    title: { type: 'string', default: 'Liquid Chrome', description: 'name of the look / chapter, max ~22 characters' },
    index: { type: 'number', default: 0, description: 'position in the series (1-based); 0 hides the counter' },
    total: { type: 'number', default: 0, description: 'series length, shown as "03 / 12" and as a progress tick' },
    position: { type: 'string', default: 'top', description: '"top" or "bottom"' },
    exit: { type: 'boolean', default: true, description: 'wipe out in the last 0.3s' },
  },
};

export default async function build({ root, props, tl, duration, h, W }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const title = String(props.title || meta.props.title.default);
  const index = Math.max(0, Math.round(Number(props.index) || 0));
  const total = Math.max(0, Math.round(Number(props.total) || 0));
  const bottom = props.position === 'bottom';
  const pad2 = (n) => String(n).padStart(2, '0');

  const row = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', right: 'var(--safe-x)', display: 'flex', justifyContent: 'center', ...(bottom ? { bottom: 'calc(var(--safe-bottom) + 24px)' } : { top: 'calc(var(--safe-top) + 18px)' }) } });
  const radius = 'calc(var(--radius) * 0.55)';
  const plate = h.el('div', { parent: row, style: { position: 'relative', display: 'flex', alignItems: 'stretch', height: '96px', background: 'color-mix(in srgb, var(--bg) 88%, transparent)', border: '2px solid color-mix(in srgb, var(--fg) 18%, transparent)', borderRadius: radius, boxShadow: '0 16px 44px rgba(0,0,0,0.28)', overflow: 'hidden' } });

  const cell = (extra = {}) => h.el('div', { parent: plate, style: { display: 'flex', alignItems: 'center', overflow: 'hidden', flex: 'none', ...extra } });
  let counter = null;
  if (index > 0) {
    const c = cell({ padding: '0 26px 0 30px', borderRight: '2px solid color-mix(in srgb, var(--fg) 18%, transparent)' });
    counter = h.el('div', { parent: c, class: 'mono nowrap', style: { fontSize: '32px', letterSpacing: '0.06em', lineHeight: '1' } });
    h.el('span', { parent: counter, text: pad2(index), style: { color: 'var(--accent)' } });
    if (total > 0) h.el('span', { parent: counter, text: ` / ${pad2(total)}`, style: { color: 'var(--muted)' } });
  }
  const tc = cell({ padding: index > 0 ? '0 34px 0 28px' : '0 36px 0 30px', gap: '20px' });
  let dot = null;
  if (index <= 0) dot = h.el('div', { parent: tc, style: { width: '14px', height: '14px', background: 'var(--accent)', borderRadius: 'calc(var(--radius) * 0.2)', flex: 'none' } });
  const label = h.el('div', { parent: tc, class: 'nowrap', text: title, style: { fontFamily: 'var(--font-display)', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', letterSpacing: '-0.01em', lineHeight: '1.1', paddingBottom: '0.04em' } });
  const labelW = W - 84 * 2 - (index > 0 ? 300 : 130);
  h.fit(label, labelW, 80, { min: 30, max: 50 });
  if (label.scrollWidth > labelW + 1) Object.assign(label.style, { maxWidth: labelW + 'px', overflow: 'hidden', textOverflow: 'ellipsis' }); // over-long titles truncate instead of leaving the frame

  let tick = null;
  if (index > 0 && total > 0) {
    tick = h.el('div', { parent: plate, style: { position: 'absolute', left: '0', bottom: '0', height: '4px', width: `${Math.min(100, (index / total) * 100)}%`, background: 'var(--accent)', transformOrigin: '0 50%' } });
  }

  // --- motion ---
  const k = Math.min(1, duration / 1.6); // compress the entrance for very short clips
  tl.fromTo(plate, { clipPath: 'inset(0% 100% 0% 0% round 14px)' }, { clipPath: 'inset(0% 0% 0% 0% round 14px)', duration: 0.42 * k, ease: 'c36.snap' }, 0);
  if (counter) tl.from(counter, { yPercent: 130, duration: 0.45 * k }, 0.08 * k);
  if (dot) tl.from(dot, { scale: 0, duration: 0.35 * k, ease: 'back.out(2.2)' }, 0.16 * k);
  tl.from(label, { yPercent: 130, duration: 0.5 * k }, 0.14 * k);
  if (tick) tl.from(tick, { scaleX: 0, duration: 0.7 * k, ease: 'c36.inOut' }, 0.3 * k);
  if (props.exit !== false && duration > 1.1) {
    const at = duration - 0.3;
    tl.to([label, counter].filter(Boolean), { yPercent: -130, duration: 0.2, ease: 'c36.in' }, at);
    tl.to(plate, { clipPath: 'inset(0% 0% 0% 100% round 14px)', duration: 0.24, ease: 'c36.in' }, at + 0.06);
  }
}
