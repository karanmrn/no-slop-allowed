// Stat counter — one giant number counts up out of a mask; a hairline, a plain-language label and an optional delta chip.
export const meta = {
  label: 'Stat counter',
  description: 'A huge number counting up (thousands separators, optional prefix/suffix in the accent colour) set left on an editorial hairline, with one line of label copy and an optional small delta chip. Digits sit in fixed-width cells so nothing jitters while it counts.',
  bestFor: ['stat', 'metric', 'traction', 'proof', 'result'],
  alpha: false,
  props: {
    value: { type: 'number', default: 48200, description: 'the number to land on' },
    from: { type: 'number', default: 0, description: 'number to count from' },
    prefix: { type: 'string', default: '', description: 'short prefix, e.g. "$"' },
    suffix: { type: 'string', default: '', description: 'short suffix, e.g. "%", "x", "M", "ms"' },
    decimals: { type: 'number', default: 0, description: 'decimal places (0–3)' },
    label: { type: 'string', default: 'renders shipped in week one', description: 'one short line saying what the number is' },
    delta: { type: 'string', default: '+38% week over week', description: 'optional chip under the label; a leading "-" points the arrow down. Omit for none (the default chip only shows with the default value)' },
    kicker: { type: 'string', default: '', description: 'tiny mono label above the number (e.g. "WEEK ONE")' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s' },
  },
};

export default async function build({ root, props, tl, gsap, duration, h, W, H, alpha, onFrame }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  const D = meta.props;
  const demo = props.value == null;
  const value = Number(demo ? D.value.default : props.value) || 0;
  const from = Number(props.from ?? 0) || 0;
  const decimals = h.clamp(Math.round(Number(props.decimals ?? 0)) || 0, 0, 3);
  const prefix = String(props.prefix ?? '');
  const suffix = String(props.suffix ?? '');
  const label = String(props.label ?? (demo ? D.label.default : ''));
  const delta = String(props.delta ?? (demo ? D.delta.default : ''));
  const kicker = String(props.kicker || '');
  const fmt = (v) => v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  if (!alpha) root.classList.add('grain');

  const maxW = W - h.safe.x * 2;
  const wrap = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', right: 'var(--safe-x)', top: '0', bottom: '0', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', paddingBottom: '150px' } });

  let kickerEl = null;
  if (kicker) kickerEl = h.el('div', { parent: wrap, class: 'mono', text: kicker, style: { fontSize: '30px', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: '36px' } });

  // --- the number: prefix · digit cells · suffix, on one baseline inside a mask ---
  const mask = h.el('div', { parent: wrap, class: 'line-mask', style: { padding: '0.08em 0 0.14em', margin: '-0.08em 0 -0.08em', maxWidth: '100%' } });
  const row = h.el('div', { parent: mask, class: 'display nowrap', style: { display: 'flex', width: 'max-content', alignItems: 'baseline', fontWeight: 'var(--display-weight)', fontSize: '200px', fontVariantNumeric: 'tabular-nums lining-nums', letterSpacing: '-0.03em' } });
  const affix = (text, side) => h.el('span', { parent: row, text, style: { fontSize: '0.46em', color: 'var(--accent)', letterSpacing: '0', [side === 'pre' ? 'marginRight' : 'marginLeft']: '0.08em' } });
  if (prefix) affix(prefix, 'pre');
  const num = h.el('span', { parent: row, style: { display: 'inline-block', whiteSpace: 'nowrap' } });
  if (suffix) affix(suffix, 'suf');

  // widest digit of the display face, in em — every digit gets this cell so the count never shimmies sideways
  const probe = h.el('span', { parent: num, style: { position: 'absolute', visibility: 'hidden' } });
  let dw = 0;
  for (const d of '0123456789') { probe.textContent = d; dw = Math.max(dw, probe.offsetWidth); }
  probe.remove();
  const cellEm = (dw / 200).toFixed(4) + 'em';

  const cells = [];
  let shown = null;
  // while counting, digits sit in equal cells; the moment the final figure shows it relaxes to its natural spacing
  let finalStr = null;
  function setNum(str) {
    if (str === shown) return;
    shown = str;
    const natural = str === finalStr;
    while (cells.length < str.length) cells.push(h.el('span', { parent: num, style: { display: 'inline-block', textAlign: 'center' } }));
    cells.forEach((c, i) => {
      const ch = str[i] || '';
      if (c.textContent !== ch) c.textContent = ch;
      c.style.display = ch ? 'inline-block' : 'none';
      c.style.width = !natural && /\d/.test(ch) ? cellEm : 'auto';
    });
  }
  const a = fmt(from), b = fmt(value);
  setNum(a.length > b.length ? a : b);
  // the mask takes the fitted size so its em padding (room for ascenders/descenders) scales with the number
  mask.style.fontSize = h.fit(row, maxW, H * 0.22, { min: 84, max: 340 }) + 'px';
  row.style.fontSize = '1em';
  finalStr = b;
  shown = null;
  setNum(a);

  const rule = h.el('div', { parent: wrap, style: { width: '100%', height: '2px', background: 'color-mix(in srgb, var(--fg) 30%, transparent)', margin: '44px 0 40px', transformOrigin: '0 50%' } });

  let labelEl = null;
  if (label) labelEl = h.el('div', { parent: wrap, text: label, style: { fontSize: '54px', fontWeight: '500', lineHeight: '1.18', letterSpacing: '-0.01em', maxWidth: '800px' } });

  let chip = null;
  if (delta) {
    const down = /^\s*[-−–↓]/.test(delta);
    chip = h.el('div', { parent: wrap, class: 'mono', style: { display: 'inline-flex', alignItems: 'center', gap: '16px', marginTop: '48px', padding: '15px 28px 15px 22px', fontSize: '30px', letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--accent)', background: 'color-mix(in srgb, var(--accent) 13%, transparent)', border: '2px solid color-mix(in srgb, var(--accent) 50%, transparent)', borderRadius: 'var(--radius)', transformOrigin: '0 50%', maxWidth: '100%' } });
    h.el('span', { parent: chip, html: `<svg width="20" height="18" viewBox="0 0 20 18"><path d="${down ? 'M1 2h18L10 17z' : 'M1 16h18L10 1z'}" fill="currentColor"/></svg>`, style: { flex: 'none' } });
    h.el('span', { parent: chip, text: delta.replace(/^\s*[↑↓]\s*/, ''), style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } });
  }

  // --- motion ---
  const t0 = Math.min(0.12, duration * 0.06);
  const t1 = t0 + h.clamp(duration * 0.55, 0.5, 1.6);
  const inDur = Math.min(0.7, duration * 0.32);
  const ease = gsap.parseEase('expo.out');
  onFrame((t) => setNum(fmt(from + (value - from) * ease(h.prog(t, t0, t1)))));

  if (kickerEl) tl.from(kickerEl, { opacity: 0, y: 16, duration: 0.4 }, 0);
  tl.from(row, { yPercent: 130, duration: inDur, ease: 'c36.out' }, t0);
  tl.from(rule, { scaleX: 0, duration: Math.min(0.9, duration * 0.4), ease: 'c36.inOut' }, t0 + inDur * 0.2);
  if (labelEl) tl.from(labelEl, { opacity: 0, y: 28, duration: Math.min(0.5, duration * 0.3) }, t0 + inDur * 0.55);
  if (chip) tl.from(chip, { opacity: 0, y: 18, scale: 0.92, duration: Math.min(0.5, duration * 0.3), ease: 'c36.out' }, Math.max(t0 + inDur * 0.8, t1 - 0.3));
  tl.fromTo(wrap, { scale: 1 }, { scale: 1.03, duration, ease: 'none', transformOrigin: '20% 50%' }, 0);

  if (props.exit !== false && duration > 1.2) {
    tl.to(row, { yPercent: -130, duration: 0.3, ease: 'c36.in' }, duration - 0.34);
    tl.to(rule, { scaleX: 0, transformOrigin: '100% 50%', duration: 0.28, ease: 'c36.in' }, duration - 0.32);
    tl.to([kickerEl, labelEl, chip].filter(Boolean), { opacity: 0, duration: 0.2, ease: 'power2.in' }, duration - 0.28);
  }
}
