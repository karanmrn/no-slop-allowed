// Format-identification regression checks for the scout (no rendering).
//   node scripts/scout-check.js
import { rank } from '../server/scout.js';
import { loadLibrary } from '../server/library.js';
const cases = [
  { name: 'wild looks on a clip → treatment carousel', brief: 'make this look insane, run it through wild pixelated looks', intake: { editType: 'treatments', format: 'human_led' }, hasFootage: true, expect: 'DfpKmB5vGmW' },
  { name: 'toothbrush explainer → drill (team regression case)', brief: 'a vertical motion-graphics explainer about how an electric toothbrush works', intake: { editType: 'motion', format: 'motion_graphics' }, hasFootage: false, expect: 'DgNncIuxUZg' },
  { name: 'founder talking about an app → presenter + proof', brief: 'I recorded myself explaining my new app, make it a proper launch reel', intake: { editType: 'talking', format: 'human_led' }, hasFootage: true, expect: ['DfsBbiwonsX', 'DgDVK5gB_Ul', 'DfcmuumNza-', 'Df2136ZTtf3'] },
  { name: 'history of an idea in dates → dated timeline', brief: 'the history of sourdough in five dates, moody and cinematic, no footage', intake: { editType: 'motion', format: 'motion_graphics' }, hasFootage: false, expect: 'Dfa0T6WpmEh' },
];
const candidates = loadLibrary();
let pass = 0;
for (const c of cases) {
  const t0 = Date.now();
  const ranked = await rank({ brief: c.brief, intake: c.intake, candidates, hasFootage: c.hasFootage });
  const top = ranked[0]; const ok = [].concat(c.expect).includes(top.ref.id); if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name}  (${Date.now() - t0}ms)`);
  for (const r of ranked.slice(0, 3)) console.log(`      ${r.ref.id}  fit ${r.fit}  signal ${r.signal.score}  score ${r.score}  [${r.format}]  ${r.why}`);
}
console.log(`${pass}/${cases.length} format checks passed`);
