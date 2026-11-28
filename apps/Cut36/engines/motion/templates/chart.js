// Chart — bars or a line on a hairline grid. One datum gets the accent; everything else stays quiet.
export const meta = {
  label: 'Chart',
  description: 'A clean animated chart: bars growing from the baseline or a line wiping in over a soft area fill, on 3–4 hairline gridlines with mono ticks. One highlighted datum takes the accent colour and a large value callout. Title top-left, unit/source in small mono.',
  bestFor: ['data', 'growth', 'comparison', 'proof', 'trend'],
  alpha: false,
  props: {
    kind: { type: 'string', default: 'bars', description: '"bars" or "line"' },
    data: { type: '{label,value}[]', default: [{ label: 'W1', value: 12 }, { label: 'W2', value: 19 }, { label: 'W3', value: 27 }, { label: 'W4', value: 41 }, { label: 'W5', value: 58 }, { label: 'W6', value: 86 }], description: '2–8 points, short labels (≤5 characters), non-negative values' },
    highlight: { type: 'string', default: 'W6', description: 'label of the datum to accent and call out (line charts call out the last point when omitted)' },
    title: { type: 'string', default: 'Weekly active creators', description: 'short chart title' },
    unit: { type: 'string', default: 'thousands', description: 'unit or source line under the title; a 1–2 character unit ("%", "$", "x", "s") is attached to the values instead' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s' },
  },
};

function niceStep(range, n) {
  const raw = Math.max(range, 1e-9) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
}
function compact(v) {
  const a = Math.abs(v);
  const trim = (n, d) => String(Number(n.toFixed(d)));
  if (a >= 1e9) return trim(v / 1e9, 1) + 'B';
  if (a >= 1e6) return trim(v / 1e6, 1) + 'M';
  if (a >= 1e4) return trim(v / 1e3, 1) + 'K';
  if (a >= 1e3) return Math.round(v).toLocaleString('en-US');
  return trim(v, a < 10 ? 2 : 1);
}

export default async function build({ root, props, tl, gsap, duration, h, W, alpha }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  const D = meta.props;
  const demo = !Array.isArray(props.data) || props.data.length < 2;
  const data = (demo ? D.data.default : props.data).slice(0, 8).map((d) => ({ label: String(d.label ?? ''), value: Math.max(0, Number(d.value) || 0) }));
  const kind = props.kind === 'line' ? 'line' : 'bars';
  const title = String(props.title ?? (demo ? D.title.default : ''));
  const rawUnit = String(props.unit ?? (demo ? D.unit.default : '')).trim();
  const shortUnit = rawUnit.length > 0 && rawUnit.length <= 2 ? rawUnit : '';
  const sub = shortUnit ? '' : rawUnit;
  const withUnit = (s) => (!shortUnit ? s : /^[$€£¥]$/.test(shortUnit) ? shortUnit + s : s + shortUnit);
  const key = (s) => String(s || '').trim().toLowerCase();
  const hlKey = key(props.highlight ?? (demo ? D.highlight.default : ''));
  let hi = hlKey ? data.findIndex((d) => key(d.label) === hlKey) : -1;
  if (hi < 0 && kind === 'line') hi = data.length - 1;
  const n = data.length;
  if (!alpha) root.classList.add('grain');

  const X0 = h.safe.x, CW = W - h.safe.x * 2;
  const hair = (pct) => `color-mix(in srgb, var(--fg) ${pct}%, transparent)`;

  // --- header ---
  const header = h.el('div', { class: 'abs', style: { left: X0 + 'px', top: '250px', width: CW + 'px' } });
  let titleEl = null, subEl = null;
  if (title) {
    const m = h.el('div', { parent: header, class: 'line-mask', style: { padding: '0.06em 0 0.14em', margin: '-0.06em 0 -0.14em' } });
    titleEl = h.el('div', { parent: m, class: 'display', text: title, style: { fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: '1.08', maxWidth: '100%', textWrap: 'balance' } });
    h.fit(titleEl, CW, 200, { min: 44, max: 96 });
  }
  if (sub) subEl = h.el('div', { parent: header, class: 'mono', text: sub, style: { fontSize: '30px', letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--muted)', marginTop: title ? '30px' : '0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } });

  // --- scale ---
  const vals = data.map((d) => d.value);
  const vMax = Math.max(...vals, 1e-9), vMin = Math.min(...vals);
  // 2–5 intervals: take the nice step that leaves the least empty headroom (ties go to fewer gridlines)
  const zoomed = kind === 'line' && vMin > vMax * 0.6;
  let step = 1, lo = 0, top = Infinity;
  for (const k of [3, 4, 5]) {
    const s = niceStep(zoomed ? vMax - vMin : vMax, k);
    const l = zoomed ? Math.floor(vMin / s + 1e-9) * s : 0;
    let t = Math.ceil(vMax / s - 1e-9) * s;
    if (t <= l) t = l + s;
    if ((t - l) / s <= 5 && t - l < top - lo - s * 1e-6) { step = s; lo = l; top = t; }
  }
  if (!isFinite(top)) { step = niceStep(vMax, 3); lo = 0; top = Math.ceil(vMax / step) * step || step; }
  const ticks = [];
  for (let v = lo; v <= top + step * 1e-6; v += step) ticks.push(Number(v.toPrecision(10)));

  // --- plot frame ---
  const plotTop = Math.max(560, 250 + header.offsetHeight + 190);
  const plotBottom = 1350;
  const PH = plotBottom - plotTop;
  const plot = h.el('div', { class: 'abs', style: { left: X0 + 'px', top: plotTop + 'px', width: CW + 'px', height: PH + 'px' } });
  const tickEls = ticks.map((v) => h.el('div', { parent: plot, class: 'mono', text: withUnit(compact(v)), style: { position: 'absolute', left: '0', top: PH * (1 - (v - lo) / (top - lo)) + 'px', transform: 'translateY(-50%)', fontSize: '30px', lineHeight: '1', color: 'var(--muted)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } }));
  const G = Math.max(...tickEls.map((e) => e.offsetWidth)) + 26;
  for (const e of tickEls) { e.style.width = G - 26 + 'px'; e.style.textAlign = 'right'; }
  const PW = CW - G;
  const area = h.el('div', { parent: plot, class: 'abs', style: { left: G + 'px', top: '0', width: PW + 'px', height: PH + 'px' } });
  const gridEls = ticks.map((v, i) => h.el('div', { parent: area, class: 'abs', style: { left: '0', right: '0', top: PH * (1 - (v - lo) / (top - lo)) - 1 + 'px', height: '2px', background: hair(i === 0 ? 42 : 13), transformOrigin: '0 50%' } }));
  const yOf = (v) => PH * (1 - (v - lo) / (top - lo));

  // x labels (shared by both kinds); trimmed until they fit their slot
  const pad = kind === 'line' ? 26 : 0;
  const slot = kind === 'line' ? (PW - pad * 2) / Math.max(1, n - 1) : PW / n;
  const xOf = (i) => (kind === 'line' ? pad + i * slot : (i + 0.5) * slot);
  const xEls = data.map((d, i) => {
    const e = h.el('div', { parent: area, class: 'mono', text: d.label, style: { position: 'absolute', top: PH + 26 + 'px', fontSize: '30px', lineHeight: '1', letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap', color: i === hi ? 'var(--fg)' : 'var(--muted)' } });
    while (e.offsetWidth > slot - 10 && e.textContent.length > 2) e.textContent = e.textContent.slice(0, -1);
    e.style.left = h.clamp(xOf(i) - e.offsetWidth / 2, -G, PW - e.offsetWidth) + 'px';
    return e;
  });

  // --- timing ---
  const tStart = Math.min(0.3, duration * 0.14);
  const out = props.exit !== false && duration > 1.2;
  const marks = []; // [el, time] pairs that fade in

  if (titleEl) tl.from(titleEl, { yPercent: 115, duration: Math.min(0.7, duration * 0.35) }, 0);
  if (subEl) tl.from(subEl, { opacity: 0, y: 14, duration: 0.4 }, Math.min(0.18, duration * 0.1));
  tl.from(gridEls, { scaleX: 0, duration: Math.min(0.7, duration * 0.35), ease: 'c36.inOut', stagger: 0.04 }, 0.04);
  tl.from(tickEls, { opacity: 0, duration: 0.3, ease: 'power2.out', stagger: 0.04 }, 0.12);
  tl.from(xEls, { opacity: 0, y: 12, duration: 0.35, stagger: Math.min(0.05, (duration * 0.2) / n) }, tStart);

  const callout = (text, cx, bottomY, size, below = false) => {
    // sits on a bg-coloured plate so gridlines never run through the figure
    const e = h.el('div', { parent: area, class: 'display', text: withUnit(text), style: { position: 'absolute', fontSize: size + 'px', lineHeight: '1', letterSpacing: '0', fontWeight: 'var(--display-weight)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', padding: '6px 12px 4px', background: alpha || below ? 'transparent' : 'var(--bg)' } });
    e.style.left = h.clamp(cx - e.offsetWidth / 2, -12, PW - e.offsetWidth + 12) + 'px';
    e.style.top = (below ? bottomY : bottomY - e.offsetHeight + 4) + 'px';
    return e;
  };

  if (kind === 'bars') {
    const bw = Math.min(slot * 0.62, 132);
    const barDur = Math.min(0.9, duration * 0.38);
    const st = Math.min(0.08, (duration * 0.22) / n);
    const showAll = n <= 6;
    data.forEach((d, i) => {
      const bh = Math.max(4, PH - yOf(d.value));
      const bar = h.el('div', { parent: area, class: 'abs', style: { left: xOf(i) - bw / 2 + 'px', bottom: '0', width: bw + 'px', height: bh + 'px', background: hi < 0 ? 'var(--fg)' : i === hi ? 'var(--accent)' : hair(24), borderRadius: 'calc(var(--radius) * 0.3) calc(var(--radius) * 0.3) 0 0', transformOrigin: '50% 100%' } });
      const at = tStart + i * st;
      tl.from(bar, { scaleY: 0, duration: barDur, ease: 'c36.out' }, at);
      let lab = null;
      if (i === hi) lab = callout(compact(d.value), xOf(i), PH - bh - 18, h.clamp(slot * 0.5, 44, 76));
      else if (showAll) {
        lab = h.el('div', { parent: area, class: 'mono', text: withUnit(compact(d.value)), style: { position: 'absolute', fontSize: '30px', lineHeight: '1', color: 'var(--muted)', whiteSpace: 'nowrap' } });
        if (lab.offsetWidth > slot - 6) lab.remove(), (lab = null);
        else { lab.style.left = xOf(i) - lab.offsetWidth / 2 + 'px'; lab.style.top = PH - bh - 18 - 30 + 'px'; }
      }
      if (lab) marks.push([lab, at + barDur * 0.5]);
    });
  } else {
    const pts = data.map((d, i) => [xOf(i), yOf(d.value)]);
    const svg = h.el('svg', { parent: area, attrs: { width: PW, height: PH, viewBox: `0 0 ${PW} ${PH}` }, style: 'position:absolute;left:0;top:0;overflow:visible' });
    const defs = h.el('defs', { parent: svg });
    const grad = h.el('linearGradient', { parent: defs, attrs: { id: 'c36-area', x1: 0, y1: 0, x2: 0, y2: 1 } });
    h.el('stop', { parent: grad, attrs: { offset: '0' }, style: 'stop-color:var(--fg);stop-opacity:0.2' });
    h.el('stop', { parent: grad, attrs: { offset: '1' }, style: 'stop-color:var(--fg);stop-opacity:0' });
    const clip = h.el('clipPath', { parent: defs, attrs: { id: 'c36-wipe' } });
    const wipe = h.el('rect', { parent: clip, attrs: { x: -10, y: -40, width: PW + 20, height: PH + 80 } });
    const g = h.el('g', { parent: svg, attrs: { 'clip-path': 'url(#c36-wipe)' } });
    const lineD = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    h.el('path', { parent: g, attrs: { d: `${lineD} L${pts[n - 1][0]} ${PH} L${pts[0][0]} ${PH} Z`, fill: 'url(#c36-area)' } });
    h.el('path', { parent: g, attrs: { d: lineD, fill: 'none', 'stroke-width': 5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, style: 'stroke:var(--fg)' });

    const drawDur = h.clamp(duration * 0.45, 0.4, 1.5);
    tl.fromTo(wipe, { attr: { width: 0 } }, { attr: { width: PW + 20 }, duration: drawDur, ease: 'power1.inOut' }, tStart);
    // when the eased wipe front crosses x — so dots land exactly as the line reaches them
    const hitTime = (x) => { const f = h.clamp((x + 10) / (PW + 20)); return tStart + drawDur * (f < 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2)); };

    pts.forEach((p, i) => {
      const at = hitTime(p[0]);
      if (i === hi) {
        const drop = h.el('line', { parent: svg, attrs: { x1: p[0], y1: p[1] + 22, x2: p[0], y2: PH, 'stroke-width': 2, 'stroke-dasharray': '3 9' }, style: 'stroke:var(--accent);opacity:0.7' });
        const ring = h.el('circle', { parent: svg, attrs: { cx: p[0], cy: p[1], r: 30, fill: 'none', 'stroke-width': 3 }, style: 'stroke:var(--accent);opacity:0.35' });
        const dot = h.el('circle', { parent: svg, attrs: { cx: p[0], cy: p[1], r: 14 }, style: 'fill:var(--accent)' });
        tl.from(dot, { scale: 0, transformOrigin: '50% 50%', duration: 0.45, ease: 'back.out(2.2)' }, at);
        tl.from(ring, { scale: 0.2, opacity: 0, transformOrigin: '50% 50%', duration: 0.7, ease: 'c36.out' }, at + 0.04);
        tl.from(drop, { opacity: 0, duration: 0.5, ease: 'power2.out' }, at + 0.08);
        // a point sitting under its neighbours gets its figure below, so the line never runs through it
        const nb = [pts[i - 1], pts[i + 1]].filter(Boolean);
        const under = nb.length > 0 && nb.every((q) => q[1] < p[1] - 20) && PH - p[1] > 150;
        marks.push([under ? callout(compact(data[i].value), p[0], p[1] + 40, 84, true) : callout(compact(data[i].value), p[0], p[1] - 50, 84), at + 0.06]);
      } else if (n <= 8) {
        const dot = h.el('circle', { parent: svg, attrs: { cx: p[0], cy: p[1], r: 8, 'stroke-width': 4 }, style: 'fill:var(--bg);stroke:var(--fg)' });
        tl.from(dot, { scale: 0, transformOrigin: '50% 50%', duration: 0.35, ease: 'back.out(2)' }, at);
      }
    });
  }
  for (const [el, at] of marks) tl.from(el, { opacity: 0, y: 18, duration: 0.4, ease: 'c36.out' }, Math.min(at, duration - 0.5));

  // slow shared drift keeps the held chart alive
  const ox = W * 0.3 - X0, oy = 880;
  tl.fromTo(header, { scale: 1 }, { scale: 1.025, duration, ease: 'none', transformOrigin: `${ox}px ${oy - 250}px` }, 0);
  tl.fromTo(plot, { scale: 1 }, { scale: 1.025, duration, ease: 'none', transformOrigin: `${ox}px ${oy - plotTop}px` }, 0);

  if (out) {
    if (titleEl) tl.to(titleEl, { yPercent: -115, duration: 0.3, ease: 'c36.in' }, duration - 0.34);
    if (subEl) tl.to(subEl, { opacity: 0, duration: 0.2, ease: 'power2.in' }, duration - 0.3);
    tl.to(plot, { opacity: 0, y: -16, duration: 0.26, ease: 'power2.in' }, duration - 0.3);
  }
}
