// Renders every Blender template (1.2 s, 24 fps, 720x1280, draft) in ONE Blender process via renderBlenderBatch
// and tiles 4 frames per template into .tools/tmp/blender/contact-<id>.jpg.
//   node engines/blender/test.js [templateId ...] [--props '{"material":"gold"}'] [--tag name] [--final] [--duration 1.2]
// On a shared machine:  flock .tools/heavy.lock nice -n 10 env CUT36_NO_LOCK=1 node engines/blender/test.js
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBlenderBatch, blenderInfo, BLENDER_TEMPLATES } from './index.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(REPO, '.tools', 'tmp', 'blender');
mkdirSync(OUT, { recursive: true });

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : null; };
const flag = (name) => { const i = argv.indexOf(name); if (i >= 0) argv.splice(i, 1); return i >= 0; };
const props = JSON.parse(opt('--props') || '{}');
const tag = opt('--tag');
const duration = Number(opt('--duration') || 1.2);
const quality = flag('--final') ? 'final' : 'draft';
const ids = argv.length ? argv : BLENDER_TEMPLATES.map((t) => t.id);
const names = ids.map((id) => (tag ? `${id}-${tag}` : id));

console.log(JSON.stringify(await blenderInfo()));
const t0 = Date.now();
const results = await renderBlenderBatch(ids.map((id, i) => ({
  spec: { template: id, props },
  ctx: { width: 720, height: 1280, fps: 24, duration, quality, outFile: path.join(OUT, `${names[i]}.mp4`) },
})), { onProgress: (f, note) => process.stdout.write(`\r${(f * 100).toFixed(0).padStart(3)}% ${note || ''}        `) });
console.log(`\nbatch wall-clock ${((Date.now() - t0) / 1000).toFixed(1)}s for ${ids.length} shot(s)`);

const rows = [];
results.forEach((r, i) => {
  const name = names[i];
  if (r.error) {
    rows.push({ id: name, error: r.error });
    console.log(`${name}: FAILED ${r.error}\n${r.stderrTail || ''}`);
    return;
  }
  const sheet = path.join(OUT, `contact-${name}.jpg`);
  const step = Math.max(1, Math.floor((r.frames - 1) / 3));
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', r.file,
    '-vf', `select='eq(n\\,0)+eq(n\\,${step})+eq(n\\,${2 * step})+eq(n\\,${r.frames - 1})',scale=360:-1,tile=4x1:padding=6:color=0x333333`,
    '-frames:v', '1', '-q:v', '3', sheet]);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries',
    'stream=codec_name,pix_fmt,nb_read_frames,width,height', '-of', 'csv=p=0', r.file]).toString().trim();
  rows.push({ id: name, engine: r.engine, secPerFrame: r.secPerFrame, firstFrame: r.firstFrameSeconds, jobMs: r.renderMs, rendered: `${r.renderWidth}x${r.renderHeight}`, probe });
});
console.table(rows);
if (rows.some((r) => r.error)) process.exitCode = 1;
