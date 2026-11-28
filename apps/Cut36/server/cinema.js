// Cinema — how a brand film is actually made.
//
// A film is not a row of slots filled with stock parts. The director writes a TREATMENT: one concept,
// one look bible, and a handful of distinct SHOTS. Each shot is made for real:
//   · "clip"  — generated video from a keyframe built on the actual product image (or a generated one)
//   · "scene" — a bespoke motion-graphics scene the director authors in code for this product's mechanism
// The reference edit supplies the rhythm and the visual language; the SEQUENCE cuts the shots into its slots.
import fs from 'node:fs';
import path from 'node:path';
import { chat, chatJson, MODELS } from './llm.js';
import { STYLE_KITS } from '../engines/motion/index.js';
import { round, clamp } from './util.js';

const TYPE_BRIEFS = {
  launch: `A SURREAL LAUNCH FILM — spectacle, in the manner of a trailer where one figure stays dead centre while the world around it escalates. No voiceover; a heavy track drives it and the slots are already locked to its beat. Build it like this:
   · Shot A is the ANCHOR: the product as a monument — centred, frontal, whole, heroic scale, on the film's first world. Every later "lock": true shot is made by editing this exact image, so the product keeps its position, scale and pose while everything around it changes.
   · 8 to 10 "lock": true WORLD shots that escalate — each a completely different environment, material, weather, era or scale around the same centred product (a cathedral of speakers, a salt flat at dawn, a flooded neon street, inside a storm, carved from marble, a field of thousands of it, orbit…). Each must be more extreme than the last; the final one is the most beautiful.
   · 2 or 3 "lock": false DETAIL shots from the real product images: extreme macro of a real part, a hand meeting it, texture — the proof it is a real object.
   · Mark 4 shots "video": true (the ones that sit in the longest slots — they become moving footage). All others are stills that the editor hits with punches and flashes; that is right for slots under a second.
   · Use nearly every shot once; repeat only the anchor. Put the anchor in slot 1 and again just before the end card.
   · Words: 3 or 4 overlays, each ≤ 2 words, true to the product (its name, real features), placed on the longest slots. They are the only explanation the viewer gets, so by the end it must be clear what this is.`,
  ugc: `A UGC VOICEOVER film. A creator's voiceover (given below) plays throughout; captions are burned in from it automatically, so use NO other words until the end card. 4–5 "clip" shots that look like someone's phone camera roll, not an advert: the real product in a hand, on a kitchen counter, on a desk, mid-use, in natural light, slightly imperfect framing. Match each shot to what is being said in its slots.`,
  motion: `A MOTION-GRAPHICS film. No voiceover. Show how the thing works or why it matters with 3–4 authored "scene" shots (bespoke designed animation of this product's actual mechanism — its interface rebuilt simply and beautifully, its process, its before/after), optionally framed by 1–2 "clip" shots of the human moment it fixes. Every scene must demonstrate something specific to THIS product; a statement on a plain background is not a scene.`,
};

const TREATMENT_SYSTEM = `You are the creative director of Cut36. You write the TREATMENT for a short vertical (9:16) film that a small crew will execute exactly. Your references are among the best short-form edits there are; the film must stand next to them. Generic is failure: if a shot or a line could be pasted onto another brand, replace it.

What you control:
- ONE concept: a single visual idea a viewer could describe in a sentence after one watch.
- ONE look bible: the visual world shared by every shot — light, lens, colour, texture, setting family. It is appended to every image prompt, so write it as a description, not as instructions.
- SHOTS, each made for real:
   "clip"  = a 4-second generated video. It starts from a keyframe. If you name an "asset" (a real product image), the real product is placed in your scene and preserved exactly — describe ONLY the setting, surface, hands, light around it. If "asset" is null the keyframe is generated from your "scene" description alone. "motion" says what happens: one camera move and one subject action, physically plausible, ≤ 18 words.
   "scene" = a motion-graphics scene authored in code (HTML/CSS/GSAP on a 1080x1920 canvas) by a motion designer from your "brief". Use it for interfaces, mechanisms, processes, data and typography that must be exact. Write the brief as a precise storyboard: what is on screen at the start, what changes and in what order, what the viewer understands by the end. Give the exact "text" that appears.
- The SEQUENCE: which shot plays in each timed slot of the reference edit. A clip can return in several slots (the editor uses a different moment and framing each time). A scene must occupy one consecutive run of slots (it plays continuously through them).

Rules:
1. Image and video models cannot spell. Never ask a clip for signage, labels, logos, interface text or any readable words. Words come only from "words" overlays, scenes and the end card.
2. Every word on screen is true and specific: the product's name, a real feature from the brief, the brand's own words. No invented numbers, prices or slogans. No mood words about your own visuals.
3. The first slot shows the product or its world at its most striking. Never open on an abstract shape or a word on a flat background.
4. Ignore sales, discounts, banners and cookie notices on the brand's site. The brief decides what is promoted.
5. Transfer the reference's visual language and structure (described below) — its framing habits, how it withholds and reveals, how it ends — not its subject.
6. Real people in clips are anonymous and natural; never a celebrity, athlete or public figure by name or likeness.`;

function treatmentShape(type, slotCount, hasAssets) {
  return `{
 "concept": "one sentence",
 "look": "≤ 45 words: the shared visual world (light, lens, colour, texture, setting family)",
 "styleKit": one of ${Object.keys(STYLE_KITS).map((k) => `"${k}"`).join(' | ')} (typography system for words and scenes),
 "palette": null | { "bg": "#rrggbb", "fg": "#rrggbb", "accent": "#rrggbb" } (the brand's colours, strong contrast between bg and fg),
 "music": "instrumental track for a generator, ≤ 20 words: specific genre, tempo, instruments",
 "shots": [
   { "id": "A", "kind": "clip", "role": "anchor|world|detail|hero|use|human", "asset": ${hasAssets ? '"<image asset id>" | null' : 'null'}, "scene": "the keyframe: what is in frame, where, the light — no words or logos", "lock": true | false (true = made by editing the anchor shot so the subject stays locked; false = its own keyframe), "video": true | false (true = becomes 4 seconds of moving footage; false = a still the editor animates), "motion": "what happens in the 4 seconds (only if video)" },
   { "id": "B", "kind": "scene", "role": "mechanism|proof|statement", "assets": [ image asset ids to use inside, or [] ], "brief": "precise storyboard of the designed animation, 2-4 sentences", "text": [ "exact strings that appear, in order" ] }
 ],
 "sequence": [ exactly ${slotCount - 1} shot ids, one per slot for slots 1–${slotCount - 1} (the final slot ${slotCount} is always the end card) ],
 "words": { "<slot number>": "≤ 3 words over that slot's clip" }   (at most ${type === 'ugc' ? 0 : 4} entries; never on a scene),
 "endCard": { "wordmark": "the product name", "cta": "≤ 5 words", "handle": "the domain" },
 "note": "one sentence to the creator about the film"
}`;
}

