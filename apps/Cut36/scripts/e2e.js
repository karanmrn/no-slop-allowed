// End-to-end driver: upload assets, start a project, print the run as it happens,
// answer whatever the director asks (approving connectors, taking the recommended form options).
//   node scripts/e2e.js [--brief "…"] [--file clip.mp4]... [--manual] [--decline blender] [--then "revision text" --range 2,4]
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const all = (k) => args.flatMap((a, i) => (a === '--' + k ? [args[i + 1]] : []));
const BASE = opt('base', 'http://127.0.0.1:3636');
const decline = all('decline');
const t0 = Date.now();
const ts = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's';
const post = async (p, body, headers = {}) => { const r = await fetch(BASE + p, { method: 'POST', body: body instanceof Buffer ? body : JSON.stringify(body), headers }); const j = await r.json(); if (!r.ok) throw new Error(`${p} → ${r.status} ${JSON.stringify(j)}`); return j; };

const uploads = [];
for (const f of all('file')) { const u = await post('/api/uploads', fs.readFileSync(f), { 'x-filename': encodeURIComponent(path.basename(f)), 'content-type': 'application/octet-stream' }); console.log(ts(), 'uploaded', u.name, u.kind, u.duration?.toFixed?.(1)); uploads.push(u.id); }
const { id } = await post('/api/projects', { brief: opt('brief', ''), uploads, autonomous: !args.includes('--manual') });
console.log(ts(), 'project', id);

const seen = new Map(); let revised = false; let finished;
const done = new Promise((r) => { finished = r; });
const res = await fetch(`${BASE}/api/projects/${id}/events`);
const dec = new TextDecoder(); let buf = '';
const brief = (it) => {
  switch (it.type) {
    case 'director': return `DIRECTOR: ${it.text}`;
    case 'steps': return `[${it.title}] ` + it.steps.map((s) => `${s.role}:${s.status}${s.ms ? `(${(s.ms / 1000).toFixed(1)}s)` : ''} ${s.text}${s.detail ? ' → ' + s.detail : ''}`).slice(-1)[0];
    case 'form': return `FORM(${it.status}) ${it.title} :: ${it.questions.map((q) => `${q.label}=[${(q.options || []).map((o) => o.label).join('|')}] rec=${q.recommended}`).join(' ; ')}`;
    case 'connectors': return `CONNECTORS(${it.status}) ${it.title} :: ${it.requests.map((r) => `${r.name}: ${r.reason} [${r.shots.join(',')}]`).join(' ; ')}`;
    case 'references': return `REFERENCES(${it.status}) pool=${it.pool} chosen=${it.chosen} :: ` + it.candidates.map((c) => `${c.id} fit=${c.fit} sig=${c.signal.score} cov=${c.signal.coverage}`).join(' | ') + ` :: ${it.reason}`;
    case 'pitches': return `PITCHES(${it.status}) ` + it.pitches.map((p) => `${p.id}:"${p.name}"`).join(' ') + (it.chosen ? ` → ${it.chosen}: ${it.reason}` : '');
    case 'shotmap': return `SHOTMAP style=${it.styleKit} ${it.note}`;
    case 'version': return `VERSION v${it.v} ${it.duration}s ${it.url} — ${it.note}`;
    case 'critique': return `CRITIQUE(${it.status}) ${it.verdict} :: ` + it.measured.map((m) => `${m.ok ? '✓' : '✗'} ${m.label}: ${m.value}`).join(' ; ') + ' :: ' + it.notes.map((n) => `${n.shot}@${n.t}: ${n.issue} → ${n.fix}`).join(' ; ');
    case 'error': return `ERROR ${it.text}\n${it.detail || ''}`;
    default: return `${it.type}`;
  }
};
(async () => {
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (!line.startsWith('data:')) continue;
      const ev = JSON.parse(line.slice(5));
      if (ev.type === 'item') {
        const s = brief(ev.item);
        if (seen.get(ev.item.id) !== s) { seen.set(ev.item.id, s); console.log(ts(), s.slice(0, 900)); }
        if (ev.item.status === 'waiting') {
          let value = null;
          if (ev.item.type === 'form') value = Object.fromEntries(ev.item.questions.filter((q) => q.recommended).map((q) => [q.id, q.recommended]));
          if (ev.item.type === 'connectors') value = Object.fromEntries(ev.item.requests.map((r) => [r.connector, !decline.includes(r.connector)]));
          if (ev.item.type === 'references') value = ev.item.chosen;
          setTimeout(() => post(`/api/projects/${id}/answers`, { itemId: ev.item.id, value }).then(() => console.log(ts(), '   (answered)', JSON.stringify(value))).catch((e) => console.log('answer failed', e.message)), 300);
        }
      } else if (ev.type === 'project') {
        if (ev.patch.state) console.log(ts(), `— state: ${ev.patch.state} (${ev.patch.status})`);
        if (ev.patch.shots && ev.patch.shots.every((s) => s.status === 'pending') && !seen.has('shots')) { seen.set('shots', 1); console.log(ts(), 'SHOTS', ev.patch.shots.map((s) => `${s.id}:${s.dur}s:${s.primary}[${s.engines.join('+')}] "${s.label}"`).join(' | ')); }
        if (ev.patch.status === 'done' || ev.patch.status === 'error' || ev.patch.status === 'stopped') {
          const then = opt('then');
          if (then && !revised && ev.patch.status === 'done') { revised = true; const range = opt('range') ? opt('range').split(',').map(Number) : null; console.log(ts(), `>>> creator: "${then}" range=${JSON.stringify(range)}`); await post(`/api/projects/${id}/messages`, { text: then, range }); }
          else finished(ev.patch.status);
        }
      }
    }
  }
})();
const status = await done;
const p = await (await fetch(`${BASE}/api/projects/${id}`)).json();
console.log(ts(), 'FINAL', status, 'versions:', p.versions.map((v) => `v${v.v} ${v.duration}s`).join(', '));
console.log('TIMING', p.timing.transitions.map((t) => `${t.from}→${t.to} ${(t.ms / 1000).toFixed(1)}s`).join(' | '));
console.log('PROJECT', id);
process.exit(status === 'done' && p.versions.length > 0 ? 0 : 1);
