// Cut36 local server: JSON API + SSE + media (with Range) + the static studio UI.
import { parseCommands, ART_STYLES } from './direction.js';
import { listPlaybooks, savePlaybook } from './playbooks.js';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, DATA_DIR, LIBRARY_DIR, ensureDir } from './util.js';
import { connectorStates, loadSettings, saveSettings, setConnector, detectConnectors } from './connectors.js';
import { saveUpload, publicUpload, createProject, loadProject, listProjects, projectRow, publicProject, deleteProject, saveProject, mediaUrl } from './store.js';
import { ensureRun, getRun } from './pipeline.js';
import { loadLibrary, ensureThumb, CATEGORIES, thumbPath } from './library.js';
import { signalScore } from './scout.js';
import { hasKey } from './llm.js';
import { discover } from './discovery.js';
import { status as budgetStatus } from './budget.js';

const PORT = Number(process.env.PORT || process.env.CUT36_PORT || 3636);
const HOST = process.env.CUT36_HOST || '127.0.0.1';
const UI_DIR = path.join(ROOT, 'ui');
ensureDir(DATA_DIR);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

const json = (res, code, data) => { const body = JSON.stringify(data); res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(body); };
async function readBody(req, limit = 2 * 1024 * 1024) { let s = ''; for await (const c of req) { s += c; if (s.length > limit) throw new Error('body too large'); } return s ? JSON.parse(s) : {}; }

/** Serve a file from inside `root` with Range support (video seeking needs it). */
function sendFile(req, res, root, rel) {
  const file = path.resolve(root, '.' + path.sep + rel);
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': root === UI_DIR ? 'no-cache' : 'private, max-age=3600' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2] || 0));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
      if (start > end || start >= st.size) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'content-length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function lanUrl() {
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) return `http://${i.address}:${PORT}`;
  return null;
}

async function libraryPayload() {
  const refs = loadLibrary();
  await Promise.all(refs.map((r) => ensureThumb(r).catch(() => null)));
  return refs.map((r) => {
    const a = r.analysis; const signal = signalScore(r.metrics);
    return { id: r.id, title: r.title, creator: r.creator, platform: r.platform, source: r.source, pool: r.pool, category: r.category, role: r.role || null, essence: r.essence || null,
      thumb: mediaUrl(thumbPath(r)), video: mediaUrl(r.file), duration: r.duration || a?.duration || null,
      metrics: { views: null, likes: null, comments: null, shares: null, reposts: null, followers: null, ...r.metrics },
      signal: { score: signal.score, coverage: signal.coverage, notes: signal.notes, parts: signal.parts },
      format: a?.format || null,
      analysis: a ? { layout: a.layout, grammar: a.grammar, transferable: a.transferable, pacing: a.pacing, shotCount: a.shotCount, engineMix: a.engineMix, software: a.software, whyItWorks: a.whyItWorks, styleKit: a.styleKit } : null };
  });
}

const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

