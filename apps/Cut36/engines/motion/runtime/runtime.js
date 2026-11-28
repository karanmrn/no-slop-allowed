// Cut36 motion stage runtime (browser side).
// Builds one composition from a template module or from director-authored html/css/js,
// then exposes a deterministic seek so the renderer can capture exact frames.
//
// Template contract:  export const meta = {...};  export default function build(ctx) {}
//   ctx = { root, props, tl, gsap, W, H, fps, duration, style, alpha, h, onFrame }
//   - author in the 1080-wide design canvas (W=1080, H=1920 for 9:16); the stage scales to output size
//   - put ALL animation on `tl` (a paused GSAP timeline, seconds) or in CSS animations — both are seeked
//   - use onFrame((t, frame) => {...}) for canvas/procedural drawing; never use timers, rAF or Date.now()
import { resolveStyle } from './styles.js';

const job = window.__JOB || (location.hash.length > 1 ? JSON.parse(decodeURIComponent(location.hash.slice(1))) : {});
const OUT_W = job.width || 720;
const OUT_H = job.height || 1280;
const fps = job.fps || 30;
const duration = job.duration || 3;
const W = 1080;
const H = Math.round((1080 * OUT_H) / OUT_W);

const stage = document.getElementById('stage');
const root = document.getElementById('root');
stage.style.width = OUT_W + 'px';
stage.style.height = OUT_H + 'px';
root.style.width = W + 'px';
root.style.height = H + 'px';
root.style.transform = `scale(${OUT_W / W})`;

const style = resolveStyle(job.style);
const vars = {
  '--bg': style.palette.bg, '--fg': style.palette.fg, '--accent': style.palette.accent, '--muted': style.palette.muted, '--panel': style.palette.panel,
  '--font-display': style.fontDisplay, '--font-body': style.fontBody, '--font-mono': style.fontMono,
  '--display-weight': style.displayWeight, '--display-case': style.displayCase, '--radius': style.radius + 'px', '--grain': style.grain,
};
for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, String(v));
if (job.alpha) root.classList.add('alpha');

