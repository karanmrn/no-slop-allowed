// Lower third — name + role, two stacked plates sitting just above the bottom safe zone.
export const meta = {
  label: 'Lower third',
  description: 'Name and role identifier for a person on screen: a solid name plate with an accent role plate tucked under it, wiping in from the left just above the bottom safe zone. Composited over footage.',
  bestFor: ['speaker-id', 'interview', 'talking-head', 'credit'],
  alpha: true,
  props: {
    name: { type: 'string', default: 'Maya Okafor', description: 'person or thing being identified, max ~22 characters' },
    role: { type: 'string', default: 'Founder, Cut36', description: 'short role / descriptor line, max ~34 characters' },
    align: { type: 'string', default: 'left', description: '"left" or "center"' },
    exit: { type: 'boolean', default: true, description: 'wipe out in the last 0.3s' },
  },
};

export default async function build({ root, props, tl, duration, h, W }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const name = String(props.name || meta.props.name.default);
  const role = props.role === undefined ? meta.props.role.default : String(props.role || '');
  const center = props.align === 'center';
  const maxW = W - 84 - 150; // keep clear of the right-hand action rail

  const wrap = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', width: (center ? W - 168 : maxW) + 'px', bottom: 'calc(var(--safe-bottom) + 28px)', display: 'flex', flexDirection: 'column', alignItems: center ? 'center' : 'flex-start' } });

  const namePlate = h.el('div', { parent: wrap, style: { background: 'var(--bg)', boxShadow: '0 0 0 2px color-mix(in srgb, var(--fg) 16%, transparent), 0 22px 50px rgba(0,0,0,0.32)', borderRadius: 'calc(var(--radius) * 0.4)', padding: '18px 34px 22px', overflow: 'hidden', position: 'relative', zIndex: 2 } });
  const nameEl = h.el('div', { parent: namePlate, class: 'nowrap', text: name, style: { fontFamily: 'var(--font-display)', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', letterSpacing: '-0.015em', lineHeight: '1.08', color: 'var(--fg)' } });
  const clampText = (elm, w) => { if (elm.scrollWidth > w + 1) Object.assign(elm.style, { maxWidth: w + 'px', overflow: 'hidden', textOverflow: 'ellipsis' }); }; // over-long copy truncates instead of leaving the frame
  h.fit(nameEl, maxW - 68, 110, { min: 34, max: 78 });
  clampText(nameEl, maxW - 68);

  let rolePlate = null, roleEl = null;
  if (role) {
    rolePlate = h.el('div', { parent: wrap, style: { background: 'var(--accent)', borderRadius: 'calc(var(--radius) * 0.3)', padding: '13px 26px 13px', marginTop: '-6px', marginLeft: center ? '0' : '22px', overflow: 'hidden', position: 'relative', zIndex: 3, boxShadow: '0 14px 30px rgba(0,0,0,0.25)' } });
    roleEl = h.el('div', { parent: rolePlate, class: 'mono nowrap', text: role, style: { textTransform: 'uppercase', letterSpacing: '0.1em', lineHeight: '1.15', color: 'var(--bg)', fontWeight: 700 } });
    h.fit(roleEl, maxW - 80, 60, { min: 30, max: 32 });
    clampText(roleEl, maxW - 80);
  }

  // --- motion ---
  const k = Math.min(1, duration / 1.6);
  const hidden = center ? 'inset(0% 50% 0% 50%)' : 'inset(0% 100% 0% 0%)';
  const shown = 'inset(-40% -10% -60% -10%)'; // negative insets so the shadow is not clipped once open
  tl.fromTo(namePlate, { clipPath: hidden }, { clipPath: shown, duration: 0.5 * k, ease: 'c36.snap' }, 0);
  tl.from(nameEl, { yPercent: 120, duration: 0.55 * k }, 0.12 * k);
  if (rolePlate) {
    tl.fromTo(rolePlate, { clipPath: hidden }, { clipPath: shown, duration: 0.45 * k, ease: 'c36.snap' }, 0.2 * k);
    tl.from(roleEl, { x: center ? 0 : -28, opacity: 0, duration: 0.45 * k }, 0.3 * k);
  }
  if (props.exit !== false && duration > 1.1) {
    const at = duration - 0.32;
    if (rolePlate) tl.to(rolePlate, { clipPath: hidden, duration: 0.22, ease: 'c36.in' }, at);
    tl.to(namePlate, { clipPath: hidden, duration: 0.26, ease: 'c36.in' }, at + 0.05);
  }
}
