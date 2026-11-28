// Critic — watches the actual export, not the plan.
// Two kinds of evidence, kept separate: things it measured (durations, reading speed, cut offsets,
// layout checks from the renderer) and what it judged from frames. It asks for one change, the smallest useful one.
import path from 'node:path';
import { chatJson, MODELS } from './llm.js';
import { contactSheet, probe } from '../engines/ffmpeg/core.js';
import { round } from './util.js';

const TEXT_KEYS = ['lines', 'title', 'question', 'answer', 'cta', 'wordmark', 'kicker', 'footnote', 'quote', 'bullets', 'date', 'label', 'text', 'name', 'role', 'tag', 'handle'];
function wordsIn(props) {
  let n = 0;
  for (const k of TEXT_KEYS) { const v = props?.[k]; if (typeof v === 'string') n += v.split(/\s+/).filter(Boolean).length; else if (Array.isArray(v)) for (const x of v) if (typeof x === 'string') n += x.split(/\s+/).filter(Boolean).length; }
  return n;
}

/** Deterministic checks. Each is { label, value, ok, shot? }. */
/** On-screen strings of a shot (titles, labels — not captions, which are the creator's own speech). */
function screenText(shot) {
  const out = [];
  for (const l of shot.layers) { if (l.engine !== 'motion' && l.engine !== 'blender') continue; if (l.role === 'captions') continue; for (const k of TEXT_KEYS) { const v = l.props?.[k]; if (typeof v === 'string' && v.trim()) out.push(v.trim()); else if (Array.isArray(v)) for (const x of v) if (typeof x === 'string' && x.trim()) out.push(x.trim()); } }
  return out;
}

export async function measure({ file, shots, slots, fps, lintByShot, source = '' }) {
  const meta = await probe(file);
  const planned = round(shots.reduce((a, s) => a + s.dur, 0), 2);
  const out = [];
  out.push({ label: 'Export', value: `${meta.width}×${meta.height}, ${meta.duration.toFixed(2)}s, ${meta.hasAudio ? 'audio present' : 'NO AUDIO'}`, ok: meta.hasAudio && Math.abs(meta.duration - planned) < 0.15 });
  // cut offsets against the reference slots, in frames
  if (slots?.length) {
    let t = 0, rt = 0, worst = 0;
    shots.forEach((s, i) => { worst = Math.max(worst, Math.abs(t - rt)); t += s.dur; rt += slots[i]?.dur ?? s.dur; });
    out.push({ label: 'Cut offset vs reference', value: `${Math.round(worst * fps)} frames max over ${shots.length} cuts`, ok: worst * fps <= 3 });
  }
  out.push({ label: 'Hook', value: `first cut at ${shots[0].dur.toFixed(2)}s`, ok: shots[0].dur <= 3.6 });
  // reading speed: on-screen words per second, per shot
  let worstRead = null;
  for (const s of shots) {
    const words = s.layers.filter((l) => l.engine === 'motion' && l.role !== 'captions').reduce((n, l) => n + wordsIn(l.props), 0);
    if (!words) continue;
    const wps = words / s.dur;
    if (!worstRead || wps > worstRead.wps) worstRead = { wps, shot: s.id, words, dur: s.dur };
  }
  if (worstRead) out.push({ label: 'Fastest read', value: `${worstRead.words} words in ${worstRead.dur.toFixed(1)}s on ${worstRead.shot} (${worstRead.wps.toFixed(1)} words/s)`, ok: worstRead.wps <= 3.4, shot: worstRead.shot });
  const lint = Object.entries(lintByShot || {}).flatMap(([shot, items]) => items.map((i) => ({ shot, ...i })));
  const clipped = lint.filter((l) => l.kind === 'clipped');
  const overlap = lint.filter((l) => l.kind === 'ui-overlap');
  // numbers on screen must exist in the brief or the brand's own words: an invented "2.0" is a false claim
  if (source) {
    const known = String(source).toLowerCase();
    const bad = [];
    for (const s of shots) for (const t of screenText(s)) for (const num of t.match(/\d+(?:[.,]\d+)?%?/g) || []) if (!known.includes(num.toLowerCase())) bad.push({ shot: s.id, text: t, num });
    out.push({ label: 'Numbers on screen are sourced', value: bad.length ? `“${bad[0].text}” on ${bad[0].shot}: ${bad[0].num} is not in the brief or on the product's site` : 'every number shown appears in the brief or on the site', ok: !bad.length, shot: bad[0]?.shot });
  }
  out.push({ label: 'Text inside frame', value: clipped.length ? `${clipped.length} clipped: “${clipped[0].text}” on ${clipped[0].shot}` : 'nothing clipped', ok: !clipped.length, shot: clipped[0]?.shot });
  out.push({ label: 'Clear of platform UI', value: overlap.length ? `“${overlap[0].text}” on ${overlap[0].shot} sits under the app chrome` : 'titles clear of the caption and button zones', ok: !overlap.length, shot: overlap[0]?.shot });
  return out;
}

