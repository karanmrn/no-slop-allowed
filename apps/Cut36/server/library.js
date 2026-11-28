// Reference library + edit analyst.
// A reference is a real, credited short with observed engagement. The analyst turns its
// MP4 into an edit grammar: measured cut timings plus per-shot labels of what is on screen
// and which software would make it. That grammar is what the director transfers to a new brief.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA_DIR, LIBRARY_DIR, ensureDir, readJson, writeJson, round } from './util.js';
import { probe, detectCuts, cutsToShots, contactSheet, thumbnail } from '../engines/ffmpeg/core.js';
import { chatJson, hasKey, MODELS } from './llm.js';

const ANALYSIS_DIR = path.join(LIBRARY_DIR, 'analysis');
const LIVE_DIR = path.join(DATA_DIR, 'library');

export const CATEGORIES = {
  human_led: { id: 'human_led', label: 'Human-led edit', blurb: 'Your footage, cut with B-roll, captions and proof on screen.' },
  motion_graphics: { id: 'motion_graphics', label: 'Motion graphics', blurb: 'Designed animation: type, diagrams, 3D, sound cues.' },
  launch: { id: 'launch', label: 'Launch film', blurb: 'Withhold, reveal the product, prove it, end card.' },
};

export function normalizeCategory(raw = '') {
  const s = String(raw).toLowerCase();
  const first = s.split('/')[0].trim();
  const pick = (t) => (t.includes('launch') || t.includes('trailer') ? 'launch' : t.includes('motion') ? 'motion_graphics' : t.includes('human') ? 'human_led' : null);
  const primary = pick(first) || pick(s) || 'human_led';
  const secondary = s.split('/').slice(1).map((t) => pick(t)).filter((t) => t && t !== primary);
  return { primary, secondary };
}

function fromCurated(r) {
  const { primary, secondary } = normalizeCategory(r.category);
  return {
    id: r.id, title: r.title, creator: r.creator, platform: 'instagram', source: r.source, pool: 'curated',
    file: path.join(LIBRARY_DIR, r.file), category: primary, secondary, categoryRaw: r.category, role: r.role,
    essence: r.essence, recipe: r.recipe, audio: r.audio, published: r.published,
    duration: r.duration_s, width: r.width, height: r.height,
    metrics: { views: r.views ?? null, likes: r.likes ?? null, comments: r.comments ?? null, shares: r.shares ?? null, reposts: r.reposts ?? null, followers: r.followers ?? null, observed: r.observed },
    candidateCuts: r.candidate_cut_seconds || [],
  };
}

let cache = null;
export function loadLibrary({ fresh = false } = {}) {
  if (cache && !fresh) return cache;
  const curated = (readJson(path.join(LIBRARY_DIR, 'reel-data.json'), []) || []).map(fromCurated);
  const live = fs.existsSync(LIVE_DIR) ? fs.readdirSync(LIVE_DIR).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(LIVE_DIR, f))).filter(Boolean) : [];
  const all = [...curated, ...live].map((r) => {
    const a = readJson(path.join(r.pool === 'live' ? path.join(LIVE_DIR, 'analysis') : ANALYSIS_DIR, r.id + '.json'));
    return a ? { ...r, analysis: a, category: r.pool === 'live' && a.category ? a.category : r.category } : r;
  });
  cache = all;
  return all;
}
export const getReference = (id) => loadLibrary().find((r) => r.id === id) || null;

export function saveLiveReference(ref) {
  writeJson(path.join(ensureDir(LIVE_DIR), ref.id + '.json'), { ...ref, pool: 'live', analysis: undefined });
  cache = null;
}

export function thumbPath(ref) { return path.join(ensureDir(path.join(DATA_DIR, 'cache', 'thumbs')), ref.id + '.jpg'); }
export async function ensureThumb(ref) {
  const out = thumbPath(ref);
  if (!fs.existsSync(out) && fs.existsSync(ref.file)) await thumbnail(ref.file, out, { t: Math.min(2.5, (ref.duration || 4) * 0.25), width: 360 }).catch(() => null);
  return out;
}

