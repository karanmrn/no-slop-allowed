// Question card — a heading that asks, and (optionally) an answer that lands a beat later.
// Editorial masked-line heading in most kits; an arcade HUD dialogue plate in the pixel kit.
export const meta = {
  label: 'Question card',
  description: 'A question heading in the top third (e.g. "What spins it?") with an optional answer label that arrives later and an optional tiny tag. Most kits: big editorial heading revealed line by line, answer wipes in on an accent block. Pixel kit: an arcade HUD plate with typewriter text and a blinking cursor. Over footage (alpha) it adds its own scrim/plate.',
  bestFor: ['question', 'explainer', 'section-break', 'quiz', 'myth-vs-fact'],
  alpha: 'optional',
  props: {
    question: { type: 'string', default: 'What spins it?', description: 'the question, max ~60 characters' },
    answer: { type: 'string', default: '', description: 'short answer label that arrives at ~55% of the shot (max ~28 characters)' },
    tag: { type: 'string', default: '', description: 'tiny label above the question (e.g. "QUESTION 02")' },
    position: { type: 'string', default: 'top', description: '"top" | "center" | "bottom"' },
    exit: { type: 'boolean', default: true, description: 'animate out in the last 0.3s (set false if the next shot hard-cuts on a held frame)' },
  },
};

const fontsReady = () => Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));

export default async function build(ctx) {
  await fontsReady();
  return ctx.style.id === 'pixel' ? buildArcade(ctx) : buildEditorial(ctx);
}

// A huge, barely-there punctuation mark fills the empty two thirds of an opaque card.
function ghostMark({ root, tl, duration, h, W, H }, question, pos, px) {
  const ch = (question.match(/[?!]/) || ['?'])[0];
  const top = pos === 'bottom' ? 250 : pos === 'center' ? null : px ? 960 : 800;
  if (top == null) return;
  const m = h.el('div', { class: 'display abs', text: ch, style: { right: px ? '96px' : '84px', top: top + 'px', fontSize: px ? '520px' : '820px', lineHeight: '0.92', fontWeight: 'var(--display-weight)', color: 'var(--panel)' } });
  root.insertBefore(m, root.firstChild);
  tl.fromTo(m, { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: Math.min(1.2, duration * 0.5), ease: 'power2.out' }, 0);
  if (!px) tl.fromTo(m, { rotate: -4 }, { rotate: 3, duration, ease: 'none', transformOrigin: '50% 60%' }, 0);
}

