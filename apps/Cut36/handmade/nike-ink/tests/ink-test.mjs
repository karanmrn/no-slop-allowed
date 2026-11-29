// stills that prove the ink engine. t selects the page.
import { layer, TAU, rng } from '../../engine/core.mjs';
import { grain } from '../../engine/gfx.mjs';
import { W, H, INK, drawPaper, tooth, brush, PROF, blotPath, blot, makeSpatter, drawSpatter } from '../ink.mjs';

const SP = makeSpatter(70, 5, { dMin: 190, dMax: 520 });
function page0(ctx, env) {
  drawPaper(ctx, 0);
  const [ic, ix] = layer('ink', W, H);
  // blot + spatter
  blot(ix, blotPath(430, 330, 190, { seed: 3 }), { mottle: 0.5 });
  drawSpatter(ix, SP, 430, 330, 1);
  // strokes: wet, half dry, very dry, with hairs
  brush(ix, [[820, 150], [1100, 120], [1400, 170], [1760, 110]], { w: 64, seed: 2, dry: 0.0 });
  brush(ix, [[820, 300], [1100, 270], [1400, 320], [1760, 250]], { w: 64, seed: 3, dry: 0.55, dryFrom: 0.3, hairs: 5, prof: PROF.drag });
  brush(ix, [[820, 450], [1100, 420], [1400, 470], [1760, 400]], { w: 64, seed: 4, dry: 0.85, dryFrom: 0.12, hairs: 7, prof: PROF.drag });
  brush(ix, [[820, 600], [1000, 560], [1200, 640], [1500, 560], [1760, 600]], { w: 26, seed: 5, prof: PROF.taper, dry: 0.5, dryFrom: 0.5, hairs: 4 });
  brush(ix, [[820, 700], [1100, 690], [1400, 700]], { w: 44, seed: 6, prof: PROF.bone });
  brush(ix, [[1480, 660], [1560, 720], [1700, 760], [1790, 765]], { w: 54, seed: 7, prof: PROF.na });
  brush(ix, [[1500, 820], [1420, 900], [1330, 960]], { w: 40, seed: 8, prof: PROF.taper });
  brush(ix, [[1640, 850], [1660, 880], [1668, 912]], { w: 40, seed: 9, prof: PROF.dot });
  // limb-like strokes, grey wash and vermilion
  brush(ix, [[140, 700], [260, 760], [330, 880], [300, 1000]], { w: 50, seed: 11, prof: PROF.taper, dry: 0.4, dryFrom: 0.6, hairs: 3 });
  brush(ix, [[400, 700], [470, 800], [600, 830], [690, 960]], { w: 44, seed: 12, prof: PROF.taper, color: INK.wash, alpha: 0.8, wet: 0.5, edge: INK.sumiSoft });
  brush(ix, [[820, 860], [960, 800], [1100, 880], [1240, 820]], { w: 22, seed: 13, prof: PROF.leaf, color: INK.verm, dry: 0.4, dryFrom: 0.5, hairs: 3 });
  tooth(ix, 0.6);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(ic, 0, 0); ctx.restore();
}
export default { width: W, height: H, fps: 60, duration: 4, draw(ctx, t, env) { page0(ctx, env); grain(ctx, env, { amount: 0.045, tooth: 0.03 }); } };
