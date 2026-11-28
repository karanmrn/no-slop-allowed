// The run: one project's state machine.
//
//   intake → [form] → scouting → [reference] → pitching → planning → [connectors] → producing
//          → assembling → critiquing → revising → done          ([bracketed] states wait on the creator)
//
// Every state change is timed (project.timing) so slow transitions are visible and fixable.
// Work that does not depend on an answer keeps going while the run is waiting.
// An unattended run (the brief runner) never waits: it takes its own recommended answer and records that it did.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA_DIR, ensureDir, readJson, writeJson, uid, round, fmtTime } from './util.js';
import { saveProject, projectDir, planFile, mediaUrl, startPrep, getUpload, publicProject } from './store.js';
import { connectorStates, loadSettings, setConnector } from './connectors.js';
import { scout, fetchComments, readAudience, urlsIn, recentChoices, rememberChoice } from './scout.js';
import { ensureThumb, analyzeReference, thumbPath } from './library.js';
import * as D from './director.js';
import { renderShot, prepare, shotEngines, resolveMusic, beatsFor, assembleVersion, resolveStyle } from './producer.js';
import { critique } from './critic.js';
import { warmMotion, motionStill } from '../engines/motion/index.js';
import * as C from './cinema.js';
import { falStill } from './producer.js';
import { Trace, withTrace, step as tstep, tool as ttool, currentTrace } from './trace.js';
import { parseBrief, researchUrl, assetSheet } from './research.js';
import { setRunKeyProvider, genSpeech, transcribe, falStats } from './fal.js';
import { chatJson, MODELS, llmStats } from './llm.js';
import { spentOn, status as budgetStatus } from './budget.js';
import { contactSheet } from '../engines/ffmpeg/core.js';

setRunKeyProvider(() => currentTrace()?.runKey);

const runs = new Map();
export const getRun = (id) => runs.get(id) || null;
export function ensureRun(project) { let r = runs.get(project.id); if (!r) { r = new Run(project); runs.set(project.id, r); } return r; }

const ENGINE_NAMES = { ffmpeg: 'FFmpeg', motion: 'motion graphics', blender: 'Blender', fal: 'fal' };
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

class Stopped extends Error {}

export class Run {
  constructor(project) {
    this.p = project;
    this.x = readJson(planFile(project.id), {}) || {}; // internal: intake, slots, shots (with layers), style, music
    this.subs = new Set();
    this.waiters = new Map();
    this.stateAt = Date.now();
    this.startedAt = Date.now();
    this.busy = false;
    this.stopped = false;
    this.saveTimer = null;
    this.unattended = !!project.unattended;
    this.shared = {}; // per-run render state (anchor image for subject-locked sequences)
    const dir = projectDir(project.id);
    this.dirs = { root: dir, layers: ensureDir(path.join(dir, 'layers')), shots: ensureDir(path.join(dir, 'shots')), thumbs: ensureDir(path.join(dir, 'thumbs')), renders: ensureDir(path.join(dir, 'renders')), audio: ensureDir(path.join(dir, 'audio')), work: ensureDir(path.join(dir, 'work')) };
    this.dims = { W: 720, H: 1280, fps: 30 };
    this.trace = new Trace({ brief: project.briefFile || null });
    this.trace.runKey = project.id;
  }

