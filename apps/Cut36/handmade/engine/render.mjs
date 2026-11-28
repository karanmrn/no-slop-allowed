#!/usr/bin/env node
// Render a film module to video, or to a contact sheet of chosen moments.
//   node handmade/engine/render.mjs <film.mjs> --out film.mp4 [--audio a.wav] [--scale 1] [--from 0] [--to 15]
//   node handmade/engine/render.mjs <film.mjs> --sheet sheet.jpg --times 0.1,0.5,1.2 | --every 0.25 [--from --to] [--cols 6] [--cell 480]
//   node handmade/engine/render.mjs <film.mjs> --still out.png --at 3.2 [--scale 1]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCanvas, registerFonts } from './core.mjs';

const argv = process.argv.slice(2);
const filmPath = argv[0];
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(`--${k}`);
if (!filmPath) { console.error('usage: render.mjs <film.mjs> (--out f.mp4 | --sheet f.jpg | --still f.png) ...'); process.exit(2); }

registerFonts();
const film = (await import(pathToFileURL(path.resolve(filmPath)).href + `?v=${Date.now()}`)).default;
const W = film.width, H = film.height, FPS = Number(opt('fps', film.fps || 60));
const env = { width: W, height: H, fps: FPS, duration: film.duration, quality: 'final' };
if (film.init) await film.init(env);

function drawFrame(ctx, t, scale) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  film.draw(ctx, t, env);
  ctx.restore();
}

if (has('sheet')) {
  const out = opt('sheet');
  const from = Number(opt('from', 0)), to = Number(opt('to', film.duration));
  let times = opt('times') ? opt('times').split(',').map(Number) : null;
  if (!times) { const every = Number(opt('every', 0.25)); times = []; for (let t = from; t < to - 1e-6; t += every) times.push(+t.toFixed(4)); }
  const cols = Number(opt('cols', 6)), cell = Number(opt('cell', 480));
  const s = cell / W, ch = Math.round(H * s), pad = 4, label = has('nolabel') ? 0 : 22;
  const rows = Math.ceil(times.length / cols);
  const sheet = createCanvas(cols * (cell + pad) + pad, rows * (ch + pad + label) + pad);
  const sx = sheet.getContext('2d');
  sx.fillStyle = '#111'; sx.fillRect(0, 0, sheet.width, sheet.height);
  const fc = createCanvas(cell, ch), fx = fc.getContext('2d');
  env.quality = 'preview';
  times.forEach((t, i) => {
    env.frame = Math.round(t * FPS);
    drawFrame(fx, t, s);
    const x = pad + (i % cols) * (cell + pad), y = pad + Math.floor(i / cols) * (ch + pad + label);
    sx.drawImage(fc, x, y);
    if (label) { sx.fillStyle = '#ddd'; sx.font = '15px JBMono'; sx.textBaseline = 'top'; sx.fillText(`${t.toFixed(2)}s`, x + 4, y + ch + 3); }
  });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, await sheet.encode('jpeg', 88));
  console.log(`sheet ${out} ${sheet.width}x${sheet.height} (${times.length} frames)`);
  process.exit(0);
}

if (has('still')) {
  const out = opt('still'); const t = Number(opt('at', 0)); const s = Number(opt('scale', 1));
  const c = createCanvas(Math.round(W * s), Math.round(H * s)); const x = c.getContext('2d');
  env.frame = Math.round(t * FPS);
  drawFrame(x, t, s);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, /\.jpe?g$/i.test(out) ? await c.encode('jpeg', 92) : await c.encode('png'));
  console.log(`still ${out} @${t}s`);
  process.exit(0);
}

// ---- video ----
const out = opt('out', 'out.mp4');
const scale = Number(opt('scale', 1));
const ow = Math.round((W * scale) / 2) * 2, oh = Math.round((H * scale) / 2) * 2;
const from = Number(opt('from', 0)), to = Number(opt('to', film.duration));
const audio = opt('audio');
const crf = opt('crf', '17'), preset = opt('preset', 'medium');
const n0 = Math.round(from * FPS), n1 = Math.round(to * FPS);
const canvas = createCanvas(ow, oh), ctx = canvas.getContext('2d');
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
const args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${ow}x${oh}`, '-r', String(FPS), '-i', '-'];
if (audio) args.push('-ss', String(from), '-i', audio);
args.push('-map', '0:v');
if (audio) args.push('-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-shortest');
args.push('-c:v', 'libx264', '-preset', preset, '-crf', crf, '-maxrate', opt('maxrate', '12M'), '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-t', String((n1 - n0) / FPS), out);
const ff = spawn('nice', ['-n', '8', 'ffmpeg', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
const done = new Promise((res, rej) => ff.on('exit', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exit ${c}`)))));
const t0 = Date.now();
for (let f = n0; f < n1; f++) {
  env.frame = f;
  const t = f / FPS;
  const mb = film.blur ? film.blur(t, env) : 0;
  if (mb > 1) {
    // temporal supersampling over a 180° shutter
    const [acc, ax] = [canvas.__acc || (canvas.__acc = createCanvas(ow, oh)), null];
    const a2 = acc.getContext('2d'); a2.setTransform(1, 0, 0, 1, 0, 0); a2.globalCompositeOperation = 'source-over';
    for (let k = 0; k < mb; k++) {
      drawFrame(ctx, t + ((k / mb) - 0.25) * (0.5 / FPS) * 2, scale);
      a2.globalAlpha = 1 / (k + 1); a2.drawImage(canvas, 0, 0);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(acc, 0, 0);
  } else drawFrame(ctx, t, scale);
  const buf = canvas.data();
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if ((f - n0) % 120 === 0) process.stderr.write(`\r${f - n0}/${n1 - n0} frames  ${(((f - n0 + 1) / ((Date.now() - t0) / 1000)) || 0).toFixed(1)} fps   `);
}
ff.stdin.end();
await done;
console.log(`\nvideo ${out} ${ow}x${oh}@${FPS} ${(n1 - n0) / FPS}s in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
