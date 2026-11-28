// handmade/nike-ink/scenery.mjs — the worlds the run crosses, in the reference's manner:
// indigo field with wind-line bundles and petals, the vermilion gate against a gradient sky with
// karst peaks, mist bands and a cloud sea, the gold-leaf wall with rays and flakes, the navy storm
// with gold-rimmed clouds and lightning, the sumi hills and the red seal of the final card.
import { createCanvas, Path2D, cached, rng, clamp, lerp, TAU, E, seg } from '../engine/core.mjs';
import { W, H, INK, noiseCanvas, hash1, vn, fbm1, rgba, mixHex, petal as drawPetal, paperSheet, blotPath, spline, brushPath, PROF } from './ink.mjs';

const OUT = '#1B1A22'; // illustration outline ink

/** unify a painted bitmap with paper grain */
function grainOver(x, w, h, a = 0.22, seed = 4) {
  const t = createCanvas(w, h), tx = t.getContext('2d'), p = paperSheet(seed);
  for (let yy = 0; yy < h; yy += H) for (let xx = 0; xx < w; xx += W) tx.drawImage(p, xx, yy);
  tx.globalCompositeOperation = 'destination-in'; tx.drawImage(x.canvas, 0, 0);
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'soft-light'; x.globalAlpha = a; x.drawImage(t, 0, 0); x.restore();
}

// =====================================================================================
// INDIGO
// =====================================================================================
export function indigoBG() {
  return cached('indigo-bg', () => {
    const cv = createCanvas(W, H), x = cv.getContext('2d');
    x.fillStyle = '#24426F'; x.fillRect(0, 0, W, H);
    const m = noiseCanvas(480, 270, { cells: 4, oct: 4, seed: 21, lo: 0, hi: 200 });
    x.globalCompositeOperation = 'soft-light'; x.globalAlpha = 0.5; x.imageSmoothingEnabled = true; x.drawImage(m, 0, 0, W, H);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    const g = x.createRadialGradient(W / 2, H * 0.48, H * 0.22, W / 2, H / 2, W * 0.64); g.addColorStop(0, 'rgba(14,30,62,0)'); g.addColorStop(1, 'rgba(10,22,50,0.92)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'soft-light'; x.globalAlpha = 0.3; x.drawImage(paperSheet(4), 0, 0);
    return cv;
  });
}
const SPAN = W + 1500;
const BUNDLES = (() => { const R = rng(31), out = []; const n = 15; for (let i = 0; i < n; i++) out.push({ x: R() * SPAN, y: lerp(10, H - 150, ((i * 7) % n + R() * 0.8) / n), len: R.range(560, 1250), n: R.int(6, 12), gap: R.range(17, 24), amp: R.range(8, 20), wl: R.range(270, 480), ph: R() * TAU, sp: R.range(0.55, 1.0), g1: R.int(0, 4), g2: R() < 0.55 ? R.int(5, 11) : -1, tw: R.range(0.4, 1.2) }); return out; })();
/**
 * bundles of thin parallel wind lines. scroll: px the world has moved left; t: time (the lines breathe);
 * gust 0..1 straightens and lengthens them; runner {x,y}: lines part around the body and flutter in its wake.
 */
export function windField(ctx, { scroll = 0, t = 0, gust = 0, runner = null, alpha = 1, yOff = 0 } = {}) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const b of BUNDLES) {
    const len = b.len * (1 + 0.5 * gust), xs = ((((b.x - scroll * b.sp) % SPAN) + SPAN) % SPAN) - 750;
    if (xs > W + 20 || xs + len < -20) continue;
    const gradOf = (col, a) => { const g = ctx.createLinearGradient(xs, 0, xs + len, 0); g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.16, rgba(col, a)); g.addColorStop(0.8, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); return g; };
    const gBlue = gradOf(INK.line, 0.44 * alpha * (1 + 0.5 * gust)), gGold = gradOf(INK.lineGold, 0.8 * alpha);
    for (let j = 0; j < b.n; j++) {
      const gold = j === b.g1 || j === b.g2, y0 = b.y + j * b.gap + yOff;
      ctx.beginPath();
      for (let k = 0; k <= len; k += 22) {
        const x = xs + k; let y = y0 + b.amp * (1 - 0.65 * gust) * Math.sin((k / b.wl) * TAU + b.ph + j * 0.33 + t * b.tw) + 4 * Math.sin(k / 97 + j);
        if (runner) {
          const dx = x - runner.x, dy = y0 - runner.y, sx = dx > 0 ? 170 : 560, fall = Math.exp(-(dx / sx) * (dx / sx)) * Math.exp(-(dy / 250) * (dy / 250));
          y += 64 * fall * (dy / (Math.abs(dy) + 46));
          if (dx < 0) y += 9 * Math.sin(dx / 34 + t * 26 + j) * fall;
        }
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = gold ? gGold : gBlue; ctx.lineWidth = gold ? 2.3 : 1.7; ctx.stroke();
    }
  }
  ctx.restore();
}
const PETALS = (() => { const R = rng(77), out = []; for (let i = 0; i < 90; i++) out.push({ x: R() * (W + 300), y: R() * H, z: R.range(0.5, 1.25), rot: R() * TAU, spin: R.range(-5, 5), ph: R() * TAU, amp: R.range(8, 40), f: R.range(1.2, 3.4), pale: R() < 0.3 }); return out; })();
/** petals carried on the wind. scroll in px (their own layer speed), t for tumble */
export function petals(ctx, { scroll = 0, t = 0, n = 60, alpha = 1, size = 11, shadow = 0.28, yOff = 0, stretch = 0 } = {}) {
  for (let i = 0; i < Math.min(n, PETALS.length); i++) {
    const p = PETALS[i], span = W + 300, x = ((((p.x - scroll * p.z) % span) + span) % span) - 150, y = p.y + Math.sin(t * p.f + p.ph) * p.amp + yOff;
    if (stretch > 0.05) { ctx.save(); ctx.globalAlpha *= 0.5 * alpha; ctx.strokeStyle = p.pale ? INK.petalPale : INK.petal; ctx.lineWidth = size * p.z * 0.9; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + stretch * 90 * p.z, y - 2); ctx.stroke(); ctx.restore(); }
    drawPetal(ctx, x, y, size * p.z, p.rot + t * p.spin, { color: p.pale ? INK.petalPale : INK.petal, shadow, alpha });
  }
}
const GALE = (() => { const R = rng(55), out = []; for (let i = 0; i < 70; i++) out.push({ x: R() * (W + 1400), y: R() * H, len: R.range(260, 980), w: R.range(2, 15), sp: R.range(0.7, 1.3), c: R(), a: R.range(0.25, 0.9) }); return out; })();
/** the gale: long tapered streaks of white and pale blue, like the reference's falls turned on their side */
export function gale(ctx, { t = 0, amt = 1, speed = 4200, n = 70, yOff = 0 } = {}) {
  if (amt <= 0) return; ctx.save();
  for (let i = 0; i < Math.min(n, GALE.length); i++) {
    const g = GALE[i], span = W + 1400, x = ((((g.x - t * speed * g.sp) % span) + span) % span) - 700, y = g.y + yOff + 6 * Math.sin(t * 3 + i);
    ctx.globalAlpha = g.a * amt; ctx.fillStyle = g.c < 0.45 ? '#DCE8F0' : g.c < 0.8 ? '#AEC3D2' : '#5F86B8';
    const L = g.len * (0.6 + 0.4 * amt), w = g.w;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + L * 0.3, y - w * 0.5, x + L, y - 1); ctx.quadraticCurveTo(x + L * 0.3, y + w * 0.5, x, y); ctx.fill();
  }
  ctx.restore();
}

