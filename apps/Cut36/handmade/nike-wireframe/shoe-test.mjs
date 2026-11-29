// turnaround of the finished shoe: t (s) picks the view. Used to judge the model on stills before anything moves.
import { layer, clamp } from '../engine/core.mjs';
import { W, H, camera, ZBuf, Ink, inkLine, occlude, bloomOnto, drawDust } from './wire.mjs';
import { SHOE, soleLines, deform, place } from './shoe.mjs';

const STYLE = { bright: { w: 3.4, lum: 1 }, lace: { w: 3.4, lum: 1 }, mid: { w: 1.8, lum: 0.74 }, mesh: { w: 1.8, lum: 0.46 }, thin: { w: 1.8, lum: 0.62 } };       // as in film.mjs
const VIEWS = [
  { yaw: 0.0, pitch: 0.12 }, { yaw: 0.55, pitch: 0.42 }, { yaw: 1.2, pitch: 0.3 }, { yaw: Math.PI / 2, pitch: 0.2 },
  { yaw: 2.4, pitch: 0.35 }, { yaw: Math.PI, pitch: 0.0 }, { yaw: -2.2, pitch: 0.5 }, { yaw: -0.6, pitch: 0.2 },
  { yaw: 0.3, pitch: 1.2 }, { yaw: 0.2, pitch: -0.25 }, { yaw: 0.35, pitch: 0.3, dist: 560, target: [70, 40, 0] }, { yaw: 0.9, pitch: 0.55, dist: 620, target: [160, 80, 0] },
];
const zb = new ZBuf();
export default { width: W, height: H, fps: 60, duration: VIEWS.length,
  draw(ctx, t) {
    const v = VIEWS[Math.min(VIEWS.length - 1, Math.floor(t + 1e-6))];
    const cam = camera({ target: [148, 55, 0], dist: 1130, cy: 845, ...v });
    const [art, ax] = layer('art', W, H); ax.fillStyle = '#000'; ax.fillRect(0, 0, W, H);
    drawDust(ax, cam);
    const D = {}, T = null;
    const tx = (p) => place(deform(p, D), T);
    zb.clear(); { const sk = SHOE.skin, v = sk.verts.map(tx); for (const g of [sk.upper, sk.wall, sk.faces, sk.tongue]) occlude(zb, cam, v, g); }
    const ink = new Ink(), view = { cam, zb, near: cam.dist - 170, far: cam.dist + 170, farLum: 0.55, ghost: 0, occ: 1 };
    // the finished shoe as the film shows it after the cinch: no construction struts
    for (const l of [...soleLines(1), ...SHOE.upper, ...SHOE.air]) if (l.group !== 'strut') inkLine(ink, { pts: l.pts.map(tx), ...STYLE[l.kind], ghost: l.kind === 'mesh' ? 0.05 : 0 }, view);
    ink.flush(ax);
    const [fin, fx] = layer('final', W, H); bloomOnto(fx, art);
    ctx.drawImage(fin, 0, 0, W, H);
  } };