route('GET', '/api/bootstrap', async (req, res) => {
  json(res, 200, { settings: loadSettings(), connectors: await connectorStates(), projects: listProjects().map(projectRow), categories: Object.values(CATEGORIES), playbooks: listPlaybooks(), styles: Object.entries(ART_STYLES).map(([id, v]) => ({ id, label: v.label })), ready: hasKey(), shareUrl: HOST === '0.0.0.0' ? lanUrl() : null, version: '0.1.0' });
});
route('POST', '/api/uploads', async (req, res) => {
  const name = decodeURIComponent(String(req.headers['x-filename'] || 'upload'));
  try { json(res, 200, publicUpload(await saveUpload(req, name))); } catch (e) { json(res, 400, { error: e.message }); }
});
route('POST', '/api/projects', async (req, res) => {
  const body = await readBody(req);
  if (!hasKey()) return json(res, 400, { error: 'No fal key configured. Add FAL_KEY=… to the .env file next to the app, then restart.' });
  if (!String(body.brief || '').trim() && !(body.uploads || []).length) return json(res, 400, { error: 'Give me a brief, a clip, or both.' });
  if (typeof body.autonomous === 'boolean') saveSettings({ autonomous: body.autonomous });
  // studio commands typed with the brief: /surprise-me, /style <name>, /playbook <name>
  const cmd = parseCommands(body.brief);
  if ((cmd.surprise || cmd.style || cmd.playbook) && !cmd.text && !(body.uploads || []).length) return json(res, 400, { error: 'Tell me what the film is for after the command — a product name and its link is enough.' });
  const p = createProject({ brief: cmd.text || body.brief, uploads: body.uploads || [], autonomous: body.autonomous ?? loadSettings().autonomous });
  const run = ensureRun(p);
  if (cmd.surprise) run.surprise = true; if (cmd.style) run.style = cmd.style; if (cmd.playbook) run.playbook = cmd.playbook;
  if (body.surprise) run.surprise = true; if (body.style) run.style = String(body.style); if (body.playbook) run.playbook = String(body.playbook);
  run.item({ type: 'user', text: p.brief, attachments: p.assets.map((a) => ({ name: a.name, kind: a.kind, thumb: mediaUrl(a.thumbFile) })), range: null });
  run.start();
  json(res, 200, { id: p.id });
});
route('GET', '/api/projects/:id', async (req, res, { id }) => {
  const run = getRun(id); const p = run ? run.p : loadProject(id);
  if (!p) return json(res, 404, { error: 'project not found' });
  // a project that was mid-run when the app closed cannot resume by itself
  if (!run && (p.status === 'running' || p.status === 'waiting')) { p.status = 'stopped'; saveProject(p); }
  json(res, 200, publicProject(p));
});
route('GET', '/api/projects/:id/events', async (req, res, { id }) => {
  const p = getRun(id)?.p || loadProject(id);
  if (!p) return json(res, 404, { error: 'project not found' });
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write(': connected\n\n');
  const run = ensureRun(p);
  const send = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const off = run.subscribe(send);
  const ping = setInterval(() => send({ type: 'ping' }), 20000);
  req.on('close', () => { off(); clearInterval(ping); });
});
route('POST', '/api/projects/:id/messages', async (req, res, { id }) => {
  const p = getRun(id)?.p || loadProject(id);
  if (!p) return json(res, 404, { error: 'project not found' });
  const body = await readBody(req);
  const text = String(body.text || '').trim();
  if (!text) return json(res, 400, { error: 'Say what should change.' });
  const run = ensureRun(p);
  const range = Array.isArray(body.range) && body.range.length === 2 ? [Number(body.range[0]), Number(body.range[1])].sort((a, b) => a - b) : null;
  run.item({ type: 'user', text, attachments: [], range });
  run.message({ text, range });
  json(res, 200, { ok: true });
});
route('POST', '/api/projects/:id/answers', async (req, res, { id }) => {
  const run = getRun(id);
  const body = await readBody(req);
  if (!run || !run.answer(body.itemId, body.value)) return json(res, 409, { error: 'That question is no longer waiting for an answer.' });
  json(res, 200, { ok: true });
});
route('GET', '/api/playbooks', async (req, res) => json(res, 200, { playbooks: listPlaybooks(), styles: Object.entries(ART_STYLES).map(([id, v]) => ({ id, label: v.label })) }));
route('POST', '/api/projects/:id/playbook', async (req, res, { id }) => {
  const body = await readBody(req); const p = loadProject(id); if (!p) return json(res, 404, { error: 'No such project.' });
  const run = ensureRun(p); if (!run.x?.shots?.length) return json(res, 400, { error: 'There is no finished film here to learn from yet.' });
  const pb = savePlaybook(run, body.name); run.say(`Saved the way this film was made as the playbook **${pb.name}**. Start any brief with \`/playbook ${pb.slug}\` to make another film the same way.`);
  json(res, 200, { playbook: { name: pb.name, slug: pb.slug }, playbooks: listPlaybooks() });
});
route('POST', '/api/projects/:id/stop', async (req, res, { id }) => { getRun(id)?.stop(); json(res, 200, { ok: true }); });
route('PATCH', '/api/projects/:id', async (req, res, { id }) => {
  const run = getRun(id); const p = run ? run.p : loadProject(id);
  if (!p) return json(res, 404, { error: 'project not found' });
  const body = await readBody(req);
  if (typeof body.title === 'string' && body.title.trim()) { if (run) run.patch({ title: body.title.trim().slice(0, 80) }); else { p.title = body.title.trim().slice(0, 80); saveProject(p); } }
  json(res, 200, publicProject(p));
});
route('DELETE', '/api/projects/:id', async (req, res, { id }) => { getRun(id)?.stop(); deleteProject(id); json(res, 200, { ok: true }); });
route('POST', '/api/connectors/:id', async (req, res, { id }) => { const body = await readBody(req); setConnector(id, !!body.enabled); json(res, 200, { connectors: await connectorStates() }); });
route('GET', '/api/connectors', async (req, res) => json(res, 200, { connectors: await connectorStates() }));
route('POST', '/api/settings', async (req, res) => { const body = await readBody(req); const patch = {}; if (typeof body.autonomous === 'boolean') patch.autonomous = body.autonomous; if (body.quality) patch.quality = body.quality; json(res, 200, { settings: saveSettings(patch) }); });
route('GET', '/api/library', async (req, res) => json(res, 200, await libraryPayload()));
// Trend-discovery adapter over HTTP (signal contract v1, see desktop/DESIGN.md)
route('POST', '/api/discover', async (req, res) => { const b = await readBody(req); json(res, 200, await discover({ brief: b.brief, format: b.format, editType: b.edit_type || b.editType, song: b.recording || b.song, windowDays: b.window_days ?? b.windowDays, live: !!b.live, hasFootage: !!b.has_footage, runId: b.run_id, inputVersion: b.input_version })); });
route('GET', '/api/budget', async (req, res) => json(res, 200, await budgetStatus()));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);
  try {
    if (p.startsWith('/api/')) {
      for (const r of routes) { if (r.method !== req.method) continue; const m = r.re.exec(p); if (m) return await r.fn(req, res, m.groups || {}, url); }
      return json(res, 404, { error: 'no such endpoint' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (p.startsWith('/media/')) return sendFile(req, res, DATA_DIR, p.slice('/media/'.length));
    if (p.startsWith('/refs/')) return sendFile(req, res, LIBRARY_DIR, p.slice('/refs/'.length));
    const rel = p === '/' ? 'index.html' : p.slice(1);
    if (fs.existsSync(path.join(UI_DIR, rel)) && fs.statSync(path.join(UI_DIR, rel)).isFile()) return sendFile(req, res, UI_DIR, rel);
    return sendFile(req, res, UI_DIR, 'index.html'); // client-side routes
  } catch (e) {
    console.error('[http]', req.method, p, e);
    if (!res.headersSent) json(res, 500, { error: String(e.message || e) }); else res.end();
  }
});

export function startServer() {
  return new Promise((resolve) => {
    server.listen(PORT, HOST, async () => {
      const det = await detectConnectors();
      console.log(`CUT36_READY http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
      console.log(`  connectors: ${Object.entries(det).map(([k, v]) => `${k}=${v.installed ? v.version : 'missing'}`).join('  ')}`);
      resolve({ port: PORT, url: `http://localhost:${PORT}` });
    });
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) startServer();
