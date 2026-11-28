// Grid title — frames an N-up grid of clips: a headline above it and a small line below. Alpha overlay.
export const meta = {
  label: 'Grid title',
  description: 'Headline above and a short line below a grid of clips (the grid itself is composited underneath). Use only on the closing "all variants" shot of a treatments edit.',
  bestFor: ['payoff', 'grid'],
  alpha: true,
  props: {
    title: { type: 'string', default: 'Nine looks', description: '≤ 3 words' },
    sub: { type: 'string', default: 'one clip', description: '≤ 4 words' },
    top: { type: 'number', default: 0.115, description: 'vertical position of the headline, 0–1' },
    bottom: { type: 'number', default: 0.785, description: 'vertical position of the sub line, 0–1' },
  },
};

export default async function build({ root, props, tl, duration, h, W, H }) {
  const title = h.el('div', { class: 'abs display nowrap', text: props.title || meta.props.title.default,
    style: { left: '54px', right: '54px', top: `${(props.top ?? 0.115) * H}px`, textAlign: 'center', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', color: '#fff', lineHeight: '1', textShadow: '0 4px 28px rgba(0,0,0,.55)' } });
  h.fit(title, W - 108, 110, { min: 44, max: 104 });
  title.style.transform = 'translateY(-100%)';
  const inner = h.el('span', { parent: (title.textContent = '', title), text: props.title || meta.props.title.default, style: { display: 'inline-block' } });
  const mask = title; mask.style.overflow = 'hidden'; mask.style.paddingBottom = '0.12em';
  const rule = h.el('div', { class: 'abs', style: { left: '54px', right: '54px', top: `${(props.top ?? 0.115) * H + 26}px`, height: '3px', background: 'var(--accent)', transformOrigin: '0 50%' } });
  const sub = h.el('div', { class: 'abs mono', text: props.sub || '', style: { left: '54px', right: '54px', top: `${(props.bottom ?? 0.785) * H}px`, textAlign: 'center', fontSize: '34px', letterSpacing: '0.2em', textTransform: 'uppercase', color: '#fff', opacity: 0.92, textShadow: '0 2px 14px rgba(0,0,0,.7)' } });
  tl.from(inner, { yPercent: 110, duration: Math.min(0.5, duration * 0.3), ease: 'c36.out' }, 0.05);
  tl.from(rule, { scaleX: 0, duration: 0.45, ease: 'c36.snap' }, 0.18);
  tl.from(sub, { opacity: 0, y: 14, duration: 0.4 }, 0.35);
}