// =====================================================================================
// CLOUDS (shared by sky and storm)
// =====================================================================================
/**
 * kumo: one cloud as a cluster of round lobes with a rim line all the way round, a curl in the big
 * lobes and long wisps trailing off both ends — the reference's cloud. pal: { top, bot, line, lw, la, hi, curl }
 */
export function kumo(w, h, { seed = 1, pal, n = 16, wisps = 2, key = '' } = {}) {
  return cached(`kumo:${w}:${h}:${seed}:${n}:${wisps}:${key}`, () => {
    const cv = createCanvas(w, h), x = cv.getContext('2d'), R = rng(seed), L = [];
    const cx = w / 2, cy = h * 0.54, rx = w * 0.3, rMax = h * 0.3;
    for (let i = 0; i < n; i++) { // crown lobes, biggest in the middle
      const u = (i + R() * 0.8) / n * 2 - 1, env = Math.sqrt(Math.max(0.05, 1 - u * u * 0.92)), r = rMax * env * R.range(0.55, 1);
      L.push({ x: cx + u * rx, y: cy - r * R.range(0.1, 0.55) * env, r, top: true, k: R() });
    }
    for (let i = 0; i < Math.round(n * 0.7); i++) { // belly lobes, smaller, so the underside is scalloped too
      const u = (i + R() * 0.8) / (n * 0.7) * 2 - 1, env = Math.sqrt(Math.max(0.05, 1 - u * u)), r = rMax * 0.55 * env * R.range(0.6, 1);
      L.push({ x: cx + u * rx * 0.95, y: cy + r * R.range(0.25, 0.6), r, top: false, k: R() });
    }
    const lw = pal.lw || 2.6;
    // wisps first (behind): a tapering tongue with a lip, ending in a curl
    const wisp = (sgn, y, len, th) => {
      const x0 = cx + sgn * rx * 0.8, x1 = x0 + sgn * len, p = new Path2D();
      p.moveTo(x0, y - th); p.bezierCurveTo(x0 + sgn * len * 0.4, y - th * 1.3, x0 + sgn * len * 0.8, y - th * 0.2, x1, y);
      p.bezierCurveTo(x0 + sgn * len * 0.7, y + th * 0.5, x0 + sgn * len * 0.3, y + th * 0.9, x0, y + th); p.closePath();
      x.fillStyle = pal.mid || pal.bot; x.globalAlpha = 0.9; x.fill(p); x.strokeStyle = pal.line; x.lineJoin = 'round'; x.lineCap = 'round'; x.globalAlpha = pal.la || 0.9;
      for (let j = 0; j < 3; j++) { const yy = y - th * 0.9 + j * th * 0.9, ll = len * (1.25 - j * 0.22); x.beginPath(); x.moveTo(x0 - sgn * 20, yy); x.bezierCurveTo(x0 + sgn * ll * 0.35, yy - th * 0.5, x0 + sgn * ll * 0.7, yy + th * 0.5, x0 + sgn * ll, yy + th * 0.1 * (j - 1)); x.lineWidth = lw * (0.9 - j * 0.15); x.stroke(); }
      x.globalAlpha = 1;
    };
    for (let i = 0; i < wisps; i++) { wisp(-1, cy + R.range(-0.1, 0.3) * h, w * R.range(0.1, 0.17), h * R.range(0.03, 0.06)); wisp(1, cy + R.range(-0.1, 0.3) * h, w * R.range(0.1, 0.17), h * R.range(0.03, 0.06)); }
    // rim: stroke every lobe fat, then cover the insides so only the outer edge of the union is left
    x.strokeStyle = pal.line; x.lineWidth = lw * 2; x.globalAlpha = pal.la || 0.9;
    for (const l of L) { x.beginPath(); x.arc(l.x, l.y, l.r, 0, TAU); x.stroke(); }
    x.globalAlpha = 1;
    const body = new Path2D(); for (const l of L) { body.moveTo(l.x + l.r, l.y); body.arc(l.x, l.y, l.r, 0, TAU); }
    const g = x.createLinearGradient(0, cy - rMax * 1.3, 0, cy + rMax); g.addColorStop(0, pal.top); g.addColorStop(0.55, pal.mid || pal.bot); g.addColorStop(1, pal.bot); x.fillStyle = g; x.fill(body, 'nonzero');
    // each crown lobe catches light on its shoulder and shows a partial rim over its neighbours
    x.save(); x.clip(body, 'nonzero');
    const tops = L.filter((l) => l.top).sort((p1, p2) => p2.y + p2.r - (p1.y + p1.r)).reverse();
    for (const l of tops) {
      const hg = x.createRadialGradient(l.x - l.r * 0.3, l.y - l.r * 0.35, l.r * 0.05, l.x, l.y, l.r); hg.addColorStop(0, rgba(pal.hi || pal.top, 0.85)); hg.addColorStop(0.75, rgba(pal.mid || pal.bot, 0.5)); hg.addColorStop(1, rgba(pal.bot, 0.35));
      x.fillStyle = hg; x.beginPath(); x.arc(l.x, l.y, l.r, 0, TAU); x.fill();
      x.strokeStyle = pal.line; x.lineCap = 'round'; x.globalAlpha = (pal.la || 0.9) * 0.8; x.lineWidth = lw * 0.85;
      x.beginPath(); x.arc(l.x, l.y, l.r, Math.PI * (0.92 + 0.2 * l.k), Math.PI * (1.9 - 0.25 * l.k)); x.stroke();
      if (pal.curl && l.r > rMax * 0.5) { x.beginPath(); const turns = 1.2 + l.k * 0.5; for (let a = 0; a <= TAU * turns; a += 0.16) { const rr = l.r * 0.5 * (1 - a / (TAU * turns * 1.15)), A = a + l.k * 6 + Math.PI; const X = l.x + Math.cos(A) * rr, Y = l.y + l.r * 0.08 + Math.sin(A) * rr; if (a === 0) x.moveTo(X, Y); else x.lineTo(X, Y); } x.lineWidth = lw * 0.75; x.stroke(); }
      else if (l.r > rMax * 0.45) { x.lineWidth = lw * 0.6; x.globalAlpha = (pal.la || 0.9) * 0.5; x.beginPath(); x.arc(l.x + l.r * 0.1, l.y + l.r * 0.14, l.r * 0.62, Math.PI * (1.1 + 0.2 * l.k), Math.PI * (1.75 - 0.1 * l.k)); x.stroke(); }
      x.globalAlpha = 1;
    }
    x.restore();
    grainOver(x, w, h, 0.3);
    return cv;
  });
}
/** a deck of cloud built from kumo: rows of clusters over a solid body; under: scalloped underside too */
export function cloudDeck(w, h, { seed = 1, pal, rows = 3, cw = 620, ch = 300, under = false, key = '' } = {}) {
  return cached(`deck:${w}:${h}:${seed}:${rows}:${cw}:${under}:${key}`, () => {
    const cv = createCanvas(w, h), x = cv.getContext('2d'), R = rng(seed);
    const top = ch * 0.5, bot = under ? h - ch * 0.5 : h;
    const g = x.createLinearGradient(0, top, 0, bot); g.addColorStop(0, pal.mid || pal.bot); g.addColorStop(1, pal.bot); x.fillStyle = g; x.fillRect(0, top, w, bot - top);
    const row = (y, sc, flip) => { let px = -cw * sc * R(); let i = 0; while (px < w) { const c = kumo(cw, ch, { seed: seed * 13 + (i++ % 5) + Math.round(sc * 10), pal, n: 15, wisps: 0, key }); const ww = cw * sc * R.range(0.85, 1.2), hh = ch * sc; x.save(); x.translate(px + ww / 2, y + R.range(-0.08, 0.08) * ch); if (flip) x.scale(1, -1); x.drawImage(c, -ww / 2, -hh / 2, ww, hh); x.restore(); px += ww * R.range(0.42, 0.62); } };
    if (under) row(bot - ch * 0.1, 1.0, true);
    for (let r = 0; r < rows; r++) { const u = rows > 1 ? r / (rows - 1) : 0; row(lerp(ch * 0.5, bot - ch * (under ? 0.75 : 0.3), u), lerp(0.82, 1.18, u), false); }
    return cv;
  });
}
export const CLOUD_DAY = { top: '#F3E4CB', mid: '#E2CAB0', bot: '#CFB09E', hi: '#FBF2DE', line: '#A98058', lw: 2.4, la: 0.62 };
export const CLOUD_PINK = { top: '#E2CABF', mid: '#C4A4A2', bot: '#A98C96', hi: '#EEDCD0', line: '#8C6C70', lw: 2.2, la: 0.6 };
export const CLOUD_STORM = { top: '#34428A', mid: '#212A5A', bot: '#131833', hi: '#4455A4', line: INK.goldLine, lw: 2.6, la: 0.95, curl: true };
/** suyari-gasumi: a lens of mist with a gold lip */
export function mistBand(ctx, x, y, w, h, { seed = 1, color = INK.cloudLite, lip = '#D8B768', alpha = 1 } = {}) {
  const R = rng(seed), n = 26, top = [], bot = [];
  for (let i = 0; i <= n; i++) { const u = i / n, env = Math.pow(Math.sin(Math.PI * u), 0.55); top.push([x + u * w, y - h * 0.5 * env * (0.7 + 0.5 * vn(u * 6, seed)) ]); bot.push([x + u * w, y + h * 0.5 * env * (0.6 + 0.6 * vn(u * 5 + 9, seed + 2))]); }
  ctx.save(); ctx.globalAlpha *= alpha; ctx.beginPath(); top.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); for (let i = n; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]); ctx.closePath();
  const g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2); g.addColorStop(0, color); g.addColorStop(1, mixHex(color, '#D9C29A', 0.5)); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = lip; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.beginPath(); top.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
  ctx.restore();
}

