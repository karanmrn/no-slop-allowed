// The run: one project's state machine.
//
//   intake → [form] → scouting → [reference] → pitching → planning → [connectors] → producing
//          → assembling → critiquing → revising → done          ([bracketed] states wait on the creator)
//
// Every state change is timed (project.timing) so slow transitions are visible and fixable.
// Work that does not depend on an answer keeps going while the run is waiting.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, readJson, writeJson, uid, round, fmtTime } from './util.js';
import { saveProject, projectDir, planFile, mediaUrl, startPrep, getUpload, publicProject } from './store.js';
import { connectorStates, loadSettings, setConnector, CONNECTOR_DEFS } from './connectors.js';
import { scout, fetchComments, readAudience, signalScore, urlsIn } from './scout.js';
import { ensureThumb, analyzeReference, CATEGORIES } from './library.js';
import * as D from './director.js';
import { renderShot, shotEngines, resolveMusic, beatsFor, assembleVersion, resolveStyle } from './producer.js';
import { critique } from './critic.js';
import { warmMotion } from '../engines/motion/index.js';

const runs = new Map();
export const getRun = (id) => runs.get(id) || null;
export function ensureRun(project) { let r = runs.get(project.id); if (!r) { r = new Run(project); runs.set(project.id, r); } return r; }

