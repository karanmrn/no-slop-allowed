// Studio direction — things the creator can ask for in one word, on top of any brief:
//   /surprise-me            the director goes as far as the idea will carry, in an art style of its choosing
//   /style <name>           make it in a named art style (claymation, liquid chrome, …)
//   /playbook <name>        make it the way a film the creator loved was made (see playbooks.js)
// They change HOW the film is made, never what is true about the product.
import { hash } from './util.js';

export const ART_STYLES = {
  claymation: { label: 'Claymation', look: 'stop-motion claymation: everything hand-sculpted in plasticine with visible fingerprints and tool marks, miniature table-top sets, soft practical lights, motion stepped on twos like real stop-motion. The product is a faithful clay model of the real one: same shape, colours and markings.' },
  'liquid-chrome': { label: 'Liquid chrome', look: 'liquid chrome: mirror-polished flowing metal, surfaces behaving like mercury, studio softbox reflections sliding across everything, deep black space. The product keeps its exact shape and markings, cast in or emerging from chrome.' },
  papercraft: { label: 'Paper craft', look: 'paper-craft stop motion: layered cut paper and card with visible fibres, torn edges and real shadows between the layers, lit from one side, motion stepped like stop-motion. The product is built from cut paper in its true colours and proportions.' },
  infrared: { label: 'Infrared film', look: 'colour infrared film (Aerochrome): foliage in magenta and hot pink, skies deep cyan, skin pale, heavy grain and halation, photographed on location. The product keeps its true colours as the one thing that looks normal.' },
  miniature: { label: 'Miniature world', look: 'a hand-built miniature diorama photographed with a macro lens: tilt-shift shallow focus, model-railway scale figures and scenery, visible craft materials. The real product is the one full-scale object, a giant in a tiny world.' },
  felt: { label: 'Needle felt', look: 'needle-felted wool stop motion: every object and character made of soft felted wool with visible fibres, cosy practical lighting, stepped stop-motion movement. The product is a faithful felt model in its true colours.' },
  'ink-wash': { label: 'Ink wash', look: 'ink in water and sumi-e brushwork: black ink blooming through clear water, wet paper textures, one accent colour taken from the product. The product is photographed real and sharp inside the ink world.' },
  holographic: { label: 'Holographic glass', look: 'dichroic glass and holographic film: iridescent refractions, caustic light patterns thrown across a pale studio, prisms and thin-film rainbows. The product is real and sharp, seen through and lit by the glass.' },
};

/** Split studio commands off the front of what was typed. → { text, surprise, style, playbook } */
export function parseCommands(input) {
  let text = String(input || '').trim(); const out = { surprise: false, style: null, playbook: null };
  for (let guard = 0; guard < 4; guard++) {
    let m;
    if ((m = text.match(/^\/surprise(-?me)?\b\s*/i))) { out.surprise = true; text = text.slice(m[0].length); continue; }
    if ((m = text.match(/^\/playbook\s+([\w-]+)\s*/i))) { out.playbook = m[1]; text = text.slice(m[0].length); continue; }
    if ((m = text.match(/^\/style\s+/i))) {
      const rest = text.slice(m[0].length); const low = rest.toLowerCase();
      // a known style by id or label (longest match first), else a quoted phrase, else the first word
      const names = Object.entries(ART_STYLES).flatMap(([id, v]) => [[id, id], [id.replace(/-/g, ' '), id], [v.label.toLowerCase(), id]]).sort((x, y) => y[0].length - x[0].length);
      const hit = names.find(([n]) => low.startsWith(n) && !/[\w-]/.test(low[n.length] || ' '));
      const q = rest.match(/^"([^"]{2,80})"\s*/);
      if (hit) { out.style = hit[1]; text = rest.slice(hit[0].length).trim(); }
      else if (q) { out.style = q[1]; text = rest.slice(q[0].length); }
      else { const w = rest.match(/^([\w-]+)\s*/); if (!w) break; out.style = w[1]; text = rest.slice(w[0].length); }
      continue;
    }
    break;
  }
  return { ...out, text: text.trim() };
}

export const styleId = (name) => { const k = String(name || '').toLowerCase().trim().replace(/[\s_]+/g, '-'); if (ART_STYLES[k]) return k; return Object.keys(ART_STYLES).find((id) => k && (id.startsWith(k) || k.startsWith(id) || ART_STYLES[id].label.toLowerCase() === String(name).toLowerCase().trim())) || null; };

export function styleDirection(style) {
  const s = ART_STYLES[styleId(style)] || null;
  return `ART STYLE (asked for by the creator — the whole film is made this way, every shot, storyboard and generated frame): ${s ? `${s.label} — ${s.look}` : String(style).slice(0, 520)}`;
}

/** Surprise me: pick a style the product has not been seen in, and take the brakes off the concept. */
export function surpriseDirection({ seed = '' } = {}) {
  const ids = Object.keys(ART_STYLES);
  const style = ids[parseInt(hash(String(seed) + Date.now()).slice(0, 6), 16) % ids.length];
  return { style, text: 'SURPRISE ME (asked for by the creator): go as far as this idea will carry. One impossible, surreal image that could only be this product, pushed to its extreme — scale, material and physics are yours to break; the product\'s real design and every claim about it are not. Open on the strangest frame of the film. Escalate every shot. Nobody should be able to guess the next picture, and nobody should be able to mistake what is being sold.' };
}
