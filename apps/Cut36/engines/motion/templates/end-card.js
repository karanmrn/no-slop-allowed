// End card — the typographic playbook.
// Five finished treatments, each exact every time. The film chooses one (and varies between films):
//   over     the type lands over the film's own last frame, blurred and dimmed — never a cut to a dead card
//   stack    giant condensed lines slam in and fill the frame, one on an accent block
//   wipe     an accent field wipes up; the name knocks out of it; a call-to-action pill
//   marquee  bands of the name run in opposite directions behind a centred lockup
//   lockup   the calm one: mark, name, hairline, line — precise and still
import { useBrand, ending } from '../runtime/brandkit.js';

export const meta = {
  label: 'End card',
  description: 'The closing card. With a brand kit it is built from the brand\'s own logo, headline face, colours and button: variant "packshot" (real product on the brand colour — needs product), "screen" (headline + real capture in a frame — needs screen), "logo" (the real logo, one line, where to go), "over" (logo and line over the film\'s blurred last frame — needs bg). House variants: "stack" (giant stacked lines), "wipe" (accent field + knockout name), "marquee" (running name bands), "lockup" (calm mark and name). Holds for the whole duration.',
  bestFor: ['end-card', 'payoff'],
  alpha: false,
  props: {
    variant: { type: 'string', default: 'lockup', description: '"packshot" | "screen" | "logo" | "over" | "stack" | "wipe" | "marquee" | "lockup"' },
    brand: { type: 'object', default: null, description: 'brand kit from site research: { bg, fg, accent, font, bodyFont, logo, button }' },
    product: { type: 'string', default: '', description: 'path to a real product image for "packshot"' },
    cutout: { type: 'boolean', default: false, description: 'true when product is a cut-out with transparency' },
    screen: { type: 'string', default: '', description: 'path to a real capture for "screen"' },
    screenPortrait: { type: 'boolean', default: true, description: 'the capture is a phone capture' },
    look: { type: 'string', default: 'editorial', description: '"editorial" | "poster" — how the name is set when there is no logo' },
    wordmark: { type: 'string', default: 'Cut36', description: 'the name' },
    cta: { type: 'string', default: '', description: 'one line, ≤ 5 words' },
    handle: { type: 'string', default: '', description: 'domain or @handle' },
    logo: { type: 'string', default: '', description: 'path to a logo image (optional)' },
    bg: { type: 'string', default: '', description: 'path to a frame of the film for the "over" variant' },
    lines: { type: 'string[]', default: [], description: 'for "stack": 2–4 short lines (defaults to the cta and the name)' },
  },
};

