// Directories — public, human-curated collections of strong videos that can be read without a login.
// They give the scout a much better pool than keyword search alone: launch films founders actually
// study, and viral Instagram reels by niche. Each link is then measured with yt-dlp like any other post.
import path from 'node:path';
import { DATA_DIR, ensureDir, readJson, writeJson, hash } from './util.js';
import { timed } from './trace.js';

export const DIRECTORIES = [
  { id: 'echai-launch', name: 'eChai Videos — launch films', url: 'https://echai.ventures/videos?category=launch', serves: ['launch', 'motion'], what: 'startup launch films founders recommend' },
  { id: 'echai-explainer', name: 'eChai Videos — explainers', url: 'https://echai.ventures/videos?category=explainer', serves: ['motion'], what: 'product explainers founders recommend' },
  { id: 'flowjam-launch', name: 'Flowjam launch-video library', url: 'https://www.flowjam.com/launch-videos', serves: ['launch', 'motion'], what: 'SaaS product launch videos' },
  { id: 'revid-viral-reels', name: 'Revid viral Instagram reels', url: 'https://www.revid.ai/viral-instagram-videos', serves: ['ugc', 'talking', 'hype', 'treatments'], what: 'viral Instagram reels by niche' },
];

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

/** Read one directory page and return the post links it lists (cached for the day). */
export async function harvest(dir) {
  const cache = path.join(ensureDir(path.join(DATA_DIR, 'cache', 'directories')), `${dir.id}-${new Date().toISOString().slice(0, 10)}.json`);
  const hit = readJson(cache);
  if (hit) return hit;
  const res = await fetch(dir.url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${dir.name}: HTTP ${res.status}`);
  const html = await res.text();
  const links = new Map();
  for (const m of html.matchAll(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/|ytimg\.com\/vi\/)([A-Za-z0-9_-]{11})/g)) links.set('yt:' + m[1], { platform: 'youtube', url: `https://www.youtube.com/watch?v=${m[1]}` });
  for (const m of html.matchAll(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]{6,})/g)) links.set('ig:' + m[1], { platform: 'instagram', url: `https://www.instagram.com/reel/${m[1]}/` });
  for (const m of html.matchAll(/vimeo\.com\/(?:video\/)?(\d{6,})/g)) links.set('vm:' + m[1], { platform: 'vimeo', url: `https://vimeo.com/${m[1]}` });
  for (const m of html.matchAll(/(?:twitter|x)\.com\/(\w+)\/status\/(\d+)/g)) links.set('x:' + m[2], { platform: 'x', url: `https://x.com/${m[1]}/status/${m[2]}` });
  const out = [...links.values()].map((l) => ({ ...l, directory: dir.id, directoryName: dir.name }));
  if (out.length) writeJson(cache, out);
  return out;
}

/**
 * Measured candidates from the directories that serve this edit type.
 * `measure(url)` is the scout's fetchUrl (yt-dlp metadata). Results are cached per directory per day.
 */
export async function directoryCandidates({ editType, measure, max = 14, onLog }) {
  const dirs = DIRECTORIES.filter((d) => d.serves.includes(editType));
  const out = [];
  for (const dir of dirs) {
    const cache = path.join(ensureDir(path.join(DATA_DIR, 'cache', 'directories')), `${dir.id}-measured-${new Date().toISOString().slice(0, 10)}.json`);
    let measured = readJson(cache);
    if (!measured) {
      try {
        const links = (await timed('directory.read', { directory: dir.name, url: dir.url }, () => harvest(dir), (x) => ({ links: x.length }))).slice(0, max);
        onLog?.(`reading ${dir.name}: ${links.length} videos`);
        measured = [];
        // yt-dlp is network-bound: measure a handful at a time
        for (let i = 0; i < links.length; i += 5) {
          const batch = await Promise.all(links.slice(i, i + 5).map((l) => measure(l.url).then((r) => ({ ...r, directory: dir.id, directoryName: dir.name })).catch(() => null)));
          measured.push(...batch.filter(Boolean));
        }
        if (measured.length) writeJson(cache, measured);
      } catch (e) { onLog?.(`${dir.name} unavailable (${String(e.message).slice(0, 60)})`); measured = []; }
    }
    out.push(...measured);
  }
  const seen = new Set();
  return out.filter((r) => (seen.has(r.id) ? false : seen.add(r.id)));
}
