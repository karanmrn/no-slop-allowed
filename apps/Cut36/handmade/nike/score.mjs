// handmade/nike/score.mjs — the score for handmade/nike/film.mjs. 15.000 s, 120 BPM, F minor.
//
//   nice node handmade/audio/synth.mjs handmade/nike/score.mjs --out handmade/out/nike-score.wav
//   node handmade/audio/verify.mjs handmade/out/nike-score.wav handmade/nike/score.mjs      (measures sync, loudness, spectrum, stereo)
//
// Every time the PICTURE dictates is in HITS, below. Retime the film -> change the numbers here -> render again.
// Nothing further down contains a picture time: the music is written against HITS and the 120 BPM grid (kick on
// every whole second, backbeat on the half, hats on sixteenths). Arrays may grow or shrink. Where the two disagree
// the picture wins:
//   - every cut lands on a kick, every hit in HITS has its own sound on its own sample;
//   - a grid drum within 70 ms of a picture hit is dropped (that hit plays the beat instead);
//   - a grid drum within 30 ms of a light picture tick (the strobe) moves onto the tick.
// Two entries are NOT on the timing sheet; they were read from film.mjs and confirmed as picture changes in the
// silent render: springThrow and ringPulses. Set them to null / [] to remove their sounds.
import { note, hz } from '../audio/synth.mjs';

export const HITS = {
  // picture edit points, cut 1 .. cut 13
  cuts: [0.00, 1.00, 2.00, 3.10, 4.00, 5.10, 6.00, 7.00, 8.00, 9.00, 10.10, 11.10, 13.00],
  // cut 1 · cream card, the word punches in
  letters: [0.00, 0.10, 0.20, 0.30],      // four giant letters, left to right
  stamp: [0.36, 0.41, 0.46],              // the stamp flickers twice, then stays
  stampOn: 0.033,                          // how long each flicker shows (the shutter's second click is the stamp going off)
  zoomWhoosh: [0.52, 1.15],               // pull-back, then the zoom into the stamp
  // cut 2 · the porthole
  punchThrough: 1.15,
  glanceRiser: [1.30, 1.57],              // the eyes glance 1.30-1.47; the riser holds on to the shatter
  shatter: 1.57,                          // glass + flash
  // cut 3 · black field
  footsteps: [2.19, 2.40],
  crouch: [2.40, 2.50],
  slide: [2.50, 2.90],                    // launch, then scraping through to the end
  whipPan: [2.90, 3.10],
  // cut 4 · triptych
  panels: [3.10, 3.15, 3.20],             // left, middle, right
  pops: [3.20, 3.25, 3.30],               // the three figures
  // cut 5 · ring of type
  snapZoom: [4.60, 4.74],
  zoomHit: 4.74,                          // then a held close-up to the cut
  // cut 6 · AIR
  slash: 5.12,
  shoeLand: 5.30,                         // the biggest thud so far
  spring: { hz: 2.4, settle: 0.19, until: 5.72 },   // the letter's wobble: rate, decay time constant, end
  rebound: { hz: 3.2, settle: 0.09 },     // its ring after the throw
  springThrow: 5.80,                      // NOT on the timing sheet: film.mjs cut6 L1 — the letter throws the shoe back up (screen shake). null = no sound
  // cut 7 · outline type, stroboscopic run
  outline: [6.00, 6.50],                  // RUN, FAST
  strobe: { from: 6.00, to: 7.00, every: 0.105 },
  // cut 8 · the barrage
  barrage: [7.000, 7.0833, 7.1667, 7.250, 7.3333, 7.4167, 7.500, 7.5833, 7.6667, 7.750, 7.8333, 7.9167],
  strikes: [7.667],          // sneaker foot-strikes
  // cut 9 · wireframe city
  lock: 8.50,                             // target lock; data read-outs follow
  // cut 10 · through the panes
  bursts: [9.00, 9.20, 9.40, 9.60],       // rising in pitch
  wipe: [9.84, 10.12],                    // the giant sneaker crosses right to left
  // cut 11 · posters
  posters: [10.100, 10.145, 10.190, 10.235],
  flicker: [10.267, 10.434, 10.601, 10.768, 10.935],
  // cut 12 · the hero
  heroSteps: [11.18, 11.40],
  dip: [11.415, 11.48],                    // near silence, a reverse swell
  shockwave: 11.48,                       // the loudest moment of the film
  ringPulses: [],           // NOT on the timing sheet: film.mjs cut12 steps the ring colours every 1/3 s after the shockwave — two full-frame jumps in the render. [] = a plain tail
  whiteout: [12.70, 12.95],
  // cut 13 · the logo card
  logoHit: 13.00,                         // the stinger starts here
  ghostSwell: [13.32, 13.62],
  bar: 13.64,
  sweep: [13.92, 14.34],
  mark: [14.55, 14.62],                   // the brand mark draws on
  glitch: [14.40, 14.55],
  end: 15.00,                             // true silence from 50 ms before this
};

/** every instant in HITS that must be heard on its frame: [{ name, t, light }]. Used by the score and by verify.mjs.
 *  light = a tick-sized event (the strobe): it must sound, but it does not push grid drums out of its way */
