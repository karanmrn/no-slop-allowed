// handmade/nike-ink/kanji.mjs — kanji written stroke by stroke. Skeletons are placed on a 0..100
// box against the real glyphs (correct stroke order), so the same data drives two renderings:
//   brush  — each stroke painted by the ink engine (final-card calligraphy)
//   glyph  — the typeset glyph revealed along the strokes (chapter labels, as in the reference)
import { createCanvas, Path2D, cached, clamp, lerp, TAU, rng, E } from '../engine/core.mjs';
import { INK, brushPath, PROF, spline, hash1, vn2, noiseCanvas } from './ink.mjs';

// type: h horizontal, v vertical, p left-falling, n right-falling, d dot, k hook/turn
export const KANJI = {
  '走': [
    ['h', [[14, 21.5], [86, 21.5]]], ['v', [[46.5, 4], [46.5, 39]]], ['h', [[4, 39.5], [96, 39.5]]],
    ['v', [[46.5, 42], [46.5, 82]]], ['h', [[53, 58.5], [88, 58.5]]],
    ['p', [[27, 49], [23.5, 66], [14.5, 84], [3, 97]]], ['n', [[29, 66], [35, 78], [47, 87], [66, 90.5], [97, 90]]],
  ],
  '風': [
    ['p', [[18.5, 6], [18.5, 46], [16, 68], [10.5, 85], [3, 97]]],
    ['k', [[20, 12.5], [72, 12.5], [79, 14], [79.5, 40], [81.5, 62], [86, 82], [92.5, 93], [97, 84], [98.5, 63]]],
    ['p', [[72, 18], [50, 24], [27, 29]]], ['v', [[31, 36], [31, 69]]],
    ['k', [[32, 39.5], [66, 39.5], [67, 43], [67, 66]]], ['h', [[33, 62.5], [66, 62.5]]],
    ['v', [[53.5, 27], [53.5, 80]]], ['h', [[24, 86], [72, 80]]], ['d', [[60.5, 69], [70, 78], [75, 90]]],
  ],
  '勝': [
    ['p', [[13, 5], [13, 58], [10.5, 80], [2.5, 98]]],
    ['k', [[11, 10], [29, 10], [30.5, 13], [30.5, 84], [28, 93], [18, 90]]],
    ['h', [[17, 34], [26, 34]]], ['h', [[17, 57.5], [26, 57.5]]],
    ['d', [[41, 6], [49.5, 15], [50.5, 24]]], ['p', [[88, 9], [76, 24]]],
    ['h', [[38, 28.5], [96, 28.5]]], ['h', [[37, 41.5], [99, 41.5]]],
    ['p', [[65, 4], [62, 22], [55, 40], [46, 53], [36, 63]]], ['n', [[70, 30], [75, 42], [84, 52], [97, 57]]],
    ['k', [[42, 63.5], [81, 63.5], [83, 67], [81.5, 80], [78, 91], [71, 96.5], [60, 90]]],
    ['p', [[62, 51], [60.5, 68], [54, 82], [35, 98]]],
  ],
  '利': [
    ['p', [[47, 8.5], [28, 15], [4, 19.5]]], ['h', [[4, 37], [57, 37]]], ['v', [[30.5, 17], [30.5, 97]]],
    ['p', [[24, 40], [18, 58], [11, 72], [1.5, 84]]], ['d', [[38, 46], [48.5, 56], [50.5, 67]]],
    ['v', [[64.5, 12], [64.5, 74]]], ['k', [[86, 5], [86, 85], [83.5, 93.5], [76, 95], [65, 85]]],
  ],
};
const TYPE = {
  h: { prof: PROF.bone, w: 1, dry: 0 }, v: { prof: (s) => (s < 0.78 ? 1 : lerp(1, 0.7, (s - 0.78) / 0.22)), w: 1.08, dry: 0 },
  p: { prof: (s) => Math.pow(1 - s, 0.55) * (s < 0.08 ? lerp(0.8, 1, s / 0.08) : 1), w: 1.1, dry: 1, dryFrom: 0.5, hairs: 2 },
  n: { prof: PROF.na, w: 1.35, dry: 0.5, dryFrom: 0.8 }, d: { prof: PROF.dot, w: 1.35, dry: 0 },
  k: { prof: (s) => (s < 0.88 ? 1 : Math.pow(1 - (s - 0.88) / 0.12, 0.8)), w: 1.02, dry: 0 },
};
const lenOf = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
/** per-stroke time windows inside 0..1: strokes follow each other with a short lift between */
export function strokeWindows(ch) {
  return cached(`kwin:${ch}`, () => {
    const S = KANJI[ch], d = S.map(([, pts]) => 18 + lenOf(pts)), gap = 7, tot = d.reduce((a, b) => a + b, 0) + gap * (S.length - 1);
    let t = 0; return d.map((x) => { const w = [t / tot, (t + x) / tot]; t += x + gap; return w; });
  });
}
const pathPts = (pts, x, y, k) => (pts.length > 2 ? spline(pts.map(([a, b]) => [x + a * k, y + b * k]), 8) : pts.map(([a, b]) => [x + a * k, y + b * k]));

