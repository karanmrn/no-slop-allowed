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
import { ROOT, DATA_DIR, ensureDir, readJson, writeJson, uid, round, fmtTime, run as runCmd } from './util.js';
import { planCanvas, canvasShots } from './playbook.js';
import { saveProject, projectDir, planFile, mediaUrl, startPrep, getUpload, publicProject } from './store.js';
import { connectorStates, loadSettings, setConnector } from './connectors.js';
import { scout, fetchComments, readAudience, urlsIn, recentChoices, rememberChoice } from './scout.js';
import { ensureThumb, analyzeReference, thumbPath, referenceSheet } from './library.js';
import * as D from './director.js';
import { renderShot, prepare, shotEngines, resolveMusic, beatsFor, assembleVersion, resolveStyle } from './producer.js';
import { critique } from './critic.js';
import { warmMotion, motionStill } from '../engines/motion/index.js';
import * as C from './cinema.js';
import * as S from './story.js';
import { genReferenceVideo, genKlingFilm } from './fal.js';
import { detectCuts, probe as probeMedia, ffmpeg as runFfmpeg } from '../engines/ffmpeg/core.js';
import { measure } from './critic.js';
import { falStill } from './producer.js';
import { Trace, withTrace, step as tstep, tool as ttool, currentTrace } from './trace.js';
import { parseBrief, researchUrl, assetSheet } from './research.js';
import { describeBrand } from './brand.js';
import { styleDirection, surpriseDirection, styleId, ART_STYLES } from './direction.js';
import { loadPlaybook, playbookDirection } from './playbooks.js';
import { setRunKeyProvider, genSpeech, transcribe, falStats, editImage, genImage, cutout } from './fal.js';
import { chatJson, MODELS, llmStats } from './llm.js';
import { spentOn, status as budgetStatus } from './budget.js';
import { contactSheet } from '../engines/ffmpeg/core.js';

setRunKeyProvider(() => currentTrace()?.runKey);

const runs = new Map();
export const getRun = (id) => runs.get(id) || null;
export function ensureRun(project) { let r = runs.get(project.id); if (!r) { r = new Run(project); runs.set(project.id, r); } return r; }