/** The director's treatment for a promotion film. */
export async function treatment({ brief, intake: it, research, assets, ref, slots, voice, refSheet = null }) {
  const images = assets.filter((a) => a.kind === 'image' && a.role !== 'logo');
  const assetLines = images.length ? images.map((a) => `- ${a.id}: ${a.role}${a.width ? ` ${a.width}x${a.height}` : ''} — ${a.note || a.name}`).join('\n') : '(no usable product images: every keyframe is generated from your descriptions)';
  let t = 0;
  const story = slots.some((s) => s.line);
  const slotLines = slots.map((s, i) => { const from = t; t += s.dur; const said = voice?.words?.length ? voice.words.filter((w) => w.start < t - 0.05 && w.end > from + 0.05).map((w) => w.text).join(' ') : ''; return `slot ${i + 1}: ${from.toFixed(2)}–${t.toFixed(2)}s (${s.dur.toFixed(2)}s)${i === slots.length - 1 ? ' — END CARD' : story ? ` — [${s.role}] heard: "${said}" — the script says to show: ${s.show}` : ` — the reference shows: ${s.kind}${s.what ? `, ${s.what}` : ''}`}`; }).join('\n');
  const a = ref.analysis || {};
  const user = `WHAT IS BEING PROMOTED
${brief.trim()}
${research ? `\nThe brand in its own words: "${research.title || ''}" — ${(research.description || '').slice(0, 300)}${research.headlines?.length ? `\nHeadlines on its site: ${research.headlines.slice(0, 6).map((h) => `"${h}"`).join(' / ')}` : ''}${research.products?.length ? `\nReal product names: ${research.products.slice(0, 8).join(', ')}` : ''}${research.palette ? `\nColours read from its site: background ${research.palette.bg}, text ${research.palette.fg}${research.palette.accent ? `, accent ${research.palette.accent}` : ''}` : ''}` : ''}
Angle: ${it.subject}. Tone: ${it.tone}. Objective: ${it.objective || 'make the viewer want it'}.

THE FILM
${TYPE_BRIEFS[it.editType]}
${voice?.text ? `\nVOICEOVER (already recorded): "${voice.text}"` : ''}

REAL IMAGE ASSETS
${assetLines}

THE REFERENCE EDIT — "${ref.title}"${a.format?.name ? ` (format: ${a.format.name})` : ''}${refSheet ? '\nThe attached image is a contact sheet of the reference itself, in time order. Study its framing, density, colour and typography — that is the bar and the language to transfer.' : ''}
Visual language: ${a.layout || ''}. ${a.grammar || ref.essence || ''}
Hook: ${a.hook?.device || 'n/a'}. Payoff: ${a.payoff?.device || 'n/a'}.
Worth copying: ${(a.transferable || []).join(' / ')}
Why it travels: ${a.whyItWorks || ''}

${story ? 'THE TIMED SLOTS (fixed — each cut falls on a phrase of the voiceover; show what the script asks for in each, and do not repeat a picture in adjacent slots)' : 'ITS TIMED SLOTS (fixed — the cut points are already on the beat)'}
${slotLines}

Return JSON exactly in this shape:
${treatmentShape(it.editType, slots.length, images.length > 0)}`;
  const { data, ms } = await chatJson({ label: 'director.treatment', model: MODELS.director, system: TREATMENT_SYSTEM, user, images: refSheet ? [refSheet] : [], maxTokens: 3500, temperature: 0.85, effort: 'medium' });
  return { treatment: data, ms };
}

// ------------------------------------------------------------------ authored motion-graphics scenes
const SCENE_SYSTEM = `You are a senior motion designer who writes animation as code. You author ONE scene for a short vertical film as HTML + CSS + JavaScript (GSAP), rendered frame by frame on a fixed 1080 x 1920 canvas. Your work is judged against the best motion design on the internet: precise typography, deliberate easing, real depth, restraint. It must look designed by a person with taste, never like a template or a slide.

THE STAGE
- Your HTML is placed inside #root (1080x1920, overflow hidden, position relative). CSS variables are set on it: --bg --fg --accent --muted --panel (colours), --font-display --font-body --font-mono (font stacks), --display-weight, --radius.
- Fonts available: "Inter", "Space Grotesk", "Bricolage Grotesque", "Instrument Serif" (+italic), "DM Serif Display", "Anton", "Bebas Neue", "JetBrains Mono", "Press Start 2P", "Silkscreen". Use the CSS variables unless the scene needs a specific face.
- Platform chrome covers the top 210px and bottom 400px and 84px at each side: keep everything that must be read inside that safe area. Minimum text size 40px; body UI text inside mock interfaces may go to 30px.
- Images: <img data-asset="ID"> — the src is filled in for you from the asset ids you were given. No other external resources, no <video>, no fetch.

THE TIMELINE (deterministic — the renderer seeks, nothing plays in real time)
- Your JavaScript is the BODY of a function with these in scope: root, tl, gsap, duration, W (1080), H (1920), h, onFrame, style.
- Put ALL animation on \`tl\` — a paused GSAP timeline in SECONDS. tl.to / tl.from / tl.fromTo / tl.set with absolute positions. The scene lasts exactly \`duration\` seconds: write times as fractions of it (e.g. duration * 0.35) so it works at any length.
- Never use setTimeout, setInterval, requestAnimationFrame, Date, Math.random (use h.rand()), CSS transitions or CSS keyframe animations that autoplay. For canvas or procedural drawing use onFrame((t) => { ... }) where t is seconds.
- Plugins registered: SplitText (new SplitText(el, {type:'chars,words,lines'})), DrawSVGPlugin, MorphSVGPlugin, CustomEase, ScrambleTextPlugin, TextPlugin. Named eases: 'c36.out' (long confident settle), 'c36.inOut', 'c36.snap' (fast attack), 'c36.in'; plus GSAP's power2-4, expo, back.out(1.4), elastic.
- Helpers: h.el(tag, {class, style, text, html, parent}), h.fit(el, maxWidth, maxHeight, {min,max}) to size text, h.clamp, h.lerp, h.prog(t,a,b).
- The first frame (t=0) must already be composed — something meaningful visible, not an empty canvas. The scene should keep evolving until the end; hold the final state for the last 12% of the duration. Do not animate everything out at the end (the film cuts away).

CRAFT
- FILL THE FRAME. The main subject occupies at least 70% of the safe area's width and most of its height. A small drawing floating in emptiness reads as unfinished. Negative space is a margin, not the picture.
- Text is for reading on a phone at arm's length: headlines 84px and up, supporting lines 48px and up, never grey-on-black whispers. If there is a caption it is a designed element, not a footnote.
- One idea. Build depth with scale, blur, shadow and perspective (CSS 3D transforms on a wrapper with perspective are welcome) rather than more elements.
- Rebuild interfaces as clean, simplified, believable UI in the brand's palette: real copy from the brief, sensible hierarchy, 1px hairlines, soft shadows, rounded corners. Never lorem ipsum, never placeholder bars where words should be — write the actual words.
- Motion has cause and order: things arrive from where they come from, stagger 0.04–0.09s, overshoot sparingly, and the important change gets the most time.
- Colour: mostly --bg/--fg with --accent used for the single thing the viewer should look at.

Reply with exactly three fenced code blocks and nothing else: \`\`\`html, then \`\`\`css, then \`\`\`js.`;

