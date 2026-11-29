#!/usr/bin/env node
// Cut36 — brief in, finished film out. No questions asked.
//
//   node cut36.js briefs/01-ep-133.md                 → outputs/01-ep-133/final.mp4 + traces.json
//   node cut36.js briefs/*.md                         → one film per brief, in sequence
//   node cut36.js "Launch my Dalston bakery like a club opening"
//   options:  --out <dir>   (default: outputs)      --seconds <n>   (target length)
//             --type ugc|launch|motion              (force a film type; default: the director chooses)
//             --ref <reference id>                  (pin the reference edit; default: the scout chooses)
//             --asset <file>  (repeatable)          (your own images or clips: product shots, interface captures, logo)
//             --fast                                (one review pass; for a tight deadline)
//             --surprise | --style <name> | --playbook <name>   (studio direction; see docs/running.md)
//             --no-voice                            (music-driven, no script or voiceover)
//             --crew                                (the handmade route: a crew of agents draws and animates the film in code,
//                                                    scores it and reviews it against the reference; slow, no generation spend.
//                                                    --ref may be a reference video path or post URL; --crew-dry prints the plan)
//
// Runs the whole crew unattended: research the product, identify the reference format, pitch,
// write the shot map, render each shot in the right tool, assemble, critique, revise, pick the stronger cut.
process.env.CUT36_UNATTENDED = '1';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ensureDir, slug } from './server/util.js';
import { createProject, saveUpload } from './server/store.js';
import { ensureRun } from './server/pipeline.js';
import { closeMotionBrowser } from './engines/motion/index.js';
import { status as budgetStatus, FLOOR } from './server/budget.js';
import { contactSheet } from './engines/ffmpeg/core.js';

const argv = process.argv.slice(2);
const opt = (k, d = null) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const valueFlags = new Set(['out', 'seconds', 'type', 'ref', 'asset', 'style', 'playbook', 'model']);
const all = (k) => argv.flatMap((a, i) => (a === '--' + k ? [argv[i + 1]] : []));
const inputs = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && valueFlags.has(argv[i - 1].replace(/^--/, ''))));
if (!inputs.length) { console.error('usage: node cut36.js <brief.md | "brief text"> [more briefs…] [--out outputs] [--seconds 15] [--type ugc|launch|motion]'); process.exit(2); }
// ---- the handmade route: no generation, so no FAL key is needed
if (argv.includes('--crew') || argv.includes('--crew-dry')) {
  const { runCrew } = await import('./server/crew.js');
  const stampC = () => new Date().toISOString().slice(11, 19);
  let okAll = true;
  for (const input of inputs) {
    const isFile = fs.existsSync(input) && fs.statSync(input).isFile();
    const text = isFile ? fs.readFileSync(input, 'utf8') : input;
    const name = isFile ? path.basename(input).replace(/\.[^.]+$/, '') : slug(text.slice(0, 40));
    console.log(`\n[${stampC()}] ━━ ${name} ━━  handmade crew`);
    const r = await runCrew({ brief: text, name, seconds: opt('seconds') ? Number(opt('seconds')) : null, type: opt('type'), ref: opt('ref'), dryRun: argv.includes('--crew-dry'), onLine: (l) => console.log(`[${stampC()}] ${l}`) });
    if (r.dryRun) { console.log(`${r.command} ${r.args.map((a) => (/[\s"']/.test(a) ? JSON.stringify(a) : a)).join(' ')}`); continue; }
    if (!r.ok) { okAll = false; console.log(`[${stampC()}] ✗ ${name}: ${r.error}`); continue; }
    const failed = (r.checks?.checks || []).filter((c) => !c.ok);
    console.log(`[${stampC()}] ✓ ${name}: ${path.relative(process.cwd(), r.video)}  (${Math.round(r.seconds / 60)} min${failed.length ? `; checks failing: ${failed.map((c) => c.name).join(', ')}` : '; mechanical checks pass'})`);
  }
  process.exit(okAll ? 0 : 1);
}
if (!process.env.FAL_KEY) { console.error('FAL_KEY is not set. Put FAL_KEY=… in .env or the environment.'); process.exit(2); }
const outRoot = path.resolve(opt('out', 'outputs'));
const stamp = () => new Date().toISOString().slice(11, 19);

