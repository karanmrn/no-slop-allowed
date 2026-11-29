// Swoosh brush proof: full stroke large, write-on stages, and the true outline over it for accuracy
import { layer, Path2D } from '../../engine/core.mjs';
import { grain } from '../../engine/gfx.mjs';
import { W, H, INK, drawPaper } from '../ink.mjs';
import { drawSwoosh, SWOOSH_D, swooshGeom } from '../swoosh.mjs';
function page(ctx, t) {
  drawPaper(ctx, 0);
  const [ic, ix] = layer('ink', W, H);
  if (t < 1) { drawSwoosh(ix, 960, 470, 1500, 1); }
  else if (t < 2) { drawSwoosh(ix, 500, 250, 800, 0.2, { wet: 1 }); drawSwoosh(ix, 1400, 250, 800, 0.45, { wet: 1 }); drawSwoosh(ix, 500, 720, 800, 0.75, { wet: 0.6 }); drawSwoosh(ix, 1400, 720, 800, 1); }
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.filter = 'blur(3px)'; ctx.globalAlpha = 0.5; ctx.drawImage(ic, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.drawImage(ic, 0, 0); ctx.restore();
  if (t < 1 && t > 0.5) { const s = 1500 / 24; ctx.save(); ctx.translate(960 - 12 * s, 470 - 12 * s); ctx.scale(s, s); ctx.strokeStyle = '#e00'; ctx.lineWidth = 1.2 / s; ctx.stroke(new Path2D(SWOOSH_D)); const G = swooshGeom(); ctx.strokeStyle = '#06c'; ctx.beginPath(); G.P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.restore(); }
}
export default { width: W, height: H, fps: 60, duration: 4, draw(ctx, t, env) { page(ctx, t); grain(ctx, env, { amount: 0.045, tooth: 0.03 }); } };
