// Director — intake, pitches, and the shot map.
// The director's job is transfer: take the reference's edit (slot order, durations, layout,
// where the reveal lands) and tell the creator's story inside it, choosing per shot which
// software should make it. It writes the plan; the producer executes it.
import { chatJson, MODELS } from './llm.js';
import { listMotionTemplates, STYLE_KITS } from '../engines/motion/index.js';
import { listLooks, defaultTreatmentOrder, gridRects } from '../engines/ffmpeg/compose.js';
import { clamp, round } from './util.js';

export const EDIT_TYPES = {
  treatments: { format: 'human_led', label: 'Visual treatments', hint: 'Your clip through a run of striking looks, ending on a grid of all of them.' },
  hype: { format: 'human_led', label: 'Beat-synced edit', hint: 'Fast cuts, speed ramps and punches locked to a track.' },
  talking: { format: 'human_led', label: 'Talking explainer', hint: 'Captions, punch-ins and proof on screen while you speak.' },
  motion: { format: 'motion_graphics', label: 'Motion graphics', hint: 'Designed animation from the idea alone: type, diagrams, 3D.' },
  launch: { format: 'launch', label: 'Launch edit', hint: 'Withhold, reveal, prove, end card — cut hard to the beat.' },
  ugc: { format: 'human_led', label: 'UGC voiceover', hint: 'A creator\'s voice over handheld product b-roll, with word captions.' },
};
export const PROMO_TYPES = ['ugc', 'launch', 'motion'];

let blenderTemplates = null;
export async function catalog() {
  const motion = (await listMotionTemplates()).filter((t) => !t.broken && !t.internal && t.id !== 'canvas-film'); // the canvas film is a whole-film engine, not a card the director drops in
  if (blenderTemplates === null) { try { blenderTemplates = (await import('../engines/blender/index.js')).BLENDER_TEMPLATES || []; } catch { blenderTemplates = []; } }
  const looks = await listLooks();
  return { motion, blender: blenderTemplates, looks, styles: Object.values(STYLE_KITS).map((s) => ({ id: s.id, description: s.description })) };
}
const propsLine = (props = {}) => Object.entries(props).map(([k, v]) => `${k}: ${v.type || 'any'}${v.description ? ` (${String(v.description).slice(0, 70)})` : ''}`).join('; ');
function catalogText(cat) {
  return [
    'MOTION TEMPLATES — 2D motion graphics (engine "motion"). "alpha" ones can sit over footage or another layer as an overlay.',
    ...cat.motion.map((t) => `- ${t.id}${t.alpha === true || t.alpha === 'optional' ? ' [alpha ok]' : ''}: ${t.description}\n    props → ${propsLine(t.props)}`),
    '',
    cat.blender.length ? 'BLENDER TEMPLATES — real 3D (engine "blender"). Use when the reference slot is 3D: depth, rotation, wireframes, devices, extruded type.' : 'BLENDER TEMPLATES — none available.',
    ...cat.blender.map((t) => `- ${t.id}: ${t.description}\n    props → ${propsLine(t.props)}`),
    '',
    'LOOKS — stylised treatments applied to footage (engine "ffmpeg"): ' + (cat.looks.length ? cat.looks.map((l) => `${l.id} ("${l.label}")`).join(', ') : 'none'),
    '',
    'STYLE KITS — pick ONE for the whole film: ' + cat.styles.map((s) => `${s.id} (${s.description})`).join(' | '),
  ].join('\n');
}

// ---------------------------------------------------------------- intake
const INTAKE_SYSTEM = `You are the creative director of Cut36, a crew that turns a brief and/or raw footage into a short vertical film by transferring the edit of a proven reference video. You are at intake: read what the creator gave you and decide what kind of film this is. Be decisive — creators want you to do the heavy lifting.

Edit types:
- "treatments": the creator's clip shown through a run of bold visual looks (pixelated, dithered, chrome…), one per beat, ending on a grid. THE DEFAULT when they give footage and little or no brief.
- "hype": a beat-synced edit of their footage to a track (fast cuts, speed ramps, punches). Choose when a song, "edit", "TikTok edit" or hype energy is mentioned.
- "talking": their footage is someone speaking to camera with something to say; add captions, punch-ins and proof on screen.
- "motion": no usable footage; a designed motion-graphics piece that explains or expresses an idea.
- "launch": introduces a product, place, brand or project — withhold, reveal, prove, end card. Works with or without footage.

Write like a director talking to a collaborator: plain, specific, no hype words.`;

export async function intake({ brief, assets, sheet, sheetKind = 'footage', transcript, autonomous, promo = null, research = null, recentTypes = [] }) {
  const visual = assets.filter((a) => a.kind !== 'audio');
  const assetLines = visual.length ? visual.map((a) => `- ${a.id}: ${a.kind} "${a.name}"${a.duration ? `, ${a.duration.toFixed(1)}s` : ''}${a.width ? `, ${a.width}x${a.height}` : ''}${a.hasAudio ? ', has audio' : ''}${a.role ? ` — ${a.role}${a.note ? ` (${a.note})` : ''}` : ''}`).join('\n') : '(none)';
  const promoBlock = promo ? `
This is a PROMOTION BRIEF. It names what is being promoted ("${promo.name || 'see brief'}") and gives no footage and no creative direction — you decide everything, and nobody will answer questions.
Choose exactly ONE of three film types for it:
- "ugc": creator-style. A first-person voiceover over handheld-feeling product b-roll with word captions. Right when a human voice sells it: food and drink, apps people live in, everyday objects.
- "launch": a launch edit. Hard cuts on the beat, speed, flashes, the real product made cinematic, a 3D title, an end card. Right for brands with attitude, objects of desire, sport and culture.
- "motion": motion graphics. Designed type, diagrams, interface captures and 3D that show how the thing works or why it matters. Right for software, tools, anything with a mechanism or workflow.
The brief says what is being promoted. Sales, discounts, seasonal offers and banners visible in the site captures are noise: never mention or build on them.
Fit comes first: a drink, a food, a cosmetic or anything you hold and consume is almost always "ugc" or "launch"; a brand built on athletes, culture or desire is "launch"; software and tools are "motion" or "ugc". Do not choose "motion" for a consumer product just because its website is illustrated.
${recentTypes.length ? `Recent films from this system used: ${recentTypes.join(', ')}. When two types fit equally well, take the one not used recently.` : ''}
${research ? `From the product's own site — title: "${research.title || ''}". Description: "${(research.description || '').slice(0, 300)}". Headlines seen: ${(research.headlines || []).slice(0, 6).map((h) => `"${h}"`).join(' / ') || '(none)'}.${research.products?.length ? ` Products in its store: ${research.products.slice(0, 8).join(', ')}.` : ''} Brand colours read from the page: ${JSON.stringify(research.palette || {})}.${research.blocked ? ' (The site blocked automated visits, so captures may be missing.)' : ''}` : ''}` : '';
  const user = `Creator's brief: ${brief?.trim() ? `"${brief.trim().slice(0, 1500)}"` : '(empty — they gave no text)'}
Assets:
${assetLines}
${transcript ? `Speech heard in the footage: "${transcript.slice(0, 500)}"` : assets.some((a) => a.kind === 'video') ? 'No clear speech detected in the footage (or not transcribed yet).' : ''}
${sheet ? (sheetKind === 'assets' ? 'The attached image shows the collected image assets, each labelled with its id.' : 'The attached image is a contact sheet of frames from their first clip.') : ''}
${promoBlock}

Return JSON:
{
 "title": "3-5 word project title, no quotes",
 "read": "one sentence: what you see in the material and/or what the brief asks for",
 "editType": ${promo ? '"ugc" | "launch" | "motion"' : '"treatments" | "hype" | "talking" | "motion" | "launch"'},
 "typeReason": "≤ 20 words: why this type suits this product/material",
 "subject": "what the film is about, concretely",
 "objective": "what the viewer should feel or do after watching, ≤ 14 words",
 "tone": "2-4 words",
 "song": null or "track — artist" if a specific song is named,
 "targetSeconds": integer 8-30 (shorter is better; 12-18 for most),
 "musicPrompt": "instrumental music for a generator, ≤ 18 words: a specific genre, tempo and instruments that fit — never generic 'upbeat corporate'",
 "liveQueries": ${promo ? '[ exactly 2 search queries that would surface real short-form ads, commercials or launch edits worth copying for THIS kind of product — the brand name or product category plus words like "commercial", "ad", "launch video", "edit" (e.g. "nike commercial edit", "running shoe ad"). Vertical, under a minute. ]' : '[ 0-2 search queries to find live reference edits (e.g. "poster boy 2hollis edit"). Only when a song, trend or named format is mentioned; otherwise [] ]'},
 "specific": true if the brief already tells you the kind of edit; false if you are choosing for them,
 "burnedInCaptions": true if the frames already show captions/subtitles baked into the footage, else false,
 "assets": [ one entry per IMAGE asset shown: { "id": "a1", "shows": "≤ 10 words: what the image actually shows", "usable": true | false (false if a cookie/consent dialog, pop-up, sale banner or login wall covers a meaningful part of it, or it is an error page, blank, or irrelevant), "best_for": "hero product shot" | "product in use" | "interface capture" | "logo" | "texture" | "skip" } ],
 "form": ${promo ? 'null' : `{
   "title": "a short question, e.g. 'What should this become?'",
   "questions": [
     { "id": "editType", "label": "Kind of edit", "kind": "choice", "recommended": "<your editType>", "options": [ 3-4 of the edit types that make sense for THIS material: { "value": "<edit type id>", "label": "2-3 words", "hint": "≤ 12 words, specific to their footage/brief" } ] },
     { "id": "vibe", "label": "Feel", "kind": "choice", "recommended": "<one value>", "options": [ 4 distinct directions tailored to this material: { "value": "short phrase", "label": "1-3 words", "hint": "≤ 10 words" } ] },
     { "id": "length", "label": "Length", "kind": "choice", "recommended": "15", "options": [ { "value": "10", "label": "10s", "hint": "" }, { "value": "15", "label": "15s", "hint": "" }, { "value": "25", "label": "25s", "hint": "" } ] },
     { "id": "song", "label": "Track", "kind": "text", "placeholder": "Name a song to find edits of it — or leave empty" }
   ]
 }`},
 "say": "1-2 sentences to the creator, first person: what you noticed and what you are going to make"
}`;
  const { data, ms } = await chatJson({ label: 'director.intake', model: MODELS.fast, system: INTAKE_SYSTEM, user, images: sheet ? [sheet] : [], maxTokens: 1700, temperature: promo ? 0.8 : 0.5 });
  const hasVideo = assets.some((a) => a.kind === 'video');
  let editType = EDIT_TYPES[data.editType] ? data.editType : hasVideo ? 'treatments' : 'motion';
  if (promo && !PROMO_TYPES.includes(editType)) editType = 'launch';
  if (!promo && !hasVideo && ['treatments', 'hype', 'talking', 'ugc'].includes(editType)) editType = 'motion';
  return { ...data, editType, format: EDIT_TYPES[editType].format, targetSeconds: clamp(Number(data.targetSeconds) || 15, 6, 40), liveQueries: (data.liveQueries || []).slice(0, 2), ms };
}

