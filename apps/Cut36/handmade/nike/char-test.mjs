import { E, seg, TAU } from '../engine/core.mjs';
import { PAL, bg, grain, micro } from '../engine/gfx.mjs';
import { drawSide, walkPose, runPose, POSES, drawSneaker } from './character.mjs';
// t = 0: walk cycle 8 phases; t = 1: named poses; t = 2: run cycle; t = 3: close-ups
export default { width: 1920, height: 1080, fps: 60, duration: 4,
  draw(ctx, t, env) {
    bg(ctx, env, PAL.cream);
    const put = (pose, x, y, s, o = {}) => { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); drawSide(ctx, pose, { px: s, ...o }); ctx.restore(); ctx.fillStyle = '#0003'; ctx.fillRect(x - 120, y, 240, 2); };
    const page = Math.floor(t + 1e-6);
    if (page === 0) for (let i = 0; i < 8; i++) put(walkPose(i / 8), 150 + (i % 4) * 520, 520 + Math.floor(i / 4) * 530, 0.5);
    if (page === 1) Object.keys(POSES).forEach((k, i) => { put(POSES[k], 200 + (i % 3) * 620, 520 + Math.floor(i / 3) * 530, 0.5); micro(ctx, k, 80 + (i % 3) * 620, 40 + Math.floor(i / 3) * 530, { size: 22 }); });
    if (page === 2) for (let i = 0; i < 8; i++) put(runPose(i / 8), 180 + (i % 4) * 500, 520 + Math.floor(i / 4) * 530, 0.5);
    if (page === 3) { put(walkPose(0.07), 420, 1010, 1.0); ctx.save(); ctx.translate(1250, 620); ctx.scale(3.4, 3.4); drawSneaker(ctx, { lw: 2.2 }); ctx.restore(); }
  } };
