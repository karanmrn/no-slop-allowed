// Line reveal — the launch-film statement. Whole lines rise out of masks, slowly and in order.
export const meta = {
  label: 'Line reveal',
  description: 'Calm, big statement typography: 1–4 lines rise out of masks one after another ("Introducing / Cut36."). Optional small kicker above; one emphasis word is set in accent italic serif (or plain accent in all-caps kits). Slower and quieter than kinetic-title.',
  bestFor: ['launch-statement', 'intro', 'manifesto', 'section-break', 'tagline'],
  alpha: 'optional',
  props: {
    lines: { type: 'string[]', default: ['Introducing', 'Cut36.'], description: '1–4 short lines, max ~18 characters each' },
    kicker: { type: 'string', default: '', description: 'tiny label above the statement (e.g. "NOW IN BETA")' },
    emphasis: { type: 'string', default: '', description: 'one word from the lines to set in accent / italic serif' },
    align: { type: 'string', default: 'left', description: '"left" or "center"' },
    exit: { type: 'boolean', default: true, description: 'lines slide away in the last 0.3s' },
  },
};

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export default async function build({ root, props, tl, duration, h, W, H, alpha, style }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const usingDefault = !(props.lines && props.lines.length);
  const lines = (usingDefault ? meta.props.lines.default : props.lines).slice(0, 4).map(String);
  const emph = norm(props.emphasis || (usingDefault ? 'Cut36' : ''));
  const center = props.align === 'center';
  const serifEmph = style.displayCase !== 'uppercase'; // caps / pixel kits keep their own face and just take the accent
  if (!alpha) root.classList.add('grain');

  const wrap = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', right: 'var(--safe-x)', top: '0', bottom: '0', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: center ? 'center' : 'flex-start', textAlign: center ? 'center' : 'left', paddingBottom: '170px' } });

  let kicker = null, kdot = null, ktext = null;
  if (props.kicker) {
    kicker = h.el('div', { parent: wrap, style: { display: 'flex', alignItems: 'center', gap: '18px', marginBottom: '52px' } });
    kdot = h.el('div', { parent: kicker, style: { width: '14px', height: '14px', background: 'var(--accent)', borderRadius: 'calc(var(--radius) * 0.2)' } });
    ktext = h.el('div', { parent: kicker, class: 'mono nowrap', text: props.kicker, style: { fontSize: '30px', letterSpacing: '0.18em', textTransform: 'uppercase', color: alpha ? 'var(--fg)' : 'var(--muted)', textShadow: alpha ? '0 2px 14px rgba(0,0,0,0.75)' : 'none' } });
  }

  const block = h.el('div', { parent: wrap, class: 'display', style: { fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', width: '100%', lineHeight: '1.0', textShadow: alpha ? '0 4px 40px rgba(0,0,0,0.45)' : 'none' } });
  const maxW = W - 84 * 2 - 8;
  const lineEls = lines.map((text) => {
    // generous mask padding so descenders and italic overhang are never shaved
    const mask = h.el('div', { parent: block, class: 'line-mask', style: { padding: '0.1em 0.08em 0.2em', margin: '-0.1em -0.08em -0.14em' } });
    const line = h.el('div', { parent: mask, class: 'nowrap', style: { display: 'inline-block' } });
    const words = text.split(/\s+/).filter(Boolean);
    words.forEach((w, i) => {
      const span = h.el('span', { parent: line, text: w + (i < words.length - 1 ? ' ' : ''), style: { whiteSpace: 'pre' } });
      if (emph && norm(w) === emph) {
        span.style.color = 'var(--accent)';
        if (serifEmph) Object.assign(span.style, { fontFamily: '"Instrument Serif", serif', fontStyle: 'italic', fontWeight: '400', letterSpacing: '-0.01em', fontSize: '1.07em', lineHeight: '0.9' });
      }
    });
    return line;
  });
  let size = 400;
  for (const l of lineEls) size = Math.min(size, h.fit(l, maxW, H * 0.2, { min: 56, max: 236 }));
  for (const l of lineEls) l.style.fontSize = size + 'px';

  // --- motion ---
  const n = lineEls.length;
  const inDur = Math.max(0.4, Math.min(1.0, duration * 0.38));
  const stagger = Math.min(0.2, (duration * 0.3) / Math.max(1, n));
  const t0 = kicker ? Math.min(0.22, duration * 0.08) : 0.04;
  if (kicker) {
    tl.from(kdot, { scale: 0, duration: 0.4, ease: 'back.out(2)' }, 0);
    tl.from(ktext, { opacity: 0, x: -14, duration: 0.5 }, 0.05);
  }
  tl.from(lineEls, { yPercent: 112, duration: inDur, ease: 'c36.out', stagger }, t0);
  tl.fromTo(wrap, { scale: 1 }, { scale: 1.03, duration, ease: 'none', transformOrigin: center ? '50% 45%' : '15% 45%' }, 0);
  if (props.exit !== false && duration > 1.4) {
    tl.to(lineEls, { yPercent: -112, duration: 0.3, ease: 'c36.in', stagger: 0.03 }, duration - 0.3 - 0.03 * (n - 1) - 0.02);
    if (kicker) tl.to(kicker, { opacity: 0, duration: 0.2 }, duration - 0.3);
  }
}