const VOICES = ['Jessica', 'Will', 'Brian', 'Charlotte', 'Liam'];
/** The creator's voiceover for a UGC film. Its spoken length sets the length of the film. */
export async function voiceover({ brief, intake: it, research }) {
  const { data } = await chatJson({
    label: 'director.voiceover', model: MODELS.director, maxTokens: 500, temperature: 0.9,
    system: `You write short-form voiceover in the voice of a real person talking to their phone camera: first person, concrete, a little dry, zero ad-speak ("game-changer", "elevate", "seamless" are banned). Never invent prices, numbers, awards, ingredients or features that are not in the brief or the site's own words. 34 to 46 words. The first five words must stop a scroll. End on the product's name.`,
    user: `What is being promoted:\n${brief}\n${research ? `\nIn the brand's own words: "${research.title || ''}" — "${(research.description || '').slice(0, 300)}" — ${(research.headlines || []).slice(0, 5).join(' / ')}` : ''}\nAngle: ${it.subject}. Tone: ${it.tone}. Objective: ${it.objective || 'make them want it'}.\n\nReturn JSON: { "text": "the voiceover, one paragraph, natural spoken punctuation", "voice": one of ${VOICES.map((v) => `"${v}"`).join(' | ')} (Jessica: young, playful woman · Will: friendly young man · Brian: deep calm man · Charlotte: warm clear woman · Liam: energetic man) }`,
  });
  return { text: String(data.text || '').replace(/\s+/g, ' ').trim(), voice: VOICES.includes(data.voice) ? data.voice : 'Jessica' };
}

/** Fold tap-form answers back into the intake + a brief sentence the rest of the crew can read. */
export function applyForm(intakeData, answers = {}) {
  if (answers.surprise) return { intake: intakeData, addendum: '' };
  const out = { ...intakeData }; const bits = [];
  if (answers.editType && EDIT_TYPES[answers.editType]) { out.editType = answers.editType; out.format = EDIT_TYPES[answers.editType].format; bits.push(`Edit type: ${EDIT_TYPES[answers.editType].label}.`); }
  if (answers.vibe) { out.tone = String(answers.vibe); bits.push(`Feel: ${answers.vibe}.`); }
  if (answers.length) { out.targetSeconds = clamp(Number(answers.length) || out.targetSeconds, 6, 40); bits.push(`Length: about ${out.targetSeconds}s.`); }
  if (answers.song && String(answers.song).trim()) {
    out.song = String(answers.song).trim(); bits.push(`Track: ${out.song}.`);
    out.liveQueries = [`${out.song} edit`, `${out.song.split(/\s+/).slice(0, 2).join(' ')} edit`];
    if (out.editType === 'treatments') { out.editType = 'hype'; }
  }
  return { intake: out, addendum: bits.join(' ') };
}

// ---------------------------------------------------------------- reference → slots
/** The reference's timed slots the new film will mirror 1:1, trimmed to the target length. */
export function slotsFromReference(ref, targetSeconds) {
  const a = ref?.analysis;
  if (!a) return [];
  const labelled = a.shots || [];
  const labelAt = (t) => { let best = labelled[0]; for (const s of labelled) if (Math.abs(s.start - t) < Math.abs((best?.start ?? 1e9) - t)) best = s; return best || {}; };
  // continuous-take references are paced by their beats, cut-driven ones by measured cuts
  let base = a.shotCount >= 4 ? a.shotsAll : labelled;
  if (a.shotCount < 4) {
    // one long take has no cut rhythm to copy: give the film five-ish beats of a readable length instead of two long ones
    const beat = clamp(targetSeconds / 5, 2.2, 3.4); const n = Math.max(3, Math.round(targetSeconds / beat));
    base = Array.from({ length: n }, (_, i) => { const l = labelled[Math.min(labelled.length - 1, Math.floor((i / n) * labelled.length))] || {}; return { ...l, i, start: i * beat, dur: beat }; });
  }
  const slots = []; let total = 0;
  for (const s of base) {
    if (total >= targetSeconds - 0.4 && slots.length >= 3) break;
    const l = a.shotCount >= 4 ? labelAt(s.start) : s;
    const dur = clamp(s.dur, 0.4, 6);
    if (a.shotCount < 4 && slots.length >= Math.max(3, Math.round(targetSeconds / dur))) break;
    slots.push({ refIndex: s.i, refStart: round(s.start, 3), dur: round(dur, 3), kind: l.kind || 'unknown', engine: l.engine || 'ffmpeg', also: l.also || [], what: l.what || '', text: l.text || '' });
    total += dur;
  }
  // always land on the reference's payoff: the last slot mirrors its final shot
  const last = labelled[labelled.length - 1];
  if (slots.length > 2 && last && slots[slots.length - 1].refIndex !== last.i) {
    const tail = slots[slots.length - 1];
    slots[slots.length - 1] = { ...tail, refIndex: last.i, refStart: round(last.start, 3), kind: last.kind, engine: last.engine, also: last.also || [], what: last.what, text: last.text, dur: round(clamp(Math.max(tail.dur, Math.min(last.dur, 2.6)), 1.2, 3.2), 3) };
  }
  return slots;
}

