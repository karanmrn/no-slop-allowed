// In-browser stand-in for the Cut36 server. Same interface as the real `api` in api.js, and it speaks the
// contract in docs/api.md: items are upserted by id, project fields arrive as shallow patches.
// ?mock=<scenario> lands the UI in a named state; ?mock=flow plays the journey in real time (&speed=4 to hurry).

const REEL = (id) => ({ video: `/refs/reels/${id}.mp4`, thumb: `mock-media/ref-${id}.jpg` });
const SAMPLE = '/media/sample/final.mp4';
const clone = (v) => JSON.parse(JSON.stringify(v));

// Engagement numbers are the ones observed for the curated reels (references/reel-data.json).
// Views, shares and followers were not observable there, so those signal parts stay unobserved.
const band = (x, lo, hi) => Math.max(0, Math.min(1, Math.log(x / lo) / Math.log(hi / lo)));
function signal(m) {
  const parts = {
    spread: { observed: false },
    outlier: m.followers && m.views ? { observed: true, value: band(m.views / m.followers, 1, 100), raw: Math.round((m.views / m.followers) * 10) / 10, unit: '× followers' } : { observed: false },
    comments: m.comments != null ? { observed: true, value: band(m.comments, 20, 20000), raw: m.comments, unit: 'comments' } : { observed: false },
    likes: m.likes != null ? { observed: true, value: band(m.likes, 500, 300000), raw: m.likes, unit: 'likes' } : { observed: false },
  };
  const W = { spread: 0.35, outlier: 0.3, comments: 0.2, likes: 0.15 };
  let num = 0; let den = 0; let seen = 0;
  for (const k of Object.keys(W)) if (parts[k].observed) { num += W[k] * parts[k].value; den += W[k]; seen++; }
  const coverage = seen / 4;
  const score = den ? Math.round((num / den) * (0.7 + 0.3 * coverage) * 1000) / 1000 : 0;
  const notes = [];
  if (!parts.spread.observed) notes.push('Shares and reposts are not public on this platform.');
  if (!parts.outlier.observed) notes.push('Views and followers were not observable, so no outlier ratio.');
  return { score, coverage, parts, notes };
}
const ref = (id, title, creator, category, duration, likes, comments, extra = {}) => {
  const metrics = { views: null, likes, comments, shares: null, reposts: null, followers: null };
  return { id, title, creator, platform: 'instagram', ...REEL(id), duration, category, pool: 'curated', metrics, signal: signal(metrics), ...extra };
};
const LIBRARY = [
  ref('Df2136ZTtf3', 'Showing the edit', 'willasvlogs', 'human_led', 25.4, 191021, 333),
  ref('DgDVK5gB_Ul', 'Anatomy animation skill', 'millee.md', 'human_led', 42.95, 1205, 1052),
  ref('DfpKmB5vGmW', 'Twelve visual treatments', 'gangadhar.online', 'motion_graphics', 19.87, 15531, 5524),
  ref('DgNncIuxUZg', 'How a drill works', 'engineeredwithin1', 'motion_graphics', 28.12, 219495, 589),
  ref('DgH4GAaqd91', 'Wireframe motion', 'ryan_bro0ks', 'motion_graphics', 38.97, 1980, 4469),
  ref('DfsBbiwonsX', 'Kozy introduction', 'itstundeanthony', 'launch', 43.0, 4226, 5379),
];
const byId = (id) => LIBRARY.find((r) => r.id === id);