const ENGINE_NAMES = { ffmpeg: 'FFmpeg', motion: 'motion graphics', blender: 'Blender', fal: 'fal' };
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const round2 = (n) => Math.round(n * 100) / 100;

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
  /** Show work in progress in the thread the moment it exists (frames, keyframes, the raw take). */
  preview(title, { image = null, video = null, caption = '' } = {}) { const url = mediaUrl(image || video); if (!url) return null; return this.item({ type: 'preview', title, caption, image: image ? url : null, video: video ? url : null }); }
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
  get brief() { return [this.p.brief, this.x.briefAddendum, this.x.direction].filter(Boolean).join('\n'); }
  /** Studio direction asked for with the brief: a saved playbook, an art style, or "surprise me". */
  applyDirection() {
    if (this.x.direction != null) return;
    const parts = []; let pb = null;
    if (this.playbook) { pb = loadPlaybook(this.playbook); if (pb) { parts.push(playbookDirection(pb)); if (pb.type && !this.forceType) this.forceType = pb.type; if (pb.reference?.id && !this.forceRef) this.forceRef = pb.reference.id; if (pb.style && !this.style) this.style = pb.style; } }
    if (this.surprise) { const sp = surpriseDirection({ seed: this.p.brief }); if (!this.style) this.style = sp.style; parts.push(sp.text); if (!this.forceType) this.forceType = 'launch'; }
    if (this.style) parts.push(styleDirection(this.style));
    this.x.direction = parts.join('\n'); this.x.style = this.style ? (styleId(this.style) || this.style) : null;
    if (parts.length) {
      ttool('studio.direction', { playbook: this.playbook || null, surprise: !!this.surprise, style: this.style || null }, { playbook_found: pb ? pb.name : null, style: this.x.style, direction: this.x.direction });
      this.say([pb ? `Making this by your playbook **${pb.name}**.` : this.playbook ? `I could not find a playbook called “${this.playbook}”, so I am directing this one fresh.` : '', this.surprise ? 'You said surprise me, so I am taking the brakes off the concept.' : '', this.x.style ? `Art style: **${ART_STYLES[this.x.style]?.label || this.x.style}**.` : ''].filter(Boolean).join(' '));
    }
  }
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
    this.applyDirection();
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
      // sales, discounts and sign-up prompts on the site are not what the brief asks us to promote: the crew never sees them
      const promoNoise = /%\s*off|\bsale\b|black friday|cyber monday|discount|coupon|promo code|free (shipping|delivery|returns)|sign ?up|subscribe|newsletter|cookie|limited time|ends (today|soon|tonight)|shop now|members? (get|save)/i;
      const clean = (x) => String(x || '').split(/[.!|·]/).filter((part) => !promoNoise.test(part)).join('.').trim();
      this.x.research = { url: parsed.url, title: clean(res.title) || parsed.name, description: clean(res.description), headlines: (res.headlines || []).filter((h) => !promoNoise.test(h)), products: res.products || [], palette: res.palette, brand: res.brand || null, blocked: res.blocked };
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
    // double-check by eye: frames of the top candidates next to the brief
    let eyeNote = '';
    if (!this.forceRef && this.x.promo) {
      const cst = ph.step('DIRECTOR', 'Looking at the top references frame by frame before committing');
      try {
        const cands = await Promise.all(top.slice(0, 4).map(async (r) => ({ id: r.ref.id, title: r.ref.title, format: r.format, fit: r.fit, signal: r.signal.score, notes: r.signal.notes[0] || '', sheet: await referenceSheet(r.ref).catch(() => null) })));
        const conf = await tstep('director.confirm_reference', { inputs: { candidates: cands.map((c) => c.id) } }, async () => { const c = await S.confirmReference({ brief: this.brief, type: it.editType, candidates: cands }); c.__trace = { chosen: c.chosen, why: c.why, rejected: c.rejected, overrode_scout: c.changed }; return c; });
        const pick = top.find((r) => r.ref.id === conf.chosen);
        if (pick) { chosen = pick; eyeNote = `${conf.changed ? 'On looking at the frames I chose this over the scout\'s first pick: ' : 'Confirmed on looking at its frames: '}${conf.why}`; }
        cst.done(`${chosen.ref.title.slice(0, 60)} — ${conf.why}${conf.rejected ? ` (${conf.rejected})` : ''}`);
      } catch (e) { cst.skip('could not compare frames; keeping the scout\'s pick'); }
    }
    if (this.forceRef) { const pinned = res.ranked.find((r) => r.ref.id === this.forceRef); if (pinned) { chosen = pinned; if (!top.includes(pinned)) { top.unshift(pinned); candidates.unshift({ id: pinned.ref.id, title: pinned.ref.title, creator: pinned.ref.creator, platform: pinned.ref.platform, thumb: mediaUrl(thumbPath(pinned.ref)), video: mediaUrl(pinned.ref.file), duration: pinned.ref.duration, category: pinned.ref.category, format: pinned.format, fit: pinned.fit, why: pinned.why, metrics: { views: null, likes: null, comments: null, shares: null, reposts: null, followers: null, ...pinned.ref.metrics }, signal: { score: pinned.signal.score, coverage: pinned.signal.coverage, notes: pinned.signal.notes, parts: pinned.signal.parts } }); } } }
    const base = { type: 'references', title: 'Reference', pool: res.pool, candidates, chosen: chosen.ref.id, reason: (this.forceRef && chosen.ref.id === this.forceRef ? 'Pinned by the creator. ' : '') + (eyeNote ? eyeNote + ' ' : '') + reasonFor(chosen) };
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
    referenceSheet(ref).then((sheet) => this.preview('Reference', { image: sheet, caption: `${ref.title.slice(0, 70)} — the frames the film is modelled on` })).catch(() => {});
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
    // Story-led films (UGC and motion graphics): the script comes first and must pass review before anything is made.
    let storySlots = null;
    if (this.x.promo && !video && ['ugc', 'motion', 'launch'].includes(it.editType) && !this.noScript) {
      const sst = ph.step('WRITER', 'Writing the script');
      try {
        const dev = await tstep('story.develop_script', { inputs: { type: it.editType } }, async () => {
          const d = await S.developScript({ brief: this.brief, intake: it, research: this.x.research, ref, rounds: this.fast ? 2 : 3, onRound: (n, review) => sst.update(`Script draft ${n}: the reviewer's cold read scored it ${review.average}/10 — ${review.pass ? 'approved' : 'sent back'}`) });
          d.__trace = { passed: d.passed, rounds: d.reviews, script: d.script };
          return d;
        });
        if (!dev.script) throw new Error('no usable script');
        const script = dev.script; this.x.script = script; this.x.scriptReviews = dev.reviews;
        const last = dev.reviews[dev.reviews.length - 1];
        sst.done(`${S.wordCount(script)} words in ${script.beats.length} beats, ${dev.reviews.length} draft${dev.reviews.length > 1 ? 's' : ''}. Reviewer: ${dev.review.average}/10 (hook ${dev.review.scores.hook}, clarity ${dev.review.scores.clarity}, story ${dev.review.scores.story})${dev.passed ? '' : ' — best of three, below the bar'}. A cold reader understood: “${String(dev.review.coldRead?.what_is_it || '').slice(0, 120)}”`);
        this.say(`**Script** — ${script.angle}\n${script.beats.map((b) => `${b.role.toUpperCase()}: “${b.line}”`).join('\n')}`);
        if (it.editType === 'ugc') { this.x.ugcScript = script; throw Object.assign(new Error('ugc'), { ugc: true }); } // the creator on screen will say it
        const vst = ph.step('PRODUCER', `Recording the voiceover (${script.voice})`);
        const voFile = path.join(this.dirs.audio, 'voiceover.mp3');
        const text = S.scriptText(script);
        const vo = await tstep('voice.record', { inputs: { text, voice: script.voice } }, async () => { const r = await genSpeech(text, voFile, { voice: script.voice }); if (!r.words?.length) { const t = await transcribe(voFile, { workDir: this.dirs.audio }); r.words = t.words; } return r; });
        let dur = vo.words.length ? vo.words[vo.words.length - 1].end : 24;
        if (dur > 27.5) { // too long for one take of pictures: say it a little brisker rather than cut the story
          try { const brisk = await genSpeech(text, voFile, { voice: script.voice, speed: Math.min(1.22, dur / 26) }); if (!brisk.words?.length) { const t2 = await transcribe(voFile, { workDir: this.dirs.audio }); brisk.words = t2.words; } if (brisk.words?.length) { vo.words = brisk.words; dur = brisk.words[brisk.words.length - 1].end; } } catch {}
        }
        this.p.assets.push({ id: 'vo', uploadId: null, name: 'voiceover.mp3', kind: 'audio', path: voFile, duration: dur, hasAudio: true, role: 'voiceover', note: text });
        voice = { asset: 'vo', kind: 'audio', words: vo.words, start: 0, text };
        this.x.voice = voice;
        const pace = Math.min(2.8, Math.max(1.6, ref.analysis?.pacing?.median || 2.2));
        // a generated film holds about one shot every 2.6 seconds reliably; more than that and shots get skipped or mashed together
        storySlots = S.slotsFromVoice({ script, words: vo.words, pace: it.editType === 'launch' ? Math.max(pace, 2.6, dur / 10) : pace });
        it.targetSeconds = round(storySlots.reduce((n, x) => n + x.dur, 0), 2);
        vst.done(`${dur.toFixed(1)}s of voice; ${storySlots.length - 1} shots cut on its phrases (about one every ${pace.toFixed(1)}s, the reference's pace).`);
      } catch (e) { if (!e.ugc) { sst.fail(`Could not develop a script (${String(e.message).slice(0, 120)}); making a launch film instead.`); it.editType = 'launch'; it.format = D.EDIT_TYPES.launch.format; this.patch({ editType: it.editType, format: it.format }); } }
    }
    // a talking edit can only be as long as what was said: never run the timeline past the footage
    if (video && it.editType === 'talking') {
      const w0 = this.x.transcript?.words?.[0]?.start ?? 0;
      it.targetSeconds = Math.max(4, Math.min(it.targetSeconds, video.duration - Math.max(0, w0 - 0.15) - 0.15));
    }
    this.x.music = { prompt: it.musicPrompt || 'understated electronic pulse, confident, mid-tempo', needed: !audioAsset };
    // the soundtrack is needed before the cut for anything cut to the beat; start it now for everything else
    const wantsBeat = !video && it.editType === 'launch' && !this.x.promo; // story films cut on phrases; the generated launch film is cut to the track by the model
    const startMusic = () => (this.musicJob ||= resolveMusic({ assets: this.p.assets, plan: { music: this.x.music }, ref, sound: this.x.sound, intake: it, dirs: this.dirs, falOn, duration: it.targetSeconds + 1.5 }).then((m) => { this.x.musicFile = m; return m; }).catch(() => null));
    if (!video && !this.x.promo) startMusic();
    // brand films: the track's mood comes from intake so it can generate while the treatment is written
    if (this.x.promo && !video) startMusic();

    let slots = storySlots || D.slotsFromReference(ref, it.targetSeconds);
    if (!storySlots && (voice || (video && it.editType === 'talking'))) slots = D.fitSlots(slots, it.targetSeconds);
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
      // Brand films: each type has its own recipe; if the generative route is refused or fails, fall back to the
      // treatment route (keyframes on the real product + authored scenes) rather than deliver nothing.
      const args = { ref, cat, slots, voice, grid, storySlots, mst, startMusic };
      try {
        if (it.editType === 'launch') plan = await this.launchFilm(ph, mst, { ref, cat, music: voice ? null : await startMusic(), voice, storySlots });
        else if (it.editType === 'ugc' && this.x.ugcScript) plan = await this.ugcFilm(ph, mst, { ref, cat });
        else if (it.editType === 'motion' && this.x.script && storySlots?.length && process.env.CUT36_MOTION !== 'authored') plan = await this.canvasFilm(ph, mst, { voice, storySlots });
        else plan = await this.treatmentFilm(ph, args);
      } catch (e) {
        if (e instanceof Stopped) throw e;
        ph.step('DIRECTOR', 'Changing route').done(`The first route did not work (${String(e.message).slice(0, 90)}); building the film shot by shot from keyframes instead.`);
        ttool('director.fallback_route', { from: it.editType }, { error: String(e.message).slice(0, 300) });
        plan = await this.treatmentFilm(ph, args);
      }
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

  /** The treatment route: one concept and look; clips from keyframes on the real product; bespoke authored scenes. */
  async treatmentFilm(ph, { ref, cat, slots, voice, grid, mst }) {
    const it = this.x.intake;
      // A brand film is written as a treatment (concept, look, real shots) and then cut into the reference's slots.
      mst.update('Writing the treatment: one concept, one look, the shots');
      const refSheet = await referenceSheet(ref).catch(() => null);
      const { treatment: tr } = await C.treatment({ brief: this.brief, intake: it, research: this.x.research, assets: this.p.assets, ref, slots, voice, refSheet });
      this.check();
      this.x.treatment = tr;
      const film = C.sequenceFilm({ tr, slots, assets: this.p.assets, voice, type: it.editType, emphasis: this.x.script?.emphasis || [] });
      ttool('director.treatment_resolved', { reference: ref.id, slots: slots.length }, { concept: tr.concept, look: tr.look, shots: tr.shots, sequence: tr.sequence, words: tr.words, end_card: tr.endCard });
      if (film.scenes.length) {
        const ast = ph.step('DESIGNER', `Authoring ${film.scenes.length} bespoke motion scene${film.scenes.length > 1 ? 's' : ''} in code`);
        const style = resolveStyle(film.styleKit);
        const results = await Promise.all(film.scenes.map((sc) => this.authorScene(sc, tr, style, film.shots)));
        // a designer looks at every scene before it is rendered, next to the reference, and sends weak ones back once
        let reviewNote = '';
        try {
          const stills = film.scenes.map((sc) => ({ id: sc.id, kind: 'image', path: [2, 1].map((k) => path.join(this.dirs.work, `scene-${sc.id}-try${k}.png`)).find((f) => fs.existsSync(f)) })).filter((x) => x.path);
          if (stills.length) {
            ast.update('A design lead is reviewing the scenes against the reference');
            const sheet = await assetSheet(stills, path.join(this.dirs.work, 'scenes.jpg'));
            this.preview('Authored scenes', { image: sheet, caption: 'stills of the bespoke motion scenes, before the design review' });
            const rev = await C.reviewScenes({ sheet, scenes: film.scenes, tr, brief: this.brief, refSheet });
            const weak = (rev.scenes || []).filter((x) => x.ok === false && x.direction).slice(0, 3);
            ttool('critic.scene_review', { scenes: film.scenes.map((x) => x.id) }, rev);
            if (weak.length) {
              ast.update(`Sending ${weak.map((w) => w.id).join(', ')} back to the designer: ${weak[0].problems}`);
              await Promise.all(weak.map((w) => { const sc = film.scenes.find((x) => x.id === w.id); return sc ? this.authorScene(sc, tr, style, film.shots, `${w.problems} Do this: ${w.direction}`) : null; }));
              reviewNote = ` Reworked ${weak.map((w) => w.id).join(', ')} after review (${weak[0].problems}).`;
            } else reviewNote = ` ${rev.verdict || ''}`;
          }
        } catch (e) { reviewNote = ''; }
        ast.done(results.join(' · ') + reviewNote);
      }
      const plan = { ...film, pitch: null, pitchReason: tr.concept };
      if (it.editType !== 'motion') { D.energize(plan.shots, { beats: grid }); ttool('editor.energy_pass', { bpm: grid?.bpm || null }, { transitions: plan.shots.map((x) => x.transition) }); }
      this.x.music = plan.music;
      plan.note = `${tr.concept} ${tr.note || ''}`.trim();
      return plan;
  }

  /**
   * The surreal launch film. The reference edit itself and the real product photos go to a reference-to-video
   * model; what comes back is cut at its real cut points into editable shots, a physical 3D title is built in
   * Blender and composited on the reveal, and a designed end card closes it.
   */
  /**
   * The ending is built from the brand's own parts — its logo, its headline typeface, its colours, the
   * shape of its button — in whichever of the playbook's treatments fits what there is to show:
   * over the film's own last frame (launch), the real product cut out on the brand colour (pack shot),
   * the real interface in a frame (software), or the logo alone.
   */
  /**
   * The brand kit and where to send people. A page that is merely hosted on someone else's platform
   * (an event on Luma, a profile on a social site, a store listing) carries the platform's logo, not the
   * product's: there the name stands in for the logo and the address keeps its path.
   */
  ownBrand() {
    const research = this.x.research || {}; const b = research.brand || null;
    let host = '', pathName = ''; try { const u = new URL(research.url); host = u.hostname.replace(/^www\./, ''); pathName = u.pathname.replace(/\/$/, ''); } catch {}
    const platform = /(^|\.)(luma\.com|lu\.ma|eventbrite\.[a-z.]+|meetup\.com|youtube\.com|youtu\.be|instagram\.com|tiktok\.com|x\.com|twitter\.com|linkedin\.com|facebook\.com|github\.com|linktr\.ee|notion\.site|medium\.com|substack\.com|producthunt\.com|apps\.apple\.com|play\.google\.com|amazon\.[a-z.]+|etsy\.com|kickstarter\.com|gumroad\.com|myshopify\.com|bandcamp\.com|spotify\.com|soundcloud\.com|devpost\.com)$/i.test(host);
    return platform ? { brand: b ? { ...b, logo: null } : null, handle: host + (pathName.length > 1 ? pathName : ''), platform: true } : { brand: b, handle: host, platform: false };
  }

  async endingProps({ wordmark, cta, handle, type, lastFrame = null }) {
    const research = this.x.research || {}; const { brand, handle: host, platform } = this.ownBrand();
    if (platform) handle = host;
    const props = { wordmark: String(wordmark || this.x.promo?.name || this.p.title).slice(0, 28), cta: String(cta || '').slice(0, 44), handle: String(handle || host).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 40) };
    const icon = this.p.assets.find((a) => a.role === 'logo'); if (icon) props.logo = icon.path;
    if (brand) props.brand = brand;
    const pics = this.p.assets.filter((a) => a.kind === 'image');
    const pack = pics.find((a) => a.role === 'product image' && /pack shot/i.test(a.note || '')) || pics.find((a) => a.role === 'supplied image') || pics.find((a) => a.role === 'product image');
    const screen = pics.find((a) => /site capture \(phone\)/.test(a.role || '')) || pics.find((a) => /site capture/.test(a.role || ''));
    let variant = brand?.logo ? 'logo' : 'stack';
    if (type === 'launch' && lastFrame && fs.existsSync(lastFrame)) { variant = 'over'; props.bg = lastFrame; }
    else if (type === 'motion' && screen) { variant = 'screen'; props.screen = screen.path; }
    else if (pack) {
      try { const cut = await tstep('fal.product_cutout', { inputs: { image: pack.name } }, () => cutout(pack.path, path.join(this.dirs.work, 'product-cutout.png')), (r) => (r ? { coverage: r.coverage } : { clean: false })); if (cut) { variant = 'packshot'; props.product = cut.file; props.cutout = true; } else if (screen) { variant = 'screen'; props.screen = screen.path; } }
      catch { if (lastFrame && fs.existsSync(lastFrame)) { variant = 'over'; props.bg = lastFrame; } }
    }
    props.variant = variant;
    ttool('director.ending', { type, has_logo: !!brand?.logo, has_brand_font: !!brand?.font, pack_shot: !!props.product }, { variant, brand: describeBrand(brand) });
    return props;
  }

  /**
   * Motion graphics by the playbook: the whole film is one continuous canvas with a moving camera, laid
   * out in fixed, finished plays (statement, strike, screen, list, product, end) and dressed in the
   * brand's own typeface, colours, logo and button. The director decides only what each beat says and
   * which real picture it shows; nothing is designed from scratch per film.
   */
  async canvasFilm(ph, mst, { voice = null, storySlots = null }) {
    const it = this.x.intake; const script = this.x.script; const research = this.x.research || {}; const { brand, handle } = this.ownBrand();
    if (!script?.beats?.length || !storySlots?.length) throw new Error('the motion playbook needs the script and its timing');
    const name = this.x.promo?.name || this.p.title;
    mst.update('Laying the film out on one canvas by the playbook');
    const pics = this.p.assets.filter((a) => a.kind === 'image' && a.path && fs.existsSync(a.path)).map((a) => ({ id: a.id, path: a.path, role: a.role, note: a.note, width: a.width, height: a.height }));
    // a physical product is cut out of its photograph, so type can sit behind it and the ending can stand it on the brand colour
    const pack = pics.find((a) => a.role === 'product image' && /pack shot/i.test(a.note || '')) || pics.find((a) => a.role === 'product image');
    if (pack) {
      try { const cut = await tstep('fal.product_cutout', { inputs: { image: pack.id } }, () => cutout(pack.path, path.join(this.dirs.work, 'product-cutout.png')), (r) => (r ? { coverage: r.coverage } : { clean: false })); if (cut) { const m = await probeMedia(cut.file).catch(() => null); pack.path = cut.file; pack.cutout = true; if (m) { pack.width = m.width; pack.height = m.height; } } } catch { /* use the photograph as it is */ }
    }
    const st = ph.step('DESIGNER', 'Choosing the playbook and what each beat shows');
    const plan = await tstep('director.motion_playbook', { inputs: { beats: script.beats.length, pictures: pics.map((a) => `${a.id} (${a.role})`), brand: describeBrand(brand) } },
      () => planCanvas({ brief: this.brief, intake: it, research, brand, script, slots: storySlots, assets: pics, productName: name, handle }),
      (pl) => ({ look: pl.look, source: pl.source, sections: pl.sections.map((x) => ({ play: x.play, text: x.text, asset: x.asset || null })), end: pl.end }));
    const { shots, film } = canvasShots({ plan, script, slots: storySlots, brand, assets: pics, productName: name, handle });
    this.x.canvas = { look: plan.look, sections: plan.sections.map((x) => ({ play: x.play, text: x.text })), total: film.total };
    this.x.treatment = { concept: script.angle || '', look: `${plan.look} playbook, set in the brand's own typeface and colours`, note: '' };
    st.done(`${plan.look} playbook: ${plan.sections.map((x) => x.play).join(' → ')} → end.`);
    this.say(`**Motion playbook: ${plan.look}.** One continuous canvas with the camera moving beat to beat, set in ${brand?.font ? `${brand.font.family}, the brand's own typeface` : 'the house type'}${brand?.logo ? ', with the real logo' : ''}.\n${plan.sections.map((x, i) => `${i + 1}. ${x.play} — “${String(x.text || '').replace(/\*/g, '')}”`).join('\n')}`);
    if (voice) { let t = 0; for (const sh of shots) { const start = t; t += sh.dur; if (sh.beat !== 'end-card') sh.layers.unshift({ engine: 'voice', role: 'voice', asset: voice.asset, in: start }); } }
    this.x.slots = null;
    const bed = plan.look === 'poster' ? 'punchy modern percussion with tight bass stabs, confident, no vocals' : plan.look === 'blueprint' ? 'precise minimal electronic pulse, clean and technical, no vocals' : 'warm minimal piano and a soft electronic pulse, light and assured, no vocals';
    return { shots, styleKit: 'pop', music: { prompt: bed, needed: true }, note: script.angle || '', pitch: null, pitchReason: script.angle || '' };
  }

  /** A drawn frame is made exactly 9:16 with any baked-in black bars cut away, so no bars reach the video model. */
  async conformFrame(file) {
    try {
      const { stderr } = await runCmd('ffmpeg', ['-hide_banner', '-loop', '1', '-i', file, '-frames:v', '3', '-vf', 'cropdetect=limit=28:round=2:reset=0', '-f', 'null', '-'], { allowFail: true });
      const m = [...String(stderr || '').matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)].pop();
      const meta = await probeMedia(file);
      let crop = '';
      if (m && meta.width && meta.height) { const [w, h, x, y] = m.slice(1).map(Number); if (w >= meta.width * 0.5 && h >= meta.height * 0.5 && (w < meta.width - 6 || h < meta.height - 6)) crop = `crop=${w}:${h}:${x}:${y},`; }
      const ratio = meta.width / meta.height;
      if (!crop && Math.abs(ratio - 9 / 16) < 0.012) return file;
      const out = file.replace(/\.jpg$/i, '.c.jpg');
      await runFfmpeg(['-i', file, '-frames:v', '1', '-vf', `${crop}scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`, '-q:v', '2', out]);
      ttool('storyboard.conform', { file: path.basename(file), size: `${meta.width}x${meta.height}` }, { bars_removed: !!crop, out: path.basename(out) });
      return out;
    } catch { return file; }
  }

  /**
   * The storyboard. The story is settled first; then the image model draws each key shot on the real
   * product, the critic reviews the set and weak frames are redrawn; only then is any video made — from
   * these frames. → [{ shot, file, scene }] (shot = index into the plan's shot list)
   */
  async storyboardPass(ph, lp, images, { frames: cap = null } = {}) {
    const shots = (lp.shots || []).filter((x) => x && x.scene);
    if (!shots.length || process.env.CUT36_STORYBOARD === '0') return [];
    const room = cap || 10 - Math.min(2, images.length);
    const max = Math.max(3, Math.min(room, shots.length));
    const picks = shots.length <= max ? shots.map((_, i) => i) : [...new Set(Array.from({ length: max }, (_, k) => Math.round((k * (shots.length - 1)) / (max - 1))))];
    const dir = ensureDir(path.join(this.dirs.work, 'storyboard'));
    const name = this.x.promo?.name || this.p.title;
    const prods = images.slice(0, 3).map((a) => a.path);
    const st = ph.step('ARTIST', `Drawing the storyboard: ${picks.length} frames${prods.length ? ' on the real product' : ''}`);
    const frames = picks.map((i) => ({ shot: i, id: `S${i + 1}`, scene: shots[i].scene, kind: 'image', path: null, n: 0 }));
    const draw = async (f) => {
      const out = path.join(dir, `${f.id}${f.n ? `-r${f.n}` : ''}.jpg`);
      const prompt = C.storyboardPrompt({ scene: f.scene, plan: lp, productName: name, hasProduct: prods.length > 0 });
      try { await tstep('fal.storyboard_frame', { inputs: { shot: f.id, model: prods.length ? 'nano-banana/edit on the product photos' : 'nano-banana', redraw: f.n }, prompt }, () => (prods.length ? editImage(prods, prompt, out) : genImage(prompt, out)), () => ({ file: path.basename(out) })); f.path = await this.conformFrame(out); }
      catch (e) { if (!f.path) f.path = null; }
    };
    const pool = async (list) => { const q = [...list]; await Promise.all([0, 1].map(async () => { while (q.length) { this.check(); await draw(q.shift()); } })); };
    await pool(frames);
    let ok = frames.filter((f) => f.path);
    if (ok.length < 2) { st.fail('The image model would not draw the storyboard; directing from the shot list alone.'); return []; }
    // review → redraw the weak frames → review again; a frame that is still weak at the last look is left out,
    // so the video model is never handed a picture the critic rejected (that shot is directed in words alone)
    const rounds = Number(process.env.CUT36_STORYBOARD_ROUNDS) || (this.fast ? 1 : 3); let verdict = ''; const dropped = [];
    for (let r = 1; r <= rounds; r++) {
      st.update(`Critic is judging the storyboard${r > 1 ? ' again' : ''}`);
      let rev = null;
      try { const sheet = await assetSheet(ok, path.join(this.dirs.work, `storyboard-r${r}.jpg`)); rev = await C.reviewKeyframes({ sheet, frames: ok, tr: { concept: lp.concept, look: lp.look }, brief: this.brief }); } catch { rev = null; }
      verdict = rev?.verdict || verdict;
      const flagged = (rev?.frames || []).filter((x) => x.ok === false).map((w) => ({ w, f: ok.find((x) => x.id === w.id) })).filter((x) => x.f);
      const last = r === rounds;
      const weak = last ? [] : flagged.filter((x) => x.w.reshoot).slice(0, 4);
      const out = last ? flagged.slice(0, Math.max(0, ok.length - 3)) : [];
      ttool('storyboard.review', { round: r, frames: ok.map((f) => f.id) }, { verdict: rev?.verdict || null, redrawn: weak.map(({ w }) => ({ frame: w.id, issue: w.issue })), left_out: out.map(({ w }) => ({ frame: w.id, issue: w.issue })) });
      if (out.length) { for (const { f, w } of out) { dropped.push(`${f.id} (${w.issue})`); f.path = null; } ok = frames.filter((f) => f.path); }
      if (!weak.length) break;
      st.update(`Redrawing ${weak.map(({ w }) => w.id).join(', ')}: ${weak[0].w.issue}`);
      for (const { w, f } of weak) { f.scene = String(w.reshoot).slice(0, 420); f.n += 1; shots[f.shot].scene = f.scene; }
      await pool(weak.map((x) => x.f));
      ok = frames.filter((f) => f.path);
    }
    // the storyboard as one sheet: shown in the thread, kept with the film
    let board = null;
    try { board = await assetSheet(ok, path.join(this.dirs.root, 'storyboard.jpg')); this.x.storyboard = board; this.preview('Storyboard', { image: board, caption: 'drawn from the story before any video is generated — the film is made from these frames' }); } catch {}
    st.done(`${ok.length} frames. ${verdict}${dropped.length ? ` Left out: ${dropped.join('; ')}.` : ''}`.trim());
    return ok.map((f) => ({ shot: f.shot, file: f.path, scene: f.scene }));
  }

  async launchFilm(ph, mst, { ref, cat, music, voice = null, storySlots = null }) {
    const it = this.x.intake;
    mst.update('Writing the launch treatment against the reference');
    const refSheet = await referenceSheet(ref).catch(() => null);
    const { plan: lp } = await C.launchPlan({ brief: this.brief, intake: it, research: this.x.research, assets: this.p.assets, ref, refSheet, script: this.x.script || null, slots: storySlots });
    this.x.treatment = { concept: lp.concept, look: lp.look, note: lp.note, launch: lp };
    this.say(`**${lp.concept}** ${lp.structure || ''}\n${(lp.shots || []).slice(0, 5).map((x, i) => `${i + 1}. ${x.scene} — ${x.camera}${x.handover ? ` → ${x.handover}` : ''}`).join('\n')}${(lp.shots || []).length > 5 ? `\n… ${(lp.shots || []).length - 5} more shots` : ''}`);
    const images = this.p.assets.filter((a) => a.kind === 'image' && (a.role === 'product image' || a.role === 'supplied image')).slice(0, 4);
    // a voiced film is as long as its story; a silent one mirrors the reference's sprint
    const voDur = voice?.words?.length ? voice.words[voice.words.length - 1].end : 0;
    const seconds = voDur ? Math.max(10, Math.min(30, Math.ceil(voDur + 0.6))) : Math.max(10, Math.min(String(this.filmModel || process.env.CUT36_FILM_MODEL || '').toLowerCase() === 'kling' ? 24 : 15, Math.round(this.forceSeconds || 13)));
    const resolution = process.env.CUT36_R2V_RES || '720p';
    // the reference clip the model studies: its first 15 seconds, small
    const refClip = path.join(this.dirs.work, `ref-${ref.id}.mp4`);
    if (!fs.existsSync(refClip)) await runFfmpeg(['-i', ref.file, '-t', '15', '-vf', 'scale=480:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-c:a', 'aac', '-b:a', '96k', refClip]).catch(() => null);
    const a = ref.analysis || {};
    const refDescription = `${a.format?.mechanic || a.layout || 'fast cuts that escalate'}`.replace(/\.$/, '');
    const name = this.x.promo?.name || this.p.title;
    const out = path.join(this.dirs.layers, 'master.mp4');
    // story first, then the storyboard, then video from the storyboard
    let boardFrames = [];
    // which model turns the storyboard into film: Seedance (reference-to-video, 720p) or Kling (per-shot prompts and keyframes, 1080p)
    const filmModel = String(this.filmModel || process.env.CUT36_FILM_MODEL || 'seedance').toLowerCase();
    try { boardFrames = await this.storyboardPass(ph, lp, images, { frames: filmModel === 'kling' ? 9 : null }); } catch (e) { if (e?.name === 'StopError' || /stopped/i.test(String(e?.message))) throw e; boardFrames = []; }
    const prodImages = images.slice(0, boardFrames.length ? 2 : 4);
    const refImages = [...prodImages.map((x) => x.path), ...boardFrames.map((b) => b.file)];
    const board = boardFrames.map((b, k) => ({ shot: b.shot, image: prodImages.length + k + 1 }));
    const pst = ph.step('PRODUCER', `Generating the film from ${boardFrames.length ? `the ${boardFrames.length}-frame storyboard, ` : ''}“${ref.title.split('—')[0].trim()}” and ${prodImages.length} real product photo${prodImages.length === 1 ? '' : 's'}`);
    let timings = null;
    if (storySlots?.length) { let t = 0; timings = storySlots.filter((x) => x.role !== 'end-card').map((x) => { const from = t; t += x.dur; return [from, t]; }); }
    const attempt = (withVideo, withAudio) => { const prompt = C.launchPrompt({ plan: lp, productName: name, imageCount: prodImages.length, hasVideo: withVideo, hasAudio: withAudio, refDescription, timings, board }); return tstep('fal.reference_to_video', { inputs: { model: 'bytedance/seedance-2.5/flash/reference-to-video', reference_video: withVideo ? ref.source : null, product_images: prodImages.map((x) => x.name), storyboard_frames: boardFrames.length, audio: withAudio ? 'the generated track' : null, seconds, resolution } , prompt }, () => genReferenceVideo({ prompt, videos: withVideo && fs.existsSync(refClip) ? [refClip] : [], images: refImages, audios: withAudio && music?.file ? [music.file] : [], duration: seconds, resolution, audio: !music?.file }, out, { onStatus: (st) => pst.update(`Generating the film (${String(st).toLowerCase().replace('_', ' ')})`) })); };
    let master = null; let knownCuts = null; const tries = [[true, !!music?.file], [true, false], [false, false]];
    if (filmModel === 'kling' && boardFrames.length >= 2) {
      try {
        const list = (lp.shots || []).filter((x) => x && x.scene); const n = list.length;
        const spans = timings?.length === n ? timings.map(([a, b]) => b - a) : Array.from({ length: n }, () => seconds / n);
        // whole seconds per shot, each boundary as close to the story's as whole seconds allow
        const durs = []; let cum = 0, used = 0;
        spans.forEach((sp, i) => { cum += sp; const end = i === n - 1 ? Math.round(Math.min(30, seconds)) : Math.round(cum); const d = Math.max(1, end - used); durs.push(d); used += d; });
        while (used > 30) { const k = durs.indexOf(Math.max(...durs)); durs[k] -= 1; used -= 1; }
        const productRef = images.length > 1 ? '@Element1' : images.length ? '@Image1' : null;
        const multi = list.map((x, i) => ({ prompt: C.shotPrompt({ shot: x, plan: lp, productName: name, productRef }), duration: durs[i] }));
        const res = process.env.CUT36_KLING_RES || '1080p';
        pst.update(`Generating the film on Kling at ${res}: ${n} directed shots from the storyboard`);
        master = await tstep('fal.storyboard_to_video', { inputs: { model: 'kling/v4/reference-to-video', shots: multi, storyboard_frames: boardFrames.length, product_images: images.slice(0, 4).map((x) => x.name), resolution: res } },
          () => genKlingFilm({ shots: multi, product: images.slice(0, 4).map((x) => x.path), frames: boardFrames.map((b) => b.file), resolution: res }, out, { onStatus: (st) => pst.update(`Generating the film on Kling (${String(st).toLowerCase().replace('_', ' ')})`) }),
          (r) => ({ seconds: r.seconds, request: r.requestId, check: r.check }));
        knownCuts = master.cuts;
      } catch (e) { if (e?.name === 'BudgetError') throw e; pst.update(`Kling would not make it (${String(e.message).slice(0, 90)}); generating with Seedance instead`); master = null; }
    }
    if (!master) for (const [v, au] of tries) { try { master = await attempt(v, au); break; } catch (e) { pst.update(`That attempt was refused (${String(e.message).slice(0, 90)}); trying with ${v ? 'fewer references' : 'the description alone'}`); } }
    if (!master) { pst.fail('The reference-to-video model would not generate this film.'); throw new Error('reference-to-video failed'); }
    const meta = await probeMedia(out);
    if (meta.fps >= 20 && meta.fps <= 60) this.dims.fps = Math.round(meta.fps);
    // a 1080p master is finished at 1080p: the timeline follows the footage, not the other way round
    if (meta.width >= 1080 && meta.height >= 1920 && this.dims.W < 1080 && process.env.CUT36_OUT !== '720') { this.dims.W = 1080; this.dims.H = 1920; }
    // the cut points are read off the film itself (a per-shot model treats the asked-for lengths loosely); the asked-for ones are the fallback
    const seen = (await detectCuts(out, { threshold: 0.28, minGap: 0.22 }).catch(() => [])).map((c) => Math.round(c * this.dims.fps) / this.dims.fps);
    const cuts = seen.length >= 3 || !knownCuts?.length ? seen : knownCuts.filter((c) => c < meta.duration - 0.3);
    this.p.assets.push({ id: 'm1', uploadId: null, name: 'generated-film.mp4', kind: 'video', path: out, duration: meta.duration, width: meta.width, height: meta.height, hasAudio: meta.hasAudio, thumbFile: null, role: 'generated film', note: lp.concept });
    pst.done(`${meta.duration.toFixed(1)}s, ${cuts.length + 1} shots at ${meta.width}×${meta.height}.`);
    this.preview('The generated take', { video: out, caption: 'straight from the model — before the title, voice, captions and sound' });
    const shots = C.launchShots({ masterId: 'm1', masterDuration: meta.duration, cuts, plan: lp, hasBlender: cat.blender.some((t) => t.id === 'text3d'), hasTitleTemplate: true, voiced: !!voice || process.env.CUT36_LAUNCH_TITLE === '0' }); // CUT36_LAUNCH_TITLE=0: no title over the pictures; the ending carries the name
    if (voice) {
      // the voice runs under the whole film; each shot carries the words heard during it
      let t = 0;
      for (const sh of shots) {
        const start = t; t += sh.dur;
        const heard = voice.words.filter((w) => w.end > start && w.start < start + sh.dur);
        sh.line = heard.map((w) => w.text).join(' ');
        sh.layers.unshift({ engine: 'voice', role: 'voice', asset: voice.asset, in: start });
        const cw = heard.map((w) => ({ text: w.text, start: round(Math.max(0, w.start - start), 3), end: round(Math.min(sh.dur, w.end - start), 3) }));
        if (cw.length && cat.motion.some((x) => x.id === 'captions') && !sh.layers.some((l) => l.role === 'overlay')) sh.layers.push({ engine: 'motion', role: 'captions', template: 'captions', alpha: true, props: { words: cw, variant: 'clean', position: 'lower', emphasis: this.x.script?.emphasis || [] } });
      }
    }
    const ec = lp.endCard || {};
    const lastFrame = path.join(this.dirs.work, 'last-frame.jpg');
    await runFfmpeg(['-sseof', '-0.25', '-i', out, '-frames:v', '1', '-q:v', '2', lastFrame]).catch(() => null);
    shots.push({ beat: 'end-card', label: 'End card', why: 'The brand signs off: its own logo, typeface and colours over the film\'s last frame.', dur: 2.8, transition: 'dissolve', fadeOut: true, line: '', picture: 'end card', layers: [{ engine: 'motion', role: 'base', template: 'end-card', props: await this.endingProps({ wordmark: ec.wordmark || name, cta: ec.cta, handle: ec.handle, type: 'launch', lastFrame }) }] });
    this.x.slots = null;
    // a film made of dark, saturated footage closes on a dark card in the brand's accent, not a white page
    const st = C.styleFromTreatment(lp); const kitId = typeof st === 'string' ? st : st.id; const acc = (typeof st === 'object' ? st.palette.accent : null) || this.x.research?.palette?.accent || null;
    const styleKit = { id: kitId, palette: { bg: '#070707', fg: '#f6f6f3', muted: '#9a9a9a', panel: '#141414', ...(acc ? { accent: acc } : {}) } };
    return { shots, styleKit, music: { prompt: lp.music || it.musicPrompt, needed: true }, note: `${lp.concept} ${lp.note || ''}`.trim(), pitch: null, pitchReason: lp.concept };
  }

  /**
   * The UGC film. A creator really says the reviewed script to camera (lip-synced) holding the real product;
   * the generated take is cut at its real cut points, captioned from its own speech, and closed with an end card.
   */
  async ugcFilm(ph, mst, { ref, cat }) {
    const it = this.x.intake; const script = this.x.ugcScript;
    mst.update('Casting and staging the creator');
    const up = await C.ugcPlan({ brief: this.brief, intake: it, research: this.x.research, script, ref });
    this.x.treatment = { concept: script.angle, look: up.look, note: '', ugc: up };
    const images = this.p.assets.filter((a) => a.kind === 'image' && (a.role === 'product image' || a.role === 'supplied image')).slice(0, 4);
    const name = this.x.promo?.name || this.p.title;
    const seconds = Math.max(12, Math.min(30, Math.round(S.wordCount(script) / 2.5 + 2)));
    const resolution = process.env.CUT36_R2V_RES || '720p';
    const out = path.join(this.dirs.layers, 'master.mp4');
    const pst = ph.step('PRODUCER', `Filming the creator: ${String(up.creator).slice(0, 70)}`);
    // casting: one still of the creator in their room holding the real product, drawn before any video; the take is filmed from it
    let cast = null;
    if (process.env.CUT36_STORYBOARD !== '0') {
      const cst = ph.step('ARTIST', 'Casting the creator with the real product');
      try {
        const castFile = path.join(this.dirs.work, 'casting.jpg');
        const cp = `A frame from a real phone video, vertical 9:16, selfie angle at arm's length. ${up.creator}. Setting: ${up.setting}. ${images.length ? `They hold the ${name} from the reference photographs up beside their face with the front of the pack to camera: exactly the same packaging, shape, colours and markings.` : `They hold the ${name}.`} Natural window light, ordinary phone-camera quality, slightly imperfect framing, real skin texture with pores, relaxed half-smile mid-sentence. No text, captions or stickers.`;
        await tstep('fal.casting_frame', { inputs: { model: images.length ? 'nano-banana/edit on the product photos' : 'nano-banana' }, prompt: cp }, () => (images.length ? editImage(images.slice(0, 3).map((x) => x.path), cp, castFile) : genImage(cp, castFile)), () => ({ file: 'casting.jpg' }));
        cast = castFile; this.x.storyboard = castFile;
        this.preview('Casting', { image: castFile, caption: 'the creator and their room, holding the real product — the take is filmed from this frame' });
        cst.done('One casting frame: the creator, the room and the real product.');
      } catch (e) { cst.fail('The image model would not draw the casting frame; filming from the description.'); cast = null; }
    }
    const prodPaths = images.slice(0, cast ? 3 : 4).map((x) => x.path);
    const prompt = C.ugcPrompt({ plan: up, script, productName: name, imageCount: prodPaths.length, castImage: cast ? prodPaths.length + 1 : null });
    let master = null;
    for (const withImages of [true, false]) {
      try { master = await tstep('fal.reference_to_video', { inputs: { model: 'bytedance/seedance-2.5/flash/reference-to-video', product_images: withImages ? images.map((x) => x.name) : [], seconds, resolution, speech: true }, prompt }, () => genReferenceVideo({ prompt: withImages ? prompt : C.ugcPrompt({ plan: up, script, productName: name, imageCount: 0 }), images: withImages ? [...prodPaths, ...(cast ? [cast] : [])] : [], duration: seconds, resolution, audio: true }, out, { onStatus: (st) => pst.update(`Filming the creator (${String(st).toLowerCase().replace('_', ' ')})`) })); break; }
      catch (e) { pst.update(`That take was refused (${String(e.message).slice(0, 90)}); trying again`); }
    }
    if (!master) { pst.fail('The model would not generate this take.'); throw new Error('reference-to-video failed'); }
    const meta = await probeMedia(out);
    if (meta.fps >= 20 && meta.fps <= 60) this.dims.fps = Math.round(meta.fps);
    const cuts = (await detectCuts(out, { threshold: 0.3, minGap: 0.6 })).map((c) => Math.round(c * this.dims.fps) / this.dims.fps);
    this.p.assets.push({ id: 'm1', uploadId: null, name: 'creator-take.mp4', kind: 'video', path: out, duration: meta.duration, width: meta.width, height: meta.height, hasAudio: meta.hasAudio, thumbFile: null, role: 'generated film', note: up.creator });
    // captions come from what was actually said in the take
    let words = [];
    try { const t = await transcribe(out, { workDir: this.dirs.audio }); words = t.words || []; this.x.voice = { asset: 'm1', kind: 'video', words, start: 0, text: t.text }; } catch {}
    pst.done(`${meta.duration.toFixed(1)}s take, ${cuts.length + 1} shots; heard: “${String(this.x.voice?.text || '').slice(0, 110)}…”`);
    this.preview('The creator\'s take', { video: out, caption: 'straight from the model — before captions, music and the end card' });
    // start where they start talking (a breath before the first word) and stop a beat after the last: dead air is not a hook
    const head = words.length ? Math.max(0, Math.round((words[0].start - 0.28) * this.dims.fps) / this.dims.fps) : 0;
    const tail = words.length ? Math.min(meta.duration, Math.round((words[words.length - 1].end + 0.45) * this.dims.fps) / this.dims.fps) : meta.duration;
    const edges = [head, ...cuts.filter((c) => c > head + 0.5 && c < tail - 0.5), tail];
    if (head > 0.2 || tail < meta.duration - 0.2) ttool('editor.trim_take', { speech_starts: words[0]?.start, speech_ends: words[words.length - 1]?.end, take: meta.duration }, { from: head, to: tail, why: 'no dead air before the first word or after the last' });
    // a single unbroken take is cut on the sentences instead
    if (edges.length < 4 && words.length) { edges.length = 0; edges.push(head); for (let i = 1; i < words.length; i++) if (/[.!?]$/.test(words[i - 1].text) && words[i].start - edges[edges.length - 1] > 1.6) edges.push(Math.max(head, words[i].start - 0.08)); edges.push(tail); }
    const shots = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const start = edges[i], dur = round(edges[i + 1] - edges[i], 3); if (dur < 0.25) continue;
      const heard = words.filter((w) => w.end > start && w.start < start + dur);
      const layers = [{ engine: 'footage', role: 'base', asset: 'm1', in: start, audio: true, zoom: i % 2 ? [1.0, 1.05] : null }];
      const cw = heard.map((w) => ({ text: w.text, start: round(Math.max(0, w.start - start), 3), end: round(Math.min(dur, w.end - start), 3) }));
      if (cw.length && cat.motion.some((t) => t.id === 'captions')) layers.push({ engine: 'motion', role: 'captions', template: 'captions', alpha: true, props: { words: cw, variant: 'pop', position: 'lower', emphasis: script.emphasis || [] } });
      shots.push({ beat: i === 0 ? 'hook' : 'story', label: i === 0 ? 'To camera' : `Beat ${i + 1}`, why: script.beats[Math.min(script.beats.length - 1, i)]?.show || '', dur, transition: 'cut', line: heard.map((w) => w.text).join(' '), picture: script.beats[Math.min(script.beats.length - 1, i)]?.show || 'creator to camera', layers });
    }
    const ec = up.endCard || {};
    shots.push({ beat: 'end-card', label: 'End card', why: 'The brand signs off: the real product on the brand\'s own colours, with its logo and typeface.', dur: 2.8, transition: 'cut', fadeOut: true, line: '', picture: 'end card', layers: [{ engine: 'motion', role: 'base', template: 'end-card', props: await this.endingProps({ wordmark: ec.wordmark || name, cta: ec.cta, handle: ec.handle, type: 'ugc' }) }] });
    this.x.slots = null; this.x.script = script;
    const pal = this.x.research?.palette;
    return { shots, styleKit: pal?.accent ? { id: 'pop', palette: { accent: pal.accent } } : 'pop', music: { prompt: up.music || 'soft lo-fi bed, light and unobtrusive', needed: true }, note: script.angle, pitch: null, pitchReason: script.angle };
  }

  /** Author one bespoke scene, check it actually builds and stays in frame, repair once if not. */
  async authorScene(sc, tr, style, shots, direction = null) {
    const layerOf = () => shots.find((x) => x.sceneId === sc.id)?.layers.find((l) => l.scene === sc.id);
    // when a reviewer sent the scene back, start from the current code and their direction
    const prior = direction ? layerOf()?.custom : null;
    let code = prior ? { html: prior.html, css: prior.css, js: prior.js.replace(/^for \(const im of root[^\n]*\n/, '') } : null;
    let problems = direction, ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try { code = await C.authorScene({ shot: sc.shot, tr, brief: this.brief, research: this.x.research, duration: sc.duration, assets: this.p.assets, fix: (attempt || direction) && code ? { ...code, problems } : null }); }
      catch (e) { problems = String(e.message); continue; }
      C.attachScene(shots, sc.id, code, this.p.assets, sc.shot);
      const layer = layerOf();
      try {
        const still = await motionStill({ html: layer.custom.html, css: layer.custom.css, js: layer.custom.js, props: layer.props, style, allowUnsafe: true }, { width: this.dims.W, height: this.dims.H, fps: this.dims.fps, duration: sc.duration, time: sc.duration * 0.72, outFile: path.join(this.dirs.work, `scene-${sc.id}-try${attempt + 1}.png`) });
        const clipped = (still.lint || []).filter((l) => l.kind === 'clipped'), tiny = (still.lint || []).filter((l) => l.kind === 'tiny-type');
        ttool('motion.check_scene', { scene: sc.id, attempt: attempt + 1 }, { still: still.file, lint: still.lint });
        if (!clipped.length && !tiny.length) ok = true;
        else problems = [clipped.length ? `These texts are cut off by the 1080x1920 frame: ${clipped.map((b) => `"${b.text}"`).join(', ')}. Reflow so everything fits inside the safe area.` : '', tiny.length ? `These texts are too small to read on a phone (${tiny.map((b) => `"${b.text}" at ${Math.round(b.fontPx)}px`).join(', ')}). Nothing below 40px; captions 48px or more.` : ''].filter(Boolean).join(' ');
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
      try { const sheet = await assetSheet(frames, path.join(this.dirs.work, 'keyframes.jpg')); this.preview('Keyframes', { image: sheet, caption: 'every shot\'s first frame, built on the real product — reviewed before any video is generated' }); rev = await C.reviewKeyframes({ sheet, frames, tr, brief: this.brief }); } catch (e) { rev = null; }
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
    const out = await tstep('assemble', { inputs: { version: v, shots: ok.map((s) => s.id) } }, () => assembleVersion({ shots: ok, files: ok.map((s) => this.x.files[s.id]), music, outFile, fps: this.dims.fps, type: this.x.intake?.editType || 'launch', voiceLed: !!this.x.voice, finish: this.x.promo && !this.video ? ({ launch: 'film', ugc: 'phone', motion: 'none' }[this.x.intake?.editType] || 'none') : 'none' }));
    this.pushShots();
    const tcount = {}; for (const sh of ok.slice(1)) tcount[sh.transition || 'cut'] = (tcount[sh.transition || 'cut'] || 0) + 1;
    est.done(`${ok.length} shots, ${out.duration.toFixed(1)}s, ${out.width}×${out.height}${music ? `, ${music.source}` : ''}. Joins: ${Object.entries(tcount).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
    const version = { v, url: mediaUrl(outFile) + `?t=${Date.now()}`, duration: round(out.duration, 2), createdAt: new Date().toISOString(), note, changed: changed || [] };
    this.x.versionFiles = { ...(this.x.versionFiles || {}), [v]: outFile };
    this.patch({ versions: [...this.p.versions, version] });
    this.item({ type: 'version', v, url: version.url, duration: version.duration, note, changed: changed || [] });
    ph.close();
    return version;
  }

  /**
   * The review engine for brand films: a cold viewer who is told nothing watches the export, an executive
   * producer scores it against a rubric, and the fixes are carried out — up to two rounds.
   */
  /**
   * Listen to the export and check that every caption sits on its word. Returns a row for the review
   * and, when they do not line up, re-times the captions from what is actually heard.
   */
  async syncCheck(file) {
    const capShots = this.x.shots.filter((s) => s.layers.some((l) => l.template === 'captions' && l.props?.words?.length));
    if (!capShots.length) return null;
    const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
    const expected = [];
    for (const s of capShots) for (const l of s.layers) if (l.template === 'captions') for (const w of l.props.words || []) expected.push({ t: s.start + w.start, text: norm(w.text) });
    let heard = [];
    try { heard = (await transcribe(file, { workDir: this.dirs.audio })).words || []; } catch { return null; }
    if (!heard.length) return null;
    const deltas = []; let j = 0;
    for (const e of expected) { if (!e.text) continue; for (let k = j; k < Math.min(heard.length, j + 8); k++) if (norm(heard[k].text) === e.text) { deltas.push(heard[k].start - e.t); j = k + 1; break; } }
    if (deltas.length < Math.max(4, expected.length * 0.4)) return null;
    const abs = deltas.map(Math.abs).sort((a, b) => a - b); const med = abs[Math.floor(abs.length / 2)]; const p90 = abs[Math.floor(abs.length * 0.9)];
    const ok = med <= 0.14 && p90 <= 0.4;
    const fixed = [];
    if (!ok) for (const s of capShots) {
      const l = s.layers.find((x) => x.template === 'captions'); const inShot = heard.filter((w) => w.start >= s.start - 0.02 && w.start < s.start + s.dur);
      if (!inShot.length) continue;
      l.props = { ...l.props, words: inShot.map((w) => ({ text: w.text, start: round2(Math.max(0, w.start - s.start)), end: round2(Math.min(s.dur, w.end - s.start)) })) }; fixed.push(s.id);
    }
    ttool('review.caption_sync', { captions: expected.length, heard: heard.length }, { matched: deltas.length, median_ms: Math.round(med * 1000), p90_ms: Math.round(p90 * 1000), ok, retimed_shots: fixed });
    return { row: { label: 'Captions on the voice', value: `${Math.round(med * 1000)} ms off (median), ${Math.round(p90 * 1000)} ms at worst`, ok }, fixed };
  }

  async reviewPhase() {
    const refSheet = await referenceSheet(this.x.ref).catch(() => null);
    // a playbook film is fixed design filled with content: it is reviewed, not redesigned shot by shot
    const maxRounds = this.fast || this.x.canvas ? 1 : 3;
    for (let round = 1; round <= maxRounds; round++) {
      this.setState('critiquing');
      const v = this.p.versions.length; const file = this.x.versionFiles[v];
      const it = this.item({ type: 'critique', v, status: 'running', verdict: '', measured: [], notes: [] });
      this.publicShots();
      let rev, measured = [];
      try {
        rev = await tstep('review_engine.film', { inputs: { version: v, round } }, async () => {
          measured = await measure({ file, shots: this.x.shots, slots: this.x.slots, fps: this.dims.fps, lintByShot: this.x.lint, source: [this.p.brief, this.x.research?.title, this.x.research?.description, ...(this.x.research?.headlines || []), ...(this.x.research?.products || []), this.x.voice?.text].filter(Boolean).join(' \n ') });
          const sync = await this.syncCheck(file).catch(() => null); if (sync) measured.push(sync.row);
          const pick = this.x.shots.length > 18 ? this.x.shots.filter((_, i) => i % Math.ceil(this.x.shots.length / 18) === 0) : this.x.shots;
          const sheet = await contactSheet(file, pick.map((sh) => round2(sh.start + sh.dur * 0.6)), path.join(this.dirs.work, `review-v${v}.jpg`), { cols: Math.min(6, pick.length), cellW: 230 });
          const r = await S.reviewFilm({ sheet, shots: pick.map((sh) => ({ id: sh.id, start: sh.start, dur: sh.dur, beat: sh.beat, line: sh.line || '', picture: sh.picture || sh.label })), script: this.x.script, brief: this.brief, type: this.x.intake.editType, measured, refSheet });
          r.syncFixed = sync?.fixed || [];
          r.__trace = { pass: r.pass, scores: r.scores, average: r.average, cold_viewer: r.cold, verdict: r.verdict, fixes: r.fixes, measured };
          return r;
        });
      } catch (e) { this.item({ ...it, status: 'done', verdict: `The review could not run (${String(e.message).slice(0, 80)}).` }); return; }
      this.check();
      const rows = [...Object.entries(rev.scores).map(([k, n]) => ({ label: `Reviewer · ${k}`, value: `${n}/10`, ok: Number(n) >= 7 })), { label: 'Cold viewer understood', value: String(rev.cold?.what_is_it || 'unclear').slice(0, 140), ok: rev.pass || rev.scores.clarity >= 8 }, ...measured.map(({ label, value, ok }) => ({ label, value, ok }))];
      this.item({ ...it, status: 'done', verdict: `${rev.pass ? 'Passes review' : 'Sent back'} at ${rev.average}/10. ${rev.verdict}`, measured: rows, notes: rev.fixes.map((f) => { const sh = this.x.shots.find((x) => x.id === f.shot); return { shot: f.shot, t: sh ? round2(sh.start) : 0, issue: f.problem, evidence: `cold viewer: ${(rev.cold?.weak_shots || []).find((w) => w.shot === f.shot)?.why || 'flagged by the reviewer'}`, fix: f.instruction }; }) });
      this.x.reviews = [...(this.x.reviews || []), { v, round, pass: rev.pass, average: rev.average, scores: rev.scores }];
      const syncFixed = rev.syncFixed || [];
      if (rev.pass || !rev.fixes.length || round === maxRounds) {
        if (!syncFixed.length) { this.x.finalVersion = this.bestVersion(); return; }
        // the film is through, but its captions were off the voice: that is corrected whatever the round
        this.setState('revising'); this.say('The captions were not sitting on the words. I re-timed them from what is actually heard in the export.');
        for (const id of syncFixed) this.x.status[id] = { status: 'pending', progress: 0, thumb: this.x.status[id]?.thumb || null };
        this.pushShots();
        await this.producePhase({ note: 'Captions re-timed to the voice', changed: syncFixed });
        this.x.finalVersion = this.p.versions.length; return;
      }
      // carry out every fix the reviewer ordered, then render them together as one new version
      this.setState('revising');
      this.say(`Review ${rev.average}/10 — not through yet. Fixing ${rev.fixes.map((f) => `${f.shot} (${f.problem})`).join('; ')}.`);
      const cat = await D.catalog(); const changedAll = [];
      for (const f of rev.fixes) {
        const sh = this.x.shots.find((x) => x.id === f.shot); if (!sh) continue;
        try { const { changes } = await D.planRevision({ instruction: f.instruction, range: [sh.start, sh.start + sh.dur], shots: this.x.shots, assets: this.p.assets, cat, brief: this.brief, styleKit: typeof this.x.styleKit === 'string' ? this.x.styleKit : this.x.styleKit?.id, source: 'critic' }); changedAll.push(...D.applyChanges(this.x.shots, changes, { assets: this.p.assets, cat })); ttool('director.apply_review_fix', { shot: f.shot, instruction: f.instruction }, { changes }); } catch {}
      }
      const changed = [...new Set([...changedAll, ...syncFixed])];
      if (!changed.length) { this.x.finalVersion = this.bestVersion(); return; }
      for (const id of changed) this.x.status[id] = { status: 'pending', progress: 0, thumb: this.x.status[id]?.thumb || null };
      this.pushShots();
      await this.producePhase({ note: `Review fixes: ${rev.fixes.map((f) => f.problem).join('; ')}`, changed });
    }
  }
  /** The version with the best review score (ties go to the later one). */
  bestVersion() { const r = this.x.reviews || []; if (!r.length) return this.p.versions.length; return [...r].sort((a, b) => b.average - a.average || b.v - a.v)[0].v; }

  // ---- 6. critique → one targeted revision → keep the stronger cut
  async critiquePhase() {
    if (this.x.promo && !this.video) return this.reviewPhase();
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