/** Hard-limit a slot list to `maxSeconds` (trim the last slot rather than overrun the footage). */
export function fitSlots(slots, maxSeconds) {
  if (!maxSeconds) return slots;
  const out = []; let t = 0;
  for (const s of slots) {
    const room = maxSeconds - t;
    if (room < 0.6) break;
    const dur = Math.min(s.dur, room);
    out.push({ ...s, dur: round(dur, 3) }); t += dur;
  }
  // give leftover time to the final slot so the creator's last words are not cut off mid-sentence
  if (out.length && maxSeconds - t > 0.3 && maxSeconds - t < 2.5) out[out.length - 1].dur = round(out[out.length - 1].dur + (maxSeconds - t), 3);
  return out;
}

/** Move slot edges onto the beat grid of the track (within a tolerance), keeping every slot playable. */
export function snapSlots(slots, beats, tol = 0.2) {
  if (!beats?.beats?.length || !slots.length) return slots;
  let t = 0; const edges = slots.map((s) => (t += s.dur));
  const snapped = edges.map((e, i) => { if (i === edges.length - 1) return e; let best = e, bd = tol; for (const b of beats.beats) { const d = Math.abs(b - e); if (d < bd) { bd = d; best = b; } } return best; });
  const out = []; let prev = 0;
  slots.forEach((s, i) => { const dur = round(snapped[i] - prev, 3); if (dur >= 0.3) { out.push({ ...s, dur }); prev = snapped[i]; } });
  return out.length ? out : slots;
}

// ---------------------------------------------------------------- pitches
const PERSONAS = [
  { id: 'restraint', name: 'Restraint', brief: 'You believe the strongest version removes things. One idea, held with confidence. Negative space, a single accent, timing over tricks.' },
  { id: 'spectacle', name: 'Spectacle', brief: 'You believe short video is won by escalation. Each beat must top the last; the reveal should feel earned and physical.' },
  { id: 'story', name: 'Story', brief: 'You believe people share what makes them feel something about a person or place. Find the human tension in the brief and stage it.' },
];
export async function pitches({ brief, intake: it, ref, slots }) {
  const refText = ref ? `Reference edit to transfer: "${ref.title}" — ${ref.analysis?.layout || ''}. ${ref.analysis?.grammar || ref.essence || ''}\nIts slots: ${slots.map((s, i) => `${i + 1}) ${s.dur}s ${s.kind}${s.text ? ` "${s.text}"` : ''}`).join(' · ')}` : '';
  const ask = async (p) => {
    const { data } = await chatJson({
      label: `pitch.${p.id}`, model: MODELS.fast, maxTokens: 700, temperature: 0.95,
      system: `You are a treatment writer pitching ONE way to tell a story inside a fixed edit. ${p.brief} You never change the reference's structure — you decide what goes in it. Be concrete and visual; no adjectives like "stunning" or "dynamic".`,
      user: `Brief: ${brief?.trim() || '(no text — make something striking from their footage)'}\nSubject: ${it.subject}. Tone: ${it.tone}. Edit type: ${EDIT_TYPES[it.editType].label}. Length ~${it.targetSeconds}s.\n${refText}\n\nReturn JSON: { "name": "2-3 word title for this approach", "logline": "one sentence, ≤ 24 words", "moves": [ exactly 3 concrete choices, each ≤ 14 words: what the hook shows, what the middle does, how it ends ], "styleKit": one of ${Object.keys(STYLE_KITS).join('|')} }`,
    });
    return { id: p.id, persona: p.name, name: data.name || p.name, logline: data.logline || '', moves: (data.moves || []).slice(0, 3), styleKit: STYLE_KITS[data.styleKit] ? data.styleKit : null };
  };
  const settled = await Promise.allSettled(PERSONAS.slice(1).map((p) => ask(p).catch(() => ask(p))));
  for (const s of settled) if (s.status === 'rejected') console.error('[pitch failed]', s.reason?.message);
  return settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
}

// ---------------------------------------------------------------- shot map (LLM-planned: talking / motion / launch)
const PLAN_SYSTEM = `You are the creative director of Cut36. You write the SHOT MAP: the reference's edit, slot for slot, telling a new story. You also choose a pitch and, for every shot, the software that should make it. The film must look designed and intentional — never like a template with words swapped in.

Hard rules:
1. One shot per slot, in order. Never add, remove or retime slots — the durations are the reference's edit and are the point.
2. Mirror what each reference slot DOES (presenter / proof / 3D object / title / end card), not what it is about.
3. Choose the engine the slot needs. If the reference slot is 3D, use "blender". If it is designed 2D, use "motion". If it is real footage or a real still, use "footage". Use "fal" for imagery that must be generated or to put the REAL product in a scene. Do not downgrade a 3D slot to 2D to play safe. Every blender or fal shot must also carry an "alt": a motion-template version used only if that tool is unavailable.
4. Text is short. Titles ≤ 4 words per line. Nothing a viewer cannot read in the slot's duration (≈ 3 words per second). No placeholder copy, no invented facts, prices, numbers or claims beyond the brief and the brand's own words.
5. One style kit for the whole film. The first slot must work with sound off.
6. Use only template ids and prop names from the catalogue. Use only asset ids that exist.
7. At most 2 fal shots with "motion" (generated video is slow and costly); other fal shots are stills with a slow push.
8. Never show a container you cannot fill with something real. No ui-window without a real capture asset, no chart or stat without numbers from the brief or the brand's own words, no tweet-card without real text, no skeleton or placeholder panels. If you have no real proof for a slot, use real imagery or one strong typographic beat.
9. Never cover a speaker's face. A panel over a presenter goes in "rect": "top" with the presenter's base in "rect": "bottom"; "card" panels are only for shots with no face. Prefer footage, fal or blender for panels; 2D proof above a presenter is best done with the "evidence-panel" overlay.
10. Do not caption footage that already has burned-in captions, and never put a title overlay and captions on the same shot.
11. Budget (render time and money are real): at most 3 blender shots and at most 5 fal shots in a film. Spend them where they matter most — usually the hook, the reveal and one proof beat. Slots shorter than 0.7s are flashes: fill them with motion typography or a real still, never blender or fal.
12. Image and video generators cannot spell. A fal prompt must never ask for signage, logos, labels, letters, UI text or any readable words — describe people, places, light and objects only, and put every word on screen with a motion overlay instead.
13. A template can only show what its props describe. Do not label a wireframe sphere "door" — if the idea needs an object the template cannot make, change the idea or pick another engine.
14. When real assets exist, the real thing must be on screen: at least a third of the shots show an actual product image or site capture (as footage, inside a blender phone/cards, in ui-window/evidence-panel, or via fal "image").

17. The brief decides WHAT is promoted; the site only supplies imagery, colours and vocabulary. Ignore anything time-limited or incidental on the site: sales, discount codes, seasonal offers, banners, newsletter prompts, cookie notices, shipping thresholds. Never build a shot around them and never use a capture where they dominate.
15. Every word on screen must be true and specific to this product: its name, a real feature named in the brief, or the brand's own headline words. Never write mood words about your own visuals (colours, "loud", "vibes"), never invent version numbers, prices, counts or slogans, and never use a phrase you could paste onto another brand.
16. The first slot shows the product itself or a striking real image of it, with at most one or two words over it. Never open on an abstract shape, an empty colour field or a lone word on a flat background.

How to use real image assets:
- "footage" with an image asset shows it whole, floating over a blurred fill, with a slow push — honest and clean.
- "fal" with "image": "<asset id>" and NO prompt animates the real product photo as it is (needs "motion").
- "fal" with "image": "<asset id>" AND a "prompt" places the real product in a new scene (the product is preserved; describe only the scene, hands, light, surface). Add "motion" to bring it to life.
- "fal" with "keep": true (and no "image") holds the film's main generated subject locked in pose and position while the world around it changes — use it for a run of escalating worlds.
- blender "phone" takes a phone site capture as "screenImage": "asset:<id>"; blender "cards" takes several as "images".`;

