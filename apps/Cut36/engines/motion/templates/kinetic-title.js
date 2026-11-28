// Kinetic title — the hook. Short lines slam in word by word, one word gets the accent block.
export const meta = {
  label: 'Kinetic title',
  description: 'Big hook typography: 1–3 short lines arrive word by word with a hard, confident settle; one emphasised word sits on an accent block. Optional small kicker above and footnote below.',
  bestFor: ['hook', 'title', 'section-break', 'claim'],
  alpha: 'optional',
  props: {
    lines: { type: 'string[]', default: ['Make the queue', 'feel like a', 'club opening'], description: '1–3 short lines, max ~16 characters each' },
    emphasis: { type: 'string', default: '', description: 'one word from the lines to highlight on an accent block' },
    kicker: { type: 'string', default: '', description: 'tiny label above the title (e.g. "DALSTON · 7AM")' },
    footnote: { type: 'string', default: '', description: 'small line under the title' },
    align: { type: 'string', default: 'left', description: '"left" or "center"' },
    position: { type: 'string', default: 'center', description: '"top", "center" or "bottom" — where the block sits; use top or bottom to stay clear of a centred subject' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s (set false if the next shot hard-cuts on a held frame)' },
  },
};

export default function build({ root, props, tl, duration, h, W, H, alpha }) {
  const lines = (props.lines && props.lines.length ? props.lines : meta.props.lines.default).slice(0, 3);
  const align = props.align === 'center' ? 'center' : 'left';
  const emph = String(props.emphasis || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!alpha) root.classList.add('grain');

  const wrap = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', right: 'var(--safe-x)', top: '0', bottom: '0', display: 'flex', flexDirection: 'column', justifyContent: props.position === 'top' ? 'flex-start' : props.position === 'bottom' ? 'flex-end' : 'center', alignItems: align === 'center' ? 'center' : 'flex-start', textAlign: align, paddingTop: props.position === 'top' ? '250px' : '0', paddingBottom: props.position === 'bottom' ? '470px' : props.position === 'top' ? '0' : '120px' } });
  // over footage the words need their own separation from the picture
  if (alpha) wrap.style.filter = 'drop-shadow(0 6px 28px rgba(0,0,0,.55))';

  let kicker = null;
  if (props.kicker) kicker = h.el('div', { parent: wrap, class: 'mono', text: props.kicker, style: { fontSize: '30px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: '44px' } });

  const title = h.el('div', { parent: wrap, class: 'display', style: { fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', width: '100%' } });
  const maxW = W - 84 * 2;
  const lineEls = lines.map((text) => {
    const mask = h.el('div', { parent: title, class: 'line-mask', style: { padding: '0.06em 0 0.12em', margin: '-0.06em 0 -0.06em' } });
    const line = h.el('div', { parent: mask, class: 'nowrap', style: { display: 'inline-block' } });
    for (const w of String(text).split(/\s+/).filter(Boolean)) {
      const isEmph = emph && w.toLowerCase().replace(/[^a-z0-9]/g, '') === emph;
      const span = h.el('span', { parent: line, class: 'word', text: w, style: { marginRight: '0.24em', position: 'relative', zIndex: 1 } });
      if (isEmph) {
        span.dataset.emph = '1';
        span.style.color = 'var(--bg)';
        span.style.padding = '0 0.14em';
        span.style.marginLeft = '-0.06em';
        const block = h.el('span', { parent: span, style: { position: 'absolute', inset: '0.04em 0 0.02em 0', background: 'var(--accent)', zIndex: -1, transformOrigin: '0 50%', borderRadius: 'calc(var(--radius) * 0.3)' } });
        span._block = block;
      }
    }
    return line;
  });
  // one shared size so the block reads as a set: fit the longest line
  let size = 400;
  for (const l of lineEls) { size = Math.min(size, h.fit(l, maxW, H * 0.2, { min: 60, max: 300 })); }
  for (const l of lineEls) l.style.fontSize = size + 'px';

  let foot = null;
  if (props.footnote) foot = h.el('div', { parent: wrap, text: props.footnote, style: { fontSize: '40px', color: 'var(--muted)', marginTop: '48px', maxWidth: '820px', lineHeight: '1.25' } });

  // --- motion ---
  const words = lineEls.flatMap((l) => [...l.querySelectorAll('.word')]);
  const inDur = Math.min(0.55, duration * 0.3);
  const stagger = Math.min(0.085, (duration * 0.35) / Math.max(1, words.length));
  if (kicker) tl.from(kicker, { opacity: 0, y: 18, duration: 0.4 }, 0);
  tl.from(words, { yPercent: 118, rotate: 3, duration: inDur, ease: 'c36.out', stagger }, 0.06);
  for (const w of words) if (w._block) {
    const at = 0.06 + words.indexOf(w) * stagger + inDur * 0.45;
    tl.from(w._block, { scaleX: 0, duration: 0.38, ease: 'c36.snap' }, at);
    tl.from(w, { color: 'var(--fg)', duration: 0.2 }, at + 0.08);
  }
  if (foot) tl.from(foot, { opacity: 0, y: 22, duration: 0.5 }, 0.06 + words.length * stagger + 0.2);
  // slow drift keeps a held title alive
  tl.fromTo(wrap, { scale: 1 }, { scale: 1.035, duration, ease: 'none', transformOrigin: align === 'center' ? '50% 50%' : '20% 50%' }, 0);
  if (props.exit !== false && duration > 1.4) {
    tl.to(words, { yPercent: -118, duration: 0.3, ease: 'c36.in', stagger: 0.012 }, duration - 0.34);
    if (kicker) tl.to(kicker, { opacity: 0, duration: 0.2 }, duration - 0.3);
    if (foot) tl.to(foot, { opacity: 0, duration: 0.2 }, duration - 0.3);
  }
}
