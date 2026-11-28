// Film-wide style kits. The director picks ONE per film so every motion shot shares
// a palette and type system — that consistency is most of what separates designed from slop.
// Safe to import from both Node and the browser.
export const STYLE_KITS = {
  noir: {
    id: 'noir', label: 'Noir', description: 'Pure black, white type, one hot accent. Confident launch-film default.',
    palette: { bg: '#050505', fg: '#f5f5f2', accent: '#ff4d1f', muted: '#8a8a86', panel: '#141414' },
    fontDisplay: '"Bricolage Grotesque", "Inter", sans-serif', fontBody: '"Inter", sans-serif', fontMono: '"JetBrains Mono", monospace',
    displayWeight: 800, displayCase: 'none', radius: 28, grain: 0.07,
  },
  paper: {
    id: 'paper', label: 'Paper', description: 'Warm cream, ink black, editorial serif. Calm, premium, human.',
    palette: { bg: '#f3efe6', fg: '#16140f', accent: '#d9480f', muted: '#7a7466', panel: '#e7e1d3' },
    fontDisplay: '"Instrument Serif", serif', fontBody: '"Inter", sans-serif', fontMono: '"JetBrains Mono", monospace',
    displayWeight: 400, displayCase: 'none', radius: 18, grain: 0.1,
  },
  acid: {
    id: 'acid', label: 'Acid', description: 'Black with electric lime, condensed caps. Loud, club-flyer energy.',
    palette: { bg: '#0a0a0a', fg: '#f4ffe1', accent: '#c6ff1a', muted: '#7d8a66', panel: '#161a10' },
    fontDisplay: '"Anton", "Bebas Neue", sans-serif', fontBody: '"Space Grotesk", sans-serif', fontMono: '"JetBrains Mono", monospace',
    displayWeight: 400, displayCase: 'uppercase', radius: 10, grain: 0.09,
  },
  pixel: {
    id: 'pixel', label: 'Arcade', description: 'Navy and arcade yellow with pixel type. Playful explainer energy.',
    palette: { bg: '#141a3c', fg: '#f6f1d1', accent: '#ffd23f', muted: '#8a93c4', panel: '#1f2858' },
    fontDisplay: '"Press Start 2P", monospace', fontBody: '"Silkscreen", monospace', fontMono: '"Silkscreen", monospace',
    displayWeight: 400, displayCase: 'uppercase', radius: 0, grain: 0,
  },
  wire: {
    id: 'wire', label: 'Wireframe', description: 'White hairlines on black, mono labels, lots of negative space.',
    palette: { bg: '#000000', fg: '#ffffff', accent: '#ffffff', muted: '#6f6f6f', panel: '#0c0c0c' },
    fontDisplay: '"Space Grotesk", sans-serif', fontBody: '"JetBrains Mono", monospace', fontMono: '"JetBrains Mono", monospace',
    displayWeight: 500, displayCase: 'none', radius: 0, grain: 0.04,
  },
  dusk: {
    id: 'dusk', label: 'Dusk', description: 'Deep indigo, soft lavender type, amber accent. Atmospheric, cinematic timeline feel.',
    palette: { bg: '#0b0a1a', fg: '#e9e6ff', accent: '#ffb347', muted: '#8c86b8', panel: '#17152e' },
    fontDisplay: '"DM Serif Display", serif', fontBody: '"Inter", sans-serif', fontMono: '"JetBrains Mono", monospace',
    displayWeight: 400, displayCase: 'none', radius: 22, grain: 0.1,
  },
  pop: {
    id: 'pop', label: 'Creator Pop', description: 'High-contrast creator captions: white on footage, yellow highlight, heavy sans.',
    palette: { bg: '#0d0d0d', fg: '#ffffff', accent: '#ffe600', muted: '#b5b5b5', panel: '#1b1b1b' },
    fontDisplay: '"Inter", sans-serif', fontBody: '"Inter", sans-serif', fontMono: '"JetBrains Mono", monospace',
    displayWeight: 900, displayCase: 'uppercase', radius: 20, grain: 0,
  },
};

export const DEFAULT_STYLE = 'noir';

export function resolveStyle(style) {
  if (!style) return STYLE_KITS[DEFAULT_STYLE];
  if (typeof style === 'string') return STYLE_KITS[style] || STYLE_KITS[DEFAULT_STYLE];
  const base = STYLE_KITS[style.id] || STYLE_KITS[DEFAULT_STYLE];
  return { ...base, ...style, palette: { ...base.palette, ...(style.palette || {}) } };
}
