// kit-test: the component kit at film scale, to be judged against assets/cut36-launch/*.png
import { E, seg, lerp } from '../engine/core.mjs';
import { T, txt, box, composer, starters, CMP, critNote, verCard, stepRow, segControl, timeline, filmBands, counter, headline, pointer, chip, bigPlay, icon, bubble, MONO } from './ui.mjs';

const W = 1920, H = 1080;
function page1(ctx, t) {
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  const u = 2.4; ctx.save(); ctx.translate(960 - (CMP.w * u) / 2, 400); ctx.scale(u, u);
  txt(ctx, 'What are we cutting?', CMP.w / 2, CMP.h1Y, 28, { weight: 600, ls: -0.02, align: 'center' });
  composer(ctx, { text: t > 0.5 ? 'Launch my bakery like a club opening.' : '', caret: 1, sendOn: t > 0.5 ? 1 : 0 });
  starters(ctx, CMP.w / 2, CMP.chipsY);
  pointer(ctx, 600, 100, 1);
  ctx.restore();
  filmBands(ctx, W, H, 1, { shift: 0, printTop: [{ text: 'CUT36 SAFETY FILM', x: 1856, align: 'right' }], printBottom: [{ text: '07A', x: 1010 }] });
  counter(ctx, 7, 0.05, {});
  headline(ctx, [['It', 0], ['studies', 0], ['an', 0], ['edit', 0], ['that', 0], ['already', 1], ['works.', 1]], 180, 190, 5, 0);
}
function page2(ctx, t) {
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  const u = 2.2; ctx.save(); ctx.translate(120, 80); ctx.scale(u, u);
  stepRow(ctx, 0, 0, t, { roleName: 'CRITIC', text: 'Watching v1 against the reference' });
  stepRow(ctx, 0, 32, t, { roleName: 'CRITIC', text: 'Clear of platform UI', done: 1 });
  critNote(ctx, 0, 76, 380, { tc: '0:07.0', title: 'Caption unreadable.', detail: 'White on a pale door, low contrast.', fix: 'Move it to a clean strip.', shot: 'S6' });
  verCard(ctx, 0, 180, 380, { v: 'v2', note: 'Caption on a clean strip', meta: '0:08 · changed S6' });
  bubble(ctx, 380, 262, 'Launch my bakery like a club opening.');
  segControl(ctx, 0, 330, ['Reference', 'v1', 'v2'], 2);
  chip(ctx, 180, 329, 'Talking head', { on: true }); chip(ctx, 290, 329, 'Product reveal');
  ctx.restore();
  ctx.save(); ctx.translate(1060, 120); ctx.scale(u, u);
  box(ctx, 0, 0, 360, 380, 14, { fill: T.bg1, stroke: T.border });
  segControl(ctx, 10, 8, ['Reference', 'v1', 'v2'], 1.4);
  icon(ctx, 'compare', 318, 22, 16, T.t2); icon(ctx, 'download', 344, 22, 16, T.t2);
  box(ctx, 110, 48, 140, 249, 12, { fill: '#000' }); bigPlay(ctx, 180, 172);
  icon(ctx, 'play', 22, 318, 16, T.t2); txt(ctx, '0:07.0', 40, 322, 12, { family: MONO }); txt(ctx, ' / 0:08.0', 40 + 44, 322, 12, { family: MONO, fill: T.t3 }); icon(ctx, 'volume', 338, 318, 16, T.t2);
  ctx.restore();
  const cols = ['#EFE7D5', '#E40475', '#17B389', '#F2600F', '#EFE7D5', '#0A0A0B'];
  const spans = [[0, 2], [2, 4], [4, 8], [8, 10], [10, 12], [12, 16]];
  ctx.save(); ctx.translate(180, 620); ctx.scale(3.145, 3.145);
  timeline(ctx, 496, { trackH: 70, waveH: 50, grid: 1, playhead: 9.2, filmA: 0.95, kicks: [{ beat: 8, a: 1 }], t,
    clips: spans.map(([a, b], i) => ({ a, b, tag: 'S' + (i + 1), land: i === 5 ? 0.5 : 1, paint: (c, w, h) => { c.fillStyle = cols[i]; c.fillRect(0, 0, w, h); } })),
    range: { a: 1, from: 12, to: 16, grow: 1, label: '2.0s' } });
  ctx.restore();
}
export default { width: W, height: H, fps: 60, duration: 2, draw(ctx, t) { (t < 1 ? page1 : page2)(ctx, t); } };
