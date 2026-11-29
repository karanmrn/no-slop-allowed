// handmade/nike/figures.mjs — the two other views of the runner: a three-quarter bust for close-ups and a
// three-quarter standing / run-at-camera figure. Same cel language as character.mjs.
import { Path2D, clamp, lerp, TAU, E } from '../engine/core.mjs';
import { PAL, halftone, swoosh } from '../engine/gfx.mjs';
import { drawSneaker } from './character.mjs';

const INK = '#17141A';
const C = { hoodie: '#F6F0E2', lining: PAL.pink, pants: '#0B0B0D', seam: '#EDE6D6', skin: PAL.blue, skinShade: '#2A32C2', skinLite: '#5961F2', hair: '#0C0B10', hairLite: '#3C3856', beanie: PAL.orange, beanieShade: '#D24C07', beanieLite: '#FF8A3D', sole: '#FBF8F0' };
const P = (d) => (typeof d === 'string' ? new Path2D(d) : d);
const fillInk = (ctx, d, fill, lw) => { const p = P(d); if (fill) { ctx.fillStyle = fill; ctx.fill(p); } if (lw) { ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(p); } return p; };
const line = (ctx, d, lw, col = INK) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(P(d)); };

/**
 * The head, three-quarter, turned toward +x. Local space: face centre (0,0), chin at +192, beanie top at −340.
 * lw = contour weight in local units; fine = 0..1 how much small detail to draw (low for tiny heads).
 */
