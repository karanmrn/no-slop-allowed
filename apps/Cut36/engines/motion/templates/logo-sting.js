// Logo sting — a two-second bumper: an accent block sweeps across and leaves the mark behind.
export const meta = {
  label: 'Logo sting',
  description: 'Short brand bumper: an accent block sweeps across the centre and leaves the wordmark (or a logo image) behind, a small mono tagline follows. Punchy block-reveal; use as an opener/closer or between chapters. Sweeps back out on exit.',
  bestFor: ['logo', 'bumper', 'intro', 'outro', 'brand-moment'],
  alpha: 'optional',
  props: {
    wordmark: { type: 'string', default: 'Cut36', description: 'brand name (ignored when logo is given), max ~14 characters' },
    logo: { type: 'string', default: '', description: 'path/URL to a logo image (transparent PNG/SVG)' },
    tagline: { type: 'string', default: 'Films, directed by prompt', description: 'small line under the mark, max ~36 characters' },
    exit: { type: 'boolean', default: true, description: 'block sweeps back across and removes the mark in the last 0.35s' },
  },
};

export default async function build({ root, props, tl, duration, h, W, alpha }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const wordmark = String(props.wordmark || meta.props.wordmark.default);
  const tagline = props.tagline === undefined ? meta.props.tagline.default : String(props.tagline || '');
  if (!alpha) root.classList.add('grain');

  const safe = h.el('div', { class: 'safe', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' } });
  const stack = h.el('div', { parent: safe, style: { display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '-60px' } });
  const box = h.el('div', { parent: stack, style: { position: 'relative', padding: '0.5px 0' } });
  let mark;
  if (props.logo) {
    mark = h.el('img', { parent: box, attrs: { src: h.asset(props.logo), alt: '' }, style: { maxWidth: '640px', maxHeight: '420px', objectFit: 'contain' } });
  } else {
    mark = h.el('div', { parent: box, class: 'display nowrap', text: wordmark, style: { fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: '1', padding: '0.08em 0.06em 0.14em', textShadow: alpha ? '0 6px 50px rgba(0,0,0,0.5)' : 'none' } });
    h.fit(mark, W - 84 * 2 - 40, 360, { min: 60, max: 280 });
    if (mark.scrollWidth > W - 84 * 2 - 39) Object.assign(mark.style, { maxWidth: W - 84 * 2 - 40 + 'px', overflow: 'hidden', textOverflow: 'ellipsis' });
  }
  const block = h.el('div', { parent: box, style: { position: 'absolute', inset: '0 -14px', background: 'var(--accent)', borderRadius: 'calc(var(--radius) * 0.25)' } });
  let tag = null, tagMask = null;
  if (tagline) {
    // over footage the tagline sits on a solid plate; on the opaque card it is just quiet mono type
    tagMask = h.el('div', { parent: stack, class: 'line-mask', style: { marginTop: '44px', padding: alpha ? '12px 24px' : '4px 0', background: alpha ? 'var(--bg)' : 'transparent', borderRadius: 'calc(var(--radius) * 0.3)' } });
    tag = h.el('div', { parent: tagMask, class: 'mono nowrap', text: tagline, style: { letterSpacing: '0.16em', textTransform: 'uppercase', color: alpha ? 'var(--fg)' : 'var(--muted)' } });
    const tagW = W - 84 * 2 - (alpha ? 48 : 0);
    h.fit(tag, tagW, 60, { min: 30, max: 32 });
    if (tag.scrollWidth > tagW + 1) Object.assign(tag.style, { maxWidth: tagW + 'px', overflow: 'hidden', textOverflow: 'ellipsis' });
  }

  // --- motion: sweep in (cover), reveal (uncover), settle ---
  const k = Math.min(1, duration / 1.8);
  const cover = 0.34 * k, uncover = 0.42 * k;
  mark.style.opacity = '0'; // hidden until the block fully covers it
  tl.fromTo(block, { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: cover, ease: 'c36.inOut' }, 0.04);
  tl.set(mark, { opacity: 1 }, 0.04 + cover);
  tl.set(block, { transformOrigin: '100% 50%' }, 0.04 + cover);
  tl.to(block, { scaleX: 0, duration: uncover, ease: 'c36.snap' }, 0.04 + cover + 0.03 * k);
  tl.from(mark, { x: -36, duration: uncover + 0.3 * k, ease: 'c36.out' }, 0.04 + cover);
  if (tag) {
    if (alpha) tl.from(tagMask, { clipPath: 'inset(0% 50% 0% 50%)', duration: 0.4 * k, ease: 'c36.snap' }, 0.04 + cover + uncover * 0.55);
    tl.from(tag, { yPercent: 130, duration: 0.5 * k }, 0.04 + cover + uncover * 0.7);
  }
  tl.fromTo(stack, { scale: 1 }, { scale: 1.035, duration, ease: 'none' }, 0);
  if (props.exit !== false && duration > 1.3) {
    const at = duration - 0.36;
    if (tag) tl.to(tag, { yPercent: -130, duration: 0.18, ease: 'c36.in' }, at);
    if (tag && alpha) tl.to(tagMask, { clipPath: 'inset(0% 50% 0% 50%)', duration: 0.18, ease: 'c36.in' }, at + 0.03);
    tl.set(block, { transformOrigin: '100% 50%' }, at);
    tl.to(block, { scaleX: 1, duration: 0.18, ease: 'c36.in' }, at);
    tl.set(mark, { opacity: 0 }, at + 0.18);
    tl.set(block, { transformOrigin: '0% 50%' }, at + 0.18);
    tl.to(block, { scaleX: 0, duration: 0.17, ease: 'c36.out' }, at + 0.18);
  }
}
