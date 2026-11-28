// Project + upload store. Every edit is a project: a folder with its thread, plan, assets and renders.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline as pipe } from 'node:stream/promises';
import { DATA_DIR, PROJECTS_DIR, LIBRARY_DIR, ensureDir, readJson, writeJson, uid, slug } from './util.js';
import { probe, thumbnail, contactSheet } from '../engines/ffmpeg/core.js';
import { transcribe, falAvailable } from './fal.js';

const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

/** Absolute path → URL the UI can load. */
export function mediaUrl(abs) {
  if (!abs) return null;
  const a = path.resolve(abs);
  if (a.startsWith(LIBRARY_DIR + path.sep)) return '/refs/' + path.relative(LIBRARY_DIR, a).split(path.sep).map(encodeURIComponent).join('/');
  if (a.startsWith(DATA_DIR + path.sep)) return '/media/' + path.relative(DATA_DIR, a).split(path.sep).map(encodeURIComponent).join('/');
  return null;
}

// ---------- uploads ----------
const prepJobs = new Map(); // uploadId → { sheet: Promise, transcript: Promise }

export async function saveUpload(stream, filename) {
  const id = 'u_' + uid(8);
  const dir = ensureDir(path.join(UPLOADS_DIR, id));
  const safe = path.basename(String(filename || 'file')).replace(/[^\w.\- ()]+/g, '_').slice(0, 120) || 'file';
  const file = path.join(dir, safe);
  await pipe(stream, fs.createWriteStream(file));
  const meta = await probe(file).catch(() => null);
  if (!meta || meta.kind === 'unknown') { fs.rmSync(dir, { recursive: true, force: true }); throw new Error('That file is not a video, image or audio file I can read.'); }
  const thumbFile = meta.kind === 'audio' ? null : await thumbnail(file, path.join(dir, 'thumb.jpg'), { t: Math.min(1, meta.duration * 0.3), width: 360 }).catch(() => null);
  const rec = { id, name: safe, kind: meta.kind, path: file, duration: meta.kind === 'image' ? null : meta.duration, width: meta.width, height: meta.height, hasAudio: meta.hasAudio, thumbFile, createdAt: new Date().toISOString() };
  writeJson(path.join(dir, 'meta.json'), rec);
  startPrep(rec);
  return rec;
}
export const getUpload = (id) => (/^u_[a-f0-9]+$/.test(id) ? readJson(path.join(UPLOADS_DIR, id, 'meta.json')) : null);
export const publicUpload = (u) => ({ id: u.id, name: u.name, kind: u.kind, duration: u.duration, width: u.width, height: u.height, thumb: mediaUrl(u.thumbFile), url: mediaUrl(u.path) });

/**
 * Speculative prep: the moment a clip lands we start looking at it and listening to it,
 * so by the time the creator presses Enter the director already has frames and a transcript.
 */
export function startPrep(u) {
  if (prepJobs.has(u.id) || u.kind !== 'video') return prepJobs.get(u.id);
  const dir = path.dirname(u.path);
  const n = 6; const times = Array.from({ length: n }, (_, i) => Math.max(0.05, (u.duration * (i + 0.5)) / n));
  const sheet = contactSheet(u.path, times, path.join(dir, 'sheet.jpg'), { cols: 3, cellW: 260 }).catch(() => null);
  const transcript = u.hasAudio && falAvailable()
    ? (async () => { const cached = readJson(path.join(dir, 'transcript.json')); if (cached) return cached; const t = await transcribe(u.path, { workDir: dir }); writeJson(path.join(dir, 'transcript.json'), t); return t; })().catch((e) => ({ text: '', words: [], error: e.message }))
    : Promise.resolve({ text: '', words: [] });
  const job = { sheet, transcript };
  prepJobs.set(u.id, job);
  return job;
}

// ---------- projects ----------
const pfile = (id) => path.join(PROJECTS_DIR, id, 'project.json');
export const projectDir = (id) => path.join(PROJECTS_DIR, id);
export const planFile = (id) => path.join(PROJECTS_DIR, id, 'plan.json');

export function createProject({ brief, uploads = [], autonomous }) {
  const id = 'p_' + uid(8);
  const now = new Date().toISOString();
  const assets = uploads.map((uidStr, i) => getUpload(uidStr)).filter(Boolean).map((u, i) => ({ id: 'a' + (i + 1), uploadId: u.id, name: u.name, kind: u.kind, path: u.path, duration: u.duration, width: u.width, height: u.height, hasAudio: u.hasAudio, thumbFile: u.thumbFile }));
  const provisional = (brief || '').trim().split(/\s+/).slice(0, 5).join(' ') || (assets[0] ? assets[0].name.replace(/\.[^.]+$/, '') : 'Untitled edit');
  const p = { id, title: provisional, createdAt: now, updatedAt: now, brief: brief || '', autonomous: !!autonomous, status: 'running', state: 'intake', format: null, editType: null,
    assets, reference: null, shots: [], versions: [], thread: [], timing: { transitions: [], totalMs: 0 } };
  ensureDir(projectDir(id));
  saveProject(p);
  return p;
}
export function saveProject(p) { p.updatedAt = new Date().toISOString(); writeJson(pfile(p.id), p); }
export const loadProject = (id) => (/^p_[a-f0-9]+$/.test(id) ? readJson(pfile(id)) : null);
/** "Delete" never destroys work: the project folder is moved to the trash folder and can be put back by hand. */
export function deleteProject(id) {
  if (!/^p_[a-f0-9]+$/.test(id) || !fs.existsSync(projectDir(id))) return null;
  const dest = path.join(ensureDir(path.join(DATA_DIR, 'trash')), `${id}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.renameSync(projectDir(id), dest);
  return dest;
}

export function publicProject(p) {
  return { ...p, assets: p.assets.map((a) => ({ id: a.id, name: a.name, kind: a.kind, duration: a.duration, width: a.width, height: a.height, thumb: mediaUrl(a.thumbFile), url: mediaUrl(a.path) })) };
}
export function projectRow(p) {
  const lastShotThumb = [...(p.shots || [])].find((s) => s.thumb)?.thumb || null;
  return { id: p.id, title: p.title, status: p.status, updatedAt: p.updatedAt, format: p.format, versions: (p.versions || []).length, thumb: lastShotThumb || mediaUrl(p.assets?.[0]?.thumbFile) || p.reference?.thumb || null };
}
export function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  return fs.readdirSync(PROJECTS_DIR).map((id) => loadProject(id)).filter(Boolean).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}
export { prepJobs };