export function drawHead(ctx, { look = 0, blink = 0, wind = 0, smirk = 0, lw = 4, fine = 1 } = {}) {
  const w = wind * 12; const il = lw * 0.45; // inner line
  // back hair (bob)
  fillInk(ctx, `M -160 -130 C -190 -40 -186 70 ${-176 + w} 172 C ${-150 + w} 194 ${-100 + w} 194 -78 172 L 120 148 C ${150 + w} 148 ${170 + w} 118 162 60 C 160 -20 150 -100 120 -140 Z`, C.hair, lw * 0.8);
  // neck
  const neck = fillInk(ctx, 'M -62 120 C -58 200 -68 250 -82 300 L 94 300 C 72 250 68 200 76 134 Z', C.skin, lw * 0.8);
  ctx.save(); ctx.clip(neck); ctx.fillStyle = C.skinShade; ctx.fill(P('M -90 120 L 110 124 C 74 190 20 216 -20 214 C -50 212 -70 190 -90 160 Z')); ctx.restore();
  // face: near cheek full, far cheek tight, jaw with a corner, chin forward
  const face = fillInk(ctx, 'M -118 -90 C -124 -20 -118 50 -96 104 L -72 146 C -52 172 -22 190 12 192 C 40 192 62 174 80 140 L 96 104 C 108 70 114 30 114 4 C 114 -26 112 -56 108 -90 Z', C.skin, 0);
  ctx.save(); ctx.clip(face); ctx.fillStyle = C.skinShade;
  ctx.fill(P('M -140 -96 L 130 -96 L 130 -60 C 60 -52 -40 -52 -140 -58 Z'));                 // under the fringe
  ctx.fill(P('M -140 -60 C -112 0 -104 70 -76 130 C -96 118 -124 80 -140 40 Z'));           // down the near cheek
  ctx.fill(P('M -4 152 C 14 160 36 158 52 148 C 40 168 10 170 -4 152 Z'));                    // under the lip
  ctx.restore(); fillInk(ctx, face, null, lw);
  // nose
  line(ctx, 'M 32 -4 C 42 22 52 46 54 64 C 54 74 46 78 36 76', il * 2);
  if (fine > 0.3) fillInk(ctx, 'M 54 64 C 56 74 46 82 32 78 C 42 76 50 72 54 64 Z', C.skinShade, 0);
  // mouth: dark upper lip, lighter lower, a slight pull to one side
  const my = 124, sm = smirk * 6;
  fillInk(ctx, `M -4 ${my} C 8 ${my - 10} 20 ${my - 12} 28 ${my - 7} C 34 ${my - 12} 46 ${my - 10} 64 ${my - 2 - sm} C 46 ${my + 4} 18 ${my + 5} -4 ${my} Z`, '#1C2390', il * 1.2);
  if (fine > 0.3) fillInk(ctx, `M 2 ${my + 2} C 18 ${my + 20} 42 ${my + 18} 58 ${my + 1 - sm} C 42 ${my + 6} 18 ${my + 7} 2 ${my + 2} Z`, C.skinLite, il);
  line(ctx, `M -6 ${my} C 16 ${my + 6} 42 ${my + 5} 66 ${my - 3 - sm}`, il * 1.8);
  // eyes: heavy tapering upper lids that sit low on the iris
  const eye = (cx, cy, wid, hgt, tilt) => {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(tilt);
    const open = 1 - blink; const top = -hgt * open;
    const white = P(`M ${-wid / 2} 2 C ${-wid / 4} ${top} ${wid / 4} ${top} ${wid / 2} -3 C ${wid / 4} ${hgt * 0.6 * open} ${-wid / 4} ${hgt * 0.6 * open} ${-wid / 2} 2 Z`);
    ctx.fillStyle = '#FFFFFF'; ctx.fill(white);
    ctx.save(); ctx.clip(white);
    const ix = look * wid * 0.2;
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(ix, -1, hgt * 0.82, 0, TAU); ctx.fill();
    if (fine > 0.5) { ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(ix - hgt * 0.28, hgt * 0.12, hgt * 0.16, 0, TAU); ctx.fill(); }
    ctx.restore();
    // lid: a filled shape, thin at the nose, thick at the wing, covering the top two fifths of the eye
    const drop = hgt * 0.42 * open;
    ctx.fillStyle = INK; ctx.fill(P(`M ${-wid / 2 - 4} 4 C ${-wid / 4} ${top - 5} ${wid / 4} ${top - 7} ${wid / 2 + 12} -12 L ${wid / 2 + 3} -2 C ${wid / 4} ${top + drop} ${-wid / 4} ${top + drop * 0.8} ${-wid / 2} 3 Z`));
    if (fine > 0.4) { ctx.strokeStyle = INK; ctx.lineWidth = il; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-wid / 2, 3); ctx.bezierCurveTo(-wid / 4, hgt * 0.6 * open, wid / 4, hgt * 0.6 * open, wid / 2, -3); ctx.stroke(); }
    ctx.restore();
  };
  eye(-44, -2, 80, 24, -0.05);
  eye(68, -6, 58, 22, 0.03);
  // brows: slashes tilted toward the nose
  ctx.fillStyle = INK;
  ctx.fill(P('M -96 -52 L -10 -30 L -8 -40 L -92 -66 Z'));
  ctx.fill(P('M 110 -52 L 44 -32 L 42 -42 L 106 -64 Z'));
  // front hair: side locks, then a fringe cut in uneven notches
  fillInk(ctx, `M -150 -120 C -176 -30 -172 80 ${-158 + w} 168 C ${-140 + w} 182 ${-112 + w} 180 ${-100 + w * 0.6} 164 C -106 100 -114 20 -106 -66 Z`, C.hair, lw * 0.8);
  fillInk(ctx, `M 108 -120 C 132 -40 138 40 ${132 + w} 122 C ${122 + w} 136 ${108 + w * 0.6} 132 104 118 C 112 60 112 0 104 -66 Z`, C.hair, lw * 0.8);
  if (fine > 0.3) { // loose strands that take the wind
    for (const [x, y, l, s] of [[-150, 150, 54, -1], [-128, 164, 46, -1], [-108, 162, 38, -1], [126, 118, 44, 1], [112, 128, 36, 1]]) { const a = 0.1 * s + wind * 0.11; ctx.fillStyle = C.hair; ctx.beginPath(); ctx.moveTo(x - 9, y - 6); ctx.quadraticCurveTo(x + Math.sin(a) * l * 0.5 - 6, y + l * 0.6, x + Math.sin(a) * l * 1.6, y + l); ctx.quadraticCurveTo(x + Math.sin(a) * l * 0.5 + 8, y + l * 0.5, x + 9, y - 6); ctx.fill(); }
  }
  fillInk(ctx, 'M -156 -128 L 126 -128 C 124 -104 120 -84 114 -68 L 100 -74 L 92 -58 L 66 -70 L 54 -52 L 26 -66 L 12 -56 L -8 -70 L -24 -50 L -50 -64 L -62 -54 L -84 -68 L -96 -56 L -112 -62 C -136 -72 -150 -96 -156 -128 Z', C.hair, lw * 0.8);
  if (fine > 0.5) for (const d of ['M -146 -20 C -152 40 -146 100 -134 150', 'M -128 -10 C -132 40 -128 90 -120 130', 'M 122 -10 C 128 30 128 70 122 104', 'M -60 -110 L -62 -76', 'M 10 -112 L 10 -78', 'M 70 -110 L 72 -84']) line(ctx, d, il * 1.4, C.hairLite);
  // beanie: a low dome and a folded cuff, knit ribs
  const dome = fillInk(ctx, 'M -170 -150 C -178 -250 -110 -336 -10 -340 C 86 -340 148 -262 138 -150 C 60 -186 -80 -186 -170 -150 Z', C.beanie, lw);
  ctx.save(); ctx.clip(dome); ctx.strokeStyle = C.beanieShade; ctx.lineWidth = il * 2.6; ctx.lineCap = 'round';
  const ribs = fine > 0.4 ? 15 : 8;
  for (let i = 0; i < ribs; i++) { const u = i / (ribs - 1); const x0 = lerp(-164, 132, u); ctx.beginPath(); ctx.moveTo(x0, -150); ctx.quadraticCurveTo(lerp(x0, -12, 0.45), -262, lerp(x0, -12, 0.92), -338); ctx.stroke(); }
  if (fine > 0.5) { ctx.fillStyle = C.beanieLite; ctx.globalAlpha = 0.5; ctx.fill(P('M -40 -336 C 40 -336 100 -290 122 -216 C 80 -282 20 -318 -40 -336 Z')); ctx.globalAlpha = 1; }
  ctx.restore();
  const cuff = fillInk(ctx, 'M -180 -70 C -190 -102 -186 -140 -172 -160 C -90 -200 70 -200 140 -160 C 152 -136 152 -102 142 -74 C 60 -112 -90 -108 -180 -70 Z', C.beanie, lw);
  ctx.save(); ctx.clip(cuff); ctx.strokeStyle = C.beanieShade; ctx.lineWidth = il * 2.6;
  const cr = fine > 0.4 ? 22 : 11;
  for (let i = 0; i < cr; i++) { const x = lerp(-184, 148, i / (cr - 1)); ctx.beginPath(); ctx.moveTo(x, -210); ctx.lineTo(x - 4, -60); ctx.stroke(); }
  ctx.restore(); fillInk(ctx, cuff, null, lw);
  swoosh(ctx, 44, -130, 96, { fill: '#FFFFFF', rot: 0.05 });
}

