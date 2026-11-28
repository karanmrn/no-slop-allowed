// Story — a film starts as a script, and nothing gets made until the script passes review.
//
// The script is the voiceover a viewer hears, beat by beat, with what they see during each line.
// A separate reviewer does a cold read (it is told nothing about the product) and scores the script
// against a rubric; the script is rewritten until it passes. The same cold-viewer test is run again
// on the finished export. Cuts follow the sentences: slots are built from where each line is spoken.
import { chatJson, MODELS } from './llm.js';
import { round, clamp } from './util.js';

const VOICES = { Jessica: 'young, playful woman', Will: 'friendly young man', Brian: 'deep, calm man', Charlotte: 'warm, clear woman', Liam: 'energetic man' };

const STYLE = {
  ugc: `VOICE: a real person talking to their phone camera about something they actually use. First person, casual, a little dry, specific. Contractions. It should sound said, not written.`,
  launch: `VOICE: a brand film. Second or third person, confident and spare. Short declarative lines with weight; rhythm matters more than adjectives. One idea per line.`,
  motion: `VOICE: a sharp explainer. Plain, exact, slightly wry. It walks a stranger from "what's wrong today" to "here is how this works" without a single buzzword.`,
};

const SCRIPT_SYSTEM = `You are a writer-director of short vertical films. You write the SCRIPT: the voiceover a viewer hears, beat by beat, and for each beat exactly what they see.

The test your script must pass: a stranger who has never heard of this product watches once, sound on, and can then say (1) what it is, (2) what problem it solves, (3) two concrete things it does, and (4) why they would want it. If any of those is missing, the film has no content.

Structure (7 to 9 beats, in this order):
- hook: the first line, ≤ 9 words. A specific, recognisable moment or a claim with tension. Not a question to the void, not the product name.
- problem: the pain, shown in one or two concrete beats a viewer has lived.
- reveal: the product by NAME and what it is in plain words.
- how (2 or 3 beats): one concrete capability per beat, taken from the brief or the brand's own words. Verbs and objects, not benefits-in-the-abstract.
- payoff: what changes for the person.
- cta: the name again and where to go. ≤ 8 words.

Rules:
1. 52 to 64 words in total (20–26 seconds spoken). Count them. Shorter and sharper beats longer.
2. Every fact comes from the brief or the brand's own words. No invented numbers, prices, awards, testimonials or features.
3. Banned: game-changer, elevate, seamless, unlock, revolutionary, effortless, next-level, supercharge, "say goodbye to", "meet X", rhetorical "what if".
4. Each beat's "show" is one filmable or animatable image that makes the line visible — a specific object, action, place or interface state. Not "abstract shapes", not "the logo", not "text on screen".
5. Vary the pictures: no two consecutive beats show the same framing of the same thing.`;

const shape = `{
 "angle": "the one idea of this film, ≤ 16 words",
 "voice": one of ${Object.keys(VOICES).map((v) => `"${v}"`).join(' | ')} (${Object.entries(VOICES).map(([k, v]) => `${k}: ${v}`).join(' · ')}),
 "beats": [ { "role": "hook|problem|reveal|how|payoff|cta", "line": "what is said", "show": "what is seen during this line, ≤ 22 words" } ],
 "emphasis": [ 3-6 single words from the script that should hit hardest in the captions ]
}`;

export const wordCount = (script) => (script.beats || []).reduce((n, b) => n + String(b.line || '').trim().split(/\s+/).filter(Boolean).length, 0);
export const scriptText = (script) => (script.beats || []).map((b) => String(b.line || '').trim()).filter(Boolean).join(' ');

