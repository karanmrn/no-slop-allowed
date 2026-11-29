// ui-test.mjs — still of the HUD kit alone, for comparison with the reference crop
import { Pix } from './pix.mjs';
import { C } from './pal.mjs';
import { speedChip, barMeter, counter, credit, plaque, subchip, label, meterPanel, ringPulse, impactWord, x2tag } from './ui.mjs';
const pix = new Pix(270, 480);
export default { width: 1080, height: 1920, fps: 60, duration: 4,
  draw(ctx, t, env) {
    pix.clear(C.bg);
    const v = Math.floor(t);
    if (v === 0) { speedChip(pix, 'REAL SPEED', 'real'); barMeter(pix, 11); counter(pix, 15); credit(pix);
      const b = plaque(pix, [[['HOW DOES', 'ink']], [['AIR', 'red'], ['WORK?', 'ink']]]); subchip(pix, 'NIKE AIR, IN SLOW MOTION', b, { kind: 'red' });
      label(pix, 'AIR UNIT', 150, 220, [120, 290], {}); label(pix, 'GAS', 30, 330, [90, 300], { tab: C.tabBlue }); label(pix, 'MIDSOLE', 160, 340, [140, 320], { tab: C.tabYellow });
      meterPanel(pix, 'LOAD', 20, 250, 3, 6, [60, 290]); ringPulse(pix, 135, 400, 0.5, 60); impactWord(pix, ['REAL', 'SPEED'], 30, 420); x2tag(pix, 200, 420); }
    if (v === 1) { speedChip(pix, '64x SLOWER', 'slow'); barMeter(pix, 5); counter(pix, 0); credit(pix); const b = plaque(pix, [[['WHAT TAKES THE HIT?', 'ink']]], { num: 2 }); subchip(pix, 'THE AIR UNIT COMPRESSES', b);
      label(pix, 'GAS PRESSURE', 120, 220, [120, 290], {}); label(pix, 'ORIGINAL SHAPE', 100, 330, [90, 300], { tab: C.tabBlue }); label(pix, 'LOAD', 30, 380, [20, 370], { tab: C.tabRed }); const b2 = plaque(pix, [[['JUST DO IT.', 'ink']]], { y: 420 }); }
    if (v === 2) { speedChip(pix, 'x2 FASTER!', 'fast'); barMeter(pix, 6); counter(pix, 1); credit(pix); const b = plaque(pix, [[['WHAT PUSHES BACK?', 'ink']]], { num: 3 }); subchip(pix, 'IT SPRINGS BACK TO SHAPE', b);
      const b3 = plaque(pix, [[['STEP AFTER STEP', 'ink']]], { y: 200 }); subchip(pix, 'IT DOES NOT PACK DOWN', b3); const b4 = plaque(pix, [[['WHAT IS INSIDE?', 'ink']]], { y: 260, num: 1 }); subchip(pix, 'A BAG OF PRESSURISED GAS', b4); const b5 = plaque(pix, [[['THEN WHAT?', 'ink']]], { y: 320, num: 4 }); subchip(pix, 'THE GAS INSIDE', b5); plaque(pix, [[['ALL TOGETHER', 'ink']]], { y: 380 }); plaque(pix, [[['TOO FAST TO SEE', 'ink']]], { y: 430 }); }
    if (v === 3) { speedChip(pix, 'SLOWING...', 'slow', 1); barMeter(pix, 8); counter(pix, 20); credit(pix); plaque(pix, [[['TOO FAST TO SEE', 'ink']]], { flash: true }); }
    pix.blit(ctx, 4, env.quality === 'preview');
  } };
