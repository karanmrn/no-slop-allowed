#!/usr/bin/env node
// cut36-studio — stdio MCP server for everything in the Cut36 crew except Blender (see mcp/blender.js):
// 2D motion graphics, footage looks and compositing, edit analysis, the discovery engine, and
// "direct a whole film" through a running Cut36 app.
//   node mcp/studio.js
import path from 'node:path';
import fs from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ROOT, ensureDir, round } from '../server/util.js';
import { renderMotion, motionStill, listMotionTemplates, closeMotionBrowser, STYLE_KITS } from '../engines/motion/index.js';
import { composeShot, assemble, listLooks } from '../engines/ffmpeg/compose.js';
import { probe, detectCuts, cutsToShots, detectBeats, contactSheet } from '../engines/ffmpeg/core.js';
import { loadLibrary, analyzeReference } from '../server/library.js';
import { signalScore, searchLive, fetchUrl, downloadReference, rank, SIGNAL_WEIGHTS } from '../server/scout.js';

const OUT = ensureDir(process.env.CUT36_OUT_DIR ? path.resolve(process.env.CUT36_OUT_DIR) : path.join(ROOT, '.tools', 'tmp', 'studio'));
const APP = process.env.CUT36_URL || 'http://127.0.0.1:3636';
const server = new McpServer({ name: 'cut36-studio', version: '0.1.0' });
const json = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: JSON.stringify({ ok: false, error: e?.message || String(e), detail: e?.stderrTail || '' }, null, 2) }] });
const wrap = (fn) => async (a, extra) => { try { return json(await fn(a || {}, extra)); } catch (e) { return fail(e); } };
const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const frame = {
  width: z.number().int().optional().describe('default 720'), height: z.number().int().optional().describe('default 1280 (9:16)'),
  fps: z.number().optional().describe('default 30'), duration: z.number().optional().describe('seconds, default 3'),
};
const dims = (a) => ({ width: a.width || 720, height: a.height || 1280, fps: a.fps || 30, duration: a.duration || 3 });

// ---- motion graphics
server.tool('motion_list_templates', 'List the 2D motion-graphics templates (id, what it shows, props, whether it can render with alpha) and the style kits. Compositions are authored on a 1080x1920 canvas.', {},
  wrap(async () => ({ styles: Object.values(STYLE_KITS).map((s) => ({ id: s.id, description: s.description })), templates: await listMotionTemplates() })));
server.tool('motion_render', 'Render a motion-graphics shot to video. Use a template + props, OR author a custom composition with html/css/js: js is the body of build(ctx) with { root, props, tl, gsap, W, H, fps, duration, style, h, onFrame } in scope — put ALL animation on the paused GSAP timeline `tl` (seconds) or use onFrame((t)=>…); never timers. alpha=true renders a transparent PNG sequence for compositing over footage.',
  { template: z.string().optional(), props: z.record(z.any()).optional(), html: z.string().optional(), css: z.string().optional(), js: z.string().optional(), style: z.string().optional().describe('style kit id, default noir'), alpha: z.boolean().optional(), out: z.string().optional(), ...frame },
  wrap(async (a) => { const d = dims(a); const outFile = path.resolve(a.out || path.join(OUT, `motion-${stamp()}.mp4`)); const r = await renderMotion({ template: a.template, props: a.props, html: a.html, css: a.css, js: a.js, style: a.style }, { ...d, outFile, alpha: !!a.alpha }); return { ok: true, file: r.file, framesDir: r.framesDir, frames: r.frames, seconds: r.seconds, renderMs: r.renderMs, lint: r.lint, pageErrors: r.pageErrors }; }));
server.tool('motion_still', 'Render ONE frame of a motion composition as PNG at a given time — a fast look check. Returns layout lint (clipped text, platform-UI overlap, tiny type).',
  { template: z.string().optional(), props: z.record(z.any()).optional(), html: z.string().optional(), css: z.string().optional(), js: z.string().optional(), style: z.string().optional(), time: z.number().optional().describe('seconds, default 1'), alpha: z.boolean().optional(), out: z.string().optional(), ...frame },
  wrap(async (a) => { const d = dims(a); const r = await motionStill({ template: a.template, props: a.props, html: a.html, css: a.css, js: a.js, style: a.style }, { ...d, time: a.time ?? 1, alpha: !!a.alpha, outFile: path.resolve(a.out || path.join(OUT, `still-${stamp()}.png`)) }); return { ok: true, ...r }; }));

