#!/usr/bin/env node
// Re-render named shots of a finished project after a small correction, then re-assemble. No generation, no spend.
//   node scripts/rerender-shots.js <project id> --shots s9[,s3] [--patch patch.mjs] [--out outputs/<name>] [--size 1080]
// The optional patch module exports default (x, p) => void and edits the plan in place before rendering.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import '../server/llm.js';
import { loadProject } from '../server/store.js';
import { ensureRun } from '../server/pipeline.js';
import { renderShot, prepare, assembleVersion } from '../server/producer.js';
import { contactSheet, probe } from '../engines/ffmpeg/core.js';
import { ensureDir, round } from '../server/util.js';

const args = process.argv.slice(2);
const id = args.find((a) => /^p_[a-f0-9]+$/.test(a));
const opt = (k, d = null) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
if (!id) { console.error('usage: node scripts/rerender-shots.js <project id> --shots s9 [--patch file.mjs] [--out dir] [--size 1080]'); process.exit(2); }
const p = loadProject(id); if (!p) { console.error('no such project', id); process.exit(1); }
const run = ensureRun(p); const x = run.x;
if (opt('patch')) { const mod = await import(pathToFileURL(path.resolve(opt('patch'))).href); await mod.default(x, p, run); }
if (opt('size') === '1080') { run.dims.W = 1080; run.dims.H = 1920; }
const first = Object.values(x.files || {}).find((f) => f && fs.existsSync(f));
if (first) { const m = await probe(first); if (m.fps >= 20 && m.fps <= 60) run.dims.fps = Math.round(m.fps); if (opt('size') !== '1080' && m.width) { run.dims.W = m.width; run.dims.H = m.height; } }
const want = opt('shots') === 'all' || opt('size') === '1080' ? x.shots.map((s) => s.id) : String(opt('shots', '')).split(',').filter(Boolean);
const ctx = run.renderCtx();
const todo = x.shots.filter((s) => want.includes(s.id));
await prepare(todo, ctx).catch(() => null);
for (const s of todo) { const t0 = Date.now(); const res = await renderShot(s, ctx); x.files[s.id] = res.file; console.log(`rendered ${s.id} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }
const ok = x.shots.filter((s) => x.files[s.id] && fs.existsSync(x.files[s.id]));
const outDir = ensureDir(path.resolve(opt('out', path.join('outputs', id))));
const outFile = path.join(outDir, opt('name', 'final.mp4'));
const music = x.musicFile?.file && fs.existsSync(x.musicFile.file) ? x.musicFile : null;
const type = x.intake?.editType || 'launch';
const tmp = outFile.replace(/\.mp4$/, '.new.mp4');
const out = await assembleVersion({ shots: ok, files: ok.map((s) => x.files[s.id]), music, outFile: tmp, fps: run.dims.fps, type, voiceLed: !!x.voice, finish: x.canvas ? 'none' : ({ launch: 'film', ugc: 'phone', motion: 'none' }[type] || 'none') });
if (fs.existsSync(outFile)) { const trash = ensureDir(path.resolve('.trash/replaced')); fs.renameSync(outFile, path.join(trash, `${path.basename(outDir)}-${Date.now()}.mp4`)); }
fs.renameSync(tmp, outFile);
let t = 0; const times = ok.map((s) => { const at = t + s.dur * 0.6; t += s.dur; return round(at, 2); });
await contactSheet(outFile, times, path.join(outDir, 'contact-sheet.jpg'), { cols: Math.min(6, ok.length), cellW: 240 }).catch(() => null);
console.log(`→ ${path.relative(process.cwd(), outFile)}  ${out.duration.toFixed(1)}s ${out.width}×${out.height}`);
process.exit(0);
