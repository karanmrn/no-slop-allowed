// calibration sheet: reference glyphs on a 0..100 grid (to place brush-stroke skeletons)
import { createCanvas, registerFonts } from '../../engine/core.mjs';
import fs from 'node:fs';
registerFonts();
const chars = process.argv[3] || '走風勝利', fam = process.argv[4] || 'Noto Serif CJK JP', S = 900;
const c = createCanvas(S * 2 + 60, S * 2 + 60), x = c.getContext('2d');
x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
[...chars].forEach((ch, n) => {
  const ox = 20 + (n % 2) * (S + 20), oy = 20 + Math.floor(n / 2) * (S + 20);
  x.save(); x.translate(ox, oy);
  x.fillStyle = '#b9c6d8'; x.font = `900 ${S}px "${fam}"`; x.textBaseline = 'alphabetic';
  // em box: place so that the ideographic box maps to 0..100 (ascent 0.88 em)
  x.fillText(ch, 0, S * 0.88);
  x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 1; x.fillStyle = '#000'; x.font = '18px sans-serif';
  for (let i = 0; i <= 10; i++) { const p = (i / 10) * S; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, S); x.moveTo(0, p); x.lineTo(S, p); x.stroke(); x.fillText(String(i * 10), p + 3, 16); x.fillText(String(i * 10), 3, p - 3); }
  x.restore();
});
fs.writeFileSync(process.argv[2], await c.encode('jpeg', 85));