// ---- footage: looks, compositing, assembly
server.tool('looks_list', 'List the stylised looks that can be applied to footage (pixelate, 1-bit dither, thermal, chrome, VHS…).', {}, wrap(async () => ({ looks: await listLooks() })));
server.tool('shot_compose', 'Composite one shot from a stack of layers (bottom → top) and encode it. Layer: { type: "video"|"image"|"frames"|"color", src, in, speed, look, zoom:[from,to], rect:"full"|"top"|"bottom"|"card"|[x,y,w,h] (0-1), radius, opacity, audio, color }. "frames" is an alpha PNG sequence dir from motion_render.',
  { layers: z.array(z.record(z.any())), transition: z.enum(['cut', 'flash', 'fade']).optional(), out: z.string().optional(), ...frame },
  wrap(async (a) => { const d = dims(a); const r = await composeShot({ layers: a.layers, transition: a.transition }, { ...d, outFile: path.resolve(a.out || path.join(OUT, `shot-${stamp()}.mov`)), workDir: OUT }); return { ok: true, ...r }; }));
server.tool('film_assemble', 'Concatenate rendered shots into a film, optionally with a music bed (auto-ducked under speech).',
  { shots: z.array(z.string()).describe('shot files from shot_compose, in order'), music: z.string().optional(), musicStart: z.number().optional(), hasVoice: z.boolean().optional(), out: z.string().optional() },
  wrap(async (a) => { const durs = await Promise.all(a.shots.map((f) => probe(f).then((p) => p.duration))); return { ok: true, ...(await assemble({ shots: a.shots, music: a.music ? { file: a.music, start: a.musicStart || 0 } : null, hasVoice: !!a.hasVoice, duration: round(durs.reduce((x, y) => x + y, 0), 3), outFile: path.resolve(a.out || path.join(OUT, `film-${stamp()}.mp4`)) })) }; }));

// ---- analysis
server.tool('edit_analyze', 'Measure a video\'s edit: duration, cut times, shot list, pacing, and (optionally) the beat grid of its audio and a labelled contact sheet you can look at.',
  { file: z.string(), beats: z.boolean().optional(), contactSheet: z.boolean().optional() },
  wrap(async (a) => { const meta = await probe(a.file); const cuts = await detectCuts(a.file); const shots = cutsToShots(cuts, meta.duration); const out = { ...meta, cuts, shots, cutsPer10s: round((cuts.length / meta.duration) * 10, 1) }; if (a.beats) out.beats = await detectBeats(a.file); if (a.contactSheet) out.sheet = await contactSheet(a.file, shots.slice(0, 24).map((s) => round(s.start + s.dur / 2, 2)), path.join(OUT, `sheet-${stamp()}.jpg`), { cols: 6, cellW: 220 }); return out; }));

// ---- discovery
server.tool('library_list', 'List the reference library: each reference\'s named format, the edit types it can carry, engagement metrics and its signal score with the working shown.', {},
  wrap(async () => ({ weights: SIGNAL_WEIGHTS, references: loadLibrary().map((r) => ({ id: r.id, title: r.title, creator: r.creator, platform: r.platform, source: r.source, category: r.category, file: r.file, format: r.analysis?.format || null, pacing: r.analysis?.pacing || null, metrics: r.metrics, signal: signalScore(r.metrics) })) })));
server.tool('scout_rank', 'Format identification + ranking: given a brief and the edit type wanted (treatments | hype | talking | motion | launch), rank the library by construction fit first, then signal (shares+reposts, views÷followers outlier, comments, likes).',
  { brief: z.string(), editType: z.enum(['treatments', 'hype', 'talking', 'motion', 'launch']).optional(), hasFootage: z.boolean().optional() },
  wrap(async (a) => { const fmt = { treatments: 'human_led', hype: 'human_led', talking: 'human_led', motion: 'motion_graphics', launch: 'launch' }[a.editType]; const r = await rank({ brief: a.brief, intake: { editType: a.editType, format: fmt }, candidates: loadLibrary(), hasFootage: !!a.hasFootage }); return r.slice(0, 6).map((x) => ({ id: x.ref.id, title: x.ref.title, format: x.format, fit: x.fit, why: x.why, signal: x.signal.score, coverage: x.signal.coverage, notes: x.signal.notes, score: x.score })); }));
