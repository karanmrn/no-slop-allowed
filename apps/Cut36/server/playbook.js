// Motion playbook — a motion-graphics film is planned as CONTENT only and drawn by fixed code.
// The director fills in what each beat says on screen and which real picture it shows; the canvas-film
// template (engines/motion/templates/canvas-film.js) lays it out, in the brand's own colours, typeface
// and logo, as one continuous world with a moving camera. Same input, same film, every time.
import { chatJson } from './llm.js';
import { hash, round } from './util.js';

export const LOOKS = {
  editorial: 'the brand\'s own page colours and headline face, hairlines, soft shadows, calm glides — software and quiet brands',
  poster: 'dark and accent colour fields, giant stacked capitals, fast moves — bold consumer brands',
  blueprint: 'near-black, hairline grid, small mono figure labels, pictures as line drawings — hardware and technical products',
};
export const PLAYS = ['statement', 'strike', 'screen', 'list', 'product', 'stat'];
const PICTURE_ROLES = ['site capture (phone)', 'site capture (desktop)', 'product image'];
const isCapture = (a) => /site capture/.test(a?.role || '');
const lum = (hx) => { const n = parseInt(String(hx || '#ffffff').replace('#', '').padEnd(6, 'f').slice(0, 6), 16) || 0; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const words = (s) => String(s || '').replace(/\*/g, '').trim().split(/\s+/).filter(Boolean);
const clip = (s, n) => { const w = String(s || '').trim().split(/\s+/).filter(Boolean); return w.length <= n ? w.join(' ') : w.slice(0, n).join(' ').replace(/\*+$/, '') + (w.slice(0, n).join(' ').split('*').length % 2 === 0 ? '*' : ''); };

/** Which playbook suits this product. Deterministic: the same product always gets the same look. */
export function pickLook({ brief = '', brand, assets = [], productName = '' }) {
  const text = String(brief).toLowerCase();
  const software = /\b(app|software|saas|platform|notepad|dashboard|api|browser|extension|workspace|crm|ai (assistant|notepad|agent|tool)|sign ?up|download)\b/.test(text) || (assets.filter(isCapture).length > 0 && assets.filter((a) => a.role === 'product image').length <= 1);
  const hardware = /\b(sampler|synth|synthesi[sz]er|device|hardware|camera|headphones?|speaker|drone|console|keyboard|laptop|watch|sensor|drill|engine|chip|controller)\b/.test(text);
  const light = lum(brand?.bg || '#ffffff') > 0.55;
  // One look clearly suits most products; the hash only decides where two are equally right.
  // ('blueprint' is drawn but has not been checked by eye yet, so it is never chosen automatically — pass plan.look to use it.)
  const eligible = software ? (light ? ['editorial'] : ['poster', 'editorial']) : hardware ? ['poster'] : ['poster'];
  const n = parseInt(hash(String(productName || brief).toLowerCase()).slice(0, 6), 16) || 0;
  return eligible[n % eligible.length];
}

const SYSTEM = `You are the motion designer on a short vertical (9:16) launch film. The script and voiceover are already approved. You do NOT write code or describe animation: a fixed, polished engine draws everything. Your whole job is to decide, for each script beat, which PLAY it is and the exact words that appear on screen.

The film must make sense with the sound OFF: reading only the on-screen words in order, a stranger must learn what the product is, what it does and where to get it.

PLAYS
- "statement": 2–6 words of giant type. Mark the 1–2 words that carry the point with *asterisks*. For hooks, turns and payoffs.
- "strike": the old way gets struck through, the new way lands under it. "text" = the old way (2–5 words), "to" = the new way (2–5 words, *emphasis* allowed). For the problem → answer turn. At most one per film.
- "screen": a REAL capture of the product from the list of pictures, in a phone or window frame, with a short headline above it ("text", 2–5 words) and optionally a "callout" (≤ 4 words) pointing at "focus": [x, y] in 0–1 image coordinates. Only use a capture you were given; say which by "asset" id. This is how software is shown — never describe an interface in words when you can show the real one.
- "product": a REAL product photo, large, with one or two giant words behind it ("text", ≤ 2 words — usually the product's name or the key noun). "asset" id required.
- "list": a short heading ("text", 2–4 words) and "items": up to 3 things the product does, each ≤ 5 words, taken from the script.
- "stat": only if the script itself states a number: "value" (e.g. "17×") and "text" (what it measures, ≤ 5 words).

RULES
- Exactly one section per script beat, in order. The reveal beat (where the product is first named) must show the product: "screen" or "product" when a real picture exists.
- Never more than two "statement" sections in a row. Use each picture at most twice.
- On-screen words are the designed, shorter version of what is said — not a transcript. No full stops at the end of statements. Sentence case unless the brand shouts.
- Never invent a number, a claim, a feature, a price or a quote that is not in the script.
- "kicker": an optional 1–3 word label for the section (e.g. "the problem", "how it works").

Return: { "sections": [ { "beat": 1, "play": "...", "kicker": "", "text": "", "to": "", "items": [], "asset": "", "focus": [0.5, 0.3], "callout": "", "value": "" } ], "end": { "line": "≤ 5 words: what to do next" } }`;

const FALLBACK = { hook: 'statement', problem: 'strike', reveal: 'screen', how: 'screen', proof: 'list', payoff: 'statement', cta: 'statement', turn: 'statement', setup: 'statement' };
const short = (line, n = 5) => { const w = String(line || '').replace(/["“”]/g, '').replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean); return w.slice(0, n).join(' '); };

/** A plan made without the director: each beat's role decides its play. */
function fallbackPlan({ script, pictures }) {
  const caps = pictures.filter(isCapture), prods = pictures.filter((a) => a.role === 'product image'); let c = 0, p = 0, statements = 0;
  const sections = script.beats.map((b, i) => {
    let play = FALLBACK[b.role] || 'statement';
    if (play === 'screen' && !caps.length) play = prods.length ? 'product' : 'statement';
    if (play === 'strike' && i === 0) play = 'statement';
    if (play === 'statement' && statements >= 2 && (caps.length || prods.length)) play = caps.length ? 'screen' : 'product';
    statements = play === 'statement' ? statements + 1 : 0;
    const s = { beat: i + 1, play, kicker: b.role === 'how' ? 'how it works' : b.role === 'problem' ? 'the problem' : '', text: short(b.line, play === 'product' ? 2 : 5) };
    if (play === 'strike') { s.text = short(b.line, 4); s.to = short(script.beats[i + 1]?.line || b.line, 4); }
    if (play === 'screen') s.asset = caps[c++ % caps.length].id;
    if (play === 'product') s.asset = prods[p++ % prods.length].id;
    if (play === 'list') { s.items = script.beats.filter((x) => x.role === 'how').slice(0, 3).map((x) => short(x.line, 5)); if (s.items.length < 2) { s.play = 'statement'; delete s.items; } }
    return s;
  });
  return { sections, end: { line: short(script.beats[script.beats.length - 1]?.line, 5) } };
}

/**
 * Plan the film's content. One reasoning call; a deterministic fallback if it fails.
 * → { look, sections: [{ play, beat, text, kicker, to, items, asset, focus, callout, value }], end: { line, handle }, source: 'director' | 'fallback' }
 */
export async function planCanvas({ brief, intake, research, brand, script, slots, assets = [], productName, handle }) {
  const pictures = assets.filter((a) => PICTURE_ROLES.includes(a.role) && a.path);
  const look = pickLook({ brief, brand, assets, productName });
  let raw = null; let source = 'director';
  try {
    const user = `PRODUCT: ${productName || research?.title || ''}\nBRIEF:\n${String(brief || '').trim().slice(0, 900)}\n${research?.headlines?.length ? `WORDS ON THEIR SITE: ${research.headlines.slice(0, 6).join(' · ')}\n` : ''}TONE: ${intake?.tone || 'confident, plain'}\nLOOK: ${look} — ${LOOKS[look]}\n\nTHE SCRIPT (one section per beat, in this order):\n${script.beats.map((b, i) => `${i + 1}. [${b.role}] "${b.line}"${b.show ? ` — show: ${b.show}` : ''}`).join('\n')}\n\nREAL PICTURES YOU MAY USE (by id):\n${pictures.length ? pictures.map((a) => `- ${a.id}: ${a.role}${a.note ? ` — ${a.note}` : ''} (${a.width || '?'}×${a.height || '?'})`).join('\n') : '(none — use type-only plays)'}\n\nWhere to go: ${handle || research?.url || ''}`;
    const r = await chatJson({ system: SYSTEM, user, maxTokens: 2200, temperature: 0.4, effort: 'low', label: 'director.motion_playbook' });
    raw = r.data;
  } catch { raw = null; }
  if (!raw || !Array.isArray(raw.sections) || !raw.sections.length) { raw = fallbackPlan({ script, pictures }); source = 'fallback'; }
  const fb = fallbackPlan({ script, pictures });
  // ---- make it safe: one section per beat, real assets only, no invented numbers, sane lengths
  const said = `${script.beats.map((b) => b.line).join(' ')} ${brief || ''}`;
  const byId = new Map(pictures.map((a) => [a.id, a])); const used = new Map(); let run = 0; let strikes = 0;
  const sections = script.beats.map((b, i) => {
    const got = raw.sections.find((s) => Number(s.beat) === i + 1) || raw.sections[i] || fb.sections[i];
    const s = { beat: i + 1, play: PLAYS.includes(got.play) ? got.play : 'statement', kicker: clip(got.kicker, 3), text: clip(got.text, 7), to: clip(got.to, 6), items: Array.isArray(got.items) ? got.items.map((x) => clip(x, 6)).filter(Boolean).slice(0, 3) : [], asset: String(got.asset || ''), focus: Array.isArray(got.focus) && got.focus.length === 2 ? got.focus.map((n) => Math.max(0.06, Math.min(0.94, Number(n) || 0.5))) : null, callout: clip(got.callout, 4), value: String(got.value || '').slice(0, 8) };
    if (!words(s.text).length) s.text = fb.sections[i].text;
    const pic = byId.get(s.asset);
    if ((s.play === 'screen' || s.play === 'product') && (!pic || (used.get(s.asset) || 0) >= 2)) { const alt = pictures.find((a) => (s.play === 'screen' ? isCapture(a) : a.role === 'product image') && (used.get(a.id) || 0) < 2) || pictures.find((a) => (used.get(a.id) || 0) < 2); if (alt) { s.asset = alt.id; if (s.play === 'product' && isCapture(alt)) s.play = 'screen'; } else { s.play = 'statement'; s.asset = ''; } }
    if (s.play === 'screen' && byId.get(s.asset)?.role === 'product image') s.play = 'product';
    if (s.play === 'product') s.text = clip(s.text, 2);
    if (s.play === 'strike' && (!words(s.to).length || strikes >= 1)) s.play = 'statement';
    if (s.play === 'strike') strikes++;
    if (s.play === 'list' && s.items.length < 2) s.play = 'statement';
    if (s.play === 'stat') { const digits = (s.value.match(/\d+/g) || []); if (!digits.length || !digits.every((d) => said.includes(d))) s.play = 'statement'; }
    if (s.play === 'statement') { run++; if (run > 2) { const alt = pictures.find((a) => (used.get(a.id) || 0) < 2); if (alt) { s.play = isCapture(alt) ? 'screen' : 'product'; s.asset = alt.id; if (s.play === 'product') s.text = clip(s.text, 2); run = 0; } } } else run = 0;
    if (s.asset && (s.play === 'screen' || s.play === 'product')) used.set(s.asset, (used.get(s.asset) || 0) + 1); else s.asset = '';
    return s;
  });
  const line = clip(raw.end?.line || fb.end.line, 6).replace(/[.]+$/, '');
  return { look, sections, end: { line, handle: handle || '' }, source };
}

/**
 * Turn a plan into shots: one per script beat (its slots' time summed) and the ending.
 * → { shots, film }   Every shot renders a window of the same continuous film, so the joins are straight cuts.
 */
export function canvasShots({ plan, script, slots, brand, assets = [], productName, handle, endDur = 2.6 }) {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const beatDur = script.beats.map((_, i) => round(slots.filter((s) => s.role !== 'end-card' && s.beat === i).reduce((n, s) => n + s.dur, 0), 3));
  const endSlot = slots.find((s) => s.role === 'end-card'); const tail = Math.max(2.2, endSlot?.dur || endDur);
  let t = 0; const sections = [];
  plan.sections.forEach((s, i) => {
    const dur = beatDur[i] || 0; if (dur <= 0) return;
    const a = byId.get(s.asset); const sec = { play: s.play, start: round(t, 3), dur, text: s.text, kicker: s.kicker || '' };
    if (s.play === 'strike') sec.to = s.to;
    if (s.play === 'list') sec.items = s.items;
    if (s.play === 'stat') sec.value = s.value;
    if (a && (s.play === 'screen' || s.play === 'product')) { sec.asset = a.path; sec.ar = a.width && a.height ? round(a.height / a.width, 3) : (isCapture(a) && /phone/.test(a.role) ? 1.777 : 0.66); if (a.cutout) sec.cutout = true; if (s.play === 'screen') { if (s.focus) sec.focus = s.focus; if (s.callout) sec.callout = s.callout; } }
    sections.push(sec); t += dur;
  });
  // the ending is made of the brand's own parts: its logo, its face, its button — and a real picture of the product
  const phoneCap = assets.find((a) => a.role === 'site capture (phone)' && a.path), anyCap = phoneCap || assets.find((a) => isCapture(a) && a.path);
  const prod = assets.find((a) => a.role === 'product cut-out' && a.path) || assets.find((a) => a.role === 'product image' && a.path);
  const shownScreens = sections.filter((s) => s.play === 'screen').length, shownProducts = sections.filter((s) => s.play === 'product').length;
  const end = { play: 'end', start: round(t, 3), dur: round(tail, 3), line: plan.end?.line || '', handle: plan.end?.handle || handle || '' };
  if (shownProducts > shownScreens && prod) { end.variant = 'packshot'; end.product = prod.path; if (prod.role === 'product cut-out' || prod.cutout) end.cutout = true; }
  else if (anyCap && (shownScreens > 0 || !prod)) { end.variant = brand?.logo && shownScreens >= 2 ? 'logo' : 'screen'; end.screen = anyCap.path; end.ar = anyCap.width && anyCap.height ? round(anyCap.height / anyCap.width, 3) : 1.777; }
  else if (prod) { end.variant = 'packshot'; end.product = prod.path; if (prod.role === 'product cut-out' || prod.cutout) end.cutout = true; }
  else end.variant = 'logo';
  sections.push(end);
  const kit = brand ? { ...brand, logo: brand.logo ? { ...brand.logo, svg: brand.logo.svg && brand.logo.svg.length < 40000 ? brand.logo.svg : null } : null } : null;
  if (kit) delete kit.sample;
  const film = { v: 1, look: plan.look, name: productName || '', handle: handle || plan.end?.handle || '', brand: kit, sections, total: round(t + tail, 3) };
  const shots = sections.map((s, i) => {
    const b = script.beats[plan.sections[i]?.beat - 1] || null; const isEnd = s.play === 'end';
    return {
      beat: isEnd ? 'end-card' : (b?.role || 'story'), label: isEnd ? 'End card' : `${s.play[0].toUpperCase()}${s.play.slice(1)}${s.kicker ? ` · ${s.kicker}` : ''}`, why: isEnd ? 'The brand\'s own logo, line and where to go.' : (b?.show || ''),
      dur: s.dur, transition: 'cut', continuous: true, ...(isEnd ? { fadeOut: true } : {}), line: isEnd ? '' : (b?.line || ''),
      picture: isEnd ? `end card (${s.variant})` : `${s.play}: “${String(s.text || '').replace(/\*/g, '')}”${s.to ? ` → “${s.to.replace(/\*/g, '')}”` : ''}${s.asset ? ' over a real capture' : ''}`,
      layers: [{ engine: 'motion', role: 'base', template: 'canvas-film', props: { film, window: [s.start, s.dur] } }],
    };
  });
  return { shots, film };
}