const CRITIC_SYSTEM = `You are the critic on a short-form video crew. You are shown a contact sheet of the ACTUAL exported draft: one frame per shot, labelled "NN  T.TTs". You also get the brief, the reference edit it mirrors, the shot list, and measurements taken from the export.

Words on screen are listed per shot. Anything that is not true of the product (an invented number, feature or slogan, or generic mood copy that could sit on any brand) is the most serious flaw there is: if a FLAG measurement or your own reading finds one, that is the change to ask for, and your instruction must give the exact replacement words taken from the brief.

Judge whether the intended effect lands for a viewer scrolling with sound off: does the hook read instantly, is every text readable in its time, does each shot do a distinct job, does the ending pay off, does it look designed rather than templated. Cite what you see. Prefer problems a measurement supports. Then ask for ONE change — the smallest edit that would most improve the film — phrased as an instruction to the director for one specific shot. If the draft genuinely holds up, say so and still name the single most valuable polish.`;

export async function critique({ file, shots, slots, brief, ref, fps, lintByShot, workDir, version, source = '' }) {
  const measured = await measure({ file, shots, slots, fps, lintByShot, source });
  const pick = shots.length > 16 ? shots.filter((_, i) => i % Math.ceil(shots.length / 16) === 0) : shots;
  const sheet = path.join(workDir, `critic-v${version}.jpg`);
  await contactSheet(file, pick.map((s) => round(s.start + s.dur * 0.6, 2)), sheet, { cols: Math.min(6, pick.length), cellW: 230 });
  const shotLines = shots.map((s) => { const words = screenText(s); return `${s.id} ${s.start.toFixed(2)}–${(s.start + s.dur).toFixed(2)}s [${s.beat}] "${s.label}" — ${s.layers.filter((l) => !l.hidden && l.role !== 'bg' && l.engine !== 'voice').map((l) => `${l.role}:${l.engine}${l.template ? '/' + l.template : ''}${l.look ? '/' + l.look : ''}`).join(', ')}${words.length ? ` — on screen: ${words.map((w) => `"${w}"`).join(', ')}` : ''}`; }).join('\n');
  const { data, ms } = await chatJson({
    label: 'critic.review', model: MODELS.vision, system: CRITIC_SYSTEM, images: [sheet], maxTokens: 1400, temperature: 0.3,
    user: `Brief: ${brief?.trim() || '(footage only — make something striking)'}
Reference mirrored: "${ref?.title || 'n/a'}" — ${ref?.analysis?.layout || ''}
Cells shown (in order): ${pick.map((s) => s.id).join(', ')}

Shots:
${shotLines}

Measurements from the export:
${measured.map((m) => `- ${m.ok ? 'ok ' : 'FLAG'} ${m.label}: ${m.value}`).join('\n')}

Return JSON: { "verdict": "one sentence, honest", "score": 1-10, "notes": [ up to 3: { "shot": "<shot id>", "issue": "≤ 14 words", "evidence": "what in the frame or which measurement shows it, ≤ 18 words", "fix": "≤ 14 words" } ], "change": { "shot": "<shot id>", "instruction": "one concrete instruction to the director for that shot, ≤ 30 words" } }`,
  });
  const byId = Object.fromEntries(shots.map((s) => [s.id, s]));
  const notes = (data.notes || []).filter((n) => byId[n.shot]).slice(0, 3).map((n) => ({ shot: n.shot, t: round(byId[n.shot].start, 2), issue: n.issue, evidence: n.evidence, fix: n.fix }));
  const change = data.change && byId[data.change.shot] ? { shot: data.change.shot, instruction: data.change.instruction, range: [byId[data.change.shot].start, byId[data.change.shot].start + byId[data.change.shot].dur] } : null;
  return { verdict: data.verdict || '', score: Number(data.score) || null, measured, notes, change, sheet, ms };
}
