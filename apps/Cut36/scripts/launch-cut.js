#!/usr/bin/env node
// The launch cut: a voiceless, music-driven finish of a generated film, at the footage's own resolution.
//   node scripts/launch-cut.js <project id> --name "LOUIS VUITTON" [--line "…"] [--url "…"] [--out file.mp4] [--hold 3.2] [--end seconds]
// Picture: the generated master with the model's dark fade-through frames at shot changes removed.
// Ending: the last frame held and dimmed, the name set small, wide-tracked and centred over it — no card, no button.
// Sound: the project's music with the film's own natural sound underneath. No generation, no spend.
import fs from 'node:fs';
import path from 'node:path';
import { run, ensureDir, PROJECTS_DIR, readJson } from '../server/util.js';
import { probe } from '../engines/ffmpeg/core.js';

const args = process.argv.slice(2);
const id = args.find((a) => /^p_[a-f0-9]+$/.test(a));
const opt = (k, d = null) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
if (!id) { console.error('usage: node scripts/launch-cut.js <project id> --name "NAME" [--line "…"] [--url "…"] [--out file.mp4]'); process.exit(2); }
const dir = path.join(PROJECTS_DIR, id); const x = readJson(path.join(dir, 'plan.json')) || {};
const master = path.join(dir, 'layers', 'master.mp4');
if (!fs.existsSync(master)) { console.error('no generated master in', dir); process.exit(1); }
const work = ensureDir(path.join(dir, 'work', 'launch-cut'));
const meta = await probe(master); const fps = Math.round(meta.fps) || 24; const W = meta.width, H = meta.height;

// ---- 1. remove dark dips: frames far darker than the two seconds around them are a fade-through-dark the model put at a shot change
const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', master, '-vf', 'scale=90:160,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-an', '-f', 'null', '-']);
const ys = [...String(stdout).matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1])); const n = ys.length;
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)] || 0; };
const span = Math.round(fps * 1.5), gap = Math.round(fps * 0.3); const dark = [];
for (let i = gap; i < n - Math.round(fps * 0.6); i++) { const near = []; for (let j = Math.max(0, i - span); j < Math.min(n, i + span + 1); j++) if (Math.abs(j - i) > gap) near.push(ys[j]); if (near.length && ys[i] < 0.55 * median(near)) dark.push(i); }
let groups = []; for (const i of dark) { if (groups.length && i - groups[groups.length - 1][1] <= Math.round(fps * 0.25)) groups[groups.length - 1][1] = i; else groups.push([i, i]); }
groups = groups.filter(([a, b]) => b - a + 1 <= Math.round(fps * 0.8)).map(([a, b]) => [Math.max(0, a - 1), Math.min(n - 1, b + 2)]);
const clean = path.join(work, 'master-clean.mp4');
if (groups.length) {
  const segs = []; let start = 0, lead = 0;
  for (const [a, b] of groups) { const removed = b - a + 1; const h1 = Math.floor(removed / 2); segs.push([start, a, lead, h1]); start = b + 1; lead = removed - h1; }
  segs.push([start, n, lead, 0]);
  const fc = [`[0:v]split=${segs.length}${segs.map((_, k) => `[i${k}]`).join('')}`];
  segs.forEach(([s, e, ld, tl], k) => fc.push(`[i${k}]trim=start_frame=${s}:end_frame=${e},setpts=PTS-STARTPTS${ld || tl ? `,tpad=start=${ld}:start_mode=clone:stop=${tl}:stop_mode=clone` : ''}[s${k}]`));
  fc.push(`${segs.map((_, k) => `[s${k}]`).join('')}concat=n=${segs.length}:v=1:a=0,fps=${fps},format=yuv420p[v]`);
  await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', master, '-filter_complex', fc.join(';'), '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-c:a', 'copy', clean]);
} else fs.copyFileSync(master, clean);
console.log(`dark dips removed: ${groups.length ? groups.map(([a, b]) => `${(a / fps).toFixed(2)}–${(b / fps).toFixed(2)}s`).join(', ') : 'none found'}`);