const { gsap } = window;
gsap.registerPlugin(window.SplitText, window.CustomEase, window.DrawSVGPlugin, window.MorphSVGPlugin, window.ScrambleTextPlugin, window.TextPlugin);
gsap.ticker.lagSmoothing(0);
window.CustomEase.create('c36.out', '0.16,1,0.3,1'); // long confident settle
window.CustomEase.create('c36.inOut', '0.65,0,0.35,1');
window.CustomEase.create('c36.snap', '0.2,0,0,1'); // fast attack, editorial
window.CustomEase.create('c36.in', '0.7,0,0.84,0');
const tl = gsap.timeline({ paused: true, defaults: { ease: 'c36.out', duration: 0.6 } });
const frameFns = [];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const h = {
  /** el('div', { class, style: {..}|string, text, html, parent, attrs }) */
  el(tag, opts = {}) {
    const svgTags = ['svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'g', 'ellipse', 'text', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'filter'];
    const e = svgTags.includes(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    if (opts.class) e.setAttribute('class', opts.class);
    if (opts.style) typeof opts.style === 'string' ? e.setAttribute('style', opts.style) : Object.assign(e.style, opts.style);
    if (opts.text != null) e.textContent = opts.text;
    if (opts.html != null) e.innerHTML = opts.html;
    if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) e.setAttribute(k, v);
    (opts.parent || root).appendChild(e);
    return e;
  },
  /** Split text into spans. Returns array of elements. by: 'words' | 'chars' | 'lines' */
  split(elm, by = 'words') {
    const s = new window.SplitText(elm, { type: by === 'chars' ? 'words,chars' : by, wordsClass: 'word', charsClass: 'char', linesClass: 'line' });
    return by === 'chars' ? s.chars : by === 'lines' ? s.lines : s.words;
  },
  /** Shrink/grow font-size until the element fits inside maxW x maxH (design px). */
  fit(elm, maxW, maxH = Infinity, { min = 28, max = 420 } = {}) {
    let lo = min, hi = max;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      elm.style.fontSize = mid + 'px';
      const ok = elm.scrollWidth <= maxW + 1 && elm.offsetWidth <= maxW + 1 && elm.offsetHeight <= maxH + 1;
      if (ok) lo = mid; else hi = mid;
    }
    elm.style.fontSize = Math.floor(lo) + 'px';
    return Math.floor(lo);
  },
  /** Local file path or URL -> something an <img>/<video> can load. */
  asset(p) { return !p ? '' : /^(https?:|data:|file:|blob:)/.test(p) ? p : 'file://' + encodeURI(p); },
  rand: mulberry32(Number(job.seed ?? (job.props && job.props.seed) ?? 7)),
  clamp: (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  /** progress 0..1 of time t inside [a,b] */
  prog: (t, a, b) => Math.min(1, Math.max(0, (t - a) / Math.max(1e-6, b - a))),
  safe: { top: 210, bottom: 400, x: 84, right: 150 },
};

const ctx = { root, props: job.props || {}, tl, gsap, W, H, fps, duration, style, alpha: !!job.alpha, h, onFrame: (fn) => frameFns.push(fn) };

async function load() {
  // fonts first: templates measure text (h.fit) while building, and fallback metrics would mis-size it
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  if (job.css) h.el('style', { text: job.css, parent: document.head });
  if (job.html) root.innerHTML = job.html;
  let mod = null;
  if (job.template) mod = await import(`../templates/${job.template}.js`);
  else if (job.js) {
    const src = /export\s+default/.test(job.js) ? job.js : `export default function build(ctx){ const {root,props,tl,gsap,W,H,fps,duration,style,alpha,h,onFrame}=ctx;\n${job.js}\n}`;
    mod = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  }
  if (mod && typeof mod.default === 'function') await mod.default(ctx);
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  await document.fonts.ready;
  await Promise.all([...root.querySelectorAll('img')].map((i) => (i.complete && i.naturalWidth ? null : i.decode().catch(() => null))));
  tl.time(0, false);
}

// A flash-length shot cannot afford an entrance: start it part-way in so the frame is full from frame 0.
const lead = job.lead ?? (duration < 0.9 ? 0.5 : duration < 1.3 ? 0.28 : 0);
window.__seek = async (t) => {
  const tt = Math.max(0, Math.min(t, duration)) + lead;
  tl.time(Math.min(tt, tl.duration()), false);
  for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = tt * 1000; } catch {} }
  const frame = Math.round(tt * fps);
  for (const fn of frameFns) await fn(tt, frame);
  return true;
};

// Measured layout checks the critic can cite: text leaving the frame, platform-UI collisions, tiny type.
window.__lint = () => {
  const issues = [];
  const rootRect = root.getBoundingClientRect();
  const scale = rootRect.width / W;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const txt = node.textContent.trim();
    const elm = node.parentElement;
    if (!txt || !elm || seen.has(elm) || ['STYLE', 'SCRIPT'].includes(elm.tagName)) continue;
    seen.add(elm);
    let op = 1;
    for (let e = elm; e && e !== root.parentElement; e = e.parentElement) { const cs = getComputedStyle(e); op *= parseFloat(cs.opacity); if (cs.visibility === 'hidden' || cs.display === 'none') op = 0; }
    if (op < 0.35) continue;
    const r = elm.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const box = { x: (r.left - rootRect.left) / scale, y: (r.top - rootRect.top) / scale, w: r.width / scale, h: r.height / scale };
    const fontPx = parseFloat(getComputedStyle(elm).fontSize);
    const label = txt.slice(0, 40);
    if (box.x < -2 || box.y < -2 || box.x + box.w > W + 2 || box.y + box.h > H + 2) issues.push({ kind: 'clipped', text: label, box });
    else if (!job.allowUnsafe && (box.y + box.h > H - 260 || box.y < 110)) issues.push({ kind: 'ui-overlap', text: label, box });
    if (fontPx < 30 && txt.length > 3) issues.push({ kind: 'tiny-type', text: label, fontPx });
  }
  return issues;
};

window.__ready = load().then(() => true).catch((e) => { window.__error = String((e && e.stack) || e); return false; });