const SCENE_EXAMPLE = `EXAMPLE of the expected quality and structure (a different product — do not copy its content):
\`\`\`html
<div class="wrap">
  <div class="eyebrow">MEETING · 14:00</div>
  <div class="card">
    <div class="row head"><span class="dot"></span><span class="title">Q3 planning</span><span class="time">00:42</span></div>
    <div class="raw"><p>pricing — revisit?</p><p>sam owns launch date</p><p>need legal on terms</p></div>
    <div class="clean"><h4>Decisions</h4><ul><li>Revisit pricing before launch</li></ul><h4>Owners</h4><ul><li>Sam — launch date</li><li>Legal — terms review</li></ul></div>
  </div>
  <div class="line">Rough notes in.</div>
</div>
\`\`\`
\`\`\`css
.wrap{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 96px 160px;perspective:1600px;background:var(--bg);color:var(--fg);font-family:var(--font-body)}
.eyebrow{font:500 30px/1 var(--font-mono);letter-spacing:.16em;color:var(--muted);margin-bottom:36px}
.card{position:relative;background:var(--panel);border:1px solid color-mix(in srgb,var(--fg) 12%,transparent);border-radius:36px;padding:52px 56px 60px;box-shadow:0 60px 120px -40px rgba(0,0,0,.55);transform-origin:50% 60%}
.row.head{display:flex;align-items:center;gap:20px;font-size:38px;font-weight:600;margin-bottom:40px}
.dot{width:18px;height:18px;border-radius:50%;background:var(--accent)} .time{margin-left:auto;font:500 30px var(--font-mono);color:var(--muted)}
.raw p{font:400 46px/1.35 var(--font-mono);color:color-mix(in srgb,var(--fg) 72%,transparent);margin:0 0 10px}
.clean{position:absolute;left:56px;right:56px;top:150px}
.clean h4{font:600 30px/1 var(--font-mono);letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin:0 0 18px}
.clean ul{list-style:none;margin:0 0 40px;padding:0} .clean li{font-size:46px;line-height:1.3;padding-left:34px;position:relative}
.clean li::before{content:"";position:absolute;left:0;top:.62em;width:14px;height:2px;background:var(--fg)}
.line{font:var(--display-weight) 104px/1 var(--font-display);letter-spacing:-.02em;margin-top:72px}
\`\`\`
\`\`\`js
const D = duration;
const card = root.querySelector('.card'), raw = root.querySelectorAll('.raw p'), clean = root.querySelector('.clean'), items = root.querySelectorAll('.clean h4, .clean li'), line = root.querySelector('.line');
const chars = [...raw].map((p) => new SplitText(p, { type: 'chars' }).chars);
gsap.set(clean, { autoAlpha: 0 }); gsap.set(card, { rotateX: 9, rotateY: -7, y: 30 });
tl.to(card, { rotateX: 0, rotateY: 0, y: 0, duration: D * 0.5, ease: 'c36.out' }, 0);
chars.forEach((c, i) => tl.from(c, { autoAlpha: 0, duration: 0.01, stagger: (D * 0.11) / c.length }, D * 0.02 + i * D * 0.1));   // typed, line by line
tl.to(raw, { autoAlpha: 0, y: -14, filter: 'blur(6px)', duration: D * 0.08, stagger: 0.04, ease: 'c36.in' }, D * 0.46);
tl.set(clean, { autoAlpha: 1 }, D * 0.5);
tl.from(items, { autoAlpha: 0, y: 26, duration: D * 0.1, stagger: 0.07, ease: 'c36.out' }, D * 0.5);                                  // the structured version arrives
tl.to(line, { text: 'Clear notes out.', duration: 0.01 }, D * 0.5);
tl.fromTo(line, { yPercent: 40, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: D * 0.1, ease: 'c36.out' }, D * 0.5);
tl.to(card, { scale: 1.03, duration: D * 0.4, ease: 'none' }, D * 0.6);
\`\`\``;

function parseBlocks(text) {
  const grab = (lang) => { const m = String(text).match(new RegExp('```' + lang + '\\s*\\n([\\s\\S]*?)```', 'i')); return m ? m[1].trim() : ''; };
  return { html: grab('html'), css: grab('css'), js: grab('(?:js|javascript)') };
}

