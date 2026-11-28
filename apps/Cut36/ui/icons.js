// Hand-written 16px icons, 1.5px stroke. No emoji, no icon font.
import { html } from './vendor/preact-htm.js';

const P = {
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
  plug: '<path d="M6 2.5v3M10 2.5v3M4.5 5.5h7V8a3.5 3.5 0 0 1-7 0zM8 11.5V14"/>',
  up: '<path d="M8 12.5v-9M4 7.5l4-4 4 4"/>',
  stop: '<rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="currentColor" stroke="none"/>',
  compose: '<path d="M13 8.5V12a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12V5a1.5 1.5 0 0 1 1.5-1.5H8"/><path d="M11.8 2.6a1.1 1.1 0 0 1 1.6 1.6L8.5 9.1l-2 .4.4-2z"/>',
  sidebar: '<rect x="2.5" y="3" width="11" height="10" rx="2"/><path d="M6.5 3v10"/>',
  dots: '<circle cx="3.5" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r="1" fill="currentColor" stroke="none"/>',
  check: '<path d="M3.5 8.5l3 3 6-6.5"/>',
  x: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  alert: '<circle cx="8" cy="8" r="5.75"/><path d="M8 5v3.5M8 10.9v.1"/>',
  flag: '<path d="M8 2.75l5.5 9.75h-11z"/><path d="M8 6.5v2.75M8 10.9v.1"/>',
  skip: '<path d="M4.5 8h7"/>',
  play: '<path d="M5.25 3.5v9l7.25-4.5z" fill="currentColor"/>',
  pause: '<path d="M5.5 3.75v8.5M10.5 3.75v8.5" stroke-width="2.25"/>',
  volume: '<path d="M2.75 6.5h2l3-2.5v8l-3-2.5h-2z"/><path d="M10.5 6a3 3 0 0 1 0 4M12.25 4.25a5.5 5.5 0 0 1 0 7.5"/>',
  mute: '<path d="M2.75 6.5h2l3-2.5v8l-3-2.5h-2z"/><path d="M10.75 6.5l3 3M13.75 6.5l-3 3"/>',
  compare: '<rect x="2" y="3" width="5" height="10" rx="1.25"/><rect x="9" y="3" width="5" height="10" rx="1.25"/>',
  download: '<path d="M8 2.5v8M4.5 7.25L8 10.75l3.5-3.5M3 13.5h10"/>',
  share: '<path d="M8 10V2.5M5 5.25l3-3 3 3M3.5 8.5V12A1.5 1.5 0 0 0 5 13.5h6a1.5 1.5 0 0 0 1.5-1.5V8.5"/>',
  link: '<path d="M6.9 9.1a2.75 2.75 0 0 0 3.9 0l2-2a2.75 2.75 0 0 0-3.9-3.9l-.65.65"/><path d="M9.1 6.9a2.75 2.75 0 0 0-3.9 0l-2 2a2.75 2.75 0 0 0 3.9 3.9l.65-.65"/>',
  film: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M5.5 3v10M10.5 3v10M2.5 8h3M10.5 8h3"/>',
  bolt: '<path d="M8.9 2L3.75 9h3.75l-.6 5 5.35-7.25H8.4z"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  right: '<path d="M6 4l4 4-4 4"/>',
  grid: '<rect x="2.5" y="2.5" width="4.5" height="6.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4" rx="1"/><rect x="2.5" y="11" width="4.5" height="2.5" rx="1"/><rect x="9" y="8.5" width="4.5" height="5" rx="1"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5"/>',
  rename: '<path d="M11 2.8a1.2 1.2 0 0 1 1.75 1.7L5.5 12l-2.5.6.6-2.5z"/>',
  retry: '<path d="M13 8a5 5 0 1 1-1.5-3.5M13 3v2.5h-2.5"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>',
  audio: '<path d="M6 11.5V3.5l6-1v8"/><circle cx="4.5" cy="11.5" r="1.5"/><circle cx="10.5" cy="10.5" r="1.5"/>',
  image: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.5 10.5l3-3 3 3 2-2 3 3"/>',
};

export function Icon({ name, size = 16, cls = '' }) {
  return html`<svg class=${'ic ' + cls} width=${size} height=${size} viewBox="0 0 16 16" fill="none" stroke="currentColor"
    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
    dangerouslySetInnerHTML=${{ __html: P[name] || '' }} />`;
}

export const Spinner = ({ size = 14 }) => html`<span class="spin" style=${`width:${size}px;height:${size}px`} role="status" aria-label="Working"></span>`;