const ENGINE_NAMES = { ffmpeg: 'FFmpeg', motion: 'motion graphics', blender: 'Blender', fal: 'fal' };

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
    const dir = projectDir(project.id);
    this.dirs = { root: dir, layers: ensureDir(path.join(dir, 'layers')), shots: ensureDir(path.join(dir, 'shots')), thumbs: ensureDir(path.join(dir, 'thumbs')), renders: ensureDir(path.join(dir, 'renders')), audio: ensureDir(path.join(dir, 'audio')), work: ensureDir(path.join(dir, 'work')) };
    this.dims = { W: 720, H: 1280, fps: 30 };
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
  patch(patch) { Object.assign(this.p, patch); this.emit({ type: 'project', patch }); this.save(); }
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
  /** Post a waiting item and resolve when the creator answers it. */
  ask(it) {
    const posted = this.item({ ...it, status: 'waiting', answer: null });
    const prev = this.p.status;
    this.patch({ status: 'waiting' });
    return new Promise((resolve) => { this.waiters.set(posted.id, (value) => { this.waiters.delete(posted.id); this.patch({ status: prev === 'waiting' ? 'running' : prev }); resolve({ item: posted, value }); }); });
  }
  answer(itemId, value) { const w = this.waiters.get(itemId); if (!w) return false; w(value); return true; }
  stop() { this.stopped = true; for (const [id, w] of this.waiters) w({ stopped: true }); }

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

  // ---- lifecycle
  async start() {
    if (this.busy) return; this.busy = true;
    try {
      await this.intakePhase(); this.check();
      await this.scoutPhase(); this.check();
      await this.planPhase(); this.check();
      await this.connectorPhase(this.x.shots); this.check();
      await this.producePhase({ note: 'First cut' }); this.check();
      await this.critiquePhase(); this.check();
      this.finish();
    } catch (e) { this.fail(e); } finally { this.busy = false; this.saveNow(); }
  }
  fail(e) {
    if (e instanceof Stopped) { this.patch({ status: 'stopped' }); this.say('Stopped. Tell me how to pick it up.'); return; }
    console.error('[run]', this.p.id, e);
    this.item({ type: 'error', text: `I hit a problem while ${this.p.state === 'producing' ? 'rendering' : this.p.state}: ${String(e.message || e).split('\n')[0].slice(0, 220)}`, detail: String(e.stderrTail || e.stack || '').slice(0, 1500) });
    this.patch({ status: 'error' });
  }
  finish() {
    this.setState('done', 'done');
    const t = this.p.timing; const slow = [...t.transitions].sort((a, b) => b.ms - a.ms)[0];
    this.x.timing = t;
    this.say(`That's the cut. Click a shot on the timeline, or drag across any part of it, and tell me what should change.`);
  }

  // ---- 1. intake
  async intakePhase() {
    this.setState('intake');
    const ph = this.phase('Reading your material');
    const video = this.p.assets.find((a) => a.kind === 'video');
    const st = ph.step('DIRECTOR', video ? 'Watching your clip' : this.p.brief ? 'Reading the brief' : 'Starting from nothing');
    warmMotion().catch(() => {});
    let sheet = null, transcript = { text: '', words: [] };
    if (video) {
      const job = startPrep(getUpload(video.uploadId) || { ...video, id: video.uploadId });
      sheet = await job.sheet;
      // do not hold intake hostage to transcription: take it if it is ready within a few seconds
      // never hold intake hostage to transcription: use it only if it has already landed (it started at upload)
      transcript = await Promise.race([job.transcript, new Promise((r) => setTimeout(() => r(null), 250))]) || { text: '', words: [], pending: true };
      this.transcriptJob = job.transcript;
    }
    const it = await D.intake({ brief: this.p.brief, assets: this.p.assets, sheet, transcript: transcript.text, autonomous: this.p.autonomous });
    this.x.intake = it; this.x.transcript = transcript;
    st.done(it.read);
    this.patch({ title: it.title || this.p.title, format: it.format, editType: it.editType });
    this.say(it.say || it.read);
    const needsForm = !this.p.autonomous && video && (!it.specific || !this.p.brief.trim());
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
  get brief() { return [this.p.brief, this.x.briefAddendum].filter(Boolean).join('\n'); }

  // ---- 2. scout
  async scoutPhase() {
    this.setState('scouting');
    const it = this.x.intake;
    const ph = this.phase('Finding the reference');
    let conns = await connectorStates();
    let scoutOn = conns.find((c) => c.id === 'scout')?.enabled;
    const scoutInstalled = conns.find((c) => c.id === 'scout')?.installed;
    const links = urlsIn(this.p.brief);
    if ((it.liveQueries?.length || links.length) && !scoutOn && scoutInstalled) {
      this.setState('connectors', 'waiting');
      const { item, value } = await this.ask({ type: 'connectors', title: 'Can I search for live references?', text: links.length ? `You pasted a link. I'd like to open it, read its numbers and study how it is cut.` : it.song ? `You named “${it.song}”. I'd like to find the edits of it that actually spread, and cut yours to the one that carried furthest.` : `I'd like to look at what is working right now for this format, not just the saved library.`,
        requests: [{ connector: 'scout', name: 'Web scout', role: 'Discovery', reason: links.length ? `Download ${links.length > 1 ? 'those posts' : 'that post'} with ${links.length > 1 ? 'their' : 'its'} views, likes, shares and comments, and measure the cuts.` : `Search ${it.liveQueries.map((q) => `“${q}”`).join(' and ')}, read views, likes, comments and follower counts, and download the strongest edits to study their cuts.`, shots: [], fallback: 'I stay with the ten curated references.', installed: true }] });
      this.check();
      this.item({ ...item, status: 'answered', answer: value });
      if (value?.scout) { setConnector('scout', true); scoutOn = true; this.emit({ type: 'connectors' }); }
      this.setState('scouting');
    }
    const st = ph.step('SCOUT', scoutOn && links.length ? 'Opening your link' : scoutOn && it.liveQueries?.length ? `Searching live edits: ${it.liveQueries.join(' · ')}` : 'Matching the brief against the reference library');
    const res = await scout({ brief: this.brief, intake: it, hasFootage: this.p.assets.some((a) => a.kind === 'video'), liveEnabled: scoutOn, onLog: (m) => st.update(m.charAt(0).toUpperCase() + m.slice(1)) });
    const top = res.ranked.slice(0, 4);
    this.x.sound = res.sound || null;
    await Promise.all(top.map((r) => ensureThumb(r.ref)));
    st.update(`Ranked ${res.ranked.length} references on construction fit, then spread, outlier reach, comments and likes`);
    st.done(`Pool: ${res.pool}. Best format match: ${top[0].format || top[0].ref.title} — “${top[0].ref.title}” (fit ${top[0].fit}, signal ${top[0].signal.score}).`);
    const candidates = top.map((r) => ({ id: r.ref.id, title: r.ref.title, creator: r.ref.creator, platform: r.ref.platform, thumb: mediaUrl(path.join(this.dirs.root, '..', '..', 'cache', 'thumbs', r.ref.id + '.jpg')), video: mediaUrl(r.ref.file), duration: r.ref.duration, category: r.ref.category, format: r.format, fit: r.fit, why: r.why, metrics: { views: null, likes: null, comments: null, shares: null, reposts: null, followers: null, ...r.ref.metrics }, signal: { score: r.signal.score, coverage: r.signal.coverage, notes: r.signal.notes, parts: r.signal.parts } }));
    const reasonFor = (r) => `${r.why} ${r.signal.notes[0] ? r.signal.notes[0].charAt(0).toUpperCase() + r.signal.notes[0].slice(1) + '.' : ''}`.trim();
    let chosen = top[0];
    const base = { type: 'references', title: 'Reference', pool: res.pool, candidates, chosen: chosen.ref.id, reason: reasonFor(chosen) };
    if (this.p.autonomous) this.item({ ...base, status: 'auto' });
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
    an.done(`${a.shotCount} shots, median ${a.pacing.median}s, ${a.pacing.cutsPer10s} cuts per 10s. ${a.layout}.`);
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
    const video = this.p.assets.find((a) => a.kind === 'video');
    // a talking edit can only be as long as what was said: never run the timeline past the footage
    if (video && it.editType === 'talking') {
      const w0 = this.x.transcript?.words?.[0]?.start ?? 0;
      it.targetSeconds = Math.max(4, Math.min(it.targetSeconds, video.duration - Math.max(0, w0 - 0.15) - 0.15));
    }
    this.x.slots = D.fitSlots(D.slotsFromReference(ref, it.targetSeconds), video && it.editType === 'talking' ? it.targetSeconds : null);
    const audioAsset = this.p.assets.find((a) => a.kind === 'audio');
    const pst = ph.step('DIRECTOR', 'Hearing three pitches for this edit');
    const [pitchList, beats, aud] = await Promise.all([
      D.pitches({ brief: this.brief, intake: it, ref, slots: this.x.slots }),
      audioAsset ? beatsFor(audioAsset.path) : it.song && (ref.songMatch || this.x.sound) ? beatsFor((ref.songMatch ? ref : this.x.sound).file) : null,
      this.audienceJob || null,
    ]);
    this.check();
    pst.done(pitchList.map((p) => p.name).join(' · '));
    const pitchItem = this.item({ type: 'pitches', status: 'running', pitches: pitchList.map((p) => ({ id: p.id, name: p.name, logline: p.logline, moves: p.moves })), chosen: null, reason: null });
    if (aud?.findings?.length) ph.step('ANALYST', 'Reading what its viewers reacted to').done(aud.findings.map((f) => `${f.about}: ${f.editNote}`).join(' · '));
    this.setState('planning');
    const mst = ph.step('DIRECTOR', `Mapping ${this.x.slots.length} reference slots onto your story`);
    let plan;
    const hasMusic = !!audioAsset || !!(it.song && (ref.songMatch || this.x.sound));
    if ((it.editType === 'treatments' || it.editType === 'hype') && video) {
      const { params } = await D.creativeParams({ brief: this.brief, intake: it, ref, pitchList, cat, count: it.editType === 'treatments' ? 8 : 4 });
      plan = it.editType === 'treatments' ? await D.planTreatments({ it, asset: video, params, cat, beats, hasMusic }) : await D.planHype({ it, asset: video, slots: this.x.slots, params, cat, beats, hasMusic });
      plan.pitch = params.pitch; plan.pitchReason = params.pitchReason;
      // code-planned edits define their own slots (still paced by the reference where it has cuts)
      this.x.slots = it.editType === 'hype' && this.x.slots.length >= 5 ? this.x.slots.slice(0, plan.shots.length) : null;
    } else {
      let tr = this.x.transcript;
      if (it.editType === 'talking' && tr?.pending && this.transcriptJob) { mst.update('Waiting for the transcript of your clip'); tr = await this.transcriptJob; this.x.transcript = tr; mst.update(`Mapping ${this.x.slots.length} reference slots onto your story`); }
      const words = tr?.words || [];
      const speechStart = words.length ? Math.max(0, words[0].start - 0.15) : 0;
      const assets = this.p.assets.map((a) => ({ ...a, role: a.kind === 'video' ? (words.length > 5 ? 'talking footage' : 'footage') : a.kind }));
      const { plan: raw } = await D.planShots({ brief: this.brief, intake: it, ref, slots: this.x.slots, pitchList, assets, transcript: tr?.text, cat, revisionNote: it.burnedInCaptions ? 'The creator\'s footage already has captions burned in — set "captions": false on every shot.' : null });
      if (it.burnedInCaptions) for (const sh of raw.shots || []) sh.captions = false;
      plan = D.materializePlan({ plan: raw, slots: this.x.slots, assets: this.p.assets, words, cat, speechStart });
    }
    this.check();
    plan.shots.forEach((s, i) => { s.id = 's' + (i + 1); });
    this.x.shots = plan.shots; this.x.styleKit = plan.styleKit; this.x.music = plan.music; this.x.status = {}; this.x.cat = { motion: cat.motion.length, blender: cat.blender.length, looks: cat.looks.length };
    const chosenPitch = pitchList.find((p) => p.id === plan.pitch) || pitchList[0];
    this.item({ ...pitchItem, status: 'auto', chosen: chosenPitch?.id || null, reason: plan.pitchReason || null });
    const shots = this.publicShots();
    const mix = {}; for (const s of shots) for (const e of s.engines) mix[e] = (mix[e] || 0) + 1;
    const total = round(shots.reduce((a, s) => a + s.dur, 0), 1);
    mst.done(`${shots.length} shots, ${total}s — ${Object.entries(mix).map(([k, n]) => `${ENGINE_NAMES[k]} on ${n}`).join(', ')}. Style: ${plan.styleKit}.`);
    this.patch({ shots });
    this.item({ type: 'shotmap', title: 'Shot map', styleKit: plan.styleKit, note: plan.note || '' });
    if (plan.note) this.say(plan.note);
    ph.close();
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
      const independent = shots.filter((s) => !D.connectorsNeeded([s]) || Object.keys(D.connectorsNeeded([s])).every((id) => by[id]?.enabled));
      if (independent.length && !only) this.prerender = this.renderShots(independent, { quiet: true }).catch(() => {});
      const why = { blender: (n) => `The reference does ${n.shots.length > 1 ? 'these beats' : 'this beat'} in real 3D — depth, rotation, light on a surface. Faking it flat would lose the thing that makes the format work.`, motion: (n) => `Titles, captions and labels need to be animated and typeset frame by frame.`, fal: () => `Some shots need imagery that does not exist yet.` };
      const { item, value } = await this.ask({ type: 'connectors', title: askable.length > 1 ? 'I need a couple of apps for this cut' : `Can I turn ${by[askable[0]].name} on?`, text: `I mapped every shot to the tool that should make it. ${askable.length > 1 ? 'These are switched off' : 'This one is switched off'} — I'd rather ask than quietly work around it.`,
        requests: askable.map((id) => ({ connector: id, name: by[id].name, role: by[id].role, reason: `${why[id]?.(need[id]) || ''} Used for: ${need[id].reasons.slice(0, 3).join('; ')}.`, shots: need[id].shots, fallback: fallbackText[id] || 'Those shots are simplified.', installed: true })) });
      this.check();
      this.item({ ...item, status: 'answered', answer: value });
      for (const id of askable) { if (value?.[id]) setConnector(id, true); else declined.push(id); }
      this.emit({ type: 'connectors' });
    }
    if (declined.length) { D.applyFallbacks(shots, declined); this.pushShots(); }
  }

  // ---- 5. render + assemble
  renderCtx() { return { ...this.dims, dirs: this.dirs, style: resolveStyle(this.x.styleKit), assets: this.p.assets, quality: loadSettings().quality }; }
  async renderShots(list, { quiet } = {}) {
    this.x.status ||= {}; this.x.files ||= {}; this.x.lint ||= {};
    const ctx = this.renderCtx();
    let lastPush = 0;
    const push = (force) => { const now = Date.now(); if (force || now - lastPush > 350) { lastPush = now; this.pushShots(); } };
    const perEngine = {}; const notes = [];
    await Promise.all(list.map(async (s) => {
      const st = (this.x.status[s.id] = { ...(this.x.status[s.id] || {}), status: 'rendering', progress: 0.02 });
      push(true);
      try {
        const res = await renderShot(s, { ...ctx, onProgress: (f) => { st.progress = Math.max(st.progress, round(f, 2)); push(); } });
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
    const mst = !this.x.musicFile && !changed ? ph.step('PRODUCER', 'Sorting out the soundtrack') : null;
    const musicJob = this.x.musicFile ? Promise.resolve(this.x.musicFile) : resolveMusic({ assets: this.p.assets, plan: { music: this.x.music }, ref: this.x.ref, sound: this.x.sound, intake: this.x.intake, dirs: this.dirs, falOn, duration, onNote: (t) => mst?.update(t.charAt(0).toUpperCase() + t.slice(1)) }).then((m) => { this.x.musicFile = m; mst?.done(m ? `Using ${m.source}.` : 'No music: the footage audio carries it.'); return m; }).catch((e) => { mst?.fail(e.message); return null; });
    const counts = {}; for (const s of list) { const p = shotEngines(s).primary; counts[p] = (counts[p] || 0) + 1; }
    const rst = ph.step('PRODUCER', `Rendering ${list.length} shot${list.length > 1 ? 's' : ''}: ${Object.entries(counts).map(([k, n]) => `${n} in ${ENGINE_NAMES[k]}`).join(', ')}`);
    if (this.prerender) { await this.prerender; this.prerender = null; }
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
    const out = await assembleVersion({ shots: ok, files: ok.map((s) => this.x.files[s.id]), music, outFile });
    est.done(`${ok.length} shots, ${out.duration.toFixed(1)}s, ${out.width}×${out.height}${music ? `, ${music.source}` : ''}.`);
    const version = { v, url: mediaUrl(outFile) + `?t=${Date.now()}`, duration: round(out.duration, 2), createdAt: new Date().toISOString(), note, changed: changed || [] };
    this.x.versionFiles = { ...(this.x.versionFiles || {}), [v]: outFile };
    this.patch({ versions: [...this.p.versions, version] });
    this.item({ type: 'version', v, url: version.url, duration: version.duration, note, changed: changed || [] });
    ph.close();
    return version;
  }

  // ---- 6. critique → one targeted revision
  async critiquePhase() {
    this.setState('critiquing');
    const v = this.p.versions.length;
    const file = this.x.versionFiles[v];
    const it = this.item({ type: 'critique', v, status: 'running', verdict: '', measured: [], notes: [] });
    let c;
    try { c = await critique({ file, shots: this.x.shots, slots: this.x.slots, brief: this.brief, ref: this.x.ref, fps: this.dims.fps, lintByShot: this.x.lint, workDir: this.dirs.work, version: v }); }
    catch (e) { this.item({ ...it, status: 'done', verdict: `The critic could not review this cut (${String(e.message).slice(0, 80)}).` }); return; }
    this.check();
    this.item({ ...it, status: 'done', verdict: c.verdict, measured: c.measured.map(({ label, value, ok }) => ({ label, value, ok })), notes: c.notes });
    if (!c.change) return;
    this.setState('revising');
    const shot = this.x.shots.find((s) => s.id === c.change.shot);
    this.say(`The critic's note on ${shot.id} at ${fmtTime(shot.start)}: ${c.change.instruction} I'm making that one change and keeping v${v} so you can compare.`);
    await this.revise({ instruction: c.change.instruction, range: c.change.range, source: 'critic' });
  }

  async revise({ instruction, range, source }) {
    const cat = await D.catalog();
    const ph = this.phase(source === 'critic' ? 'Acting on the critique' : 'Working on your change');
    const st = ph.step('DIRECTOR', range ? `Rethinking ${fmtTime(range[0])}–${fmtTime(range[1])}` : 'Rethinking the cut');
    this.publicShots(); // refresh start times
    const { say, changes } = await D.planRevision({ instruction, range, shots: this.x.shots, assets: this.p.assets, cat, brief: this.brief, styleKit: this.x.styleKit, source });
    const changed = D.applyChanges(this.x.shots, changes, { assets: this.p.assets, cat });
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
    try {
      if (!this.x.shots?.length) { this.p.brief = [this.p.brief, text].filter(Boolean).join('\n'); this.busy = false; return this.start(); }
      this.setState('revising');
      await this.revise({ instruction: text, range, source: 'creator' });
      this.setState('done', 'done');
    } catch (e) { this.fail(e); } finally { this.busy = false; this.saveNow(); }
  }
}

export { publicProject };