const TYPE_GUIDES = {
  ugc: `FILM TYPE — UGC voiceover. The creator's voiceover (below) plays continuously; each shot is what they are showing while they say that line, so match shot content to the words spoken during that slot. It should feel like a phone camera roll, not an advert: the real product in a hand, on a counter, on a desk, mid-use. Make most shots with fal using "image" (a real product image) plus a scene prompt like "held in a hand by a sunny kitchen window, phone photo, shallow depth, natural light", and give two of them "motion" such as "slight handheld drift, the hand turns the can". When the voice mentions the app or site, show a real site capture inside the blender "phone" template. Set "captions": true on every shot except the last (the words are burned in from the voiceover). No slick 3D titles and no title overlays until the final shot, which is an end-card or logo-sting.`,
  launch: `FILM TYPE — Launch edit. No voiceover: the track drives it and the slot edges are already on its beat. Open on a withheld detail or a hard one-word title, then hit fast: the real product made cinematic (fal with "image" and a bold scene prompt; two of them with "motion"), one or two world-building scenes ("keep": true holds the subject locked while the world escalates), a blender "text3d" for the name or a one-word claim on the biggest beat, kinetic-title words on the short flashes, "flash" transitions on the big hits, and an end-card. Every on-screen phrase ≤ 3 words. Words go OVER imagery as an "overlay" (kinetic-title, line-reveal, treatment-label) on a footage/fal/blender base — a word alone on a flat background is a slide, not an edit, and is allowed only for the end-card. Vary the framing shot to shot: macro detail, the whole object, the object in a place, the object in a hand. It should feel expensive, fast and inevitable.`,
  motion: `FILM TYPE — Motion graphics. No voiceover. Explain or dramatise how the thing works or why it matters through designed shots: line-reveal and kinetic-title statements; question-card beats that the next shot answers; real interface or product stills ("footage" with an image asset, "ui-window" or "evidence-panel" with a real capture, blender "phone" with a real phone capture); "callout-labels" over a real product still naming real parts; blender "wireframe" or "text3d" for structure; an end-card. Use numbers only if they appear in the brief or the brand's own words. One idea per shot; let type, layout and timing carry it.`,
};

const SHOT_SCHEMA = `{
 "pitch": "<id of the pitch you chose>", "pitchReason": "≤ 22 words: why this one serves the brief",
 "styleKit": "<style kit id>",
 "palette": null | { "bg": "#rrggbb", "fg": "#rrggbb", "accent": "#rrggbb" }   (override the kit's colours with the brand's — keep strong contrast between bg and fg),
 "music": { "prompt": "instrumental music description for a generator, ≤ 20 words", "needed": true|false },
 "note": "one sentence to the creator about the plan",
 "shots": [ {
   "slot": 1, "beat": "hook|setup|proof|turn|reveal|payoff|end-card", "label": "2-4 words", "why": "≤ 16 words: what this shot does for the viewer",
   "transition": "cut" | "flash" | "fade",
   "base": one of
      { "engine": "footage", "asset": "<video or image asset id>", "zoom": "none|push|punch", "look": null | "<look id>", "rect": "full" | "bottom" }
      { "engine": "motion", "template": "<id>", "props": { … } }
      { "engine": "blender", "template": "<id>", "props": { … }, "alt": { "template": "<motion id>", "props": { … } } }
      { "engine": "fal", "image": null | "<image asset id>", "prompt": null | "scene description: setting, light, lens, mood — no words or logos", "keep": false | true, "motion": null | "camera/subject motion, ≤ 14 words", "alt": { "template": "<motion id>", "props": { … } } },
   "panel": null | same shapes as base plus "rect": "top" | "card"   (a second visual in a region),
   "overlay": null | { "template": "<alpha-capable motion id>", "props": { … } },
   "captions": true | false   (burn word-synced captions from the speech / voiceover)
 } ]
}`;

