// Run the edit analyst over every reference in the library (cached; --force to redo, or pass ids).
import { loadLibrary, analyzeReference } from '../server/library.js';

const force = process.argv.includes('--force');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const refs = loadLibrary().filter((r) => !only.length || only.includes(r.id));
let done = 0;
// two at a time: scene detection is CPU-bound, the vision call is network-bound
const queue = [...refs];
async function worker() {
  while (queue.length) {
    const r = queue.shift();
    const t0 = Date.now();
    try {
      const a = await analyzeReference(r, { force });
      console.log(`     format: ${a.format?.name} — serves ${a.format?.serves?.join('/')} — ${a.format?.mechanic}`);
      console.log(`[${++done}/${refs.length}] ${r.id}  ${a.category.padEnd(15)} ${String(a.shotCount).padStart(3)} shots  median ${a.pacing.median}s  mix ${JSON.stringify(a.engineMix)}  (${((Date.now() - t0) / 1000).toFixed(1)}s)  ${r.title}`);
    } catch (e) { console.log(`[${++done}/${refs.length}] ${r.id}  FAILED: ${e.message}`); }
  }
}
await Promise.all([worker(), worker()]);
console.log('ANALYSIS_DONE');
