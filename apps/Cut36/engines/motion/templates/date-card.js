// Date card — a centred date/number and a few lines of copy over a slow atmospheric canvas.
export const meta = {
  label: 'Date card',
  description: 'A centred date or number with 1–3 short lines of copy over a slow atmospheric background drawn on canvas (rising embers, aurora colour fields or a twinkling starfield). The date resolves from blur to sharp, copy fades up line by line, then everything holds to be read.',
  bestFor: ['date', 'timeline', 'chapter', 'milestone', 'time-jump', 'cold-open'],
  alpha: false,
  props: {
    date: { type: 'string', default: 'March 2027', description: 'the date or number, short (max ~14 characters)' },
    lines: { type: 'string[]', default: ['The year everything', 'started moving.'], description: '1–3 short lines of copy under the date, max ~28 characters each' },
    kicker: { type: 'string', default: '', description: 'tiny label above the date (e.g. "CHAPTER 02")' },
    mood: { type: 'string', default: 'embers', description: '"embers" (rising glowing motes) | "aurora" (slow colour fields) | "stars" (twinkling starfield) | "none" (plain)' },
    exit: { type: 'boolean', default: true, description: 'fade the text out in the last 0.3s (set false if the next shot hard-cuts on a held frame)' },
  },
};

const fontsReady = () => Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));