export function syncPoints(H = HITS) {
  const P = [], add = (name, t, light = false) => t !== null && t !== undefined && P.push({ name, t: +(+t).toFixed(4), light }), each = (name, a, light) => a.forEach((t, i) => add(`${name}[${i}]`, t, light));
  each('letters', H.letters); each('stamp', H.stamp); add('punchThrough', H.punchThrough); add('shatter', H.shatter);
  each('footsteps', H.footsteps); add('slide.launch', H.slide[0]); each('panels', H.panels); each('pops', H.pops);
  add('zoomHit', H.zoomHit); add('slash', H.slash); add('shoeLand', H.shoeLand); add('springThrow', H.springThrow);
  each('outline', H.outline); each('strobe', strobeTimes(H), true); each('barrage', H.barrage); each('strikes', H.strikes);
  add('lock', H.lock); each('bursts', H.bursts); each('posters', H.posters); each('flicker', H.flicker);
  each('heroSteps', H.heroSteps); add('shockwave', H.shockwave); each('ringPulses', H.ringPulses || []); add('logoHit', H.logoHit); add('bar', H.bar); add('mark', H.mark[0]); add('glitch', H.glitch[0]);
  // every cut is a hit of its own, unless one of the hits above already sits exactly on it
  H.cuts.forEach((c, i) => { if (!P.some((p) => Math.abs(p.t - c) < 0.002)) add(`cut${i + 1}`, c); });
  return P.sort((a, b) => a.t - b.t);
}
function strobeTimes(H) { const out = []; for (let k = 0; H.strobe.from + k * H.strobe.every < H.strobe.to - 1e-6; k++) out.push(+(H.strobe.from + k * H.strobe.every).toFixed(4)); return out; }

// ───────────────────────── harmony: F minor, one chord per cut ─────────────────────────
const N = (s) => s.split(' ').map(note);
const CH = {
  Fm: N('F3 C4 Eb4 G4 Ab4 C5'),            // i (add9)
  Db: N('Db3 Ab3 C4 Eb4 F4 Ab4'),          // VI maj9 — where both drops land
  DbHi: N('Db3 Ab3 C4 F4 Ab4 C5 Eb5'),
  Eb: N('Eb3 Bb3 Eb4 F4 G4 Bb4'),          // VII add9
  Cm: N('C3 G3 Bb3 Eb4'),                  // v7 — the wait before the hero
  hero: N('F2 C3 F3 Ab3 C4 Eb4 G4 C5 Eb5 G5'),   // the tonic, finally, with everything
};