export async function writeScript({ brief, intake: it, research, ref, fix = null }) {
  const a = ref?.analysis || {};
  const user = `WHAT IS BEING PROMOTED
${String(brief).trim()}
${research ? `\nIn the brand's own words: "${research.title || ''}" — ${(research.description || '').slice(0, 320)}${research.headlines?.length ? `\nHeadlines on its site: ${research.headlines.slice(0, 7).map((h) => `"${h}"`).join(' / ')}` : ''}${research.products?.length ? `\nReal product names: ${research.products.slice(0, 8).join(', ')}` : ''}` : ''}
Objective: ${it.objective || 'make the viewer want it'}. Tone: ${it.tone}.

FILM TYPE: ${it.editType}. ${STYLE[it.editType] || STYLE.launch}
${ref ? `\nREFERENCE FORMAT to respect: ${a.format?.name || ref.title} — ${a.format?.mechanic || a.layout || ''}. Its hook: ${a.hook?.device || 'n/a'}. Its payoff: ${a.payoff?.device || 'n/a'}.` : ''}
${fix ? `\nYOUR PREVIOUS DRAFT WAS SENT BACK BY THE REVIEWER.\nDraft:\n${fix.script.beats.map((b, i) => `${i + 1}. [${b.role}] "${b.line}" — shows: ${b.show}`).join('\n')}\n\nReviewer: ${fix.notes}\nA cold reader thought the product was: "${fix.coldRead?.what_is_it || '?'}". Rewrite the whole script so it passes.` : ''}

Return JSON:
${shape}`;
  const { data, ms } = await chatJson({ label: fix ? 'writer.rewrite_script' : 'writer.script', model: MODELS.director, system: SCRIPT_SYSTEM, user, maxTokens: 1800, temperature: fix ? 0.7 : 0.9, effort: 'medium' });
  const beats = (data.beats || []).filter((b) => b && String(b.line || '').trim()).map((b) => ({ role: String(b.role || 'how'), line: String(b.line).replace(/\s+/g, ' ').trim(), show: String(b.show || '').trim() }));
  return { script: { angle: data.angle || '', voice: VOICES[data.voice] ? data.voice : it.editType === 'launch' ? 'Brian' : it.editType === 'ugc' ? 'Jessica' : 'Charlotte', beats, emphasis: (data.emphasis || []).map(String).slice(0, 6) }, ms };
}

const RUBRIC = `Score each from 1 to 10, as a demanding executive producer would:
- hook: would the first line and image stop a thumb?
- clarity: can a stranger say what the product is and what it does after one pass?
- specificity: concrete capabilities from the brief, shown — not vibes?
- story: is there an arc (tension → product → how → payoff), not a list?
- craft: language that sounds said; pictures worth watching; no ad-speak?`;

/** Cold read + rubric. The cold reader is NOT told what the product is. */
export async function reviewScript({ script, brief, type }) {
  const lines = script.beats.map((b, i) => `${i + 1}. VOICE: "${b.line}"  |  PICTURE: ${b.show}`).join('\n');
  const cold = await chatJson({ label: 'reviewer.cold_read_script', model: MODELS.fast, maxTokens: 500, temperature: 0.1,
    system: 'You are an ordinary viewer scrolling a feed. You know nothing about the product. Read this storyboard of a short video once and answer honestly, in your own words. If something is unclear, say "unclear" — do not guess generously.',
    user: `${lines}\n\nReturn JSON: { "what_is_it": "what product or service this is, in one plain sentence", "problem": "what problem it solves", "does": [ "the concrete things it does, as you understood them" ], "want": "would you want it, and why or why not, one sentence", "confusing": [ numbers of any beats that confused or bored you ] }` });
  const judge = await chatJson({ label: 'reviewer.score_script', model: MODELS.director, maxTokens: 900, temperature: 0.2,
    system: `You are the reviewing executive producer on a short-film crew. You decide whether a script goes into production. You are strict: weak scripts waste the crew's time and money. ${RUBRIC}\nA script passes only if clarity ≥ 8, hook ≥ 7, and no score is below 6, AND the cold reader's understanding matches what the product really is.`,
    user: `THE REAL PRODUCT:\n${String(brief).trim().slice(0, 900)}\n\nFILM TYPE: ${type}\n\nTHE SCRIPT:\n${lines}\n\nWORD COUNT: ${wordCount(script)} (must be 52–64)\n\nA COLD READER (told nothing) understood:\n${JSON.stringify(cold.data)}\n\nReturn JSON: { "scores": { "hook": n, "clarity": n, "specificity": n, "story": n, "craft": n }, "cold_read_correct": true|false, "pass": true|false, "notes": "what is wrong and exactly what to change, ≤ 70 words (empty if pass)" }` });
  const sc = judge.data.scores || {};
  const vals = ['hook', 'clarity', 'specificity', 'story', 'craft'].map((k) => Number(sc[k]) || 0);
  const wc = wordCount(script);
  const pass = !!judge.data.pass && judge.data.cold_read_correct !== false && (sc.clarity || 0) >= 8 && (sc.hook || 0) >= 7 && Math.min(...vals) >= 6 && wc >= 46 && wc <= 68;
  return { pass, scores: sc, average: round(vals.reduce((a, b) => a + b, 0) / vals.length, 1), coldRead: cold.data, notes: judge.data.notes || (wc < 46 || wc > 68 ? `Word count is ${wc}; it must be 52–64.` : ''), ms: cold.ms + judge.ms };
}

/** Write → review → rewrite until it passes (bounded). Returns { script, reviews[] }. */
export async function developScript({ brief, intake, research, ref, rounds = 3, onRound }) {
  let best = null; const reviews = [];
  let fix = null;
  for (let i = 0; i < rounds; i++) {
    const { script } = await writeScript({ brief, intake, research, ref, fix });
    if (!script.beats.length) continue;
    const review = await reviewScript({ script, brief, type: intake.editType });
    reviews.push({ round: i + 1, pass: review.pass, scores: review.scores, average: review.average, cold_read: review.coldRead, notes: review.notes, words: wordCount(script) });
    onRound?.(i + 1, review, script);
    if (!best || review.average > best.review.average) best = { script, review };
    if (review.pass) return { script, review, reviews, passed: true };
    fix = { script, notes: review.notes, coldRead: review.coldRead };
  }
  return { script: best?.script || null, review: best?.review || null, reviews, passed: false };
}

/**
 * Cuts follow the sentences. Build slots from where each beat is spoken, splitting long beats so no
 * shot outstays the reference's pace. → [{ dur, role, line, show, beat }] + an end-card slot.
 */
export function slotsFromVoice({ script, words, pace = 2.2, endCard = 2.6 }) {
  if (!words?.length) return [];
  const beatWords = script.beats.map((b) => b.line.split(/\s+/).filter(Boolean).length);
  const total = beatWords.reduce((a, b) => a + b, 0);
  // map each beat to a span of spoken words by cumulative share (robust to small transcription differences)
  let cum = 0; const spans = [];
  for (let i = 0; i < script.beats.length; i++) { const from = Math.round((cum / total) * words.length); cum += beatWords[i]; const to = Math.max(from + 1, Math.round((cum / total) * words.length)); spans.push([from, Math.min(words.length, to)]); }
  const slots = [];
  for (let i = 0; i < spans.length; i++) {
    const [from, to] = spans[i]; const b = script.beats[i];
    const t0 = i === 0 ? 0 : Math.max(0, words[from].start - 0.08);
    const t1 = i === spans.length - 1 ? words[words.length - 1].end + 0.35 : Math.max(t0 + 0.4, words[spans[i + 1][0]].start - 0.08);
    const dur = t1 - t0;
    const parts = dur > pace * 1.7 ? Math.min(3, Math.round(dur / pace)) : 1;
    if (parts <= 1) { slots.push({ dur: round(dur, 3), role: b.role, line: b.line, show: b.show, beat: i }); continue; }
    // split at the word boundary nearest each equal division, preferring one that follows punctuation
    const cuts = [];
    for (let k = 1; k < parts; k++) {
      const target = t0 + (dur * k) / parts; let bestIdx = -1, bestScore = 1e9;
      for (let w = from + 1; w < to; w++) { const score = Math.abs(words[w].start - target) - (/[,;:.!?—-]$/.test(words[w - 1].text) ? 0.35 : 0); if (score < bestScore) { bestScore = score; bestIdx = w; } }
      if (bestIdx > 0) cuts.push(words[bestIdx].start - 0.06);
    }
    const edges = [t0, ...[...new Set(cuts)].sort((x, y) => x - y).filter((c) => c > t0 + 0.5 && c < t1 - 0.5), t1];
    for (let k = 0; k < edges.length - 1; k++) slots.push({ dur: round(edges[k + 1] - edges[k], 3), role: b.role, line: b.line, show: b.show, beat: i, part: k + 1, parts: edges.length - 1 });
  }
  slots.push({ dur: endCard, role: 'end-card', line: '', show: 'end card', beat: script.beats.length });
  return slots.map((s) => ({ ...s, dur: round(clamp(s.dur, 0.5, 7), 3), kind: s.role, engine: 'fal', what: s.show, text: '' }));
}

// ------------------------------------------------------------------ the review engine for the finished film
/**
 * A cold viewer watches the export (frames + the words heard), then an executive producer scores it.
 * → { pass, scores, average, cold, fixes: [{ shot, instruction }], verdict }
 */
export async function reviewFilm({ sheet, shots, script, brief, type, measured = [], refSheet = null }) {
  const beats = shots.map((s, i) => `${s.id} (${s.start.toFixed(1)}–${(s.start + s.dur).toFixed(1)}s): heard "${s.line || ''}"`).join('\n');
  const cold = await chatJson({ label: 'reviewer.cold_viewer_film', model: MODELS.vision, images: [sheet], maxTokens: 600, temperature: 0.1,
    system: 'You are an ordinary viewer scrolling a feed. You know nothing about this product. The image is a contact sheet of a short vertical video, one frame per shot in order, labelled with shot numbers; below is what you hear during each shot. Watch it once and answer honestly in your own words. Say "unclear" rather than guessing generously.',
    user: `${beats}\n\nReturn JSON: { "what_is_it": "one plain sentence", "what_happens": "the story of the video in two sentences", "does": [ "concrete things the product does" ], "best_shot": "shot id and why", "weak_shots": [ { "shot": "id", "why": "bland, confusing, ugly, repetitive, or doesn't match what is said" } ], "kept_watching": true|false }` });
  const judge = await chatJson({ label: 'reviewer.score_film', model: MODELS.vision, images: refSheet ? [sheet, refSheet] : [sheet], maxTokens: 1300, temperature: 0.2,
    system: `You are the reviewing executive producer. The first image is the finished film (one frame per shot, in order)${refSheet ? '; the second is the reference edit it is held against' : ''}. ${RUBRIC.replace('craft: language that sounds said; pictures worth watching; no ad-speak?', 'craft: do the pictures look expensive, varied and intentional? Does each one show what is being said?')}\n- pacing: does it move — enough different pictures, none overstaying?\n- realism: does anything betray a machine — melted or morphing shapes, garbled lettering on the product or on signs, extra or fused fingers, waxy skin, a product whose design changes between shots, stock-looking filler that could be for any brand? 10 means it could pass for footage that was shot and designed on purpose.\nThe film passes only if clarity ≥ 8, craft ≥ 7, realism ≥ 7, no score below 6, and the cold viewer understood the product correctly. A shot that betrays a machine must be reshot: say so in its fix ("reshoot: …" with a better description of the picture). Then name the fixes that would most improve it — at most 3, each for ONE shot, each something the crew can do: reshoot the picture with a better description, replace or rework an authored scene, or change the framing/speed.`,
    user: `THE REAL PRODUCT:\n${String(brief).trim().slice(0, 700)}\nFILM TYPE: ${type}\n\nSHOTS AND WHAT IS HEARD:\n${shots.map((s) => `${s.id} [${s.beat}] ${s.start.toFixed(1)}–${(s.start + s.dur).toFixed(1)}s — heard: "${s.line || ''}" — picture: ${s.picture}`).join('\n')}\n\nMEASURED: ${measured.map((m) => `${m.ok ? 'ok' : 'FLAG'} ${m.label}: ${m.value}`).join(' | ')}\n\nTHE COLD VIEWER (told nothing) reported:\n${JSON.stringify(cold.data)}\n\nReturn JSON: { "scores": { "hook": n, "clarity": n, "specificity": n, "story": n, "craft": n, "pacing": n, "realism": n }, "cold_viewer_correct": true|false, "pass": true|false, "verdict": "one honest sentence", "fixes": [ { "shot": "<shot id>", "problem": "≤ 14 words", "instruction": "what to do, concretely, ≤ 30 words" } ] }` });
  const sc = judge.data.scores || {};
  const vals = Object.values(sc).map(Number).filter((n) => n > 0);
  const average = vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length, 1) : 0;
  const pass = !!judge.data.pass && judge.data.cold_viewer_correct !== false && (sc.clarity || 0) >= 8 && (sc.craft || 0) >= 7 && (sc.realism ?? 7) >= 7 && Math.min(...vals) >= 6;
  const ids = new Set(shots.map((s) => s.id));
  return { pass, scores: sc, average, cold: cold.data, verdict: judge.data.verdict || '', fixes: (judge.data.fixes || []).filter((f) => ids.has(f.shot)).slice(0, 3), ms: cold.ms + judge.ms };
}


/**
 * Double-check the reference by eye. The scout ranked on format fit and signal; here the director looks at the
 * actual frames of the top candidates next to the brief and either confirms the pick or takes a better one.
 */
export async function confirmReference({ brief, type, candidates }) {
  const withSheets = candidates.filter((c) => c.sheet).slice(0, 4);
  if (withSheets.length < 2) return { chosen: candidates[0]?.id || null, why: 'only one candidate to look at', changed: false };
  const { data, ms } = await chatJson({ label: 'director.confirm_reference', model: MODELS.vision, images: withSheets.map((c) => c.sheet), maxTokens: 500, temperature: 0.2,
    system: 'You are a creative director choosing which existing film to study as the reference for a new one. You are shown a contact sheet for each candidate, in the order listed. Judge with your eyes: which one has the craft, structure and energy this new film should have, and can actually be adapted to this product? A famous or highly viewed film that does not suit this product is the wrong pick. ' + (type === 'launch' ? 'For a launch film the new film will be GENERATED around one product, which must be the hero of every shot — so the reference must be a film where one object or subject holds the frame throughout and the camera, light and world do the work. Reject references whose structure depends on split screens, collages, grids, on-screen text carrying the idea, talking heads, or a montage of many different people and places: those cannot be adapted to one product and produce a muddled film.' : type === 'ugc' ? 'For a UGC film the reference must be one person talking to camera about a product they hold or use, shot on a phone.' : 'For a motion-graphics film the reference must be designed motion: type, interface and shapes moving with intent, not live action.'),
    user: `New film: a ${type} film for —\n${String(brief).trim().slice(0, 600)}\n\nCandidates (image order):\n${withSheets.map((c, i) => `${i + 1}. id ${c.id} — "${c.title}" — format: ${c.format || 'unknown'} — scout's fit ${c.fit}, signal ${c.signal}${c.notes ? ` — ${c.notes}` : ''}`).join('\n')}\n\nReturn JSON: { "chosen": "<id>", "why": "≤ 30 words: what in its frames makes it the right model for this film", "rejected": "≤ 24 words: why the others are worse fits" }` });
  const ok = withSheets.find((c) => c.id === data.chosen);
  return { chosen: ok ? ok.id : candidates[0].id, why: data.why || '', rejected: data.rejected || '', changed: !!ok && ok.id !== candidates[0].id, ms };
}