const CATEGORIES = [
  { id: 'human_led', label: 'Human-led edit', blurb: 'Your footage, cut with B-roll, captions and proof on screen.' },
  { id: 'motion_graphics', label: 'Motion graphics', blurb: 'Designed animation: type, diagrams, 3D, sound cues.' },
  { id: 'launch', label: 'Launch film', blurb: 'Withhold, reveal the product, prove it, end card.' },
];
const CONNECTORS = [
  { id: 'ffmpeg', name: 'FFmpeg', role: 'Editor', does: 'Cuts, reframes, looks, compositing and the final mix.', core: true, installed: true, version: '7.1', enabled: true, hint: null },
  { id: 'fal', name: 'fal', role: 'Generative + reasoning', does: 'Generated shots, music and transcription, and the director’s own thinking.', core: true, installed: true, version: 'key set', enabled: true, hint: 'Add FAL_KEY to .env' },
  { id: 'motion', name: 'Brave', role: 'Motion graphics', does: 'Renders 2D motion graphics frame by frame in a headless browser.', core: false, installed: true, version: 'Brave', enabled: true, hint: 'Install Chrome, Brave or Chromium' },
  { id: 'blender', name: 'Blender', role: '3D', does: '3D titles, wireframes, device mockups and camera moves.', core: false, installed: true, version: '5.3.0', enabled: false, hint: 'Install Blender, or set CUT36_BLENDER' },
  { id: 'scout', name: 'Web scout', role: 'Discovery', does: 'Searches for live reference edits and downloads them with their engagement numbers.', core: false, installed: false, version: null, enabled: false, hint: 'Install yt-dlp' },
];
const CLIPS = [
  { id: 'up_a', name: 'take-03.mp4', kind: 'video', duration: 8.4, width: 1080, height: 1920, thumb: 'mock-media/clip-a.jpg', url: '/refs/reels/Df2136ZTtf3.mp4' },
  { id: 'up_b', name: 'screen-recording.mp4', kind: 'video', duration: 6.1, width: 1080, height: 1920, thumb: 'mock-media/clip-b.jpg', url: '/refs/reels/Df2136ZTtf3.mp4' },
];
const BRIEF = 'Make this feel like those treatment-switch edits. Loud, colourful, about five seconds.';

const SHOTS = [
  { id: 's1', start: 0, dur: 0.9, beat: 'hook', label: 'Cold open, mid-sentence', why: 'The reference opens on the creator already talking.', primary: 'ffmpeg', engines: ['ffmpeg'], refStart: 0, refDur: 1.2 },
  { id: 's2', start: 0.9, dur: 0.7, beat: 'setup', label: 'Kinetic caption', why: 'One word per beat, highlighter on the verb.', primary: 'motion', engines: ['motion', 'ffmpeg'], refStart: 1.2, refDur: 0.9 },
  { id: 's3', start: 1.6, dur: 0.8, beat: 'proof', label: '3D title slam', why: 'The reference’s loudest frame is a dimensional title.', primary: 'blender', engines: ['blender', 'ffmpeg'], refStart: 2.1, refDur: 1.0 },
  { id: 's4', start: 2.4, dur: 0.6, beat: 'reveal', label: 'Colour-pop treatment', why: 'A full look change on the cut keeps the eye.', primary: 'fal', engines: ['fal', 'ffmpeg'], refStart: 3.1, refDur: 0.8 },
  { id: 's5', start: 3.0, dur: 1.5, beat: 'payoff', label: 'Twelve-treatment grid', why: 'Ends on the grid so the range of looks is the punchline.', primary: 'motion', engines: ['motion', 'ffmpeg'], refStart: 15.2, refDur: 2.4 },
].map((s) => ({ ...s, status: 'pending', progress: 0, thumb: null }));