function buildEditorial(ctx) {
  const { root, props, tl, duration, h, W, alpha } = ctx;
  const question = String(props.question || meta.props.question.default).trim();
  const answer = String(props.answer || '').trim();
  const pos = ['top', 'center', 'bottom'].includes(props.position) ? props.position : 'top';
  if (!alpha) { root.classList.add('grain'); ghostMark(ctx, question, pos, false); }

  let scrim = null;
  if (alpha) scrim = h.el('div', { class: 'fill' });

  const box = h.el('div', { class: 'abs', style: { left: 'var(--safe-x)', right: 'var(--safe-x)', top: 'calc(var(--safe-top) + 44px)', bottom: 'calc(var(--safe-bottom) + 40px)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: pos === 'top' ? 'flex-start' : pos === 'center' ? 'center' : 'flex-end' } });
  const maxW = W - h.safe.x * 2;

  let tag = null;
  if (props.tag) {
    tag = h.el('div', { parent: box, style: { display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '40px' } });
    h.el('div', { parent: tag, style: { width: '16px', height: '16px', background: 'var(--accent)', borderRadius: 'calc(var(--radius) * 0.15)' } });
    h.el('div', { parent: tag, class: 'mono', text: props.tag, style: { fontSize: '30px', letterSpacing: '0.18em', textTransform: 'uppercase', color: alpha ? 'color-mix(in srgb, var(--fg) 78%, transparent)' : 'var(--muted)' } });
  }

  const q = h.el('div', { parent: box, class: 'display', style: { width: '100%', fontWeight: 'var(--display-weight)', textTransform: 'var(--display-case)', lineHeight: '0.98', textWrap: 'balance' } });
  const words = question.split(/\s+/).filter(Boolean);
  words.forEach((w, i) => {
    const span = h.el('span', { parent: q, class: 'word' });
    const m = w.match(/^(.*?)([?!]+)$/);
    if (m && i === words.length - 1) { span.append(m[1]); h.el('span', { parent: span, class: 'accent', text: m[2] }); } else span.textContent = w;
    if (i < words.length - 1) q.append(' ');
  });
  h.fit(q, maxW, answer ? 440 : 500, { min: 54, max: 196 });
  // regroup the wrapped words into masked lines
  const groups = [];
  let lastTop = null;
  for (const w of [...q.children]) { if (lastTop === null || Math.abs(w.offsetTop - lastTop) > 6) groups.push([]); groups[groups.length - 1].push(w); lastTop = w.offsetTop; }
  q.textContent = '';
  const lineEls = groups.map((ws) => {
    const mask = h.el('div', { parent: q, class: 'line-mask', style: { padding: '0.1em 0 0.2em', margin: '-0.1em 0 -0.2em' } });
    const line = h.el('div', { parent: mask, class: 'nowrap', style: { display: 'block' } });
    ws.forEach((w, i) => { if (i) line.append(' '); line.appendChild(w); });
    return line;
  });

  let ans = null, ansText = null;
  if (answer) {
    ans = h.el('div', { parent: box, style: { marginTop: '54px', maxWidth: '100%', background: 'var(--accent)', color: 'var(--bg)', borderRadius: 'calc(var(--radius) * 0.35)', padding: '20px 34px 22px', overflow: 'hidden' } });
    ansText = h.el('div', { parent: ans, class: 'nowrap', text: answer, style: { display: 'inline-block', fontFamily: 'var(--font-body)', fontWeight: '700', letterSpacing: '-0.012em', lineHeight: '1.12' } });
    h.fit(ansText, maxW - 68, Infinity, { min: 36, max: 58 });
    if (ansText.scrollWidth > maxW - 66) { ansText.classList.remove('nowrap'); ansText.style.textWrap = 'balance'; }
  }

  if (scrim) {
    const s = root.getBoundingClientRect().width / W;
    const br = box.getBoundingClientRect(), rr = root.getBoundingClientRect();
    const first = (tag || q).getBoundingClientRect(), last = (ans || q).getBoundingClientRect();
    const y0 = (first.top - rr.top) / s, y1 = (last.bottom - rr.top) / s;
    const c = (a) => `color-mix(in srgb, var(--bg) ${a}%, transparent)`;
    if (pos === 'top') { scrim.style.background = `linear-gradient(to bottom, ${c(86)} 0px, ${c(70)} ${Math.round(y1 - 40)}px, ${c(0)} ${Math.round(y1 + 280)}px)`; }
    else if (pos === 'bottom') { scrim.style.background = `linear-gradient(to bottom, ${c(0)} ${Math.round(y0 - 280)}px, ${c(70)} ${Math.round(y0 + 30)}px, ${c(88)} 100%)`; }
    else { scrim.style.background = `linear-gradient(to bottom, ${c(0)} ${Math.round(y0 - 280)}px, ${c(74)} ${Math.round(y0 - 10)}px, ${c(74)} ${Math.round(y1 + 10)}px, ${c(0)} ${Math.round(y1 + 280)}px)`; }
    void br;
  }

  // --- motion ---
  const inDur = Math.min(0.7, Math.max(0.3, duration * 0.3));
  if (scrim) tl.from(scrim, { opacity: 0, duration: Math.min(0.5, duration * 0.25), ease: 'power2.out' }, 0);
  if (tag) {
    tl.from(tag.children[0], { scale: 0, duration: 0.4, ease: 'back.out(2.4)' }, 0);
    tl.from(tag.children[1], { opacity: 0, x: -16, duration: 0.45 }, 0.05);
  }
  tl.from(lineEls, { yPercent: 135, duration: inDur, ease: 'c36.out', stagger: Math.min(0.1, duration * 0.045) }, 0.06);
  if (ans) {
    const at = Math.max(inDur + 0.1, duration * 0.52);
    const d = Math.min(0.5, Math.max(0.24, duration * 0.22));
    tl.fromTo(ans, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: d, ease: 'c36.snap' }, at);
    tl.from(ansText, { yPercent: 70, opacity: 0, duration: d, ease: 'c36.out' }, at + d * 0.3);
  }
  tl.fromTo(box, { y: 0 }, { y: pos === 'bottom' ? -10 : 10, duration, ease: 'none' }, 0);
  if (props.exit !== false && duration > 1.2) {
    const out = duration - 0.32;
    tl.to(lineEls, { yPercent: -135, duration: 0.28, ease: 'c36.in', stagger: 0.02 }, out);
    if (tag) tl.to(tag, { opacity: 0, duration: 0.2 }, out);
    if (ans) tl.to(ans, { clipPath: 'inset(0% 0% 0% 100%)', duration: 0.26, ease: 'c36.in' }, out);
    if (scrim) tl.to(scrim, { opacity: 0, duration: 0.26, ease: 'power1.in' }, duration - 0.27);
  }
}

function buildArcade(ctx) {
  const { root, props, tl, gsap, duration, h, W, alpha, onFrame } = ctx;
  const question = String(props.question || meta.props.question.default).trim();
  const answer = String(props.answer || '').trim();
  const pos = ['top', 'center', 'bottom'].includes(props.position) ? props.position : 'top';
  if (!alpha) {
    h.el('div', { class: 'fill', style: { background: 'repeating-linear-gradient(to bottom, transparent 0 6px, color-mix(in srgb, var(--fg) 5%, transparent) 6px 8px)' } });
    ghostMark(ctx, question, pos, true);
  }
  const B = 6; // pixel unit
  const holder = h.el('div', { class: 'abs', style: { left: '58px', right: '58px', top: 'calc(var(--safe-top) + 60px)', bottom: 'calc(var(--safe-bottom) + 40px)', display: 'flex', flexDirection: 'column', justifyContent: pos === 'top' ? 'flex-start' : pos === 'center' ? 'center' : 'flex-end' } });
  const plate = h.el('div', { parent: holder, style: { position: 'relative', background: 'var(--panel)', border: `${B}px solid var(--fg)`, boxShadow: `0 0 0 ${B}px var(--bg), ${B * 3}px ${B * 3}px 0 ${B}px rgba(0,0,0,0.5)`, padding: '78px 44px 50px' } });
  // corner notches make the frame read as sprite art rather than a CSS border
  for (const [x, y] of [['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']]) h.el('div', { parent: plate, style: { position: 'absolute', [x]: `-${B}px`, [y]: `-${B}px`, width: `${B}px`, height: `${B}px`, background: 'var(--bg)' } });
  const tab = h.el('div', { parent: plate, class: 'display', text: props.tag || 'Question', style: { position: 'absolute', left: '34px', top: '-36px', background: 'var(--accent)', color: 'var(--bg)', fontSize: '30px', lineHeight: '1', letterSpacing: '0', textTransform: 'uppercase', padding: '16px 18px 14px', boxShadow: `0 0 0 ${B}px var(--bg)`, whiteSpace: 'nowrap', maxWidth: '760px', overflow: 'hidden' } });
  const pips = h.el('div', { parent: plate, style: { position: 'absolute', right: '30px', top: '26px', display: 'flex', gap: '10px' } });
  const pipEls = [0, 1, 2].map((i) => h.el('div', { parent: pips, style: { width: '18px', height: '18px', background: i < 2 ? 'var(--accent)' : 'transparent', border: '4px solid var(--accent)' } }));

  const q = h.el('div', { parent: plate, class: 'display', style: { position: 'relative', textTransform: 'uppercase', letterSpacing: '0', lineHeight: '1.5', width: '100%' } });
  const chars = [];
  const words = question.split(/\s+/).filter(Boolean);
  words.forEach((w, i) => {
    const ws = h.el('span', { parent: q, style: { display: 'inline-block', whiteSpace: 'nowrap' } });
    for (const c of w) chars.push(h.el('span', { parent: ws, text: c, style: { display: 'inline-block' } }));
    if (i < words.length - 1) q.append(' ');
  });
  const innerW = W - 58 * 2 - B * 2 - 88;
  const size = h.fit(q, innerW, answer ? 330 : 400, { min: 32, max: 66 });
  const cursor = h.el('div', { parent: q, style: { position: 'absolute', left: '0', top: '0', width: Math.round(size * 0.82) + 'px', height: Math.round(size * 1.02) + 'px', background: 'var(--accent)' } });

  let ansRow = null, ansText = null, dots = null;
  if (answer) {
    const row = h.el('div', { parent: plate, style: { position: 'relative', marginTop: '40px', paddingTop: '40px', borderTop: `${B}px dotted color-mix(in srgb, var(--fg) 34%, transparent)`, minHeight: '96px' } });
    dots = h.el('div', { parent: row, class: 'display', text: '. . .', style: { position: 'absolute', left: '0', top: '40px', fontSize: '40px', lineHeight: '1.3', color: 'var(--muted)' } });
    ansRow = h.el('div', { parent: row, style: { display: 'flex', alignItems: 'center', gap: '22px' } });
    h.el('div', { parent: ansRow, style: { flex: 'none', width: '28px', height: '36px', background: 'var(--accent)', clipPath: 'polygon(0 0, 100% 50%, 0 100%)' } });
    ansText = h.el('div', { parent: ansRow, class: 'display nowrap', text: answer, style: { display: 'inline-block', textTransform: 'uppercase', letterSpacing: '0', lineHeight: '1.3', color: 'var(--accent)' } });
    h.fit(ansText, innerW - 50, Infinity, { min: 30, max: 46 });
    if (ansText.scrollWidth > innerW - 48) ansText.classList.remove('nowrap');
  }

  // measure caret stops before any tween touches the plate
  const s = root.getBoundingClientRect().width / W;
  const qr = q.getBoundingClientRect();
  const stops = chars.map((c) => { const r = c.getBoundingClientRect(); return { x: (r.left - qr.left) / s, y: (r.top - qr.top) / s, w: r.width / s }; });
  const lastStop = stops[stops.length - 1] || { x: 0, y: 0, w: 0 };
  const endOverflows = lastStop.x + lastStop.w + size * 0.9 > qr.width / s + 2;
  stops.push(endOverflows ? { x: lastStop.x, y: lastStop.y, w: 0, hide: true } : { x: lastStop.x + lastStop.w + size * 0.08, y: lastStop.y, w: 0 });

  // --- motion (stepped, like a sprite sheet) ---
  const openDur = Math.min(0.28, duration * 0.16);
  const t0 = openDur + 0.04;
  const typeDur = Math.min(chars.length * 0.05, Math.max(0.2, duration * 0.36));
  const t1 = t0 + typeDur;
  const ansAt = answer ? Math.max(t1 + 0.12, duration * 0.55) : Infinity;
  const exits = props.exit !== false && duration > 1.2;
  tl.from(plate, { scaleY: 0, duration: openDur, ease: 'steps(4)', transformOrigin: '50% 0%' }, 0);
  gsap.set([tab, pips], { visibility: 'hidden' });
  tl.set(tab, { visibility: 'visible' }, openDur);
  tl.set(pips, { visibility: 'visible' }, openDur);
  if (ansRow) {
    gsap.set(ansRow, { visibility: 'hidden' });
    [0, 0.09, 0.18, 0.27].forEach((d, i) => tl.set(ansRow, { visibility: i % 2 ? 'hidden' : 'visible' }, ansAt + d));
    tl.set(ansRow, { visibility: 'visible' }, ansAt + 0.34);
    tl.set(dots, { visibility: 'hidden' }, ansAt);
    tl.set(pipEls[2], { background: 'var(--accent)' }, ansAt + 0.34);
  }
  onFrame((t) => {
    const n = Math.floor(h.prog(t, t0, t1) * chars.length + 1e-6);
    for (let i = 0; i < chars.length; i++) chars[i].style.visibility = t >= t0 && i < n ? 'visible' : 'hidden';
    const st = stops[Math.min(n, stops.length - 1)];
    cursor.style.transform = `translate(${st.x}px, ${st.y + size * 0.22}px)`;
    const typing = t >= t0 && t < t1;
    const blink = Math.floor((t - t1) * 2.6) % 2 === 0;
    const show = t >= t0 && t < ansAt && (typing ? true : blink && !st.hide);
    cursor.style.visibility = show ? 'visible' : 'hidden';
    if (dots) dots.style.opacity = t < ansAt && Math.floor(t * 2.6) % 2 === 0 ? '1' : '0.4';
  });
  if (exits) tl.to(plate, { scaleY: 0, duration: 0.24, ease: 'steps(4)', transformOrigin: '50% 0%' }, duration - 0.26);
}