/** Author one bespoke scene. `fix` carries the previous attempt and what was wrong with it. */
export async function authorScene({ shot, tr, brief, research, duration, assets, fix = null }) {
  const imgs = (shot.assets || []).map((id) => assets.find((a) => a.id === id && a.kind === 'image')).filter(Boolean);
  const user = `${SCENE_EXAMPLE}

NOW AUTHOR THIS SCENE
Film: ${tr.concept}
Product: ${brief.trim().slice(0, 700)}
${research?.headlines?.length ? `The brand's own words: ${research.headlines.slice(0, 5).map((x) => `"${x}"`).join(' / ')}\n` : ''}Scene (${shot.role}), exactly ${duration.toFixed(2)} seconds:
${shot.brief}
Exact text that appears, in order: ${(shot.text || []).map((x) => `"${x}"`).join(' · ') || '(none specified — use only true words from the product description)'}
Look of the film: ${tr.look}
${imgs.length ? `Image assets you may place with <img data-asset="ID">: ${imgs.map((a) => `${a.id} (${a.width}x${a.height}: ${a.note || a.role})`).join('; ')}` : 'No image assets: build everything from HTML/CSS/SVG.'}
${fix ? `\nYOUR PREVIOUS ATTEMPT HAD PROBLEMS — fix them and return the full corrected scene:\n${fix.problems}\n\nPrevious attempt:\n\`\`\`html\n${fix.html}\n\`\`\`\n\`\`\`css\n${fix.css}\n\`\`\`\n\`\`\`js\n${fix.js}\n\`\`\`` : ''}`;
  const { text, ms } = await chat({ label: fix ? `motion_designer.fix_scene_${shot.id}` : `motion_designer.author_scene_${shot.id}`, model: MODELS.director, system: SCENE_SYSTEM, user, maxTokens: 5000, temperature: fix ? 0.4 : 0.8, effort: 'medium' });
  const code = parseBlocks(text);
  if (!code.html || !code.js) throw new Error('the motion designer returned no usable scene code');
  return { ...code, ms };
}

// ------------------------------------------------------------------ treatment → renderable shots
const hexOk = (x) => /^#[0-9a-f]{6}$/i.test(x || '');
const luma = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
export function styleFromTreatment(tr) {
  const kit = STYLE_KITS[tr.styleKit] ? tr.styleKit : 'noir';
  const p = tr.palette;
  if (!p || !hexOk(p.bg) || !hexOk(p.fg) || Math.abs(luma(p.bg) - luma(p.fg)) < 0.5) return kit;
  const dark = luma(p.bg) < 0.5;
  const accent = hexOk(p.accent) && Math.abs(luma(p.accent) - luma(p.bg)) > 0.2 ? p.accent : STYLE_KITS[kit].palette.accent;
  return { id: kit, palette: { bg: p.bg, fg: p.fg, accent, muted: dark ? '#9a9a9a' : '#6a6a6a', panel: dark ? '#161616' : '#ffffff' } };
}

const CLIP_SECONDS = 4;
/**
 * Cut the treatment's shots into the reference's slots.
 * → { shots: internal layer stacks, scenes: [{ id, duration, shot }] to author, style, music, note }
 */
export function sequenceFilm({ tr, slots, assets, voice, type, maxVideo = 5, emphasis = [] }) {
  const byId = Object.fromEntries((tr.shots || []).map((s) => [s.id, s]));
  const clipIds = (tr.shots || []).filter((s) => s.kind === 'clip').map((s) => s.id);
  const n = slots.length;
  let seq = (tr.sequence || []).slice(0, n - 1).map((id) => (byId[id] ? id : null));
  // repair a short or invalid sequence by cycling the clips
  for (let i = 0; i < n - 1; i++) if (!seq[i]) seq[i] = clipIds.length ? clipIds[i % clipIds.length] : (tr.shots[0]?.id || null);
  // a scene must be one consecutive run: later re-entries fall back to a clip (or extend nothing)
  const seenScene = new Set();
  for (let i = 0; i < seq.length; i++) { const s = byId[seq[i]]; if (s?.kind !== 'scene') continue; if (seenScene.has(s.id) && seq[i - 1] !== s.id) seq[i] = clipIds[i % Math.max(1, clipIds.length)] || seq[i]; else seenScene.add(s.id); }
  const uses = {}; const shots = []; const scenes = [];
  // which clips become video: those marked for it, favouring the ones that land in the longest slots; capped for cost
  const longest = {}; seq.forEach((id, i) => { if (byId[id]?.kind === 'clip') longest[id] = Math.max(longest[id] || 0, slots[i].dur); });
  const marked = (tr.shots || []).filter((x) => x.kind === 'clip' && x.video !== false && (longest[x.id] || 0) >= 0.9);
  const videoIds = new Set(marked.sort((x, y) => (longest[y.id] || 0) - (longest[x.id] || 0)).slice(0, maxVideo).map((x) => x.id));
  const anchorId = (tr.shots || []).some((x) => x.lock) ? ((tr.shots || []).find((x) => x.kind === 'clip' && x.role === 'anchor') || (tr.shots || []).find((x) => x.kind === 'clip' && !x.lock))?.id : null;
  const INS = [0.0, 0.55, 0.28, 0.75, 0.12, 0.42];       // different moments of the clip on each return
  const CROPS = [null, [1.32, 1.24], [1.0, 1.1], [1.5, 1.38], [1.14, 1.0], [1.24, 1.34]]; // and a different framing
  let t = 0;
  for (let i = 0; i < n - 1; i++) {
    const slot = slots[i]; const spec = byId[seq[i]]; const start = t; t += slot.dur;
    if (!spec) continue;
    if (spec.kind === 'scene') {
      // merge the consecutive run into one continuous authored scene
      const prev = shots[shots.length - 1];
      if (prev && prev.sceneId === spec.id) { prev.dur = round(prev.dur + slot.dur, 3); scenes.find((x) => x.id === spec.id).duration = prev.dur; continue; }
      scenes.push({ id: spec.id, duration: slot.dur, shot: spec });
      const layers = [{ engine: 'motion', role: 'base', scene: spec.id, custom: null, props: {}, alt: { template: 'line-reveal', props: { lines: (spec.text || [tr.concept]).slice(0, 3).map((x) => String(x).slice(0, 26)) } } }];
      if (voice) layers.unshift({ engine: 'voice', role: 'voice', asset: voice.asset, in: start });
      layers._sceneStart = start;
      shots.push({ sceneId: spec.id, beat: slot.role || spec.role || 'proof', label: `Scene ${spec.id}: ${String(spec.brief || '').split(/[.,;]/)[0].slice(0, 30)}`, why: String(spec.brief || '').slice(0, 140), dur: slot.dur, transition: 'cut', line: slot.line || '', picture: `authored scene — ${String(spec.brief || '').slice(0, 150)}`, layers });
      continue;
    }
    const k = (uses[spec.id] = (uses[spec.id] || 0) + 1) - 1;
    const speed = slot.dur < 0.8 ? 1.7 : slot.dur > 2.6 ? 0.85 : 1.15;
    const room = Math.max(0, CLIP_SECONDS - slot.dur * speed - 0.1);
    const img = assets.find((a) => a.id === spec.asset && a.kind === 'image');
    // a film may mark shots as stills (flashes) — only shots that asked for video, and sit in a slot long enough to read as motion, are generated as footage
    const wantsVideo = spec.video !== false && (videoIds.has(spec.id));
    const locked = !!spec.lock && spec.id !== anchorId;
    const base = { engine: 'fal', role: 'base', image: locked ? null : img ? img.id : null, keep: locked, isAnchor: spec.id === anchorId, prompt: `${String(spec.scene || '').slice(0, 420)}. ${tr.look}`, motion: wantsVideo ? `${String(spec.motion || 'slow cinematic push-in').slice(0, 180)}. Smooth, physically plausible, cinematic.` : null, in: wantsVideo ? round(room * INS[k % INS.length], 2) : 0, speed: wantsVideo ? speed : 1, zoom: wantsVideo ? CROPS[k % CROPS.length] : (slot.dur < 0.9 ? [1.2, 1.08] : k % 2 ? [1.12, 1.0] : [1.0, 1.12]), focus: [0.5, 0.45], clipId: spec.id,
      alt: { template: 'line-reveal', props: { lines: [String(tr.endCard?.wordmark || '').slice(0, 20) || '—'] } } };
    const layers = [base];
    if (voice) layers.unshift({ engine: 'voice', role: 'voice', asset: voice.asset, in: start });
    const w = tr.words?.[String(i + 1)];
    if (voice?.words?.length) {
      const cw = voice.words.filter((x) => x.end > start && x.start < start + slot.dur).map((x) => ({ text: x.text, start: round(Math.max(0, x.start - start), 3), end: round(Math.min(slot.dur, x.end - start), 3) }));
      if (cw.length) layers.push({ engine: 'motion', role: 'captions', template: 'captions', alpha: true, props: { words: cw, variant: 'pop', position: 'lower', emphasis } });
    } else if (w && type !== 'ugc') layers.push({ engine: 'motion', role: 'overlay', template: 'kinetic-title', alpha: true, props: { lines: String(w).split(/\s+/).length > 2 ? [String(w).split(/\s+/).slice(0, 2).join(' '), String(w).split(/\s+/).slice(2, 4).join(' ')] : [String(w)], align: 'center', exit: slot.dur > 1.4 } });
    shots.push({ beat: slot.role || (i === 0 ? 'hook' : spec.role || 'proof'), label: `${spec.role || 'clip'} ${spec.id}${k ? ` · take ${k + 1}` : ''}`, why: String(spec.scene || '').slice(0, 140), dur: slot.dur, transition: 'cut', line: slot.line && !slot.part || slot.part === 1 ? slot.line : (slot.line ? '…' : ''), picture: String(spec.scene || '').slice(0, 160), layers });
  }
  // end card
  const logo = assets.find((a) => a.role === 'logo');
  const ec = tr.endCard || {};
  shots.push({ beat: 'end-card', label: 'End card', why: 'Name, one line, where to go.', dur: Math.max(1.6, slots[n - 1].dur), transition: 'flash', fadeOut: true,
    layers: [{ engine: 'motion', role: 'base', template: 'end-card', props: { wordmark: String(ec.wordmark || '').slice(0, 28), cta: String(ec.cta || '').slice(0, 40), handle: String(ec.handle || '').slice(0, 40), ...(logo ? { logo: logo.path } : {}) } }] });
  return { shots, scenes, styleKit: styleFromTreatment(tr), music: { prompt: tr.music || 'driving minimal electronic, confident', needed: true }, note: tr.note || tr.concept || '' };
}

/** Attach authored code to its shot. */
export function attachScene(shots, id, code, assets, sceneShot) {
  const s = shots.find((x) => x.sceneId === id); if (!s) return;
  const layer = s.layers.find((l) => l.scene === id);
  const images = Object.fromEntries((sceneShot.assets || []).map((aid) => [aid, assets.find((a) => a.id === aid)?.path]).filter(([, p]) => p));
  // fill <img data-asset> before the designer's code runs
  const prelude = `for (const im of root.querySelectorAll('img[data-asset]')) { const p = (props.images || {})[im.dataset.asset]; if (p) im.src = h.asset(p); }\n`;
  layer.custom = { html: code.html, css: code.css, js: prelude + code.js };
  layer.props = { images };
}

/** Look at a still of every authored scene before the full render and say what a designer would fix. */
export async function reviewScenes({ sheet, scenes, tr, brief, refSheet = null }) {
  const { data, ms } = await chatJson({
    label: 'critic.scenes', model: MODELS.vision, images: refSheet ? [sheet, refSheet] : [sheet], maxTokens: 1000, temperature: 0.2,
    system: `You are a motion-design lead reviewing stills of authored scenes (each labelled with its scene id) before they are rendered${refSheet ? '; the second image is the reference film whose standard they must meet' : ''}. Judge like a professional: does the scene fill the vertical frame, is the hierarchy obvious, is every word large enough to read on a phone, does it show something specific and true about THIS product, does it look designed rather than like a wireframe placeholder or a slide? Be strict.`,
    user: `Film concept: ${tr.concept}\nProduct: ${String(brief).trim().slice(0, 400)}\nScenes: ${scenes.map((s) => `${s.id} — ${String(s.shot.brief).slice(0, 160)}`).join('\n')}\n\nReturn JSON: { "verdict": "one sentence", "scenes": [ { "id": "<scene id>", "ok": true|false, "problems": "if not ok: the concrete problems, ≤ 40 words", "direction": "if not ok: exactly what to change (sizes, layout, what to add or remove), ≤ 50 words" } ] }`,
  });
  return { ...data, ms };
}

/** Review keyframes as a set before any video is generated. */
export async function reviewKeyframes({ sheet, frames, tr, brief }) {
  const { data, ms } = await chatJson({
    label: 'critic.keyframes', model: MODELS.vision, images: [sheet], maxTokens: 900, temperature: 0.2,
    system: 'You are the critic on a film crew, checking keyframes BEFORE they are turned into video (video is expensive; a weak keyframe makes a weak shot). The sheet shows each keyframe labelled with its shot id. Judge each: is the product intact and correct (no melted shapes, no garbled lettering added, the same design as in every other frame), does anything betray a machine (waxy skin, extra or fused fingers, impossible geometry, generic stock filler), is the frame striking and well composed for 9:16, does it belong to the same visual world as the others, would it look good moving? Be strict but only flag what a reshoot can fix.',
    user: `Film concept: ${tr.concept}\nLook bible: ${tr.look}\nProduct: ${brief.trim().slice(0, 400)}\nKeyframes: ${frames.map((f) => `${f.id} — ${f.scene.slice(0, 120)}`).join('\n')}\n\nReturn JSON: { "verdict": "one sentence on the set", "frames": [ { "id": "<shot id>", "ok": true|false, "issue": "≤ 16 words if not ok", "reshoot": "a better scene description for this keyframe if not ok (same subject, fixes the issue), else null" } ] }`,
  });
  return { ...data, ms };
}

// ------------------------------------------------------------------ the launch film: reference-to-video
const LAUNCH_SYSTEM = `You are the creative director of Cut36 planning a SURREAL LAUNCH FILM. It will be generated by a reference-to-video model that is given (a) a reference edit to follow for rhythm and structure, and (b) real photographs of the product. You DIRECT it shot by shot: what is in frame, how the camera moves and in which direction, and how each shot hands over to the next.

CONCENTRATE ON ONE THING. A launch film is one idea, in one world, executed completely. The product is the hero of EVERY shot: in frame, recognisable, lit like the most desirable object on earth. Borrow the reference's rhythm, escalation and camera energy — never its layout tricks: no split screens, no grids or collages, no picture-in-picture, no shots of people that do not contain the product. Find the single image that IS this product — taken from what it actually is, does or is named for — and stay inside it for the whole film. Every shot is another angle, moment or scale of that same world. Do not tour unrelated places, eras or materials; a film that visits a volcano, a temple and a neon city is three weak ideas instead of one strong one. Escalate by intensity, closeness, scale and speed inside the one world.

Direct like a filmmaker:
- Study the reference's structure (contact sheet attached when available) and mirror its rhythm and shape: how it opens, how long it holds, where it accelerates, how it ends. Say how in "structure".
- The viewer must be able to say what the product is by the end: show it being used for the thing it is for at least twice.
- Surreal means one rule of the real world is broken, beautifully and consistently — not that anything goes.
- Camera: every shot has ONE decisive move with a direction — crash zoom in, slow push, low-angle orbit left, crane up, tracking right at speed, top-down descent, rack focus, locked-off. Vary them; never three of the same in a row.
- Flow: movement carries across cuts. Continue the direction of travel into the next shot, match-cut on a shape or a gesture, whip-pan out of one shot into the next, speed-ramp into a hold. Name the handover for every shot.
- Scale changes: alternate extreme close detail, the whole object, and the object small in a huge world.
- The last shot is a hero hold: the product, still, beautifully lit, the camera easing back.

The brief decides what is promoted. Ignore anything time-limited on the brand's site (sales, discounts, seasonal offers, banners); never mention them.

Also write the words. Words are physical objects in this film, not captions: a 3D title built in Blender that lands on the reveal, plus at most three very short phrases. Every word must be true to the product (its name, real features from the brief).`;

export async function launchPlan({ brief, intake: it, research, assets, ref, refSheet = null, script = null, slots = null }) {
  // a voiced film: the pictures are directed line by line against the script
  let story = '';
  if (script && slots?.length) { let t = 0; story = `\nTHE VOICEOVER (already written and approved — the film is exactly as long as it takes to say; direct the pictures to SHOW each line as it is heard, one or two shots per line, in this order):\n${slots.filter((x) => x.role !== 'end-card').map((x) => { const from = t; t += x.dur; return `${from.toFixed(1)}–${t.toFixed(1)}s [${x.role}] "${x.line}"${x.parts ? ` (part ${x.part} of ${x.parts})` : ''} — the script suggests showing: ${x.show}`; }).join('\n')}\nWrite one shot per line above (${slots.length - 1} shots), keeping every shot inside the one world.\n`; }
  const a = ref?.analysis || {};
  const images = assets.filter((x) => x.kind === 'image' && (x.role === 'product image' || x.role === 'supplied image'));
  const { data, ms } = await chatJson({ label: 'director.launch_treatment', model: MODELS.director, system: LAUNCH_SYSTEM, images: refSheet ? [refSheet] : [], maxTokens: 1800, temperature: 0.9, effort: 'medium',
    user: `WHAT IS BEING PROMOTED
${String(brief).trim()}
${research ? `In the brand's own words: "${research.title || ''}" — ${(research.description || '').slice(0, 300)}${research.headlines?.length ? `\nHeadlines on its site: ${research.headlines.slice(0, 6).map((h) => `"${h}"`).join(' / ')}` : ''}${research.palette ? `\nBrand colours: background ${research.palette.bg}, text ${research.palette.fg}${research.palette.accent ? `, accent ${research.palette.accent}` : ''}` : ''}` : ''}
Tone: ${it.tone}. Objective: ${it.objective || 'make them want it'}.

REAL PRODUCT PHOTOS available to the model: ${images.length ? images.map((x) => `${x.id} (${x.note || 'product image'})`).join('; ') : 'none — describe the product precisely from the brief'}
${story}

THE REFERENCE EDIT: "${ref.title}"${a.format?.name ? ` — ${a.format.name}` : ''}. ${a.grammar || ref.essence || ''}${refSheet ? '\nThe attached image is a contact sheet of that reference, in time order: this is the density, colour and escalation to match.' : ''}

Return JSON:
{
 "concept": "one sentence a viewer could repeat: the single idea",
 "world": "≤ 25 words: the ONE world this whole film lives in, and the one rule of reality it breaks",
 "look": "≤ 35 words: lens, light, colour, texture shared by every shot",
 "structure": "one sentence: how this film mirrors the reference's structure",
 "subject": "≤ 30 words: how the product appears (scale, angle) and the real design details that must be preserved in every shot",
 "shots": [ ${script && slots?.length ? `exactly ${slots.length - 1} shots, one per voiceover line above, in order` : '10 to 13 shots in order'}: { "scene": "what is in frame, ≤ 20 words, concrete and physical", "camera": "the move and its direction, ≤ 8 words", "handover": "how it leaves into the next shot, ≤ 8 words" } ],
 "title": { "lines": [ 1-2 lines, the product name, ≤ 12 characters per line ], "material": "auto" | "chrome" | "gold" | "neon" | "matte" },
 "words": [ up to 3 phrases, each ≤ 2 words, true to the product ],
 "styleKit": one of ${Object.keys(STYLE_KITS).map((k) => `"${k}"`).join(' | ')},
 "palette": null | { "bg": "#rrggbb", "fg": "#rrggbb", "accent": "#rrggbb" },
 "music": "instrumental track, ≤ 18 words: genre, tempo, instruments — heavy, percussive, built for hard cuts",
 "endCard": { "wordmark": "product name", "cta": "≤ 5 words", "handle": "domain" },
 "note": "one sentence to the creator"
}` });
  return { plan: data, ms };
}

/** The prompt handed to the reference-to-video model: a directed shot list. */
export function launchPrompt({ plan, productName, imageCount, hasVideo, hasAudio, refDescription, timings = null, board = [] }) {
  // The product photos come first (@Image1…); the storyboard frames follow them. board = [{ shot, image }]:
  // which shot (index into the plan) opens on which @Image.
  const imgs = Array.from({ length: imageCount }, (_, i) => `@Image${i + 1}`);
  const imgList = imgs.length > 1 ? `${imgs.slice(0, -1).join(', ')} and ${imgs[imgs.length - 1]}` : imgs[0];
  const shots = (plan.shots || []).filter((x) => x && x.scene);
  const frameOf = new Map(board.map((b) => [b.shot, b.image]));
  return [
    'ROLES',
    imgs.length ? `${imgList} ${imgs.length > 1 ? 'are photographs' : 'is a photograph'} of the real ${productName}. ${imgs.length > 1 ? 'They control' : 'It controls'} only the product's design — shape, proportions, colours, materials, markings. Do not copy the photograph's background.` : '',
    board.length ? `@Image${board[0].image}${board.length > 1 ? ` to @Image${board[board.length - 1].image} are` : ' is'} the storyboard drawn for this film. Each storyboard frame is the opening frame of the shot that names it below: match its composition, setting, light and colour, then carry out that shot's action as moving footage. Never hold a storyboard frame as a still.` : '',
    hasVideo ? `@Video1 controls only editing rhythm and camera energy: ${refDescription}. Do not reuse anything that appears in @Video1 — none of its people, characters, objects, symbols, religious imagery, weapons, settings, logos, text or colours.` : `Edit rhythm: ${refDescription}.`,
    hasAudio ? '@Audio1 is the soundtrack: cut on its beat and keep it.' : '',
    'INVARIANTS',
    `The same single ${productName} in every shot, with its exact real design. ${plan.subject || ''}`.trim(),
    plan.world ? `One world for the whole film: ${plan.world}. Every shot stays inside it.` : '',
    plan.look ? `Look: ${plan.look}` : '',
    `SHOTS — ${shots.length}, in this order, hard cuts unless a handover says otherwise`,
    ...shots.map((x, i) => `Shot ${i + 1}${timings?.[i] ? ` (${timings[i][0].toFixed(1)}–${timings[i][1].toFixed(1)}s)` : ''}:${frameOf.has(i) ? ` opens on @Image${frameOf.get(i)}.` : ''} ${String(x.scene).replace(/\.$/, '')}. Camera: ${x.camera || 'slow push in'}.${x.handover ? ` Handover: ${x.handover}.` : ''}`),
    'The final shot settles: the product holds, centred and still, for a full second.',
    'CONSTRAINTS',
    `Photographed footage with real physics and natural motion. No captions, subtitles, watermarks or on-screen text of any kind. No morphing or melting shapes, no duplicated product, no extra hands or fingers. Any people are anonymous and natural.${hasAudio ? '' : ' Sound: natural sound and sound effects only — no music, no speech.'}`,
  ].filter(Boolean).join('\n');
}

