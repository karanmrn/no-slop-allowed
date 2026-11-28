// Trend-discovery adapter — the handoff described in desktop/DESIGN.md ("signal contract v1").
// In:  a brief, optional format / edit type, optional recording, optional discovery window.
// Out: an envelope of ranked candidate posts with their creative mechanics, match basis,
//      publication and observation times, and the measurement behind every trend claim.
// Unknown counts are null, never guessed. One snapshot is a dated popularity observation, not a trend.
import fs from 'node:fs';
import { uid } from './util.js';
import { scout, signalScore, SIGNAL_WEIGHTS, urlsIn } from './scout.js';
import { CATEGORIES, EDIT_TYPE_MECHANICS } from './library.js';
import { detectConnectors } from './connectors.js';

export const SCHEMA = 'cut36.signal/v1';
export const ADAPTER = 'div.trend-discovery';

const EDIT_TO_FORMAT = { treatments: 'human_led', hype: 'human_led', talking: 'human_led', ugc: 'human_led', motion: 'motion_graphics', launch: 'launch' };
const DEFAULT_EDIT = { human_led: 'talking', motion_graphics: 'motion', launch: 'launch' };
const iso = (d) => { if (!d) return null; const t = new Date(d); return isNaN(t) ? String(d) : t.toISOString().slice(0, 10); };

