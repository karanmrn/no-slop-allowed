#!/usr/bin/env node
// Mechanical checks on a rendered film: the things a tool can measure, so reviewers spend their attention on taste.
//   node handmade/tools/check.mjs <film.mp4> [--hits <score.mjs | timing.json>] [--tol 0.02] [--fps 60] [--size 1920x1080] [--dur 15] [--json]
// Exit code 1 if any check fails. Hits come from a score module's exported HITS object (every number in it,
// flattened) or a JSON array of seconds.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2); const file = argv[0];
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
if (!file) { console.error('usage: check.mjs <film.mp4> [--hits score.mjs] [--tol 0.02] [--fps 60] [--size 1920x1080] [--dur 15]'); process.exit(2); }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 }); return (r.stdout || '') + (r.stderr || ''); };
const checks = []; const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });

// ---- container
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]) || '{}');
const v = (probe.streams || []).find((s) => s.codec_type === 'video'); const a = (probe.streams || []).find((s) => s.codec_type === 'audio');
if (!v) { console.error('no video stream'); process.exit(1); }
const [fn, fd] = v.r_frame_rate.split('/').map(Number); const fps = fn / fd; const dur = Number(probe.format.duration);
add('video codec', v.codec_name === 'h264' && v.pix_fmt === 'yuv420p', `${v.codec_name} ${v.pix_fmt} ${v.width}x${v.height} ${fps.toFixed(2)} fps`);
if (opt('fps')) add('frame rate', Math.abs(fps - Number(opt('fps'))) < 0.01, `${fps}`);
if (opt('size')) add('frame size', `${v.width}x${v.height}` === opt('size'), `${v.width}x${v.height}`);
if (opt('dur')) add('duration', Math.abs(dur - Number(opt('dur'))) <= 1.5 / fps, `${dur.toFixed(3)} s`);
add('file size under 100 MB', Number(probe.format.size) < 100e6, `${(Number(probe.format.size) / 1e6).toFixed(1)} MB`);

// ---- picture: frozen and black stretches (a designed hold should still breathe)
const fz = run('ffmpeg', ['-v', 'info', '-i', file, '-vf', 'freezedetect=n=0.0008:d=0.3,blackdetect=d=0.2:pix_th=0.02', '-an', '-f', 'null', '-']);
const freezes = [...fz.matchAll(/freeze_start: ([\d.]+)[\s\S]*?freeze_duration: ([\d.]+)/g)].map((m) => ({ at: +(+m[1]).toFixed(2), dur: +(+m[2]).toFixed(2) }));
const blacks = [...fz.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => ({ at: +m[1], end: +m[2] }));
add('no frozen stretch over 0.3 s', freezes.length === 0, freezes.length ? freezes.map((f) => `${f.at}s for ${f.dur}s`).join(', ') : 'none');
add('no black stretch over 0.2 s', blacks.length === 0, blacks.length ? blacks.map((b) => `${b.at}-${b.end}s`).join(', ') : 'none');

// ---- sound
if (!a) add('audio present', false, 'no audio stream');
else {
  const eb = run('ffmpeg', ['-v', 'info', '-i', file, '-af', 'ebur128=peak=true', '-vn', '-f', 'null', '-']);
  const tail = eb.slice(eb.lastIndexOf('Summary:'));
  const I = Number((/I:\s+(-?[\d.]+) LUFS/.exec(tail) || [])[1]); const TP = Number((/Peak:\s+(-?[\d.]+) dBFS/.exec(tail) || [])[1]);
  add('loudness -16 to -12 LUFS', I >= -16 && I <= -12, `${I} LUFS`);
  add('true peak at or under -1 dBTP', TP <= -1.0, `${TP} dBTP`);
  const end = run('ffmpeg', ['-v', 'info', '-sseof', '-0.05', '-i', file, '-af', 'astats=metadata=0', '-vn', '-f', 'null', '-']);
  const rms = Number((/RMS level dB:\s+(-?[\d.]+|-inf)/.exec(end) || [, '-inf'])[1]);
  add('last 50 ms silent', !(rms > -60), `${Number.isFinite(rms) ? rms : '-inf'} dB`);
  // hits: each sync point must have its own rise in level on its frame (measured directly at 48 kHz, above 150 Hz)
  const hitsSrc = opt('hits');
  if (hitsSrc) {
    let hits = [];
    if (/\.json$/.test(hitsSrc)) hits = JSON.parse(fs.readFileSync(hitsSrc, 'utf8')).map((t) => ({ name: String(t), t }));
    else { const mod = await import(pathToFileURL(path.resolve(hitsSrc)).href);
      if (typeof mod.syncPoints === 'function') hits = mod.syncPoints().filter((p) => !p.light);
      else { const walk = (x) => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(walk) : []); hits = walk(mod.HITS || {}).map((t) => ({ name: String(t), t })); } }
    hits = hits.filter((h) => h.t >= 0 && h.t <= dur - 0.03);
    const SR = 48000; const pr = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'], { maxBuffer: 1 << 28 });
    const pcm = new Int16Array(pr.stdout.buffer, pr.stdout.byteOffset, pr.stdout.length >> 1); const hp = new Float32Array(pcm.length), full = new Float32Array(pcm.length); const a = Math.exp(-2 * Math.PI * 150 / SR); let lp = 0;
    for (let n = 0; n < pcm.length; n++) { const x = pcm[n] / 32768; lp = a * lp + (1 - a) * x; hp[n] = x - lp; full[n] = x; }
    const dbOf = (buf, t0, t1) => { let e = 0, c = 0; for (let n = Math.max(0, Math.round(t0 * SR)); n < Math.min(buf.length, Math.round(t1 * SR)); n++) { e += buf[n] * buf[n]; c++; } return 10 * Math.log10(e / Math.max(1, c) + 1e-12); };
    const db = (t0, t1) => dbOf(hp, t0, t1);
    const tol = Number(opt('tol', 0.017)); const miss = [];
    for (const h of hits) { let best = -99; for (let d = -tol; d <= tol + 1e-9; d += 0.004) for (const buf of [hp, full]) best = Math.max(best, dbOf(buf, h.t + d, h.t + d + 0.02) - dbOf(buf, h.t + d - 0.03, h.t + d - 0.004)); if (best < 3 && db(h.t, h.t + 0.02) < -30) miss.push(`${h.name}@${h.t}`); else if (best < 3) miss.push(`${h.name}@${h.t} (no rise)`); }
    add(`sync points with their own rise within ${Math.round(tol * 1000)} ms`, miss.length <= Math.ceil(hits.length * 0.05), `${hits.length - miss.length}/${hits.length}${miss.length ? ` — weak: ${miss.slice(0, 10).join(', ')}` : ''}`);
  }
}

const ok = checks.every((c) => c.ok);
if (argv.includes('--json')) console.log(JSON.stringify({ file, ok, duration: dur, fps, checks }, null, 1));
else { for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name.padEnd(40)} ${c.detail}`); console.log(ok ? '\nall mechanical checks pass' : '\nmechanical checks failed'); }
process.exit(ok ? 0 : 1);