/**
 * Three-quarter bust for close-ups. Local space: face centre at (0,0); spans about x −470..440, y −340..560.
 */
export function drawBust(ctx, { look = 0, blink = 0, px = 1, wind = 0, smirk = 0 } = {}) {
  const lw = clamp(4.2 / px, 2.6, 9); const pitch = clamp(8 / px, 6, 13);
  // hood behind everything
  const hoodBack = fillInk(ctx, 'M -250 60 C -330 40 -372 140 -330 250 C -300 330 -200 380 -120 360 L 150 330 C 250 330 300 250 280 160 C 268 110 230 80 190 84 Z', C.hoodie, lw);
  ctx.save(); ctx.clip(hoodBack); halftone(ctx, { x: -380, y: 30, w: 700, h: 360, color: PAL.pink, pitch, ang: Math.PI, r0: 0, r1: 0.5, d0: 150, d1: 340, alpha: 0.9 }); ctx.restore(); fillInk(ctx, hoodBack, null, lw);
  drawHead(ctx, { look, blink, wind, smirk, lw, fine: 1 });
  // hoodie front: shoulders, collar with pink lining, strings
  const body = fillInk(ctx, 'M -470 560 C -440 380 -330 300 -190 280 C -150 300 -110 316 -70 320 L 30 330 C 80 322 130 300 170 276 C 300 296 400 380 440 560 Z', C.hoodie, lw);
  ctx.save(); ctx.clip(body);
  halftone(ctx, { x: -480, y: 260, w: 940, h: 320, color: PAL.pink, pitch, ang: Math.PI, r0: 0, r1: 0.5, d0: 150, d1: 420, alpha: 0.9 });
  halftone(ctx, { x: -480, y: 260, w: 940, h: 320, color: PAL.pink, pitch, ang: 0, r0: 0, r1: 0.3, d0: 320, d1: 460, alpha: 0.8 });
  ctx.restore(); fillInk(ctx, body, null, lw);
  fillInk(ctx, 'M -150 246 C -100 300 -40 330 10 334 C 60 330 110 300 150 250 C 100 262 60 290 10 292 C -40 290 -100 264 -150 246 Z', C.lining, lw * 0.7);
  const lapL = fillInk(ctx, 'M -250 90 C -250 190 -200 270 -150 300 C -100 330 -40 344 0 336 C -50 300 -90 250 -100 190 C -140 180 -200 140 -250 90 Z', C.hoodie, lw);
  ctx.save(); ctx.clip(lapL); halftone(ctx, { x: -260, y: 80, w: 270, h: 270, color: PAL.pink, pitch, ang: Math.PI * 0.5, r0: 0, r1: 0.44, d0: 200, d1: 330, alpha: 0.9 }); ctx.restore();
  fillInk(ctx, 'M 190 90 C 200 180 170 260 130 296 C 90 326 40 342 0 336 C 40 304 76 250 84 196 C 120 180 160 140 190 90 Z', C.hoodie, lw);
  line(ctx, 'M -210 150 C -180 210 -150 250 -110 280', lw * 0.45); line(ctx, 'M 160 150 C 150 200 130 240 104 270', lw * 0.45);
  for (const [x, l, s] of [[-52, 170, -1], [58, 150, 1]]) {
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.6; ctx.beginPath(); ctx.arc(x, 330, 9, 0, TAU); ctx.fill(); ctx.stroke();
    const ex = x + s * 10 + wind * 26, ey = 330 + l; const d = `M ${x} 334 C ${x + s * 4} ${330 + l * 0.5} ${ex - s * 6} ${ey - 40} ${ex} ${ey}`;
    line(ctx, d, lw * 1.2); line(ctx, d, lw * 0.45, C.hoodie);
    fillInk(ctx, `M ${ex - 6} ${ey - 2} L ${ex + 6} ${ey - 2} L ${ex + 5} ${ey + 24} L ${ex - 5} ${ey + 24} Z`, INK, 0);
  }
  swoosh(ctx, 250, 470, 150, { fill: INK, rot: -0.08 });
}