/** One shot's prompt for a per-shot model (≤ 512 characters): what happens, the camera, the product lock, the look. */
export function shotPrompt({ shot, plan, productName, productRef }) {
  const lock = productRef ? ` The ${productName} is ${productRef}: keep its exact real design.` : '';
  const tail = ' Photographed, real physics, no on-screen text.';
  const core = `${String(shot.scene).replace(/\.$/, '')}. Camera: ${shot.camera || 'slow push in'}.${shot.handover ? ` Ends: ${shot.handover}.` : ''}`;
  const look = plan.look ? ` Look: ${plan.look}` : '';
  let out = core.slice(0, 500 - lock.length - tail.length) + lock + tail;
  if (out.length + look.length <= 510) out += look; else if (510 - out.length > 40) out += look.slice(0, 510 - out.length);
  return out;
}

/** The prompt for one storyboard frame, drawn by the image model on the real product photographs. */
export function storyboardPrompt({ scene, plan, productName, hasProduct }) {
  return [
    `A single frame from a film, vertical 9:16. ${String(scene).replace(/\.$/, '')}.`,
    plan.world ? `Setting: ${plan.world}.` : '',
    plan.look ? `Look: ${plan.look}` : '',
    hasProduct ? `The ${productName} is exactly the one in the reference photographs: the same shape, proportions, colours, materials and markings. Do not redesign it and do not add or change lettering on it.` : '',
    'Photographed on a cinema camera: a real lens with natural depth of field, motivated light with a clear direction, real materials and texture, fine grain. One strong composition with a clear subject. No text, captions, borders, split panels or watermarks.',
  ].filter(Boolean).join(' ');
}