const FORM = {
  type: 'form', title: 'Four quick taps', submitLabel: 'Make it', surpriseLabel: 'Surprise me',
  questions: [
    { id: 'editType', label: 'What kind of edit?', kind: 'choice', multi: false, recommended: 'treatments', placeholder: null, options: [
      { value: 'treatments', label: 'Treatment switch', hint: 'A new look every cut' },
      { value: 'hype', label: 'Hype cut', hint: 'Fast, on the beat' },
      { value: 'talking', label: 'Clean talking head', hint: 'Captions and B-roll' },
      { value: 'motion', label: 'Motion-led', hint: 'Graphics carry it' }] },
    { id: 'vibe', label: 'Vibe', kind: 'choice', multi: true, recommended: 'loud', placeholder: null, options: [
      { value: 'loud', label: 'Loud and colourful', hint: null }, { value: 'clean', label: 'Clean', hint: null },
      { value: 'cinematic', label: 'Cinematic', hint: null }, { value: 'retro', label: 'Retro', hint: null }] },
    { id: 'song', label: 'Song', kind: 'choice', multi: false, recommended: 'find', placeholder: null, options: [
      { value: 'find', label: 'Find one that fits', hint: null }, { value: 'voice', label: 'Voice only', hint: null }, { value: 'mine', label: 'I’ll attach one', hint: null }] },
    { id: 'length', label: 'Length', kind: 'choice', multi: false, recommended: '5', placeholder: null, options: [
      { value: '5', label: '5 s', hint: null }, { value: '15', label: '15 s', hint: null }, { value: '30', label: '30 s', hint: null }] },
    { id: 'must', label: 'Anything it has to say?', kind: 'text', multi: false, recommended: null, placeholder: 'Optional — e.g. end on “link in bio”', options: [] },
  ],
};
const PITCHES = [
  { id: 'p1', name: 'Twelve looks, one sentence', logline: 'You say one line; every cut lands it in a different treatment, ending on the full grid.', moves: ['Cold open mid-word', 'Look change on every cut', 'Grid payoff'] },
  { id: 'p2', name: 'Caption-first', logline: 'Oversized kinetic captions lead and your face becomes the texture behind the words.', moves: ['Word-per-beat type', 'Highlighter swipes', 'Hard end card'] },
  { id: 'p3', name: 'Before / after', logline: 'Raw clip on the left, treated clip on the right, wiping across on the beat.', moves: ['Split-screen wipe', 'Three treatments only', 'Hold the last one'] },
];
const CRITIQUE = {
  verdict: 'Ships as a draft. The 3D title fights your face and the music sits too hot under the voice.',
  measured: [
    { label: 'Length', value: '4.5 s of 5 s', ok: true },
    { label: 'Median shot', value: '0.8 s · reference 0.9 s', ok: true },
    { label: 'Hook lands by', value: '0.9 s', ok: true },
    { label: 'Captions inside safe area', value: '5 of 5 shots', ok: true },
    { label: 'Loudness', value: '−14.2 LUFS', ok: true },
    { label: 'Music under voice', value: '−3 dB · wanted −9 dB', ok: false },
  ],
  notes: [
    { shot: 's3', t: 1.6, issue: 'The 3D title covers your face for 12 frames.', evidence: 'Face box overlaps the title by 38% at 0:01.9.', fix: 'Drop the title 180 px, or let it leave 6 frames earlier.' },
    { shot: 's5', t: 3.0, issue: 'The grid arrives off the beat.', evidence: 'Nearest downbeat is 0:03.2; the cut is at 0:03.0.', fix: 'Slip the cut to the downbeat.' },
  ],
};

