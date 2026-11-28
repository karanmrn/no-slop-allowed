// UI window — a product screen in clean chrome; a cursor arcs in, clicks, and the view pushes in on the click.
export const meta = {
  label: 'UI window',
  description: 'An app, browser or phone window showing a screenshot (or a tasteful skeleton UI when no image is given). A cursor glides in on an arc to the click point, presses with an accent ripple, then the view pushes in toward it. Self-contained plate, so it also works over footage.',
  bestFor: ['product-demo', 'feature', 'ui', 'walkthrough', 'screenshot'],
  alpha: 'optional',
  props: {
    image: { type: 'string', default: '', description: 'screenshot path/URL (cover-fit, top-aligned). Omit for a skeleton UI' },
    chrome: { type: 'string', default: 'browser', description: '"browser" (dots + URL pill), "app" (dots + centred title) or "phone" (device frame, touch dot instead of a cursor)' },
    url: { type: 'string', default: 'cut36.app', description: 'address shown in the browser URL pill' },
    title: { type: 'string', default: 'Cut36', description: 'window title for chrome "app"' },
    click: { type: '{x,y}', default: null, description: 'click target, 0–1 inside the window content area (the screenshot). Omit to click the skeleton call-to-action; pass false for no cursor (slow push-in only)' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s' },
  },
};

export default async function build({ root, props, tl, gsap, duration, h, W, alpha, onFrame }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  const chrome = ['app', 'phone'].includes(props.chrome) ? props.chrome : 'browser';
  const phone = chrome === 'phone';
  const url = String(props.url || meta.props.url.default).replace(/^https?:\/\//, '');
  const title = String(props.title || meta.props.title.default);
  if (!alpha) root.classList.add('grain');
  const hair = (pct) => `color-mix(in srgb, var(--fg) ${pct}%, transparent)`;

  const WW = phone ? 640 : 936, WH = phone ? 1290 : 1180;
  const left = (W - WW) / 2, top = phone ? 222 : 272;
  const barH = phone ? 0 : 98;

  const riser = h.el('div', { class: 'abs', style: { left: left + 'px', top: top + 'px', width: WW + 'px', height: WH + 'px' } });
  const zoomer = h.el('div', { parent: riser, class: 'fill', style: { willChange: 'transform' } });
  const win = h.el('div', { parent: zoomer, class: 'fill', style: phone
    ? { overflow: 'hidden', borderRadius: '92px', background: 'var(--panel)', border: '14px solid #0c0c0d', outline: `2px solid ${hair(22)}`, boxShadow: '0 80px 140px -60px rgba(0,0,0,0.6), 0 24px 50px -24px rgba(0,0,0,0.35)' }
    : { overflow: 'hidden', borderRadius: 'var(--radius)', background: 'var(--panel)', border: `2px solid ${hair(12)}`, boxShadow: '0 80px 140px -60px rgba(0,0,0,0.6), 0 24px 50px -24px rgba(0,0,0,0.35)' } });

  // --- chrome ---
  const chromeText = [];
  if (!phone) {
    const bar = h.el('div', { parent: win, style: { position: 'absolute', left: '0', right: '0', top: '0', height: barH + 'px', display: 'flex', alignItems: 'center', padding: '0 32px', background: `color-mix(in srgb, var(--fg) 5%, var(--panel))`, borderBottom: `2px solid ${hair(9)}` } });
    const dots = h.el('div', { parent: bar, style: { display: 'flex', gap: '13px', flex: 'none', width: '110px' } });
    for (let i = 0; i < 3; i++) h.el('span', { parent: dots, style: { width: '21px', height: '21px', borderRadius: '50%', background: hair(i === 0 ? 30 : 17) } });
    if (chrome === 'browser') {
      const pill = h.el('div', { parent: bar, class: 'mono', style: { flex: '1', minWidth: '0', height: '58px', margin: '0 22px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '0 26px', borderRadius: 'calc(var(--radius) * 2)', background: hair(7), color: 'var(--muted)', fontSize: '30px', lineHeight: '1' } });
      h.el('span', { parent: pill, html: '<svg width="22" height="26" viewBox="0 0 22 26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="2" y="11" width="18" height="13" rx="3"/><path d="M6 11V7.5a5 5 0 0 1 10 0V11"/></svg>', style: { flex: 'none', opacity: '0.7' } });
      chromeText.push(h.el('span', { parent: pill, text: url, style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }));
    } else {
      chromeText.push(h.el('div', { parent: bar, class: 'nowrap', text: title, style: { flex: '1', minWidth: '0', textAlign: 'center', fontSize: '34px', fontWeight: '600', letterSpacing: '-0.01em', color: hair(78), overflow: 'hidden', textOverflow: 'ellipsis' } }));
    }
    h.el('div', { parent: bar, style: { flex: 'none', width: '110px' } });
  }

  // --- content: skeleton UI underneath, screenshot on top when given ---
  const content = h.el('div', { parent: win, style: { position: 'absolute', left: '0', right: '0', top: barH + 'px', bottom: '0', overflow: 'hidden', background: 'var(--panel)' } });
  const CW = WW - (phone ? 28 : 4), CH = WH - barH - (phone ? 28 : 4);
  const px = phone ? 46 : 60;
  const sk = h.el('div', { parent: content, style: { position: 'absolute', inset: '0', padding: `${phone ? 118 : 54}px ${px}px 0`, display: 'flex', flexDirection: 'column' } });
  const blocks = [];
  const blk = (parent, style) => h.el('div', { parent, style: { flex: 'none', ...style } });
  const r = (k) => `calc(var(--radius) * ${k})`;
  const nav = blk(sk, { display: 'flex', alignItems: 'center', gap: '30px' });
  blk(nav, { width: '54px', height: '54px', background: 'var(--accent)', borderRadius: r(0.4) });
  if (!phone) for (const w of [96, 72, 84]) blk(nav, { width: w + 'px', height: '14px', background: hair(20), borderRadius: '7px' });
  blk(nav, { flex: '1 1 auto' });
  blk(nav, { width: '54px', height: '54px', borderRadius: '50%', background: hair(14) });
  blocks.push(nav);
  blocks.push(blk(sk, { width: '150px', height: '14px', borderRadius: '7px', background: 'color-mix(in srgb, var(--accent) 70%, transparent)', marginTop: phone ? '86px' : '104px' }));
  blocks.push(blk(sk, { width: '88%', height: '58px', borderRadius: r(0.35), background: hair(88), marginTop: '40px' }));
  blocks.push(blk(sk, { width: '56%', height: '58px', borderRadius: r(0.35), background: hair(88), marginTop: '22px' }));
  const para = blk(sk, { marginTop: '54px', display: 'flex', flexDirection: 'column', gap: '20px' });
  for (const w of ['94%', '88%', '52%']) blk(para, { width: w, height: '16px', borderRadius: '8px', background: hair(17) });
  blocks.push(para);
  const ctas = blk(sk, { marginTop: '64px', display: 'flex', gap: '24px' });
  const cta = blk(ctas, { width: phone ? '280px' : '310px', height: '98px', borderRadius: r(0.7), background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' });
  blk(cta, { width: '46%', height: '16px', borderRadius: '8px', background: 'color-mix(in srgb, var(--bg) 62%, transparent)' });
  const ghost = blk(ctas, { width: phone ? '200px' : '230px', height: '98px', borderRadius: r(0.7), border: `2px solid ${hair(24)}`, display: 'flex', alignItems: 'center', justifyContent: 'center' });
  blk(ghost, { width: '44%', height: '16px', borderRadius: '8px', background: hair(34) });
  blocks.push(ctas);
  const grid = blk(sk, { marginTop: phone ? '80px' : '92px', display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: '28px', flex: '1 1 auto', minHeight: '0' });
  for (let i = 0; i < (phone ? 1 : 2); i++) {
    const c = h.el('div', { parent: grid, style: { background: hair(5), border: `2px solid ${hair(9)}`, borderBottom: '0', borderRadius: `${r(0.6)} ${r(0.6)} 0 0`, padding: '26px', display: 'flex', flexDirection: 'column', gap: '20px' } });
    blk(c, { height: '190px', borderRadius: r(0.35), background: i === 0 ? 'color-mix(in srgb, var(--accent) 22%, transparent)' : hair(9) });
    blk(c, { width: '72%', height: '18px', borderRadius: '9px', background: hair(40) });
    blk(c, { width: '48%', height: '14px', borderRadius: '7px', background: hair(17) });
    blocks.push(c);
  }
  let img = null;
  if (props.image) {
    img = h.el('img', { parent: content, attrs: { src: h.asset(props.image) }, style: { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 0' } });
    img.onerror = () => { img.style.display = 'none'; };
  }
  if (phone) h.el('div', { parent: win, style: { position: 'absolute', left: '50%', top: '24px', width: '176px', height: '50px', marginLeft: '-88px', borderRadius: '25px', background: '#050505' } });

  // --- click point (window coordinates) ---
  const hasClick = props.click !== false;
  const k = root.getBoundingClientRect().width / W;
  const zr = zoomer.getBoundingClientRect();
  const rel = (e) => { const b = e.getBoundingClientRect(); return { x0: (b.left - zr.left) / k, y0: (b.top - zr.top) / k, x1: (b.right - zr.left) / k, y1: (b.bottom - zr.top) / k }; };
  const cb = rel(content);
  let cx, cy;
  if (props.click && typeof props.click === 'object') {
    cx = cb.x0 + h.clamp(Number(props.click.x) || 0, 0.02, 0.98) * (cb.x1 - cb.x0);
    cy = cb.y0 + h.clamp(Number(props.click.y) || 0, 0.02, 0.98) * (cb.y1 - cb.y0);
  } else if (img || !hasClick) { cx = WW / 2; cy = cb.y0 + (cb.y1 - cb.y0) * 0.42; }
  else { const b = rel(cta); cx = (b.x0 + b.x1) / 2 + 30; cy = (b.y0 + b.y1) / 2 + 6; }

  // push-in amount, clamped so chrome text never leaves the frame or the platform-safe band
  let S = hasClick ? 1.16 : 1.07;
  for (const e of chromeText) {
    const b = rel(e);
    if (b.y0 < cy) S = Math.min(S, (top + cy - 124) / (cy - b.y0));
    if (b.x0 < cx) S = Math.min(S, (left + cx - 8) / (cx - b.x0));
    if (b.x1 > cx) S = Math.min(S, (W - 8 - left - cx) / (b.x1 - cx));
  }
  S = Math.max(1, S);
  gsap.set(zoomer, { transformOrigin: `${cx}px ${cy}px` });

  // ripple lives inside the content so the window clips it
  const ring = h.el('div', { parent: content, style: { position: 'absolute', left: cx - cb.x0 - 110 + 'px', top: cy - cb.y0 - 110 + 'px', width: '220px', height: '220px', borderRadius: '50%', border: '5px solid var(--accent)', boxShadow: '0 0 0 2px rgba(0,0,0,0.18)', opacity: '0', pointerEvents: 'none' } });
  const flash = h.el('div', { parent: content, style: { position: 'absolute', left: cx - cb.x0 - 60 + 'px', top: cy - cb.y0 - 60 + 'px', width: '120px', height: '120px', borderRadius: '50%', background: 'color-mix(in srgb, var(--accent) 45%, transparent)', opacity: '0', pointerEvents: 'none' } });

  // cursor: outer is placed by onFrame along an arc, inner takes the press
  let curOuter = null, curInner = null;
  if (hasClick) {
    curOuter = h.el('div', { parent: zoomer, style: { position: 'absolute', left: '0', top: '0', width: '0', height: '0', opacity: '0' } });
    curInner = phone
      ? h.el('div', { parent: curOuter, style: { position: 'absolute', left: '-38px', top: '-38px', width: '76px', height: '76px', borderRadius: '50%', background: 'rgba(255,255,255,0.32)', border: '3px solid rgba(255,255,255,0.9)', boxShadow: '0 6px 18px rgba(0,0,0,0.35), 0 0 0 1.5px rgba(0,0,0,0.25)', transformOrigin: '50% 50%' } })
      : h.el('div', { parent: curOuter, html: '<svg width="78" height="78" viewBox="0 0 24 24"><path d="M4 2v17l4.6-4 3 6.6 2.6-1.2-2.9-6.4H17z" fill="#0d0d0d" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>', style: { position: 'absolute', left: '-13px', top: '-6.5px', filter: 'drop-shadow(0 8px 10px rgba(0,0,0,0.38))', transformOrigin: '13px 6.5px' } });
  }

  // --- motion ---
  const out = props.exit !== false && duration > 1.2;
  const end = out ? duration - 0.32 : duration;
  const inDur = Math.min(0.8, duration * 0.3);
  tl.fromTo(riser, { opacity: 0 }, { opacity: 1, duration: inDur * 0.5, ease: 'power2.out' }, 0);
  tl.fromTo(riser, { y: 130, scale: 0.94 }, { y: 0, scale: 1, duration: inDur, ease: 'c36.out', transformOrigin: '50% 60%' }, 0);
  if (!img) tl.from(blocks, { opacity: 0, y: 26, duration: Math.min(0.5, duration * 0.3), stagger: Math.min(0.045, (duration * 0.12) / blocks.length) }, inDur * 0.25);

  if (hasClick) {
    const mv0 = inDur * 0.45;
    const mv1 = mv0 + h.clamp(duration * 0.3, 0.3, 1.15);
    const click = mv1 + 0.05;
    const sx = cx < WW / 2 ? WW * 0.86 : WW * 0.16;
    const sy = cy > WH * 0.68 ? cy - WH * 0.36 : Math.min(WH * 0.97, cy + WH * 0.4);
    const dx = cx - sx, dy = cy - sy;
    const bend = (dx > 0 ? 1 : -1) * 0.24;
    const mx = (sx + cx) / 2 - dy * bend, my = (sy + cy) / 2 + dx * bend;
    const ease = gsap.parseEase('c36.inOut');
    onFrame((t) => {
      const s = ease(h.prog(t, mv0, mv1)), u = 1 - s;
      curOuter.style.transform = `translate(${(u * u * sx + 2 * u * s * mx + s * s * cx).toFixed(2)}px, ${(u * u * sy + 2 * u * s * my + s * s * cy).toFixed(2)}px)`;
    });
    tl.to(curOuter, { opacity: 1, duration: 0.2, ease: 'power2.out' }, mv0);
    tl.to(curInner, { scale: 0.8, duration: 0.09, ease: 'power2.in' }, click).to(curInner, { scale: 1, duration: 0.28, ease: 'c36.out' }, click + 0.1);
    if (!img) tl.to(cta, { scale: 0.95, duration: 0.09, ease: 'power2.in' }, click).to(cta, { scale: 1, duration: 0.36, ease: 'c36.out' }, click + 0.1);
    tl.fromTo(flash, { opacity: 0.9, scale: 0.3 }, { opacity: 0, scale: 1, duration: 0.45, ease: 'power2.out', immediateRender: false }, click + 0.06);
    tl.fromTo(ring, { opacity: 0.95, scale: 0.18 }, { opacity: 0, scale: 1, duration: 0.75, ease: 'c36.out', immediateRender: false }, click + 0.08);
    // push in toward the click, then keep a slow drift alive through the hold
    const p0 = click + 0.1;
    const pDur = h.clamp(end - p0, 0.25, 1.5);
    const S1 = 1 + (S - 1) * 0.82;
    tl.to(zoomer, { scale: S1, duration: pDur, ease: 'c36.inOut' }, p0);
    if (end - (p0 + pDur) > 0.15) tl.to(zoomer, { scale: S, duration: end - (p0 + pDur), ease: 'sine.out' }, p0 + pDur);
  } else {
    tl.to(zoomer, { scale: S, duration: end - inDur * 0.5, ease: 'sine.inOut' }, inDur * 0.5);
  }
  if (out) tl.to(riser, { opacity: 0, scale: 1.04, duration: 0.3, ease: 'c36.in', transformOrigin: '50% 50%' }, duration - 0.32);
}