/** Turn the generated master into editable shots at its real cut points, with the physical title and words placed on it. */
export function launchShots({ masterId, masterDuration, cuts, plan, hasBlender, hasTitleTemplate, voiced = false }) {
  const edges = [0, ...cuts.filter((c) => c > 0.3 && c < masterDuration - 0.3), masterDuration];
  // a model that returned one unbroken take still gets cut: every ~1.4s
  if (edges.length < 4) { edges.length = 0; const n = Math.max(6, Math.round(masterDuration / 1.4)); for (let i = 0; i <= n; i++) edges.push(round((masterDuration * i) / n, 3)); }
  const shots = [];
  for (let i = 0; i < edges.length - 1; i++) { const dur = round(edges[i + 1] - edges[i], 3); if (dur < 0.12) continue; shots.push({ beat: i === 0 ? 'hook' : i >= edges.length - 3 ? 'payoff' : 'world', label: i === 0 ? 'Opening shot' : `Shot ${i + 1}`, why: (() => { const d = (plan.shots || [])[Math.min((plan.shots || []).length - 1, Math.floor((i / (edges.length - 1)) * ((plan.shots || []).length || 1)))]; return d ? `${d.scene} — camera: ${d.camera}` : 'the escalation continues'; })(), dur, transition: 'cut', line: '', picture: (plan.shots || [])[Math.min((plan.shots || []).length - 1, Math.floor((i / (edges.length - 1)) * ((plan.shots || []).length || 1)))]?.scene || 'generated from the reference and the product photos', layers: [{ engine: 'footage', role: 'base', asset: masterId, in: edges[i], audio: false }] }); }
  // the title lands on the longest hold in the middle of the film; words take the next longest holds
  const mid = shots.map((s, i) => ({ s, i })).filter((x) => x.i >= Math.floor(shots.length * 0.3) && x.i <= Math.ceil(shots.length * 0.75) && x.s.dur >= 0.9).sort((x, y) => y.s.dur - x.s.dur);
  const lines = (plan.title?.lines || []).map((l) => String(l).slice(0, 14)).filter(Boolean).slice(0, 2);
  if (mid[0] && lines.length) {
    const t = mid[0].s; t.label = 'Title lands'; t.beat = 'reveal';
    const alt = { template: 'kinetic-title', props: { lines, align: 'center', position: 'top', exit: false } };
    // the 3D title sits in the upper part of the frame, above the subject, not on top of it
    t.layers.push(hasBlender && hasTitleTemplate ? { engine: 'blender', role: 'overlay', template: 'text3d', alpha: true, rect: [0, 0.09, 1, 0.34], props: { lines, material: plan.title?.material || 'auto' }, alt } : { engine: 'motion', role: 'overlay', template: 'kinetic-title', alpha: true, props: alt.props });
  }
  const words = voiced ? [] : (plan.words || []).map((w) => String(w).trim()).filter(Boolean).slice(0, 3);
  const rest = shots.map((s, i) => ({ s, i })).filter((x) => x.s.dur >= 0.8 && !x.s.layers.some((l) => l.role === 'overlay')).sort((x, y) => y.s.dur - x.s.dur).slice(0, words.length).sort((x, y) => x.i - y.i);
  rest.forEach((x, k) => x.s.layers.push({ engine: 'motion', role: 'overlay', template: 'kinetic-title', alpha: true, props: { lines: [words[k]], align: 'center', position: k % 2 ? 'bottom' : 'top', exit: x.s.dur > 1.4 } }));
  return shots;
}