/** front-view shoe, toe to camera; origin at the sole centre on the ground; lw in local units */
function frontShoe(ctx, lw, tint) {
  if (tint) { ctx.fillStyle = tint; ctx.fill(P('M -58 0 C -64 -40 -50 -92 0 -96 C 50 -92 64 -40 58 0 Z')); return; }
  fillInk(ctx, 'M -58 -8 C -66 -44 -52 -92 0 -98 C 52 -92 66 -44 58 -8 Z', PAL.orange, lw);
  fillInk(ctx, 'M -61 -12 C -62 -30 -44 -40 0 -40 C 44 -40 62 -30 61 -12 Z', '#0B0B0D', lw * 0.7);
  fillInk(ctx, 'M -22 -96 C -22 -72 -14 -60 0 -60 C 14 -60 22 -72 22 -96 C 10 -104 -10 -104 -22 -96 Z', C.sole, lw * 0.6);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) { const y = -70 - i * 9; ctx.lineWidth = 7.5; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(-16 + i * 2, y); ctx.lineTo(16 - i * 2, y); ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#FFFFFF'; ctx.beginPath(); ctx.moveTo(-16 + i * 2, y); ctx.lineTo(16 - i * 2, y); ctx.stroke(); }
  fillInk(ctx, 'M -64 -20 C -67 -4 -60 5 -48 5 L 48 5 C 60 5 67 -4 64 -20 C 40 -8 -40 -8 -64 -20 Z', C.sole, lw);
  ctx.fillStyle = '#0B0B0D'; ctx.fillRect(-50, 0, 100, 5);
}
/** the sole of a shoe coming at the lens: origin at its centre; long axis vertical, toe up */
export function drawSole(ctx, lw = 4) {
  const out = fillInk(ctx, 'M -6 -210 C 60 -212 96 -160 92 -90 C 88 -40 70 -10 72 40 C 76 100 84 150 60 190 C 40 216 -30 218 -52 192 C -78 156 -70 100 -64 40 C -60 -10 -84 -50 -86 -100 C -88 -164 -60 -208 -6 -210 Z', '#0B0B0D', lw);
  ctx.save(); ctx.clip(out);
  ctx.fillStyle = C.sole; ctx.fill(P('M -4 -196 C 50 -198 80 -156 78 -94 C 76 -50 56 -14 58 40 C 60 96 70 146 50 178 C 34 198 -26 200 -42 178 C -62 148 -56 98 -50 40 C -46 -12 -70 -52 -72 -100 C -74 -156 -50 -194 -4 -196 Z'));
  ctx.fillStyle = PAL.orange; for (let i = 0; i < 9; i++) { const y = -176 + i * 30; ctx.save(); ctx.translate(0, y); ctx.rotate(i % 2 ? 0.16 : -0.16); ctx.fillRect(-110, -7, 220, 13); ctx.restore(); }  // waffle bars
  ctx.fillStyle = PAL.pink; ctx.beginPath(); ctx.ellipse(4, 118, 34, 46, 0, 0, TAU); ctx.fill();                                               // the air window, seen from below
  ctx.restore(); fillInk(ctx, out, null, lw);
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.6; ctx.beginPath(); ctx.ellipse(4, 118, 34, 46, 0, 0, TAU); ctx.stroke();
  swoosh(ctx, 0, -60, 120, { fill: '#0B0B0D', rot: -1.2 });
}

