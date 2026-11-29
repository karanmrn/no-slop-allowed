// handmade/nike-ink/swoosh.mjs — the Swoosh as one brushstroke. The silhouette is the real mark
// (same path as engine/gfx.mjs); the brush enters at the tip of the hook, presses round the belly
// and sweeps out to the point of the tail: wet and pooled at the start, dry and streaked at the end.
import { createCanvas, Path2D, cached, clamp, lerp, TAU, rng, E } from '../engine/core.mjs';
import { INK, spline, resample, hash1, fbm1, vn, noiseCanvas } from './ink.mjs';

export const SWOOSH_D = 'M24 7.8L6.442 15.276c-1.456.616-2.679.925-3.668.925-1.12 0-1.933-.392-2.437-1.177-.317-.504-.41-1.143-.28-1.918.13-.775.476-1.6 1.036-2.478.467-.71 1.232-1.643 2.297-2.8a6.122 6.122 0 00-.784 1.848c-.28 1.195-.028 2.072.756 2.632.373.261.886.392 1.54.392.522 0 1.11-.084 1.764-.252L24 7.8z';
// centreline of the stroke in the mark's own 24-unit box: hook tip -> belly -> tail tip
const CENTRE = [[3.39, 7.83], [2.62, 8.85], [1.95, 10.05], [1.52, 11.3], [1.42, 12.5], [1.72, 13.62], [2.55, 14.32], [3.9, 14.5], [5.4, 14.22], [6.9, 13.72], [11.2, 12.25], [17.5, 10.05], [24, 7.8]];
const NS = 220;

/** centreline samples with the true extent of the mark to either side of each */
export function swooshGeom() {
  return cached('swoosh-geom', () => {
    const path = new Path2D(SWOOSH_D);
    const cv = createCanvas(8, 8), x = cv.getContext('2d');
    const { P, T } = resample(spline(CENTRE, 16), NS);
    const inside = (px, py) => x.isPointInPath(path, px, py);
    const L = [], R = [];
    for (let i = 0; i < NS; i++) {
      const n = [-T[i][1], T[i][0]]; let a = 0, b = 0; const c = P[i];
      // start from the centre if it is inside, otherwise search a little for the body
      const march = (sgn) => { let d = 0; while (d < 4.5 && inside(c[0] + n[0] * sgn * (d + 0.02), c[1] + n[1] * sgn * (d + 0.02))) d += 0.02; return d; };
      a = march(-1); b = march(1); L.push(a); R.push(b);
    }
    // smooth the extents a little (ray marching across the bend is noisy)
    const sm = (A) => A.map((v, i) => { let s = 0, w = 0; for (let k = -2; k <= 2; k++) { const j = clamp(i + k, 0, NS - 1), ww = 3 - Math.abs(k); s += A[j] * ww; w += ww; } return s / w; });
    return { path, P, T, L: sm(L), R: sm(R) };
  });
}
/** point on flow line v (-1 left edge .. 1 right edge) at sample i, in 24-unit space; k widens past the edge */
function flow(G, i, v, k = 1) { const n = [-G.T[i][1], G.T[i][0]], d = v < 0 ? v * G.L[i] * k : v * G.R[i] * k; return [G.P[i][0] + n[0] * d, G.P[i][1] + n[1] * d]; }

