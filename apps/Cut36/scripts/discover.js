#!/usr/bin/env node
// Trend-discovery adapter as a local command (signal contract v1 — see desktop/DESIGN.md).
//   node scripts/discover.js --brief "launch reel for a Dalston bakery" [--format launch|motion_graphics|human_led]
//                            [--edit-type treatments|hype|talking|motion|launch] [--song "Poster Boy 2hollis"]
//                            [--window 30] [--live] [--footage] [--run run_123] [--out evidence.json] [--summary]
import fs from 'node:fs';
import { discover } from '../server/discovery.js';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const flag = (k) => args.includes('--' + k);
const env = await discover({ brief: opt('brief') || '', format: opt('format'), editType: opt('edit-type'), song: opt('song'), windowDays: opt('window') ? Number(opt('window')) : null, live: flag('live'), hasFootage: flag('footage'), runId: opt('run'), onLog: (m) => process.stderr.write(`  · ${m}\n`) });
if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(env, null, 2));
if (flag('summary') || opt('out')) {
  console.log(`${env.schema}  ${env.adapter}  mode=${env.mode}  status=${env.status}  ${env.references.length} references${env.relaxed?.length ? `  relaxed: ${env.relaxed.join('; ')}` : ''}`);
  for (const r of env.references.slice(0, 6)) {
    const m = r.metrics; const n = (x) => (x.value == null ? '—' : x.value >= 1000 ? (x.value / 1000).toFixed(x.value >= 100000 ? 0 : 1) + 'k' : String(x.value));
    console.log(`${String(r.rank).padStart(2)}. ${r.key.padEnd(26)} fit ${r.match.format_fit.toFixed(2)}  signal ${r.signal.score.toFixed(2)} (${Math.round(r.signal.coverage * 4)}/4 observed)  views ${n(m.views).padStart(6)} likes ${n(m.likes).padStart(6)} cmts ${n(m.comments).padStart(5)} shares ${n(m.shares).padStart(4)} reposts ${n(m.reposts).padStart(4)} fol ${n(m.followers).padStart(6)}  [${r.format.name}]`);
    console.log(`      ${r.match.basis}${r.signal.notes[0] ? '  · ' + r.signal.notes[0] : ''}`);
  }
} else console.log(JSON.stringify(env, null, 2));

if (env.status === 'unavailable') process.exitCode = 1;