export const EDIT_TYPE_MECHANICS = {
  treatments: 'one clip or one pose shown through a run of different visual looks/variants, each named, usually collected into a grid at the end',
  hype: 'a montage of footage cut hard to music: fast cuts, speed ramps, flashes, an escalating visual build with no narration',
  talking: 'a person speaking to camera, carried by their words, supported by captions, proof on screen, punch-ins and cutaways',
  motion: 'designed animation with no presenter: typography, diagrams, 2D/3D objects explaining or expressing an idea',
  launch: 'introducing a product, place or project: a hook that withholds, a first clear look at the thing, proof it works, an end card',
  ugc: 'a creator-style voiceover carried by one person\'s words, over handheld product b-roll and proof inserts, with word captions and a casual, first-person feel',
};
const FORMAT_SHAPE = `{ "name": "2-4 word name for this FORMAT as an editor would call it (e.g. 'Treatment carousel', 'Proof-above presenter', 'Question-led cutaway')", "mechanic": "one sentence, ≤ 26 words: the repeatable construction, independent of topic", "serves": [ which of these edit types this format can carry: "treatments", "hype", "talking", "motion", "launch" — usually 1 or 2 ], "needs": "what the creator must supply to use it: 'talking footage' | 'any footage' | 'product assets' | 'nothing' " }`;

/** Name a reference's format from its analysis (text-only; used to backfill older analyses). */
export async function deriveFormat(ref, a) {
  const { data } = await chatJson({ label: 'analyst.format_card', model: MODELS.fast, maxTokens: 400, temperature: 0.2,
    system: 'You name short-video edit FORMATS for an editor\'s reference library. A format is the repeatable construction, not the topic.',
    user: `Reference: "${ref.title}". Layout: ${a.layout}. Construction: ${a.grammar}\nTechniques: ${(a.secondary || []).join(', ')}. Shot kinds: ${[...new Set((a.shots || []).map((x) => x.kind))].join(', ')}.\nEdit types and their mechanics:\n${Object.entries(EDIT_TYPE_MECHANICS).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\nReturn JSON: ${FORMAT_SHAPE}` });
  return normalizeFormat(data);
}
function normalizeFormat(f) {
  if (!f || typeof f !== 'object') return null;
  const serves = (Array.isArray(f.serves) ? f.serves : []).filter((x) => EDIT_TYPE_MECHANICS[x]);
  return { name: String(f.name || '').slice(0, 40), mechanic: String(f.mechanic || '').slice(0, 220), serves, needs: String(f.needs || '').slice(0, 30) };
}

/** Frames of the reference itself (cached): what the director and critic look at, not a description of it. */
export async function referenceSheet(ref, { cells = 10 } = {}) {
  const out = path.join(ensureDir(path.join(DATA_DIR, 'cache', 'refsheets')), `${ref.id}-${cells}.jpg`);
  if (fs.existsSync(out)) return out;
  const meta = await probe(ref.file);
  const span = Math.min(meta.duration, 40);
  const times = Array.from({ length: cells }, (_, i) => round((span * (i + 0.5)) / cells, 2));
  await contactSheet(ref.file, times, out, { cols: 5, cellW: 220, label: false });
  return out;
}

const ANALYST_SYSTEM = `You are the edit analyst on a short-form video crew. You are shown contact sheets from ONE reference video: each cell is the middle frame of one shot, labelled "NN  T.TTs" (shot number and timestamp). You also get the measured shot list. Describe the EDIT, not the topic — the transferable construction another film could reuse.

Classify primary purpose into exactly one of: "human_led" (real takes of a person, demonstrations, B-roll, captions), "motion_graphics" (designed layers: type, diagrams, 2D/3D animation), "launch" (a product/world reveal: withhold, first recognisable product frame, proof, end card).

For each shot decide which software a small crew would use to recreate that kind of shot:
- "ffmpeg": cutting/reframing/grading real footage, speed ramps, picture-in-picture, stylised filters over footage
- "motion": 2D motion graphics — typography, captions, charts, UI mockups, flat diagrams, pixel/vector art, labels and callouts
- "blender": true 3D — rotating objects, wireframes with depth, exploded mechanisms, device mockups in perspective, extruded type, camera moves through geometry
- "fal": generated imagery or footage that does not exist — cinematic, painterly, surreal or photoreal scenes
A shot can need two (e.g. footage + motion captions): list the main one in "engine" and extras in "also".`;