// =====================================================================================
// SKY AND GATE
// =====================================================================================
export const GATE = { cx: 975, sunY: 455, sunR: 292, openL: 822, openR: 1178, beamY: 307, groundY: 640, tapeY: 520 };
function peak(x, cx, base, w, h, seed, tone = 0) {
  const R = rng(seed), L = [], Rt = [];
  const n = 11; for (let i = 0; i <= n; i++) { const u = i / n; L.push([cx - w * 0.5 * (1 - Math.pow(u, 1.7)) * (1 + 0.2 * (R() - 0.5)) - (i % 3 === 1 ? w * 0.03 : 0), base - h * u]); }
  for (let i = n; i >= 0; i--) { const u = i / n; Rt.push([cx + w * 0.5 * (1 - Math.pow(u, 1.3)) * (1 + 0.24 * (R() - 0.5)) + w * 0.06 + (i % 4 === 2 ? w * 0.05 : 0), base - h * u * (1 - 0.08 * R())]); }
  const p = new Path2D(); L.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); Rt.forEach((q) => p.lineTo(q[0], q[1])); p.closePath();
  const g = x.createLinearGradient(0, base - h, 0, base); g.addColorStop(0, mixHex('#8E8594', '#6A6472', tone)); g.addColorStop(0.7, mixHex('#716A7A', '#504B5B', tone)); g.addColorStop(1, mixHex('#4B4A5C', '#2E3040', tone)); x.fillStyle = g; x.fill(p);
  x.save(); x.clip(p);
  // lit left face and pale streaks running down
  x.fillStyle = 'rgba(206,196,208,0.24)'; x.beginPath(); x.moveTo(cx - w * 0.5, base); x.lineTo(cx - w * 0.04, base - h); x.lineTo(cx - w * 0.14, base); x.fill();
  x.strokeStyle = 'rgba(232,226,234,0.46)'; x.lineCap = 'round';
  for (let i = 0; i < 14; i++) { const sx = cx + R.range(-0.36, 0.36) * w, sy = base - h * R.range(0.25, 0.85); x.lineWidth = R.range(1.5, 4); x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + R.range(-10, 10), sy + h * R.range(0.12, 0.34)); x.stroke(); }
  x.strokeStyle = 'rgba(34,30,44,0.5)'; for (let i = 0; i < 9; i++) { const sx = cx + R.range(-0.3, 0.4) * w, sy = base - h * R.range(0.2, 0.8); x.lineWidth = R.range(1.2, 2.4); x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + R.range(-14, 14), sy + h * R.range(0.1, 0.25)); x.stroke(); }
  x.restore();
  x.strokeStyle = '#1F1C27'; x.lineWidth = 3.8; x.lineJoin = 'round'; x.stroke(p);
}
/** sky, sun and peaks: W x H bitmap */
export function skyBG() {
  return cached('sky-bg', () => {
    const cv = createCanvas(W, H), x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, H * 0.72); g.addColorStop(0, '#EBDDAE'); g.addColorStop(0.36, '#E6CF9E'); g.addColorStop(0.7, '#DCAE82'); g.addColorStop(1, '#D08C62');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // sun
    const sg = x.createLinearGradient(0, GATE.sunY - GATE.sunR, 0, GATE.sunY + GATE.sunR); sg.addColorStop(0, '#D6452A'); sg.addColorStop(1, '#C2351B');
    x.fillStyle = sg; x.beginPath(); x.arc(GATE.cx, GATE.sunY, GATE.sunR, 0, TAU); x.fill();
    // far peaks, paler
    x.globalAlpha = 0.85;
    for (const [cx, w, h, s] of [[90, 240, 300, 3], [470, 330, 330, 5], [1560, 260, 240, 8], [1840, 300, 330, 9], [1245, 130, 150, 12], [700, 170, 170, 14]]) peak(x, cx, 720, w, h, s, 0.15);
    x.globalAlpha = 1;
    for (const [cx, w, h, s] of [[230, 260, 400, 21], [-10, 220, 260, 22], [640, 190, 250, 23], [1420, 200, 220, 24], [1700, 200, 300, 25], [1905, 200, 240, 26]]) peak(x, cx, 760, w, h, s, 0.5);
    grainOver(x, W, H, 0.3);
    const v = x.createRadialGradient(W / 2, H * 0.45, H * 0.45, W / 2, H / 2, W * 0.66); v.addColorStop(0, 'rgba(110,70,44,0)'); v.addColorStop(1, 'rgba(110,70,44,0.34)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
    return cv;
  });
}
function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.lineTo(a + w - r, b); x.quadraticCurveTo(a + w, b, a + w, b + r); x.lineTo(a + w, b + h - r); x.quadraticCurveTo(a + w, b + h, a + w - r, b + h); x.lineTo(a + r, b + h); x.quadraticCurveTo(a, b + h, a, b + h - r); x.lineTo(a, b + r); x.quadraticCurveTo(a, b, a + r, b); x.closePath(); }
/** the gate with its rocks: bitmap 1200 x 760, the gate's centre at x = 600 (world 975), y as in the frame */
export function gateBitmap() {
  return cached('gate', () => {
    const cv = createCanvas(1200, 760), x = cv.getContext('2d'), ox = 600 - GATE.cx;
    x.translate(ox, 0); x.lineJoin = 'round'; x.lineCap = 'round';
    const line = (lw = 4.2) => { x.strokeStyle = OUT; x.lineWidth = lw; x.stroke(); };
    // rocks the pillars stand on
    const rock = (cx, y, w, h, s) => { const R = rng(s); x.beginPath(); x.moveTo(cx - w / 2, y + h); for (let i = 0; i <= 12; i++) { const u = i / 12; x.lineTo(cx - w / 2 + u * w, y + h * (0.14 * R() + 0.1 * Math.abs(Math.sin(u * 9 + s))) - (u > 0.1 && u < 0.9 ? 0 : -h * 0.25)); } x.lineTo(cx + w / 2, y + h); x.closePath(); const g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#1C2A3A'); g.addColorStop(1, '#0E1622'); x.fillStyle = g; x.fill(); line(3);
      x.strokeStyle = 'rgba(86,112,140,0.5)'; x.lineWidth = 1.6; for (let i = 0; i < 16; i++) { const px = cx + R.range(-0.45, 0.45) * w, py = y + h * R.range(0.25, 0.9); x.beginPath(); x.moveTo(px, py); x.lineTo(px + R.range(-26, 26), py + R.range(8, 34)); x.stroke(); }
      for (let i = 0; i < 7; i++) { const px = cx + R.range(-0.46, 0.46) * w, py = y + h * R.range(0.1, 0.5); x.fillStyle = R() < 0.5 ? '#1F4A33' : '#2C5E3F'; for (let k = 0; k < 4; k++) { x.beginPath(); x.ellipse(px + R.range(-16, 16), py + R.range(-8, 8), R.range(10, 20), R.range(4, 7), 0, 0, TAU); x.fill(); } } };
    rock(686, 616, 500, 150, 5); rock(1268, 622, 510, 146, 9);
    const RED = '#C22E1B', REDD = '#7E150C', REDL = '#D8452C', GOLD = INK.trim;
    const pillar = (cx, y0, y1, w) => {
      const g = x.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); g.addColorStop(0, REDL); g.addColorStop(0.35, RED); g.addColorStop(1, REDD);
      x.fillStyle = g; x.beginPath(); x.rect(cx - w / 2, y0, w, y1 - y0); x.fill(); line();
      x.fillStyle = GOLD; x.beginPath(); x.rect(cx - w / 2 - 2, y1 - 22, w + 4, 12); x.fill(); line(2.6);
      // stone base
      x.beginPath(); x.moveTo(cx - w * 0.62, y1 - 10); x.quadraticCurveTo(cx - w * 0.95, y1 + 20, cx - w * 0.8, y1 + 52); x.lineTo(cx + w * 0.8, y1 + 52); x.quadraticCurveTo(cx + w * 0.95, y1 + 20, cx + w * 0.62, y1 - 10); x.closePath();
      const sg = x.createLinearGradient(cx - w, 0, cx + w, 0); sg.addColorStop(0, '#A9ADB4'); sg.addColorStop(1, '#666B76'); x.fillStyle = sg; x.fill(); line(3);
    };
    const beam = (x0, x1, y, h, studs = true) => { const g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, REDL); g.addColorStop(0.5, RED); g.addColorStop(1, REDD); x.fillStyle = g; rr(x, x0, y, x1 - x0, h, 3); x.fill(); line();
      if (studs) { x.fillStyle = GOLD; for (let px = x0 + 26; px < x1 - 10; px += 62) { x.beginPath(); x.arc(px, y + h / 2, 4.2, 0, TAU); x.fill(); } } };
    const roof = (cx, yTop, yEave, wTop, wEave, lift) => {
      const p = new Path2D(); p.moveTo(cx - wTop / 2, yTop);
      p.lineTo(cx + wTop / 2, yTop); p.quadraticCurveTo(cx + wEave * 0.34, yEave - (yEave - yTop) * 0.2, cx + wEave / 2 + 6, yEave - lift);
      p.quadraticCurveTo(cx + wEave * 0.3, yEave + 12, cx, yEave + 8); p.quadraticCurveTo(cx - wEave * 0.3, yEave + 12, cx - wEave / 2 - 6, yEave - lift);
      p.quadraticCurveTo(cx - wEave * 0.34, yEave - (yEave - yTop) * 0.2, cx - wTop / 2, yTop); p.closePath();
      const g = x.createLinearGradient(0, yTop, 0, yEave); g.addColorStop(0, '#3F5874'); g.addColorStop(1, '#22344A'); x.fillStyle = g; x.fill(p);
      x.save(); x.clip(p); x.strokeStyle = 'rgba(18,26,40,0.55)'; x.lineWidth = 2; const n = Math.round(wEave / 15);
      for (let i = 0; i <= n; i++) { const u = i / n - 0.5; x.beginPath(); x.moveTo(cx + u * wTop * 0.98, yTop); x.quadraticCurveTo(cx + u * wEave * 0.82, (yTop + yEave) / 2, cx + u * wEave * 1.04, yEave + 14); x.stroke(); }
      x.strokeStyle = 'rgba(150,176,204,0.35)'; x.lineWidth = 1.4; for (let i = 0; i <= n; i += 2) { const u = i / n - 0.5 + 0.5 / n; x.beginPath(); x.moveTo(cx + u * wTop * 0.98, yTop); x.quadraticCurveTo(cx + u * wEave * 0.82, (yTop + yEave) / 2, cx + u * wEave * 1.04, yEave + 14); x.stroke(); }
      x.restore(); x.strokeStyle = OUT; x.lineWidth = 4.4; x.stroke(p);
      // ridge and gold finials curling up
      x.fillStyle = INK.roofDark; rr(x, cx - wTop / 2 - 8, yTop - 12, wTop + 16, 14, 5); x.fill(); line(3);
      for (const sgn of [-1, 1]) { x.beginPath(); const bx = cx + sgn * (wTop / 2 + 2), by = yTop - 10; x.moveTo(bx, by); x.bezierCurveTo(bx + sgn * 8, by - 36, bx + sgn * 40, by - 44, bx + sgn * 34, by - 16); x.strokeStyle = OUT; x.lineWidth = 11; x.stroke(); x.strokeStyle = GOLD; x.lineWidth = 6; x.stroke(); }
      // gold bead trim under the eave
      x.fillStyle = GOLD; const nb = Math.round(wEave / 24); for (let i = 0; i <= nb; i++) { const u = i / nb - 0.5, px = cx + u * wEave * 0.96, py = yEave + 12 - Math.abs(u) * 2 * (lift + 16) * Math.abs(u) * 2 + 4; x.beginPath(); x.arc(px, py, 3.6, 0, TAU); x.fill(); }
    };
    // side wings
    for (const sgn of [-1, 1]) {
      const cx = GATE.cx + sgn * 322;
      pillar(cx + sgn * 62, 392, 640, 34); beam(cx - 112, cx + 112, 345, 22); beam(cx - 104, cx + 104, 374, 18, false);
      roof(cx, 262, 322, 132, 262, 20);
    }
    // main gate
    pillar(795, 300, 612, 48); pillar(1205, 300, 612, 48);
    x.fillStyle = REDD; x.fillRect(790, 222, 20, 62); x.fillRect(1190, 222, 20, 62);
    beam(752, 1248, 283, 26); beam(766, 1234, 196, 28);
    // plaque: navy with a gold border, read right to left as on a real gate
    x.fillStyle = '#0D2444'; rr(x, 888, 206, 224, 92, 4); x.fill(); x.strokeStyle = GOLD; x.lineWidth = 6; x.stroke(); x.strokeStyle = OUT; x.lineWidth = 2; rr(x, 884, 202, 232, 100, 5); x.stroke();
    x.fillStyle = '#E9C65A'; x.font = '900 52px "Noto Serif CJK JP"'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    ['門', '旋', '凱'].forEach((ch, i) => x.fillText(ch, 1000 - 66 + i * 66, 271));
    roof(GATE.cx, 58, 150, 252, 590, 26);
    x.setTransform(1, 0, 0, 1, 0, 0); grainOver(x, 1200, 760, 0.3);
    return cv;
  });
}