// ------------------------------------------------------------------ the UGC film: a creator really speaks the script
export async function ugcPlan({ brief, intake: it, research, script, ref }) {
  const a = ref?.analysis || {};
  const { data } = await chatJson({ label: 'director.ugc_treatment', model: MODELS.fast, maxTokens: 700, temperature: 0.8,
    system: 'You are casting and staging a UGC-style short video: one ordinary, likeable person talking to their phone about a product they actually use. It must feel real — a lived-in place, natural light, imperfect framing — never a studio advert. Never name or resemble a real public figure.',
    user: `Product:\n${String(brief).trim().slice(0, 600)}\nTone: ${it.tone}.\nThe script they will say:\n${script.beats.map((b, i) => `${i + 1}. "${b.line}" — show: ${b.show}`).join('\n')}\nReference format for framing and energy: ${a.format?.name || ''} — ${a.layout || ''}\n\nReturn JSON: { "creator": "who they are: age range, look, clothes, energy, ≤ 22 words", "voice": "accent and delivery, ≤ 10 words", "setting": "where this is filmed, ≤ 18 words", "look": "how it is shot, ≤ 20 words (phone camera, light, framing)", "endCard": { "wordmark": "product name", "cta": "≤ 5 words", "handle": "domain" }, "music": "very light instrumental bed, ≤ 12 words" }` });
  return data;
}

