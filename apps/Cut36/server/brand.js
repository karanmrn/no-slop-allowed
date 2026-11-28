// Brand kit — the brand's own parts, read off its site: the real logo, the typeface its headlines are
// set in, its colours and the shape of its buttons. A film's type and its ending are built from these,
// so the last frame looks like the brand made it rather than like a template.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

/** Start collecting stylesheets while the page loads (call before page.goto). */
export function watchStyles(page) {
  const sheets = [];
  page.on('response', async (res) => {
    try {
      if (res.request().resourceType() !== 'stylesheet' || sheets.length > 40) return;
      const text = await res.text();
      if (text && text.length < 4_000_000) sheets.push({ url: res.url(), text });
    } catch { /* body gone */ }
  });
  return sheets;
}

/** Runs in the page. */
function readBrand() {
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.1; };
  const first = (ff) => String(ff || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  // the display face: the largest visible headline near the top of the page
  let head = null;
  for (const e of document.querySelectorAll('h1, h2, [class*="headline" i], [class*="hero" i] h3, [class*="title" i]')) {
    if (!vis(e)) continue; const t = (e.innerText || '').trim(); if (t.length < 3 || t.length > 140) continue;
    const r = e.getBoundingClientRect(); if (r.top + scrollY > innerHeight * 5) continue;
    const cs = getComputedStyle(e); const size = parseFloat(cs.fontSize) || 0; const score = size * (e.tagName === 'H1' ? 1.35 : 1);
    if (!head || score > head.score) head = { score, family: first(cs.fontFamily), weight: parseInt(cs.fontWeight) || 400, upper: cs.textTransform === 'uppercase', tracking: cs.letterSpacing === 'normal' ? 0 : (parseFloat(cs.letterSpacing) || 0) / (size || 1), italic: cs.fontStyle === 'italic', sample: t.slice(0, 60) };
  }
  const b = getComputedStyle(document.body);
  const body = { family: first(b.fontFamily), weight: parseInt(b.fontWeight) || 400 };
  // @font-face rules in sheets the page may read, and in inline styles
  const faces = [];
  const walk = (rules, base) => { for (const r of rules) { if (faces.length > 500) return; if (r.type === 5) faces.push({ family: first(r.style.getPropertyValue('font-family')), weight: r.style.getPropertyValue('font-weight') || '400', style: r.style.getPropertyValue('font-style') || 'normal', src: r.style.getPropertyValue('src'), base }); else if (r.cssRules) walk(r.cssRules, base); } };
  for (const ss of document.styleSheets) { try { if (ss.cssRules) walk(ss.cssRules, ss.href || location.href); } catch { /* cross-origin: read from the network copy instead */ } }
  // the logo: the home link's mark in the header
  const home = [`a[href="/"]`, `a[href="${location.origin}"]`, `a[href="${location.origin}/"]`, 'a[aria-label*="home" i]', 'a[class*="logo" i]', '[class*="logo" i]', '[id*="logo" i]', 'a[aria-label*="logo" i]'];
  const zones = ['header', 'nav', '[role="banner"]', 'body'];
  let logo = null;
  const fits = (e) => { if (!vis(e)) return null; const r = e.getBoundingClientRect(); if (r.top + scrollY > 420 || r.width < 22 || r.height < 10 || r.width > 520 || r.height > 220) return null; return r; };
  const under = (e) => { let n = e; while (n && n !== document.documentElement) { const c = getComputedStyle(n).backgroundColor; const m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[,\s/]+/).map(Number); if (p.length < 4 || p[3] > 0.5) return c; } n = n.parentElement; } return getComputedStyle(document.body).backgroundColor; };
  outer: for (const z of zones) for (const hsel of home) {
    for (const host of document.querySelectorAll(`${z} ${hsel}`)) {
      const svg = host.matches('svg') ? host : host.querySelector('svg');
      if (svg) { const r = fits(svg); if (r) {
        const clone = svg.cloneNode(true);
        // sprite references are inlined so the file stands alone
        for (const u of [...clone.querySelectorAll('use')]) { const id = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^.*#/, ''); const sym = id && document.getElementById(id); if (sym) { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = sym.innerHTML; if (!clone.getAttribute('viewBox') && sym.getAttribute('viewBox')) clone.setAttribute('viewBox', sym.getAttribute('viewBox')); u.replaceWith(g); } }
        const src = [svg, ...svg.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')]; const fills = new Set();
        if (src.length === dst.length && src.length < 600) for (let i = 1; i < src.length; i++) { const el = src[i]; if (!/^(path|rect|circle|ellipse|polygon|polyline|line|text|tspan|g)$/i.test(el.tagName)) continue; const cs = getComputedStyle(el); if (el.tagName.toLowerCase() !== 'g') { if (cs.fill && cs.fill !== 'none') { dst[i].setAttribute('fill', cs.fill); fills.add(cs.fill); } if (cs.stroke && cs.stroke !== 'none') { dst[i].setAttribute('stroke', cs.stroke); fills.add(cs.stroke); } } dst[i].removeAttribute('class'); dst[i].removeAttribute('style'); }
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); clone.removeAttribute('class'); clone.removeAttribute('style');
        if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${parseFloat(svg.getAttribute('width')) || r.width} ${parseFloat(svg.getAttribute('height')) || r.height}`);
        clone.removeAttribute('width'); clone.removeAttribute('height');
        // crop to the mark itself: header logos often sit inside a square or padded box
        let tight = null;
        try { const bb = svg.getBBox(); if (bb.width > 2 && bb.height > 2) { const pad = Math.max(bb.width, bb.height) * 0.02; clone.setAttribute('viewBox', `${bb.x - pad} ${bb.y - pad} ${bb.width + pad * 2} ${bb.height + pad * 2}`); tight = bb.width / bb.height; } } catch { /* keep the declared box */ }
        const text = clone.outerHTML;
        if (text.length > 200 && text.length < 260000) { logo = { kind: 'svg', svg: text, w: Math.round(r.width), h: Math.round(r.height), ratio: tight, colors: [...fills].slice(0, 8), on: under(svg), color: getComputedStyle(svg).color }; break outer; }
      } }
      const img = host.matches('img') ? host : host.querySelector('img');
      if (img) { const r = fits(img); const src = img.currentSrc || img.src; if (r && src && !src.startsWith('data:image/gif')) { logo = { kind: 'img', src, w: Math.round(r.width), h: Math.round(r.height), on: under(img) }; break outer; } }
    }
  }
  // the main call-to-action: its colours and the roundness of its corners
  let button = null;
  for (const e of document.querySelectorAll('a[class*="btn" i], a[class*="button" i], button[class*="primary" i], button[class*="cta" i], a[class*="cta" i], header a, main button, main a[role="button"]')) {
    if (!vis(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 70 || r.height < 28 || r.height > 90 || r.top + scrollY > innerHeight * 3) continue;
    const cs = getComputedStyle(e); const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/); if (!m) continue; const p = m[1].split(/[,\s/]+/).map(Number); if (p.length >= 4 && p[3] < 0.6) continue;
    button = { bg: cs.backgroundColor, fg: cs.color, radius: Math.min(1, (parseFloat(cs.borderTopLeftRadius) || 0) / (r.height / 2)), text: (e.innerText || '').trim().slice(0, 30) }; break;
  }
  return { head, body, faces, logo, button };
}

const hex = (c) => { if (!c) return null; if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase(); const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[,\s/]+/).map(Number); if (p.length >= 4 && p[3] < 0.5) return null; return '#' + p.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join(''); };
export const lum = (h) => { const n = parseInt(String(h || '#000000').slice(1), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const GENERIC = /^(system-ui|-apple-system|blinkmacsystemfont|segoe ui|roboto|helvetica neue|helvetica|arial|sans-serif|serif|monospace|ui-sans-serif|ui-serif|ui-monospace|times new roman|times|georgia|inherit|initial)$/i;

/** Every @font-face in a stylesheet's text → [{ family, weight, style, urls[] }] */
function facesIn(text, base) {
  const out = [];
  for (const m of String(text).matchAll(/@font-face\s*\{([^}]+)\}/gi)) {
    const blk = m[1];
    const fam = (blk.match(/font-family\s*:\s*([^;]+)/i)?.[1] || '').trim().replace(/^["']|["']$/g, '');
    const src = blk.match(/src\s*:\s*([^;]+(?:;\s*src\s*:\s*[^;]+)?)/i)?.[1] || '';
    if (!fam || !src) continue;
    out.push({ family: fam, weight: (blk.match(/font-weight\s*:\s*([^;]+)/i)?.[1] || '400').trim(), style: (blk.match(/font-style\s*:\s*([^;]+)/i)?.[1] || 'normal').trim(), src, base });
  }
  return out;
}
const urlsOf = (f) => [...String(f.src).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)(?:\s*format\(\s*["']?([^"')]+)["']?\s*\))?/gi)].map((m) => { try { return { url: new URL(m[1], f.base).href, fmt: (m[2] || m[1].split(/[?#]/)[0].split('.').pop() || '').toLowerCase() }; } catch { return null; } }).filter((u) => u && !u.url.startsWith('data:'));
const weightFit = (w, want) => { const p = String(w).trim().split(/\s+/).map((x) => (x === 'normal' ? 400 : x === 'bold' ? 700 : parseInt(x) || 400)); if (p.length === 2) return want >= p[0] && want <= p[1] ? 0 : Math.min(Math.abs(want - p[0]), Math.abs(want - p[1])); return Math.abs(want - p[0]); };

async function fetchFont(faces, family, weight, italic, outBase, referer) {
  const mine = faces.filter((f) => f.family.toLowerCase() === String(family).toLowerCase());
  if (!mine.length) return null;
  mine.sort((a, b) => (/italic/.test(a.style) === !!italic ? 0 : 1) - (/italic/.test(b.style) === !!italic ? 0 : 1) || weightFit(a.weight, weight) - weightFit(b.weight, weight));
  for (const f of mine.slice(0, 3)) {
    const urls = urlsOf(f).sort((a, b) => ['woff2', 'woff', 'opentype', 'otf', 'truetype', 'ttf'].indexOf(a.fmt) - ['woff2', 'woff', 'opentype', 'otf', 'truetype', 'ttf'].indexOf(b.fmt)).filter((u) => /woff2?|otf|ttf|opentype|truetype/.test(u.fmt));
    for (const u of urls.slice(0, 2)) {
      try {
        const res = await fetch(u.url, { headers: { 'user-agent': UA, referer, origin: new URL(referer).origin }, signal: AbortSignal.timeout(12000) });
        if (!res.ok) continue; const buf = Buffer.from(await res.arrayBuffer()); if (buf.length < 2000 || buf.length > 3_000_000) continue;
        const ext = buf.subarray(0, 4).toString('latin1') === 'wOF2' ? 'woff2' : buf.subarray(0, 4).toString('latin1') === 'wOFF' ? 'woff' : /otf|opentype/.test(u.fmt) ? 'otf' : 'ttf';
        const file = `${outBase}.${ext}`; fs.writeFileSync(file, buf);
        return { file, weightRange: String(f.weight) };
      } catch { /* next source */ }
    }
  }
  return null;
}

/**
 * Read the brand kit from an open page.
 * → { bg, fg, accent, font: { family, file, weight, upper, tracking, italic } | null, bodyFont: {...} | null,
 *     logo: { file, kind: 'svg'|'img', svg?, mono, ratio, on } | null, button: { bg, fg, radius } | null }
 */
export async function collectBrand(page, { dir, url, sheets = [], palette = null }) {
  const raw = await page.evaluate(readBrand).catch(() => null);
  if (!raw) return null;
  const faces = [...(raw.faces || [])];
  for (const s of sheets) faces.push(...facesIn(s.text, s.url));
  const inline = await page.evaluate(() => [...document.querySelectorAll('style')].map((s) => s.textContent || '').join('\n').slice(0, 1_500_000)).catch(() => '');
  faces.push(...facesIn(inline, url));
  const brand = { bg: palette?.bg || '#ffffff', fg: palette?.fg || '#111111', accent: palette?.accent || null, font: null, bodyFont: null, logo: null, button: null };
  if (raw.head?.family && !GENERIC.test(raw.head.family)) {
    const f = await fetchFont(faces, raw.head.family, raw.head.weight, raw.head.italic, path.join(dir, 'brand-display'), url);
    if (f) brand.font = { family: raw.head.family, file: f.file, weight: raw.head.weight, upper: !!raw.head.upper, tracking: Math.max(-0.06, Math.min(0.2, +raw.head.tracking.toFixed(3))), italic: !!raw.head.italic };
  }
  if (raw.body?.family && !GENERIC.test(raw.body.family) && raw.body.family !== raw.head?.family) {
    const f = await fetchFont(faces, raw.body.family, raw.body.weight, false, path.join(dir, 'brand-body'), url);
    if (f) brand.bodyFont = { family: raw.body.family, file: f.file, weight: raw.body.weight };
  } else if (brand.font && raw.body?.family === raw.head?.family) {
    const f = await fetchFont(faces, raw.body.family, raw.body.weight, false, path.join(dir, 'brand-body'), url);
    if (f) brand.bodyFont = { family: raw.body.family, file: f.file, weight: raw.body.weight };
  }
  // a headline face that could not be fetched: the brand's text face is still its own typeface
  if (!brand.font && brand.bodyFont) brand.font = { family: brand.bodyFont.family, file: brand.bodyFont.file, weight: Math.max(500, brand.bodyFont.weight || 500), upper: !!raw.head?.upper, tracking: 0, italic: false, fromBody: true };
  if (raw.logo?.kind === 'svg') {
    const file = path.join(dir, 'brand-logo.svg'); fs.writeFileSync(file, raw.logo.svg);
    const cols = [...new Set((raw.logo.colors || []).map(hex).filter(Boolean))];
    brand.logo = { file, kind: 'svg', svg: raw.logo.svg.length < 120000 ? raw.logo.svg : null, mono: cols.length <= 1, color: cols[0] || hex(raw.logo.color) || null, ratio: +(raw.logo.ratio || raw.logo.w / Math.max(1, raw.logo.h)).toFixed(3), on: hex(raw.logo.on) };
  } else if (raw.logo?.kind === 'img') {
    try {
      const res = await fetch(raw.logo.src, { headers: { 'user-agent': UA, referer: url }, signal: AbortSignal.timeout(12000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer()); const type = res.headers.get('content-type') || '';
        const isSvg = /svg/.test(type) || /^\s*(<\?xml|<svg)/.test(buf.subarray(0, 200).toString('utf8'));
        const ext = isSvg ? 'svg' : /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : /jpe?g/.test(type) ? 'jpg' : (raw.logo.src.split(/[?#]/)[0].split('.').pop() || 'png').slice(0, 4);
        const file = path.join(dir, `brand-logo.${ext}`); fs.writeFileSync(file, buf);
        const text = isSvg ? buf.toString('utf8') : null; const cols = text ? [...new Set([...text.matchAll(/(?:fill|stroke)\s*[:=]\s*["']?(#[0-9a-f]{3,6}|rgb[^"';)]+\))/gi)].map((m) => m[1].toLowerCase()))] : [];
        brand.logo = { file, kind: isSvg ? 'svg' : 'img', svg: text && text.length < 120000 && !/<image|<script/i.test(text) ? text.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/gi, '') : null, mono: isSvg && cols.length <= 1, color: cols[0] && /^#/.test(cols[0]) ? cols[0] : null, ratio: +(raw.logo.w / Math.max(1, raw.logo.h)).toFixed(3), on: hex(raw.logo.on) };
      }
    } catch { /* no logo file */ }
  }
  if (raw.button) { const bg = hex(raw.button.bg), fg = hex(raw.button.fg); if (bg && fg && contrast(bg, fg) >= 2.6) brand.button = { bg, fg, radius: +raw.button.radius.toFixed(2) }; }
  brand.sample = raw.head?.sample || '';
  return brand;
}

/** One line for the log: what was found. */
export function describeBrand(b) {
  if (!b) return 'no brand kit';
  return [b.logo ? `logo (${b.logo.kind}${b.logo.mono ? ', one colour' : ''})` : 'no logo', b.font ? `headline face ${b.font.family} ${b.font.weight}${b.font.upper ? ' caps' : ''}` : 'no web font', `colours ${b.bg} / ${b.fg}${b.accent ? ' / ' + b.accent : ''}`, b.button ? `button ${b.button.bg}${b.button.radius >= 0.9 ? ' pill' : b.button.radius <= 0.15 ? ' square' : ''}` : ''].filter(Boolean).join(', ');
}
