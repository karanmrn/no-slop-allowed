// Captions — word-synced, exact at every frame (state is a pure function of t, no tweens to drift).
export const meta = {
  label: 'Captions',
  description: 'Word-synced captions composited over footage. "pop": heavy uppercase pages of 2–4 words, the spoken word takes the accent colour with a tiny scale pop (creator-caption look). "clean": one calm sentence-case line on a soft plate, the spoken word brightens. Pages break on punctuation, pauses and length.',
  bestFor: ['captions', 'talking-head', 'voiceover', 'subtitles'],
  alpha: true,
  props: {
    words: {
      type: '{text,start,end}[]',
      default: [
        { text: 'Stop', start: 0.06, end: 0.34 }, { text: 'scrolling.', start: 0.34, end: 0.82 },
        { text: 'This', start: 1.0, end: 1.16 }, { text: 'edit', start: 1.16, end: 1.4 }, { text: 'took', start: 1.4, end: 1.62 },
        { text: 'nine', start: 1.62, end: 1.94 }, { text: 'seconds.', start: 1.94, end: 2.45 },
      ],
      description: 'word timings in seconds relative to the shot; words without timings are spread evenly across the duration',
    },
    variant: { type: 'string', default: 'pop', description: '"pop" (heavy, accent on the spoken word) or "clean" (calm single line on a plate)' },
    position: { type: 'string', default: 'lower', description: '"lower" | "center" | "upper"' },
    maxWords: { type: 'number', default: 3, description: 'max words per page (clean defaults to 6)' },
    emphasis: { type: 'string[]', default: [], description: 'words rendered larger and in the accent colour' },
  },
};

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const outCubic = (x) => 1 - Math.pow(1 - x, 3);
const outBack = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

