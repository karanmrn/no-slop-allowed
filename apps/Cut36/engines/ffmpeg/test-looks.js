#!/usr/bin/env node
// Renders every look on a short test clip, builds a labelled contact sheet and prints per-look encode fps.
//
//   node engines/ffmpeg/test-looks.js [--clip path] [--ss 1] [--dur 2] [--size 720x1280] [--only a,b] [--tag name]
//
// Outputs under .tools/tmp/looks/<tag>/ : <id>.mp4, frames/<id>.jpg, and .tools/tmp/looks/contact[-tag].jpg
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOOKS, lookGraph, listLooks, DEFAULT_TREATMENT_ORDER } from './looks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const clip = path.resolve(ROOT, arg('clip', 'references/reels/DfsBbiwonsX.mp4'));
const ss = arg('ss', '1');
const dur = Number(arg('dur', '2'));
const [W, H] = arg('size', '720x1280').split('x').map(Number);
const FPS = 30;
const tag = arg('tag', '');
const only = arg('only', '') ? arg('only', '').split(',') : null;
const LOCK = path.join(ROOT, '.tools/heavy.lock');
const OUT = path.join(ROOT, '.tools/tmp/looks', tag || 'main');
const FRAMES = path.join(OUT, 'frames');
mkdirSync(FRAMES, { recursive: true });
writeFileSync(LOCK, '', { flag: 'a' });

const font = spawnSync('fc-match', ['-f', '%{file}', 'sans:bold']).stdout?.toString().trim();
// The machine is shared: take .tools/heavy.lock ONCE for the whole batch (re-exec under `flock … nice -n 10`), so the
// per-look fps numbers are not polluted by queueing behind other agents' jobs between every encode.
if (!process.env.CUT36_HEAVY_LOCK_HELD) {
  const r = spawnSync('flock', [LOCK, 'nice', '-n', '10', process.execPath, fileURLToPath(import.meta.url), ...argv], {
    stdio: 'inherit',
    env: { ...process.env, CUT36_HEAVY_LOCK_HELD: '1' },
  });
  process.exit(r.status ?? 1);
}
const run = (args) => spawnSync('ffmpeg', ['-hide_banner', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });

function render(id, graphStr, extraInputs, out) {
  const args = ['-benchmark', '-ss', ss, '-t', String(dur), '-i', clip];
  for (const p of extraInputs) args.push('-i', p);
  args.push(
    '-filter_complex', `[0:v]scale=${W}:${H}:flags=bicubic,fps=${FPS},setsar=1,format=yuv420p[in];${graphStr}`,
    '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', out,
  );
  const r = run(args);
  const err = r.stderr || '';
  if (r.status !== 0) return { ok: false, err: err.split('\n').filter((l) => /error|invalid|unable|no such|failed/i.test(l)).slice(0, 6).join('\n') || err.slice(-800) };
  const frames = Number((err.match(/frame=\s*(\d+)/g) || []).pop()?.replace(/\D/g, '') || 0);
  const rtime = Number((err.match(/rtime=([\d.]+)s/) || [])[1] || 0);
  const p = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,pix_fmt,r_frame_rate,color_range,nb_frames', '-of', 'csv=p=0', out], { encoding: 'utf8' });
  return { ok: true, frames, rtime, fps: rtime ? frames / rtime : 0, probe: p.stdout.trim() };
}

const allIds = ['source', ...Object.keys(LOOKS)];
const ids = allIds.filter((id) => !only || only.includes(id));
const results = [];
const expectFrames = Math.round(dur * FPS);
for (const id of ids) {
  let graphStr, inputs = [];
  if (id === 'source') graphStr = '[in]null[out]';
  else {
    const g = lookGraph(id, { w: W, h: H, fps: FPS });
    inputs = g.inputs;
    graphStr = g.graph('in', 'out', 1);
  }
  const out = path.join(OUT, `${id}.mp4`);
  const r = render(id, graphStr, inputs, out);
  if (!r.ok) {
    console.log(`${id.padEnd(12)} FAILED\n${r.err}\n  graph: ${graphStr}`);
    results.push({ id, ok: false });
    continue;
  }
  const wantProbe = `${W},${H},yuv420p,tv,${FPS}/1,${expectFrames}`;
  const bad = r.probe !== wantProbe ? `  !! probe=${r.probe} (want ${wantProbe})` : '';
  console.log(`${id.padEnd(12)} ${r.fps.toFixed(1).padStart(6)} fps  (${r.frames}f in ${r.rtime.toFixed(2)}s)${r.fps < FPS ? '  HEAVY' : ''}${bad}`);
  results.push({ id, ok: true, fps: r.fps });
  const text = id === 'source' ? 'source' : `${id}`;
  const tw = 288, th = Math.round((tw * H) / W / 2) * 2;
  const dt = `drawtext=${font ? `fontfile=${font}:` : ''}text='${text}':fontsize=26:fontcolor=white:borderw=3:bordercolor=black:x=8:y=8`;
  const idx = String(allIds.indexOf(id)).padStart(2, '0'); // stable tile slot, so --only runs never clobber other tiles
  const f = run(['-ss', String(dur / 2), '-i', out, '-filter_complex', `[0:v]trim=end_frame=1,split[a][b];[a]scale=${tw}:${th}:flags=area,${dt}[t]`, '-map', '[t]', '-frames:v', '1', '-update', '1', path.join(FRAMES, `tile_${idx}.png`), '-map', '[b]', '-frames:v', '1', '-update', '1', '-q:v', '3', path.join(FRAMES, `${id}.jpg`)]);
  if (f.status !== 0) console.log(`  frame grab failed for ${id}: ${(f.stderr || '').slice(-300)}`);
}

const okN = results.filter((r) => r.ok).length;
if (okN && !only) {
  const cols = 5;
  const rows = Math.ceil(allIds.length / cols);
  const contact = path.join(ROOT, '.tools/tmp/looks', tag ? `contact-${tag}.jpg` : 'contact.jpg');
  const t = run(['-framerate', '1', '-i', path.join(FRAMES, 'tile_%02d.png'), '-vf', `tile=${cols}x${rows}:padding=4:color=0x202020`, '-frames:v', '1', '-q:v', '3', contact]);
  console.log(t.status === 0 ? `contact sheet: ${contact}` : `contact sheet failed: ${(t.stderr || '').slice(-400)}`);
}
const missing = DEFAULT_TREATMENT_ORDER.filter((id) => !LOOKS[id]);
if (missing.length) console.log(`DEFAULT_TREATMENT_ORDER has unknown ids: ${missing}`);
console.log(`${okN}/${results.length} rendered; ${listLooks().length} looks registered`);
process.exitCode = okN === results.length ? 0 : 1;
