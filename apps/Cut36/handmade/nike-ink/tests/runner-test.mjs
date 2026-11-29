// runner proof: a strip of the sprint cycle, the key poses, and one large figure
import { layer } from '../../engine/core.mjs';
import { grain } from '../../engine/gfx.mjs';
import { W, H, INK, drawPaper, tooth } from '../ink.mjs';
import { sprintPose, joints, drawRunner, POSES } from '../runner.mjs';

const fig = (x, pose, gx, gy, s, o = {}) => { x.save(); x.translate(gx, gy); x.scale(s, s); drawRunner(x, joints(pose), o); x.restore(); };
function page(ctx, t) {
  drawPaper(ctx, 0);
  const [ic, ix] = layer('ink', W, H);
  ix.strokeStyle = 'rgba(0,0,0,0.25)'; ix.lineWidth = 1; for (const y of [330, 660, 1040]) { ix.beginPath(); ix.moveTo(0, y); ix.lineTo(W, y); ix.stroke(); }
  if (t < 1) {
    for (let i = 0; i < 8; i++) fig(ix, sprintPose(i / 8), 130 + i * 236, 330, 0.62, { t: i * 0.06 });
    for (let i = 0; i < 8; i++) fig(ix, sprintPose(i / 8 + 1 / 16), 130 + i * 236, 660, 0.62, { t: i * 0.06 + 0.03 });
    fig(ix, POSES.set, 200, 1040, 0.7, { wind: 0 }); fig(ix, POSES.drive, 640, 1040, 0.7); fig(ix, POSES.tape, 1080, 1040, 0.7); fig(ix, POSES.leap, 1560, 1040, 0.7, { wings: 1 });
  } else {
    fig(ix, sprintPose(0.22), 560, 1000, 2.0, { t: 0.2 }); fig(ix, sprintPose(0.72), 1420, 1000, 2.0, { t: 0.5 });
  }
  tooth(ix, 0.55);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.filter = 'blur(3px)'; ctx.globalAlpha = 0.5; ctx.drawImage(ic, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.drawImage(ic, 0, 0); ctx.restore();
}
export default { width: W, height: H, fps: 60, duration: 4, draw(ctx, t, env) { page(ctx, t); grain(ctx, env, { amount: 0.045, tooth: 0.03 }); } };