export async function planShots({ brief, intake: it, ref, slots, pitchList, assets, transcript, cat, revisionNote, research = null, voice = null }) {
  const visual = assets.filter((a) => a.role !== 'voiceover');
  const assetLines = visual.length ? visual.map((a) => `- ${a.id}: ${a.kind}${a.width ? ` ${a.width}x${a.height}` : ''}${a.duration ? ` ${a.duration.toFixed(1)}s` : ''} — ${a.role || a.name}${a.note ? `: ${a.note}` : ''}`).join('\n') : '(none — everything must be designed or generated)';
  let t = 0;
  const slotLines = slots.map((s, i) => {
    const from = t; t += s.dur;
    const said = voice?.words?.length ? voice.words.filter((w) => w.start < t && w.end > from).map((w) => w.text).join(' ') : '';
    return `slot ${i + 1} — ${from.toFixed(2)}–${t.toFixed(2)}s (${s.dur.toFixed(2)}s) — reference shows: ${s.kind}${s.what ? ` | ${s.what}` : ''}${s.text ? ` | text: "${s.text}"` : ''} | made with: ${s.engine}${s.also?.length ? ' + ' + s.also.join(', ') : ''}${said ? `\n      voiceover during this slot: "${said}"` : ''}`;
  }).join('\n');
  const user = `BRIEF: ${brief?.trim() || '(no text)'}
Subject: ${it.subject}. Tone: ${it.tone}.${it.objective ? ` Objective: ${it.objective}.` : ''}
${TYPE_GUIDES[it.editType] || `Edit type: ${EDIT_TYPES[it.editType].label}.`}
${voice?.text ? `\nVOICEOVER (spoken by a creator, already recorded): "${voice.text}"\n` : ''}${transcript ? `Creator's speech (the footage audio plays continuously under the film): "${transcript.slice(0, 900)}"\n` : ''}${research ? `\nTHE BRAND, IN ITS OWN WORDS: "${research.title || ''}" — ${(research.description || '').slice(0, 280)}${research.headlines?.length ? `\nHeadlines on the site: ${research.headlines.slice(0, 6).map((h) => `"${h}"`).join(' / ')}` : ''}${research.products?.length ? `\nReal product names from its store: ${research.products.slice(0, 8).join(', ')}` : ''}${research.palette ? `\nColours read from the site: background ${research.palette.bg}, text ${research.palette.fg}${research.palette.accent ? `, accent ${research.palette.accent}` : ''} — use them for "palette" if they make a strong film; otherwise keep the kit.` : ''}\n` : ''}
ASSETS (use "asset:<id>" as a prop value to place an image in a template, e.g. "screenImage": "asset:a3"):
${assetLines}

REFERENCE: "${ref.title}" by @${ref.creator}${ref.analysis?.format?.name ? ` — format: ${ref.analysis.format.name}` : ''}
Construction: ${ref.analysis?.layout || ''}. ${ref.analysis?.grammar || ''}
Worth copying: ${(ref.analysis?.transferable || []).join(' / ')}
${ref.audienceNotes?.length ? `What its viewers reacted to: ${ref.audienceNotes.map((n) => `${n.about}: ${n.editNote} ("${n.evidence}")`).join(' / ')}\n` : ''}
SLOTS (fixed):
${slotLines}

PITCHES:
${pitchList.map((p) => `- ${p.id} "${p.name}": ${p.logline} Moves: ${p.moves.join(' / ')}`).join('\n')}

${catalogText(cat)}
${revisionNote ? `\nNOTE: ${revisionNote}\n` : ''}
Return JSON exactly in this shape:
${SHOT_SCHEMA}`;
  if (slots.length <= 6) {
    const { data, ms } = await chatJson({ label: 'director.shot_map', model: MODELS.director, system: PLAN_SYSTEM, user, maxTokens: 6000, temperature: 0.75 });
    return { plan: data, ms };
  }
  // Long shot maps are the slowest step of a run. Decide the whole film in a short outline first,
  // then write the detailed shots as two halves in parallel against that shared outline.
  const t0 = Date.now();
  const { data: outline } = await chatJson({ label: 'director.outline', model: MODELS.director, system: PLAN_SYSTEM, maxTokens: 1800, temperature: 0.75,
    user: user.replace(/Return JSON exactly in this shape:[\s\S]*$/, `Return an OUTLINE only, as JSON: { "pitch": "<pitch id>", "pitchReason": "≤ 22 words", "styleKit": "<id>", "palette": null | { "bg", "fg", "accent" }, "music": { "prompt": "…", "needed": true|false }, "note": "one sentence to the creator about the plan", "outline": [ one entry per slot: { "slot": n, "beat": "…", "label": "2-4 words", "engine": "footage|motion|blender|fal", "idea": "≤ 20 words: exactly what is on screen (which asset id if any) and any on-screen words" } ] }`) });
  const mid = Math.ceil(slots.length / 2);
  const half = (from, to) => chatJson({ label: `director.shots_${from}-${to}`, model: MODELS.director, system: PLAN_SYSTEM, maxTokens: 4200, temperature: 0.6,
    user: `${user}\n\nThe film is already decided. Style kit: ${outline.styleKit}. Agreed outline for ALL slots:\n${(outline.outline || []).map((o) => `slot ${o.slot} [${o.beat}] ${o.engine} — "${o.label}": ${o.idea}`).join('\n')}\n\nWrite the detailed shots for slots ${from}–${to} ONLY, following the outline exactly (same engine, same idea). Return JSON: { "shots": [ … ] } using the shot shape above.` });
  const [a1, b1] = await Promise.all([half(1, mid), half(mid + 1, slots.length)]);
  const shots = [...(a1.data.shots || []), ...(b1.data.shots || [])];
  return { plan: { pitch: outline.pitch, pitchReason: outline.pitchReason, styleKit: outline.styleKit, palette: outline.palette, music: outline.music, note: outline.note, shots }, ms: Date.now() - t0 };
}

// ---------------------------------------------------------------- creative params for code-planned types
export async function creativeParams({ brief, intake: it, ref, pitchList, cat, count }) {
  const { data, ms } = await chatJson({
    label: 'director.creative_params', model: MODELS.fast, maxTokens: 900, temperature: 0.8,
    system: 'You are the creative director of Cut36 choosing between pitches and setting the creative parameters for a footage edit. Be decisive. Short, punchy, lower-ego copy; nothing generic.',
    user: `Brief: ${brief?.trim() || '(no text — footage only)'}\nSubject: ${it.subject}. Tone: ${it.tone}. Edit type: ${EDIT_TYPES[it.editType].label}.\nReference: "${ref?.title}" — ${ref?.analysis?.grammar?.slice(0, 300) || ''}\nPitches:\n${pitchList.map((p) => `- ${p.id} "${p.name}": ${p.logline}`).join('\n')}\nLooks available: ${cat.looks.map((l) => `${l.id} ("${l.label}")`).join(', ')}\nStyle kits: ${cat.styles.map((s) => s.id).join(', ')}\n\nReturn JSON: { "pitch": "<id>", "pitchReason": "≤ 22 words", "styleKit": "<id>", "hook": [ 1-2 title lines, ≤ 3 words each ], "emphasis": "one word from the hook", "looks": [ ${count} entries { "id": "<look id>", "label": "evocative 1-2 word on-screen name" } ordered from most recognisable to most extreme — all different ], "gridTitle": "≤ 3 words for the final grid", "endLine": "≤ 4 words", "musicPrompt": "instrumental music for a generator, ≤ 18 words", "note": "one sentence to the creator about the plan" }`,
  });
  return { params: data, ms };
}

// ---------------------------------------------------------------- code planners
const pickLooks = async (wanted, cat, n) => {
  const known = new Map(cat.looks.map((l) => [l.id, l]));
  const out = []; const seen = new Set();
  for (const w of wanted || []) if (known.has(w.id) && !seen.has(w.id)) { seen.add(w.id); out.push({ id: w.id, label: w.label || known.get(w.id).label }); }
  for (const id of [...(await defaultTreatmentOrder()), ...known.keys()]) { if (out.length >= n) break; if (!seen.has(id) && known.has(id)) { seen.add(id); out.push({ id, label: known.get(id).label }); } }
  return out.slice(0, n);
};
const has = (cat, id) => cat.motion.some((t) => t.id === id);

/** Treatments: the creator's clip through N named looks, one per beat, then a grid of all of them. */
export async function planTreatments({ it, asset, params, cat, beats, hasMusic }) {
  const target = it.targetSeconds;
  const hookDur = 1.5, gridDur = 2.8;
  // 6 or 9 looks so the closing grid is a full 3-wide block with no ragged last row
  const n = (target - hookDur - gridDur) / 9 >= 0.95 ? 9 : 6;
  const looks = await pickLooks(params.looks, cat, n);
  let per = clamp((target - hookDur - gridDur) / looks.length, 0.9, 2.0);
  if (beats?.bpm) { const beat = 60 / beats.bpm; per = clamp(Math.max(1, Math.round(per / beat)) * beat, 0.8, 2.2); }
  const shots = []; let src = Math.min(0.3, Math.max(0, asset.duration - 1));
  const advance = (d) => { const s = src; src += d; if (asset.duration && src > asset.duration - 0.2) src = 0.2; return s; };
  const foot = (extra) => ({ engine: 'footage', role: 'base', asset: asset.id, audio: !hasMusic, ...extra });
  shots.push({ beat: 'hook', label: 'Untreated original', why: 'Show the plain clip first so every look reads as a change.', dur: hookDur, transition: 'cut',
    layers: [foot({ in: advance(hookDur), zoom: [1, 1.06] }), ...(has(cat, 'kinetic-title') && params.hook?.length ? [{ engine: 'motion', role: 'overlay', template: 'kinetic-title', alpha: true, props: { lines: [String(params.hook[0]).split(/\s+/).slice(0, 3).join(' ')], emphasis: params.emphasis || '', align: 'center', exit: true } }] : [])] });
  looks.forEach((l, i) => {
    shots.push({ beat: i === looks.length - 1 ? 'turn' : 'proof', label: l.label, why: `Same framing, new material: ${l.label}.`, dur: round(per, 3), transition: i === 0 ? 'flash' : 'cut',
      layers: [foot({ in: advance(per), look: l.id, zoom: i % 2 ? [1.08, 1.0] : null }), ...(has(cat, 'treatment-label') ? [{ engine: 'motion', role: 'overlay', template: 'treatment-label', alpha: true, props: { title: l.label, index: i + 1, total: looks.length } }] : [])] });
  });
  const cols = 3;
  const cells = gridRects(looks.length, cols, { area: looks.length > 6 ? [0.05, 0.185, 0.9, 0.585] : [0.05, 0.24, 0.9, 0.47], gap: 0.01 });
  const gridIn = Math.max(0, Math.min(asset.duration - gridDur - 0.1, 0.3));
  const titleLayer = has(cat, 'grid-title') ? { engine: 'motion', role: 'overlay', template: 'grid-title', alpha: true, props: { title: params.gridTitle || `${looks.length} looks`, sub: params.endLine || 'one clip', top: looks.length > 6 ? 0.115 : 0.15, bottom: looks.length > 6 ? 0.785 : 0.73 } }
    : has(cat, 'grid-labels') ? { engine: 'motion', role: 'overlay', template: 'grid-labels', alpha: true, props: { cols, rows: Math.ceil(looks.length / cols), labels: looks.map((l) => l.label), title: params.gridTitle || `${looks.length} looks` } }
    : has(cat, 'question-card') ? { engine: 'motion', role: 'overlay', template: 'question-card', alpha: true, props: { question: params.gridTitle || `${looks.length} looks`, answer: params.endLine || '', position: 'top' } } : null;
  shots.push({ beat: 'payoff', label: 'All looks, one grid', why: 'Collect every variant so they can be compared at a glance.', dur: gridDur, transition: 'flash', fadeOut: true,
    layers: [{ engine: 'color', role: 'bg', color: STYLE_KITS[params.styleKit]?.palette.bg || '#0a0a0a' }, ...looks.map((l, i) => ({ engine: 'footage', role: 'cell', asset: asset.id, in: gridIn, look: l.id, rect: cells[i], radius: 10, audio: false })), ...(titleLayer ? [titleLayer] : [])] });
  return { styleKit: STYLE_KITS[params.styleKit] ? params.styleKit : 'pop', shots, music: { prompt: params.musicPrompt || 'minimal electronic pulse, confident, mid-tempo', needed: !hasMusic }, note: params.note };
}

/** Hype: the reference's cut rhythm (or the beat grid) driven hard — velocity, punches, flashes, accent looks. */
export async function planHype({ it, asset, slots, params, cat, beats, hasMusic }) {
  const target = it.targetSeconds;
  let durs = slots.map((s) => s.dur);
  if (beats?.bpm && (!durs.length || durs.length < 5)) {
    const b = 60 / beats.bpm; const pattern = [2, 2, 1, 1, 1, 1, 2, 0.5, 0.5, 0.5, 0.5, 1, 1, 2, 1, 1, 0.5, 0.5, 1, 4];
    durs = []; let t = 0; for (let i = 0; t < target; i++) { const d = pattern[i % pattern.length] * b; durs.push(d); t += d; }
  }
  if (!durs.length) durs = Array.from({ length: Math.round(target / 0.9) }, (_, i) => (i % 4 === 3 ? 1.4 : 0.8));
  // quantise slot edges to the beat grid when a track is driving
  if (beats?.beats?.length) { let t = 0; const edges = durs.map((d) => (t += d)); const snapped = edges.map((e) => { let best = e; let bd = 0.18; for (const x of beats.beats) { const dd = Math.abs(x - e); if (dd < bd) { bd = dd; best = x; } } return best; }); durs = snapped.map((e, i) => round(e - (i ? snapped[i - 1] : 0), 3)).filter((d) => d > 0.2); }
  const total = durs.reduce((a, b) => a + b, 0); if (total > target + 1) { let t = 0; durs = durs.filter((d) => (t += d) <= target + 0.5); }
  const accents = (await pickLooks(params.looks, cat, 4)).map((l) => l.id);
  const speeds = [1, 0.6, 1.5, 1, 0.5, 1.8, 1, 1.25];
  const D = Math.max(1, asset.duration || 6);
  const shots = durs.map((dur, i) => {
    const speed = dur < 0.6 ? 1.6 : speeds[i % speeds.length];
    const span = dur * speed;
    const inAt = round(((i * 0.618034 * D) % Math.max(0.2, D - span - 0.2)), 3);
    const downbeat = i % 4 === 0;
    const last = i === durs.length - 1;
    const layers = [{ engine: 'footage', role: 'base', asset: asset.id, in: inAt, speed, audio: !hasMusic, look: !last && i > 1 && i % 3 === 2 ? accents[(i / 3) % accents.length | 0] : null, zoom: downbeat ? [1.2, 1.0] : dur > 1.2 ? [1.0, 1.08] : null }];
    if (i === 0 && has(cat, 'kinetic-title') && params.hook?.length) layers.push({ engine: 'motion', role: 'overlay', template: 'kinetic-title', alpha: true, props: { lines: params.hook.slice(0, 2), emphasis: params.emphasis || '', align: 'center', exit: true } });
    if (last && has(cat, 'kinetic-title') && params.endLine) layers.push({ engine: 'motion', role: 'overlay', template: 'kinetic-title', alpha: true, props: { lines: [params.endLine], align: 'center', exit: false } });
    return { beat: i === 0 ? 'hook' : last ? 'payoff' : downbeat ? 'turn' : 'proof', label: i === 0 ? 'Cold open' : last ? 'Last hit' : speed < 1 ? 'Slow-mo hold' : speed > 1.3 ? 'Speed ramp' : 'Cut on beat', why: downbeat ? 'Punch-in lands on the downbeat.' : speed !== 1 ? 'Velocity change keeps the rhythm physical.' : 'Holds the groove between accents.', dur: round(dur, 3), transition: downbeat && i > 0 ? 'flash' : 'cut', fadeOut: last, layers };
  });
  return { styleKit: STYLE_KITS[params.styleKit] ? params.styleKit : 'acid', shots, music: { prompt: params.musicPrompt || 'hard-hitting electronic, driving 140 bpm, bass forward', needed: !hasMusic }, note: params.note };
}

// ---------------------------------------------------------------- LLM plan → internal shots
const ZOOMS = { none: null, push: [1.0, 1.1], punch: [1.22, 1.0] };
function resolveProps(props, assets) {
  const walk = (v) => {
    if (typeof v === 'string') { const m = v.match(/^asset:(\w+)$/); if (m) { const a = assets.find((x) => x.id === m[1]); return a ? a.path : ''; } return v; }
    if (Array.isArray(v)) return v.map(walk).filter((x) => x !== '');
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(props || {});
}
const luma = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
/** A brand palette is only used if it stays legible; otherwise the kit's colours stand. */
function styleFrom(plan) {
  const kit = STYLE_KITS[plan.styleKit] ? plan.styleKit : 'noir';
  const p = plan.palette;
  const lb = luma(p?.bg), lf = luma(p?.fg);
  if (lb == null || lf == null || Math.abs(lb - lf) < 0.5) return kit;
  const la = luma(p.accent);
  const accent = la != null && Math.abs(la - lb) > 0.22 ? p.accent : STYLE_KITS[kit].palette.accent;
  const dark = lb < 0.5;
  return { id: kit, palette: { bg: p.bg, fg: p.fg, accent, muted: dark ? '#9a9a9a' : '#6a6a6a', panel: dark ? '#1a1a1a' : '#ecebe6' } };
}

/**
 * Validate the director's JSON against the catalogue and turn it into renderable layer stacks.
 * voice: { asset, words, kind: 'video' | 'audio', start } — the continuous speech under the film, if any.
 */
export function materializePlan({ plan, slots, assets, words, cat, speechStart = 0, voice = null }) {
  const motionIds = new Set(cat.motion.map((t) => t.id));
  const blenderIds = new Set(cat.blender.map((t) => t.id));
  const lookIds = new Set(cat.looks.map((l) => l.id));
  const video = assets.find((a) => a.kind === 'video');
  const media = (id) => assets.find((x) => x.id === id && (x.kind === 'video' || x.kind === 'image'));
  if (!voice && video && words?.length) voice = { asset: video.id, kind: 'video', words, start: speechStart };
  const safeAlt = (alt, label) => (alt && motionIds.has(alt.template) ? { template: alt.template, props: resolveProps(alt.props, assets) } : { template: motionIds.has('line-reveal') ? 'line-reveal' : 'kinetic-title', props: { lines: [String(label || '').slice(0, 24) || '—'] } });
  const visual = (spec, role, label) => {
    if (!spec || !spec.engine) return null;
    if (spec.engine === 'footage') { const a = media(spec.asset) || video; if (!a) return null; return { engine: 'footage', role, asset: a.id, zoom: ZOOMS[spec.zoom] ?? null, look: lookIds.has(spec.look) ? spec.look : null, rect: spec.rect || 'full' }; }
    if (spec.engine === 'motion') { if (!motionIds.has(spec.template)) return null; return { engine: 'motion', role, template: spec.template, props: resolveProps(spec.props, assets), rect: spec.rect }; }
    if (spec.engine === 'blender') { if (!blenderIds.has(spec.template)) return { engine: 'motion', role, ...safeAlt(spec.alt, label), rect: spec.rect }; return { engine: 'blender', role, template: spec.template, props: resolveProps(spec.props, assets), alt: safeAlt(spec.alt, label), rect: spec.rect }; }
    if (spec.engine === 'fal') {
      const img = assets.find((x) => x.id === spec.image && x.kind === 'image');
      const prompt = spec.prompt ? String(spec.prompt).slice(0, 600) : null;
      if (!img && !prompt) return { engine: 'motion', role, ...safeAlt(spec.alt, label), rect: spec.rect };
      // an untouched real image only needs fal when it is being animated; otherwise show it directly
      if (img && !prompt && !spec.motion) return { engine: 'footage', role, asset: img.id, zoom: [1.0, 1.08], rect: spec.rect || 'full' };
      return { engine: 'fal', role, image: img ? img.id : null, prompt, keep: !!spec.keep && !img, motion: spec.motion || null, alt: safeAlt(spec.alt, label), rect: spec.rect };
    }
    return null;
  };
  // enforce the tool budget: keep specialised engines for the longest slots, flashes fall back to their 2D alternative
  const BUDGET = { blender: 3, fal: 5 };
  const planShot = (i) => (plan.shots || []).find((x) => Number(x.slot) === i + 1) || (plan.shots || [])[i] || {};
  for (const eng of ['blender', 'fal']) {
    const users = slots.map((slot, i) => ({ i, dur: slot.dur, s: planShot(i) })).filter((u) => u.s.base?.engine === eng);
    const keep = new Set(users.filter((u) => u.dur >= 0.7).sort((a, b) => b.dur - a.dur).slice(0, BUDGET[eng]).map((u) => u.i));
    for (const u of users) if (!keep.has(u.i)) {
      const alt = u.s.base.alt; const img = eng === 'fal' ? assets.find((x) => x.id === u.s.base.image && x.kind === 'image') : null;
      u.s.base = img ? { engine: 'footage', asset: img.id, zoom: 'push' } : { engine: 'motion', template: motionIds.has(alt?.template) ? alt.template : 'kinetic-title', props: alt?.props || { lines: [String(u.s.label || '').slice(0, 20) || '—'], align: 'center' } };
    }
  }
  let srcT = voice?.start || 0; let videoGens = 0;
  const shots = slots.map((slot, i) => {
    const s = planShot(i);
    const last = i === slots.length - 1;
    const layers = [];
    let base = visual(s.base, 'base', s.label);
    if (base?.engine === 'fal' && base.motion) { if (videoGens >= 2 || slot.dur < 1.0) { base.motion = null; if (base.image && !base.prompt) base = { engine: 'footage', role: 'base', asset: base.image, zoom: [1.0, 1.08], rect: base.rect || 'full' }; } else videoGens++; }
    if (!base) base = video ? { engine: 'footage', role: 'base', asset: video.id, rect: 'full' } : { engine: 'motion', role: 'base', template: 'kinetic-title', props: { lines: [String(s.label || 'Cut36')] } };
    const srcIn = srcT;
    const baseIsVoiceFootage = voice?.kind === 'video' && base.engine === 'footage' && base.asset === voice.asset;
    if (base.engine === 'footage') { const a = assets.find((x) => x.id === base.asset); if (a?.kind === 'video') { base.in = baseIsVoiceFootage ? srcIn : Math.min(Math.max(0, (a.duration || 1) - slot.dur - 0.1), (i * 0.618 * (a.duration || 1)) % Math.max(0.1, (a.duration || 1) - slot.dur)); base.audio = baseIsVoiceFootage; } }
    // the speech keeps running under cutaways
    if (voice && !baseIsVoiceFootage) layers.push(voice.kind === 'audio' ? { engine: 'voice', role: 'voice', asset: voice.asset, in: srcIn } : { engine: 'footage', role: 'voice', asset: voice.asset, in: srcIn, audio: true, rect: 'full', hidden: true });
    if (base.engine === 'footage' && base.rect === 'bottom') layers.push({ engine: 'color', role: 'bg', color: '#0b0b0b' });
    layers.push(base);
    const panel = visual(s.panel, 'panel', s.label);
    if (panel) { if (!panel.rect) panel.rect = 'top'; if (panel.engine === 'footage') { panel.in = srcIn; panel.audio = false; } if (panel.rect === 'card') panel.radius = 28; layers.push(panel); }
    const wantsCaptions = voice?.words?.length && motionIds.has('captions') && (voice.kind === 'audio' ? s.captions !== false && !(last && base.engine === 'motion') : !!s.captions);
    if (s.overlay && motionIds.has(s.overlay.template) && !wantsCaptions) layers.push({ engine: 'motion', role: 'overlay', template: s.overlay.template, alpha: true, props: resolveProps(s.overlay.props, assets) });
    if (wantsCaptions) {
      const w = voice.words.filter((x) => x.end > srcIn && x.start < srcIn + slot.dur).map((x) => ({ text: x.text, start: round(Math.max(0, x.start - srcIn), 3), end: round(Math.min(slot.dur, x.end - srcIn), 3) }));
      if (w.length) layers.push({ engine: 'motion', role: 'captions', template: 'captions', alpha: true, props: { words: w, variant: 'pop', position: base.rect === 'bottom' || panel ? 'center' : 'lower' } });
    }
    if (voice) srcT += slot.dur;
    return { beat: s.beat || (i === 0 ? 'hook' : last ? 'payoff' : 'proof'), label: String(s.label || slot.what || `Shot ${i + 1}`).slice(0, 40), why: String(s.why || '').slice(0, 140), dur: slot.dur, transition: ['cut', 'flash', 'fade'].includes(s.transition) ? s.transition : 'cut', fadeOut: last, layers };
  });
  return { styleKit: styleFrom(plan), shots, music: { prompt: plan.music?.prompt || 'understated electronic pulse', needed: plan.music?.needed !== false }, note: plan.note || '', pitch: plan.pitch, pitchReason: plan.pitchReason };
}

/**
 * Edit-energy pass for launch films. The shot map says what is on screen; this makes it cut like an edit:
 * landings on the strong beats, glitch hits on flashes, alternating camera moves, generated clips ramped to fit.
 */
export function energize(shots, { beats } = {}) {
  const beatLen = beats?.bpm ? 60 / beats.bpm : 0.6;
  let t = 0; let lastStrong = -9;
  shots.forEach((s, i) => {
    const start = t; t += s.dur;
    const base = s.layers.find((l) => l.role === 'base');
    const last = i === shots.length - 1;
    // which cuts are "hits": the bar line when we know the beat, otherwise after any long hold
    const onBar = beats?.beats?.length ? beats.beats.some((b, k) => k % 4 === 0 && Math.abs(b - start) < 0.09) : false;
    const afterHold = i > 0 && shots[i - 1].dur >= 1.5;
    if (i === 0) s.transition = 'cut';
    else if (last) s.transition = 'flash';
    else if (s.dur < 0.75) s.transition = 'glitch';
    else if ((onBar || afterHold) && start - lastStrong > beatLen * 2) { s.transition = 'punch'; lastStrong = start; }
    else if (s.transition === 'fade') s.transition = 'cut';
    else if (s.transition === 'cut' && i % 3 === 2) s.transition = 'whip';
    if (!base) return;
    // camera: alternate a slow push with a settling pull so consecutive stills never move the same way
    if ((base.engine === 'footage' || base.engine === 'fal') && !base.motion) base.zoom = s.dur < 0.9 ? [1.16, 1.06] : i % 2 ? [1.14, 1.0] : [1.0, 1.13];
    // a 5-second generated clip squeezed into a short slot plays its move faster rather than showing its first frames
    if (base.engine === 'fal' && base.motion) base.speed = s.dur < 1.3 ? 2.2 : s.dur < 2.2 ? 1.6 : 1.15;
  });
  return shots;
}

/** Which connectors a set of shots needs, with the shots and the director's reason for each. */
export function connectorsNeeded(shots) {
  const need = {};
  const add = (id, shot, reason) => { (need[id] ||= { shots: [], reasons: new Set() }); if (!need[id].shots.includes(shot.id)) need[id].shots.push(shot.id); need[id].reasons.add(reason); };
  for (const s of shots) for (const l of s.layers) {
    if (l.engine === 'blender') add('blender', s, `${s.label}: ${l.template} in 3D`);
    if (l.engine === 'motion') add('motion', s, l.role === 'captions' ? 'word-synced captions' : l.scene ? `authored scene ${l.scene}` : `${String(l.template || 'motion graphics').replace(/-/g, ' ')}`);
    if (l.engine === 'fal') add('fal', s, `${s.label}: ${l.image ? 'the real product ' + (l.prompt ? 'placed in a scene' : 'animated') : 'generated ' + (l.motion ? 'footage' : 'image')}`);
  }
  return Object.fromEntries(Object.entries(need).map(([k, v]) => [k, { shots: v.shots, reasons: [...v.reasons] }]));
}

/** Creator declined a connector: swap each affected layer for its declared fallback. */
export function applyFallbacks(shots, declined) {
  for (const s of shots) {
    s.layers = s.layers.flatMap((l) => {
      if (l.engine === 'blender' && declined.includes('blender')) return [{ engine: 'motion', role: l.role, template: l.alt.template, props: l.alt.props, rect: l.rect, fellBackFrom: 'blender' }];
      if (l.engine === 'fal' && declined.includes('fal')) return [{ engine: 'motion', role: l.role, template: l.alt.template, props: l.alt.props, rect: l.rect, fellBackFrom: 'fal' }];
      if (l.engine === 'motion' && declined.includes('motion')) return l.role === 'base' ? [{ engine: 'color', role: 'base', color: '#0b0b0b' }] : [];
      if (l.engine === 'motion' && l.scene && !l.custom && l.alt) return [{ engine: 'motion', role: l.role, template: l.alt.template, props: l.alt.props }];
      return [l];
    });
    if (declined.includes('motion')) for (const l of s.layers) if (l.alt) delete l.alt;
  }
  return shots;
}

// ---------------------------------------------------------------- revisions (creator-directed and critic-directed)
const REVISE_SYSTEM = `You are the creative director of Cut36 revising an existing cut. Words on screen must stay true to the product (its name, real features, the brand's own words) — never invent numbers or slogans. To change the words of a shot whose base is a motion template, use "baseProps". The creator (or your critic) points at part of the film and says what should change. Change as little as possible: patch only the shots in range, keep durations unless asked, keep the style kit. If they ask for a "look", use a look id on footage. If they ask for better motion graphics, change the overlay/base template or its props with more intent, not more elements. If a 3D treatment would genuinely serve the request, use blender (with an alt).`;

export async function planRevision({ instruction, range, shots, assets, cat, brief, styleKit, source = 'creator' }) {
  const inRange = shots.filter((s) => !range || (s.start < range[1] - 0.02 && s.start + s.dur > range[0] + 0.02));
  const describe = (s) => `${s.id} [${s.start.toFixed(2)}–${(s.start + s.dur).toFixed(2)}s] "${s.label}" (${s.beat}): ` + s.layers.filter((l) => !l.hidden && l.role !== 'bg').map((l) => `${l.role}=${l.engine}${l.template ? ':' + l.template : ''}${l.look ? ' look=' + l.look : ''}${l.props ? ' props=' + JSON.stringify(l.props).slice(0, 220) : ''}${l.prompt ? ' prompt="' + l.prompt.slice(0, 80) + '"' : ''}`).join(' | ');
  const user = `Film brief: ${brief?.trim() || '(footage only)'} · style kit: ${styleKit}
${source === 'critic' ? "Critic's note" : "Creator's request"}${range ? ` for ${range[0].toFixed(2)}–${range[1].toFixed(2)}s` : ''}: "${instruction}"

Shots in scope:
${inRange.map(describe).join('\n')}

Assets: ${assets.map((a) => `${a.id} (${a.kind})`).join(', ') || 'none'}

${catalogText(cat)}

Return JSON: { "say": "one sentence to the creator: what you are changing and why", "changes": [ { "shot": "<shot id>", "label": optional new 2-4 word label, "dur": optional new seconds, "transition": optional "cut|flash|fade",
  "look": optional look id or null (footage base), "zoom": optional "none|push|punch", "speed": optional number 0.4-2,
  "base": optional replacement base (same shapes as a plan: footage|motion|blender|fal),
  "panel": optional replacement panel or null to remove, "overlay": optional { "template", "props" } or null to remove,
  "baseProps": optional object merged into the base layer's props (use this to change the words or settings of a motion/blender base), "basePrompt": optional new scene prompt for a fal base, "panelProps": optional object merged into the panel's props,
  "overlayProps": optional object merged into the existing overlay props, "captions": optional false to remove captions, "captionProps": optional object merged into caption props } ] }
Only include fields you are changing. Only shots listed above.`;
  const { data, ms } = await chatJson({ label: source === 'critic' ? 'director.revise_from_critique' : 'director.revise', model: MODELS.director, system: REVISE_SYSTEM, user, maxTokens: 2500, temperature: 0.6 });
  return { say: data.say || '', changes: data.changes || [], ms };
}

/** Apply revision patches to internal shots. Returns ids of shots that changed. */
export function applyChanges(shots, changes, { assets, cat }) {
  const motionIds = new Set(cat.motion.map((t) => t.id)); const blenderIds = new Set(cat.blender.map((t) => t.id)); const lookIds = new Set(cat.looks.map((l) => l.id));
  const video = assets.find((a) => a.kind === 'video');
  const changed = [];
  const mk = (spec, role, label) => {
    if (!spec?.engine) return null;
    const alt = spec.alt && motionIds.has(spec.alt.template) ? { template: spec.alt.template, props: resolveProps(spec.alt.props, assets) } : { template: 'kinetic-title', props: { lines: [String(label || '').slice(0, 24) || '—'] } };
    if (spec.engine === 'footage') { const a = assets.find((x) => x.id === spec.asset && x.kind === 'video') || video; return a ? { engine: 'footage', role, asset: a.id, zoom: ZOOMS[spec.zoom] ?? null, look: lookIds.has(spec.look) ? spec.look : null, rect: spec.rect || 'full' } : null; }
    if (spec.engine === 'motion') return motionIds.has(spec.template) ? { engine: 'motion', role, template: spec.template, props: resolveProps(spec.props, assets), rect: spec.rect } : null;
    if (spec.engine === 'blender') return blenderIds.has(spec.template) ? { engine: 'blender', role, template: spec.template, props: resolveProps(spec.props, assets), alt, rect: spec.rect } : { engine: 'motion', role, ...alt };
    if (spec.engine === 'fal') return { engine: 'fal', role, prompt: String(spec.prompt || '').slice(0, 600), motion: spec.motion || null, alt, rect: spec.rect };
    return null;
  };
  for (const c of changes) {
    const s = shots.find((x) => x.id === c.shot); if (!s) continue;
    const base = s.layers.find((l) => l.role === 'base');
    if (c.label) s.label = String(c.label).slice(0, 40);
    if (typeof c.dur === 'number' && c.dur > 0.3) s.dur = round(clamp(c.dur, 0.4, 8), 3);
    if (c.transition) s.transition = c.transition;
    if ('look' in c && base?.engine === 'footage') base.look = lookIds.has(c.look) ? c.look : null;
    if (c.zoom && base?.engine === 'footage') base.zoom = ZOOMS[c.zoom] ?? null;
    if (typeof c.speed === 'number' && base?.engine === 'footage') base.speed = clamp(c.speed, 0.3, 3);
    if (c.base) { const nb = mk(c.base, 'base', s.label); if (nb) { if (nb.engine === 'footage') { nb.in = base?.in ?? 0; nb.audio = base?.audio ?? true; } s.layers = s.layers.map((l) => (l.role === 'base' ? nb : l)); } }
    if ('panel' in c) { s.layers = s.layers.filter((l) => l.role !== 'panel'); const np = mk(c.panel, 'panel', s.label); if (np) { np.rect ||= 'top'; if (np.engine === 'footage') { np.in = base?.in ?? 0; np.audio = false; } const at = s.layers.findIndex((l) => l.role === 'base'); s.layers.splice(at + 1, 0, np); } }
    if ('overlay' in c) { s.layers = s.layers.filter((l) => l.role !== 'overlay'); if (c.overlay && motionIds.has(c.overlay.template)) s.layers.push({ engine: 'motion', role: 'overlay', template: c.overlay.template, alpha: true, props: resolveProps(c.overlay.props, assets) }); }
    if (c.overlayProps) { const o = s.layers.find((l) => l.role === 'overlay'); if (o) o.props = { ...o.props, ...resolveProps(c.overlayProps, assets) }; else if (base?.props) base.props = { ...base.props, ...resolveProps(c.overlayProps, assets) }; }
    if (c.baseProps && base?.props) base.props = { ...base.props, ...resolveProps(c.baseProps, assets) };
    if (c.basePrompt && base?.engine === 'fal') base.prompt = String(c.basePrompt).slice(0, 600);
    if (c.panelProps) { const pn = s.layers.find((l) => l.role === 'panel'); if (pn?.props) pn.props = { ...pn.props, ...resolveProps(c.panelProps, assets) }; }
    if (c.captions === false) s.layers = s.layers.filter((l) => l.role !== 'captions');
    if (c.captionProps) { const cap = s.layers.find((l) => l.role === 'captions'); if (cap) cap.props = { ...cap.props, ...c.captionProps }; }
    changed.push(s.id);
  }
  return [...new Set(changed)];
}