function brandQueries(brief, editType) {
  const text = brief.replace(/https?:\/\/\S+/gi, '').trim();
  const heading = text.match(/^#\s+(.+)$/m)?.[1];
  const subject = text.match(/\b(?:launch (?:film|video|reel)|promo(?:tional)? (?:film|video|reel)|ad(?:vertisement)?|commercial)\s+(?:for|about)\s+([^\n.!?]+)/i)?.[1]
    || text.match(/\b(?:promote|introduce|advertise)\s+([^\n.!?]+)/i)?.[1]
    || heading;
  if (!subject && editType !== 'launch' && editType !== 'ugc') return [];
  const terms = (subject || text).replace(/^(?:an?|the|our|my)\s+/i, '').split(/\s+/).slice(0, 10).join(' ');
  return terms ? [`${terms} commercial`, `${terms} launch video`] : [];
}

function inferEditType(brief) {
  if (/\b(?:motion[ -]graphics|cutaway|exploded view|wireframe|kinetic typography)\b/i.test(brief)) return 'motion';
  if (/\b(?:launch (?:film|video|reel)|product launch|promo(?:tional)? (?:film|video|reel)|advertisement|commercial)\b/i.test(brief)) return 'launch';
  if (/\b(?:talking[ -]head|speaking to camera|talking to camera|direct.to.camera)\b/i.test(brief)) return 'talking';
  return null;
}

function metric(value, ref) {
  const source = ref.pool === 'live' ? `yt-dlp:${ref.platform}` : `${ref.platform} post page (team snapshot)`;
  return { value: value ?? null, source: value == null ? null : source, observed_at: value == null ? null : ref.metrics?.observed || null };
}

/**
 * discover({ brief, format?, editType?, song?, windowDays?, live?, hasFootage?, runId?, inputVersion? }) → envelope
 */
export async function discover({ brief = '', format = null, editType = null, song = null, windowDays = null, live = false, hasFootage = false, runId = null, inputVersion = 1, onLog } = {}) {
  const observedAt = new Date().toISOString();
  const det = await detectConnectors();
  const et = editType || (format ? DEFAULT_EDIT[format] : inferEditType(brief));
  const fmt = format || (et ? EDIT_TO_FORMAT[et] : null);
  const adQueries = live && !song && !hasFootage ? brandQueries(brief, et) : [];
  const liveQueries = live && song ? [`${song} edit`, `${song.split(/\s+/).slice(0, 2).join(' ')} edit`] : adQueries;
  const intake = { editType: et, format: fmt, song, liveQueries };
  const liveOk = live && det.scout.installed;
  const unavailable = [];
  if (live && !det.scout.installed) unavailable.push({ source: 'live-search', reason: 'yt-dlp is not installed' });
  unavailable.push({ source: 'x-search', reason: 'needs a signed-in browser session; paste a post URL for available metrics' });
  unavailable.push({ source: 'tiktok-search', reason: 'needs a signed-in browser session; paste a post URL for available metrics' });
  unavailable.push({ source: 'instagram-search', reason: 'needs a signed-in browser session; paste a reel URL to ingest it' });
  let res;
  try { res = await scout({ brief, intake, hasFootage, brand: adQueries.length > 0, allowCuratedAnalysis: true, liveEnabled: liveOk, onLog }); }
  catch (e) { return { schema: SCHEMA, run_id: runId || 'run_' + uid(8), input_version: inputVersion, adapter: ADAPTER, mode: live ? 'live' : 'curated', status: 'unavailable', observed_at: observedAt, error: String(e.message || e).slice(0, 300), references: [], evidence: [] }; }

  const cutoff = windowDays ? Date.now() - windowDays * 86400000 : null;
  const relaxed = [];
  let ranked = res.ranked;
  if (cutoff) {
    const inWindow = ranked.filter((r) => { const t = new Date(r.ref.published || 0).getTime(); return t && t >= cutoff; });
    if (inWindow.length >= 3) ranked = inWindow; else relaxed.push(`discovery window of ${windowDays} days (only ${inWindow.length} posts inside it; showing all dates)`);
  }
  if (song && !ranked.some((r) => r.ref.songMatch)) relaxed.push(`recording "${song}" (no post using it was found${live ? '' : ' — live search was not requested'}; ranked on format only)`);

  const evidence = [];
  const references = ranked.slice(0, 12).map((r, i) => {
    const ref = r.ref; const a = ref.analysis || {}; const key = `${ref.platform}:${String(ref.id).replace(/^[a-z]+-/, '')}`;
    const evMetrics = `ev:${key}:metrics`; const evEdit = `ev:${key}:edit`;
    evidence.push({ id: evMetrics, kind: 'metric_snapshot', reference: key, source: ref.pool === 'live' ? `yt-dlp:${ref.platform}` : 'references/reel-data.json', observed_at: ref.metrics?.observed || null, note: 'single observation: supports a dated popularity claim only; velocity needs a second snapshot' });
    if (ref.analysis) evidence.push({ id: evEdit, kind: 'edit_analysis', reference: key, source: a.model === null ? 'ffmpeg scene detection' : 'ffmpeg scene detection + frame inspection', analysed_at: a.analyzedAt || null, measured: { duration_s: a.duration, cuts: a.cuts?.length ?? null, shots: a.shotCount, median_shot_s: a.pacing?.median, cuts_per_10s: a.pacing?.cutsPer10s }, inferred: a.model === null ? [] : ['format name', 'per-shot engine labels', 'hook and payoff descriptions'] });
    return {
      key, rank: i + 1, score: r.score, platform: ref.platform, post_id: String(ref.id).replace(/^[a-z]+-/, ''), url: ref.source, creator: ref.creator, title: ref.title,
      pool: ref.pool === 'live' ? 'live' : 'curated', published_at: iso(ref.published), observed_at: ref.metrics?.observed || null, region: null,
      format: { name: a.format?.name || null, mechanic: a.format?.mechanic || ref.essence || null, serves: a.format?.serves || [], category: ref.category, category_label: CATEGORIES[ref.category]?.label || null },
      match: { format_fit: r.fit, basis: r.why, pinned: !!ref.pinned, sound: { requested: song, matched: song ? !!ref.songMatch : null, basis: song ? (ref.songMatch ? 'track words found in the post title / audio label' : 'not matched') : null, audio_label: ref.audio || null } },
      mechanics: { layout: a.layout || null, grammar: a.grammar || null, hook: a.hook || null, payoff: a.payoff || null, captions: a.captions || null, pacing: a.pacing || null, transferable: a.transferable || [], engine_mix: a.engineMix || null, why_it_works: a.whyItWorks || null },
      metrics: { views: metric(ref.metrics?.views, ref), likes: metric(ref.metrics?.likes, ref), comments: metric(ref.metrics?.comments, ref), shares: metric(ref.metrics?.shares, ref), reposts: metric(ref.metrics?.reposts, ref), followers: metric(ref.metrics?.followers, ref) },
      signal: { score: r.signal.score, coverage: r.signal.coverage, missing: r.signal.missing, parts: r.signal.parts, notes: r.signal.notes },
      evidence_ids: [evMetrics, ...(ref.analysis ? [evEdit] : [])],
      local_file: ref.file && fs.existsSync(ref.file) ? ref.file : null,
    };
  });
  const anyLive = references.some((r) => r.pool === 'live');
  return {
    schema: SCHEMA, run_id: runId || 'run_' + uid(8), input_version: inputVersion, adapter: ADAPTER,
    mode: anyLive ? 'live' : 'curated', status: references.length ? (relaxed.length || (live && !anyLive) ? 'partial' : 'complete') : 'unavailable', observed_at: observedAt,
    query: { brief, format: fmt, edit_type: et, edit_type_mechanic: et ? EDIT_TYPE_MECHANICS[et] : null, recording: song, window_days: windowDays, region: null, pinned_urls: urlsIn(brief) },
    ranking: { method: 'format identification first (analyst format card blended with scout judgement); only references within 0.12 of the best fit compete on signal', weights: SIGNAL_WEIGHTS, signal_parts: { spread: '(shares + reposts) per view', outlier: 'views ÷ followers', comments: 'comments per view, discounted when they read as keyword replies', likes: 'likes per view' } },
    coverage: { pool: res.pool, live_candidates_found: res.live, sources_unavailable: unavailable },
    relaxed,
    sound: res.sound ? { title: res.sound.title, creator: res.sound.creator, url: res.sound.source, local_file: res.sound.file } : null,
    references, evidence,
  };
}