// ---- 2. the wordmark: small, wide-tracked capitals (and an optional quieter line and address beneath)
const fontOf = async (style) => { try { const { stdout: o } = await run('fc-match', ['-f', '%{file}', `Inter:style=${style}`]); return String(o).trim(); } catch { return ''; } };
const fontName = await fontOf('Medium'), fontLine = await fontOf('Regular');
const name = String(opt('name', x.promo?.name || 'Cut36')).toUpperCase(); const line = opt('line', ''); const url = opt('url', '');
const k = W / 1080; const mark = path.join(work, 'wordmark.png');
const im = ['-background', 'none', '-fill', 'white', ...(fontName ? ['-font', fontName] : []), '-pointsize', String(Math.round(58 * k)), '-kerning', String(Math.round(24 * k)), `label:${name}`];
const parts = [['(', ...im, ')']];
if (line) parts.push(['(', '-background', 'none', '-fill', 'rgba(255,255,255,0.82)', ...(fontLine ? ['-font', fontLine] : []), '-pointsize', String(Math.round(30 * k)), '-kerning', String(Math.round(5 * k)), `label:${line}`, ')']);
if (url) parts.push(['(', '-background', 'none', '-fill', 'rgba(255,255,255,0.62)', ...(fontLine ? ['-font', fontLine] : []), '-pointsize', String(Math.round(25 * k)), '-kerning', String(Math.round(7 * k)), `label:${url}`, ')']);
const spacer = ['(', '-size', `10x${Math.round(34 * k)}`, 'xc:none', ')'];
await run('magick', [...parts.flatMap((p, i) => (i ? [...spacer, ...p] : p)), '-gravity', 'center', '-background', 'none', '-append', mark]);

// ---- 3. assemble: clean picture → last frame held and dimmed under the wordmark; music over the film's own sound; fine grain
// --end <seconds>: stop the picture there (to drop a last shot that carries generated lettering or any other tell) and hold that frame instead
let pic = clean; const endAt = Number(opt('end', 0));
if (endAt > 1 && endAt < meta.duration - 0.1) { pic = path.join(work, 'master-trim.mp4'); await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', clean, '-t', String(endAt), '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', pic]); console.log(`picture ends at ${endAt}s`); }
const D = (await probe(pic)).duration; const hold = Number(opt('hold', 3.2)); const total = D + hold;
const music = x.musicFile?.file && fs.existsSync(x.musicFile.file) ? x.musicFile.file : (fs.readdirSync(path.join(dir, 'audio')).filter((f) => /^music-.*\.mp3$/.test(f)).map((f) => path.join(dir, 'audio', f))[0] || null);
const out = path.resolve(opt('out', path.join('outputs', id, 'launch-cut.mp4'))); ensureDir(path.dirname(out));
const inputs = ['-i', pic, '-loop', '1', '-t', String(hold), '-i', mark]; if (music) inputs.push('-stream_loop', '-1', '-i', music);
const fc = [
  `[0:v]fps=${fps},format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=${hold}[pic]`,
  `color=black:s=${W}x${H}:r=${fps}:d=${total.toFixed(3)},format=rgba,colorchannelmixer=aa=0.58,fade=t=in:st=${(D - 0.25).toFixed(3)}:d=1.1:alpha=1[dim]`,
  `[pic][dim]overlay=shortest=1[dimmed]`,
  `[1:v]format=rgba,fade=t=in:st=0:d=1.0:alpha=1,setpts=PTS+${(D + 0.45).toFixed(3)}/TB[wm]`,
  `[dimmed][wm]overlay=x=(W-w)/2:y=(H-h)/2-${Math.round(30 * k)}:eof_action=pass,noise=alls=5:allf=t,fade=t=out:st=${(total - 0.6).toFixed(3)}:d=0.6,format=yuv420p[v]`,
];
const hasNat = meta.hasAudio;
if (music) fc.push(`[2:a]atrim=duration=${total.toFixed(3)},volume=0.85,afade=t=in:d=0.3,afade=t=out:st=${(total - 1.4).toFixed(3)}:d=1.4[m]`);
if (hasNat) fc.push(`[0:a]volume=${music ? 0.35 : 0.9},afade=t=out:st=${(D - 0.6).toFixed(3)}:d=0.6,apad,atrim=duration=${total.toFixed(3)}[nat]`);
if (music && hasNat) fc.push('[m][nat]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.94[a]'); else if (music) fc.push('[m]alimiter=limit=0.94[a]'); else if (hasNat) fc.push('[nat]alimiter=limit=0.94[a]');
const amap = music || hasNat ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k'] : ['-an'];
await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...inputs, '-filter_complex', fc.join(';'), '-map', '[v]', ...amap, '-t', total.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-maxrate', '12M', '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
const m = await probe(out);
console.log(`→ ${path.relative(process.cwd(), out)}  ${m.duration.toFixed(1)}s ${m.width}×${m.height}  ${(fs.statSync(out).size / 1048576).toFixed(1)} MB  (${music ? 'music' : 'no music'}${hasNat ? ' + natural sound' : ''})`);
console.log(JSON.stringify({ step: 'editor.launch_cut', dips: groups.map(([a, b]) => [a, b]), hold, name, line, url, music: music ? path.basename(music) : null, out: path.basename(out) }));
