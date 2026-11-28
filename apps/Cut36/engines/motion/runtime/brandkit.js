// Brand kit, browser side. Shared by the canvas film and the end card: turns the brand's own parts
// (colours, headline face, logo, button — see server/brand.js) into things a layout can use, and
// builds the ending from them. Nothing here is generated per film: the layouts are fixed.

const toRgb = (hx) => { const s = String(hx || '#000000').replace('#', ''); const v = s.length === 3 ? s.split('').map((c) => c + c).join('') : s.padEnd(6, '0'); const n = parseInt(v.slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
export const lum = (hx) => { const [r, g, b] = toRgb(hx).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const mix = (a, b, t) => { const x = toRgb(a), y = toRgb(b); return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); };
const sat = (hx) => { const [r, g, b] = toRgb(hx).map((v) => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
const isHex = (c) => /^#[0-9a-f]{3,8}$/i.test(String(c || ''));
const on = (c) => (contrast(c, '#ffffff') >= contrast(c, '#0b0b0b') ? '#ffffff' : '#0b0b0b');

/**
 * Resolve the brand into a usable kit. Loads the brand's faces before any layout is measured.
 * → B = { has, bg, fg, accent, onAccent, display, displayWeight, upper, tracking, body, bodyWeight, mono, poster,
 *         field(kind), logo(parent, opts), pill(parent, text, field), setVars(el) }
 */
export async function useBrand({ h, root, style }, brand, { look = 'editorial' } = {}) {
  const b = brand && typeof brand === 'object' ? brand : null;
  const st = (style && style.palette) || {};
  let bg = isHex(b?.bg) ? b.bg : st.bg || '#ffffff';
  let fg = isHex(b?.fg) ? b.fg : st.fg || '#111111';
  if (contrast(bg, fg) < 4.5) fg = lum(bg) > 0.4 ? '#111111' : '#f6f6f2';
  const cands = b ? [b.button?.bg, b.accent, st.accent].filter(isHex) : [st.accent].filter(isHex);
  let accent = cands.find((c) => contrast(c, bg) >= 1.7 && sat(c) > 0.2) || cands.find((c) => contrast(c, bg) >= 1.7) || fg;
  const onAccent = b?.button && accent === b.button.bg && isHex(b.button.fg) && contrast(accent, b.button.fg) >= 3 ? b.button.fg : on(accent);
  const cs = getComputedStyle(root);
  const houseDisplay = cs.getPropertyValue('--font-display').trim() || '"Bricolage Grotesque", sans-serif';
  const houseBody = cs.getPropertyValue('--font-body').trim() || '"Inter", sans-serif';
  const mono = cs.getPropertyValue('--font-mono').trim() || '"JetBrains Mono", monospace';
  const load = async (name, file) => { try { const ff = new FontFace(name, `url("${h.asset(file)}")`, { weight: '1 1000', style: 'normal' }); await ff.load(); document.fonts.add(ff); return true; } catch { return false; } };
  const hasDisplay = b?.font?.file ? await load('BrandDisplay', b.font.file) : false;
  const hasBody = b?.bodyFont?.file ? await load('BrandBody', b.bodyFont.file) : false;
  const display = hasDisplay ? `"BrandDisplay", ${houseDisplay}` : houseDisplay;
  const displayWeight = hasDisplay ? b.font.weight || 400 : cs.getPropertyValue('--display-weight').trim() || 700;
  const upper = hasDisplay ? !!b.font.upper : (cs.getPropertyValue('--display-case').trim() === 'uppercase');
  const tracking = hasDisplay ? Math.max(-0.05, Math.min(0.08, Number(b.font.tracking) || 0)) : -0.025;
  const body = hasBody ? `"BrandBody", ${houseBody}` : hasDisplay && !b.bodyFont && b.font.weight <= 500 ? houseBody : houseBody;
  // posters need weight: a light or regular brand face gives way to a condensed black for the giant words
  const bold = hasDisplay && ((b.font.weight || 400) >= 600 || b.font.upper);
  const poster = bold ? { family: display, weight: displayWeight, upper: true, tracking: Math.min(0, tracking) } : { family: '"Anton", "Bebas Neue", sans-serif', weight: 400, upper: true, tracking: 0 };
  let logoSvg = b?.logo?.svg || null;
  if (b?.logo && !logoSvg && b.logo.kind === 'svg' && b.logo.file) { try { logoSvg = await (await fetch(h.asset(b.logo.file))).text(); } catch { logoSvg = null; } }
  if (logoSvg) logoSvg = logoSvg.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>|<script[\s\S]*?<\/script>/gi, '');

  const B = {
    has: !!b, look, bg, fg, accent, onAccent, display, displayWeight, upper, tracking, body, bodyWeight: hasBody ? b.bodyFont.weight || 400 : 500, mono, poster, hasDisplay,
    /** colour field for a section: 'paper' | 'tint' | 'accent' | 'ink' | 'night' → { bg, fg, accent, onAccent, muted, line } */
    field(kind = 'paper') {
      let f;
      if (kind === 'accent') f = { bg: accent, fg: onAccent, accent: onAccent, onAccent: accent };
      else if (kind === 'ink') { const ibg = lum(fg) < 0.2 ? fg : '#0b0b0b'; const ifg = lum(bg) > 0.6 ? bg : '#f6f6f2'; const ia = contrast(accent, ibg) >= 3 ? accent : mix(accent, '#ffffff', 0.5); f = { bg: ibg, fg: ifg, accent: ia, onAccent: on(ia) }; }
      else if (kind === 'night') { const nb = '#07090c'; const na = contrast(accent, nb) >= 3.2 && sat(accent) > 0.2 ? accent : sat(accent) > 0.2 ? mix(accent, '#ffffff', 0.45) : '#e8ff59'; f = { bg: nb, fg: '#eef2f5', accent: na, onAccent: on(na) }; }
      else if (kind === 'tint') f = { bg: mix(bg, accent, lum(bg) > 0.5 ? 0.1 : 0.16), fg, accent, onAccent };
      else f = { bg, fg, accent, onAccent };
      f.kind = kind; f.muted = mix(f.fg, f.bg, 0.42); f.line = mix(f.fg, f.bg, 0.84);
      return f;
    },
    /** The real logo, sized by height (and capped by width). Returns the element, or null when the brand has none. */
    logo(parent, { height = 80, maxW = 520, color = fg, fieldBg = bg } = {}) {
      if (!b?.logo) return null;
      const ratio = (() => { const m = logoSvg && logoSvg.match(/viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i); return m ? Number(m[1]) / Math.max(1, Number(m[2])) : b.logo.ratio || 3; })();
      const hh = Math.min(height, maxW / Math.max(0.2, ratio)); const ww = hh * ratio;
      const box = h.el('div', { parent, style: { display: 'inline-block', width: `${ww}px`, height: `${hh}px`, lineHeight: '0', color, flex: 'none' } });
      if (logoSvg) {
        box.innerHTML = logoSvg; const svg = box.querySelector('svg');
        if (!svg) { box.remove(); return null; }
        svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.width = '100%'; svg.style.height = '100%'; svg.style.display = 'block'; svg.style.overflow = 'visible';
        if (b.logo.mono) {
          const shapes = [...svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line, text, use')];
          const state = shapes.map((e) => { const c = getComputedStyle(e); return [c.fill, c.stroke]; });
          for (const s of [...svg.querySelectorAll('style')]) s.remove();
          shapes.forEach((e, i) => { const [f, s] = state[i]; e.style.fill = f === 'none' ? 'none' : 'currentColor'; if (s && s !== 'none') e.style.stroke = 'currentColor'; });
        }
      } else {
        const plate = isHex(b.logo.on) && contrast(b.logo.on, fieldBg) > 1.25;
        if (plate) Object.assign(box.style, { background: b.logo.on, padding: `${hh * 0.22}px ${hh * 0.3}px`, borderRadius: `${hh * 0.28}px`, boxSizing: 'content-box' });
        h.el('img', { parent: box, attrs: { src: h.asset(b.logo.file) }, style: { width: '100%', height: '100%', objectFit: 'contain', display: 'block' } });
      }
      return box;
    },
    /** The call-to-action pill in the brand button's own colours and corner radius. */
    pill(parent, text, field, { size = 40 } = {}) {
      if (!text) return null;
      const f = field || B.field('paper');
      const useBtn = b?.button && isHex(b.button.bg) && isHex(b.button.fg) && contrast(b.button.bg, f.bg) >= 1.6;
      const pbg = useBtn ? b.button.bg : f.fg, pfg = useBtn ? b.button.fg : f.bg;
      const r = b?.button ? (b.button.radius >= 0.9 ? 999 : b.button.radius <= 0.15 ? 8 : Math.round(b.button.radius * size * 1.1)) : 999;
      const dot = contrast(f.accent, pbg) >= 1.8 ? f.accent : pfg; const dotOn = on(dot);
      const el = h.el('div', { parent, style: { display: 'inline-flex', alignItems: 'center', gap: `${size * 0.5}px`, padding: `${size * 0.5}px ${size * 0.62}px ${size * 0.5}px ${size * 0.95}px`, borderRadius: `${r}px`, background: pbg, color: pfg, font: `600 ${size}px/1 ${body}`, letterSpacing: '-0.01em', whiteSpace: 'nowrap', flex: 'none' } });
      h.el('span', { parent: el, text });
      h.el('span', { parent: el, text: '→', style: { display: 'inline-flex', width: `${size * 1.3}px`, height: `${size * 1.3}px`, borderRadius: r >= 100 ? '50%' : `${Math.max(4, r * 0.6)}px`, alignItems: 'center', justifyContent: 'center', background: dot, color: dotOn, fontSize: `${size * 0.8}px`, lineHeight: '1' } });
      return el;
    },
    /** CSS variables for templates that still read the house variables. */
    setVars(el) { if (!b) return; for (const [k, v] of Object.entries({ '--bg': bg, '--fg': fg, '--accent': accent, '--muted': mix(fg, bg, 0.42), '--panel': mix(bg, fg, 0.06), '--font-display': display, '--font-body': body, '--display-weight': displayWeight, '--display-case': upper ? 'uppercase' : 'none' })) el.style.setProperty(k, String(v)); },
  };
  return B;
}

/** Display text styles for a look. */
export function displayStyle(B, look) {
  if (look === 'poster') return { fontFamily: B.poster.family, fontWeight: String(B.poster.weight), textTransform: 'uppercase', letterSpacing: `${B.poster.tracking}em`, lineHeight: '0.9' };
  return { fontFamily: B.display, fontWeight: String(B.displayWeight), textTransform: B.upper ? 'uppercase' : 'none', letterSpacing: `${B.tracking}em`, lineHeight: B.hasDisplay ? '1.0' : '0.95' };
}

const mask = (h, parent, style = {}) => h.el('span', { parent, style: { display: 'block', overflow: 'hidden', padding: '0.12em 0.05em 0.2em', margin: '-0.12em -0.05em -0.2em', ...style } });

/** A window or phone frame holding a real capture. Returns { frame, img }. */
export function deviceFrame(h, parent, src, { kind = 'window', width = 900, height = 620, field, focus = [0.5, 0.2] } = {}) {
  const dark = lum(field.bg) < 0.25;
  const shadow = dark ? '0 60px 140px -40px rgba(0,0,0,.9), 0 0 0 1px rgba(255,255,255,.12)' : '0 70px 130px -50px rgba(20,20,10,.42), 0 24px 50px -30px rgba(20,20,10,.3), 0 0 0 1px rgba(0,0,0,.08)';
  if (kind === 'phone') {
    const frame = h.el('div', { parent, style: { position: 'relative', width: `${width}px`, height: `${height}px`, borderRadius: `${width * 0.13}px`, background: '#0c0c0d', padding: `${width * 0.022}px`, boxShadow: shadow, boxSizing: 'border-box', flex: 'none' } });
    const scr = h.el('div', { parent: frame, style: { position: 'relative', width: '100%', height: '100%', borderRadius: `${width * 0.11}px`, overflow: 'hidden', background: '#fff' } });
    const bar = Math.round(width * 0.1);
    const view = h.el('div', { parent: scr, style: { position: 'absolute', left: '0', right: '0', top: `${bar}px`, bottom: '0', overflow: 'hidden' } });
    const img = h.el('img', { parent: view, attrs: { src: h.asset(src) }, style: { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 0%', transformOrigin: `${focus[0] * 100}% ${focus[1] * 100}%` } });
    h.el('div', { parent: scr, style: { position: 'absolute', left: '50%', top: `${width * 0.026}px`, width: `${width * 0.28}px`, height: `${width * 0.07}px`, marginLeft: `${-width * 0.14}px`, borderRadius: '999px', background: '#0c0c0d' } });
    return { frame, img, screen: scr };
  }
  const bar = 58;
  const frame = h.el('div', { parent, style: { position: 'relative', width: `${width}px`, height: `${height}px`, borderRadius: '26px', overflow: 'hidden', background: dark ? '#17181a' : '#ffffff', boxShadow: shadow, flex: 'none' } });
  const top = h.el('div', { parent: frame, style: { position: 'absolute', left: '0', right: '0', top: '0', height: `${bar}px`, background: dark ? '#1f2023' : '#f3f2ee', borderBottom: `1px solid ${dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)'}`, display: 'flex', alignItems: 'center', gap: '10px', padding: '0 22px', zIndex: '2' } });
  for (const c of ['#ff5f57', '#febc2e', '#28c840']) h.el('i', { parent: top, style: { width: '15px', height: '15px', borderRadius: '50%', background: c, display: 'block' } });
  const scr = h.el('div', { parent: frame, style: { position: 'absolute', left: '0', right: '0', top: `${bar}px`, bottom: '0', overflow: 'hidden' } });
  const img = h.el('img', { parent: scr, attrs: { src: h.asset(src) }, style: { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', objectPosition: '0% 0%', transformOrigin: `${focus[0] * 100}% ${focus[1] * 100}%` } });
  return { frame, img, screen: scr };
}

/**
 * The brand ending, built into `parent` (a 1080×1920 box). Animations go on `T` starting at `at`, holding for `D`.
 * o = { variant: 'packshot'|'screen'|'logo'|'over', name, cta, handle, product, cutout, screen, bg, look }
 */
export function ending({ h, W = 1080, H = 1920 }, parent, o, B, T, at = 0, D = 2.6) {
  const variant = o.variant === 'packshot' && !o.product ? 'logo' : o.variant === 'screen' && !o.screen ? 'logo' : o.variant === 'over' && !o.bg ? 'logo' : o.variant || 'logo';
  const field = variant === 'over' ? { bg: '#000000', fg: '#ffffff', accent: contrast(B.accent, '#101010') >= 2.6 ? B.accent : mix(B.accent, '#ffffff', 0.5), onAccent: '#000', muted: 'rgba(255,255,255,.7)', line: 'rgba(255,255,255,.2)' } : o.field || B.field(B.look === 'blueprint' ? 'night' : 'paper');
  if (variant !== 'over') field.onAccent = on(field.accent);
  const dsp = displayStyle(B, o.look === 'poster' ? 'poster' : 'editorial');
  const name = String(o.name || '').trim(); const cta = String(o.cta || '').trim();
  const handle = String(o.handle || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').trim();
  const IN = Math.min(0.7, D * 0.3);
  Object.assign(parent.style, { color: field.fg, fontFamily: B.body });
  const wrap = h.el('div', { parent, style: { position: 'absolute', inset: '0', overflow: 'hidden', background: variant === 'over' ? '#000' : field.bg } });
  const nameOrLogo = (host, { height, maxW, size, align = 'center' }) => {
    const lg = B.logo(host, { height, maxW, color: field.fg, fieldBg: field.bg });
    if (lg) return { el: lg, isLogo: true };
    const m = mask(h, host, { textAlign: align });
    const t = h.el('span', { parent: m, text: name, style: { display: 'inline-block', whiteSpace: 'nowrap', ...dsp } });
    h.fit(t, maxW, size * 1.3, { min: 60, max: size });
    return { el: t, isLogo: false };
  };
  const reveal = (x, t) => { if (!x) return; if (x.isLogo) T.fromTo(x.el, { autoAlpha: 0, y: 26, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: IN, ease: 'c36.out' }, t); else T.fromTo(x.el, { yPercent: 115 }, { yPercent: 0, duration: IN, ease: 'c36.out' }, t); };
  const up = (el, t, d = 0.5) => el && T.fromTo(el, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: d, ease: 'c36.out' }, t);
  const lineStyle = (px) => ({ font: `${B.hasDisplay ? B.displayWeight : 500} ${px}px/1.1 ${B.hasDisplay ? B.display : B.body}`, letterSpacing: `${B.hasDisplay ? B.tracking : -0.02}em`, textWrap: 'balance', textAlign: 'center', maxWidth: '900px' });

  if (variant === 'packshot') {
    h.el('div', { parent: wrap, style: { position: 'absolute', inset: '0', background: `radial-gradient(62% 40% at 50% 44%, ${mix(field.bg, field.accent, lum(field.bg) > 0.5 ? 0.2 : 0.3)} 0%, ${field.bg} 100%)` } });
    const head = h.el('div', { parent: wrap, style: { position: 'absolute', left: '84px', right: '84px', top: '230px', height: '110px', display: 'flex', alignItems: 'center', justifyContent: 'center' } });
    const mark = nameOrLogo(head, { height: 88, maxW: 480, size: 104 });
    const box = h.el('div', { parent: wrap, style: { position: 'absolute', left: '100px', right: '100px', top: '390px', height: '850px', display: 'flex', alignItems: 'center', justifyContent: 'center' } });
    const img = h.el('img', { parent: box, attrs: { src: h.asset(o.product) }, style: o.cutout
      ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', filter: 'drop-shadow(0 50px 60px rgba(0,0,0,.28)) drop-shadow(0 8px 14px rgba(0,0,0,.18))' }
      : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '44px', boxShadow: '0 70px 120px -50px rgba(0,0,0,.5), 0 0 0 1px rgba(0,0,0,.06)' } }); // a photo keeps its own shape: never crop the product
    const foot = h.el('div', { parent: wrap, style: { position: 'absolute', left: '84px', right: '84px', top: '1280px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '40px' } });
    const line = cta ? h.el('div', { parent: foot, text: cta, style: lineStyle(74) }) : null;
    const p = B.pill(foot, handle, field, { size: 38 });
    reveal(mark, at + 0.04);
    T.fromTo(img, { autoAlpha: 0, y: 90, scale: 0.9 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.9, ease: 'c36.out' }, at + 0.1);
    T.fromTo(box, { scale: 1 }, { scale: 1.04, duration: D, ease: 'none' }, at);
    up(line, at + 0.45); if (p) T.fromTo(p, { autoAlpha: 0, y: 24, scale: 0.92 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }, at + 0.65);
  } else if (variant === 'screen') {
    const head = h.el('div', { parent: wrap, style: { position: 'absolute', left: '84px', right: '84px', top: '236px', height: '90px', display: 'flex', alignItems: 'center', justifyContent: 'center' } });
    const mark = nameOrLogo(head, { height: 76, maxW: 440, size: 92 });
    const hl = h.el('div', { parent: wrap, style: { position: 'absolute', left: '84px', right: '84px', top: '376px', height: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center' } });
    const line = h.el('div', { parent: hl, text: cta || name, style: { ...dsp, textAlign: 'center', textWrap: 'balance', maxWidth: '912px' } });
    h.fit(line, 912, 250, { min: 60, max: 128 });
    const phone = !!o.screenPortrait;
    const hold = h.el('div', { parent: wrap, style: { position: 'absolute', left: '0', right: '0', top: phone ? '690px' : '700px', display: 'flex', justifyContent: 'center', perspective: '1800px' } });
    const dev = deviceFrame(h, hold, o.screen, phone ? { kind: 'phone', width: 600, height: 1180, field } : { kind: 'window', width: 940, height: 700, field });
    const pw = h.el('div', { parent: wrap, style: { position: 'absolute', left: '0', right: '0', top: '1392px', display: 'flex', justifyContent: 'center' } });
    const p = B.pill(pw, handle, field, { size: 40 }); if (p) p.style.boxShadow = '0 30px 60px -20px rgba(0,0,0,.45)';
    reveal(mark, at + 0.02); up(line, at + 0.14, 0.6);
    T.fromTo(dev.frame, { autoAlpha: 0, y: 160, rotateX: 12 }, { autoAlpha: 1, y: 0, rotateX: 0, duration: 0.95, ease: 'c36.out' }, at + 0.22);
    T.fromTo(dev.img, { scale: 1 }, { scale: 1.06, duration: D, ease: 'none' }, at);
    if (p) T.fromTo(p, { autoAlpha: 0, y: 30, scale: 0.9 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.55, ease: 'back.out(1.6)' }, at + 0.7);
  } else if (variant === 'over') {
    const bgi = h.el('img', { parent: wrap, attrs: { src: h.asset(o.bg) }, style: { position: 'absolute', left: '-6%', top: '-6%', width: '112%', height: '112%', objectFit: 'cover', filter: 'blur(26px) saturate(1.1)' } });
    h.el('div', { parent: wrap, style: { position: 'absolute', inset: '0', background: 'linear-gradient(180deg, rgba(0,0,0,.46) 0%, rgba(0,0,0,.6) 45%, rgba(0,0,0,.86) 100%)' } });
    const col = h.el('div', { parent: wrap, style: { position: 'absolute', left: '84px', right: '84px', top: '220px', bottom: '420px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0', color: '#fff' } });
    const mk = h.el('div', { parent: col, style: { display: 'flex', justifyContent: 'center', width: '100%' } });
    const mark = nameOrLogo(mk, { height: 190, maxW: 760, size: 230 });
    const bar = h.el('div', { parent: col, style: { width: '132px', height: '8px', background: field.accent, margin: '56px 0 46px' } });
    const line = cta ? h.el('div', { parent: col, text: cta, style: { ...lineStyle(70), marginBottom: '60px' } }) : null;
    const p = B.pill(col, handle, { ...field, bg: '#101010', fg: '#ffffff' }, { size: 40 });
    T.fromTo(bgi, { scale: 1.12 }, { scale: 1.0, duration: D, ease: 'none' }, at);
    reveal(mark, at + 0.1);
    T.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'c36.snap' }, at + 0.1 + IN * 0.6);
    up(line, at + 0.1 + IN * 0.8); if (p) T.fromTo(p, { autoAlpha: 0, y: 26, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }, at + 0.1 + IN);
  } else {
    // logo: quiet and exact — the real mark, a hairline, one line, where to go
    h.el('div', { parent: wrap, style: { position: 'absolute', inset: '0', background: `radial-gradient(90% 60% at 50% 42%, ${mix(field.bg, field.accent, lum(field.bg) > 0.5 ? 0.1 : 0.2)} 0%, ${field.bg} 70%)` } });
    const col = h.el('div', { parent: wrap, style: { position: 'absolute', left: '84px', right: '84px', top: '220px', bottom: '420px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' } });
    const mk = h.el('div', { parent: col, style: { display: 'flex', justifyContent: 'center', width: '100%' } });
    const mark = nameOrLogo(mk, { height: 230, maxW: 800, size: 240 });
    const bar = h.el('div', { parent: col, style: { width: '120px', height: '6px', background: field.accent, margin: '70px 0 56px' } });
    const line = cta ? h.el('div', { parent: col, text: cta, style: { ...lineStyle(76), marginBottom: '64px' } }) : null;
    const p = B.pill(col, handle, field, { size: 40 });
    reveal(mark, at + 0.06);
    T.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'c36.snap' }, at + 0.06 + IN * 0.6);
    up(line, at + 0.06 + IN * 0.8); if (p) T.fromTo(p, { autoAlpha: 0, y: 26, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }, at + 0.06 + IN);
    T.fromTo(col, { scale: 1 }, { scale: 1.03, duration: D, ease: 'none' }, at);
  }
  return { field, variant };
}