/** Analyse one reference (measured cuts + vision labelling). Cached on disk. */
export async function analyzeReference(ref, { force = false, onLog, fast = false } = {}) {
  const outDir = ref.pool === 'live' ? path.join(LIVE_DIR, 'analysis') : ANALYSIS_DIR;
  const outFile = path.join(ensureDir(outDir), ref.id + '.json');
  if (!force && fs.existsSync(outFile)) {
    const cached = readJson(outFile);
    if (cached?.model === null && !hasKey()) return cached;
    if (cached?.model !== null && cached && !cached.format) { try { cached.format = await deriveFormat(ref, cached); writeJson(outFile, cached); cache = null; } catch {} }
    if (cached && cached.model !== null) return cached;
  }
  const t0 = Date.now();
  const meta = await probe(ref.file);
  const cuts = await detectCuts(ref.file, { threshold: 0.3, minGap: 0.25 });
  let shots = cutsToShots(cuts, meta.duration, { minShot: 0.25 });
  onLog?.(`measured ${shots.length} shots over ${meta.duration.toFixed(1)}s`);
  if (fast && !hasKey()) {
    const durations = shots.map(shot => shot.dur).sort((a, b) => a - b);
    const median = round(durations[Math.floor(durations.length / 2)] || meta.duration);
    const measured = {
      id: ref.id, model: null, analyzedAt: new Date().toISOString(),
      duration: round(meta.duration), cuts, shotCount: shots.length, shotsAll: shots,
      pacing: { median, cutsPer10s: round(10 * cuts.length / meta.duration, 1) },
      grammar: `Scene detection measured ${shots.length} shots over ${round(meta.duration, 1)} seconds.`,
    };
    writeJson(outFile, measured);
    cache = null;
    return measured;
  }
  // Vision budget: at most 24 cells. Long references are sampled evenly but keep the first 6 shots (the hook).
  // live discoveries are analysed on the fast path (one sheet, fast model): the creator is waiting
  const MAX = fast ? 12 : 24;
  let sample = shots;
  if (shots.length > MAX) { const head = shots.slice(0, 6); const rest = shots.slice(6); const step = rest.length / (MAX - 6); sample = [...head, ...Array.from({ length: MAX - 6 }, (_, i) => rest[Math.floor(i * step)])]; }
  // A single unbroken take still needs eyes on it: sample through time instead.
  if (shots.length < 4) { const n = 8; sample = Array.from({ length: n }, (_, i) => ({ i, start: (meta.duration * i) / n, end: (meta.duration * (i + 1)) / n, dur: meta.duration / n, synthetic: true })); }
  const tmp = ensureDir(path.join(DATA_DIR, 'cache', 'analysis'));
  const sheets = [];
  for (let k = 0; k < sample.length; k += 12) {
    const part = sample.slice(k, k + 12);
    const f = path.join(tmp, `${ref.id}-${k / 12}.jpg`);
    await contactSheet(ref.file, part.map((s) => round(s.start + s.dur / 2, 2)), f, { cols: 4, cellW: 250, label: false });
    sheets.push(f);
  }
  const shotLines = sample.map((s, n) => `${String(n + 1).padStart(2, '0')}: ${s.start.toFixed(2)}–${s.end.toFixed(2)}s (${s.dur.toFixed(2)}s)`).join('\n');
  const user = `Reference: "${ref.title}" by @${ref.creator} (${ref.platform}). Duration ${meta.duration.toFixed(1)}s, ${shots.length} measured shots${shots.length > MAX ? `, ${sample.length} sampled below` : ''}${shots.length < 4 ? ' (mostly continuous takes — cells are time samples, not cuts)' : ''}.
${ref.essence ? `Curator's note: ${ref.essence}\n` : ''}Cells in order (cell number: time range):
${shotLines}

Return JSON:
{
 "category": "human_led" | "motion_graphics" | "launch",
 "secondary": [ short technique tags, e.g. "split-screen-proof", "word-captions", "question-headings", "grid-outro" ],
 "grammar": "4-6 sentences on the construction: frame layout, how information is ordered, pacing and hold lengths, caption/typography treatment, transitions, where the reveal/payoff lands",
 "layout": "one phrase, e.g. 'presenter lower half, evidence upper half'",
 "hook": { "seconds": number, "device": "what the first 1-3s does to stop the scroll" },
 "payoff": { "at": number, "device": "the reveal / proof / end card" },
 "captions": "none | description of caption style and position",
 "palette": [ up to 4 hex colours that define the look ],
 "styleKit": "closest of: noir, paper, acid, pixel, wire, dusk, pop",
 "shots": [ { "n": cell number, "kind": "presenter|split|graphic|text-card|screen-capture|b-roll|3d|generated|grid|end-card", "engine": "ffmpeg|motion|blender|fal", "also": [], "what": "≤14 words: what is on screen and what changes", "text": "on-screen text if legible, else ''" } ],
 "software": { "ffmpeg": "where it is needed or ''", "motion": "…", "blender": "…", "fal": "…" },
 "transferable": [ exactly 3 editing decisions worth copying, each ≤ 20 words ],
 "whyItWorks": "2 sentences: why this format earns shares/rewatches",
 "format": ${FORMAT_SHAPE}
}`;
  const model = fast ? MODELS.fast : MODELS.vision;
  const { data, ms } = await chatJson({ label: 'analyst.reference_edit', model, system: ANALYST_SYSTEM, user, images: sheets, maxTokens: 3500, temperature: 0.3 });
  const labelled = sample.map((s, n) => { const l = (data.shots || []).find((x) => Number(x.n) === n + 1) || {}; return { i: s.i, start: s.start, end: s.end, dur: s.dur, kind: l.kind || 'unknown', engine: l.engine || 'ffmpeg', also: l.also || [], what: l.what || '', text: l.text || '' }; });
  const durs = shots.map((s) => s.dur).sort((a, b) => a - b);
  const engineMix = {}; for (const s of labelled) engineMix[s.engine] = round((engineMix[s.engine] || 0) + s.dur, 2);
  const analysis = {
    id: ref.id, analyzedAt: new Date().toISOString(), model, analysisMs: Date.now() - t0, llmMs: ms,
    duration: round(meta.duration), fps: meta.fps, width: meta.width, height: meta.height,
    cuts, shotCount: shots.length, shotsAll: shots, sampled: shots.length > MAX || shots.length < 4,
    pacing: { median: round(durs[Math.floor(durs.length / 2)] || meta.duration), shortest: round(durs[0] || 0), longest: round(durs[durs.length - 1] || 0), cutsPer10s: round((cuts.length / meta.duration) * 10, 1) },
    category: ['human_led', 'motion_graphics', 'launch'].includes(data.category) ? data.category : ref.category,
    secondary: data.secondary || [], grammar: data.grammar || '', layout: data.layout || '', hook: data.hook || null, payoff: data.payoff || null,
    captions: data.captions || '', palette: data.palette || [], styleKit: data.styleKit || 'noir',
    shots: labelled, engineMix, software: data.software || {}, transferable: data.transferable || [], whyItWorks: data.whyItWorks || '',
    format: normalizeFormat(data.format),
  };
  writeJson(outFile, analysis);
  cache = null;
  return analysis;
}
