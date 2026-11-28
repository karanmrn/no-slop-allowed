// End card — the last frame of the film. Settles once and holds; nothing leaves.
export const meta = {
  label: 'End card',
  description: 'Final card: a large wordmark (text or a logo image) settles letter by letter, an accent hairline draws, then one CTA line and a handle/URL pill arrive. Holds for the whole duration with no exit — cut or fade the film on it.',
  bestFor: ['end-card', 'outro', 'cta', 'sign-off'],
  alpha: false,
  props: {
    wordmark: { type: 'string', default: 'Cut36', description: 'brand name set as the wordmark (ignored when logo is given)' },
    logo: { type: 'string', default: '', description: 'path/URL to a logo image (transparent PNG/SVG) used instead of the wordmark' },
    cta: { type: 'string', default: 'Make the film, not the timeline.', description: 'one call-to-action line, max ~44 characters' },
    handle: { type: 'string', default: 'cut36.video', description: 'handle or URL shown in a pill near the bottom' },
  },
};

export default async function build({ root, props, tl, duration, h, W, H }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const wordmark = String(props.wordmark || meta.props.wordmark.default);
  const cta = props.cta === undefined ? meta.props.cta.default : String(props.cta || '');
  const handle = props.handle === undefined ? meta.props.handle.default : String(props.handle || '');
  root.classList.add('grain');

  // soft accent bloom behind the mark: gives the black/cream field some depth without becoming a gradient background
  const glow = h.el('div', { class: 'abs', style: { left: '-20%', right: '-20%', top: '8%', height: '64%', background: 'radial-gradient(50% 50% at 50% 50%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 72%)', filter: 'blur(40px)' } });

  const safe = h.el('div', { class: 'safe', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' } });
  const stack = h.el('div', { parent: safe, style: { display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', marginTop: '-80px' } });

  let mark, chars = null, wrapped = false;
  if (props.logo) {
    mark = h.el('img', { parent: stack, attrs: { src: h.asset(props.logo), alt: '' }, style: { maxWidth: '600px', maxHeight: '380px', objectFit: 'contain' } });
  } else {
    const mask = h.el('div', { parent: stack, class: 'line-mask', style: { padding: '0.1em 0.1em 0.2em', margin: '-0.1em 0 -0.12em' } });
    mark = h.el('div', { parent: mask, class: 'display nowrap', text: wordmark, style: { display: 'inline-block', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: '1' } });
    const markW = W - 84 * 2 - 60;
    h.fit(mark, markW, 320, { min: 64, max: 250 });
    if (mark.scrollWidth > markW + 1) {
      // too long for one line even at the minimum size: let it wrap to a balanced block instead of leaving the frame
      wrapped = true;
      Object.assign(mark.style, { whiteSpace: 'normal', width: markW + 'px', textWrap: 'balance', lineHeight: '1.08' });
      let fs = 120;
      for (let i = 0; i < 16 && fs > 34; i++) { mark.style.fontSize = fs + 'px'; if (mark.scrollWidth <= markW + 1 && mark.offsetHeight <= 400) break; fs *= 0.92; }
      mark.style.overflowWrap = 'anywhere'; // last resort for a single word that cannot fit
    }
    chars = h.split(mark, 'chars');
  }
  const rule = h.el('div', { parent: stack, style: { width: '112px', height: '4px', background: 'var(--accent)', margin: '58px 0 54px' } });
  let ctaEl = null;
  if (cta) ctaEl = h.el('div', { parent: stack, text: cta, style: { fontSize: '56px', lineHeight: '1.22', fontWeight: 500, letterSpacing: '-0.012em', maxWidth: '820px', textWrap: 'balance' } });

  let pill = null;
  if (handle) {
    pill = h.el('div', { class: 'abs', style: { left: '0', right: '0', bottom: 'calc(var(--safe-bottom) + 36px)', display: 'flex', justifyContent: 'center' } });
    const inner = h.el('div', { parent: pill, style: { display: 'flex', alignItems: 'center', gap: '18px', padding: '24px 44px', border: '2px solid color-mix(in srgb, var(--fg) 24%, transparent)', borderRadius: 'calc(var(--radius) * 3)' } });
    h.el('div', { parent: inner, style: { width: '12px', height: '12px', borderRadius: 'calc(var(--radius) * 0.5)', background: 'var(--accent)' } });
    const ht = h.el('div', { parent: inner, class: 'mono nowrap', text: handle, style: { letterSpacing: '0.04em', lineHeight: '1.1' } });
    h.fit(ht, W - 84 * 2 - 140, 60, { min: 30, max: 40 });
  }

  // --- motion: one long settle, then stillness ---
  const k = Math.min(1, duration / 2.6);
  tl.from(glow, { opacity: 0, scale: 0.8, duration: 1.6 * k, ease: 'power2.out' }, 0);
  const cs = chars ? Math.min(0.045, (0.3 * k) / Math.max(1, chars.length - 1)) : 0;
  if (chars && wrapped) tl.from(chars, { opacity: 0, y: 28, duration: 0.8 * k, ease: 'c36.out', stagger: cs }, 0.05);
  else if (chars) tl.from(chars, { yPercent: 118, duration: 0.95 * k, ease: 'c36.out', stagger: cs }, 0.05);
  else tl.from(mark, { opacity: 0, scale: 0.94, y: 30, duration: 1.0 * k, ease: 'c36.out' }, 0.05);
  tl.from(rule, { scaleX: 0, duration: 0.7 * k, ease: 'c36.inOut' }, 0.55 * k);
  if (ctaEl) tl.from(ctaEl, { opacity: 0, y: 26, duration: 0.8 * k }, 0.75 * k);
  if (pill) tl.from(pill, { opacity: 0, y: 20, duration: 0.8 * k }, 1.0 * k);
  tl.fromTo(stack, { scale: 1.045 }, { scale: 1, duration: Math.max(1.2, duration), ease: 'power2.out', transformOrigin: '50% 50%' }, 0);
}
