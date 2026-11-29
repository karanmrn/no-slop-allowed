// The handmade route. Instead of generating shots and assembling them, a crew of Claude Code agents makes the
// film in code, the way the films in handmade/ were made: scout the owner's own references, write a beat board,
// draw and animate with the handmade engine, score to a timing sheet, and let an independent art director send
// it back until nothing reads as off. The recipe is .claude/skills/film/SKILL.md; the roles are .claude/agents/.
//
// This route spends no generation credit and takes far longer than the generated one (an hour or more per film).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './util.js';

const CLI = process.env.CUT36_CLAUDE_BIN || 'claude';
const MODEL = process.env.CUT36_CLI_DIRECTOR || 'claude-fable-5-2';
// what the crew may do without asking: read and write in the repo, run the engine, ffmpeg and the reach tool
const TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Agent', 'Skill', 'SendMessage',
  'Bash(flock:*)', 'Bash(node handmade/:*)', 'Bash(node scripts/reach.mjs:*)', 'Bash(ffmpeg:*)', 'Bash(ffprobe:*)', 'Bash(mkdir:*)', 'Bash(ls:*)', 'Bash(cp:*)', 'Bash(mv:*)'];

export function crewPrompt({ brief, name, seconds, type, ref }) {
  return [
    'Make this film with the crew, following the film skill (.claude/skills/film/SKILL.md) to the letter. Load the skill first.',
    `Brief:\n${brief.trim()}`,
    seconds ? `Target length: ${seconds} s.` : null,
    type ? `Film type: ${type}.` : null,
    ref ? `Pinned reference (study this one; skip scouting for a style): ${ref}` : 'No reference is pinned: scout the references already under references/ (notes are in references/research/) and pick the one whose format fits the brief. Only use the browser reach tool if those notes do not cover the brief.',
    `Slug: ${name}. The director works in handmade/${name}/. Deliver outputs/${name}/final.mp4, outputs/${name}/storyboard.jpg, outputs/${name}/contact-sheet.jpg and outputs/${name}/traces.json.`,
    'This run is unattended: do not ask questions; make the call a director would make and record the reason in traces.json. Do not spend generation credit, push, or post anything.',
    'Before you finish, run `node handmade/tools/check.mjs outputs/' + name + '/final.mp4 --hits handmade/' + name + '/score.mjs` and fix what fails. End with a plain account of what is still imperfect.',
  ].filter(Boolean).join('\n\n');
}

/** Run the crew on one brief. onLine receives short progress lines. Resolves { ok, video, checks, seconds }. */
export async function runCrew({ brief, name, seconds, type, ref, onLine = () => {}, dryRun = false, timeoutMin = Number(process.env.CUT36_CREW_TIMEOUT_MIN || 180) }) {
  const prompt = crewPrompt({ brief, name, seconds, type, ref });
  const args = ['-p', prompt, '--model', MODEL, '--permission-mode', 'acceptEdits', '--allowedTools', ...TOOLS, '--output-format', 'stream-json', '--verbose'];
  if (dryRun) return { ok: true, dryRun: true, command: CLI, args, prompt };
  const outDir = path.join(ROOT, 'outputs', name); fs.mkdirSync(outDir, { recursive: true });
  const log = fs.createWriteStream(path.join(outDir, 'crew.log'));
  const t0 = Date.now();
  const result = await new Promise((resolve) => {
    const p = spawn(CLI, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { onLine(`crew timed out after ${timeoutMin} min`); p.kill('SIGTERM'); }, timeoutMin * 60000);
    let buf = '', final = null;
    p.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; log.write(line + '\n');
        try {
          const ev = JSON.parse(line);
          if (ev.type === 'assistant') for (const c of ev.message?.content || []) {
            if (c.type === 'text' && c.text.trim()) onLine(`director: ${c.text.trim().split('\n')[0].slice(0, 240)}`);
            if (c.type === 'tool_use' && c.name === 'Agent') onLine(`  crew → ${c.input?.subagent_type || 'agent'}: ${c.input?.description || ''}`);
          }
          if (ev.type === 'result') final = ev;
        } catch { /* not a JSON line */ }
      }
    });
    p.stderr.on('data', (d) => log.write(String(d)));
    p.on('error', (e) => { clearTimeout(timer); resolve({ error: `could not start ${CLI}: ${e.message}` }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, final }); });
  });
  log.end();
  const video = path.join(outDir, 'final.mp4');
  if (result.error || !fs.existsSync(video)) return { ok: false, error: result.error || `the crew finished without a film (see ${path.relative(ROOT, path.join(outDir, 'crew.log'))})`, seconds: (Date.now() - t0) / 1000 };
  // the mechanical checks are ours to run, whatever the crew reported
  const score = path.join(ROOT, 'handmade', name, 'score.mjs');
  const ck = spawnSync('node', [path.join(ROOT, 'handmade/tools/check.mjs'), video, ...(fs.existsSync(score) ? ['--hits', score] : []), '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  let checks = null; try { checks = JSON.parse(ck.stdout); } catch { /* checker output unreadable */ }
  // make sure a trace exists and names this route
  const tracePath = path.join(outDir, 'traces.json'); let trace = {};
  try { trace = JSON.parse(fs.readFileSync(tracePath, 'utf8')); } catch { /* the crew did not write one */ }
  trace.route = 'handmade-crew'; trace.output_video = path.relative(ROOT, video); trace.brief = trace.brief || brief.slice(0, 400);
  trace.mechanical_checks = checks; trace.crew_session = { model: MODEL, seconds: Math.round((Date.now() - t0) / 1000), cost_usd: result.final?.total_cost_usd ?? null, turns: result.final?.num_turns ?? null, summary: typeof result.final?.result === 'string' ? result.final.result.slice(0, 4000) : null };
  fs.writeFileSync(tracePath, JSON.stringify(trace, null, 2));
  return { ok: true, video, checks, seconds: (Date.now() - t0) / 1000, summary: trace.crew_session.summary };
}
