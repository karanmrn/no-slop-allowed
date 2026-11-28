#!/usr/bin/env node
// Recovery tool: assemble a project's already-rendered shots into a film (no regeneration, no spend).
// Use it when a run rendered its shots but stopped before or during assembly.
//   node scripts/assemble-project.js <project id> [--out outputs/<name>] [--finish film|phone|none]
import fs from 'node:fs';
import path from 'node:path';
import { readJson, PROJECTS_DIR, ensureDir, round } from '../server/util.js';
import { assembleVersion } from '../server/producer.js';
import { contactSheet, probe } from '../engines/ffmpeg/core.js';

const args = process.argv.slice(2);
const id = args.find((a) => /^p_[a-f0-9]+$/.test(a));
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
if (!id) { console.error('usage: node scripts/assemble-project.js <project id> [--out dir] [--finish film|phone|none]'); process.exit(2); }
const dir = path.join(PROJECTS_DIR, id);
const p = readJson(path.join(dir, 'project.json')); const x = readJson(path.join(dir, 'plan.json'));
if (!p || !x?.shots?.length) { console.error('no plan found for', id); process.exit(1); }
// find each shot's rendered file: the recorded one, or the newest on disk for that shot id
const shotsDir = path.join(dir, 'shots');
const onDisk = fs.existsSync(shotsDir) ? fs.readdirSync(shotsDir).filter((f) => f.endsWith('.mov')) : [];
const fileFor = (s) => { const rec = x.files?.[s.id]; if (rec && fs.existsSync(rec)) return rec; const c = onDisk.filter((f) => f.startsWith(s.id + '-')).map((f) => path.join(shotsDir, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs); return c[0] || null; };
const ok = x.shots.map((s) => ({ s, f: fileFor(s) })).filter((r) => r.f);
if (!ok.length) { console.error('no rendered shots on disk for', id); process.exit(1); }
console.log(`${p.title}: ${ok.length}/${x.shots.length} shots rendered (${x.shots.filter((s) => !fileFor(s)).map((s) => s.id).join(', ') || 'none'} missing)`);
for (const r of ok) r.s.dur = round((await probe(r.f)).duration, 3);
const fps = Math.round((await probe(ok[0].f)).fps) || 30;
const type = x.intake?.editType || 'launch';
const finish = opt('finish', { launch: 'film', ugc: 'phone', motion: 'none' }[type] || 'none');
const outDir = ensureDir(path.resolve(opt('out', path.join('outputs', p.briefFile ? path.basename(p.briefFile).replace(/\.[^.]+$/, '') : id))));
const outFile = path.join(outDir, 'final.mp4');
const music = x.musicFile?.file && fs.existsSync(x.musicFile.file) ? x.musicFile : null;
const out = await assembleVersion({ shots: ok.map((r) => r.s), files: ok.map((r) => r.f), music, outFile, fps, type, voiceLed: !!x.voice, finish });
let t = 0; const times = ok.map((r) => { const at = t + r.s.dur * 0.6; t += r.s.dur; return round(at, 2); });
await contactSheet(outFile, times, path.join(outDir, 'storyboard.jpg'), { cols: Math.min(6, ok.length), cellW: 240 }).catch(() => null);
console.log(`→ ${path.relative(process.cwd(), outFile)}  ${out.duration.toFixed(1)}s ${out.width}×${out.height}${music ? ', ' + music.source : ''}  joins: ${ok.slice(1).map((r) => r.s.transition || 'cut').join(',')}`);