function rgbOf(g, color, fallback) {
  g.fillStyle = fallback; g.fillStyle = color;
  const v = String(g.fillStyle);
  if (v[0] === '#') { const n = parseInt(v.slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = v.match(/[\d.]+/g) || [255, 255, 255];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export default async function build({ root, props, tl, duration, h, W, H, style, onFrame }) {
  await fontsReady();
  const bare = props.date == null && props.lines == null;
  const dateText = String(props.date ?? meta.props.date.default);
  const lines = (Array.isArray(props.lines) ? props.lines : bare ? meta.props.lines.default : []).map(String).filter(Boolean).slice(0, 3);
  const mood = ['embers', 'aurora', 'stars', 'none'].includes(props.mood) ? props.mood : 'embers';
  root.classList.add('grain');

  // --- atmosphere (half-res canvas, every frame a pure function of t) ---
  const cw = Math.round(W / 2), ch = Math.round(H / 2);
  const cv = h.el('canvas', { attrs: { width: cw, height: ch }, style: { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' } });
  const g = cv.getContext('2d');
  const bg = rgbOf(g, style.palette.bg, '#050505'), fg = rgbOf(g, style.palette.fg, '#ffffff'), ac = rgbOf(g, style.palette.accent, '#ff4d1f');
  const light = (bg[0] * 0.299 + bg[1] * 0.587 + bg[2] * 0.114) > 140;
  const TAU = Math.PI * 2;
  const wrapv = (v, m) => ((v % m) + m) % m;

  const sprite = (col) => {
    const s = document.createElement('canvas'); s.width = s.height = 64;
    const sg = s.getContext('2d');
    const gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.25, rgba(col, 0.55)); gr.addColorStop(0.6, rgba(col, 0.14)); gr.addColorStop(1, rgba(col, 0));
    sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
    return s;
  };

  let draw = () => {};
  if (mood === 'embers') {
    const glow = sprite(ac);
    const core = light ? mix(ac, fg, 0.25) : mix(ac, [255, 255, 255], 0.6);
    const motes = Array.from({ length: 58 }, () => ({ x: h.rand(), y: h.rand(), z: 0.2 + h.rand() * 0.8, sway: 6 + h.rand() * 20, f: 0.35 + h.rand() * 0.8, ph: h.rand() * TAU, tw: 1.5 + h.rand() * 3.5, tph: h.rand() * TAU }));
    const bokeh = Array.from({ length: 7 }, () => ({ x: h.rand(), y: h.rand(), r: 46 + h.rand() * 70, v: 5 + h.rand() * 9, a: 0.05 + h.rand() * 0.07, ph: h.rand() * TAU }));
    draw = (t) => {
      // heat from below
      const base = g.createRadialGradient(cw * 0.5, ch * 1.08, 0, cw * 0.5, ch * 1.08, ch * 0.75);
      base.addColorStop(0, rgba(ac, light ? 0.2 : 0.26)); base.addColorStop(1, rgba(ac, 0));
      g.fillStyle = base; g.fillRect(0, 0, cw, ch);
      for (const b of bokeh) {
        const span = ch + b.r * 2;
        const y = wrapv(b.y * span - b.v * t, span) - b.r;
        const x = b.x * cw + Math.sin(t * 0.22 + b.ph) * 16;
        g.globalAlpha = b.a * (0.75 + 0.25 * Math.sin(t * 0.7 + b.ph));
        g.drawImage(glow, x - b.r, y - b.r, b.r * 2, b.r * 2);
      }
      for (const m of motes) {
        const span = ch + 60;
        const y = wrapv(m.y * span - (14 + 44 * m.z) * t, span) - 30;
        const x = m.x * cw + Math.sin(t * m.f + m.ph) * m.sway * m.z + Math.sin(t * 0.17 + m.ph * 2) * 10;
        const life = Math.pow(h.clamp(y / ch + 0.12), 0.8); // cool as they rise
        const tw = 0.72 + 0.28 * Math.sin(t * m.tw + m.tph);
        const r = 0.7 + 2.1 * m.z;
        g.globalAlpha = life * tw * (0.3 + 0.6 * m.z);
        g.drawImage(glow, x - r * 5, y - r * 5, r * 10, r * 10);
        g.globalAlpha = life * tw * (0.5 + 0.5 * m.z);
        g.fillStyle = rgba(core, 1);
        g.beginPath(); g.arc(x, y, r * 0.62, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    };
  } else if (mood === 'aurora') {
    // light kits: stay in warm tints of the accent (ink-coloured fields read as dirt on paper)
    const cols = light ? [ac, mix(ac, bg, 0.3), mix(ac, [255, 255, 255], 0.45), mix(ac, bg, 0.6)] : [ac, mix(ac, fg, 0.55), mix(ac, bg, 0.35), mix(fg, bg, 0.5)];
    const blobs = cols.map((c, i) => ({ c, px: h.rand() * TAU, py: h.rand() * TAU, pr: h.rand() * TAU, fx: 0.16 + h.rand() * 0.14, fy: 0.12 + h.rand() * 0.12, a: (light ? 0.34 : 0.4) * (i === 3 ? 0.45 : 1 - i * 0.14), cx: 0.2 + 0.2 * i, cy: [0.2, 0.78, 0.52, 0.34][i] }));
    cv.style.filter = 'blur(28px)';
    cv.style.transform = 'scale(1.12)';
    draw = (t) => {
      for (const b of blobs) {
        const x = cw * (b.cx + 0.3 * Math.sin(t * b.fx + b.px));
        const y = ch * (b.cy + 0.16 * Math.cos(t * b.fy + b.py));
        const r = cw * (0.72 + 0.16 * Math.sin(t * 0.21 + b.pr));
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, rgba(b.c, b.a)); gr.addColorStop(0.5, rgba(b.c, b.a * 0.42)); gr.addColorStop(1, rgba(b.c, 0));
        g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      }
    };
  } else if (mood === 'stars') {
    const glow = sprite(mix(fg, ac, 0.35));
    const stars = Array.from({ length: 170 }, () => ({ x: h.rand(), y: h.rand(), z: 0.15 + h.rand() * 0.85, tw: 0.9 + h.rand() * 2.6, ph: h.rand() * TAU, hot: h.rand() < 0.1 }));
    draw = (t) => {
      const neb = g.createRadialGradient(cw * 0.72, ch * 0.24, 0, cw * 0.72, ch * 0.24, cw * 0.95);
      neb.addColorStop(0, rgba(ac, light ? 0.1 : 0.13)); neb.addColorStop(1, rgba(ac, 0));
      g.fillStyle = neb; g.fillRect(0, 0, cw, ch);
      for (const s of stars) {
        const x = wrapv(s.x * cw + t * 5.5 * s.z * s.z, cw);
        const y = wrapv(s.y * ch - t * 2.2 * s.z * s.z, ch);
        const tw = 0.5 + 0.5 * Math.sin(t * s.tw + s.ph);
        const a = (0.18 + 0.82 * s.z) * (0.4 + 0.6 * tw);
        const r = 0.35 + 1.15 * s.z * s.z;
        if (s.hot) { g.globalAlpha = a * 0.6; g.drawImage(glow, x - r * 7, y - r * 7, r * 14, r * 14); }
        g.globalAlpha = a;
        g.fillStyle = rgba(s.hot ? mix(fg, ac, 0.3) : fg, 1);
        g.beginPath(); g.arc(x, y, s.hot ? r * 1.25 : r, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    };
  }
  onFrame((t) => {
    g.globalAlpha = 1;
    g.fillStyle = rgba(bg, 1); g.fillRect(0, 0, cw, ch);
    draw(t);
  });

  // legibility: a quiet pool behind the text and a soft edge vignette, both in the kit's own background colour
  if (mood !== 'none') {
    h.el('div', { class: 'fill', style: { background: `radial-gradient(ellipse 78% 34% at 50% 45%, color-mix(in srgb, var(--bg) ${mood === 'aurora' ? 58 : 66}%, transparent) 0%, transparent 72%)` } });
    h.el('div', { class: 'fill', style: { background: 'radial-gradient(ellipse 95% 78% at 50% 48%, transparent 52%, color-mix(in srgb, var(--bg) 82%, transparent) 100%)' } });
  }

  // --- type ---
  const wrap = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', right: 'var(--safe-x)', top: 'var(--safe-top)', bottom: 'var(--safe-bottom)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' } });
  const maxW = W - h.safe.x * 2;
  let kicker = null;
  if (props.kicker) kicker = h.el('div', { parent: wrap, class: 'mono', text: props.kicker, style: { fontSize: '30px', letterSpacing: '0.24em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: '46px', paddingLeft: '0.24em' } });
  const dateEl = h.el('div', { parent: wrap, class: 'display nowrap', text: dateText, style: { fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: '1', display: 'inline-block', padding: '0.04em 0' } });
  h.fit(dateEl, maxW, 340, { min: 38, max: 300 });
  let rule = null;
  const lineEls = [];
  if (lines.length) {
    rule = h.el('div', { parent: wrap, style: { width: '104px', height: '3px', background: 'var(--accent)', margin: '58px 0 50px' } });
    let size = 50;
    for (const text of lines) {
      const l = h.el('div', { parent: wrap, class: 'nowrap', text, style: { display: 'inline-block', lineHeight: '1.34', fontWeight: '450', letterSpacing: '-0.005em', color: 'color-mix(in srgb, var(--fg) 86%, transparent)' } });
      size = Math.min(size, h.fit(l, maxW, Infinity, { min: 32, max: 50 }));
      lineEls.push(l);
    }
    for (const l of lineEls) l.style.fontSize = size + 'px';
  }

  // --- motion ---
  const inDur = Math.min(1.2, Math.max(0.4, duration * 0.34));
  if (kicker) tl.from(kicker, { opacity: 0, letterSpacing: '0.4em', duration: inDur * 0.8, ease: 'power2.out' }, 0);
  tl.fromTo(dateEl, { opacity: 0, filter: 'blur(26px)', scale: 1.12 }, { opacity: 1, filter: 'blur(0px)', scale: 1, duration: inDur, ease: 'power3.out' }, 0.04);
  if (rule) tl.from(rule, { scaleX: 0, duration: Math.min(0.6, inDur * 0.8), ease: 'c36.inOut' }, inDur * 0.4);
  const gap = Math.min(0.24, duration * 0.07);
  lineEls.forEach((l, i) => tl.from(l, { opacity: 0, y: 26, duration: Math.min(0.7, Math.max(0.3, duration * 0.3)), ease: 'power3.out' }, inDur * 0.55 + i * gap));
  // slow push keeps the hold alive
  tl.fromTo(wrap, { scale: 1 }, { scale: 1.04, duration, ease: 'none' }, 0);
  if (props.exit !== false && duration > 1.2) {
    tl.to(wrap, { opacity: 0, filter: 'blur(12px)', duration: 0.3, ease: 'c36.in' }, duration - 0.32);
  }
}