export default async function build({ root, props, duration, h, W, H, style, onFrame }) {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null))); // measure with the real faces, not fallbacks
  const variant = props.variant === 'clean' ? 'clean' : 'pop';
  const usingDefault = !(Array.isArray(props.words) && props.words.length);
  const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
  let words = (usingDefault ? meta.props.words.default : props.words)
    .map((w) => (typeof w === 'string' ? { text: w, start: null, end: null } : { text: String(w.text ?? w.word ?? ''), start: num(w.start), end: num(w.end) }))
    .filter((w) => w.text.trim());
  if (!words.length) return;
  if (usingDefault && duration < 2.7) { const k = duration / 2.7; words = words.map((w) => ({ ...w, start: w.start * k, end: w.end * k })); }
  if (words.some((w) => w.start == null)) {
    // no timings: spread across the shot, weighted by word length
    const total = words.reduce((n, w) => n + w.text.length + 2, 0);
    const span = Math.max(0.4, duration - 0.25);
    let acc = 0;
    words = words.map((w) => { const s = 0.05 + (acc / total) * span; acc += w.text.length + 2; return { ...w, start: s, end: 0.05 + (acc / total) * span }; });
  }
  words.sort((a, b) => a.start - b.start);
  words.forEach((w, i) => { if (w.end == null || w.end <= w.start) w.end = words[i + 1] ? Math.max(w.start + 0.08, words[i + 1].start) : w.start + 0.35; });

  const emph = new Set((usingDefault && !props.emphasis ? ['nine'] : props.emphasis || []).map(norm).filter(Boolean));
  const maxWords = Math.max(1, Number(props.maxWords) || (variant === 'clean' ? 6 : 3));
  const charLimit = variant === 'clean' ? 34 : 20;

  // --- paging ---
  const pages = [];
  let cur = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev) {
      const chars = cur.reduce((n, x) => n + x.text.length + 1, 0);
      const sentenceEnd = /[.!?…]["')\]]?$/.test(prev.text);
      const softBreak = /[,;:—–]$/.test(prev.text) && cur.length >= 2;
      if (cur.length >= maxWords || sentenceEnd || softBreak || w.start - prev.end > 0.45 || chars + w.text.length > charLimit) { pages.push(cur); cur = []; }
    }
    cur.push(w);
  }
  if (cur.length) pages.push(cur);

  // --- look ---
  const disp = String(style.fontDisplay || '');
  const pixel = /Press Start/.test(disp);
  const popFont = pixel ? 'var(--font-body)' : /Anton|Bebas|Bricolage/.test(disp) ? 'var(--font-display)' : '"Inter", sans-serif';
  const popWeight = pixel ? 700 : /Bricolage/.test(disp) ? 800 : /Anton|Bebas/.test(disp) ? 400 : 900;
  const sameAccent = String(style.palette.accent).toLowerCase() === String(style.palette.fg).toLowerCase();
  // rounded outline built from a ring of shadows: reads on any footage, no spiky stroke joins
  const ring = (r, n) => Array.from({ length: n }, (_, i) => `${(Math.cos((i / n) * Math.PI * 2) * r).toFixed(1)}px ${(Math.sin((i / n) * Math.PI * 2) * r).toFixed(1)}px 0 var(--bg)`).join(',');
  const outline = `${ring(9, 24)}, ${ring(5, 12)}, 0 14px 0 color-mix(in srgb, var(--bg) 55%, transparent), 0 18px 34px rgba(0,0,0,0.45)`;

  const cy = props.position === 'center' ? H * 0.5 : props.position === 'upper' ? 420 : H - 400 - 150;
  const maxW = W - 84 * 2;
  const anchor = h.el('div', { class: 'abs', style: { left: '84px', width: maxW + 'px', top: cy + 'px', height: '0' } });

  const built = pages.map((pg, pi) => {
    const slot = h.el('div', { parent: anchor, style: { position: 'absolute', left: '50%', top: '0', transform: 'translate(-50%, -50%)', display: 'flex', justifyContent: 'center' } });
    const page = h.el('div', { parent: slot, style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', textAlign: 'center', willChange: 'transform, opacity' } });
    if (variant === 'pop') {
      Object.assign(page.style, { width: maxW + 'px', columnGap: pixel ? '0.5em' : '0.3em', rowGap: pixel ? '0.2em' : '0.08em', fontFamily: popFont, fontWeight: popWeight, textTransform: 'uppercase', lineHeight: '1.04', letterSpacing: popWeight >= 800 ? '-0.015em' : '0.01em', fontSize: (pixel ? 92 : 112) + 'px' });
    } else {
      Object.assign(page.style, { flexWrap: 'nowrap', whiteSpace: 'nowrap', columnGap: '0.27em', fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: '60px', lineHeight: '1.2', letterSpacing: '-0.01em', padding: '22px 40px 24px', borderRadius: 'calc(var(--radius) * 0.7)', background: 'color-mix(in srgb, var(--bg) 84%, transparent)', boxShadow: '0 0 0 2px color-mix(in srgb, var(--fg) 12%, transparent), 0 18px 50px rgba(0,0,0,0.3)' });
    }
    const spans = pg.map((w) => {
      const isEmph = emph.has(norm(w.text));
      const text = variant === 'pop' ? w.text.replace(/[.,;:]+$/, '') : w.text;
      const s = h.el('span', { parent: page, text, style: { display: 'inline-block', color: 'var(--fg)', transformOrigin: '50% 62%', willChange: 'transform' } });
      if (variant === 'pop') {
        if (isEmph) Object.assign(s.style, { fontSize: '1.16em', color: 'var(--bg)', background: 'var(--accent)', padding: '0.02em 0.16em 0.04em', margin: '0 0.04em', borderRadius: 'calc(var(--radius) * 0.35)', boxShadow: '0 0 0 7px var(--bg), 0 18px 34px rgba(0,0,0,0.4)' });
        else s.style.textShadow = outline;
      }
      else if (isEmph) s.style.fontWeight = 800;
      return { el: s, w, isEmph, state: '' };
    });
    // keep every page inside the safe width and at most two lines
    if (variant === 'pop') {
      let size = parseFloat(page.style.fontSize);
      for (let i = 0; i < 20 && size > 34; i++) {
        const tooWide = spans.some((s) => s.el.offsetWidth > maxW);
        const tooTall = page.offsetHeight > size * 1.04 * 2.5;
        if (!tooWide && !tooTall) break;
        size *= 0.92; page.style.fontSize = size + 'px';
      }
    } else {
      let size = 60;
      for (let i = 0; i < 12 && page.offsetWidth > maxW; i++) { size *= 0.94; page.style.fontSize = size + 'px'; }
    }
    const first = pg[0], last = pg[pg.length - 1];
    return { page, spans, start: Math.max(0, first.start - 0.04), lastEnd: last.end, end: 0, gapAfter: true, shown: null, pi };
  });
  built.forEach((b, i) => {
    const next = built[i + 1];
    const linger = b.lastEnd + 0.5;
    b.end = next ? Math.min(next.start, linger) : Math.max(linger, duration + 1);
    b.gapAfter = !next || next.start > linger - 1e-3;
    if (!next && b.lastEnd + 0.5 < duration - 0.2) b.end = linger; // last page clears if the shot keeps running
    b.spans.forEach((s, j) => { const nx = b.spans[j + 1]; s.release = nx ? nx.w.start : Math.max(s.w.end, s.w.start + 0.12) + 0.12; });
    b.page.style.display = 'none';
  });

  onFrame((t) => {
    for (const b of built) {
      const on = t >= b.start && t < b.end;
      if (on !== b.shown) { b.page.style.display = on ? 'flex' : 'none'; b.shown = on; }
      if (!on) continue;
      const pin = h.prog(t, b.start, b.start + (variant === 'pop' ? 0.13 : 0.2));
      const pout = b.gapAfter ? h.prog(t, b.end - 0.12, b.end) : 0;
      if (variant === 'pop') {
        b.page.style.opacity = String(1 - pout);
        b.page.style.transform = `scale(${(0.88 + 0.12 * outBack(pin) - 0.04 * pout).toFixed(4)})`;
      } else {
        b.page.style.opacity = String(outCubic(pin) * (1 - pout));
        b.page.style.transform = `translateY(${((1 - outCubic(pin)) * 16).toFixed(2)}px)`;
      }
      for (const s of b.spans) {
        const { start } = s.w;
        const active = t >= start && t < s.release;
        if (variant === 'pop') {
          const hold = outCubic(h.prog(t, start, start + 0.07)) * (1 - h.prog(t, s.release, s.release + 0.09));
          const spike = t >= start ? Math.sin(Math.PI * h.prog(t, start, start + 0.2)) : 0;
          s.el.style.transform = `scale(${(1 + 0.03 * hold + 0.075 * spike).toFixed(4)}) rotate(${((s.isEmph ? -2 : 0) - 1.2 * spike).toFixed(3)}deg)`;
          if (!s.isEmph) s.el.style.color = active ? 'var(--accent)' : 'var(--fg)';
          if (sameAccent) s.el.style.opacity = t >= start ? '1' : '0.5';
        } else {
          const lit = h.prog(t, start - 0.02, start + 0.1);
          const cool = 1 - h.prog(t, s.release, s.release + 0.18);
          s.el.style.opacity = (0.42 + 0.3 * lit + 0.28 * lit * cool).toFixed(3);
          s.el.style.color = s.isEmph && t >= start ? 'var(--accent)' : 'var(--fg)';
        }
      }
    }
  });
}