export default {
  bpm: 120, duration: HITS.end, seed: 36,
  master: { lufs: -14, ceiling: -1.0, clip: 3, fade: Math.max(0.15, HITS.end - 0.05 - HITS.glitch[1]), tail: 0.05 },   // the bells ring until the fade takes them, 50 ms of zeros at the end

  build(S) {
    const H = HITS, C = H.cuts, s16 = S.beat / 4;
    const SYNC = syncPoints(H);
    // the grid gives way to the picture: nothing from the grid within `guard` of a picture hit, unless exactly on it
    const free = (t, guard = 0.07) => SYNC.every((p) => p.light || Math.abs(p.t - t) >= guard || Math.abs(p.t - t) < 0.002);
    // ...and a grid note that falls within 30 ms of a light picture tick moves onto it, so the two never flam
    const snap = (t) => SYNC.find((p) => p.light && Math.abs(p.t - t) < 0.03)?.t ?? t;
    // one kick / one backbeat per 30 ms, whoever asks first (picture hits are placed before the grid in each cut)
    const placed = { kick: [], snare: [] }, once = (kind, t) => !placed[kind].some((u) => Math.abs(u - t) < 0.03) && placed[kind].push(t);
    const kick = (t, o = {}) => once('kick', t) && S.kick(t, { f0: hz(note('F1')), ...o });   // the kick is tuned to the tonic
    const snare = (t, { clap = true, ...o } = {}) => once('snare', t) && (S.snare(t, o), clap && S.clap(t, { gain: (o.gain ?? 1) * 0.5, send: { room: 0.15 } }));
    // a cut lands on a kick. If the picture hits again within 35 ms, the kick stays dull so that hit keeps the bright edge
    const cutKick = (i, o = {}) => kick(C[i], SYNC.some((p) => p.t - C[i] > 0.002 && p.t - C[i] <= 0.035) ? { ...o, click: 0.2 } : o);
    const impact = (t, o = {}) => S.impact(t, { f: hz(note('F1')), ...o });                     // ...and so is every boom, so the two add up instead of beating
    const groove = (from, to, { k = 0.9, s = 0.85, push = 0, hat = 0.32, open = 0 } = {}) => {
      if (k) S.grid(from, to, 1, (t) => free(t) && kick(snap(t), { gain: k }));
      if (s) S.grid(from, to, 1, (t) => free(t) && snare(snap(t), { gain: s }), 0.5);
      if (push) S.grid(from, to, 1, (t) => free(t) && kick(snap(t), { gain: push, decay: 0.26 }), 0.75);
      if (hat) S.grid(from, to, s16, (t, i) => free(t, 0.035) && S.hat(t, { gain: hat * [1, 0.5, 0.75, 0.5][((i % 4) + 4) % 4], pan: i % 2 ? 0.3 : -0.2 }));
      if (open) S.grid(from, to, 0.5, (t) => free(t) && S.hat(t, { open: true, decay: 0.16, gain: open, pan: 0.2 }), 0.25);
    };
    const roll = (from, to, step, g0, g1) => S.grid(from, to, step, (t) => free(t, 0.04) && S.snare(t, { gain: g0 + ((g1 - g0) * (t - from)) / (to - from), decay: 0.09, body: 0.5 }));

    S.reverb('hall', { t60: 2.0, damp: 6500, predelay: 0.018, hp: 280, gain: 0.9 });
    S.reverb('room', { t60: 0.5, damp: 5200, predelay: 0.004, hp: 320, size: 0.55, gain: 0.9 });
    S.reverb('cold', { t60: 4, damp: 9000, predelay: 0.03, hp: 350, size: 1.3, gain: 0.9 });   // the logo card only
    S.bus('drums', { gain: 0.9, drive: 1.3 });
    S.bus('bass', { gain: 0.8, duck: { by: 'kick', depth: 0.55, hold: 0.03, release: 0.14 } });
    S.bus('music', { gain: 0.62, hp: 150, duck: { by: 'kick', depth: 0.6, hold: 0.02, release: 0.22 } });   // chords pump under the kick
    S.bus('fx', { gain: 0.85, drive: 1.4 });   // picture-locked sound design
    S.bus('lift', { gain: 1, hp: 180, drive: 1.5 });   // risers, swells, whooshes
    S.bus('logo', { gain: 1.3 });

    // ── cut 1 · the word punches in ───────────────────────────────────────────────
    cutKick(0, { gain: 0.9 });
    S.sub(C[0], { note: 'F1', dur: 0.1, decay: 0.3, gain: 0.7 });
    const arp = N('F4 Ab4 C5 Eb5');                       // each letter is a chord tone: the word spells Fm7
    H.letters.forEach((t, i) => {
      S.slam(t, { f: 50 + 7 * i, tok: 1500 + 300 * i, gain: 0.8 + 0.06 * i, pan: -0.45 + 0.3 * i });
      S.stab(t, { notes: [arp[i % 4] - 12, arp[i % 4]], dur: 0.06, r: 0.03, voices: 3, cut: [5200, 1200], gain: 0.5, send: { room: 0.2 } });
    });
    H.stamp.slice(0, -1).forEach((t, i) => S.shutter(t, { gap: H.stampOn, f: 3600 + 400 * i, gain: 1.1, pan: 0.35 }));   // on, off; on, off
    S.slam(H.stamp.at(-1), { f: 95, f1: 260, decay: 0.07, tok: 2600, gain: 0.6, pan: 0.35 });                      // and it lands
    S.blip(H.stamp.at(-1), { note: 'C6', dur: 0.03, gain: 0.22, pan: 0.35, send: { room: 0.2 } });
    S.whoosh(H.zoomWhoosh[0], H.zoomWhoosh[1], { f: [220, 3600, 3600], peak: 0.94, pan: [-0.3, 0.35], gain: 1 });
    S.revCymbal(H.zoomWhoosh[1], 0.45, { gain: 0.4 });

    // ── cut 2 · punch through, the glance, the shatter ────────────────────────────
    cutKick(1, { gain: 0.75, decay: 0.3 });
    kick(H.punchThrough, { gain: 1 });
    impact(H.punchThrough, { size: 0.55, tail: 0.8, gain: 0.8, send: { hall: 0.2 } });
    S.sub(H.punchThrough, { note: 'Db2', dur: 0.13, decay: 0.4, gain: 0.8 });
    S.stab(H.punchThrough, { notes: CH.Db, dur: 0.12, gain: 0.8, send: { hall: 0.25 } });
    S.riser(H.glanceRiser[0], H.glanceRiser[1], { f: [600, 9000], tone: [hz(note('F4')), hz(note('F6'))], curve: 1.6, gain: 0.5 });
    S.shatter(H.shatter, { pings: 34, spread: 0.4, gain: 1, send: { hall: 0.25 } });
    kick(H.shatter, { gain: 0.8 }); snare(H.shatter, { gain: 0.8 });
    S.sub(H.shatter, { note: 'Eb2', dur: 0.2, decay: 0.5, gain: 0.85 });
    S.downlifter(H.shatter, Math.min(0.42, C[2] - H.shatter), { gain: 0.3 });
    if (C[2] - H.shatter > 0.3) S.stutter(C[2] - 3 * (s16 / 2), { bus: 'fx', slice: s16 / 2, repeats: 3, from: H.shatter, decay: 0.85 });   // glitch fill: the break re-fires in 32nds

    // ── cut 3 · black field: the walk-in, the power-slide ─────────────────────────
    cutKick(2, { gain: 0.9, decay: 0.5 });
    S.sub(C[2], { note: 'F1', drop: 5, glide: 0.06, dur: Math.max(0.1, H.crouch[0] - C[2]), decay: 1.4, drive: 1.6, gain: 0.75 });
    H.footsteps.forEach((t, i) => S.step(t, { weight: 1, slap: 0.4, gain: 1.3, pan: -0.5 + 0.2 * i, send: { room: 0.3 } }));
    S.revCymbal(H.crouch[1], Math.max(0.15, (H.crouch[1] - H.crouch[0]) * 2.5), { gain: 0.25 });   // the crouch: a breath in
    const [sl0, sl1] = H.slide;
    kick(sl0, { gain: 0.95 }); snare(sl0, { gain: 0.6 });
    S.whoosh(sl0, sl0 + 0.4, { f: [5200, 1900, 500], peak: 0.06, shape: [1, 1.4], pan: [-0.7, 0.6], gain: 1.2, bus: 'fx' });
    S.bass(sl0, { note: 'C2', dur: sl1 - sl0 - 0.04, cut: [450, 3400], q: 2, drive: 3, wob: 8, wobDepth: 0.8, gain: 0.9 });   // the dominant, growling open
    S.scrape(sl0 + 0.03, sl1, { pan: [-0.5, 0.5], gain: 1 });
    S.grid(sl0 + 0.1, H.whipPan[0], s16, (t, i) => free(t, 0.035) && S.hat(t, { gain: 0.2, pan: i % 2 ? 0.3 : -0.2 }));
    roll(sl0 + 0.2, H.whipPan[1], s16, 0.3, 0.6);
    S.whoosh(H.whipPan[0], H.whipPan[1], { f: [700, 5200, 5200], peak: 0.92, pan: [0.8, -0.8], gain: 0.7 });
    S.revCymbal(H.whipPan[1], 0.3, { gain: 0.3 });

    // ── cut 4 · DROP 1: the triptych slams in ─────────────────────────────────────
    const [p0] = H.panels;
    kick(p0, { gain: 1 });
    impact(p0, { size: 0.6, crack: 0.3, tail: 0.9, gain: 0.65, send: { hall: 0.2 } });
    H.panels.forEach((t, i) => { S.slam(t, { f: 56 + 8 * i, tok: 1700 + 500 * i, click: i ? 1.5 : 0.7, gain: i ? 1 : 0.9, pan: -0.5 + 0.5 * i, duck: i ? 0.7 : 0 }); if (i) S.tick(t, { f: 4200 + 1100 * i, decay: 0.02, gain: 0.7, pan: -0.5 + 0.5 * i }); });
    S.stab(p0, { notes: CH.DbHi, dur: 0.33, cut: [9000, 1800], cutTime: 0.25, gain: 0.9, send: { hall: 0.2 } });
    S.bass(p0, { note: 'Db2', dur: 0.3, cut: [2200, 400], cutTime: 0.12, gain: 1 });
    H.pops.forEach((t, i) => { S.pluck(t, { note: note('C5') + [0, 3, 8][i % 3], gain: 0.9, pan: -0.5 + 0.5 * i, bus: 'fx', send: { room: 0.25 } }); S.tick(t, { f: 5000 + 1500 * i, decay: 0.02, gain: 0.8, pan: -0.5 + 0.5 * i }); });
    groove(p0 + 0.15, C[4], { push: 0.85 });
    S.grid(p0 + 0.3, C[4], 0.25, (t, i) => free(t) && S.stab(t, { notes: CH.Db, dur: 0.09, gain: i % 2 ? 0.75 : 0.55, send: { hall: 0.12 } }));   // chord chops on the eighths
    S.grid(p0 + 0.3, C[4], 1, (t) => free(t) && S.bass(t, { note: 'Db2', dur: 0.2, cut: [1800, 400], cutTime: 0.1, gain: 0.9 }), 0.75);
    S.stutter(C[4] - s16, { bus: 'master', slice: s16 / 2, repeats: 2, from: C[4] - 2 * s16, gain: 0.7, decay: 0.6 });       // glitch into the cut: the pickup re-fires in 32nds

    // ── cut 5 · the ring of type: lighter groove, then the snap-zoom ──────────────
    cutKick(4, { gain: 0.95, decay: 0.3 });
    S.sub(C[4], { note: 'Eb2', dur: 0.16, decay: 0.4, gain: 0.6 });
    S.stab(C[4], { notes: CH.Eb, dur: Math.max(0.1, H.snapZoom[0] - C[4] - 0.08), cut: [2600, 900], cutTime: 0.3, gain: 0.45, send: { hall: 0.2 } });
    const ring = N('Bb4 Eb5 G5 F5 Bb5 G5 Eb5 F5');
    S.grid(C[4], H.snapZoom[0], s16, (t, i) => S.pluck(t, { note: ring[((i % 8) + 8) % 8], gain: 0.42, pan: i % 2 ? 0.45 : -0.45, send: { hall: 0.25 } }));
    groove(C[4] + 0.05, H.snapZoom[0], { k: 0, s: 0, hat: 0.22, open: 0.2 });
    S.grid(C[4], H.snapZoom[0], 1, (t) => free(t) && S.clap(t, { gain: 0.55, send: { room: 0.2 } }), 0.5);
    S.grid(C[4], H.snapZoom[0], 1, (t) => free(t) && S.sub(t, { note: 'Eb2', dur: 0.1, decay: 0.3, gain: 0.5 }), 0.375);
    S.riser(H.snapZoom[0], H.snapZoom[1], { f: [800, 10000], tone: [hz(note('C5')), hz(note('C7'))], curve: 1.4, gain: 0.45 });
    S.whoosh(H.snapZoom[0], H.snapZoom[1], { f: [400, 5000, 5000], peak: 0.95, pan: [0, 0], gain: 0.4 });
    kick(H.zoomHit, { gain: 0.95 });
    impact(H.zoomHit, { size: 0.5, tail: 0.7, gain: 0.75, send: { hall: 0.2 } });
    S.clap(H.zoomHit, { gain: 0.5, send: { hall: 0.2 } });
    S.sub(H.zoomHit, { note: 'F1', dur: 0.3, decay: 0.7, gain: 0.85 });
    S.stab(H.zoomHit, { notes: CH.Fm, dur: Math.max(0.1, C[5] - H.zoomHit - 0.05), cut: [8000, 700], cutTime: 0.2, gain: 0.9, send: { hall: 0.3 } });   // the held close-up: the chord hangs, no drums
    S.revCymbal(H.slash, 0.3, { gain: 0.25 });

    // ── cut 6 · AIR: the slash, the shoe lands, the letter springs ────────────────
    cutKick(5, { gain: 0.8, decay: 0.22 });
    kick(H.slash, { gain: 0.65, decay: 0.22 });                 // only sounds if the slash is retimed well clear of the cut
    S.whoosh(H.slash, H.slash + 0.14, { f: [9000, 5000, 900], peak: 0.04, q: 2, shape: [1, 2], air: 0.5, pan: [-0.8, 0.8], gain: 1.4, bus: 'fx' });
    S.hat(H.slash, { open: true, decay: 0.12, tune: 1.3, gain: 0.7 });
    S.tick(H.slash, { f: 6800, decay: 0.06, gain: 0.8, pan: -0.4 });                                 // the blade's edge
    kick(H.shoeLand, { gain: 0.9, decay: 0.5 });
    impact(H.shoeLand, { size: 0.8, tail: 1.0, gain: 0.65, send: { hall: 0.25 } });
    S.sub(H.shoeLand, { note: 'F1', glide: 0.05, dur: 0.36, decay: 0.9, gain: 0.8 });
    S.step(H.shoeLand, { weight: 1.3, squeak: 0.6, gain: 0.9 });
    S.stab(H.shoeLand, { notes: CH.Fm, dur: 0.14, gain: 0.7, send: { hall: 0.2 } });
    S.boing(H.shoeLand, { note: 'G3', wobble: H.spring.hz, settle: H.spring.settle, dur: H.spring.until - H.shoeLand, depth: 6, gain: 0.6, send: { room: 0.2 } });
    groove(H.shoeLand + 0.15, C[6], { k: 0, s: 0, hat: 0.18 });
    S.grid(H.shoeLand + 0.1, C[6], 1, (t) => free(t) && S.clap(t, { gain: 0.5, send: { room: 0.2 } }), 0.5);
    S.grid(H.shoeLand + 0.1, C[6], 1, (t) => free(t) && kick(t, { gain: 0.8, decay: 0.26 }), 0.75);
    if (H.springThrow !== null) {                          // the letter throws the shoe: a spring let go, upward
      snare(H.springThrow, { gain: 0.6, decay: 0.12 });
      S.boing(H.springThrow, { note: 'G4', wobble: H.rebound.hz, settle: H.rebound.settle, depth: 5, dur: Math.max(0.08, C[6] - H.springThrow - 0.01), flutter: 0.4, gain: 0.4 });
      S.whoosh(H.springThrow, Math.min(C[6], H.springThrow + 0.13), { f: [900, 6000, 9000], peak: 0.25, shape: [1, 1.5], pan: [0, 0], gain: 0.45, bus: 'fx' });
    }
    S.revCymbal(C[6], 0.35, { gain: 0.25 });

    // ── cut 7 · outline type on the beat, the strobe is the hi-hat ────────────────
    H.outline.forEach((t, i) => {
      (i % 2 ? snare : kick)(t, i % 2 ? { gain: 0.95, decay: 0.11, clap: false } : { gain: 0.95 });
      S.slam(t, { gain: 0.85, pan: i % 2 ? 0.3 : -0.3 });
      S.stab(t, { notes: i % 2 ? CH.DbHi : CH.Db, dur: 0.2, cut: [8000, 1500], cutTime: 0.15, gain: 0.9, send: { hall: 0.2 } });
      S.bass(t, { note: 'Db2', dur: 0.2, cut: [2000, 400], cutTime: 0.1, gain: 0.95 });
    });
    strobeTimes(H).forEach((t, i) => { S.hat(t, { gain: 0.5, tune: 1.15, pan: i % 2 ? 0.4 : -0.4 }); S.tick(t, { f: 8200, decay: 0.02, gain: 0.55, pan: i % 2 ? 0.4 : -0.4 }); });
    groove(C[6], C[7], { push: 0.8, hat: 0 });
    S.grid(C[6], C[7], 0.5, (t) => free(t) && S.bass(snap(t), { note: 'Db2', dur: 0.1, cut: [1500, 400], cutTime: 0.06, gain: 0.8 }), 0.25);
    S.revCymbal(C[7], 0.4, { gain: 0.3 });

    // ── cut 8 · the barrage: triplets, the bass climbs the scale under the type ───
    const climb = ['Eb2', 'F2', 'G2', 'Ab2', 'Bb2', 'C3'], climbCh = ['Eb4 G4 Bb4', 'F4 Ab4 C5', 'G4 Bb4 Eb5', 'Ab4 C5 Eb5', 'Bb4 Db5 F5', 'C5 Eb5 G5'].map(N);
    H.barrage.forEach((t, i) => {
      const j = i % 6;
      S.slam(t, { f: 54 + 3 * j, click: 0.35, gain: 0.8 + 0.03 * j, pan: i % 2 ? 0.4 : -0.4 });
      S.stab(t, { notes: climbCh[j], dur: 0.1, cut: [5000 + 800 * j, 1400], gain: 0.5 + 0.04 * j, send: { hall: 0.15 } });
      S.bass(t, { note: climb[j], dur: 0.12, cut: [1800, 500], cutTime: 0.06, gain: 0.75 });
      if (j === 0) kick(t, { gain: 1, click: 0.3 }); else if (j === 3) snare(t, { gain: 0.9 }); else if (j === 2 || j === 5) kick(t, { gain: 0.7, decay: 0.24, click: 0.2 });   // dull kicks: the bright edge belongs to the sneaker that lands a frame later
    });
    H.strikes.forEach((t, i) => S.step(t, { weight: 1.1, scuff: 1.2, slap: 2.2, gain: 1.25, pan: i % 2 ? 0.2 : -0.2, send: { room: 0.25 } }));
    S.grid(C[7], C[8], 1 / 12, (t, i) => free(t, 0.03) && S.hat(t, { gain: 0.14 + (0.2 * (t - C[7])) / (C[8] - C[7]), pan: i % 2 ? 0.3 : -0.3 }), C[7]);
    S.riser(C[7], C[8], { f: [500, 9000], tone: [hz(note('Eb4')), hz(note('Eb6'))], curve: 1.5, gain: 0.9 });

    // ── cut 9 · wireframe city: half-time, almost nothing; the lock ───────────────
    cutKick(8, { gain: 0.9, decay: 0.6 });
    impact(C[8], { size: 0.9, crack: 0.3, tail: 1.4, gain: 0.45, send: { hall: 0.35 } });
    S.sub(C[8], { note: 'Db2', dur: Math.max(0.1, H.lock - C[8] - 0.08), decay: 1.0, gain: 0.7 });
    S.downlifter(C[8], 0.45, { gain: 0.25 });
    S.stab(C[8], { notes: N('Db3 Ab3 Eb4 F4'), dur: C[9] - C[8] - 0.1, a: 0.05, voices: 3, cut: [1800, 600], cutTime: 0.4, gain: 0.35, send: { hall: 0.4 } });   // a cold pad
    S.revCymbal(H.lock, 0.3, { gain: 0.15 });
    S.lock(H.lock, { note: 'C7', gain: 0.55, send: { hall: 0.25 } });
    S.sub(H.lock, { note: 'Eb2', dur: 0.3, decay: 0.8, gain: 0.95 });
    kick(H.lock, { gain: 0.7, decay: 0.3 });
    S.clap(H.lock, { gain: 0.45, send: { hall: 0.5 } });                                           // the half-time backbeat, far away
    const data = S.rand('data'), dataNotes = N('C6 Eb6 G6 Bb6 C7');
    for (let t = H.lock + 0.11; t < C[9] - 0.05; t += data.range(0.035, 0.085)) S.blip(t, { note: dataNotes[Math.floor(data() * 5)], dur: 0.012, shape: 'square', gain: 0.13, pan: data.bi() * 0.7, send: { hall: 0.2 } });
    S.revCymbal(C[9], 0.45, { gain: 0.3 });

    // ── cut 10 · four panes, four bursts, each one higher; then the wipe ──────────
    const inv = ['F3 Ab3 C4 Eb4', 'Ab3 C4 Eb4 F4', 'C4 Eb4 F4 Ab4', 'Eb4 F4 Ab4 C5'].map(N), up = ['F1', 'Ab1', 'C2', 'Eb2'];
    H.bursts.forEach((t, i) => {
      const j = i % 4;
      kick(t, { gain: 0.9 });
      S.slam(t, { f: 56 + 6 * j, gain: 0.7 });
      S.shatter(t, { pings: 12, spread: 0.14, f: [1600 * Math.pow(1.25, j), 7000 * Math.pow(1.18, j)], burst: 0.7, gain: 0.5, send: { hall: 0.2 } });
      S.stab(t, { notes: [...inv[j], inv[j][3] + 12], dur: 0.13, cut: [5000 + 1500 * j, 1500], gain: 0.75 + 0.06 * j, send: { hall: 0.2 } });
      S.bass(t, { note: up[j], dur: 0.14, cut: [1800, 450], cutTime: 0.08, gain: 0.8 });
      if (j >= 2) S.clap(t, { gain: 0.3 + 0.1 * j, send: { room: 0.2 } });
    });
    S.riser(H.bursts.at(-1) + 0.05, H.wipe[1], { f: [400, 8000], tone: [hz(note('F4')), hz(note('F6'))], curve: 2, gain: 0.35 });
    roll(H.bursts.at(-1) + 0.12, H.wipe[1], s16 / 2, 0.25, 0.65);
    S.whoosh(H.wipe[0], H.wipe[1], { f: [200, 2600, 600], peak: 0.55, q: 1.1, air: 0.35, pan: [0.9, -0.9], gain: 0.85 });

    // ── cut 11 · DROP 2: posters, then the flicker in triplets ────────────────────
    const [q0] = H.posters;
    kick(q0, { gain: 1 });
    impact(q0, { size: 0.6, crack: 0.3, tail: 0.9, gain: 0.75, send: { hall: 0.2 } });
    H.posters.forEach((t, i) => { S.slam(t, { f: 58 + 5 * i, tok: 1700 + 450 * i, click: i ? 1.3 : 0.7, gain: i ? 1 : 0.9, pan: -0.6 + 0.4 * i, duck: i ? 0.7 : 0 }); S.tick(t, { f: 4500 + 1200 * i, decay: 0.02, gain: i ? 0.7 : 0.3, pan: -0.6 + 0.4 * i }); });
    S.stab(q0, { notes: CH.DbHi, dur: 0.14, cut: [9000, 1800], gain: 1, send: { hall: 0.2 } });
    S.bass(q0, { note: 'Db2', dur: 0.15, cut: [2200, 400], cutTime: 0.1, gain: 1 });
    H.flicker.forEach((t, i) => {
      const late = i >= Math.floor(H.flicker.length / 2);                                           // the chord moves up half-way through
      S.stab(t, { notes: late ? CH.Eb : i % 2 ? CH.Db : CH.DbHi, dur: 0.11, cut: [8500, 1600], gain: 0.85, send: { hall: 0.15 } });
      S.bass(t, { note: late ? 'Eb2' : 'Db2', dur: 0.12, cut: [2000, 450], cutTime: 0.07, gain: 0.9 });
      S.tick(t, { f: 7000, decay: 0.02, gain: i ? 0.4 : 0.8, pan: i % 2 ? 0.5 : -0.5 });
      if (i === 0) S.slam(t, { click: 1.4, tok: 3000, gain: 0.7 }); else (i % 2 ? kick : snare)(t, { gain: 0.9 });
    });
    S.grid(H.posters.at(-1) + 0.02, H.flicker.at(-1), 1 / 12, (t, i) => S.hat(t, { gain: i % 2 ? 0.14 : 0.24, pan: i % 2 ? 0.3 : -0.3 }), H.flicker[0]);
    { const gap = (C[11] - H.flicker.at(-1)) / 3; if (gap > 0.03) S.stutter(H.flicker.at(-1), { bus: 'master', slice: gap, repeats: 3, decay: 0.6 }); }   // the last flicker repeats itself into the cut

    // ── cut 12 · the hero: two steps, nothing, then everything ────────────────────
    const [d0, d1] = H.dip;
    cutKick(11, { gain: 1, decay: 0.5 });
    S.sub(C[11], { note: 'C2', dur: Math.max(0.1, d0 - C[11] + 0.05), decay: 1.6, gain: 0.65 });
    S.stab(C[11], { notes: CH.Cm, dur: Math.max(0.1, d0 - C[11] + 0.05), voices: 3, cut: [2400, 500], cutTime: 0.3, gain: 0.5, send: { hall: 0.3 } });   // the dominant, waiting
    H.heroSteps.forEach((t, i) => S.step(t, { weight: 1.4, scuff: 0.7, slap: 0.5, gain: 1.45, pan: -0.25 + 0.2 * i, send: { room: 0.35 } }));
    for (const bus of ['bass', 'music']) S.tapeStop(d0 - 0.1, { bus, dur: 0.1, mute: d1 - d0 });       // the track runs down like a stopped tape
    for (const bus of ['drums', 'fx', 'hall', 'room']) S.automate(bus, [[d0 - 0.03, 1], [d0, 0], [d1 - 0.001, 0], [d1, 1]]);
    S.revCymbal(d1, d1 - d0 + 0.1, { gain: 0.1, shape: 0.6 });                                      // all that is left: a breath drawn in
    kick(d1, { gain: 1.05, f1: 220, decay: 0.6, duck: 0.6 });                                       // ducks the rest less: this once, everything lands together
    impact(d1, { size: 1.4, body: 0.8, crack: 0.9, rumble: 0.7, tail: 1.5, gain: 1.15, send: { hall: 0.35 } });
    S.sub(d1, { note: 'F1', glide: 0.07, dur: Math.min(0.75, C[12] - d1), decay: 1.5, gain: 1.05 });
    S.shatter(d1, { pings: 48, spread: 0.7, gain: 1.1, send: { hall: 0.3 } });
    snare(d1, { gain: 0.9, decay: 0.3 });
    S.hat(d1, { open: true, decay: 1.1, tune: 0.9, gain: 0.5, send: { hall: 0.3 } });
    S.stab(d1, { notes: CH.hero, dur: H.whiteout[0] - d1, voices: 7, detune: 26, cut: [11000, 1800], cutTime: 0.6, s: 0.85, r: Math.max(0.1, H.whiteout[1] - H.whiteout[0] - 0.05), gain: 1.4, send: { hall: 0.35 } });   // ...fading as the white comes up
    S.bass(d1, { note: 'F1', dur: Math.min(0.7, C[12] - d1), cut: [3000, 300], cutTime: 0.35, drive: 3, sub: 0, gain: 0.8 });   // grit over the sub
    S.stab(d1, { notes: CH.hero.slice(2), dur: 0.16, r: 0.12, voices: 5, cut: [12000, 2500], cutTime: 0.12, gain: 0.7, bus: 'fx', send: { hall: 0.3 } });   // the chord's attack, un-ducked
    S.downlifter(d1, 0.6, { f: [10000, 300], gain: 0.35 });
    (H.ringPulses || []).forEach((t, i) => {                                                         // the rings step outward: the tail pumps with them, each pulse smaller
      kick(t, { gain: 1.05 - 0.1 * i, decay: 0.32, click: 0.9, duck: 1.2 });                          // full duck: the chord drops out of the way and swells back
      S.sub(t, { note: 'F1', drop: 7, glide: 0.03, dur: 0.16, decay: 0.45, gain: 0.6 - 0.1 * i });
      S.hat(t, { open: true, decay: 0.2, tune: 0.8, gain: 0.35, send: { hall: 0.3 } });
    });
    S.riser(H.whiteout[0], H.whiteout[1], { f: [500, 12000], tone: [hz(note('F4')), hz(note('F6'))], curve: 1.8, gain: 1.5 });   // into the white
    S.stab(H.whiteout[0], { notes: CH.hero.slice(3), dur: H.whiteout[1] - H.whiteout[0], a: H.whiteout[1] - H.whiteout[0], d: 0.01, s: 1, r: 0.01, voices: 5, cut: [900, 13000], cutTime: 0, gain: 0.65, send: { hall: 0.3 } });   // the chord comes back up, opening
    S.revCymbal(H.whiteout[1], 0.5, { gain: 0.45 });

    C.slice(0, -1).forEach((c, i) => cutKick(i, { gain: 0.9 }));   // safety net for retimes: any cut still without a kick gets a plain one

    // ── cut 13 · the logo card: cold, clean, and out ──────────────────────────────
    const L0 = H.logoHit;
    for (const bus of ['drums', 'bass', 'music', 'fx', 'lift', 'hall', 'room']) S.automate(bus, [[L0 - 0.004, 1], [L0, 0]]);   // everything before stops dead
    S.stinger(L0, { notes: N('F3 C4 G4'), dur: 6, gain: 1, send: { cold: 0.5 } });                // open fifths: no third, no warmth
    S.slam(L0, { f: 60, decay: 0.12, click: 0.5, gain: 0.7, bus: 'logo' });
    S.tick(L0, { f: 7000, gain: 0.4, bus: 'logo', send: { cold: 0.3 } });
    const [g0, g1] = H.ghostSwell;
    S.stab(g0, { notes: N('C5 G5 C6'), dur: g1 - g0, a: g1 - g0, d: 0.01, s: 1, r: 0.3, voices: 3, detune: 12, cut: [600, 5000], cutTime: 0, gain: 0.22, bus: 'logo', send: { cold: 0.5 } });   // the ghost word swells up
    S.slam(H.bar, { f: 82, f1: 200, decay: 0.09, click: 1, tok: 2400, gain: 0.65, bus: 'logo', send: { cold: 0.15 } });   // the bar lands
    S.blip(H.bar, { note: 'F5', glide: 12, dur: 0.07, gain: 0.16, bus: 'logo', send: { cold: 0.3 } });                     // ...shooting upward
    S.whoosh(H.sweep[0], H.sweep[1], { f: [500, 4500, 1200], peak: 0.5, q: 5, shape: [1.5, 1.5], air: 0.05, pan: [-0.8, 0.8], gain: 0.3, bus: 'logo', send: { cold: 0.25 } });   // the halftone pulse crossing the word
    S.stinger(H.mark[0], { notes: N('C5 F5 G5'), dur: 5, index: 1.6, sub: 0.35, subNote: 'F2', gain: 0.7, send: { cold: 0.5 } });   // the mark answers, an octave up
    S.whoosh(H.mark[0], H.mark[1], { f: [2500, 7000, 4000], peak: 0.3, q: 1, air: 0.6, pan: [-0.5, 0.5], gain: 0.22, bus: 'logo' });   // the Swoosh draws itself
    S.stutter(H.glitch[0], { bus: 'logo', slice: (H.glitch[1] - H.glitch[0]) / 4, repeats: 4, from: H.mark[0], decay: 0.9, gain: 1 });   // the mark's attack, four times
  },
};