  // ---- plumbing
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  emit(ev) { for (const fn of this.subs) { try { fn(ev); } catch {} } }
  save() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => { saveProject(this.p); writeJson(planFile(this.p.id), this.x); }, 150); }
  saveNow() { clearTimeout(this.saveTimer); saveProject(this.p); writeJson(planFile(this.p.id), this.x); }
  item(it) {
    if (!it.id) it.id = 'i_' + uid(8);
    if (!it.at) it.at = new Date().toISOString();
    const i = this.p.thread.findIndex((x) => x.id === it.id);
    if (i >= 0) this.p.thread[i] = it; else this.p.thread.push(it);
    this.emit({ type: 'item', item: it }); this.save();
    return it;
  }
  patch(patch) { Object.assign(this.p, patch); this.emit({ type: 'project', patch: 'assets' in patch ? { ...patch, assets: publicProject(this.p).assets } : patch }); this.save(); }
  say(text) { return this.item({ type: 'director', text }); }
  check() { if (this.stopped) throw new Stopped(); }
  setState(state, status = 'running') {
    const now = Date.now();
    if (this.p.state && this.p.state !== state) { this.p.timing.transitions.push({ from: this.p.state, to: state, ms: now - this.stateAt }); }
    this.stateAt = now;
    this.p.timing.totalMs = now - this.startedAt;
    this.patch({ state, status, timing: this.p.timing });
  }
  /** A collapsible group of crew steps in the thread. */
  phase(title) {
    const it = this.item({ type: 'steps', title, collapsed: false, steps: [] });
    const run = this;
    return {
      step(role, text) {
        const s = { id: 's_' + uid(6), role, text, status: 'running', ms: null, detail: null }; const t0 = Date.now();
        it.steps.push(s); run.item(it);
        return {
          update(t) { s.text = t; run.item(it); },
          done(detail) { s.status = 'done'; s.ms = Date.now() - t0; if (detail) s.detail = detail; run.item(it); },
          fail(detail) { s.status = 'failed'; s.ms = Date.now() - t0; s.detail = String(detail || '').slice(0, 300); run.item(it); },
          skip(detail) { s.status = 'skipped'; s.ms = 0; s.detail = detail || null; run.item(it); },
        };
      },
      close() { it.collapsed = true; run.item(it); },
    };
  }
  /** Post a waiting item and resolve when the creator answers it. Unattended runs answer themselves. */
  ask(it) {
    if (this.unattended) {
      const value = it.type === 'connectors' ? Object.fromEntries(it.requests.map((r) => [r.connector, true])) : it.type === 'form' ? { surprise: true } : it.type === 'references' ? it.chosen : null;
      const posted = this.item({ ...it, status: 'answered', answer: value, auto: true });
      ttool('unattended.auto_answer', { asked: it.type, title: it.title || null }, { answer: value });
      return Promise.resolve({ item: posted, value });
    }
    const posted = this.item({ ...it, status: 'waiting', answer: null });
    const prev = this.p.status;
    this.patch({ status: 'waiting' });
    return new Promise((resolve) => { this.waiters.set(posted.id, (value) => { this.waiters.delete(posted.id); this.patch({ status: prev === 'waiting' ? 'running' : prev }); resolve({ item: posted, value }); }); });
  }
  answer(itemId, value) { const w = this.waiters.get(itemId); if (!w) return false; w(value); return true; }
  stop() { this.stopped = true; for (const [, w] of this.waiters) w({ stopped: true }); }

  publicShots() {
    let t = 0;
    return this.x.shots.map((s, i) => {
      s.start = round(t, 3); t += s.dur;
      const { engines, primary } = shotEngines(s);
      const slot = this.x.slots?.[i];
      const st = this.x.status?.[s.id] || {};
      return { id: s.id, start: s.start, dur: s.dur, beat: s.beat, label: s.label, why: s.why, primary, engines, status: st.status || 'pending', progress: st.progress || 0, thumb: st.thumb || null, refStart: slot?.refStart ?? null, refDur: slot?.dur ?? null };
    });
  }
  pushShots() { this.patch({ shots: this.publicShots() }); }
  get brief() { return [this.p.brief, this.x.briefAddendum].filter(Boolean).join('\n'); }
  get video() { return this.p.assets.find((a) => a.kind === 'video'); }

  // ---- lifecycle
  async start() {
    if (this.busy) return; this.busy = true;
    await withTrace(this.trace, async () => {
      try {
        await this.intakePhase(); this.check();
        await this.scoutPhase(); this.check();
        await this.planPhase(); this.check();
        await this.connectorPhase(this.x.shots); this.check();
        await this.producePhase({ note: 'First cut' }); this.check();
        await this.critiquePhase(); this.check();
        this.finish();
      } catch (e) { this.fail(e); } finally { this.busy = false; this.writeTrace(); this.saveNow(); }
    });
  }
  fail(e) {
    if (e instanceof Stopped) { this.patch({ status: 'stopped' }); this.say('Stopped. Tell me how to pick it up.'); return; }
    console.error('[run]', this.p.id, e);
    this.item({ type: 'error', text: `I hit a problem while ${this.p.state === 'producing' ? 'rendering' : this.p.state}: ${String(e.message || e).split('\n')[0].slice(0, 220)}`, detail: String(e.stderrTail || e.stack || '').slice(0, 1500) });
    this.patch({ status: 'error' });
    ttool('run.error', { state: this.p.state }, { error: String(e.message || e).slice(0, 400) });
  }
  finish() {
    this.setState('done', 'done');
    this.x.timing = this.p.timing;
    this.say(`That's the cut. Click a shot on the timeline, or drag across any part of it, and tell me what should change.`);
  }
  finalFile() { const v = this.x.finalVersion || this.p.versions.length; return this.x.versionFiles?.[v] || null; }
  writeTrace() {
    const t = this.trace;
    t.finished_at = new Date().toISOString();
    const final = this.finalFile();
    t.output_video = final ? path.relative(process.cwd(), final) : null;
    t.meta = {
      system: 'Cut36', project: this.p.id, title: this.p.title, status: this.p.status,
      film: { type: this.x.intake?.editType || null, category: this.p.format, duration_s: this.p.versions.find((v) => v.v === (this.x.finalVersion || this.p.versions.length))?.duration ?? null, versions: this.p.versions.map((v) => ({ v: v.v, note: v.note, changed: v.changed })), chosen_version: this.x.finalVersion || this.p.versions.length || null, style: typeof this.x.styleKit === 'string' ? this.x.styleKit : this.x.styleKit?.id || null },
      reference: this.x.ref ? { id: this.x.ref.id, title: this.x.ref.title, url: this.x.ref.source, format: this.x.ref.analysis?.format?.name || null } : null,
      shots: (this.x.shots || []).map((s) => ({ id: s.id, start: s.start, dur: s.dur, beat: s.beat, label: s.label, why: s.why, engines: shotEngines(s).engines })),
      timing: this.p.timing,
      spend: { generation_usd_estimated: spentOn(this.p.id), reasoning_calls: llmStats.calls },
    };
    writeJson(path.join(this.dirs.root, 'traces.json'), t.toJSON());
    return path.join(this.dirs.root, 'traces.json');
  }

  // ---- 1. intake
  async intakePhase() {
    this.setState('intake');
    const ph = this.phase('Reading your material');
    const video = this.video;
    const parsed = parseBrief(this.p.brief);
    const promo = (parsed.isPromo || this.unattended) && !video ? { ...parsed, name: parsed.name || this.p.title } : null;
    this.x.promo = promo;
    // a promotion brief names a real thing: go and look at it before designing anything
    if (parsed.url && !video) {
      const st = ph.step('RESEARCHER', `Opening ${parsed.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}`);
      const res = await tstep('research.visit_site', { inputs: { url: parsed.url } }, () => researchUrl(parsed.url, path.join(this.dirs.root, 'research'), { onLog: (m) => st.update(cap(m)) }));
      let n = this.p.assets.length;
      for (const a of res.assets || []) this.p.assets.push({ id: 'a' + ++n, uploadId: null, name: path.basename(a.file), kind: 'image', path: a.file, duration: null, width: a.width || null, height: a.height || null, hasAudio: false, thumbFile: a.file, role: a.role, note: a.note });
      this.x.research = { url: parsed.url, title: res.title, description: res.description, headlines: res.headlines, products: res.products || [], palette: res.palette, blocked: res.blocked };
      const imgs = (res.assets || []).filter((a) => a.role === 'product image').length, caps = (res.assets || []).filter((a) => a.role.startsWith('site capture')).length;
      st[res.assets?.length ? 'done' : 'fail'](res.assets?.length ? `${imgs} product image${imgs === 1 ? '' : 's'}, ${caps} site capture${caps === 1 ? '' : 's'}${res.palette?.accent ? `, brand accent ${res.palette.accent}` : ''}.${res.blocked ? ' The site blocked a full visit, so captures are limited.' : ''}` : `Could not read the site (${res.error || 'blocked'}); working from the brief alone.`);
      this.patch({ assets: this.p.assets });
    }
    const st = ph.step('DIRECTOR', video ? 'Watching your clip' : this.p.assets.length ? 'Looking at what I have to work with' : this.p.brief ? 'Reading the brief' : 'Starting from nothing');
    if (!promo) warmMotion().catch(() => {});
    let sheet = null, sheetKind = 'footage', transcript = { text: '', words: [] };
    if (video) {
      const job = startPrep(getUpload(video.uploadId) || { ...video, id: video.uploadId });
      sheet = await job.sheet;
      // never hold intake hostage to transcription: use it only if it has already landed (it started at upload)
      transcript = await Promise.race([job.transcript, new Promise((r) => setTimeout(() => r(null), 250))]) || { text: '', words: [], pending: true };
      this.transcriptJob = job.transcript;
    } else if (this.p.assets.some((a) => a.kind === 'image')) { sheet = await assetSheet(this.p.assets, path.join(this.dirs.work, 'assets.jpg')).catch(() => null); sheetKind = 'assets'; }
    const recentTypes = recentChoices().map((h) => h.editType).filter(Boolean).slice(-3);
    const it = await D.intake({ brief: this.p.brief, assets: this.p.assets, sheet, sheetKind, transcript: transcript.text, autonomous: this.p.autonomous, promo, research: this.x.research, recentTypes });
    if (this.forceType && D.EDIT_TYPES[this.forceType]) { it.editType = this.forceType; it.format = D.EDIT_TYPES[this.forceType].format; }
    if (this.forceSeconds) it.targetSeconds = Math.max(6, Math.min(40, this.forceSeconds));
    // keep only assets the director judged usable, and remember what each one shows
    if (Array.isArray(it.assets) && it.assets.length) {
      const notes = Object.fromEntries(it.assets.map((a) => [a.id, a]));
      this.p.assets = this.p.assets.filter((a) => a.kind !== 'image' || !a.role || notes[a.id]?.usable !== false || a.role === 'logo');
      for (const a of this.p.assets) if (notes[a.id]?.shows) { a.note = `${notes[a.id].shows}${notes[a.id].best_for && notes[a.id].best_for !== 'skip' ? ` — best for: ${notes[a.id].best_for}` : ''}`; }
      this.patch({ assets: this.p.assets });
    }
    this.x.intake = it; this.x.transcript = transcript;
    st.done(`${it.read}${it.typeReason ? ` → ${D.EDIT_TYPES[it.editType].label}: ${it.typeReason}` : ''}`);
    this.patch({ title: it.title || this.p.title, format: it.format, editType: it.editType });
    this.say(it.say || it.read);
    const needsForm = !this.p.autonomous && !this.unattended && video && (!it.specific || !this.p.brief.trim());
    if (needsForm && it.form?.questions?.length) {
      ph.close();
      this.setState('form', 'waiting');
      const { item, value } = await this.ask({ type: 'form', title: it.form.title || 'What should this become?', questions: it.form.questions.map((q) => ({ multi: false, placeholder: null, recommended: null, options: [], ...q })), submitLabel: 'Make it', surpriseLabel: 'Surprise me' });
      this.check();
      this.item({ ...item, status: 'answered', answer: value });
      const { intake: next, addendum } = D.applyForm(it, value || {});
      this.x.intake = next; this.x.briefAddendum = addendum;
      this.patch({ format: next.format, editType: next.editType });
    } else ph.close();
  }

  // ---- 2. scout
  async scoutPhase() {
    this.setState('scouting');
    const it = this.x.intake;
    const ph = this.phase('Finding the reference');
    const conns = await connectorStates();
    let scoutOn = conns.find((c) => c.id === 'scout')?.enabled;
    const scoutInstalled = conns.find((c) => c.id === 'scout')?.installed;
    const links = urlsIn(this.x.promo ? '' : this.p.brief); // a promo brief's URL is the product, not a reference post
    if ((it.liveQueries?.length || links.length) && !scoutOn && scoutInstalled) {
      this.setState('connectors', 'waiting');
      const { item, value } = await this.ask({ type: 'connectors', title: 'Can I search for live references?', text: links.length ? `You pasted a link. I'd like to open it, read its numbers and study how it is cut.` : it.song ? `You named “${it.song}”. I'd like to find the edits of it that actually spread, and cut yours to the one that carried furthest.` : `I'd like to look at what is working right now for this format, not just the saved library.`,
        requests: [{ connector: 'scout', name: 'Web scout', role: 'Discovery', reason: links.length ? `Download ${links.length > 1 ? 'those posts' : 'that post'} with ${links.length > 1 ? 'their' : 'its'} views, likes, shares and comments, and measure the cuts.` : `Search ${it.liveQueries.map((q) => `“${q}”`).join(' and ')}, read views, likes, comments and follower counts, and download the strongest edits to study their cuts.`, shots: [], fallback: 'I stay with the ten curated references.', installed: true }] });
      this.check();
      this.item({ ...item, status: 'answered', answer: value });
      if (value?.scout) { if (!this.unattended) setConnector('scout', true); scoutOn = true; this.emit({ type: 'connectors' }); }
      this.setState('scouting');
    }
    const st = ph.step('SCOUT', scoutOn && links.length ? 'Opening your link' : scoutOn && it.liveQueries?.length ? `Searching live edits: ${it.liveQueries.join(' · ')}` : 'Identifying which reference format this brief needs');
    const hasFootage = !!this.video;
    const res = await tstep('scout.discover', { inputs: { edit_type: it.editType, has_footage: hasFootage, live: !!scoutOn, queries: it.liveQueries || [] } }, async () => {
      const r = await scout({ brief: this.brief, intake: it, hasFootage, brand: !!this.x.promo, liveEnabled: scoutOn, onLog: (m) => st.update(cap(m)) });
      r.__trace = { pool: r.pool, live_found: r.live, ranked: r.ranked.slice(0, 6).map((x) => ({ id: x.ref.id, title: x.ref.title, format: x.format, fit: x.fit, why: x.why, signal: x.signal.score, signal_coverage: x.signal.coverage, signal_notes: x.signal.notes, metrics: x.ref.metrics, score: x.score })) };
      return r;
    });
    const top = res.ranked.slice(0, 4);
    this.x.sound = res.sound || null;
    await Promise.all(top.map((r) => ensureThumb(r.ref)));
    st.update(`Ranked ${res.ranked.length} references: format fit first, then spread, outlier reach, comments and likes`);
    st.done(`Pool: ${res.pool}. Best format match: ${top[0].format || top[0].ref.title} — “${top[0].ref.title}” (fit ${top[0].fit}, signal ${top[0].signal.score}).`);
    const candidates = top.map((r) => ({ id: r.ref.id, title: r.ref.title, creator: r.ref.creator, platform: r.ref.platform, thumb: mediaUrl(thumbPath(r.ref)), video: mediaUrl(r.ref.file), duration: r.ref.duration, category: r.ref.category, format: r.format, fit: r.fit, why: r.why, metrics: { views: null, likes: null, comments: null, shares: null, reposts: null, followers: null, ...r.ref.metrics }, signal: { score: r.signal.score, coverage: r.signal.coverage, notes: r.signal.notes, parts: r.signal.parts } }));
    const reasonFor = (r) => `${r.why} ${r.signal.notes[0] ? cap(r.signal.notes[0]) + '.' : ''}`.trim();
    let chosen = top[0];
    if (this.forceRef) { const pinned = res.ranked.find((r) => r.ref.id === this.forceRef); if (pinned) { chosen = pinned; if (!top.includes(pinned)) { top.unshift(pinned); candidates.unshift({ id: pinned.ref.id, title: pinned.ref.title, creator: pinned.ref.creator, platform: pinned.ref.platform, thumb: mediaUrl(thumbPath(pinned.ref)), video: mediaUrl(pinned.ref.file), duration: pinned.ref.duration, category: pinned.ref.category, format: pinned.format, fit: pinned.fit, why: pinned.why, metrics: { views: null, likes: null, comments: null, shares: null, reposts: null, followers: null, ...pinned.ref.metrics }, signal: { score: pinned.signal.score, coverage: pinned.signal.coverage, notes: pinned.signal.notes, parts: pinned.signal.parts } }); } } }
    const base = { type: 'references', title: 'Reference', pool: res.pool, candidates, chosen: chosen.ref.id, reason: (this.forceRef && chosen.ref.id === this.forceRef ? 'Pinned by the creator. ' : '') + reasonFor(chosen) };
    if (this.p.autonomous || this.unattended) this.item({ ...base, status: 'auto' });
    else {
      this.setState('reference', 'waiting');
      const { item, value } = await this.ask(base);
      this.check();
      chosen = top.find((r) => r.ref.id === value) || top[0];
      this.item({ ...item, status: 'answered', answer: chosen.ref.id, chosen: chosen.ref.id, reason: reasonFor(chosen) });
      this.setState('scouting');
    }
    const ref = chosen.ref;
    const an = ph.step('ANALYST', `Measuring the edit of “${ref.title}”`);
    if (!ref.analysis) ref.analysis = await analyzeReference(ref);
    const a = ref.analysis;
    an.done(`${a.format?.name ? a.format.name + ': ' : ''}${a.shotCount} shots, median ${a.pacing.median}s, ${a.pacing.cutsPer10s} cuts per 10s. ${cap(a.layout)}.`);
    ttool('analyst.reference_grammar', { reference: ref.id, file: ref.file }, { format: a.format, layout: a.layout, pacing: a.pacing, shot_count: a.shotCount, engine_mix: a.engineMix, transferable: a.transferable });
    // what did its audience actually react to? (only where comments are readable)
    if (ref.pool === 'live') {
      this.audienceJob = (async () => { const comments = await fetchComments(ref); const aud = await readAudience(ref, comments).catch(() => null); if (aud?.findings?.length) { ref.audienceNotes = aud.findings; ref.metrics.commentSentiment = aud.sentiment; } return aud; })().catch(() => null);
    }
    this.x.ref = ref;
    this.patch({ reference: { id: ref.id, title: ref.title, creator: ref.creator, platform: ref.platform, video: mediaUrl(ref.file), thumb: candidates.find((c) => c.id === ref.id)?.thumb || null, duration: ref.duration || a.duration, cuts: a.cuts } });
    ph.close();
  }

  // ---- 3. pitches + shot map
  async planPhase() {
    this.setState('pitching');
    const it = this.x.intake; const ref = this.x.ref;
    const ph = this.phase('Planning the film');
    const cat = await D.catalog();
    const video = this.video;
    const audioAsset = this.p.assets.find((a) => a.kind === 'audio' && a.role !== 'voiceover');
    const falOn = (await connectorStates()).find((c) => c.id === 'fal')?.enabled;
    let voice = null;
    // UGC: the voiceover comes first — its spoken length sets the length of the film
    if (it.editType === 'ugc' && !video) {
      const vst = ph.step('DIRECTOR', 'Writing the voiceover');
      try {
        const script = await D.voiceover({ brief: this.brief, intake: it, research: this.x.research });
        vst.update('Recording the voiceover');
        const voFile = path.join(this.dirs.audio, 'voiceover.mp3');
        const vo = await tstep('voice.record', { inputs: { text: script.text, voice: script.voice } }, async () => { const r = await genSpeech(script.text, voFile, { voice: script.voice }); if (!r.words) { const t = await transcribe(voFile, { workDir: this.dirs.audio }); r.words = t.words; } return r; });
        const dur = vo.words.length ? vo.words[vo.words.length - 1].end : 14;
        this.p.assets.push({ id: 'vo', uploadId: null, name: 'voiceover.mp3', kind: 'audio', path: voFile, duration: dur, hasAudio: true, role: 'voiceover', note: script.text });
        voice = { asset: 'vo', kind: 'audio', words: vo.words, start: 0, text: script.text };
        this.x.voice = voice;
        it.targetSeconds = round(dur + 0.9, 2);
        vst.done(`“${script.text}” — ${script.voice}, ${dur.toFixed(1)}s`);
      } catch (e) { vst.fail(`No voiceover (${String(e.message).slice(0, 100)}); making a launch edit instead.`); it.editType = 'launch'; it.format = D.EDIT_TYPES.launch.format; this.patch({ editType: it.editType, format: it.format }); }
    }
    // a talking edit can only be as long as what was said: never run the timeline past the footage
    if (video && it.editType === 'talking') {
      const w0 = this.x.transcript?.words?.[0]?.start ?? 0;
      it.targetSeconds = Math.max(4, Math.min(it.targetSeconds, video.duration - Math.max(0, w0 - 0.15) - 0.15));
    }
    this.x.music = { prompt: it.musicPrompt || 'understated electronic pulse, confident, mid-tempo', needed: !audioAsset };
    // the soundtrack is needed before the cut for anything cut to the beat; start it now for everything else
    const wantsBeat = !video && (it.editType === 'launch' || it.editType === 'motion');
    const startMusic = () => (this.musicJob ||= resolveMusic({ assets: this.p.assets, plan: { music: this.x.music }, ref, sound: this.x.sound, intake: it, dirs: this.dirs, falOn, duration: it.targetSeconds + 1.5 }).then((m) => { this.x.musicFile = m; return m; }).catch(() => null));
    if (!video && !this.x.promo) startMusic();
    // brand films: the track's mood comes from intake so it can generate while the treatment is written
    if (this.x.promo && !video) startMusic();

    let slots = D.slotsFromReference(ref, it.targetSeconds);
    if (voice || (video && it.editType === 'talking')) slots = D.fitSlots(slots, it.targetSeconds);
    this.x.slots = slots;
    const pst = ph.step('DIRECTOR', 'Hearing two pitches for this edit');
    const [pitchList, beats, aud, music] = await Promise.all([
      D.pitches({ brief: this.brief, intake: it, ref, slots }),
      audioAsset ? beatsFor(audioAsset.path) : it.song && (ref.songMatch || this.x.sound) ? beatsFor((ref.songMatch ? ref : this.x.sound).file) : null,
      this.audienceJob || null,
      wantsBeat ? startMusic() : null,
    ]);
    this.check();
    pst.done(pitchList.map((p) => p.name).join(' · ') || 'no usable pitch; going with the reference as written');
    const pitchItem = this.item({ type: 'pitches', status: 'running', pitches: pitchList.map((p) => ({ id: p.id, name: p.name, logline: p.logline, moves: p.moves })), chosen: null, reason: null });
    if (aud?.findings?.length) ph.step('ANALYST', 'Reading what its viewers reacted to').done(aud.findings.map((f) => `${f.about}: ${f.editNote}`).join(' · '));
    // lock the cut to the track
    let grid = beats;
    if (wantsBeat && music?.file) { grid = await beatsFor(music.file); if (grid?.bpm) { slots = D.snapSlots(slots, grid); this.x.slots = slots; ph.step('EDITOR', 'Locking the cuts to the track').done(`${grid.bpm} bpm; ${slots.length} cuts moved onto the beat.`); ttool('audio.beat_grid', { file: music.file }, { bpm: grid.bpm, beats: grid.beats.length }); } }
    this.setState('planning');
    const mst = ph.step('DIRECTOR', `Mapping ${slots.length} reference slots onto ${this.x.promo ? 'the product' : 'your story'}`);
    let plan;
    const hasMusic = !!audioAsset || !!(it.song && (ref.songMatch || this.x.sound));
    if ((it.editType === 'treatments' || it.editType === 'hype') && video) {
      const { params } = await D.creativeParams({ brief: this.brief, intake: it, ref, pitchList, cat, count: it.editType === 'treatments' ? 9 : 4 });
      plan = it.editType === 'treatments' ? await D.planTreatments({ it, asset: video, params, cat, beats, hasMusic }) : await D.planHype({ it, asset: video, slots, params, cat, beats, hasMusic });
      plan.pitch = params.pitch; plan.pitchReason = params.pitchReason;
      // code-planned edits define their own slots (still paced by the reference where it has cuts)
      this.x.slots = it.editType === 'hype' && slots.length >= 5 ? slots.slice(0, plan.shots.length) : null;
      this.x.music = plan.music;
    } else if (this.x.promo && !video) {
      // A brand film is written as a treatment (concept, look, real shots) and then cut into the reference's slots.
      mst.update('Writing the treatment: one concept, one look, the shots');
      const { treatment: tr } = await C.treatment({ brief: this.brief, intake: it, research: this.x.research, assets: this.p.assets, ref, slots, voice });
      this.check();
      this.x.treatment = tr;
      const film = C.sequenceFilm({ tr, slots, assets: this.p.assets, voice, type: it.editType });
      ttool('director.treatment_resolved', { reference: ref.id, slots: slots.length }, { concept: tr.concept, look: tr.look, shots: tr.shots, sequence: tr.sequence, words: tr.words, end_card: tr.endCard });
      if (film.scenes.length) {
        const ast = ph.step('DESIGNER', `Authoring ${film.scenes.length} bespoke motion scene${film.scenes.length > 1 ? 's' : ''} in code`);
        const style = resolveStyle(film.styleKit);
        const results = await Promise.all(film.scenes.map((sc) => this.authorScene(sc, tr, style, film.shots)));
        ast.done(results.join(' · '));
      }
      plan = { ...film, pitch: null, pitchReason: tr.concept };
      if (it.editType !== 'motion') { D.energize(plan.shots, { beats: grid }); ttool('editor.energy_pass', { bpm: grid?.bpm || null }, { transitions: plan.shots.map((x) => x.transition) }); }
      this.x.music = plan.music;
      plan.note = `${tr.concept} ${tr.note || ''}`.trim();
    } else {
      let tr = this.x.transcript;
      if (it.editType === 'talking' && tr?.pending && this.transcriptJob) { mst.update('Waiting for the transcript of your clip'); tr = await this.transcriptJob; this.x.transcript = tr; mst.update(`Mapping ${slots.length} reference slots onto your story`); }
      const words = tr?.words || [];
      const speechStart = words.length ? Math.max(0, words[0].start - 0.15) : 0;
      const assets = this.p.assets.map((a) => ({ ...a, role: a.role || (a.kind === 'video' ? (words.length > 5 ? 'talking footage' : 'footage') : a.kind) }));
      const { plan: raw } = await D.planShots({ brief: this.brief, intake: it, ref, slots, pitchList, assets, transcript: video ? tr?.text : null, cat, research: this.x.research, voice, revisionNote: it.burnedInCaptions ? 'The creator\'s footage already has captions burned in — set "captions": false on every shot.' : null });
      if (it.burnedInCaptions) for (const sh of raw.shots || []) sh.captions = false;
      this.x.rawPlan = raw;
      plan = D.materializePlan({ plan: raw, slots, assets: this.p.assets, words, cat, speechStart, voice });
      if (it.editType === 'launch' && !video) D.energize(plan.shots, { beats: grid });
      if (raw.music?.prompt && !this.musicJob) this.x.music = plan.music;
    }
    this.check();
    plan.shots.forEach((s, i) => { s.id = 's' + (i + 1); });
    this.x.shots = plan.shots; this.x.styleKit = plan.styleKit; this.x.status = {}; this.x.cat = { motion: cat.motion.length, blender: cat.blender.length, looks: cat.looks.length };
    const chosenPitch = pitchList.find((p) => p.id === plan.pitch) || pitchList[0];
    this.item({ ...pitchItem, status: 'auto', chosen: chosenPitch?.id || null, reason: plan.pitchReason || null });
    const shots = this.publicShots();
    const mix = {}; for (const s of shots) for (const e of s.engines) mix[e] = (mix[e] || 0) + 1;
    const total = round(shots.reduce((a, s) => a + s.dur, 0), 1);
    const styleId = typeof plan.styleKit === 'string' ? plan.styleKit : plan.styleKit.id;
    mst.done(`${shots.length} shots, ${total}s — ${Object.entries(mix).map(([k, n]) => `${ENGINE_NAMES[k]} on ${n}`).join(', ')}. Style: ${styleId}${typeof plan.styleKit === 'object' ? ' in the brand\'s colours' : ''}.`);
    ttool('director.shot_map_resolved', { slots: slots.length, style: plan.styleKit }, { shots: plan.shots.map((s) => ({ id: s.id, dur: s.dur, beat: s.beat, label: s.label, why: s.why, layers: s.layers.filter((l) => !l.hidden).map((l) => ({ role: l.role, engine: l.engine, template: l.template, look: l.look, image: l.image, prompt: l.prompt, motion: l.motion, keep: l.keep || undefined, asset: l.asset, props: l.props })) })) });
    rememberChoice({ ref: ref.id, editType: it.editType, style: styleId, project: this.p.id });
    this.patch({ shots });
    this.item({ type: 'shotmap', title: 'Shot map', styleKit: styleId, note: plan.note || '' });
    if (plan.note) this.say(plan.note);
    ph.close();
  }

  /** Author one bespoke scene, check it actually builds and stays in frame, repair once if not. */
  async authorScene(sc, tr, style, shots) {
    let code = null, problems = null, ok = false;
    const layerOf = () => shots.find((x) => x.sceneId === sc.id)?.layers.find((l) => l.scene === sc.id);
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try { code = await C.authorScene({ shot: sc.shot, tr, brief: this.brief, research: this.x.research, duration: sc.duration, assets: this.p.assets, fix: attempt && code ? { ...code, problems } : null }); }
      catch (e) { problems = String(e.message); continue; }
      C.attachScene(shots, sc.id, code, this.p.assets, sc.shot);
      const layer = layerOf();
      try {
        const still = await motionStill({ html: layer.custom.html, css: layer.custom.css, js: layer.custom.js, props: layer.props, style, allowUnsafe: true }, { width: this.dims.W, height: this.dims.H, fps: this.dims.fps, duration: sc.duration, time: sc.duration * 0.72, outFile: path.join(this.dirs.work, `scene-${sc.id}-try${attempt + 1}.png`) });
        const bad = (still.lint || []).filter((l) => l.kind === 'clipped');
        ttool('motion.check_scene', { scene: sc.id, attempt: attempt + 1 }, { still: still.file, lint: still.lint });
        if (!bad.length) ok = true; else problems = `These texts are cut off by the 1080x1920 frame: ${bad.map((b) => `"${b.text}"`).join(', ')}. Reduce sizes or reflow so everything fits inside the safe area.`;
      } catch (e) { problems = `The scene failed to build in the browser: ${String(e.stderrTail || e.message).slice(0, 500)}`; layer.custom = null; ttool('motion.check_scene', { scene: sc.id, attempt: attempt + 1 }, { error: problems }); }
    }
    const layer = layerOf();
    return ok ? `${sc.id} ✓` : layer?.custom ? `${sc.id} kept with a layout warning` : `${sc.id} ✗ could not be built; using a typographic fallback`;
  }

  /** Shoot every distinct keyframe, let the critic judge them as a set, and reshoot the weak ones — before paying for video. */
  async keyframePass(ph) {
    const tr = this.x.treatment; if (!tr) return;
    const seen = new Set(); const layers = [];
    for (const s of this.x.shots) for (const l of s.layers) if (l.engine === 'fal' && l.clipId && !seen.has(l.clipId)) { seen.add(l.clipId); layers.push(l); }
    if (!layers.length) return;
    const st = ph.step('PRODUCER', `Shooting ${layers.length} keyframes from ${layers.some((l) => l.image) ? 'the real product images' : 'the treatment'}`);
    const ctx = this.renderCtx();
    await tstep('keyframes.shoot_and_review', { inputs: { shots: layers.map((l) => l.clipId) } }, async () => {
      const shoot = async (l) => { try { return await falStill(l, ctx); } catch (e) { return null; } };
      let files = await Promise.all(layers.map(shoot));
      const frames = layers.map((l, i) => ({ id: l.clipId, scene: l.prompt, path: files[i], kind: 'image' })).filter((f) => f.path);
      if (frames.length < 2) { st.done(`${frames.length} keyframe${frames.length === 1 ? '' : 's'} shot.`); return { shot: frames.length }; }
      st.update('Critic is judging the keyframes as a set');
      let rev = null;
      try { const sheet = await assetSheet(frames, path.join(this.dirs.work, 'keyframes.jpg')); rev = await C.reviewKeyframes({ sheet, frames, tr, brief: this.brief }); } catch (e) { rev = null; }
      const weak = (rev?.frames || []).filter((f) => f.ok === false && f.reshoot).slice(0, 2);
      for (const w of weak) {
        const l = layers.find((x) => x.clipId === w.id); if (!l) continue;
        const prompt = `${String(w.reshoot).slice(0, 420)}. ${tr.look}`;
        for (const s of this.x.shots) for (const x of s.layers) if (x.clipId === w.id) x.prompt = prompt;
      }
      if (weak.length) { st.update(`Reshooting ${weak.map((w) => w.id).join(', ')}: ${weak[0].issue}`); await Promise.all(layers.filter((l) => weak.some((w) => w.id === l.clipId)).map(shoot)); }
      st.done(`${frames.length} keyframes. ${rev?.verdict || ''}${weak.length ? ` Reshot ${weak.map((w) => `${w.id} (${w.issue})`).join('; ')}.` : ''}`);
      return { __trace: { keyframes: frames.map((f) => ({ id: f.id, file: f.path })), review: rev, reshot: weak.map((w) => w.id) } };
    });
  }

  // ---- 4. connectors the plan needs
  async connectorPhase(shots, { only } = {}) {
    const need = D.connectorsNeeded(only ? shots.filter((s) => only.includes(s.id)) : shots);
    const states = await connectorStates();
    const by = Object.fromEntries(states.map((c) => [c.id, c]));
    const missing = Object.keys(need).filter((id) => !by[id]?.enabled);
    if (!missing.length) return;
    const notInstalled = missing.filter((id) => !by[id]?.installed);
    const askable = missing.filter((id) => by[id]?.installed);
    const fallbackText = { blender: 'Those shots use their 2D motion-graphics version instead.', motion: 'Titles, captions and labels are left out; the cut is footage only.', fal: 'Generated shots become designed title cards.' };
    let declined = [...notInstalled];
    if (notInstalled.length) this.say(`${notInstalled.map((id) => by[id].name).join(' and ')} ${notInstalled.length > 1 ? "aren't" : "isn't"} installed on this machine, so I'm using the 2D alternative for ${notInstalled.flatMap((id) => need[id].shots).join(', ')}.`);
    if (askable.length) {
      this.setState('connectors', 'waiting');
      // keep working on everything that does not depend on the answer
      const independent = shots.filter((s) => Object.keys(D.connectorsNeeded([s])).every((id) => by[id]?.enabled));
      if (independent.length && !only && !this.unattended) this.prerender = this.renderShots(independent, { quiet: true }).catch(() => {});
      const why = { blender: () => `The reference does these beats in real 3D — depth, rotation, light on a surface. Faking it flat would lose the thing that makes the format work.`, motion: () => `Titles, captions and labels need to be animated and typeset frame by frame.`, fal: () => `Some shots need imagery that does not exist yet.` };
      const { item, value } = await this.ask({ type: 'connectors', title: askable.length > 1 ? 'I need a couple of apps for this cut' : `Can I turn ${by[askable[0]].name} on?`, text: `I mapped every shot to the tool that should make it. ${askable.length > 1 ? 'These are switched off' : 'This one is switched off'} — I'd rather ask than quietly work around it.`,
        requests: askable.map((id) => ({ connector: id, name: by[id].name, role: by[id].role, reason: `${why[id]?.() || ''} Used for: ${need[id].reasons.slice(0, 3).join('; ')}.`, shots: need[id].shots, fallback: fallbackText[id] || 'Those shots are simplified.', installed: true })) });
      this.check();
      this.item({ ...item, status: 'answered', answer: value });
      for (const id of askable) { if (value?.[id]) setConnector(id, true); else declined.push(id); }
      this.emit({ type: 'connectors' });
    }
    if (declined.length) { D.applyFallbacks(shots, declined); this.pushShots(); }
  }

  // ---- 5. render + assemble
  renderCtx() { return { ...this.dims, dirs: this.dirs, style: resolveStyle(this.x.styleKit), assets: this.p.assets, quality: loadSettings().quality, shared: this.shared }; }
  async renderShots(list) {
    this.x.status ||= {}; this.x.files ||= {}; this.x.lint ||= {};
    const ctx = this.renderCtx();
    let lastPush = 0;
    const push = (force) => { const now = Date.now(); if (force || now - lastPush > 350) { lastPush = now; this.pushShots(); } };
    const perEngine = {}; const notes = [];
    for (const s of list) this.x.status[s.id] = { ...(this.x.status[s.id] || {}), status: 'rendering', progress: 0.02 };
    push(true);
    // one-off work first: the anchor image and every Blender shot in a single warm process
    const prepNotes = await tstep('render.prepare', { inputs: { shots: list.map((s) => s.id) } }, () => prepare(list, { ...ctx, onShotProgress: (id, f) => { if (id && this.x.status[id]) { this.x.status[id].progress = Math.max(this.x.status[id].progress, round(f, 2)); push(); } } }));
    notes.push(...prepNotes);
    await Promise.all(list.map(async (s) => {
      const st = this.x.status[s.id];
      try {
        const res = await tstep(`render.${s.id}`, { inputs: { shot: s.id, label: s.label, beat: s.beat, duration: s.dur, why: s.why, layers: s.layers.filter((l) => !l.hidden).map((l) => `${l.role}:${l.engine}${l.template ? '/' + l.template : ''}`) } }, async () => { const r = await renderShot(s, { ...ctx, onProgress: (f) => { st.progress = Math.max(st.progress, round(f, 2)); push(); } }); r.__trace = { file: r.file, ms: r.ms, notes: r.notes, lint: r.lint }; return r; });
        this.x.files[s.id] = res.file; this.x.lint[s.id] = res.lint;
        Object.assign(st, { status: 'done', progress: 1, thumb: mediaUrl(res.thumb) });
        for (const [k, ms] of Object.entries(res.perEngine)) perEngine[k] = (perEngine[k] || 0) + ms;
        for (const n of res.notes) notes.push(`${s.id}: ${n}`);
      } catch (e) { Object.assign(st, { status: 'failed', progress: 0 }); notes.push(`${s.id} failed: ${String(e.message).slice(0, 140)}`); }
      push(true);
    }));
    return { perEngine, notes };
  }
  async producePhase({ note, changed }) {
    this.setState('producing');
    const v = this.p.versions.length + 1;
    const ph = this.phase(changed ? `Re-rendering ${changed.length} shot${changed.length > 1 ? 's' : ''}` : 'Rendering');
    const list = changed ? this.x.shots.filter((s) => changed.includes(s.id)) : this.x.shots;
    const duration = round(this.x.shots.reduce((a, s) => a + s.dur, 0), 3);
    const falOn = (await connectorStates()).find((c) => c.id === 'fal')?.enabled;
    const mst = this.x.musicFile === undefined && !changed ? ph.step('PRODUCER', 'Sorting out the soundtrack') : null;
    const musicJob = this.x.musicFile !== undefined ? Promise.resolve(this.x.musicFile) : (this.musicJob || resolveMusic({ assets: this.p.assets, plan: { music: this.x.music }, ref: this.x.ref, sound: this.x.sound, intake: this.x.intake, dirs: this.dirs, falOn, duration, onNote: (t) => mst?.update(cap(t)) }).then((m) => { this.x.musicFile = m; return m; }).catch(() => null));
    musicJob.then((m) => mst?.done(m ? `Using ${m.source}.` : 'No music: the footage audio carries it.'));
    const counts = {}; for (const s of list) { const p = shotEngines(s).primary; counts[p] = (counts[p] || 0) + 1; }
    const rst = ph.step('PRODUCER', `Rendering ${list.length} shot${list.length > 1 ? 's' : ''}: ${Object.entries(counts).map(([k, n]) => `${n} in ${ENGINE_NAMES[k]}`).join(', ')}`);
    if (this.prerender) { await this.prerender; this.prerender = null; }
    if (!changed) await this.keyframePass(ph);
    const { perEngine, notes } = await this.renderShots(list);
    this.check();
    const failed = list.filter((s) => this.x.status[s.id]?.status === 'failed');
    if (failed.length === list.length && !changed) { rst.fail(notes.join(' | ')); throw new Error(`every shot failed to render (${notes[0] || 'unknown error'})`); }
    rst.done([Object.entries(perEngine).filter(([, ms]) => ms > 0).map(([k, ms]) => `${ENGINE_NAMES[k]} ${(ms / 1000).toFixed(1)}s`).join(', '), ...notes].filter(Boolean).join(' · ') || null);
    this.setState('assembling');
    const est = ph.step('EDITOR', 'Assembling the cut');
    const music = await musicJob;
    const ok = this.x.shots.filter((s) => this.x.files[s.id] && fs.existsSync(this.x.files[s.id]));
    const outFile = path.join(this.dirs.renders, `v${v}.mp4`);
    const out = await tstep('assemble', { inputs: { version: v, shots: ok.map((s) => s.id) } }, () => assembleVersion({ shots: ok, files: ok.map((s) => this.x.files[s.id]), music, outFile }));
    est.done(`${ok.length} shots, ${out.duration.toFixed(1)}s, ${out.width}×${out.height}${music ? `, ${music.source}` : ''}.`);
    const version = { v, url: mediaUrl(outFile) + `?t=${Date.now()}`, duration: round(out.duration, 2), createdAt: new Date().toISOString(), note, changed: changed || [] };
    this.x.versionFiles = { ...(this.x.versionFiles || {}), [v]: outFile };
    this.patch({ versions: [...this.p.versions, version] });
    this.item({ type: 'version', v, url: version.url, duration: version.duration, note, changed: changed || [] });
    ph.close();
    return version;
  }

  // ---- 6. critique → one targeted revision → keep the stronger cut
  async critiquePhase() {
    this.setState('critiquing');
    const v = this.p.versions.length;
    const file = this.x.versionFiles[v];
    const it = this.item({ type: 'critique', v, status: 'running', verdict: '', measured: [], notes: [] });
    let c;
    try { c = await tstep('critic.review_export', { inputs: { version: v, file } }, async () => { const r = await critique({ file, shots: this.x.shots, slots: this.x.slots, brief: this.brief, ref: this.x.ref, fps: this.dims.fps, lintByShot: this.x.lint, workDir: this.dirs.work, version: v, source: [this.p.brief, this.x.research?.title, this.x.research?.description, ...(this.x.research?.headlines || []), ...(this.x.research?.products || []), this.x.voice?.text].filter(Boolean).join(' \n ') }); r.__trace = { verdict: r.verdict, score: r.score, measured: r.measured, notes: r.notes, requested_change: r.change }; return r; }); }
    catch (e) { this.item({ ...it, status: 'done', verdict: `The critic could not review this cut (${String(e.message).slice(0, 80)}).` }); return; }
    this.check();
    this.item({ ...it, status: 'done', verdict: c.verdict, measured: c.measured.map(({ label, value, ok }) => ({ label, value, ok })), notes: c.notes });
    this.x.critique = { v, score: c.score, verdict: c.verdict };
    if (!c.change) return;
    this.setState('revising');
    const shot = this.x.shots.find((s) => s.id === c.change.shot);
    this.say(`The critic's note on ${shot.id} at ${fmtTime(shot.start)}: ${c.change.instruction} I'm making that one change and keeping v${v} so you can compare.`);
    const before = JSON.stringify(this.x.shots);
    const revised = await this.revise({ instruction: c.change.instruction, range: c.change.range, source: 'critic' });
    if (!revised) return;
    // did the change actually help? compare the two exports and keep the stronger one
    try {
      const pick = await tstep('critic.compare_versions', { inputs: { a: v, b: revised.v, changed: revised.changed } }, async () => {
        const shots = this.x.shots.filter((s) => revised.changed.includes(s.id));
        const times = shots.flatMap((s) => [round(s.start + s.dur * 0.3, 2), round(s.start + s.dur * 0.75, 2)]).slice(0, 6);
        const [sa, sb] = await Promise.all([contactSheet(this.x.versionFiles[v], times, path.join(this.dirs.work, `cmp-v${v}.jpg`), { cols: times.length, cellW: 260 }), contactSheet(this.x.versionFiles[revised.v], times, path.join(this.dirs.work, `cmp-v${revised.v}.jpg`), { cols: times.length, cellW: 260 })]);
        const { data } = await chatJson({ label: 'critic.compare', model: MODELS.vision, images: [sa, sb], maxTokens: 300, temperature: 0.2, system: 'You are a film critic comparing two versions of the same moment in a short vertical video. The first image is version A, the second is version B, same timecodes. Judge only what you see: readability, clarity of the idea, composition.', user: `The change requested was: "${c.change.instruction}"\nWhich version is stronger for a viewer scrolling with sound off? Return JSON: { "pick": "A" | "B", "why": "≤ 22 words" }` });
        return { pick: data.pick === 'A' ? 'A' : 'B', why: data.why || '', __trace: { pick: data.pick, why: data.why } };
      });
      if (pick.pick === 'A') { this.x.finalVersion = v; this.x.shots = JSON.parse(before); this.say(`I compared the two: v${v} is still the stronger cut (${pick.why}), so I'm keeping it as the final and leaving v${revised.v} for reference.`); }
      else { this.x.finalVersion = revised.v; this.say(`Compared side by side, v${revised.v} is stronger: ${pick.why}`); }
    } catch { this.x.finalVersion = revised.v; }
  }

  async revise({ instruction, range, source }) {
    const cat = await D.catalog();
    const ph = this.phase(source === 'critic' ? 'Acting on the critique' : 'Working on your change');
    const st = ph.step('DIRECTOR', range ? `Rethinking ${fmtTime(range[0])}–${fmtTime(range[1])}` : 'Rethinking the cut');
    this.publicShots(); // refresh start times
    const { say, changes } = await D.planRevision({ instruction, range, shots: this.x.shots, assets: this.p.assets, cat, brief: this.brief, styleKit: typeof this.x.styleKit === 'string' ? this.x.styleKit : this.x.styleKit?.id, source });
    const changed = D.applyChanges(this.x.shots, changes, { assets: this.p.assets, cat });
    ttool('director.apply_revision', { instruction, range, source }, { changed, changes });
    if (!changed.length) { st.done('Nothing to change in that range.'); ph.close(); this.say(say || "I couldn't find a concrete change to make there — tell me a little more about what you want to see."); return null; }
    st.done(`${changed.join(', ')}: ${say}`);
    ph.close();
    for (const id of changed) this.x.status[id] = { status: 'pending', progress: 0, thumb: this.x.status[id]?.thumb || null };
    this.pushShots();
    await this.connectorPhase(this.x.shots, { only: changed });
    if (source !== 'critic' && say) this.say(say);
    return this.producePhase({ note: source === 'critic' ? `Critic: ${instruction}` : instruction, changed });
  }

  /** A follow-up from the creator: a range-scoped change or a general note. */
  async message({ text, range }) {
    if (this.busy) { this.say("I'm still working on the last thing — I'll take this as soon as it lands."); await new Promise((r) => { const i = setInterval(() => { if (!this.busy) { clearInterval(i); r(); } }, 400); }); }
    this.busy = true; this.stopped = false;
    this.startedAt = Date.now(); this.stateAt = Date.now();
    await withTrace(this.trace, async () => {
      try {
        if (!this.x.shots?.length) { this.p.brief = [this.p.brief, text].filter(Boolean).join('\n'); this.busy = false; return this.start(); }
        this.setState('revising');
        const v = await this.revise({ instruction: text, range, source: 'creator' });
        if (v) this.x.finalVersion = v.v;
        this.setState('done', 'done');
      } catch (e) { this.fail(e); } finally { this.busy = false; this.writeTrace(); this.saveNow(); }
    });
  }
}

export { publicProject };
