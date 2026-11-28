// Callout labels — hairline leaders from points on the footage to small solid name plates.
export const meta = {
  label: 'Callout labels',
  description: 'Names the parts of whatever is underneath: 1–4 anchor points (normalised x/y in the frame) each grow a hairline elbow leader to a compact solid label plate. Lines carry a dark underlay and plates are opaque, so they read on any footage. Labels auto-flip and clamp to stay inside the safe zone.',
  bestFor: ['product-anatomy', 'explainer', 'annotation', 'feature-callout', 'diagram'],
  alpha: true,
  props: {
    labels: {
      type: 'object[]',
      default: [
        { text: 'Titanium frame', x: 0.4, y: 0.3, side: 'right' },
        { text: '48 MP sensor', x: 0.64, y: 0.47, side: 'left' },
        { text: 'Action button', x: 0.3, y: 0.63, side: 'right' },
      ],
      description: '1–4 of { text (max ~22 chars), x, y (0–1 point in the frame being named), side: "left" | "right" (which way the label sits from the point) }',
    },
    exit: { type: 'boolean', default: true, description: 'retract in the last 0.3s (set false if the next shot hard-cuts on a held frame)' },
  },
};

const fontsReady = () => Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));

export default async function build({ root, props, tl, gsap, duration, h, W, H }) {
  await fontsReady();
  const input = (Array.isArray(props.labels) && props.labels.length ? props.labels : meta.props.labels.default).filter((l) => l && l.text).slice(0, 4);
  const S = h.safe;
  const box = { l: S.x, r: W - S.x, t: S.top + 10, b: H - S.bottom - 10 };
  const RING = 18, DIAG = 74, RUN = 56;

  const svg = h.el('svg', { attrs: { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, style: { position: 'absolute', left: '0', top: '0', overflow: 'visible' } });
  const under = 'color-mix(in srgb, var(--bg) 62%, transparent)';

  // plates first (we need their measured size to route the leaders)
  const scale = root.getBoundingClientRect().width / W;
  const items = input.map((l) => {
    const plate = h.el('div', { class: 'abs', style: { left: '0', top: '0', background: 'var(--bg)', color: 'var(--fg)', border: '2px solid color-mix(in srgb, var(--fg) 24%, transparent)', borderRadius: 'calc(var(--radius) * 0.32)', boxShadow: '0 14px 36px rgba(0,0,0,0.38)', padding: '17px 26px 17px 34px', maxWidth: '600px' } });
    const bar = h.el('div', { parent: plate, style: { position: 'absolute', top: '-2px', bottom: '-2px', width: '7px', background: 'var(--accent)' } });
    const text = h.el('div', { parent: plate, class: 'mono', text: String(l.text), style: { fontSize: '32px', lineHeight: '1.22', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: '700' } });
    const r = plate.getBoundingClientRect();
    return { l, plate, bar, text, pw: r.width / scale, ph: r.height / scale, ax: h.clamp(Number(l.x ?? 0.5), 0.03, 0.97) * W, ay: h.clamp(Number(l.y ?? 0.5), 0.03, 0.97) * H };
  });

  // route: score every side / direction / reach, slid back inside the safe box; least overlap with earlier plates and anchors wins
  const placed = [];
  const overlap = (a, b, m) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + m) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + m);
  for (const it of items) {
    const s0 = it.l.side === 'left' ? -1 : it.l.side === 'right' ? 1 : it.ax < W / 2 ? 1 : -1;
    const v0 = it.ay - DIAG - it.ph / 2 < box.t ? 1 : -1;
    const anchors = items.filter((o) => o !== it).map((o) => ({ x: o.ax - RING, y: o.ay - RING, w: RING * 2, h: RING * 2 }));
    let best = null;
    [[s0, v0, 1], [s0, -v0, 1], [-s0, v0, 1], [-s0, -v0, 1], [s0, v0, 2.3], [s0, -v0, 2.3], [-s0, v0, 2.3], [-s0, -v0, 2.3]].forEach(([s, v, reach], order) => {
      const ey0 = it.ay + v * DIAG * reach, lx0 = it.ax + s * (DIAG + RUN);
      const rect = { x: s > 0 ? lx0 : lx0 - it.pw, y: ey0 - it.ph / 2, w: it.pw, h: it.ph };
      const fx = h.clamp(rect.x, box.l, Math.max(box.l, box.r - rect.w)), fy = h.clamp(rect.y, box.t, Math.max(box.t, box.b - rect.h));
      const shift = Math.abs(fx - rect.x) + Math.abs(fy - rect.y);
      rect.x = fx; rect.y = fy;
      let cost = order * 40 + shift * 6;
      for (const p of placed) cost += overlap(rect, p, 16) * 4;
      for (const a of anchors) cost += overlap(rect, a, 10) * 4;
      cost += overlap(rect, { x: it.ax - RING, y: it.ay - RING, w: RING * 2, h: RING * 2 }, 14) * 8; // never sit on our own point
      if (!best || cost < best.cost) best = { s, v, rect, cost };
    });
    const g = best;
    g.ey = g.rect.y + g.rect.h / 2;
    g.lx = g.s > 0 ? g.rect.x : g.rect.x + g.rect.w;
    if ((g.lx - it.ax) * g.s < RING + 14) {
      // plate ended up above/below the point: run the leader straight to its near edge
      g.direct = true;
      g.ex = h.clamp(it.ax, g.rect.x + 20, g.rect.x + g.rect.w - 20);
      g.ey = g.ey < it.ay ? g.rect.y + g.rect.h : g.rect.y;
    } else {
      g.ex = g.s > 0 ? Math.max(it.ax + 8, g.lx - RUN) : Math.min(it.ax - 8, g.lx + RUN);
    }
    placed.push(g.rect);
    it.g = g;
  }

  const k = h.clamp(duration / 2.6, 0.38, 1);
  const stag = Math.min(0.24, duration * 0.085);
  const exits = props.exit !== false && duration > 1.2;

  items.forEach((it, i) => {
    const { g, ax, ay, plate, bar, text, pw, ph } = it;
    const dx = g.ex - ax, dy = g.ey - ay, len = Math.hypot(dx, dy) || 1;
    const sx = ax + (dx / len) * (RING + 3), sy = ay + (dy / len) * (RING + 3);
    const d = `M${sx.toFixed(1)} ${sy.toFixed(1)} L${g.ex.toFixed(1)} ${g.ey.toFixed(1)}` + (g.direct ? '' : ` L${g.lx.toFixed(1)} ${g.ey.toFixed(1)}`);
    const grp = h.el('g', { parent: svg });
    const lineU = h.el('path', { parent: grp, attrs: { d, fill: 'none', 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, style: { stroke: under } });
    const line = h.el('path', { parent: grp, attrs: { d, fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, style: { stroke: 'var(--fg)' } });
    const anchor = h.el('g', { parent: grp });
    const pulse = h.el('circle', { parent: anchor, attrs: { cx: ax, cy: ay, r: RING, fill: 'none', 'stroke-width': 3 }, style: { stroke: 'var(--fg)' } });
    h.el('circle', { parent: anchor, attrs: { cx: ax, cy: ay, r: RING, fill: 'none', 'stroke-width': 9 }, style: { stroke: under } });
    h.el('circle', { parent: anchor, attrs: { cx: ax, cy: ay, r: RING, fill: 'none', 'stroke-width': 3.5 }, style: { stroke: 'var(--fg)' } });
    const dot = h.el('circle', { parent: anchor, attrs: { cx: ax, cy: ay, r: 7.5, 'stroke-width': 3 }, style: { fill: 'var(--accent)', stroke: 'var(--bg)' } });

    plate.style.left = g.rect.x.toFixed(1) + 'px';
    plate.style.top = g.rect.y.toFixed(1) + 'px';
    bar.style[g.s > 0 ? 'left' : 'right'] = '-2px';
    if (g.s < 0) plate.style.padding = '17px 34px 17px 26px';
    const w2 = pw, M = 60;
    const hidden = g.s > 0 ? `inset(-${M}px ${w2 + M}px -${M}px -${M}px)` : `inset(-${M}px -${M}px -${M}px ${w2 + M}px)`;
    const shown = `inset(-${M}px -${M}px -${M}px -${M}px)`;

    const t0 = 0.04 + i * stag;
    gsap.set([anchor, pulse], { svgOrigin: `${ax} ${ay}` });
    tl.fromTo(anchor, { scale: 0 }, { scale: 1, duration: 0.42 * k, ease: 'back.out(2.4)' }, t0);
    tl.fromTo(pulse, { scale: 1, opacity: 0.8 }, { scale: 3.1, opacity: 0, duration: 0.9 * k, ease: 'power2.out' }, t0 + 0.1 * k);
    tl.fromTo([lineU, line], { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.46 * k, ease: 'c36.inOut' }, t0 + 0.14 * k);
    tl.fromTo(plate, { clipPath: hidden }, { clipPath: shown, duration: 0.5 * k, ease: 'c36.snap' }, t0 + 0.44 * k);
    tl.fromTo(text, { opacity: 0, x: g.s * -18 }, { opacity: 1, x: 0, duration: 0.45 * k, ease: 'c36.out' }, t0 + 0.6 * k);
    // the dot keeps breathing through the hold
    const breatheAt = t0 + 1.1 * k;
    let beats = Math.floor((duration - breatheAt - 0.4) / 0.8);
    beats -= beats % 2;
    if (beats >= 2) tl.to(dot, { attr: { r: 10.5 }, duration: 0.8, ease: 'sine.inOut', repeat: beats - 1, yoyo: true }, breatheAt);
    if (exits) {
      const out = duration - 0.32;
      tl.to(plate, { clipPath: hidden, duration: 0.22, ease: 'c36.in' }, out);
      tl.to([lineU, line], { drawSVG: '0%', duration: 0.2, ease: 'power2.in' }, out + 0.08);
      tl.to(anchor, { scale: 0, duration: 0.18, ease: 'back.in(2)' }, out + 0.13);
    }
    void ph;
  });
}