export function ugcPrompt({ plan, script, productName, imageCount, castImage = null }) {
  const imgs = Array.from({ length: imageCount }, (_, i) => `@Image${i + 1}`);
  const imgList = imgs.length > 1 ? `${imgs.slice(0, -1).join(', ')} and ${imgs[imgs.length - 1]}` : imgs[0];
  return [
    `A vertical phone video in the style of real user-generated content: handheld, natural light, slightly imperfect framing, no studio polish. ${plan.look || ''}`,
    `Setting: ${plan.setting}. The creator: ${plan.creator}.`,
    imgs.length ? `The product is ${productName}, shown in ${imgList}. Keep its exact real design, packaging, colours and markings from those photos whenever it is on screen.` : `The product is ${productName}.`,
    castImage ? `@Image${castImage} is the casting frame: this exact person, in these clothes, in this room, with this light, is the creator in every shot they appear in. Start the film from this framing.` : '',
    `The creator speaks directly to the phone camera, lip-synced, ${plan.voice || 'natural and conversational'}, saying exactly this and nothing else: "${script.beats.map((b) => b.line).join(' ')}"`,
    `Cut on the sentences. Shots in order: ${script.beats.map((b, i) => `(${i + 1}) while saying "${b.line.slice(0, 60)}${b.line.length > 60 ? '…' : ''}" — ${b.show}`).join('; ')}. Their voice continues over the cutaway shots.`,
    'They start speaking in the first half-second: no silent lead-in. Real skin, real hands with five fingers, ordinary phone-camera sharpness.',
    'No captions, subtitles, stickers or on-screen text. No music — only their voice and the natural sound of the room.',
  ].filter(Boolean).join('\n');
}
