import { E, seg, TAU } from '../engine/core.mjs';
import { PAL, FONT, type, ringType, bg, checker, halftone, stampRing, barcode, micro, brackets, cross, makeShards, drawShards, speedLines, grain, swoosh, fitSize } from '../engine/gfx.mjs';
const sh = makeShards(26, 4, [PAL.pink, PAL.teal, PAL.orange, PAL.cream, PAL.black]);
export default { width: 1920, height: 1080, fps: 60, duration: 2,
  draw(ctx, t, env) {
    bg(ctx, env, PAL.cream);
    checker(ctx, 60, 60, 360, 360, 60, PAL.teal, null);
    const size = fitSize(ctx, 'NIKE', 1500);
    type(ctx, 'NIKE', 960, 700, { size, align: 'center' });
    stampRing(ctx, 1430, 420, 150, 34, PAL.brown, 3);
    swoosh(ctx, 1430, 420, 200, { fill: PAL.brown });
    ringType(ctx, 'NO FINISH LINE', 300, 800, 190, 0, { size: 70 });
    ringType(ctx, 'JUST DO IT', 300, 800, 190, Math.PI, { size: 70 });
    ctx.save(); ctx.beginPath(); ctx.rect(1300, 760, 520, 260); ctx.clip();
    halftone(ctx, { x: 1300, y: 760, w: 520, h: 260, color: PAL.pink, pitch: 10, ang: 0, r0: 0.55, r1: 0, d0: 1300, d1: 1820 }); ctx.restore();
    barcode(ctx, 700, 860, 300, 120, 7);
    micro(ctx, 'NK-01 / 24FPS / AIR', 700, 1000);
    brackets(ctx, 660, 830, 380, 190);
    cross(ctx, 1100, 900);
    drawShards(ctx, sh, 960, 300, 0.35, { scale: 0.5 });
    speedLines(ctx, 0, 40, 1920, 160, t, { color: PAL.black });
    swoosh(ctx, 960, 900, 420, { fill: PAL.orange });
    grain(ctx, env);
  } };
