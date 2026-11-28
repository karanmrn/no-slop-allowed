// Resource governor — keeps the crew from knocking the machine over.
// Blender, a headless browser and FFmpeg encodes all want RAM and cores at once. Before a heavy
// job starts we look at what is actually free and wait (or tell the producer to take the lighter
// path) rather than pile on and push the system into swap.
import fs from 'node:fs';
import os from 'node:os';
import { sleep } from './util.js';

const NEED_MB = { blender: 950, motion: 420, ffmpeg: 260 };

export function snapshot() {
  let availMB = Math.round(os.freemem() / 1048576), swapFreeMB = null, totalMB = Math.round(os.totalmem() / 1048576);
  try {
    const m = fs.readFileSync('/proc/meminfo', 'utf8');
    const get = (k) => { const x = m.match(new RegExp(`^${k}:\\s+(\\d+) kB`, 'm')); return x ? Math.round(Number(x[1]) / 1024) : null; };
    availMB = get('MemAvailable') ?? availMB; swapFreeMB = get('SwapFree');
  } catch {}
  const cores = os.cpus().length;
  return { availMB, swapFreeMB, totalMB, load1: Math.round(os.loadavg()[0] * 10) / 10, cores, pressure: availMB < 500 ? 'high' : availMB < 1100 ? 'medium' : 'low' };
}

/**
 * Wait until there is room for a job of this kind. Resolves { ok, waitedMs, snapshot }.
 * ok=false means the machine stayed too tight: the caller should degrade (e.g. use the 2D alternative).
 */
export async function roomFor(kind, { maxWaitMs = 40000 } = {}) {
  const need = NEED_MB[kind] || 300;
  const t0 = Date.now();
  for (;;) {
    const s = snapshot();
    // swap being nearly exhausted is the real crash risk on small machines: count only a slice of it
    const usable = s.availMB + Math.min(250, Math.max(0, (s.swapFreeMB ?? 0) - 150));
    const loadOk = s.load1 < s.cores * 1.6;
    if (usable >= need && loadOk) return { ok: true, waitedMs: Date.now() - t0, snapshot: s };
    if (Date.now() - t0 > maxWaitMs) return { ok: usable >= need * 0.6, waitedMs: Date.now() - t0, snapshot: s };
    await sleep(1500);
  }
}

/** How many shots to render at once right now. */
export function parallelism() {
  const s = snapshot();
  if (s.pressure === 'high') return 1;
  return Math.max(1, Math.min(s.pressure === 'medium' ? 2 : 3, Math.floor(s.cores / 2)));
}
