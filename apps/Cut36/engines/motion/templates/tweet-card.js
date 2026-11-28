// Tweet card — a social post floats in with a slight 3D tilt; the metrics count up and reposts take the accent.
export const meta = {
  label: 'Tweet card',
  description: 'A social post card (avatar initials or image, name, handle, post text with @mentions/#tags accented) that floats in on a slight 3D tilt and drifts through the hold. Repost, like and view counters count up in compact form (12.4K / 2.1M); reposts are emphasised and the icon gives one spin as the count lands. Self-contained plate, so it also works over footage.',
  bestFor: ['social-proof', 'launch', 'reaction', 'quote', 'virality'],
  alpha: 'optional',
  props: {
    name: { type: 'string', default: 'Cut36', description: 'display name' },
    handle: { type: 'string', default: '@cut36', description: 'handle, with or without the @' },
    text: { type: 'string', default: 'Introducing Cut36.\n\nDescribe the film. Get the cut — scripted, shot, scored and captioned in one pass.', description: 'post body, up to ~240 characters; \\n for line breaks' },
    avatar: { type: 'string', default: '', description: 'avatar image path/URL; omit for initials on the accent colour' },
    verified: { type: 'boolean', default: true, description: 'show the small check badge after the name' },
    time: { type: 'string', default: '', description: 'optional small timestamp line, e.g. "9:41 AM · Nov 28"' },
    reposts: { type: 'number', default: 12400, description: 'repost count (emphasised)' },
    likes: { type: 'number', default: 86200, description: 'like count' },
    views: { type: 'number', default: 2100000, description: 'view count' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s' },
  },
};

function compact(v) {
  const trim = (n, d) => String(Number(n.toFixed(d)));
  if (v >= 1e9) return trim(v / 1e9, 1) + 'B';
  if (v >= 1e6) return trim(v / 1e6, v >= 1e8 ? 0 : 1) + 'M';
  if (v >= 1e3) return trim(v / 1e3, v >= 1e5 ? 0 : 1) + 'K';
  return String(Math.round(v));
}

const ICONS = {
  reposts: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  likes: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  views: '<line x1="6" y1="20" x2="6" y2="13"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="18" y1="20" x2="18" y2="9"/>',
};

export default async function build({ root, props, tl, gsap, duration, h, alpha, onFrame }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  const D = meta.props;
  const demo = props.text == null && props.name == null;
  const pick = (k) => props[k] ?? (demo ? D[k].default : k === 'verified' ? true : '');
  const name = String(pick('name') || 'Someone');
  const handle = '@' + String(pick('handle') || name).replace(/^@/, '').replace(/\s+/g, '').toLowerCase();
  const text = String(pick('text') || '');
  const count = (k) => (props[k] != null ? Math.max(0, Number(props[k]) || 0) : demo ? D[k].default : null);
  const metrics = ['reposts', 'likes', 'views'].map((k) => ({ k, value: count(k) })).filter((m) => m.value != null);
  if (!alpha) root.classList.add('grain');

  const hair = (pct) => `color-mix(in srgb, var(--fg) ${pct}%, transparent)`;
  const stage = h.el('div', { class: 'fill', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)', perspective: '1700px', perspectiveOrigin: '50% 45%' } });
  const card = h.el('div', { parent: stage, style: { width: '912px', padding: '60px 58px 50px', background: 'var(--panel)', border: `2px solid ${hair(11)}`, borderRadius: 'var(--radius)', boxShadow: `0 70px 120px -50px rgba(0,0,0,0.55), 0 18px 40px -18px rgba(0,0,0,0.3)${alpha ? ', 0 0 0 1px rgba(0,0,0,0.25)' : ''}`, willChange: 'transform' } });
  const innerW = 912 - 58 * 2 - 4;

  // --- header ---
  const head = h.el('div', { parent: card, style: { display: 'flex', alignItems: 'center', gap: '28px' } });
  const av = h.el('div', { parent: head, style: { flex: 'none', width: '116px', height: '116px', borderRadius: '50%', overflow: 'hidden', background: 'var(--accent)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontWeight: 'var(--display-weight)', fontSize: '46px', letterSpacing: '-0.02em', lineHeight: '1' } });
  if (props.avatar) {
    const img = h.el('img', { parent: av, attrs: { src: h.asset(props.avatar) }, style: { width: '100%', height: '100%', objectFit: 'cover' } });
    img.onerror = () => { img.remove(); av.textContent = initials(name); };
  } else av.textContent = initials(name);
  const who = h.el('div', { parent: head, style: { minWidth: '0', flex: '1' } });
  const nameRow = h.el('div', { parent: who, style: { display: 'flex', alignItems: 'center', gap: '14px' } });
  const nameEl = h.el('div', { parent: nameRow, class: 'nowrap', text: name, style: { fontSize: '46px', fontWeight: '700', letterSpacing: '-0.015em', lineHeight: '1.1', overflow: 'hidden', textOverflow: 'ellipsis' } });
  if (pick('verified') !== false) h.el('span', { parent: nameRow, html: '<svg width="40" height="40" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" style="fill:var(--accent)"/><path d="M7.6 12.4l3 3 5.8-6.4" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="stroke:var(--panel)"/></svg>', style: { flex: 'none' } });
  h.fit(nameEl, innerW - 116 - 28 - 60, Infinity, { min: 32, max: 46 });
  h.el('div', { parent: who, class: 'nowrap', text: handle, style: { fontSize: '34px', color: 'var(--muted)', marginTop: '8px', overflow: 'hidden', textOverflow: 'ellipsis' } });

  // --- body ---
  const body = h.el('div', { parent: card, style: { marginTop: '46px', fontWeight: '500', lineHeight: '1.3', letterSpacing: '-0.012em', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', width: innerW + 'px' } });
  for (const tok of text.split(/(\s+)/)) {
    if (/^[@#][\w.]+|^https?:\/\//.test(tok)) h.el('span', { parent: body, text: tok, style: { color: 'var(--accent)' } });
    else body.appendChild(document.createTextNode(tok));
  }
  h.fit(body, innerW, 660, { min: 32, max: text.length < 70 ? 66 : 56 });

  if (props.time) h.el('div', { parent: card, class: 'mono nowrap', text: String(props.time), style: { fontSize: '30px', color: 'var(--muted)', marginTop: '38px', letterSpacing: '0.02em', overflow: 'hidden', textOverflow: 'ellipsis' } });

  // --- metrics ---
  const rule = h.el('div', { parent: card, style: { height: '2px', background: hair(12), margin: '44px 0 38px', transformOrigin: '0 50%' } });
  const row = h.el('div', { parent: card, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: innerW + 'px', transformOrigin: '0 50%' } });
  for (const m of metrics) {
    const big = m.k === 'reposts';
    m.cell = h.el('div', { parent: row, style: { display: 'flex', alignItems: 'center', gap: big ? '18px' : '16px', color: big ? 'var(--accent)' : hair(72) } });
    const s = big ? 54 : 42;
    m.icon = h.el('span', { parent: m.cell, html: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${big ? 2.3 : 2}" stroke-linecap="round" stroke-linejoin="round">${ICONS[m.k]}</svg>`, style: { flex: 'none', display: 'block' } });
    m.num = h.el('span', { parent: m.cell, text: compact(m.value), style: { fontSize: big ? '54px' : '42px', fontWeight: big ? '800' : '600', letterSpacing: '-0.02em', lineHeight: '1', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', transformOrigin: '0 50%' } });
  }
  if (!metrics.length) { rule.remove(); row.remove(); }
  else {
    // lock each cell to its final width so neighbours never shift while the numbers count; shrink the row if a wide face overflows
    let total = 0;
    for (const m of metrics) { const w = m.cell.offsetWidth + 6; m.cell.style.width = w + 'px'; m.cell.style.flex = 'none'; total += w; }
    if (metrics.length < 3) { row.style.justifyContent = 'flex-start'; row.style.gap = '72px'; }
    const need = total + (metrics.length - 1) * 40;
    if (need > innerW) { const f = innerW / need; row.style.width = need + 'px'; row.style.transform = `scale(${f.toFixed(4)})`; row.style.marginRight = innerW - need + 'px'; }
  }

  // --- motion ---
  const out = props.exit !== false && duration > 1.2;
  const inDur = Math.min(0.95, duration * 0.4);
  const holdEnd = out ? duration - 0.32 : duration;
  const cStart = Math.min(0.4, duration * 0.2);
  const cEnd = cStart + h.clamp(duration * 0.5, 0.45, 1.8);
  const ease = gsap.parseEase('power3.out');
  onFrame((t) => metrics.forEach((m, i) => { m.num.textContent = compact(Math.round(m.value * ease(h.prog(t, cStart + i * 0.07, cEnd + i * 0.07)))); }));

  tl.fromTo(card, { opacity: 0 }, { opacity: 1, duration: inDur * 0.45, ease: 'power2.out' }, 0);
  tl.fromTo(card, { y: 170, rotationX: 24, rotationY: -20, rotationZ: -2, scale: 0.9 }, { y: 0, rotationX: 5, rotationY: -8, rotationZ: 0, scale: 1, duration: inDur, ease: 'c36.out' }, 0);
  if (holdEnd - inDur > 0.1) tl.to(card, { rotationX: -2, rotationY: 6, y: -14, duration: holdEnd - inDur, ease: 'sine.inOut' }, inDur);
  if (metrics.length) {
    tl.from(rule, { scaleX: 0, duration: Math.min(0.7, duration * 0.35), ease: 'c36.inOut' }, cStart * 0.6);
    tl.from(metrics.map((m) => m.cell), { opacity: 0, y: 16, duration: 0.4, stagger: 0.07 }, cStart);
    const rp = metrics.find((m) => m.k === 'reposts');
    if (rp) {
      const spin = Math.min(0.75, duration * 0.4);
      const at = Math.max(cStart, Math.min(cEnd - spin * 0.6, holdEnd - spin));
      tl.to(rp.icon, { rotation: 360, duration: spin, ease: 'c36.inOut', transformOrigin: '50% 50%' }, at);
      tl.to(rp.num, { scale: 1.12, duration: 0.14, ease: 'power2.out' }, at + spin * 0.62).to(rp.num, { scale: 1, duration: 0.4, ease: 'c36.out' }, at + spin * 0.62 + 0.14);
    }
  }
  if (out) tl.to(card, { opacity: 0, y: -110, rotationX: -14, scale: 0.96, duration: 0.3, ease: 'c36.in' }, duration - 0.32);
}

function initials(name) {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  const s = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || '?').slice(0, 2);
  return s.toUpperCase();
}