/**
 * Three-quarter figure, weight on one leg, far hand in the pouch. Character space as in character.mjs
 * (origin on the ground between the feet, about 1030 units tall). run: null for standing, or a phase 0..1 for
 * a run at the camera (lead knee up at hip height, lead foot large). wind ripples hem, strings and hair.
 */
export function drawFront(ctx, { px = 0.6, run = null, sway = 0, wind = 0, look = 0, tint = null } = {}) {
  const lw = clamp(3.3 / px, 2.6, 6.5);
  const running = run != null; const s1 = running ? Math.sin(TAU * run) : 0; const lead = s1 >= 0 ? 1 : -1; const amt = Math.abs(s1);
  const bob = running ? -34 - 22 * amt : 0; const lean = sway * 12;
  const F = (d, fill, w = lw) => { if (tint) { ctx.fillStyle = tint; ctx.fill(P(d)); return null; } return fillInk(ctx, d, fill, w); };
  const tubeD = (a, b, c, w0, w1, w2) => `M ${a[0] - w0} ${a[1]} L ${a[0] + w0} ${a[1]} C ${b[0] + w1} ${b[1] - 60} ${b[0] + w1} ${b[1] + 40} ${c[0] + w2} ${c[1]} L ${c[0] - w2} ${c[1]} C ${b[0] - w1} ${b[1] + 40} ${b[0] - w1} ${b[1] - 60} ${a[0] - w0} ${a[1]} Z`;
  const hipY = -546 + bob;
  // ---------- legs
  if (!running) {
    // weight leg (viewer's left) plumb; free leg (viewer's right) a little out, knee soft, foot turned
    const wHip = [-44 + lean, hipY], wFoot = [-58, 0], fHip = [50 + lean, hipY], fKnee = [78, -280], fFoot = [104, 0];
    ctx.save(); ctx.translate(fFoot[0] + 22, -56); ctx.scale(0.78, 1); if (tint) { ctx.fillStyle = tint; ctx.fill(P('M-76 19 L22 -69 L135 31 L102 56 L-74 56 Z')); } else drawSneaker(ctx, { lw: lw / 0.85, detail: px > 0.5 ? 0.7 : 0.3 }); ctx.restore();
    F(tubeD(fHip, fKnee, [fFoot[0] + wind * 8, -58], 64, 62, 72), C.pants, lw * 0.6);
    ctx.save(); ctx.translate(wFoot[0], 0); ctx.rotate(-0.06); frontShoe(ctx, lw, tint); ctx.restore();
    F(tubeD(wHip, [-52, -280], [wFoot[0] + wind * 6, -66], 64, 60, 70), C.pants, lw * 0.6);
    if (!tint) { ctx.strokeStyle = C.seam; ctx.lineWidth = lw * 0.7; ctx.lineCap = 'round'; for (const [a, b, c] of [[[-78 + lean, hipY + 80], [-88, -280], [-100 + wind * 6, -58]], [[84 + lean, hipY + 80], [112, -280], [146 + wind * 8, -54]]]) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(b[0], b[1], c[0], c[1]); ctx.stroke(); } }
  } else {
    // mid-stride toward the lens: the lead leg is long, low and large; the trail leg is short, high and small behind it
    const t = -lead; const tFoot = [t * 52, -40 - 150 * amt];
    ctx.save(); ctx.translate(tFoot[0], tFoot[1] + 6); const ts = lerp(1, 0.74, amt); ctx.scale(ts, ts * 0.86); frontShoe(ctx, lw / ts, tint); ctx.restore();
    F(tubeD([t * 50, hipY], [t * 60, -300 - 30 * amt], [tFoot[0], tFoot[1] - 62 * ts], 62, 58, 54 * ts + 8), C.pants, lw * 0.6);
    const lFoot = [lead * 64, -10 - 26 * (1 - amt)]; const big = lerp(1, 1.36, amt);
    ctx.save(); ctx.translate(lFoot[0], lFoot[1] + 6); ctx.rotate(lead * 0.07 * amt); ctx.scale(big, big); frontShoe(ctx, lw / big, tint); ctx.restore();
    F(tubeD([lead * 50, hipY], [lead * (62 + 16 * amt), -310 - 26 * amt], [lFoot[0], lFoot[1] - 64 * big], 64, 66 + 8 * amt, 66 * big), C.pants, lw * 0.6);
    if (!tint) { ctx.strokeStyle = C.seam; ctx.lineWidth = lw * 0.7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(lead * 84, hipY + 80); ctx.quadraticCurveTo(lead * (100 + 16 * amt), -310, lFoot[0] + lead * 44 * big, lFoot[1] - 70 * big); ctx.stroke(); }
  }
  // ---------- body (shoulders turned: near side wide, far side tight)
  ctx.save(); ctx.translate(lean, bob); if (running) { ctx.translate(0, hipY - bob); ctx.scale(1, 0.94); ctx.translate(0, -(hipY - bob)); }
  const hw = wind * 12; const hem = hipY - bob + 78;   // hem a hand below the hips
  const top = hem - 400;
  const bodyD = `M -172 ${top + 22} C -110 ${top - 12} 70 ${top - 14} 140 ${top + 14} C 178 ${top + 120} 188 ${top + 250} ${176 + hw} ${hem - 20} C 100 ${hem + 6} -110 ${hem + 10} ${-196 + hw} ${hem - 10} C -208 ${top + 250} -204 ${top + 120} -172 ${top + 22} Z`;
  const ribD = `M ${-198 + hw} ${hem - 16} C -110 ${hem + 6} 100 ${hem + 2} ${178 + hw} ${hem - 26} L ${176 + hw} ${hem + 12} C 100 ${hem + 40} -110 ${hem + 44} ${-196 + hw} ${hem + 22} Z`;
  // near arm (viewer's left) hangs; drawn before the body so the body overlaps its inner edge
  const sw = running ? s1 : 0;
  const armTube = (S, E, W, wd, hand = true) => {
    const cx = 2 * E[0] - (S[0] + W[0]) / 2, cy = 2 * E[1] - (S[1] + W[1]) / 2; const d = P(`M ${S[0]} ${S[1]} Q ${cx} ${cy} ${W[0]} ${W[1]}`);
    const dir = [W[0] - cx, W[1] - cy]; const dl = Math.hypot(dir[0], dir[1]) || 1; const ux = dir[0] / dl, uy = dir[1] / dl;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (tint) { ctx.strokeStyle = tint; ctx.lineWidth = wd; ctx.stroke(d); return; }
    if (hand) { ctx.save(); ctx.translate(W[0] + ux * 30, W[1] + uy * 30); ctx.rotate(Math.atan2(uy, ux) - Math.PI / 2); fillInk(ctx, 'M -27 -22 C -33 14 -20 38 2 36 C 24 34 33 12 27 -22 Z', C.skin, lw * 0.8); ctx.restore(); }
    ctx.strokeStyle = INK; ctx.lineWidth = wd + lw * 2; ctx.stroke(d);
    ctx.strokeStyle = C.hoodie; ctx.lineWidth = wd; ctx.stroke(d);
    // cuff seam
    ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.7; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(W[0] - ux * 14 - uy * wd * 0.5, W[1] - uy * 14 + ux * wd * 0.5); ctx.lineTo(W[0] - ux * 14 + uy * wd * 0.5, W[1] - uy * 14 - ux * wd * 0.5); ctx.stroke();
  };
  const pump = (side, a) => { const k = (a + 1) / 2; const S = [side < 0 ? -150 : 132, top + 44]; const E = [side * lerp(206, 192, k), top + lerp(206, 196, k)]; const W = [side * lerp(196, 118, k), top + lerp(330, 96, k)]; return [S, E, W]; };
  const nearArm = () => {
    if (running) { armTube(...pump(-1, sw), 92); return; }
    const sx0 = -166, sy0 = top + 40; const ex = -198 - Math.abs(sw) * 10, ey = top + 200 + sw * 30; const hx = running ? -180 + sw * 40 : -196 + wind * 6, hy = running ? top + 250 + sw * 130 : hem + 4;
    const d = `M ${sx0 + 56} ${sy0 - 26} C ${sx0 - 30} ${sy0 - 28} ${ex - 48} ${ey - 60} ${ex - 42} ${ey} C ${ex - 44} ${(ey + hy) / 2} ${hx - 44} ${hy - 60} ${hx - 40} ${hy - 10} L ${hx + 40} ${hy - 6} C ${hx + 46} ${hy - 80} ${ex + 50} ${ey + 40} ${sx0 + 70} ${sy0 + 110} Z`;
    if (tint) { ctx.fillStyle = tint; ctx.fill(P(d)); ctx.beginPath(); ctx.ellipse(hx, hy + 24, 30, 34, 0, 0, TAU); ctx.fill(); return; }
    fillInk(ctx, `M ${hx - 28} ${hy} C ${hx - 34} ${hy + 36} ${hx - 20} ${hy + 60} ${hx + 2} ${hy + 58} C ${hx + 24} ${hy + 56} ${hx + 34} ${hy + 32} ${hx + 28} ${hy} Z`, C.skin, lw * 0.8);
    const p = fillInk(ctx, d, C.hoodie, 0);
    ctx.save(); ctx.clip(p); halftone(ctx, { x: sx0 - 150, y: sy0 - 60, w: 300, h: 480, color: PAL.pink, pitch: 8, ang: Math.PI, r0: 0, r1: 0.5, d0: -sx0 - 30, d1: -sx0 + 90, alpha: 0.9 }); ctx.restore(); fillInk(ctx, p, null, lw);
    fillInk(ctx, `M ${hx - 42} ${hy - 26} L ${hx + 42} ${hy - 30} L ${hx + 38} ${hy + 6} L ${hx - 38} ${hy + 10} Z`, C.hoodie, lw * 0.8);
  };
  nearArm();
  if (tint) { ctx.fillStyle = tint; ctx.fill(P(bodyD)); ctx.fill(P(ribD)); }
  else {
    const body = fillInk(ctx, bodyD, C.hoodie, 0);
    ctx.save(); ctx.clip(body);
    halftone(ctx, { x: -260, y: top - 40, w: 520, h: 480, color: PAL.pink, pitch: 8, ang: Math.PI, r0: 0, r1: 0.46, d0: 110, d1: 214, alpha: 0.9 });
    halftone(ctx, { x: -260, y: hem - 110, w: 520, h: 140, color: PAL.pink, pitch: 8, ang: Math.PI / 2, r0: 0, r1: 0.3, d0: hem - 70, d1: hem + 4, alpha: 0.8 });
    ctx.restore(); fillInk(ctx, body, null, lw); fillInk(ctx, ribD, C.hoodie, lw);
    // pouch, set toward the far side; a fold from each armpit
    line(ctx, `M -108 ${hem - 16} C -108 ${hem - 100} -72 ${hem - 150} -28 ${hem - 156} L 84 ${hem - 160} C 122 ${hem - 150} 146 ${hem - 104} ${150 + hw} ${hem - 30}`, lw * 0.5);
    line(ctx, `M -126 ${top + 60} C -100 ${top + 110} -98 ${top + 170} -118 ${top + 220}`, lw * 0.5); line(ctx, `M 108 ${top + 56} C 92 ${top + 100} 90 ${top + 150} 100 ${top + 196}`, lw * 0.5);
    for (const [x, l] of [[-2, 150], [56, 130]]) { const ex = x + wind * 16; line(ctx, `M ${x} ${top + 6} C ${x} ${top + 6 + l * 0.6} ${ex} ${top + 6 + l * 0.8} ${ex} ${top + 6 + l}`, lw * 0.6); ctx.fillStyle = INK; ctx.fillRect(ex - 4, top + 6 + l, 8, 18); }
    swoosh(ctx, 104, top + 126, 96, { fill: INK, rot: -0.06 });
  }
  // far arm (viewer's right): elbow out, forearm into the pouch; when running it pumps
  if (running) armTube(...pump(1, -sw), 90);
  else { armTube([134, top + 50], [190, top + 214], [104, hem - 112], 88, false); if (!tint) line(ctx, `M 60 ${hem - 150} C 84 ${hem - 164} 118 ${hem - 160} 142 ${hem - 132}`, lw * 0.9); }
  // ---------- hood roll + head
  const neckY = top + 10;
  if (tint) { ctx.fillStyle = tint; ctx.fill(P(`M -120 ${neckY + 16} C -124 ${neckY - 50} 100 ${neckY - 56} 104 ${neckY + 10} L 70 ${neckY + 50} L -90 ${neckY + 54} Z`)); ctx.beginPath(); ctx.ellipse(-2, neckY - 96, 60, 84, 0, 0, TAU); ctx.fill(); ctx.restore(); return; }
  const collar = fillInk(ctx, `M -122 ${neckY + 14} C -140 ${neckY - 38} -96 ${neckY - 62} -52 ${neckY - 42} L 44 ${neckY - 46} C 86 ${neckY - 66} 124 ${neckY - 40} 106 ${neckY + 8} C 80 ${neckY + 40} 36 ${neckY + 56} -10 ${neckY + 58} C -56 ${neckY + 58} -98 ${neckY + 44} -122 ${neckY + 14} Z`, C.hoodie, lw);
  ctx.save(); ctx.clip(collar); halftone(ctx, { x: -150, y: neckY - 80, w: 300, h: 160, color: PAL.pink, pitch: 8, ang: Math.PI, r0: 0, r1: 0.5, d0: 50, d1: 136, alpha: 0.9 }); ctx.restore();
  fillInk(ctx, `M -70 ${neckY + 2} C -44 ${neckY + 34} 36 ${neckY + 32} 62 ${neckY - 2} C 36 ${neckY + 14} -44 ${neckY + 16} -70 ${neckY + 2} Z`, C.lining, lw * 0.6);
  const hs = running ? 0.335 : 0.31; const hy = neckY - (running ? 78 : 88);
  fillInk(ctx, `M -26 ${hy + 40} L -30 ${neckY + 12} C -8 ${neckY + 22} 12 ${neckY + 22} 30 ${neckY + 10} L 26 ${hy + 40} Z`, C.skin, lw * 0.7);
  ctx.save(); ctx.translate(-2, hy); ctx.rotate(sway * 0.03); ctx.scale(hs, hs); drawHead(ctx, { look, wind, lw: lw / hs, fine: px * hs > 0.19 ? 0.45 : 0.2, smirk: 0.5 }); ctx.restore();
  ctx.restore();
}
