import { useEffect } from './vendor/preact-htm.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const cx = (...a) => a.filter(Boolean).join(' ');

/** 0:04 — or 0:04.2 when `precise` (short cuts need tenths to be pointable). */
export function fmtTime(t, precise = false) {
  t = Math.max(0, Number(t) || 0);
  if (precise) {
    const tenths = Math.round(t * 10);
    const m = Math.floor(tenths / 600);
    const s = (tenths - m * 600) / 10;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  }
  const whole = Math.floor(t + 1e-6);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
export const isPrecise = (duration) => (duration || 0) < 20;
export const fmtRange = (r, precise) => `${fmtTime(r[0], precise)} – ${fmtTime(r[1], precise)}`;
export const fmtDur = (d) => (d == null ? '—' : d < 10 ? `${(Math.round(d * 10) / 10).toFixed(1)}s` : fmtTime(d));

export function fmtCount(n) {
  if (n == null) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e4) return Math.round(n / 1e3) + 'K';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}
export const fmtMs = (ms) => (ms == null ? '' : ms < 1000 ? `${Math.round(ms)}ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : fmtTime(ms / 1000));

export const ENGINES = {
  ffmpeg: { tag: 'FFMPEG', color: 'var(--eng-ffmpeg)' },
  motion: { tag: 'MOTION', color: 'var(--eng-html)' },
  blender: { tag: 'BLENDER', color: 'var(--eng-blender)' },
  fal: { tag: 'FAL', color: 'var(--eng-fal)' },
};
export const engine = (id) => ENGINES[id] || { tag: String(id || '').toUpperCase(), color: 'var(--text-3)' };

// tiny event bus for cross-tree intents (seek the player, focus the composer)
const handlers = new Map();
export const bus = {
  on(name, fn) { if (!handlers.has(name)) handlers.set(name, new Set()); handlers.get(name).add(fn); return () => handlers.get(name).delete(fn); },
  emit(name, payload) { (handlers.get(name) || []).forEach((fn) => fn(payload)); },
};
export function useBus(name, fn, deps = []) { useEffect(() => bus.on(name, fn), deps); }

/** Close a popover on outside pointer-down or Escape. */
export function useDismiss(ref, open, onClose) {
  useEffect(() => {
    if (!open) return;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); };
  }, [open]);
}

export const shotLabel = (id) => String(id || '').toUpperCase();
export function titleFrom(text, files) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length) return words.slice(0, 5).join(' ');
  if (files && files.length) return files[0].name.replace(/\.[a-z0-9]+$/i, '');
  return 'New edit';
}