// =====================================================================================
// GOLD LEAF
// =====================================================================================
/** a wall of gold leaf squares. cell px; cached */
export function goldLeaf(w, h, cell = 170, seed = 3, deep = false) {
  return cached(`leaf:${w}:${h}:${cell}:${seed}:${deep}`, () => {
    const LEAF = deep ? '#D3A138' : INK.leaf, LITE = deep ? '#E9C257' : INK.leafLite, DARK = deep ? '#B48327' : INK.leafDark;
    const cv = createCanvas(w, h), x = cv.getContext('2d'), R = rng(seed);
    x.fillStyle = LEAF; x.fillRect(0, 0, w, h);
    for (let j = -1; j * cell < h; j++) for (let i = -1; i * cell < w; i++) {
      const jx = R.range(-0.04, 0.04) * cell, jy = R.range(-0.04, 0.04) * cell, t = R();
      const px = i * cell + jx, py = j * cell + jy, c = t < 0.33 ? mixHex(LEAF, LITE, R()) : mixHex(LEAF, DARK, R());
      const g = x.createLinearGradient(px, py, px + cell, py + cell); g.addColorStop(0, mixHex(c, '#FFF3B8', 0.18)); g.addColorStop(1, mixHex(c, '#A47B32', 0.14));
      x.fillStyle = g; x.fillRect(px, py, cell + 3, cell + 3);
      // seams: a light lip and a dark shadow where sheets overlap
      x.fillStyle = 'rgba(255,246,190,0.6)'; x.fillRect(px, py, cell + 3, Math.max(1, cell * 0.012)); x.fillRect(px, py, Math.max(1, cell * 0.012), cell + 3);
      x.fillStyle = 'rgba(120,84,30,0.35)'; x.fillRect(px, py + cell - Math.max(1, cell * 0.01), cell + 3, Math.max(1, cell * 0.014)); x.fillRect(px + cell - Math.max(1, cell * 0.01), py, Math.max(1, cell * 0.014), cell + 3);
    }
    // worn patches and specks
    const m = noiseCanvas(Math.ceil(w / 4), Math.ceil(h / 4), { cells: 9, oct: 4, seed: seed + 5, lo: 60, hi: 200 });
    x.globalCompositeOperation = 'soft-light'; x.globalAlpha = 0.5; x.imageSmoothingEnabled = true; x.drawImage(m, 0, 0, w, h); x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < (w * h) / 2600; i++) { x.globalAlpha = R.range(0.1, 0.35); x.fillStyle = R() < 0.5 ? '#FFF6C4' : '#9A7430'; const r = R.range(0.6, 2); x.beginPath(); x.ellipse(R() * w, R() * h, r * R.range(1, 3), r, R() * TAU, 0, TAU); x.fill(); }
    x.globalAlpha = 1; return cv;
  });
}
const RAYS = (() => { const R = rng(12), out = []; let a = 0; while (a < TAU) { const wd = R.range(0.05, 0.2); out.push([a, wd, R.range(0.5, 1)]); a += wd + R.range(0.12, 0.34); } return out; })();
/** god-rays from (cx,cy), additive. rot rotates the fan; a overall strength */
export function rays(ctx, cx, cy, { rot = 0, a = 1, len = 1700, color = INK.leafHot } = {}) {
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, len); g.addColorStop(0, rgba(color, 0.9 * a)); g.addColorStop(0.18, rgba(color, 0.5 * a)); g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  for (const [a0, wd, k] of RAYS) { ctx.globalAlpha = k; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, len, a0 + rot, a0 + rot + wd); ctx.closePath(); ctx.fill(); }
  const c = ctx.createRadialGradient(cx, cy, 0, cx, cy, 520); c.addColorStop(0, rgba('#FFFFF0', 0.95 * a)); c.addColorStop(0.35, rgba(color, 0.55 * a)); c.addColorStop(1, rgba(color, 0)); ctx.globalAlpha = 1; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, 520, 0, TAU); ctx.fill();
  ctx.restore();
}
/** flakes of leaf. each flake is a tumbling square. mode 'burst': flung from (cx,cy) at age; 'fall': drifting down */
export function makeFlakes(n, seed) { const R = rng(seed), out = []; for (let i = 0; i < n; i++) out.push({ a: R() * TAU, v: R.range(260, 1500), s: R.range(5, 22), spin: R.range(-9, 9), ph: R() * TAU, c: R(), x: R(), y: R(), z: R.range(0.5, 1.3), f: R.range(0.6, 1.8) }); return out; }
function flakeAt(ctx, x, y, s, rot, flip, c, alpha) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(1, Math.max(0.12, Math.abs(Math.cos(flip))));
  ctx.globalAlpha *= alpha; ctx.fillStyle = c < 0.3 ? '#F5DE8C' : c < 0.7 ? '#D9AF58' : '#B48A3A'; ctx.fillRect(-s / 2, -s / 2, s, s * (0.7 + 0.3 * c));
  ctx.fillStyle = 'rgba(255,250,210,0.45)'; ctx.fillRect(-s / 2, -s / 2, s, s * 0.18); ctx.restore();
}
export function flakesBurst(ctx, F, cx, cy, age, { alpha = 1, grav = 500, drag = 1.6, size = 1 } = {}) {
  if (age <= 0 || alpha <= 0) return;
  for (const f of F) { const d = (f.v / drag) * (1 - Math.exp(-drag * age)), x = cx + Math.cos(f.a) * d, y = cy + Math.sin(f.a) * d + grav * age * age * 0.5 * f.z; flakeAt(ctx, x, y, f.s * size, f.ph + f.spin * age, f.ph * 2 + age * 7 * f.f, f.c, alpha); }
}
export function flakesFall(ctx, F, t, { alpha = 1, speed = 70, n = F.length, sway = 40, size = 1, w = W, h = H } = {}) {
  for (let i = 0; i < Math.min(n, F.length); i++) { const f = F[i], y = (((f.y * h + t * speed * f.z) % (h + 60)) + h + 60) % (h + 60) - 30, x = f.x * w + Math.sin(t * f.f + f.ph) * sway; flakeAt(ctx, x, y, f.s * 0.55 * size, f.ph + f.spin * t * 0.3, f.ph + t * 2.4 * f.f, f.c, alpha); }
}