async function runBrief(input) {
  const isFile = fs.existsSync(input) && fs.statSync(input).isFile();
  const text = isFile ? fs.readFileSync(input, 'utf8') : input;
  const name = isFile ? path.basename(input).replace(/\.[^.]+$/, '') : slug(text.slice(0, 40));
  const outDir = ensureDir(path.join(outRoot, name));
  const briefRef = isFile ? path.relative(process.cwd(), path.resolve(input)) : null;
  const bud = await budgetStatus();
  console.log(`\n[${stamp()}] ━━ ${name} ━━  fal balance $${bud.balance?.toFixed(2) ?? '?'} (floor $${FLOOR})`);
  if (bud.balance != null && bud.balance - 1 < FLOOR) console.log(`[${stamp()}] balance is at the floor: generated shots will fall back to designed ones`);
  // creator-supplied media goes through the same intake as a dropped file
  const uploads = [];
  for (const f of all('asset')) { try { const u = await saveUpload(fs.createReadStream(f), path.basename(f)); uploads.push(u.id); } catch (e) { console.log(`[${stamp()}] could not use asset ${f}: ${e.message}`); } }
  const project = createProject({ brief: text, uploads, autonomous: true });
  for (const a of project.assets) if (a.kind === 'image') a.role = 'supplied image';
  project.unattended = true; project.briefFile = briefRef || `inline: ${text.slice(0, 80)}`;
  const run = ensureRun(project);
  run.unattended = true; run.trace.brief = project.briefFile;
  if (opt('seconds')) run.forceSeconds = Number(opt('seconds'));
  if (opt('type')) run.forceType = opt('type');
  if (opt('ref')) run.forceRef = opt('ref');
  if (argv.includes('--fast')) run.fast = true;       // one review pass, fewer script drafts: for a tight deadline
  if (argv.includes('--no-voice')) run.noScript = true; // a silent, music-driven film
  if (opt('model')) run.filmModel = opt('model');       // seedance (default) | kling — which model turns the storyboard into film
  if (argv.includes('--surprise')) run.surprise = true; // the director takes the brakes off, in an art style of its choosing
  if (opt('style')) run.style = opt('style');           // claymation, liquid-chrome, papercraft, infrared, miniature, felt, ink-wash, holographic
  if (opt('playbook')) run.playbook = opt('playbook');  // make it the way a saved film was made (playbooks/<name>.json)
  run.item({ type: 'user', text, attachments: [], range: null });
  const seen = new Map();
  run.subscribe((ev) => {
    if (ev.type === 'project' && ev.patch.state) console.log(`[${stamp()}] — ${ev.patch.state}`);
    if (ev.type !== 'item') return;
    const it = ev.item;
    let line = null;
    if (it.type === 'director') line = `director: ${it.text}`;
    if (it.type === 'steps') { const s = it.steps[it.steps.length - 1]; if (s && s.status !== 'running') line = `  ${s.role.toLowerCase()} ${s.status === 'done' ? '✓' : '✗'} ${s.text}${s.detail ? ` → ${s.detail}` : ''}${s.ms ? ` (${(s.ms / 1000).toFixed(1)}s)` : ''}`; }
    if (it.type === 'references' && it.chosen) line = `  reference → ${it.candidates.find((c) => c.id === it.chosen)?.title} [${it.candidates.find((c) => c.id === it.chosen)?.format}] — ${it.reason}`;
    if (it.type === 'pitches' && it.chosen) line = `  pitch → ${it.pitches.find((p) => p.id === it.chosen)?.name}: ${it.reason}`;
    if (it.type === 'version') line = `  v${it.v} rendered (${it.duration}s) — ${it.note}`;
    if (it.type === 'critique' && it.status === 'done') line = `  critic: ${it.verdict}`;
    if (it.type === 'error') line = `  ERROR: ${it.text}`;
    if (line && seen.get(it.id + (it.steps?.length || '')) !== line) { seen.set(it.id + (it.steps?.length || ''), line); console.log(`[${stamp()}] ${line.slice(0, 520)}`); }
  });
  const t0 = Date.now();
  await run.start();
  const final = run.finalFile();
  if (!final || !fs.existsSync(final)) { const tp = run.writeTrace(); fs.copyFileSync(tp, path.join(outDir, 'traces.json')); console.log(`[${stamp()}] ✗ ${name}: no film was produced (see ${path.relative(process.cwd(), path.join(outDir, 'traces.json'))})`); return { name, ok: false }; }
  const video = path.join(outDir, 'final.mp4');
  fs.copyFileSync(final, video);
  for (const [v, f] of Object.entries(run.x.versionFiles || {})) if (f !== final && fs.existsSync(f) && fs.statSync(f).size !== fs.statSync(final).size) fs.copyFileSync(f, path.join(outDir, `v${v}-not-chosen.mp4`));
  // the storyboard the film was made from (drawn before any video existed), when the route has one
  try { if (run.x.storyboard && fs.existsSync(run.x.storyboard)) fs.copyFileSync(run.x.storyboard, path.join(outDir, 'storyboard.jpg')); } catch {}
  // a glanceable sheet of the finished export, one frame per shot
  try { const shots = run.x.shots; await contactSheet(video, shots.map((s) => Math.round((s.start + s.dur * 0.6) * 100) / 100), path.join(outDir, 'contact-sheet.jpg'), { cols: Math.min(6, shots.length), cellW: 240 }); } catch {}
  run.trace.output_video = path.relative(process.cwd(), video);
  const tp = run.writeTrace();
  const trace = JSON.parse(fs.readFileSync(tp, 'utf8'));
  trace.output_video = path.relative(process.cwd(), video); trace.brief = project.briefFile;
  fs.writeFileSync(path.join(outDir, 'traces.json'), JSON.stringify(trace, null, 2));
  console.log(`[${stamp()}] ✓ ${name}: ${path.relative(process.cwd(), video)}  (${((Date.now() - t0) / 1000).toFixed(0)}s, ${trace.steps.length} trace steps, ~$${trace.spend?.generation_usd_estimated ?? '?'} generation)`);
  return { name, ok: true, video, seconds: (Date.now() - t0) / 1000 };
}

const results = [];
for (const input of inputs) { try { results.push(await runBrief(input)); } catch (e) { console.error(`[${stamp()}] ✗ ${input}: ${e.stack || e}`); results.push({ name: input, ok: false }); } }
await closeMotionBrowser();
const bud = await budgetStatus();
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} films made. fal balance $${bud.balance?.toFixed(2) ?? '?'} (floor $${FLOOR}).`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
