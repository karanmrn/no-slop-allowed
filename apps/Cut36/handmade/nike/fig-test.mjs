import { PAL, bg } from '../engine/gfx.mjs';
import { drawBust, drawFront, drawSole } from './figures.mjs';
export default { width: 1920, height: 1080, fps: 60, duration: 2,
  draw(ctx, t, env) {
    bg(ctx, env, PAL.cream);
    if (t < 1) { ctx.save(); ctx.translate(960, 470); ctx.scale(1.02, 1.02); drawBust(ctx, { look: 0.5, px: 1.02, smirk: 1, wind: 0.5 }); ctx.restore(); }
    else {
      const put = (x, s, o) => { ctx.save(); ctx.translate(x, 1050); ctx.scale(s, s); drawFront(ctx, { px: s, ...o }); ctx.restore(); };
      put(300, 1.0, {}); put(800, 0.7, { run: 0.25 }); put(1160, 0.7, { run: 0.75 }); put(1480, 0.7, { run: 0.05, tint: PAL.teal });
      ctx.save(); ctx.translate(1760, 520); ctx.scale(1.2, 1.2); drawSole(ctx, 4); ctx.restore();
    }
  } };
