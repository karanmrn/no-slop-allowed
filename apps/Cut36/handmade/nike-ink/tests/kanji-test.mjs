// kanji proof: brush-built (top) vs typeset glyph revealed along strokes (bottom); t = write-on progress page
import { layer } from '../../engine/core.mjs';
import { grain } from '../../engine/gfx.mjs';
import { W, H, INK, drawPaper, tooth } from '../ink.mjs';
import { kanjiBrush, kanjiGlyph, caps } from '../kanji.mjs';
function page(ctx, t) {
  const p = t < 1 ? 1 : t < 2 ? 0.35 : 0.7;
  drawPaper(ctx, 0);
  const [ic, ix] = layer('ink', W, H);
  [...'走風勝利'].forEach((ch, i) => { kanjiBrush(ix, ch, 60 + i * 470, 40, 420, p, { seed: i + 1 }); kanjiGlyph(ix, ch, 60 + i * 470, 540, 420, p, { color: INK.sumi }); });
  if (t >= 3) { ix.clearRect(0, 0, W, H); [...'走風勝利'].forEach((ch, i) => { ix.save(); ix.globalAlpha = 0.35; ix.font = '900 420px "Noto Serif CJK JP"'; ix.fillStyle = '#39f'; ix.fillText(ch, 60 + i * 470, 40 + 420 * 0.88); ix.restore(); kanjiBrush(ix, ch, 60 + i * 470, 40, 420, 1, { seed: i + 1, color: 'rgba(200,0,0,0.7)', dry: 0 }); }); }
  tooth(ix, 0.5);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.filter = 'blur(2.5px)'; ctx.globalAlpha = 0.45; ctx.drawImage(ic, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.drawImage(ic, 0, 0); ctx.restore();
  caps(ctx, 'RUN', 270, 520, { color: INK.capRed, size: 34 }); caps(ctx, 'WIND', 740, 520, { color: INK.capRed, size: 34 }); caps(ctx, 'VICTORY', 1210, 520, { color: INK.capRed, size: 34 });
}
export default { width: W, height: H, fps: 60, duration: 4, draw(ctx, t, env) { page(ctx, t); grain(ctx, env, { amount: 0.045, tooth: 0.03 }); } };
