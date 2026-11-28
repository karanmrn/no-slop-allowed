// Researcher — reads what is being promoted before anyone designs anything.
// Given a brief with a URL, it visits the page like a phone would, captures it, and brings back
// the real material: product images, site captures, the brand's own colours and words.
// A promo that shows the actual product beats one that invents an approximation of it.
import { watchStyles, collectBrand } from './brand.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { ensureDir, run, slug } from './util.js';
import { findBrowser } from '../engines/motion/index.js';
import { probe, supportsDrawtext } from '../engines/ffmpeg/core.js';
import { timed } from './trace.js';

/** "# Name\n\nURL: https://…\n\nDescription…" → { name, url, description } (tolerates plain text). */
export function parseBrief(text) {
  const t = String(text || '').trim();
  const name = (t.match(/^#\s+(.+)$/m)?.[1] || '').trim();
  const url = (t.match(/^\s*URL:\s*(\S+)/im)?.[1] || t.match(/https?:\/\/[^\s)]+/)?.[0] || '').trim();
  const description = t.replace(/^#\s+.+$/m, '').replace(/^\s*URL:\s*\S+\s*$/im, '').trim();
  return { name, url: /^https?:\/\//.test(url) ? url : '', description, isPromo: !!name || /^\s*URL:/im.test(t) };
}

const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const UA_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const BLOCKED = /access denied|just a moment|attention required|are you a robot|captcha|forbidden|request blocked|unusual traffic|enable javascript/i;

const hex = (rgb) => { const m = String(rgb).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/); if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null; return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join(''); };
const sat = (h) => { const r = parseInt(h.slice(1, 3), 16) / 255, g = parseInt(h.slice(3, 5), 16) / 255, b = parseInt(h.slice(5, 7), 16) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return { s: mx === 0 ? 0 : (mx - mn) / mx, l: (mx + mn) / 2 }; };

async function toJpeg(src, dst, maxW = 1400) {
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-frames:v', '1', '-vf', `scale='min(${maxW},iw)':-2,format=yuvj420p`, '-pix_fmt', 'yuvj420p', '-q:v', '3', dst]);
  return dst;
}
async function download(url, dst, referer) {
  const r = await fetch(url, { headers: { 'user-agent': UA_DESKTOP, accept: 'image/avif,image/webp,image/*,*/*;q=0.8', ...(referer ? { referer } : {}) }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 4000) throw new Error('too small');
  fs.writeFileSync(dst, buf);
  return dst;
}

/**
 * Visit the URL and collect assets into `dir`.
 * → { ok, blocked, title, description, headlines[], palette: { bg, fg, accent } | null,
 *     assets: [{ file, kind: 'image', role: 'product image' | 'site capture (phone)' | 'site capture (desktop)' | 'logo', width, height, note }] }
 */
export async function researchUrl(url, dir, { onLog } = {}) {
  ensureDir(dir);
  const out = { ok: false, blocked: false, url, title: '', description: '', headlines: [], palette: null, assets: [] };
  const exe = findBrowser();
  if (!exe || !url) return out;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cut36-research-'));
  let browser = null;
  try {
    browser = await puppeteer.launch({ executablePath: exe, headless: true, userDataDir: profile, args: ['--no-first-run', '--hide-scrollbars', '--mute-audio', '--password-store=basic', '--disable-extensions', '--disable-blink-features=AutomationControlled', '--disable-component-update'] });
    const page = await browser.newPage();
    // Consent managers, newsletter pop-ups and chat widgets are loaded from their own hosts: never let them load.
    const NOISE = /cookiebot|usercentrics|onetrust|cookielaw|cookieyes|osano|termly|iubenda|trustarc|didomi|quantcast|cookie-script|consentmanager|klaro|complianz|cookiehub|civiccomputing|cookiefirst|consent\.|privacy-mgmt|klaviyo|privy\.com|justuno|optinmonster|intercom|drift\.com|crisp\.chat|hs-banner|hubspot.*banner|tidio|zendesk.*widget/i;
    await page.setRequestInterception(true);
    page.on('request', (req) => { try { if (NOISE.test(req.url()) && req.resourceType() !== 'document') req.abort(); else req.continue(); } catch {} });
    const sheets = watchStyles(page);
    await page.setUserAgent(UA_MOBILE);
    await page.setViewport({ width: 430, height: 764, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    onLog?.(`opening ${url.replace(/^https?:\/\/(www\.)?/, '')}`);
    await timed('browser.visit', { url, viewport: 'phone 430x764 @2x' }, async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 3200));
      // best-effort: clear cookie walls so captures show the site, not a banner
      await page.evaluate(() => {
        const re = /^(accept( all)?( cookies)?|agree|i agree|allow( all)?( cookies)?|ok|okay|got it|continue|yes,? i agree|accept & close|accept and continue|i understand|that'?s ok|sounds good|reject( all)?|decline|no thanks|only necessary|necessary only)$/i;
        const all = (root, out = []) => { for (const e of root.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) all(e.shadowRoot, out); } return out; };
        for (const b of all(document)) { if (!b.matches || !b.matches('button, [role=button], a, input[type=button], input[type=submit]')) continue; const t = (b.innerText || b.value || '').trim(); if (t && t.length < 30 && re.test(t)) { b.click(); break; } }
      }).catch(() => {});
      await new Promise((r) => setTimeout(r, 900));
      // whatever is still floating over the page (consent bars, newsletter and discount pop-ups, chat bubbles) is not the product
      await page.evaluate(() => {
        const junk = /cookie|consent|gdpr|privacy|newsletter|subscribe|sign ?up|popup|pop-up|modal|overlay|klaviyo|onetrust|intercom|drift|chat-widget|announcement|usercentrics|cmp/i;
        const vw = innerWidth, vh = innerHeight;
        const words = /we use cookies|uses cookies|cookie policy|your privacy|accept all|manage preferences|cookie settings/i;
        // anything that talks about cookies and floats (or sits pinned to the bottom) goes, wherever it lives
        for (const e of [...document.querySelectorAll('body *')]) { if (e.shadowRoot && junk.test(`${e.tagName} ${e.id} ${e.className}`)) { e.remove(); continue; } const t = (e.innerText || '').slice(0, 400); if (!words.test(t) || t.length > 900) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); if ((cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute') && r.width > vw * 0.3 && r.height < vh * 0.95) e.remove(); }
        for (const e of [...document.querySelectorAll('body *')]) {
          const cs = getComputedStyle(e);
          if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
          const r = e.getBoundingClientRect();
          const big = r.width * r.height > vw * vh * 0.12;
          const named = junk.test(`${e.id} ${e.className} ${e.getAttribute('aria-label') || ''}`);
          const dialog = e.matches('dialog, [role=dialog], [aria-modal=true]');
          const nav = e.matches('header, nav') || e.closest('header, nav');
          if ((named || dialog || (big && !nav && r.top > vh * 0.08)) && !e.matches('html, body, main')) e.remove();
        }
        for (const e of document.querySelectorAll('dialog[open], [aria-modal=true], [id*=onetrust], [class*=cookie-banner], [id*=cookie]')) e.remove();
        document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'; document.body.style.position = 'static';
      }).catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
      return { title: await page.title() };
    });
    // walk down the page once so lazy-loaded imagery exists, then come back to the top
    await page.evaluate(async () => { const h = Math.min(document.body.scrollHeight, innerHeight * 7); for (let y = 0; y < h; y += innerHeight * 0.9) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 260)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 500)); }).catch(() => {});
    const info = await page.evaluate(() => {
      const meta = (sel) => document.querySelector(sel)?.getAttribute('content') || '';
      const txt = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
      const heads = [...document.querySelectorAll('h1, h2, h3')].map(txt).filter((t) => t.length > 3 && t.length < 90).slice(0, 10);
      const abs = (u) => { try { return new URL(u, location.href).href; } catch { return ''; } };
      const biggest = (i) => { const ss = (i.getAttribute('srcset') || i.getAttribute('data-srcset') || '').split(',').map((x) => x.trim().split(/\s+/)).filter((x) => x[0]).map(([u, d]) => ({ u, n: parseFloat(d) || 0 })).sort((a, b) => b.n - a.n); return ss[0]?.u || i.currentSrc || i.src || i.getAttribute('data-src') || ''; };
      const imgs = [...document.images].map((i) => ({ src: abs(biggest(i)), w: Math.max(i.naturalWidth, 600 * (i.getAttribute('srcset') ? 1 : 0)), h: Math.max(i.naturalHeight, 400 * (i.getAttribute('srcset') ? 1 : 0)), alt: (i.alt || '').slice(0, 80), y: Math.round(i.getBoundingClientRect().top + scrollY) }))
        .filter((i) => i.src.startsWith('http') && i.w >= 420 && i.h >= 300 && !/sprite|icon|logo|avatar|badge|flag/i.test(i.src));
      // CSS background images often carry the hero
      for (const e of document.querySelectorAll('section, div, header, main')) { const b = getComputedStyle(e).backgroundImage; const m = b && b.match(/url\(["']?(.*?)["']?\)/); const r = e.getBoundingClientRect(); if (m && r.width > 300 && r.height > 240 && r.top + scrollY < 2400) imgs.push({ src: abs(m[1]), w: Math.round(r.width * 2), h: Math.round(r.height * 2), alt: 'background', y: Math.round(r.top + scrollY) }); if (imgs.length > 40) break; }
      const icons = [...document.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="icon"]')].map((l) => ({ href: abs(l.href), size: parseInt((l.sizes?.value || '0').split('x')[0]) || (l.rel.includes('apple') ? 180 : 0) })).sort((a, b) => b.size - a.size);
      const colors = {};
      const add = (c, w) => { if (c) colors[c] = (colors[c] || 0) + w; };
      for (const e of [...document.querySelectorAll('button, a[class*="btn"], a[class*="button"], [class*="cta"], header, nav, h1, h2')].slice(0, 80)) { const cs = getComputedStyle(e); add(cs.backgroundColor, 3); add(cs.color, 1); }
      const body = getComputedStyle(document.body);
      return { title: document.title, description: meta('meta[name="description"]') || meta('meta[property="og:description"]'), ogImage: abs(meta('meta[property="og:image"]') || meta('meta[name="twitter:image"]')), theme: meta('meta[name="theme-color"]'),
        heads, imgs, icons, colors, bodyBg: body.backgroundColor, bodyFg: body.color, textLen: (document.body.innerText || '').length };
    });
    out.title = info.title; out.description = info.description; out.headlines = [...new Set(info.heads)].slice(0, 8);
    out.blocked = BLOCKED.test(info.title) || info.textLen < 160;
    // ---- captures
    if (!out.blocked) {
      for (let i = 0; i < 3; i++) {
        const f = path.join(dir, `site-phone-${i + 1}.png`);
        await page.screenshot({ path: f, type: 'png' });
        const jpg = await toJpeg(f, f.replace(/\.png$/, '.jpg'), 860); fs.rmSync(f, { force: true });
        out.assets.push({ file: jpg, kind: 'image', role: 'site capture (phone)', note: i === 0 ? 'top of the page as seen on a phone' : `the page scrolled ${i} screen${i > 1 ? 's' : ''} down` });
        await page.evaluate(() => window.scrollBy({ top: innerHeight * 0.92, behavior: 'instant' }));
        await new Promise((r) => setTimeout(r, 900));
      }
      await page.setUserAgent(UA_DESKTOP);
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 2600));
      const f = path.join(dir, 'site-desktop.png');
      await page.screenshot({ path: f, type: 'png' }).catch(() => {});
      if (fs.existsSync(f)) { const jpg = await toJpeg(f, f.replace(/\.png$/, '.jpg'), 1440); fs.rmSync(f, { force: true }); out.assets.push({ file: jpg, kind: 'image', role: 'site capture (desktop)', note: 'the home page on a laptop' }); }
    }
    // ---- product imagery: og:image first, then the largest images nearest the top
    const seen = new Set(); const picks = [];
    if (info.ogImage) picks.push({ src: info.ogImage, alt: 'share image', og: true });
    for (const i of info.imgs.sort((a, b) => (b.w * b.h) / (1 + b.y / 1500) - (a.w * a.h) / (1 + a.y / 1500))) { const key = i.src.split('?')[0]; if (seen.has(key)) continue; seen.add(key); picks.push(i); if (picks.length >= 7) break; }
    let n = 0;
    await timed('http.download_images', { count: picks.length, from: url }, async () => {
      for (const p of picks) {
        if (n >= 5) break;
        try {
          const raw = path.join(dir, `raw-${n}`);
          await download(p.src, raw, url);
          const jpg = await toJpeg(raw, path.join(dir, `product-${n + 1}.jpg`)); fs.rmSync(raw, { force: true });
          const meta = await probe(jpg);
          if (meta.width < 380 || meta.height < 260) { fs.rmSync(jpg, { force: true }); continue; }
          out.assets.unshift({ file: jpg, kind: 'image', role: 'product image', note: p.og ? 'the page\'s share image' : (p.alt || 'image from the page'), source: p.src });
          n++;
        } catch { /* skip images that will not download */ }
      }
      return { downloaded: n };
    });
    // ---- store product feed, where one exists: clean pack shots and the real product names
    try {
      const feed = await (await fetch(new URL('/products.json?limit=12', url).href, { headers: { 'user-agent': UA_DESKTOP, accept: 'application/json' }, signal: AbortSignal.timeout(9000) })).json();
      const products = (feed.products || []).filter((p) => p.images?.length).slice(0, 4);
      out.products = (feed.products || []).slice(0, 8).map((p) => p.title).filter(Boolean);
      let k = 0;
      for (const p of products) {
        try { const raw = path.join(dir, `feed-raw-${k}`); await download(p.images[0].src, raw, url); const jpg = await toJpeg(raw, path.join(dir, `packshot-${k + 1}.jpg`)); fs.rmSync(raw, { force: true }); out.assets.unshift({ file: jpg, kind: 'image', role: 'product image', note: `pack shot: ${p.title}`, source: p.images[0].src }); k++; } catch {}
      }
    } catch { /* not a store, or no public feed */ }
    // ---- logo
    for (const ic of info.icons.slice(0, 2)) {
      if (ic.size && ic.size < 96) continue;
      try { const raw = path.join(dir, 'logo-raw'); await download(ic.href, raw, url); const png = path.join(dir, 'logo.png'); await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-frames:v', '1', png]); fs.rmSync(raw, { force: true }); const m = await probe(png); if (m.width >= 96) { out.assets.push({ file: png, kind: 'image', role: 'logo', note: 'site icon' }); break; } } catch {}
    }
    // ---- brand colours: the site's own background, text and most-used saturated colour
    const bg = hex(info.bodyBg) || '#ffffff'; const fg = hex(info.bodyFg) || '#111111';
    const ranked = Object.entries(info.colors).map(([c, w]) => ({ h: hex(c), w })).filter((c) => c.h).map((c) => ({ ...c, ...sat(c.h) })).filter((c) => c.s > 0.35 && c.l > 0.18 && c.l < 0.9).sort((a, b) => b.w * b.s - a.w * a.s);
    const theme = /^#[0-9a-f]{6}$/i.test(info.theme) && sat(info.theme).s > 0.3 ? info.theme : null;
    out.palette = { bg, fg, accent: ranked[0]?.h || theme || null };
    // ---- the brand's own parts: logo, headline typeface, button (read at desktop width, where the full mark shows)
    if (!out.blocked) {
      try {
        out.brand = await timed('browser.read_brand', { url }, () => collectBrand(page, { dir, url, sheets, palette: out.palette }), (b) => ({ logo: b?.logo ? `${b.logo.kind}${b.logo.mono ? ' (one colour)' : ''}` : null, font: b?.font ? `${b.font.family} ${b.font.weight}` : null, button: b?.button || null }));
        if (out.brand?.logo) out.assets.push({ file: out.brand.logo.file, kind: 'image', role: 'brand logo', note: 'the logo from the site header' });
      } catch { out.brand = null; }
    }
    out.ok = !out.blocked && out.assets.length > 0;
    for (const a of out.assets) { const m = await probe(a.file).catch(() => null); if (m) { a.width = m.width; a.height = m.height; } }
  } catch (e) { out.error = String(e.message || e).slice(0, 200); }
  finally { try { await browser?.close(); } catch {} fs.rm(profile, { recursive: true, force: true }, () => {}); }
  // blocked or empty: fall back to the share image from the raw HTML
  if (!out.assets.some((a) => a.role === 'product image')) {
    try {
      const html = await (await fetch(url, { headers: { 'user-agent': UA_DESKTOP, accept: 'text/html' }, signal: AbortSignal.timeout(12000) })).text();
      const og = html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i)?.[1] || html.match(/content=["']([^"']+)["'][^>]*property=["']og:image/i)?.[1];
      out.title ||= html.match(/<title[^>]*>([^<]{2,120})/i)?.[1]?.trim() || '';
      out.description ||= html.match(/name=["']description["'][^>]*content=["']([^"']+)/i)?.[1] || '';
      if (og) { const raw = path.join(dir, 'og-raw'); await download(new URL(og, url).href, raw, url); const jpg = await toJpeg(raw, path.join(dir, 'product-og.jpg')); fs.rmSync(raw, { force: true }); const m = await probe(jpg); out.assets.unshift({ file: jpg, kind: 'image', role: 'product image', note: 'the page\'s share image', width: m.width, height: m.height }); out.ok = true; }
    } catch {}
  }
  return out;
}

/** A labelled sheet of the collected assets so the director can look at what it has. */
export async function assetSheet(assets, outFile) {
  const imgs = assets.filter((a) => a.kind === 'image').slice(0, 10);
  if (!imgs.length) return null;
  const dir = outFile + '.cells'; fs.rmSync(dir, { recursive: true, force: true }); ensureDir(dir);
  const showLabels = await supportsDrawtext();
  await Promise.all(imgs.map((a, i) => {
    const label = showLabels ? `,drawtext=text='${a.id}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.8:boxborderw=6` : '';
    return run('ffmpeg', ['-y', '-loglevel', 'error', '-i', a.path || a.file, '-frames:v', '1', '-vf', `scale=300:300:force_original_aspect_ratio=decrease,pad=300:300:(ow-iw)/2:(oh-ih)/2:color=0x202020${label},format=yuvj420p`, '-pix_fmt', 'yuvj420p', '-q:v', '3', path.join(dir, String(i).padStart(2, '0') + '.jpg')]);
  }));
  const cols = Math.min(5, imgs.length);
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(dir, '%02d.jpg'), '-vf', `tile=${cols}x${Math.ceil(imgs.length / cols)}:padding=6:margin=6:color=0x101010`, '-frames:v', '1', '-q:v', '3', outFile]);
  fs.rmSync(dir, { recursive: true, force: true });
  return outFile;
}
