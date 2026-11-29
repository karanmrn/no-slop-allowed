// shoe-test.mjs — stills of the hero art: exterior, cutaway, loaded
import { Pix, A } from './pix.mjs';
import { C } from './pal.mjs';
import { drawShoe, drawLeg, SH } from './shoe.mjs';
const pix = new Pix(270, 480);
export default { width: 1080, height: 1920, fps: 60, duration: 4,
  draw(ctx, t, env) {
    pix.clear(C.bg);
    const v = Math.floor(t);
    const cam = (k, sx, sy, wx, wy) => A.chain(A.tr(sx, sy), A.sc(k), A.tr(-wx, -wy));
    if (v === 0) { // wide scale with leg, and 2.4x exterior
      let Mc = cam(1, 60, 190, 0, 0); drawLeg(pix, Mc, [20, -268], [SH.ankle[0], SH.ankle[1]]); drawShoe(pix, Mc, { k: 1 });
      Mc = cam(2.4, 10, 400, 0, 0); drawShoe(pix, Mc, { k: 2.4 });
      Mc = cam(1, 150, 190, 0, 0); drawShoe(pix, A.mul(Mc, A.chain(A.tr(SH.ball[0], 0), A.rot(0.6), A.tr(-SH.ball[0], 0))), { k: 1, cut: 1 });
    }
    if (v === 1) { const Mc = cam(2.4, 10, 300, 0, 0); drawLeg(pix, Mc, [30, -268], [SH.ankle[0], SH.ankle[1]]); drawShoe(pix, Mc, { k: 2.4, cut: 1, tau: 1 }); }
    if (v === 2) { const Mc = cam(3.5, 135, 300, 27, -18); drawLeg(pix, Mc, [30, -268], [SH.ankle[0], SH.ankle[1]]); drawShoe(pix, Mc, { k: 3.5, cut: 1, tau: 2 }); }
    if (v === 3) { const Mc = cam(3.5, 135, 300, 27, -18); drawLeg(pix, Mc, [30, -268 + 4.7], [SH.ankle[0], SH.ankle[1] + 4.7]); drawShoe(pix, Mc, { k: 3.5, cut: 1, c: 1, tau: 3, ghost: 1, press: 1, glow: 1 }); }
    pix.blit(ctx, 4, env.quality === 'preview');
  } };