export default async function build(ctx) {
  const { root, props, tl, duration: D, h, W, H, onFrame } = ctx;
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  const name = String(props.wordmark || 'Cut36').trim();
  const cta = String(props.cta || '').trim();
  const handle = String(props.handle || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').trim();
  const B = await useBrand(ctx, props.brand || null, { look: props.look || 'editorial' });
  if (props.brand) B.setVars(root);
  let variant = ['packshot', 'screen', 'logo', 'over', 'stack', 'wipe', 'marquee', 'lockup'].includes(props.variant) ? props.variant : (props.brand ? 'logo' : 'lockup');
  if (variant === 'over' && !props.bg) variant = props.brand ? 'logo' : 'lockup';
  if (['packshot', 'screen', 'logo'].includes(variant) || (variant === 'over' && props.brand)) {
    // the brand ending: the same code the canvas film ends on
    const box = h.el('div', { style: { position: 'absolute', inset: '0', overflow: 'hidden' } });
    ending({ h, W, H }, box, { variant, name, cta, handle, product: props.product, cutout: !!props.cutout, screen: props.screen, screenPortrait: props.screenPortrait !== false, bg: props.bg, look: props.look }, B, tl, 0, D);
    return;
  }
  const IN = Math.min(0.7, D * 0.3);
  const css = h.el('style', { parent: document.head });
  const pill = (parent, dark) => !handle ? null : props.brand ? B.pill(parent, handle, dark ? B.field('accent') : B.field('paper'), { size: 40 }) : h.el('div', { parent, class: 'ec-pill', html: `<span>${handle}</span><i>→</i>`, style: dark ? { background: 'var(--bg)', color: 'var(--fg)' } : {} });
  const giant = props.brand ? B.poster.family : '"Anton","Bebas Neue",sans-serif';
  css.textContent = `
    .ec{position:absolute;inset:0;overflow:hidden;font-family:var(--font-body);color:var(--fg)}
    .ec-pill{display:inline-flex;align-items:center;gap:22px;padding:22px 34px 22px 38px;border-radius:999px;background:var(--fg);color:var(--bg);font:600 40px/1 var(--font-body);letter-spacing:-.01em}
    .ec-pill i{font-style:normal;display:inline-flex;width:54px;height:54px;border-radius:50%;align-items:center;justify-content:center;background:var(--accent);color:#000;font-size:34px}
    .ec-kick{font:500 28px/1 var(--font-mono);letter-spacing:.22em;text-transform:uppercase}
    .ec-mask{display:block;overflow:hidden;padding:.08em 0 .14em;margin:-.08em 0 -.14em}`;
  const ec = h.el('div', { class: 'ec' });

  if (variant === 'over') {
    const bg = h.el('img', { parent: ec, attrs: { src: h.asset(props.bg) }, style: { position: 'absolute', inset: '-6%', width: '112%', height: '112%', objectFit: 'cover', filter: 'blur(26px) saturate(1.1)' } });
    h.el('div', { parent: ec, style: { position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,.50) 0%, rgba(0,0,0,.62) 45%, rgba(0,0,0,.86) 100%)' } });
    const col = h.el('div', { parent: ec, style: { position: 'absolute', left: '84px', right: '84px', top: '0', bottom: '0', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', paddingBottom: '150px', color: '#fff' } });
    const kick = h.el('div', { parent: col, class: 'ec-kick', text: handle || ' ', style: { color: 'rgba(255,255,255,.72)', marginBottom: '40px' } });
    const m = h.el('span', { parent: col, class: 'ec-mask' });
    const big = h.el('span', { parent: m, class: 'display nowrap', text: name, style: { display: 'inline-block', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', letterSpacing: '-.03em', lineHeight: '.92' } });
    h.fit(big, W - 168, 300, { min: 90, max: 250 });
    const bar = h.el('div', { parent: col, style: { width: '132px', height: '8px', background: 'var(--accent)', margin: '46px 0 40px', transformOrigin: '0 50%' } });
    const line = cta ? h.el('div', { parent: col, text: cta, style: { font: '500 62px/1.12 var(--font-body)', letterSpacing: '-.02em', maxWidth: '860px', marginBottom: '56px' } }) : null;
    const p = pill(col);
    tl.fromTo(bg, { scale: 1.12 }, { scale: 1.0, duration: D, ease: 'none' }, 0);
    tl.from(kick, { autoAlpha: 0, y: 14, duration: 0.4 }, 0.05);
    tl.from(big, { yPercent: 112, duration: IN, ease: 'c36.out' }, 0.1);
    tl.from(bar, { scaleX: 0, duration: 0.5, ease: 'c36.snap' }, 0.1 + IN * 0.6);
    if (line) tl.from(line, { autoAlpha: 0, y: 26, duration: 0.5 }, 0.1 + IN * 0.8);
    if (p) tl.from(p, { autoAlpha: 0, y: 26, scale: 0.94, duration: 0.5, ease: 'back.out(1.5)' }, 0.1 + IN);
  } else if (variant === 'stack') {
    ec.style.background = 'var(--bg)';
    let lines = (props.lines || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 4);
    if (!lines.length) { const w = cta.replace(/[.!]+$/, '').split(/\s+/).filter(Boolean); lines = w.length > 2 ? [w.slice(0, Math.ceil(w.length / 2)).join(' '), w.slice(Math.ceil(w.length / 2)).join(' '), name] : [...(cta ? [cta.replace(/[.!]+$/, '')] : []), name]; }
    const col = h.el('div', { parent: ec, style: { position: 'absolute', left: '60px', right: '60px', top: '230px', bottom: '430px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '14px' } });
    const rows = lines.map((t, i) => {
      const last = i === lines.length - 1;
      const row = h.el('div', { parent: col, style: { overflow: 'hidden', background: last ? 'var(--accent)' : 'transparent', padding: last ? '14px 22px 4px' : '0', margin: last ? '10px -6px 0' : '0', transformOrigin: '0 50%' } });
      const s = h.el('div', { parent: row, class: 'nowrap', text: t.toUpperCase(), style: { fontFamily: giant, lineHeight: '.9', letterSpacing: '-.005em', color: last ? '#000' : 'var(--fg)', display: 'inline-block', transformOrigin: '0 100%' } });
      h.fit(s, W - 120 - (last ? 44 : 0), 420, { min: 110, max: 380 });
      return { row, s, last };
    });
    const foot = h.el('div', { parent: ec, class: 'ec-kick', text: handle, style: { position: 'absolute', left: '60px', bottom: '430px', color: 'var(--muted)' } });
    rows.forEach((r, i) => { const at = 0.06 + i * Math.min(0.2, (D * 0.4) / rows.length); tl.from(r.s, { yPercent: 105, duration: 0.42, ease: 'c36.snap' }, at); if (r.last) tl.from(r.row, { scaleX: 0, duration: 0.36, ease: 'c36.snap' }, at - 0.04); });
    tl.from(foot, { autoAlpha: 0, duration: 0.4 }, 0.1 + rows.length * 0.2);
    tl.fromTo(col, { scale: 1 }, { scale: 1.03, duration: D, ease: 'none', transformOrigin: '10% 50%' }, 0);
  } else if (variant === 'wipe') {
    ec.style.background = 'var(--bg)';
    const top = h.el('div', { parent: ec, style: { position: 'absolute', left: '84px', right: '84px', top: '250px', height: '520px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' } });
    const kick = h.el('div', { parent: top, class: 'ec-kick', text: handle || ' ', style: { color: 'var(--muted)', marginBottom: '34px' } });
    const line = h.el('div', { parent: top, text: cta || name, style: { font: '600 84px/1.04 var(--font-body)', letterSpacing: '-.03em' } });
    const field = h.el('div', { parent: ec, style: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '1010px', background: 'var(--accent)', transformOrigin: '50% 100%' } });
    const inner = h.el('div', { parent: field, style: { position: 'absolute', left: '84px', right: '84px', top: '90px', color: '#000' } });
    const m = h.el('span', { parent: inner, class: 'ec-mask' });
    const big = h.el('span', { parent: m, class: 'display nowrap', text: name, style: { display: 'inline-block', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', letterSpacing: '-.035em', lineHeight: '.9' } });
    h.fit(big, W - 168, 330, { min: 100, max: 280 });
    const p = pill(inner, true); if (p) p.style.marginTop = '60px';
    tl.from(kick, { autoAlpha: 0, y: 12, duration: 0.4 }, 0.02);
    tl.from(line, { autoAlpha: 0, y: 30, duration: 0.5 }, 0.08);
    tl.from(field, { scaleY: 0, duration: IN, ease: 'c36.snap' }, 0.14);
    tl.from(big, { yPercent: 112, duration: 0.55, ease: 'c36.out' }, 0.14 + IN * 0.55);
    if (p) tl.from(p, { autoAlpha: 0, y: 24, duration: 0.45, ease: 'back.out(1.5)' }, 0.14 + IN);
  } else if (variant === 'marquee') {
    ec.style.background = 'var(--bg)';
    const bands = [];
    for (let i = 0; i < 9; i++) {
      const band = h.el('div', { parent: ec, class: 'nowrap', style: { position: 'absolute', left: '-40%', top: `${-40 + i * 232}px`, fontFamily: giant, fontSize: '230px', lineHeight: '1', textTransform: 'uppercase', color: i % 2 ? 'transparent' : 'color-mix(in srgb, var(--fg) 9%, transparent)', WebkitTextStroke: i % 2 ? '2px color-mix(in srgb, var(--fg) 16%, transparent)' : '0', willChange: 'transform' }, text: `${name} · `.repeat(8) });
      bands.push(band);
    }
    const card = h.el('div', { parent: ec, style: { position: 'absolute', left: '84px', right: '84px', top: '50%', transform: 'translateY(-58%)', background: 'var(--accent)', color: '#000', padding: '70px 64px 64px', borderRadius: 'calc(var(--radius) * 1.2)' } });
    const m = h.el('span', { parent: card, class: 'ec-mask' });
    const big = h.el('span', { parent: m, class: 'display nowrap', text: name, style: { display: 'inline-block', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', letterSpacing: '-.03em', lineHeight: '.92' } });
    h.fit(big, W - 168 - 128, 260, { min: 80, max: 210 });
    const line = cta ? h.el('div', { parent: card, text: cta, style: { font: '500 54px/1.12 var(--font-body)', letterSpacing: '-.02em', marginTop: '26px' } }) : null;
    const p = pill(card, true); if (p) p.style.marginTop = '44px';
    onFrame((t) => { bands.forEach((b, i) => { const dir = i % 2 ? 1 : -1; b.style.transform = `translateX(${dir * (t * 90 + i * 37) - (dir > 0 ? 600 : 0)}px)`; }); });
    tl.from(card, { yPercent: 40, autoAlpha: 0, scale: 0.92, duration: IN, ease: 'c36.out' }, 0.08);
    tl.from(big, { yPercent: 112, duration: 0.5, ease: 'c36.out' }, 0.08 + IN * 0.5);
    if (line) tl.from(line, { autoAlpha: 0, y: 20, duration: 0.4 }, 0.08 + IN * 0.8);
    if (p) tl.from(p, { autoAlpha: 0, y: 20, duration: 0.4 }, 0.08 + IN);
  } else {
    ec.style.background = 'radial-gradient(120% 80% at 50% 38%, color-mix(in srgb, var(--accent) 16%, var(--bg)) 0%, var(--bg) 62%)';
    const col = h.el('div', { parent: ec, style: { position: 'absolute', left: '84px', right: '84px', top: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', paddingBottom: '140px' } });
    let mark = null;
    if (props.logo) mark = h.el('img', { parent: col, attrs: { src: h.asset(props.logo) }, style: { width: '220px', height: '220px', objectFit: 'contain', borderRadius: '48px', marginBottom: '64px', boxShadow: '0 30px 80px -20px rgba(0,0,0,.55)' } });
    const m = h.el('span', { parent: col, class: 'ec-mask' });
    const big = h.el('span', { parent: m, class: 'display nowrap', text: name, style: { display: 'inline-block', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', letterSpacing: '-.03em', lineHeight: '.95' } });
    h.fit(big, W - 168, 280, { min: 90, max: 230 });
    const bar = h.el('div', { parent: col, style: { width: '120px', height: '6px', background: 'var(--accent)', margin: '48px 0 42px' } });
    const line = cta ? h.el('div', { parent: col, text: cta, style: { font: '500 58px/1.14 var(--font-body)', letterSpacing: '-.02em', maxWidth: '820px', marginBottom: '60px' } }) : null;
    const p = pill(col);
    if (mark) tl.from(mark, { scale: 0.7, autoAlpha: 0, duration: IN, ease: 'back.out(1.6)' }, 0.04);
    tl.from(big, { yPercent: 112, duration: IN, ease: 'c36.out' }, 0.14);
    tl.from(bar, { scaleX: 0, duration: 0.45, ease: 'c36.snap' }, 0.14 + IN * 0.6);
    if (line) tl.from(line, { autoAlpha: 0, y: 24, duration: 0.5 }, 0.14 + IN * 0.8);
    if (p) tl.from(p, { autoAlpha: 0, y: 24, scale: 0.94, duration: 0.5, ease: 'back.out(1.5)' }, 0.14 + IN);
    tl.fromTo(col, { scale: 1 }, { scale: 1.025, duration: D, ease: 'none' }, 0);
  }
}