server.tool('scout_search_live', 'Search for live short-form reference edits (e.g. "poster boy 2hollis edit") and return them with views, likes, comments, follower counts and a signal score. Does not download.',
  { queries: z.array(z.string()).min(1).max(3) },
  wrap(async (a) => (await searchLive(a.queries)).map((r) => ({ ...r, signal: signalScore(r.metrics) })).sort((x, y) => y.signal.score - x.signal.score)));
server.tool('scout_fetch', 'Fetch one post by URL (TikTok, Instagram, X, YouTube): its engagement numbers, and optionally download it into the library and analyse its edit.',
  { url: z.string(), download: z.boolean().optional() },
  wrap(async (a) => { const r = await fetchUrl(a.url); if (!a.download) return { ...r, signal: signalScore(r.metrics) }; const saved = await downloadReference(r); saved.analysis = await analyzeReference(saved); return { ...saved, signal: signalScore(saved.metrics) }; }));

// ---- direct a whole film through the running app
const api = async (p, init) => { const r = await fetch(APP + p, init); const j = await r.json(); if (!r.ok) throw new Error(j.error || `${p} → ${r.status}`); return j; };
server.tool('film_direct', `Hand a brief (and optional local media files) to a running Cut36 app (${APP}) and let the director run the whole pipeline. Returns the project id; poll film_status. In autonomous mode it only pauses to ask for connectors that are switched off — pass approveConnectors to pre-approve.`,
  { brief: z.string().optional(), files: z.array(z.string()).optional(), autonomous: z.boolean().optional(), approveConnectors: z.boolean().optional() },
  wrap(async (a) => {
    const uploads = [];
    for (const f of a.files || []) uploads.push((await api('/api/uploads', { method: 'POST', body: fs.readFileSync(f), headers: { 'x-filename': encodeURIComponent(path.basename(f)) } })).id);
    if (a.approveConnectors) for (const id of ['motion', 'blender', 'scout']) await api(`/api/connectors/${id}`, { method: 'POST', body: JSON.stringify({ enabled: true }) });
    const { id } = await api('/api/projects', { method: 'POST', body: JSON.stringify({ brief: a.brief || '', uploads, autonomous: a.autonomous !== false }) });
    return { ok: true, project: id, open: `${APP}/#/p/${id}` };
  }));
server.tool('film_status', 'Status of a Cut36 project: state, anything it is waiting on you for, the shot map with engines, versions, the critic\'s notes and per-transition timings.', { project: z.string() },
  wrap(async (a) => { const p = await api(`/api/projects/${a.project}`); const waiting = p.thread.filter((i) => i.status === 'waiting').map((i) => ({ itemId: i.id, type: i.type, title: i.title, requests: i.requests, questions: i.questions, candidates: i.candidates?.map((c) => ({ id: c.id, title: c.title, fit: c.fit })) })); return { id: p.id, title: p.title, status: p.status, state: p.state, waiting, shots: p.shots.map((s) => ({ id: s.id, start: s.start, dur: s.dur, label: s.label, engines: s.engines, status: s.status })), versions: p.versions, critique: p.thread.filter((i) => i.type === 'critique').slice(-1)[0] || null, timing: p.timing }; }));
server.tool('film_answer', 'Answer something a Cut36 project is waiting on (a connector request, the tap-form, a reference pick). value: for connectors { blender: true, … }; for a form { editType, vibe, length, song } or { surprise: true }; for references the reference id.',
  { project: z.string(), itemId: z.string(), value: z.any() }, wrap(async (a) => api(`/api/projects/${a.project}/answers`, { method: 'POST', body: JSON.stringify({ itemId: a.itemId, value: a.value }) })));
server.tool('film_revise', 'Ask the director to change part of a finished cut. range is [startSeconds, endSeconds] or omitted for a general note.',
  { project: z.string(), text: z.string(), range: z.array(z.number()).length(2).optional() }, wrap(async (a) => api(`/api/projects/${a.project}/messages`, { method: 'POST', body: JSON.stringify({ text: a.text, range: a.range || null }) })));

process.on('SIGINT', async () => { await closeMotionBrowser(); process.exit(0); });
await server.connect(new StdioServerTransport());