// =====================================================================================
// STORM
// =====================================================================================
/** navy sky with slow marbled currents, thin rain and a dust of gold; bitmap w x h */
export function stormBG(w = 2600, h = 1300) {
  return cached(`storm:${w}:${h}`, () => {
    const cv = createCanvas(w, h), x = cv.getContext('2d'), R = rng(8);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#181C30'); g.addColorStop(0.55, '#151624'); g.addColorStop(1, '#0F1018'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    // marbling: soft pale-blue currents
    x.save(); x.filter = 'blur(14px)'; x.lineCap = 'round';
    for (let i = 0; i < 26; i++) { const y = R() * h, pts = []; let px = -100; while (px < w + 200) { pts.push([px, y + Math.sin(px / R.range(260, 520) + i) * R.range(30, 110)]); px += R.range(160, 320); } const sp = spline(pts, 8); x.strokeStyle = R() < 0.5 ? 'rgba(52,68,128,0.3)' : 'rgba(30,38,78,0.5)'; x.lineWidth = R.range(16, 70); x.beginPath(); sp.forEach((q, k) => (k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.stroke(); }
    x.restore();
    // veins
    x.lineCap = 'round'; for (let i = 0; i < 60; i++) { const y = R() * h, x0 = R() * w, pts = []; for (let k = 0; k < 6; k++) pts.push([x0 + k * R.range(50, 110), y + Math.sin(k * 1.3 + i) * R.range(6, 26)]); const sp = spline(pts, 6); x.strokeStyle = `rgba(104,124,190,${R.range(0.07, 0.2)})`; x.lineWidth = R.range(1, 2.6); x.beginPath(); sp.forEach((q, k) => (k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.stroke(); }
    // rain: thin slanted hairs
    for (let i = 0; i < 520; i++) { const px = R() * w, py = R() * h, l = R.range(30, 120); x.strokeStyle = `rgba(190,205,240,${R.range(0.05, 0.16)})`; x.lineWidth = R.range(0.8, 1.6); x.beginPath(); x.moveTo(px, py); x.lineTo(px - l, py + l * 0.22); x.stroke(); }
    // gold dust
    for (let i = 0; i < 420; i++) { x.globalAlpha = R.range(0.25, 0.8); x.fillStyle = R() < 0.7 ? '#D9B257' : '#F3E3A6'; const r = R.range(0.7, 2.1); x.beginPath(); x.arc(R() * w, R() * h * R(), r, 0, TAU); x.fill(); }
    x.globalAlpha = 1; grainOver(x, w, h, 0.25);
    return cv;
  });
}
/** a jagged bolt from (x0,y0) to (x1,y1) with branches; life 0..1 (flickers, then dies) */
export function bolt(ctx, x0, y0, x1, y1, life, seed = 1) {
  if (life <= 0 || life >= 1) return; const R = rng(seed), n = 11, pts = [[x0, y0]];
  for (let i = 1; i < n; i++) { const u = i / n; pts.push([lerp(x0, x1, u) + R.range(-1, 1) * 46 * (1 - u * 0.4), lerp(y0, y1, u) + R.range(-14, 14)]); } pts.push([x1, y1]);
  const a = (life < 0.25 ? 1 : (1 - life) / 0.75) * (Math.floor(life * 9) % 3 === 1 ? 0.45 : 1);
  const path = (P) => { ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); };
  ctx.save(); ctx.lineJoin = 'miter'; ctx.lineCap = 'round'; ctx.globalAlpha *= a;
  ctx.filter = 'blur(12px)'; ctx.strokeStyle = 'rgba(190,205,255,0.9)'; ctx.lineWidth = 30; path(pts); ctx.stroke(); ctx.filter = 'none';
  ctx.strokeStyle = INK.bolt; ctx.lineWidth = 8; path(pts); ctx.stroke();
  for (let b = 0; b < 3; b++) { const i0 = R.int(2, n - 3), bp = [pts[i0]]; let [bx, by] = pts[i0]; const dir = R.sign(); for (let k = 0; k < 4; k++) { bx += dir * R.range(18, 60); by += R.range(14, 46); bp.push([bx, by]); } ctx.lineWidth = 3; path(bp); ctx.stroke(); }
  ctx.restore();
}

// =====================================================================================
// FINAL CARD
// =====================================================================================
/** sumi hills along the foot of the sheet: W x 330 bitmap of soft grey washes */
export function sumiHills() {
  return cached('sumi-hills', () => {
    const w = W, h = 330, cv = createCanvas(w, h), x = cv.getContext('2d');
    const ridge = (base, amp, seed, col, a, blur) => {
      const R = rng(seed); x.save(); x.filter = `blur(${blur}px)`; x.beginPath(); x.moveTo(-40, h + 40);
      for (let px = -40; px <= w + 40; px += 8) { const u = px / w; /* periodic in u so the sheet can slide */ const y = base - amp * (0.55 * Math.pow(Math.abs(Math.sin(u * Math.PI * 2 + seed)), 1.4) + 0.3 * (0.5 + 0.5 * Math.sin(u * TAU * 4 + seed * 1.7)) * (0.5 + 0.5 * Math.sin(u * TAU * 7 + seed)) + 0.25 * Math.pow(Math.abs(Math.sin(u * Math.PI * 5 + seed * 2)), 2)); x.lineTo(px, y); }
      x.lineTo(w + 40, h + 40); x.closePath(); const g = x.createLinearGradient(0, base - amp, 0, h); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.5, rgba(col, a * 0.55)); g.addColorStop(1, rgba(col, 0.0)); x.fillStyle = g; x.fill(); x.restore();
    };
    ridge(250, 190, 3, '#B5B2A0', 0.75, 4); ridge(300, 150, 7, '#A29F90', 0.8, 2.2); ridge(330, 110, 11, '#8E8B7E', 0.55, 1.4);
    // wet granulation
    x.globalCompositeOperation = 'destination-out'; const R = rng(5); for (let i = 0; i < 2600; i++) { x.globalAlpha = R.range(0.1, 0.5); const r = R.range(0.5, 1.6); x.beginPath(); x.arc(R() * w, R() * h, r, 0, TAU); x.fill(); }
    return cv;
  });
}
/** red seal, s px square, white characters in a 2 x 2 grid read top to bottom, right to left */
export function sealBitmap(s = 112, chars = 'ナイキ印', seed = 4) {
  return cached(`seal:${s}:${chars}`, () => {
    const pad = 40, S = s + pad * 2, cv = createCanvas(S, S), x = cv.getContext('2d'), R = rng(seed);
    const body = new Path2D(); const n = 80, r = s * 0.1;
    for (let i = 0; i <= n; i++) { const u = (i % n) / n, a = u * TAU; // rounded square with a hand-cut wobble
      const cxx = Math.cos(a), sy = Math.sin(a), k = Math.pow(Math.pow(Math.abs(cxx), 6) + Math.pow(Math.abs(sy), 6), -1 / 6), wob = 1 + 0.018 * (vn(u * 26, seed) - 0.5) * 2;
      const px = S / 2 + cxx * k * (s / 2) * wob, py = S / 2 + sy * k * (s / 2) * wob; if (i === 0) body.moveTo(px, py); else body.lineTo(px, py); }
    body.closePath(); x.fillStyle = INK.seal; x.fill(body);
    // carved characters: knocked out
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const cs = s * 0.37; x.font = `900 ${cs}px "Noto Sans CJK JP"`;
    const cells = [[0.725, 0.28], [0.725, 0.72], [0.275, 0.28], [0.275, 0.72]];
    [...chars].forEach((ch, i) => { const [u, v] = cells[i]; x.fillText(ch, pad + u * s, pad + v * s + cs * 0.04); });
    // uneven inking: flecks and a worn corner
    for (let i = 0; i < s * 1.1; i++) { x.globalAlpha = R.range(0.3, 0.9); const rr2 = R.range(0.4, 1.7) * (s / 112); x.beginPath(); x.ellipse(pad + R() * s, pad + R() * s, rr2 * R.range(1, 2.6), rr2, R() * TAU, 0, TAU); x.fill(); }
    x.globalAlpha = 0.5; x.lineWidth = 3; x.strokeStyle = '#000'; for (let i = 0; i < 6; i++) { const a = R() * TAU; x.beginPath(); x.arc(S / 2 + Math.cos(a) * s * 0.5, S / 2 + Math.sin(a) * s * 0.5, R.range(3, 9), 0, TAU); x.fill(); }
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    cv.__pad = pad; return cv;
  });
}
/** small ribboned tag, top-left, as on the reference's gate shot. p writes it on */
export function tag(ctx, str, x, y, p, { w = 470, h = 62, alpha = 1 } = {}) {
  if (p <= 0) return; const q = E.outCubic(clamp(p / 0.5));
  ctx.save(); ctx.globalAlpha *= alpha;
  const ww = w * q; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ww, y); ctx.lineTo(x + ww - 14, y + h / 2); ctx.lineTo(x + ww, y + h); ctx.lineTo(x, y + h); ctx.closePath();
  ctx.fillStyle = 'rgba(52,48,46,0.92)'; ctx.fill(); ctx.strokeStyle = '#C9A64E'; ctx.lineWidth = 3; ctx.stroke();
  ctx.clip(); ctx.font = '600 25px "Noto Serif"'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#E8D7A0';
  let cx = x + 26; [...str].forEach((c, i) => { const a = clamp(p * 2.3 * (str.length + 3) - i, 0, 1); ctx.globalAlpha = alpha * a; ctx.fillText(c, cx, y + h / 2 + 2); cx += ctx.measureText(c).width + 5.2; });
  ctx.restore();
}
