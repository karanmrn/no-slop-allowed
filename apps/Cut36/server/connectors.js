// Connectors — the apps on this machine the director can ask to use.
// Each has a detected state (is it installed?) and an enabled state (did the creator switch it on?).
// The director never silently works around a missing tool: if a shot needs Blender and Blender is
// off, it asks. If the creator declines, the shot falls back to its declared 2D alternative.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA_DIR, readJson, writeJson, run } from './util.js';
import { findBrowser } from '../engines/motion/index.js';

const SETTINGS = path.join(DATA_DIR, 'settings.json');

export const CONNECTOR_DEFS = [
  { id: 'ffmpeg', name: 'FFmpeg', role: 'Editor', does: 'Cuts, reframes, looks, compositing and the final mix.', core: true },
  { id: 'fal', name: 'fal', role: 'Generative + reasoning', does: 'Generated shots, music and transcription, and the director’s own thinking.', core: true },
  { id: 'motion', name: 'Brave', role: 'Motion graphics', does: 'Renders 2D motion graphics — titles, captions, charts, UI — frame by frame in a headless browser.' },
  { id: 'blender', name: 'Blender', role: '3D', does: '3D titles, wireframes, device mockups and camera moves.' },
  { id: 'scout', name: 'Web scout', role: 'Discovery', does: 'Searches for live reference edits and downloads them with their engagement numbers (yt-dlp).' },
];

export function ytdlpPath() {
  const local = path.join(ROOT, '.tools', 'yt-dlp');
  if (process.env.CUT36_YTDLP) return process.env.CUT36_YTDLP;
  if (fs.existsSync(local)) return local;
  return 'yt-dlp';
}
export function blenderBin() {
  if (process.env.CUT36_BLENDER) return process.env.CUT36_BLENDER;
  const local = path.join(ROOT, '.tools', 'blender', 'blender');
  if (fs.existsSync(local)) return local;
  for (const p of ['/usr/bin/blender', '/Applications/Blender.app/Contents/MacOS/Blender']) if (fs.existsSync(p)) return p;
  return null;
}

let detected = null;
async function ver(cmd, args, re) { try { const { stdout, stderr } = await run(cmd, args, { allowFail: true }); const m = (stdout + stderr).match(re); return m ? m[1] : 'installed'; } catch { return null; } }

export async function detectConnectors({ fresh = false } = {}) {
  if (detected && !fresh) return detected;
  const browser = findBrowser();
  const bl = blenderBin();
  const [ff, yt, blv] = await Promise.all([
    ver('ffmpeg', ['-version'], /ffmpeg version (\S+)/),
    ver(ytdlpPath(), ['--version'], /(\d{4}\.\d+\.\d+\S*)/),
    bl ? ver(bl, ['--version'], /Blender (\S+)/) : null,
  ]);
  const browserName = !browser ? null : /brave/i.test(browser) ? 'Brave' : /edge/i.test(browser) ? 'Edge' : /chromium/i.test(browser) ? 'Chromium' : 'Chrome';
  detected = {
    ffmpeg: { installed: !!ff, version: ff, path: 'ffmpeg' },
    fal: { installed: !!process.env.FAL_KEY, version: process.env.FAL_KEY ? 'key set' : null, hint: 'Add FAL_KEY to .env' },
    motion: { installed: !!browser, version: browserName, path: browser, name: browserName || 'Browser', hint: 'Install Chrome, Brave or Chromium' },
    blender: { installed: !!blv, version: blv, path: bl, hint: 'Install Blender, or set CUT36_BLENDER' },
    scout: { installed: !!yt, version: yt, path: ytdlpPath(), hint: 'Install yt-dlp' },
  };
  return detected;
}

export function loadSettings() {
  const s = readJson(SETTINGS, {}) || {};
  return { autonomous: s.autonomous ?? false, connectors: { ffmpeg: true, fal: true, motion: false, blender: false, scout: false, ...(s.connectors || {}) }, quality: s.quality || 'draft' };
}
export function saveSettings(patch) {
  const cur = loadSettings();
  const next = { ...cur, ...patch, connectors: { ...cur.connectors, ...(patch.connectors || {}) } };
  writeJson(SETTINGS, next);
  return next;
}

export async function connectorStates() {
  const det = await detectConnectors();
  const s = loadSettings();
  // Unattended runs (the brief runner) may use every installed tool: nobody is there to ask.
  const all = process.env.CUT36_UNATTENDED === '1';
  return CONNECTOR_DEFS.map((d) => ({ ...d, name: det[d.id].name || d.name, installed: det[d.id].installed, version: det[d.id].version, hint: det[d.id].hint || null, enabled: !!det[d.id].installed && (d.core || all ? true : !!s.connectors[d.id]) }));
}
export async function isEnabled(id) { return (await connectorStates()).find((c) => c.id === id)?.enabled || false; }
export function setConnector(id, enabled) { return saveSettings({ connectors: { [id]: !!enabled } }); }
