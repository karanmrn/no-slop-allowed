#!/usr/bin/env node
// compare.mjs — side-by-side sheet: reference frames above, this film's matched frames below.
//   flock .tools/heavy.lock node handmade/nike-air-explainer/compare.mjs out.jpg ref1.png:t1 ref2.png:t2 ...
// Reference stills are extracted beforehand with ffmpeg; this only draws.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, registerFonts } from '../engine/core.mjs';
import film from './film.mjs';

registerFonts();
const [out, ...pairs] = process.argv.slice(2);
const cell = 360, ch = Math.round((cell * 1920) / 1080), pad = 6, label = 20;
const sheet = createCanvas(pairs.length * (cell + pad) + pad, 2 * (ch + pad + label) + pad); const sx = sheet.getContext('2d');
sx.fillStyle = '#111'; sx.fillRect(0, 0, sheet.width, sheet.height); sx.font = '14px JBMono'; sx.textBaseline = 'top';
const fc = createCanvas(film.width, film.height), fx = fc.getContext('2d'); const env = { width: film.width, height: film.height, fps: 60, duration: film.duration, quality: 'final' };
for (let i = 0; i < pairs.length; i++) {
  const [ref, ts] = pairs[i].split(':'); const t = Number(ts); const x = pad + i * (cell + pad);
  const img = await loadImage(ref); sx.imageSmoothingEnabled = true; sx.imageSmoothingQuality = 'high'; sx.drawImage(img, x, pad, cell, ch);
  sx.fillStyle = '#ddd'; sx.fillText('reference  ' + path.basename(ref), x + 2, pad + ch + 2);
  env.frame = Math.round(t * 60); fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, film.width, film.height); film.draw(fx, t, env);
  sx.drawImage(fc, x, pad + ch + label + pad, cell, ch); sx.fillStyle = '#ddd'; sx.fillText(`this film  ${t.toFixed(2)}s`, x + 2, pad + 2 * ch + label + pad + 2);
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, await sheet.encode('jpeg', 90)); console.log('compare', out, sheet.width + 'x' + sheet.height);
