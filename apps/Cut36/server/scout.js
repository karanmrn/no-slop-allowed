// Scout — the discovery engine.
// Retrieval comes first (does this edit's construction fit the brief?), then signal.
// Signal is built from what platforms actually reward, in the order the team set:
//   reposts + shares  >  comments  >  likes       (all per view when views are known)
// plus the strongest format tell there is: a small account with outsized reach (views ÷ followers).
// Unknown counts stay unknown: they are excluded and the coverage is shown, never guessed.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, run, round, clamp, hash, readJson, writeJson } from './util.js';
import { ytdlpPath } from './connectors.js';
import { loadLibrary, saveLiveReference, analyzeReference, CATEGORIES, EDIT_TYPE_MECHANICS } from './library.js';
import { chatJson, MODELS } from './llm.js';
import { directoryCandidates } from './directories.js';

export const SIGNAL_WEIGHTS = { spread: 4, outlier: 3.5, comments: 2, likes: 1 };

const log10 = (v) => Math.log10(Math.max(1, v));
/** Map a rate onto 0..1 between a "nothing special" floor and an "exceptional" ceiling, in log space. */
const band = (v, lo, hi) => clamp((Math.log10(Math.max(v, 1e-9)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1);

/**
 * Score one reference's engagement. Returns { score 0..1, parts, coverage, notes[] }.
 * Every part records whether it was observed, so the UI can show its working.
 */
export function signalScore(m = {}) {
  if (m.platform === 'x') return signalScoreX(m);
  const parts = {}; const notes = [];
  const views = m.views > 0 ? m.views : null;
  const spreadCount = (m.shares ?? null) === null && (m.reposts ?? null) === null ? null : (m.shares || 0) + (m.reposts || 0);
  // 1) spread: reposts + shares
  if (spreadCount !== null) {
    parts.spread = views ? { value: band(spreadCount / views, 0.0005, 0.03), raw: round((spreadCount / views) * 100, 2), unit: '% of views shared', observed: true }
      : { value: band(spreadCount, 50, 50000), raw: spreadCount, unit: 'shares + reposts', observed: true };
  } else parts.spread = { observed: false };
  // 2) outlier: reach relative to audience size
  if (views && m.followers > 0) {
    const x = views / m.followers;
    // reach far beyond the audience with almost nobody liking it is bought distribution, not a format that travelled
    const likeRate = m.likes != null ? m.likes / views : null;
    const paid = x >= 20 && likeRate !== null && likeRate < 0.004;
    parts.outlier = { value: band(x, 1, 100) * (paid ? 0.35 : 1), raw: round(x, 1), unit: '× followers', observed: true, paid };
    if (paid) notes.push(`${round(x, 0)}× more views than followers but only ${(likeRate * 100).toFixed(2)}% liked it — reads as paid reach, so the outlier is discounted`);
    else if (x >= 10) notes.push(`${round(x, 0)}× more views than followers — the format carried it, not the audience`);
  } else parts.outlier = { observed: false };
  // 3) comments — discounted when they look like keyword replies to a "comment X" offer
  if (m.comments != null) {
    const perLike = m.likes > 0 ? m.comments / m.likes : null;
    const bait = perLike !== null && perLike > 0.15;
    let value = views ? band(m.comments / views, 0.0003, 0.01) : band(m.comments, 20, 5000);
    if (bait) { value *= 0.2; notes.push(`${round(perLike, 2)} comments per like — reads as keyword replies to an offer, so comments are discounted`); }
    if (m.commentSentiment != null) value *= clamp(0.6 + 0.4 * m.commentSentiment, 0.2, 1);
    parts.comments = { value, raw: m.comments, unit: 'comments', observed: true, bait };
  } else parts.comments = { observed: false };
  // 4) likes
  if (m.likes != null) parts.likes = views ? { value: band(m.likes / views, 0.01, 0.15), raw: round((m.likes / views) * 100, 1), unit: '% of views liked', observed: true } : { value: band(m.likes, 500, 300000), raw: m.likes, unit: 'likes', observed: true };
  else parts.likes = { observed: false };

  let num = 0, den = 0, seen = 0;
  for (const [k, w] of Object.entries(SIGNAL_WEIGHTS)) { if (parts[k].observed) { num += w * parts[k].value; den += w; seen++; } }
  const coverage = seen / Object.keys(SIGNAL_WEIGHTS).length;
  const base = den ? num / den : 0;
  // fewer observed signals → less confident, pulled toward the middle rather than rewarded
  const score = round(base * (0.7 + 0.3 * coverage), 3);
  const missing = Object.keys(SIGNAL_WEIGHTS).filter((k) => !parts[k].observed);
  if (missing.includes('spread')) notes.push('shares and reposts were not observable for this post');
  return { score, parts, coverage: round(coverage, 2), missing, notes };
}

/**
 * X counts "views" as impressions, so per-view rates are tiny and misleading there. On X the signal is the
 * absolute spread: reposts first (the platform's own ranking weights them far above likes), then replies, then likes.
 */
function signalScoreX(m) {
  const parts = {}; const notes = [];
  const obs = (v, lo, hi, unit) => (v == null ? { observed: false } : { value: band(Math.max(v, 1), lo, hi), raw: v, unit, observed: true });
  parts.spread = obs(m.reposts ?? m.shares ?? null, 30, 8000, 'reposts');
  parts.outlier = m.views > 0 && m.followers > 0 ? { value: band(m.views / m.followers, 5, 500), raw: round(m.views / m.followers, 1), unit: '× followers', observed: true } : { observed: false };
  parts.comments = obs(m.comments, 20, 3000, 'replies');
  parts.likes = obs(m.likes, 300, 40000, 'likes');
  if (parts.spread.observed && m.reposts >= 1000) notes.push(`${m.reposts.toLocaleString()} reposts — people chose to pass it on`);
  if (m.views >= 5e6) notes.push(`${(m.views / 1e6).toFixed(1)}M views on X`);
  let num = 0, den = 0, seen = 0;
  for (const [k, w] of Object.entries(SIGNAL_WEIGHTS)) if (parts[k].observed) { num += w * parts[k].value; den += w; seen++; }
  const coverage = seen / Object.keys(SIGNAL_WEIGHTS).length;
  return { score: round((den ? num / den : 0) * (0.7 + 0.3 * coverage), 3), parts, coverage: round(coverage, 2), missing: Object.keys(SIGNAL_WEIGHTS).filter((k) => !parts[k].observed), notes };
}

// ---------- live discovery (yt-dlp) ----------
const LIVE_FILES = path.join(DATA_DIR, 'library', 'files');

function fromYtdlp(j) {
  const platform = /tiktok/i.test(j.extractor_key || j.extractor || '') ? 'tiktok' : /instagram/i.test(j.extractor || '') ? 'instagram' : /twitter|^x$/i.test(j.extractor_key || j.extractor || '') ? 'x' : /youtube/i.test(j.extractor || '') ? 'youtube' : (j.extractor || 'web');
  const up = j.upload_date ? `${j.upload_date.slice(0, 4)}-${j.upload_date.slice(4, 6)}-${j.upload_date.slice(6, 8)}` : null;
  return {
    id: `${platform}-${j.id}`, title: (j.title || j.description || j.id || '').slice(0, 90), creator: j.uploader_id?.replace(/^@/, '') || j.uploader || j.channel || 'unknown',
    platform, source: j.webpage_url || j.original_url, pool: 'live', audio: j.track ? `${j.artist || ''}•${j.track}` : null, published: up,
    description: (j.description || '').slice(0, 400), duration: j.duration || null, width: j.width || null, height: j.height || null,
    metrics: { platform, views: j.view_count ?? null, likes: j.like_count ?? null, comments: j.comment_count ?? null, shares: j.share_count ?? null, reposts: j.repost_count ?? null, followers: j.channel_follower_count ?? null, observed: new Date().toISOString().slice(0, 10) },
  };
}

/** Search for live short-form candidates. Returns reference records with metrics (not yet downloaded). */
export async function searchLive(queries, { perQuery = 10, maxSeconds = 75, shorts = true, onLog } = {}) {
  const cacheFile = path.join(ensureDir(path.join(DATA_DIR, 'cache', 'search')), hash({ queries, perQuery, maxSeconds, shorts, day: new Date().toISOString().slice(0, 10) }) + '.json');
  const hit = readJson(cacheFile);
  if (hit) return hit;
  // Short-form only: bias the query toward Shorts and let the duration filter drop the rest.
  const expanded = shorts ? [...new Set(queries.slice(0, 2).flatMap((q) => [/#shorts/i.test(q) ? q : `${q} #shorts`, q]))].slice(0, 3) : queries.slice(0, 3);
  const results = await Promise.all(expanded.map(async (q) => {
    onLog?.(`searching “${q}”`);
    const { stdout } = await run(ytdlpPath(), ['--no-warnings', '--ignore-errors', '--skip-download', '--dump-json', '--match-filter', `duration<=${maxSeconds} & duration>=5`, `ytsearch${perQuery}:${q}`], { allowFail: true, maxBuffer: 64 * 1024 * 1024 });
    return stdout.split('\n').filter(Boolean).map((l) => { try { return { ...fromYtdlp(JSON.parse(l)), query: q }; } catch { return null; } }).filter(Boolean);
  }));
  const seen = new Set(); const out = [];
  for (const r of results.flat()) if (!seen.has(r.id)) { seen.add(r.id); out.push(r); }
  if (out.length) writeJson(cacheFile, out);
  return out;
}

/** Fetch one post by URL (TikTok / Instagram / X / YouTube): metrics + file. */
export async function fetchUrl(url) {
  const { stdout } = await run(ytdlpPath(), ['--no-warnings', '--skip-download', '--dump-json', '--no-playlist', url]);
  return fromYtdlp(JSON.parse(stdout.split('\n').filter(Boolean)[0]));
}

/** Download a live reference so the analyst can measure it. */
export async function downloadReference(ref) {
  ensureDir(LIVE_FILES);
  const out = path.join(LIVE_FILES, ref.id + '.mp4');
  if (!fs.existsSync(out)) {
    await run(ytdlpPath(), ['--no-warnings', '--no-playlist', '-f', 'bv*[height<=1280][ext=mp4]+ba[ext=m4a]/b[height<=1280][ext=mp4]/b[ext=mp4]/b', '--merge-output-format', 'mp4', '-o', out, ref.source]);
  }
  const saved = { ...ref, file: out };
  saveLiveReference(saved);
  return saved;
}

/** Top comments for a post where the platform exposes them (YouTube does). Best effort. */
export async function fetchComments(ref, { max = 25 } = {}) {
  if (ref.platform !== 'youtube') return [];
  try {
    const { stdout } = await run(ytdlpPath(), ['--no-warnings', '--skip-download', '--write-comments', '--extractor-args', `youtube:max_comments=${max},all,all,0;comment_sort=top`, '--dump-single-json', ref.source], { maxBuffer: 64 * 1024 * 1024 });
    return (JSON.parse(stdout).comments || []).slice(0, max).map((c) => ({ text: String(c.text || '').slice(0, 240), likes: c.like_count || 0 }));
  } catch { return []; }
}

/** Audience analyst: classify what viewers reacted to, so a specific reaction can shape the shot map. */
export async function readAudience(ref, comments) {
  if (!comments?.length) return null;
  const { data } = await chatJson({
    label: 'audience.read_comments', model: MODELS.fast, maxTokens: 900, temperature: 0.2,
    system: 'You read comments on a short video for an editor. Classify, do not summarise the topic. Sparse or generic comments should yield few or no findings.',
    user: `Video: "${ref.title}" by @${ref.creator}.\nComments (with like counts):\n${comments.map((c, i) => `${i + 1}. [${c.likes}] ${c.text}`).join('\n')}\n\nReturn JSON: { "sentiment": number 0..1 (share of comments that are positive about the video itself), "keywordReplies": number 0..1 (share that are just a keyword/emoji/tag reply), "findings": [ { "about": "hook|pacing|caption|reveal|music|visual-style|ending", "reaction": "positive|negative|confused", "evidence": "quote ≤ 12 words", "editNote": "what an editor should do with this, ≤ 16 words" } ] (max 3, only specific reactions to the edit) }`,
  });
  return data;
}

// ---------- ranking ----------
const FIT_SYSTEM = `You are the scout on a short-form video crew. Your one job here is FORMAT IDENTIFICATION: which reference is an example of the format this brief needs. Judge each reference's CONSTRUCTION (its named format and mechanic) against the construction the wanted edit type requires. Topic similarity does not matter; mechanics do. A brief about a toothbrush fits a "question-led cutaway" edit about a drill. A brief asking for wild looks on a clip fits a "treatment carousel", not a talking-head tutorial, even if the clip shows a person talking. Score 0.9+ only when the reference IS that format; 0.5-0.7 when it could be bent to fit; below 0.4 when the mechanic is different. Popularity is scored separately — ignore it here.`;

/**
 * rank({ brief, intake, candidates }) → sorted [{ ref, fit, why, signal, score }]
 * Retrieval gates ranking: a poor construction fit cannot be rescued by big numbers.
 */
const HISTORY = path.join(DATA_DIR, 'history.json');
export function recentChoices() { return (readJson(HISTORY, []) || []).slice(-6); }
export function rememberChoice(entry) { const h = readJson(HISTORY, []) || []; h.push({ ...entry, at: new Date().toISOString() }); writeJson(HISTORY, h.slice(-40)); }

const MECHANIC_CUES = [
  { type: 'treatments', asks: /\b(?:looks|treatments|effects|filters|variants)\b/i, uses: /\b(?:treatment carousel|treated still|effect title|contact.grid)\b/i, label: 'a sequence of labelled looks' },
  { type: 'motion', asks: /\b(?:chronolog\w*|timeline|milestones|(?:in|by) (?:\w+ )?dates)\b/i, uses: /\b(?:date stamp|dated milestone|chronolog\w*)\b/i, label: 'a dated timeline' },
  { type: 'motion', asks: /\b(?:how .{1,60} works|cutaway|cut.away|internals|exploded view)\b/i, uses: /\b(?:exploded reveal|internal parts?|cutaway)\b/i, label: 'an internal reveal' },
  { type: 'talking', asks: /\b(?:proof|evidence|supporting examples)\b/i, uses: /\b(?:evidence (?:panel|insert|cutaway)|proof.above|examples?)\b/i, label: 'presenter-led proof inserts' },
];

export async function rank({ brief, intake, candidates, hasFootage }) {
  const recent = recentChoices().map((h) => h.ref);
  const cue = MECHANIC_CUES.find((c) => c.type === intake?.editType && c.asks.test(brief));
  const lines = candidates.map((r) => {
    const a = r.analysis; const f = a?.format;
    return `- id: ${r.id} | "${r.title}" | ${r.duration ? Math.round(r.duration) + 's' : ''}\n  FORMAT: ${f?.name || '(unnamed)'} — ${f?.mechanic || a?.layout || r.essence || ''}${f?.serves?.length ? ` [carries: ${f.serves.join(', ')}; needs ${f.needs}]` : ''}\n  construction: ${a?.layout || ''} ${a?.grammar ? '— ' + a.grammar.slice(0, 300) : r.essence || r.description?.slice(0, 160) || ''}`;
  }).join('\n');
  let fits = {};
  try {
    const { data } = await chatJson({
      label: 'scout.format_fit', model: MODELS.fast, system: FIT_SYSTEM, maxTokens: 1400, temperature: 0.2,
      user: `Brief: ${brief || '(none — the creator gave footage only and wants something striking made from it)'}\nEdit type wanted: ${intake?.editType || 'any'}${intake?.editType ? ` — its construction: ${EDIT_TYPE_MECHANICS[intake.editType]}` : ''}.\nCategory: ${intake?.format ? CATEGORIES[intake.format]?.label : 'any'}. Creator supplied footage: ${hasFootage ? 'yes' : 'no'}.${intake?.song ? ` Named song: ${intake.song}.` : ''}\n\nReferences:\n${lines}\n\nReturn JSON array, one entry per reference: [{ "id": "...", "fit": 0..1, "why": "≤ 22 words: name the format and say which mechanic transfers (or why it does not)" }]`,
    });
    for (const f of Array.isArray(data) ? data : data.results || []) fits[f.id] = f;
  } catch { /* fall back to category match below */ }
  const out = candidates.map((r) => {
    const signal = signalScore(r.metrics);
    const cat = r.analysis?.category || r.category;
    const catMatch = intake?.format ? (cat === intake.format ? 1 : (r.secondary || []).includes(intake.format) ? 0.6 : 0.25) : 0.6;
    // format identification = the analyst's format card (does it carry this edit type?) blended with the scout's judgement
    const fmtCard = r.analysis?.format || {};
    const serves = fmtCard.serves || [];
    // a footage-less launch can be carried by any designed (motion) format as well
    const et = intake?.editType;
    const wanted = et ? (et === 'ugc' ? ['talking', 'ugc'] : [et, ...(!hasFootage && et === 'launch' ? ['hype', 'treatments'] : []), ...(!hasFootage && et === 'motion' ? ['launch'] : [])]) : [];
    let card = wanted.length ? (serves.some((x) => wanted.includes(x)) ? 1 : serves.length ? 0.2 : catMatch) : catMatch;
    if (intake?.format && cat === intake.format) card = Math.max(card, 0.8); // the team's own category label counts
    const judged = fits[r.id]?.fit;
    const mechanicMatch = cue?.uses.test(`${fmtCard.name || ''} ${fmtCard.mechanic || ''}`);
    if (cue && judged == null && !mechanicMatch) card *= 0.75;
    let fit = clamp(judged == null ? card : judged * 0.6 + card * 0.4, 0, 1);
    // a format built around a person on camera cannot be transferred to a brief with no footage
    const needsPerson = /talking|presenter/i.test(fmtCard.needs || '') || (/footage/i.test(fmtCard.needs || '') && /presenter|talking|speaker|founder/i.test(`${fmtCard.name} ${fmtCard.mechanic}`));
    const blockedByFootage = !hasFootage && needsPerson && et !== 'ugc'; // a UGC film supplies the voice itself
    if (blockedByFootage) fit *= 0.45;
    if (r.songMatch) fit = clamp(fit + 0.28, 0, 1);
    if (r.briefMatch) fit = clamp(fit + 0.2, 0, 1);   // found for this product's own category
    if (recent.includes(r.id)) fit = clamp(fit - 0.07 * (recent.filter((x) => x === r.id).length), 0, 1); // keep successive films from reusing one format
    const score = round(fit * 0.75 + signal.score * 0.25, 3);
    if (r.songMatch) signal.notes.unshift('uses the track you named, so its cuts already sit on that sound');
    if (r.briefMatch) signal.notes.unshift('found live while searching for ads and launch films for this brief');
    if (blockedByFootage) signal.notes.unshift('built around a presenter on camera, which this brief does not supply');
    const fallbackWhy = mechanicMatch ? `Its format uses ${cue.label}.` : serves.some((x) => wanted.includes(x)) ? 'Its format can carry this edit type.' : cat === intake?.format ? 'Its category matches the brief.' : 'Its category has a weaker fit.';
    return { ref: r, fit: round(fit, 2), format: r.analysis?.format?.name || null, why: fits[r.id]?.why || fallbackWhy, signal, score };
  });
  // Retrieval gates ranking: only references that genuinely are the format compete on signal.
  const best = Math.max(...out.map((o) => o.fit));
  return out.sort((a, b) => (Number(b.fit >= best - 0.12) - Number(a.fit >= best - 0.12)) || b.score - a.score);
}

/** Which of the measured candidates are worth studying for THIS brief (relevance + proof), before any download. */
async function shortlist({ brief, intake, pool, n = 2 }) {
  const rows = pool.slice(0, 28).map((r) => { const m = r.metrics; const x = m.views && m.followers ? (m.views / m.followers).toFixed(0) + '×' : '?'; return `${r.id} | ${r.title.slice(0, 70)} | by ${r.creator.slice(0, 22)} | ${Math.round(r.duration || 0)}s | views ${m.views ?? '?'} | followers ${m.followers ?? '?'} (${x}) | likes ${m.likes ?? '?'} | from ${r.directoryName || 'live search'}`; }).join('\n');
  try {
    const { data } = await chatJson({ label: 'scout.shortlist', model: MODELS.fast, maxTokens: 400, temperature: 0.2,
      system: 'You are the scout on a film crew choosing which existing videos to study as the reference for a new film. Prefer real ads and launch films for the same kind of product and the same kind of film; prefer proven reach, especially views far above the channel\'s follower count; reject reviews, reactions, news, tutorials, compilations, long keynotes and anything that is not itself a crafted short film.',
      user: `New film: ${intake.editType} for — ${String(brief).slice(0, 500)}\n\nCandidates:\n${rows}\n\nReturn JSON: { "picks": [ the ${n} best candidate ids, best first ], "why": "≤ 30 words" }` });
    const picks = (data.picks || []).map((id) => pool.find((r) => r.id === id)).filter(Boolean);
    if (picks.length) return { picks: picks.slice(0, n), why: data.why || '' };
  } catch { /* fall through to signal order */ }
  return { picks: pool.map((r) => ({ r, s: signalScore(r.metrics).score })).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.r), why: 'highest signal' };
}

/** An upload that is just the sound (a still image over the track): useful as a soundtrack source, not as an edit to copy. */
const SOUND_ONLY = /(edit audio|official audio|audio only|slowed|sped ?up|reverb|lyrics?|instrumental|8d audio|bass boosted|visuali[sz]er)/i;
const URL_RE = /https?:\/\/(?:www\.|vm\.|m\.)?(?:tiktok\.com|instagram\.com|x\.com|twitter\.com|youtube\.com|youtu\.be)\/[^\s)]+/gi;
export const urlsIn = (text) => [...new Set(String(text || '').match(URL_RE) || [])].slice(0, 3);

/**
 * Full scouting pass. Emits progress through onLog.
 * → { ranked, pool, live, sound }   sound = a downloaded post carrying the named track (for the soundtrack + beat grid)
 */
/** Does a saved post carry the song the creator named? (title / audio label / description contain its words) */
function matchesSong(r, song) {
  if (!song) return false;
  const words = String(song).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return false;
  const hay = `${r.title} ${r.audio || ''} ${r.description || ''}`.toLowerCase();
  const hits = words.filter((w) => hay.includes(w)).length;
  return hits >= Math.min(2, words.length);
}

export async function scout({ brief, intake, hasFootage, brand = false, allowCuratedAnalysis = false, liveEnabled, onLog }) {
  let candidates = loadLibrary()
    .filter((r) => fs.existsSync(r.file) || (allowCuratedAnalysis && r.pool === 'curated' && r.analysis))
    .filter((r) => !r.soundOnly && !(r.pool === 'live' && SOUND_ONLY.test(r.title)))
    .map((r) => ({ ...r, songMatch: matchesSong(r, intake?.song), briefMatch: false }));
  let pool = 'curated library';
  let liveFound = []; let sound = null; const pinned = []; let directoryUsed = [];
  const useLive = async (r, tag) => {
    onLog?.(`downloading @${r.creator} (${r.metrics.views != null ? r.metrics.views.toLocaleString() + ' views' : 'views unknown'})`);
    const saved = await downloadReference(r);
    saved.analysis = await analyzeReference(saved, { onLog, fast: true });
    Object.assign(saved, tag);
    return saved;
  };
  if (liveEnabled) {
    // 1) links the creator pasted are pinned references: fetch their real numbers and study them first
    for (const url of urlsIn(brief)) {
      try {
        onLog?.(`reading ${url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 50)}`);
        const ref = await fetchUrl(url);
        pinned.push(await useLive(ref, { pinned: true, songMatch: matchesSong(ref, intake?.song) }));
      }
      catch (e) { onLog?.(`could not read that link (${String(e.message).slice(0, 70)})`); }
    }
    // 2) live search + curated public directories
    if (intake?.liveQueries?.length || !intake?.song) {
      try {
        // a named song or creator footage → short-form edits; a brand brief → real ads and launch films of any orientation
        const brandSearch = brand && !intake.song && !hasFootage;
        liveFound = intake?.liveQueries?.length ? await searchLive(intake.liveQueries, { onLog, shorts: !brandSearch, maxSeconds: brandSearch ? 130 : 75 }) : [];
        if (!intake.song && intake.editType) {
          const fromDirs = (await directoryCandidates({ editType: intake.editType, measure: fetchUrl, onLog })).filter((r) => r.duration && r.duration >= 6 && r.duration <= 150);
          const have = new Set(liveFound.map((r) => r.id));
          liveFound = [...liveFound, ...fromDirs.filter((r) => !have.has(r.id))];
          if (fromDirs.length) directoryUsed = [...new Set(fromDirs.map((r) => r.directoryName))];
        }
        const edits = liveFound.filter((r) => !SOUND_ONLY.test(r.title));
        const sounds = liveFound.filter((r) => SOUND_ONLY.test(r.title));
        onLog?.(`found ${edits.length} live edits${sounds.length ? ` and ${sounds.length} uploads of the sound` : ''}`);
        // A reference has to have proven itself: a post nobody watched tells us nothing about the format.
        const floor = brandSearch ? 20000 : 3000;
        const proven = edits.filter((r) => (r.metrics.views || 0) >= floor || (r.metrics.likes || 0) >= floor / 10);
        const known = new Set(candidates.filter((r) => r.analysis).map((c) => c.id));
        // keep the strongest two by signal before paying to download + analyse (both at once)
        let top = (proven.length ? proven : edits).map((r) => ({ r, s: signalScore(r.metrics) })).sort((a, b) => b.s.score - a.s.score).filter((x) => !known.has(x.r.id));
        // for a brand film, relevance to the product matters as much as raw signal: let the scout choose what to study
        if (!intake.song && top.length > 2) { const sl = await shortlist({ brief, intake, pool: top.map((x) => x.r) }); top = sl.picks.map((r) => ({ r, s: signalScore(r.metrics) })); onLog?.(`studying ${top.map((x) => `“${x.r.title.slice(0, 40)}”`).join(' and ')}: ${sl.why}`); }
        top = top.slice(0, 2);
        if (top[0] && intake.song) onLog?.(`strongest: @${top[0].r.creator} — ${top[0].s.notes[0] || `signal ${top[0].s.score}`}`);
        const got = [];
        await Promise.all(top.map(async ({ r }) => {
          try {
            const saved = await useLive(r, { songMatch: matchesSong(r, intake.song), briefMatch: brandSearch });
            // a "video" that never cuts is a still over the track: keep it for its sound only
            if (!brandSearch && saved.analysis.shotCount <= 2 && (saved.duration || 0) > 8) { saveLiveReference({ ...saved, soundOnly: true }); if (saved.songMatch) sound ||= saved; return; }
            got.push(saved);
          } catch (e) { onLog?.(`could not use ${r.id}: ${String(e.message).slice(0, 80)}`); }
        }));
        got.sort((a, b) => signalScore(b.metrics).score - signalScore(a.metrics).score);
        if (intake.song) {
          sound = got.find((r) => r.songMatch) || candidates.find((c) => c.songMatch) || sound;
          const track = sounds.filter((r) => matchesSong(r, intake.song)).sort((a, b) => (b.metrics.views || 0) - (a.metrics.views || 0))[0];
          if (!sound && track) { try { onLog?.('fetching the track'); sound = await downloadReference(track); } catch {} }
        }
        if (got.length) {
          const refreshed = new Set(got.map((r) => r.id));
          candidates = [...got, ...candidates.filter((r) => !refreshed.has(r.id))];
          pool = `${directoryUsed.length ? directoryUsed.join(', ') + ' + ' : ''}live search + curated library`;
        }
        if (brandSearch && liveFound.length) {
          const found = new Set(liveFound.map((r) => r.id));
          for (const r of candidates) if (found.has(r.id)) r.briefMatch = true;
        }
      } catch (e) { onLog?.(`live search failed (${String(e.message).slice(0, 80)}) — using the curated library`); }
    }
    if (pinned.length) {
      const byId = new Map([...candidates, ...pinned].map((r) => [r.id, r]));
      candidates = [...byId.values()];
      pool = 'your link + ' + pool;
    }
  }
  const ranked = await rank({ brief, intake, candidates, hasFootage });
  // a pasted link is an explicit choice of reference: it goes first
  if (pinned.length) ranked.sort((a, b) => Number(!!b.ref.pinned) - Number(!!a.ref.pinned));
  return { ranked, pool, live: liveFound.length, sound };
}
