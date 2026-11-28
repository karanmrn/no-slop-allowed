// loud-test: every drawn frame of the "films" world on one page, pencil and finished
import { T, box } from './ui.mjs';
import { poster, refFrame, loudDoors, humanLed, launch, shotCaption, posterStrip } from './loud.mjs';
const W = 1920, H = 1080;
function pageA(ctx, t) {
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) {
    for (let r = 0; r < 2; r++) {
      const x = 60 + i * 250, y = 30 + r * 420, w = 225, h = 400;
      ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.roundRect(0, 0, w, h, 18); ctx.clip(); ctx.fillStyle = T.bg3; ctx.fillRect(0, 0, w, h);
      poster(ctx, i, w, h, { mode: r ? 'loud' : 'pencil', p: r ? 1 : (i < 3 ? 1 : 0.55) }); if (r && i === 5) shotCaption(ctx, w, h, 1); ctx.restore();
    }
  }
  for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(1570, 30 + i * 262); ctx.beginPath(); ctx.roundRect(0, 0, 140, 249, 10); ctx.clip(); refFrame(ctx, i, 140, 249, 0.3); ctx.restore(); }
  for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate(60 + i * 250, 880); posterStrip(ctx, i, i % 2 ? 225 : 110, 120); ctx.restore(); }
  ctx.save(); ctx.translate(1740, 30); ctx.beginPath(); ctx.roundRect(0, 0, 150, 267, 10); ctx.clip(); poster(ctx, 5, 150, 267, {}); shotCaption(ctx, 150, 267, 2); ctx.restore();
}
export default { width: W, height: H, fps: 60, duration: 4,
  draw(ctx, t, env) {
    if (t < 1) pageA(ctx, t);
    else if (t < 2) loudDoors(ctx, t - 1, env);
    else if (t < 3) humanLed(ctx, W, H, t - 2);
    else if (t < 3.5) launch(ctx, W, H, t - 3);
    else { ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.translate(300, 100); ctx.beginPath(); ctx.roundRect(0, 0, 450, 800, 30); ctx.clip(); humanLed(ctx, 450, 800, 0.45); ctx.restore(); ctx.save(); ctx.translate(1000, 100); ctx.beginPath(); ctx.roundRect(0, 0, 450, 800, 30); ctx.clip(); launch(ctx, 450, 800, 0.45); ctx.restore(); }
  } };