export function createMock(scenario, qs) {
  const speed = Math.max(0.25, Number(qs.get('speed')) || 1);
  const now = () => new Date().toISOString();
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const db = {
    settings: { autonomous: false, quality: 'draft' },
    connectors: clone(CONNECTORS),
    projects: new Map(),
    rows: [
      { id: 'p_drill', title: 'How a torque wrench clicks', status: 'done', updatedAt: ago(3), thumb: 'mock-media/ref-DgNncIuxUZg.jpg', format: 'motion_graphics', versions: 3 },
      { id: 'p_kozy', title: 'Kozy launch teaser', status: 'done', updatedAt: ago(30), thumb: 'mock-media/ref-DfsBbiwonsX.jpg', format: 'launch', versions: 2 },
      { id: 'p_gym', title: 'Gym vlog — week 6', status: 'done', updatedAt: ago(52), thumb: 'mock-media/ref-Df2136ZTtf3.jpg', format: 'human_led', versions: 4 },
      { id: 'p_wire', title: 'Wireframe intro for the channel', status: 'stopped', updatedAt: ago(120), thumb: 'mock-media/ref-DgH4GAaqd91.jpg', format: 'motion_graphics', versions: 1 },
    ],
  };
  const listeners = new Map();
  const waiters = new Map();
  const runs = new Map(); // projectId → { cancelled }
  const emit = (id, ev) => (listeners.get(id) || []).forEach((cb) => cb(clone(ev)));
  let seq = 0;

  function syncRow(p) {
    const row = { id: p.id, title: p.title, status: p.status, updatedAt: p.updatedAt, thumb: p.shots.find((s) => s.thumb)?.thumb || p.assets[0]?.thumb || null, format: p.format, versions: p.versions.length };
    const i = db.rows.findIndex((r) => r.id === p.id);
    if (i >= 0) db.rows[i] = row; else db.rows.unshift(row);
  }

  function makeCtx(p, { stopAt = null, hold = true, onStop = () => {} } = {}) {
    const run = { cancelled: false }; runs.set(p.id, run);
    const c = { instant: !!stopAt, run };
    c.wait = (ms) => (c.instant ? Promise.resolve() : new Promise((r) => setTimeout(r, ms / speed))).then(() => { if (run.cancelled) throw new Error('cancelled'); });
    c.item = (item) => {
      const it = { at: now(), ...item };
      const i = p.thread.findIndex((x) => x.id === it.id);
      if (i >= 0) p.thread[i] = it; else p.thread.push(it);
      p.updatedAt = it.at; emit(p.id, { type: 'item', item: it });
      return it;
    };
    c.patch = (patch) => { Object.assign(p, clone(patch)); p.updatedAt = now(); syncRow(p); emit(p.id, { type: 'project', patch }); };
    c.shot = (id, patch) => { p.shots = p.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)); c.patch({ shots: p.shots }); };
    c.until = async (item, fallback) => {
      if (c.instant) return fallback;
      c.patch({ status: 'waiting' });
      const v = await new Promise((r) => waiters.set(item.id, r));
      if (run.cancelled) throw new Error('cancelled');
      c.patch({ status: 'running' });
      return v;
    };
    c.mark = async (name, holdHere = hold) => {
      if (stopAt !== name) return;
      c.instant = false; onStop();
      if (holdHere) await new Promise(() => {});
    };
    // a steps group whose rows resolve one by one
    c.steps = async (id, title, rows, { collapse = true } = {}) => {
      const steps = rows.map((r, i) => ({ id: `${id}_${i}`, role: r[0], text: r[1], status: 'running', ms: null, detail: r[3] || null }));
      for (let i = 0; i < steps.length; i++) {
        c.item({ id, type: 'steps', title, collapsed: false, steps: steps.slice(0, i + 1) });
        if (rows[i][4]) await c.mark(rows[i][4]);
        await c.wait(rows[i][2]);
        steps[i] = { ...steps[i], status: 'done', ms: rows[i][2] };
      }
      c.item({ id, type: 'steps', title, collapsed: false, steps });
      return () => c.item({ id, type: 'steps', title, collapsed: collapse, steps });
    };
    return c;
  }

  function newProject(id, { brief, uploads, autonomous, title }) {
    const assets = (uploads || []).map((u) => CLIPS.find((c) => c.id === u) || { id: u, name: u, kind: 'video', duration: null, width: 1080, height: 1920, thumb: null, url: '' });
    const p = { id, title: title || brief.split(/\s+/).slice(0, 5).join(' ') || 'New edit', createdAt: now(), updatedAt: now(), brief, autonomous: !!autonomous,
      status: 'running', state: 'intake', format: null, editType: null, assets, reference: null, shots: [], versions: [], thread: [], timing: { transitions: [], totalMs: 0 } };
    db.projects.set(id, p); syncRow(p);
    return p;
  }

  async function journey(c, p, { failAt = null } = {}) {
    const auto = p.autonomous;
    c.item({ id: 'u1', type: 'user', text: p.brief, attachments: p.assets.map((a) => ({ name: a.name, kind: a.kind, thumb: a.thumb })), range: null });
    const fin1 = await c.steps('st_intake', 'Reading your footage', [
      ['DIRECTOR', 'Reading the brief', 700],
      ['ANALYST', `Watching ${p.assets.length || 2} clips — 14.5 s, one speaker, clean audio`, 2200, 'take-03.mp4: 8.4 s, talking head, 1080×1920, speech from 0:00.3.\nscreen-recording.mp4: 6.1 s, phone screen capture, no speech.', 'running'],
      ['DIRECTOR', 'This is a human-led edit', 600],
    ]);
    c.patch({ format: 'human_led', title: 'Stop scrolling — treatment cut', state: 'form' });
    fin1();
    await c.wait(300);

    // the format form (skipped when autonomous)
    const defaults = { editType: 'treatments', vibe: ['loud'], song: 'find', length: '5', must: '' };
    if (!auto) {
      c.item({ id: 'd_form', type: 'director', text: 'Two clips of you talking to camera, and you want it loud. Before I cut, a few taps — or let me choose.' });
      c.item({ id: 'form1', ...FORM, status: 'waiting', answer: null });
      await c.mark('form', false);
      const a = await c.until({ id: 'form1' }, defaults);
      c.item({ id: 'form1', ...FORM, status: 'answered', answer: a });
    } else {
      c.item({ id: 'd_form', type: 'director', text: 'Two clips of you talking to camera. You’re in autonomous mode, so I’ll make the format calls myself and show my working.' });
    }
    c.patch({ editType: 'treatments', state: 'scouting' });

    const fin2 = await c.steps('st_scout', 'Finding references', [
      ['SCOUT', 'Searched the library for treatment-switch edits', 1400, 'Pool: 6 curated reels. Web scout is off, so no live search.'],
      ['SCOUT', 'Ranked 6 by fit first, then engagement signal', 900],
      ['ANALYST', 'Measured the cuts on the top 4', 1600],
    ]);
    fin2();
    const pick = 'DfpKmB5vGmW';
    const cand = (id, fit, why) => ({ ...byId(id), fit, why });
    const refs = { id: 'refs1', type: 'references', title: '4 references for a treatment-switch edit', pool: '6 curated · live search off',
      reason: 'Same construction as your brief: one speaker, a new look on every cut. Its comment count is high for its size.',
      candidates: [
        cand('DfpKmB5vGmW', 0.92, 'One speaker, twelve looks, grid payoff.'),
        cand('Df2136ZTtf3', 0.74, 'Shows the edit being made; strongest likes.'),
        cand('DgDVK5gB_Ul', 0.61, 'Presenter below, visual proof above.'),
        cand('DgNncIuxUZg', 0.38, 'Great signal, but pure animation.'),
      ] };
    c.patch({ state: 'reference' });
    let chosenRef = pick;
    if (!auto) {
      c.item({ ...refs, status: 'waiting', chosen: pick });
      await c.mark('references', false);
      chosenRef = await c.until({ id: 'refs1' }, pick);
      c.item({ ...refs, status: 'answered', chosen: chosenRef });
    } else c.item({ ...refs, status: 'auto', chosen: pick });
    const r = byId(chosenRef) || byId(pick);
    c.patch({ reference: { id: r.id, title: r.title, creator: r.creator, platform: r.platform, video: r.video, thumb: r.thumb, duration: r.duration, cuts: [1.2, 2.1, 3.1, 3.9, 5.4, 7.0, 8.3, 9.9, 11.6, 13.4, 15.2, 17.6] }, state: 'pitching' });
    await c.wait(900);

    const pit = { id: 'pit1', type: 'pitches', pitches: PITCHES, reason: 'It is the reference’s own structure, and your first clip already has a clean one-line take to hang it on.' };
    let chosenPitch = 'p1';
    if (!auto) {
      c.item({ ...pit, status: 'waiting', chosen: 'p1' });
      chosenPitch = await c.until({ id: 'pit1' }, 'p1');
      c.item({ ...pit, status: 'answered', chosen: chosenPitch });
    } else c.item({ ...pit, status: 'auto', chosen: 'p1' });
    c.patch({ state: 'planning' });

    const fin3 = await c.steps('st_plan', 'Planning the cut', [
      ['DIRECTOR', 'Mapped 5 shots onto the reference’s slots', 1500],
      ['DIRECTOR', 'Picked an engine for each shot', 700],
    ]);
    fin3();
    c.patch({ shots: clone(SHOTS), timing: { transitions: [], totalMs: 0 } });
    c.item({ id: 'map1', type: 'shotmap', title: 'Shot map', styleKit: 'Loud pop · Anton + highlighter yellow', note: 'Five shots, 4.5 s. Each one mirrors a slot in the reference.' });
    await c.wait(500);

    // connector permission is always asked — it is a real switch on this machine
    if (!db.connectors.find((x) => x.id === 'blender').enabled) {
      const ask = { id: 'conn1', type: 'connectors', title: 'One app to switch on', text: 'Can I turn Blender on? I need it for the 3D title in shot 3.',
        requests: [{ connector: 'blender', name: 'Blender', role: '3D', reason: 'Renders the dimensional title that slams in at 0:01.6.', shots: ['s3'], fallback: 'I’ll build a flat 2D title in Brave instead.', installed: true }] };
      c.patch({ state: 'connectors' });
      c.item({ ...ask, status: 'waiting', answer: null });
      await c.mark('connector-ask', false);
      const live = !c.instant;
      const a = await c.until({ id: 'conn1' }, { blender: true });
      c.item({ ...ask, status: 'answered', answer: a });
      if (a.blender) { if (live || p.id === DEMO) db.connectors = db.connectors.map((x) => (x.id === 'blender' ? { ...x, enabled: true } : x)); }
      else { p.shots = p.shots.map((s) => (s.id === 's3' ? { ...s, primary: 'motion', engines: ['motion', 'ffmpeg'], label: 'Flat title slam' } : s)); c.patch({ shots: p.shots }); }
    }
    await produce(c, p, { failAt });
  }

  async function produce(c, p, { failAt = null, only = null } = {}) {
    c.patch({ state: 'producing', status: 'running' });
    const ids = (only || p.shots.map((s) => s.id));
    const sid = `st_prod_${p.versions.length + 1}${only ? '_r' + (++seq) : ''}`;
    const rows = [];
    const push = (row) => { const i = rows.findIndex((x) => x.id === row.id); if (i >= 0) rows[i] = row; else rows.push(row); c.item({ id: sid, type: 'steps', title: only ? 'Re-rendering' : 'Rendering 5 shots', collapsed: false, steps: clone(rows) }); };
    const engName = { ffmpeg: 'FFmpeg', motion: 'Brave', blender: 'Blender', fal: 'fal' };
    for (const id of ids) {
      const s = p.shots.find((x) => x.id === id);
      const n = Number(id.slice(1));
      const row = { id: `${sid}_${id}`, role: 'PRODUCER', text: `Shot ${n} · ${s.label} — ${engName[s.primary]}`, status: 'running', ms: null, detail: null };
      push(row);
      c.shot(id, { status: 'rendering', progress: 0.05, thumb: only ? s.thumb : null });
      const dur = { ffmpeg: 900, motion: 1800, blender: 3200, fal: 2600 }[s.primary];
      if (id === 's3' && !only) {
        // overlap: the next shot starts while Blender is still going
        c.shot(id, { progress: 0.62 });
        const s4 = p.shots.find((x) => x.id === 's4');
        if (s4 && !failAt) { c.shot('s4', { status: 'rendering', progress: 0.28 }); push({ id: `${sid}_s4`, role: 'PRODUCER', text: `Shot 4 · ${s4.label} — fal`, status: 'running', ms: null, detail: null }); }
        await c.mark('storyboard');
        if (failAt === 's3') {
          await c.wait(1200);
          c.shot('s3', { status: 'failed', progress: 0.62 });
          push({ ...row, status: 'failed', ms: 4100, detail: 'blender --background --python engines/blender/title.py -- --shot s3\nError: EXCEPTION_ACCESS_VIOLATION in cycles kernel (exit 139)' });
          c.item({ id: 'err1', type: 'error', text: 'Blender crashed while rendering shot 3, so there is no cut yet. Shots 1 and 2 are kept.', detail: 'engines/blender/title.py · exit 139 after 4.1 s\nCycles kernel fault on frame 7 of 24. Last log line: “Loading denoiser…”\nRetry runs shot 3 again and continues from there.' });
          c.patch({ status: 'error' });
          await c.mark('error');
          return;
        }
      }
      for (const pr of [0.35, 0.7, 1]) { await c.wait(dur / 3); c.shot(id, { progress: Math.max(pr, p.shots.find((x) => x.id === id).progress) }); }
      c.shot(id, { status: 'done', progress: 1, thumb: `mock-media/shot-${id}.jpg` });
      push({ ...row, status: 'done', ms: dur });
    }
    c.patch({ state: 'assembling' });
    push({ id: `${sid}_mix`, role: 'EDITOR', text: 'Assembling, grading and mixing', status: 'running', ms: null, detail: null });
    await c.wait(1300);
    push({ id: `${sid}_mix`, role: 'EDITOR', text: 'Assembled, graded and mixed', status: 'done', ms: 1300, detail: null });
    c.item({ id: sid, type: 'steps', title: only ? `Re-rendered ${ids.length} shot${ids.length > 1 ? 's' : ''}` : 'Rendered 5 shots', collapsed: true, steps: clone(rows) });

    const v = p.versions.length + 1;
    const ver = { v, url: `${SAMPLE}?v=${v}`, duration: 4.5, createdAt: now(), note: v === 1 ? 'First cut' : (only ? 'Title moved off your face, cut slipped to the beat' : 'Re-cut'), changed: only || [] };
    c.patch({ versions: [...p.versions, ver], state: 'critiquing', timing: { transitions: [{ from: 'intake', to: 'done', ms: 21400 }], totalMs: 21400 } });
    c.item({ id: `ver${v}`, type: 'version', v, url: ver.url, duration: ver.duration, note: ver.note, changed: ver.changed });
    c.item({ id: `crit${v}`, type: 'critique', v, status: 'running', verdict: '', measured: [], notes: [] });
    await c.wait(1800);
    if (v === 1) c.item({ id: `crit${v}`, type: 'critique', v, status: 'done', ...CRITIQUE });
    else c.item({ id: `crit${v}`, type: 'critique', v, status: 'done', verdict: 'Both notes from v1 are fixed. Nothing new flagged.',
      measured: [{ label: 'Face clear of titles', value: '5 of 5 shots', ok: true }, { label: 'Cut on the downbeat', value: '0:03.2', ok: true }, { label: 'Music under voice', value: '−9 dB', ok: true }], notes: [] });
    c.item({ id: `d_done${v}`, type: 'director', text: v === 1 ? '**v1 is ready.** Select any part of the timeline and tell me what should happen there.' : `**v${v} is ready.** Compare it with v${v - 1} from the panel.` });
    c.patch({ status: 'done', state: 'done' });
    await c.mark(v === 1 ? 'review' : 'review2');
  }

  async function revise(c, p, { text, range, uploads }) {
    c.item({ id: `u${++seq}_${p.thread.length}`, type: 'user', text, attachments: [], range: range || null });
    c.patch({ status: 'running', state: 'revising' });
    const hit = range ? p.shots.filter((s) => s.start < range[1] - 0.01 && s.start + s.dur > range[0] + 0.01).map((s) => s.id) : ['s3', 's5'];
    const rid = `st_rev_${p.versions.length + 1}_${seq}`;
    const fin = await c.steps(rid, 'Re-planning', [
      ['DIRECTOR', `Re-planned ${hit.length === 1 ? 'shot' : 'shots'} ${hit.map((h) => h.slice(1)).join(' and ')}; everything else is kept`, 1100],
    ], { collapse: false });
    fin();
    p.shots = p.shots.map((s) => (hit.includes(s.id) ? { ...s, status: 'rendering', progress: 0.1 } : s)); c.patch({ shots: p.shots });
    if (c.instant) { // static "revising" state: one shot mid-render
      c.item({ id: `st_prod_${p.versions.length + 1}_live`, type: 'steps', title: 'Re-rendering', collapsed: false, steps: [
        { id: 'x1', role: 'PRODUCER', text: `Shot ${hit[0].slice(1)} · ${p.shots.find((s) => s.id === hit[0]).label} — Blender`, status: 'running', ms: null, detail: null }] });
      p.shots = p.shots.map((s) => (s.id === hit[0] ? { ...s, progress: 0.45 } : s)); c.patch({ shots: p.shots });
    }
    await c.mark('revising');
    if (p.thread.some((t) => t.id.endsWith('_live'))) p.thread = p.thread.filter((t) => !t.id.endsWith('_live'));
    await produce(c, p, { only: hit });
  }

  const safe = (promise) => promise.catch((e) => { if (e.message !== 'cancelled') console.error(e); });

  // ---- scenario setup -------------------------------------------------------------------------
  const DEMO = 'p_demo';
  const stops = { running: 'running', form: 'form', references: 'references', 'connector-ask': 'connector-ask', storyboard: 'storyboard',
    review: 'review', range: 'review', revising: 'review', compare: 'review', error: 'error' };
  const preset = { files: [], text: '', open: null, route: null, pop: null, range: null, seek: null, compare: false };
  let ready = Promise.resolve();

  if (stops[scenario]) {
    const p = newProject(DEMO, { brief: BRIEF, uploads: ['up_a', 'up_b'], autonomous: false, title: 'Make this feel like those' });
    preset.open = DEMO;
    ready = new Promise((resolve) => {
      const c = makeCtx(p, { stopAt: stops[scenario], onStop: resolve });
      safe(journey(c, p, { failAt: scenario === 'error' ? 's3' : null }));
    });
    if (scenario === 'review') preset.seek = 2.0;
    if (scenario === 'range') { preset.range = [1.6, 3.0]; preset.seek = 2.1; }
    if (scenario === 'revising' || scenario === 'compare') {
      ready = ready.then(() => new Promise((resolve) => {
        const c = makeCtx(p, { stopAt: scenario === 'revising' ? 'revising' : 'review2', onStop: resolve });
        safe(revise(c, p, { text: 'Move the title off my face and land the grid on the beat.', range: [1.6, 3.0] }));
      }));
      preset.seek = scenario === 'compare' ? 2.0 : 0.6;
      preset.compare = scenario === 'compare';
    }
  }
  if (scenario === 'attached') preset.files = clone(CLIPS);
  if (scenario === 'connectors-popover') preset.pop = 'connectors';
  if (scenario === 'library') preset.route = 'library';
  if (scenario === 'flow') { preset.files = clone(CLIPS); preset.text = BRIEF; }

  // past projects in the sidebar open as finished edits
  function ensure(id) {
    if (db.projects.has(id)) return Promise.resolve(db.projects.get(id));
    const row = db.rows.find((r) => r.id === id);
    if (!row) return Promise.reject(new Error('This edit no longer exists.'));
    const p = newProject(id, { brief: BRIEF, uploads: ['up_a', 'up_b'], autonomous: true, title: row.title });
    return new Promise((resolve) => {
      const c = makeCtx(p, { stopAt: 'review', onStop: () => { p.title = row.title; p.updatedAt = row.updatedAt; syncRow(p); resolve(p); } });
      safe(journey(c, p));
    });
  }
  const lag = (v, ms = 120) => new Promise((r) => setTimeout(() => r(clone(v)), ms / speed));

  return {
    preset,
    ready: () => ready,
    bootstrap: () => lag({ settings: db.settings, connectors: db.connectors, projects: db.rows, categories: CATEGORIES }, 60),
    library: () => lag(LIBRARY, 200),
    async createProject({ brief, uploads, autonomous }) {
      const id = `p_${Date.now().toString(36)}`;
      const p = newProject(id, { brief: brief || '', uploads, autonomous });
      setTimeout(() => safe(journey(makeCtx(p), p)), 250 / speed);
      return lag({ id }, 180);
    },
    getProject: (id) => ensure(id).then((p) => lag(p, 80)),
    async message(id, body) {
      const p = await ensure(id);
      const c = makeCtx(p);
      if (!p.versions.length) { c.item({ id: `u${++seq}_r`, type: 'user', text: body.text, attachments: [], range: null }); safe(produce(c, p)); }
      else safe(revise(c, p, body));
      return lag({ ok: true });
    },
    async answer(id, { itemId, value }) { const w = waiters.get(itemId); if (w) { waiters.delete(itemId); w(value); } return lag({ ok: true }); },
    async stop(id) {
      const p = db.projects.get(id); const run = runs.get(id);
      if (run) run.cancelled = true;
      if (p) { const c = makeCtx(p); c.run.cancelled = false; p.shots = p.shots.map((s) => (s.status === 'rendering' ? { ...s, status: 'pending', progress: 0 } : s));
        p.thread.filter((t) => t.type === 'steps').forEach((t) => { if (t.steps.some((s) => s.status === 'running')) c.item({ ...t, steps: t.steps.map((s) => (s.status === 'running' ? { ...s, status: 'skipped' } : s)) }); });
        c.patch({ status: 'stopped', shots: p.shots }); }
      return lag({ ok: true });
    },
    async rename(id, title) { const p = await ensure(id); p.title = title; syncRow(p); emit(id, { type: 'project', patch: { title } }); return lag(p); },
    async remove(id) { db.projects.delete(id); db.rows = db.rows.filter((r) => r.id !== id); return lag({ ok: true }); },
    async setConnector(id, enabled) { db.connectors = db.connectors.map((c) => (c.id === id && !c.core && c.installed ? { ...c, enabled: !!enabled } : c)); return lag({ connectors: db.connectors }); },
    async setSettings(patch) { Object.assign(db.settings, patch); return lag({ settings: db.settings }); },
    upload(file, onProgress) {
      return new Promise((resolve) => {
        let pr = 0;
        const tick = () => { pr = Math.min(1, pr + 0.2); onProgress && onProgress(pr); if (pr < 1) setTimeout(tick, 160 / speed);
          else resolve({ id: `up_${Date.now().toString(36)}${++seq}`, name: file.name, kind: (file.type || 'video').split('/')[0], duration: null, width: 1080, height: 1920, thumb: null, url: '' }); };
        setTimeout(tick, 120 / speed);
      });
    },
    subscribe(id, onEvent) {
      if (!listeners.has(id)) listeners.set(id, new Set());
      listeners.get(id).add(onEvent);
      return () => listeners.get(id).delete(onEvent);
    },
  };
}
