#!/usr/bin/env node
// loopcheck.mjs — the last instant of the film must equal the first frame (art pixels compared 1:1)
import { createCanvas, registerFonts } from '../engine/core.mjs';
import film from './film.mjs';
registerFonts();
const W = 270, H = 480; const env = { width: film.width, height: film.height, fps: 60, duration: film.duration, quality: 'final', frame: 0 };
const grab = (t) => { const c = createCanvas(W, H), x = c.getContext('2d'); x.setTransform(0.25, 0, 0, 0.25, 0, 0); film.draw(x, t, env); return x.getImageData(0, 0, W, H).data; };
const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++; return n; };
const a = grab(0), z = grab(film.duration - 1e-6), last = grab(film.duration - 1 / 60), second = grab(1 / 60);
console.log(`art pixels differing: end-of-film vs frame 0 = ${diff(a, z)} of ${W * H}`);
console.log(`for scale: frame 899 vs frame 0 = ${diff(a, last)}, frame 0 vs frame 1 = ${diff(a, second)} (a normal frame step)`);
