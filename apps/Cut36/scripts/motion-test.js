// Render one motion template and tile sample frames into a contact sheet for a visual check.
//   node scripts/motion-test.js <template> [style] [duration] ['{"json":"props"}'] [--alpha]
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { renderMotion, closeMotionBrowser } from '../engines/motion/index.js';

const [template = 'kinetic-title', style = 'noir', dur = '2.4', propsJson = '{}'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const alpha = process.argv.includes('--alpha');
const out = path.resolve('.tools/tmp/motion');
fs.mkdirSync(out, { recursive: true });
const name = `${template}-${style}${alpha ? '-alpha' : ''}`;
const outFile = path.join(out, `${name}.mp4`);
const r = await renderMotion({ template, props: JSON.parse(propsJson), style }, { width: 720, height: 1280, fps: 30, duration: Number(dur), outFile, alpha });
await closeMotionBrowser();
const sheet = path.join(out, `contact-${name}.jpg`);
const n = 5;
if (alpha) {
  const every = Math.max(1, Math.floor(r.frames / n));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(r.framesDir, '%05d.png'), '-vf', `select='not(mod(n\\,${every}))',scale=288:512,tile=${n}x1:color=0x333333`, '-frames:v', '1', sheet]);
} else {
  const every = Math.max(1, Math.floor(r.frames / n));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', outFile, '-vf', `select='not(mod(n\\,${every}))',scale=288:512,tile=${n}x1`, '-frames:v', '1', sheet]);
}
console.log(JSON.stringify({ file: r.file, framesDir: r.framesDir, frames: r.frames, renderMs: r.renderMs, msPerFrame: r.msPerFrame, lint: r.lint, pageErrors: r.pageErrors, sheet }, null, 1));