/** kanji painted with the brush. x,y: top-left of the box, size: box px. p: write-on 0..1 */
export function kanjiBrush(ctx, ch, x, y, size, p = 1, { color = INK.sumi, seed = 1, weight = 10.5, dry = 0.35, alpha = 1 } = {}) {
  const S = KANJI[ch], win = strokeWindows(ch), k = size / 100;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color;
  S.forEach(([ty, pts], i) => {
    const b = clamp((p - win[i][0]) / (win[i][1] - win[i][0])); if (b <= 0) return;
    const T = TYPE[ty], short = lenOf(pts) < 14;
    const path = brushPath(pathPts(pts, x, y, k), { raw: true, w: weight * T.w * k * (short ? 0.8 : 1), prof: T.prof, seed: seed * 17 + i, b: E.outQuad(b), wob: 0.06, dry: dry * T.dry, dryFrom: T.dryFrom || 0.6, hairs: T.hairs || 0, capLen: 0.7, slant: ty === 'h' ? 0.5 : 0.25 });
    ctx.fill(path, 'nonzero');
  });
  ctx.restore();
}

/** the typeset glyph as a bitmap with a slightly eroded, inked edge. cached. */
function glyphBitmap(ch, size, family, weight) {
  return cached(`glyph:${ch}:${size}:${family}:${weight}`, () => {
    const pad = Math.ceil(size * 0.12), S = size + pad * 2, cv = createCanvas(S, S), x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.font = `${weight} ${size}px "${family}"`; x.textBaseline = 'alphabetic'; x.fillText(ch, pad, pad + size * 0.88);
    // worn edge: bite the outline with a noisy stroke, then nibble flecks
    const R = rng(ch.codePointAt(0)); x.globalCompositeOperation = 'destination-out';
    const n = noiseCanvas(Math.ceil(S / 3), Math.ceil(S / 3), { cells: 26, oct: 2, seed: 5 + ch.codePointAt(0) % 97, alphaOnly: true, gamma: 2.4 });
    // erode only near the edge: mask the noise with a blurred outline band
    const band = createCanvas(S, S), bx = band.getContext('2d');
    bx.font = x.font; bx.textBaseline = 'alphabetic'; bx.strokeStyle = '#fff'; bx.lineWidth = Math.max(2, size * 0.022); bx.lineJoin = 'round'; bx.strokeText(ch, pad, pad + size * 0.88);
    bx.globalCompositeOperation = 'source-in'; bx.imageSmoothingEnabled = true; bx.drawImage(n, 0, 0, S, S);
    x.globalAlpha = 0.95; x.drawImage(band, 0, 0);
    x.globalAlpha = 1;
    for (let i = 0; i < size * 0.5; i++) { x.globalAlpha = R.range(0.3, 0.8); const px = R() * S, py = R() * S, r = R.range(0.4, 1.3) * (size / 260); x.beginPath(); x.ellipse(px, py, r * R.range(1, 2.4), r, R() * TAU, 0, TAU); x.fill(); }
    cv.__pad = pad; return cv;
  });
}
/**
 * chapter-label kanji: the glyph appears along its strokes, in order, behind a brush-shaped front.
 * paint(ctx, w, h): optional fill drawn through the glyph (gold leaf etc.); else `color`.
 */
export function kanjiGlyph(ctx, ch, x, y, size, p = 1, { color = INK.cream, family = 'Noto Serif CJK JP', weight = 900, seed = 1, paint = null, alpha = 1, key = '' } = {}) {
  if (p <= 0) return;
  const g = glyphBitmap(ch, size, family, weight), pad = g.__pad, S = g.width;
  // tinted (or painted) copy, built once per colour
  const tint = cached(`glyph-tint:${ch}:${size}:${family}:${color}:${key}`, () => {
    const cv = createCanvas(S, S), c = cv.getContext('2d'); c.drawImage(g, 0, 0); c.globalCompositeOperation = 'source-in';
    if (paint) paint(c, S, S); else { c.fillStyle = color; c.fillRect(0, 0, S, S); }
    return cv;
  });
  ctx.save(); ctx.globalAlpha *= alpha;
  if (p < 1) {
    const strokes = KANJI[ch], win = strokeWindows(ch), k = size / 100, clip = new Path2D();
    strokes.forEach(([ty, pts], i) => {
      const b = clamp((p - win[i][0]) / (win[i][1] - win[i][0])); if (b <= 0) return;
      clip.addPath(brushPath(pathPts(pts, x, y, k), { raw: true, w: (ty === 'd' ? 24 : 21) * k, prof: PROF.flat, seed: seed + i, b: E.outQuad(b), wob: 0.02, capLen: 1.0, slant: 0 }));
    });
    ctx.clip(clip, 'nonzero');
  }
  ctx.drawImage(tint, x - pad, y - pad);
  ctx.restore();
}

// ---------- latin: spaced serif caps, as the reference sets its romanisations ----------
export const SERIF = 'Noto Serif';
/** spaced caps centred on x. p: 0..1 letters fade in left to right. returns width */
export function caps(ctx, str, x, y, { size = 40, track = 0.5, color = INK.goldSub, p = 1, weight = 600, align = 'center', alpha = 1, family = SERIF } = {}) {
  ctx.save(); ctx.font = `${weight} ${size}px "${family}"`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = color;
  const ws = [...str].map((c) => ctx.measureText(c).width), tr = track * size;
  const total = ws.reduce((a, b) => a + b, 0) + tr * (str.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  [...str].forEach((c, i) => {
    const a = clamp(p * (str.length + 3) - i, 0, 1);
    if (a > 0) { ctx.globalAlpha = alpha * a; ctx.fillText(c, cx, y + (1 - E.outCubic(a)) * size * 0.12); }
    cx += ws[i] + tr;
  });
  ctx.restore(); return total;
}