/** the dried stroke as a bitmap: wd px wide (24 units), with pad px margin. cached. */
export function swooshInk(wd, { seed = 7, color = INK.sumi, pad = 60, dryAmt = 1 } = {}) {
  return cached(`swoosh-ink:${wd}:${seed}:${color}:${dryAmt}`, () => {
    const G = swooshGeom(), s = wd / 24, w = Math.ceil(wd + pad * 2), h = Math.ceil(10 * s + pad * 2);
    const cv = createCanvas(w, h), x = cv.getContext('2d');
    const tx = (p) => [pad + p[0] * s, pad + (p[1] - 7) * s];
    x.save(); x.translate(pad, pad - 7 * s); x.scale(s, s); x.fillStyle = color; x.fill(G.path); x.restore();
    // cloudy pooling: lighter where the ink thinned, darker where it stood
    x.save(); x.globalCompositeOperation = 'source-atop';
    const m = noiseCanvas(256, 128, { cells: 6, oct: 4, seed: seed + 3, lo: 0, hi: 255, gamma: 1.5, alphaOnly: true });
    x.globalAlpha = 0.34; const tmp = createCanvas(256, 128), tx2 = tmp.getContext('2d'); tx2.drawImage(m, 0, 0); tx2.globalCompositeOperation = 'source-in'; tx2.fillStyle = '#7C7F8A'; tx2.fillRect(0, 0, 256, 128);
    x.drawImage(tmp, 0, 0, w, h);
    // the loaded start: a darker pool in the hook
    const hp = tx(G.P[Math.round(NS * 0.2)]); const g = x.createRadialGradient(hp[0], hp[1], 0, hp[0], hp[1], 4.2 * s);
    g.addColorStop(0, 'rgba(12,11,10,0.75)'); g.addColorStop(1, 'rgba(12,11,10,0)'); x.globalAlpha = 1; x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.restore();
    // dry-brush: bristle tracks lift off along the flow. Neighbouring bristles lift together (clumps),
    // single hairs lift alone; the edges hold ink longest so the silhouette survives to the tip.
    const R = rng(seed); x.save(); x.globalCompositeOperation = 'destination-out';
    const K = Math.round(clamp(wd / 15, 40, 96));
    const clump = []; { let k = 0; while (k < K) { const n = 2 + Math.floor(R() * 5), f = 1.2 + R() * 2.6, ph = R() * 60; for (let j = 0; j < n && k < K; j++, k++) clump.push([f, ph]); } }
    for (let k = 0; k < K; k++) {
      const v = -1 + ((k + 0.5) * 2) / K + (R() - 0.5) * (0.8 / K);
      const f = 2.2 + R() * 5, ph = R() * 50, edge = Math.pow(Math.abs(v), 2.6), bias = (R() - 0.5) * 0.16, [cf, cph] = clump[k];
      let run = [];
      const flush = () => {
        const n = run.length; if (n < 3) { run = []; return; }
        x.beginPath();
        for (let j = 0; j < n; j++) { const [i, hv] = run[j], e = Math.min(1, j / 3, (n - 1 - j) / 3), q = tx(flow(G, i, v - hv * (0.25 + 0.75 * e), 1.03)); if (j) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }
        for (let j = n - 1; j >= 0; j--) { const [i, hv] = run[j], e = Math.min(1, j / 3, (n - 1 - j) / 3), q = tx(flow(G, i, v + hv * (0.25 + 0.75 * e), 1.03)); x.lineTo(q[0], q[1]); }
        x.closePath(); x.fill(); run = [];
      };
      for (let i = 3; i < NS; i++) {
        const u = i / (NS - 1);
        // dryness along the stroke: none in the hook, a few long streaks round the belly, breaking up along the tail
        const dry = (u < 0.15 ? 0 : u < 0.36 ? lerp(0.0, 0.24, Math.pow((u - 0.15) / 0.21, 1.2)) : lerp(0.24, 0.84, Math.pow((u - 0.36) / 0.64, 0.8))) * dryAmt;
        const nz = clamp((0.58 * fbm1(u * cf + cph, seed + 3, 2) + 0.42 * fbm1(u * f + ph, seed + k * 1.3, 2) - 0.26) / 0.48);
        const lvl = dry + bias * (dry > 0.02 ? 1 : 0) - edge * 0.3 * dry;
        if (nz < lvl) run.push([i, (1.02 / K) * lerp(0.45, 1.25, clamp((lvl - nz) * 3.5)) * (0.75 + 0.5 * vn(u * 37 + k, seed + 5))]);
        else flush();
      }
      flush();
    }
    x.restore();
    cv.__pad = pad; cv.__s = s; return cv;
  });
}
/** where the brush is at progress p: point and direction in px relative to the mark's box centre (12,12) */
export function swooshAt(wd, p) { const G = swooshGeom(), i = clamp(Math.round(p * (NS - 1)), 0, NS - 1), s = wd / 24; return { x: (G.P[i][0] - 12) * s, y: (G.P[i][1] - 12) * s, tx: G.T[i][0], ty: G.T[i][1], hw: (G.L[i] + G.R[i]) * s / 2 }; }
/**
 * Draw the stroke written up to progress p (0..1). cx, cy: centre of the mark's 24-unit box.
 * wetness 0..1 adds the sheen of ink that has not sunk in yet.
 */
export function drawSwoosh(ctx, cx, cy, wd, p, { seed = 7, color = INK.sumi, alpha = 1, wet = 0, dryAmt = 1 } = {}) {
  if (p <= 0) return;
  const G = swooshGeom(), tex = swooshInk(wd, { seed, color, dryAmt }), pad = tex.__pad, s = wd / 24;
  const ox = cx - 12 * s - pad, oy = cy - 12 * s + 7 * s - pad;
  ctx.save(); ctx.globalAlpha *= alpha;
  if (p < 1) {
    // the written part: everything behind a slightly ragged brush front
    const ip = clamp(p * (NS - 1), 0, NS - 1), i1 = Math.floor(ip), clip = new Path2D();
    const tx = (q) => [ox + pad + q[0] * s, oy + pad + (q[1] - 7) * s];
    let q = tx(flow(G, 0, -1, 1.6)); clip.moveTo(q[0], q[1]);
    for (let i = 1; i <= i1; i++) { q = tx(flow(G, i, -1, 1.6)); clip.lineTo(q[0], q[1]); }
    const nF = 44;
    for (let j = 0; j <= nF; j++) { const v = -1 + (2 * j) / nF, adv = (vn(j * 0.45, seed + 77) - 0.4) * 3.2 + (hash1(j, seed + 78) - 0.5) * 1.6 + 4 * (1 - v * v), fi = clamp(ip + adv, 0, NS - 1), ia = Math.floor(fi), ib = Math.min(NS - 1, ia + 1), fr = fi - ia, A = flow(G, ia, v, 1.6), B = flow(G, ib, v, 1.6); q = tx([lerp(A[0], B[0], fr), lerp(A[1], B[1], fr)]); clip.lineTo(q[0], q[1]); }
    for (let i = i1; i >= 0; i--) { q = tx(flow(G, i, 1, 1.6)); clip.lineTo(q[0], q[1]); }
    clip.closePath(); ctx.clip(clip);
  }
  ctx.drawImage(tex, ox, oy);
  if (wet > 0) { // wet sheen: a soft cool highlight riding the middle of the freshly laid ink
    ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha *= 0.2 * wet; ctx.strokeStyle = '#AEB6C6'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.filter = `blur(${Math.max(2, wd / 140)}px)`;
    const iEnd = Math.round(clamp(p) * (NS - 1)), i0 = Math.max(2, iEnd - Math.round(NS * 0.5));
    ctx.lineWidth = wd / 60; ctx.beginPath();
    for (let i = i0; i <= iEnd; i++) { const c = flow(G, i, -0.25); const X = ox + pad + c[0] * s, Y = oy + pad + (c[1] - 7) * s; if (i === i0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
    ctx.stroke();
  }
  ctx.restore();
}
