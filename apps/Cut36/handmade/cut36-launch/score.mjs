// handmade/cut36-launch/score.mjs — the score for handmade/cut36-launch/film.mjs: "A roll of thirty-six".
// 20.000 s, 120 BPM, A flat major. Quiet studio, loud films.
//
//   nice node handmade/audio/synth.mjs handmade/cut36-launch/score.mjs --out handmade/out/cut36-launch-score.wav
//   node handmade/audio/verify.mjs handmade/out/cut36-launch-score.wav handmade/cut36-launch/score.mjs
//   node handmade/cut36-launch/score.mjs          lists every HITS number that no longer matches film.mjs's TIMING
//
// Every time the PICTURE dictates is in HITS, below, laid out like the film's own TIMING export (same keys, same
// order), so after a retime the changed numbers can be copied across; nothing further down holds a picture time.
// Arrays may grow or shrink.
//
// The two worlds are two sets of mix buses, gated against each other on the cut frames (HITS.doors, HITS.kinds,
// HITS.end.cut): the studio stops dead when a film starts, and the film's last reverb tail is cut when the studio
// returns. Harmony: the studio never lands on the tonic (IV, V sus, vi, ii colours over a soft pulse); DOORS asks
// ii -> V; the three kinds of film answer IV, V, vi; the wordmark is the first plain A flat major triad.
import { note, hz } from '../audio/synth.mjs';

export const HITS = {
  counter: { from: 0.0, every: 0.5, count: 36 },   // the edge-print counter: one film-advance tick per beat, 01..36
  // bar 1 · cold open
  open: {
    caret: [0, 0.27, 0.5],
    keys: [0.5, 0.5258, 0.5654, 0.6016, 0.6459, 0.6915, 0.7191, 0.7613, 0.7931, 0.8615, 0.9034, 0.9295, 0.9897, 1.0222, 1.0529, 1.0919, 1.1271, 1.1582, 1.1843, 1.22],
    pull: [0.92, 1.72],                    // camera pulls back from the headline
    box: [1.28, 1.82],                     // the composer draws itself
    parts: [1.5, 1.54, 1.58, 1.64],        // plus, plug, Autonomous, send
    chips: [1.72, 1.77, 1.82],
    edgesOut: [2.0, 2.28],
  },
  // bar 2 · the brief
  brief: {
    keys: [2.06, 2.0888, 2.1176, 2.1353, 2.1668, 2.1979, 2.2259, 2.2691, 2.29, 2.3245, 2.3819, 2.4041, 2.4238, 2.4437, 2.4684, 2.4927, 2.519, 2.5718, 2.6034, 2.6212, 2.6433, 2.6694, 2.7143, 2.7376, 2.7903, 2.8202, 2.855, 2.8737, 2.8994, 2.9563, 2.9817, 3.0018, 3.0321, 3.0525, 3.0822, 3.1133, 3.14],
    sendWakes: 2.06,
    travel: [3.1, 3.68],                   // camera travels to the send button: the riser
    pointer: [3.14, 3.66],
    press: 3.75,                           // held, in silence, until
    release: 4.0,
  },
  // bar 3 · the crew
  crew: {
    fold: [4.0, 4.36],
    cards: [4.06, 4.11, 4.16, 4.21, 4.26, 4.31],
    wakes: [4.5, 4.625, 4.75, 4.875, 5.0, 5.125],
    pick: 5.25,
    thin: [5.52, 5.78],                    // the bed thins before the push
    push: [5.74, 6.0],
  },
  // bar 4 · reference to shot map
  ref: {
    land: 6.0, pick: 6.12,
    reelCuts: [6.5, 6.75, 7.0],            // stamp, record, reveal
    rows: [6.25, 6.5, 6.75, 7.0],
    confirm: 7.5, confirmGap: 0.045, confirmCount: 4,
    whip: [7.87, 8.13],
  },
  // bar 5 · storyboard, then the first loud frame
  board: {
    pencil: [8.03, 8.68], pencilGap: 0.045, pencilFrames: 6,
    fills: [8.5, 8.6667, 8.8333, 9.0, 9.1667, 9.3333],
  },
  doors: { cut: 9.5, slams: [9.5, 9.6], stamp: 9.55, sun: [9.62, 9.9] },     // LOUD from cut to HITS.cut.cut
  // bar 6 · the timeline
  cut: { cut: 10.0, lands: [10.0, 10.25, 10.5, 11.0, 11.25, 11.5], playhead: [10.0, 12.0], grid: 0.125, pull: [12.0, 12.46] },
  // bar 7 · the critic
  critic: { plays: [12.1, 12.5], note: 12.5, range: 13.0, render: [13.16, 13.5], swap: 13.5, whip: [13.87, 14.13] },
  // bar 8 · three kinds of film                                             LOUD from cuts[0] to HITS.end.cut
  kinds: {
    phones: [13.96, 14.02, 14.08],
    cuts: [14.5, 15.0, 15.5],              // human-led, launch, motion graphics
    words: [14.5, 14.625, 14.75, 14.875], punch: 14.875,
    loaf: 15.07, title: [15.05, 15.17],
    swaps: [15.5833, 15.6666, 15.75, 15.8333, 15.9166],
  },
  // bars 9-10 · the roll, the wordmark, the hold
  end: {
    cut: 16.0,
    strips: [16.0, 16.035, 16.07, 16.105, 16.14, 16.175], frameGap: 0.022, framesPerStrip: 6,
    scan: [16.5, 16.94],
    collapse: 17.0, open: 17.13, tagline: 17.17,
    razor: 17.5, small: 17.64,
    caret: 18.0, glints: [18.55, 19.5], glintLength: 0.36,
    out: 20.0,                             // true silence from 50 ms before this
  },
};
/** what is typed, only so that the space bar can sound like one */
const TEXT = { open: 'What are we cutting?', brief: 'Launch my bakery like a club opening.' };

/** every instant in HITS that must be heard on its frame: [{ name, t, light }]. Read by verify.mjs and handmade/tools/check.mjs.
 *  light = small by design or part of a dense run (the per-beat tick, typed keys, pencil strokes, the 36 exposures, the scan):
 *  it must sound on its frame, but it is not expected to stand out from its neighbours */
export function syncPoints(H = HITS) {
  const P = [], add = (name, t, light = false) => t !== null && t !== undefined && P.push({ name, t: +(+t).toFixed(4), light }), each = (name, a, light) => (a || []).forEach((t, i) => add(`${name}[${i}]`, t, light));
  each('open.parts', H.open.parts); each('open.chips', H.open.chips);
  add('brief.sendWakes', H.brief.sendWakes); add('brief.press', H.brief.press); add('brief.release', H.brief.release);
  each('crew.cards', H.crew.cards); each('crew.wakes', H.crew.wakes); add('crew.pick', H.crew.pick);
  add('ref.land', H.ref.land); add('ref.pick', H.ref.pick); each('ref.rows', H.ref.rows); each('ref.confirm', confirmTimes(H));
  each('board.fills', H.board.fills);
  each('doors.slams', H.doors.slams); add('doors.stamp', H.doors.stamp);
  each('cut.lands', H.cut.lands);
  add('critic.note', H.critic.note); add('critic.range', H.critic.range); add('critic.swap', H.critic.swap);
  each('kinds.phones', H.kinds.phones); each('kinds.cuts', H.kinds.cuts); each('kinds.words', H.kinds.words.slice(1)); add('kinds.loaf', H.kinds.loaf); each('kinds.swaps', H.kinds.swaps);
  each('end.strips', H.end.strips); add('end.scan', H.end.scan[0]); add('end.collapse', H.end.collapse); add('end.open', H.end.open); add('end.razor', H.end.razor);
  each('open.keys', H.open.keys, true); each('brief.keys', H.brief.keys, true); each('board.pencil', pencilTimes(H), true);
  each('cut.grid', gridTimes(H), true); each('end.exposures', exposureTimes(H), true); each('end.glints', H.end.glints, true); each('counter', beatTimes(H), true);
  // one entry per instant: a strong point wins over a light one on the same frame
  const seen = new Map(); for (const p of P) { const k = Math.round(p.t * 1000), q = seen.get(k); if (!q || (q.light && !p.light)) seen.set(k, p); }
  return [...seen.values()].sort((a, b) => a.t - b.t);
}
const beatTimes = (H) => Array.from({ length: H.counter.count }, (_, i) => +(H.counter.from + i * H.counter.every).toFixed(4));
const confirmTimes = (H) => Array.from({ length: H.ref.confirmCount }, (_, i) => +(H.ref.confirm + i * H.ref.confirmGap).toFixed(4));
const pencilTimes = (H) => Array.from({ length: H.board.pencilFrames }, (_, i) => +(H.board.pencil[0] + i * H.board.pencilGap).toFixed(4));
const gridTimes = (H) => { const out = []; for (let t = H.cut.playhead[0]; t < H.cut.playhead[1] - 1e-6; t += H.cut.grid) out.push(+t.toFixed(4)); return out; };
const exposureTimes = (H) => H.end.strips.flatMap((t) => Array.from({ length: H.end.framesPerStrip }, (_, f) => +(t + f * H.end.frameGap).toFixed(4)));

/** the loud windows and what verify.mjs should hold them against: the studio at least `contrast` dB under every film cut */
export const CHECKS = {
  loud: [[HITS.doors.cut, HITS.cut.cut], ...HITS.kinds.cuts.map((t, i, a) => [t, a[i + 1] ?? HITS.end.cut])],
  quiet: [[0, HITS.doors.cut], [HITS.cut.cut, HITS.kinds.cuts[0]]],
  contrast: 8,
};

// ───────────────────────── harmony: A flat major, and no tonic until the wordmark ─────────────────────────
const N = (s) => s.split(' ').map(note);
const CH = {
  open: N('Eb2 Bb2 F3'),                        // V, no third: a question
  Db: N('Db3 Ab3 C4 Eb4 F4'),                   // IV maj9 — the crew, the timeline
  Ebsus: N('Eb3 Bb3 Db4 F4 Ab4'),               // V9sus — the reference
  Fm: N('F3 C4 Eb4 Ab4 Bb4'),                   // vi11 — the storyboard
  Bbm: N('Bb2 F3 Ab3 C4 Eb4'),                  // ii11 — the critic
  doors1: N('Bb2 F3 Bb3 Db4 F4 Ab4 C5'),        // ii9, the slam
  doors2: N('Eb3 Bb3 Eb4 G4 Bb4 F5'),           // V add9, the answer that is still a question
  human: N('Db3 Ab3 Db4 F4 Ab4 C5'),            // IV — warm
  launch: N('Eb3 Bb3 Eb4 G4 Bb4 F5'),           // V — bright
  motion: N('F3 C4 Eb4 G4 Ab4 C5'),             // vi — the Nike film's own key
  home: N('Ab2 Eb3 Ab3 C4 Eb4'),                // I, plain
};

export default {
  bpm: HITS.counter.every ? 60 / HITS.counter.every : 120, duration: HITS.end.out, seed: 36,
  master: { lufs: -14, ceiling: -1.0, clip: 3, fade: 0.6, tail: 0.05 },

  build(S) {
    const H = HITS, s8 = S.beat / 2, s16 = S.beat / 4, SYNC = syncPoints(H);
    // grid notes give way to the picture: nothing from the grid within 60 ms of a strong picture hit, unless exactly on it
    const free = (t, guard = 0.06) => SYNC.every((p) => p.light || Math.abs(p.t - t) >= guard || Math.abs(p.t - t) < 0.002);
    const QUIET = ['keys', 'ui', 'pad', 'pulse', 'reel', 'mon', 'air', 'room'], LOUD = ['drums', 'bass', 'music', 'fx', 'hall'];
    const [L1a, L1b] = [H.doors.cut, H.cut.cut], [L2a, L2b] = [H.kinds.cuts[0], H.end.cut];

    S.reverb('room', { t60: 0.55, damp: 4200, size: 0.6, predelay: 0.006, hp: 300, gain: 0.9 });   // the studio: small and soft
    S.reverb('hall', { t60: 1.3, damp: 7000, predelay: 0.012, hp: 280, gain: 0.9 });               // the films
    S.reverb('tail', { t60: 3.6, damp: 5500, size: 1.3, predelay: 0.025, hp: 240, gain: 0.9 });    // the end card
    S.bus('clock', { gain: 0.11, lp: 4200 });                                                       // the film-advance tick, under everything, in both worlds
    S.bus('keys', { gain: 0.16, lp: 6500 });
    S.bus('ui', { gain: 0.2, lp: 9000 });
    S.bus('pad', { gain: 0.16, duck: { by: 'pulse', depth: 0.3, hold: 0.02, release: 0.3 } });
    S.bus('pulse', { gain: 0.3 });
    S.bus('reel', { gain: 0.22, lp: 420 });                                                         // club music inside the reference reel: through a wall
    S.bus('mon', { gain: 0.2, hp: 380, lp: 2600 });                                                 // the loud world heard through the interface: a small monitor
    S.bus('air', { gain: 0.3, hp: 200 });                                                           // the studio's whooshes and risers
    S.bus('drums', { gain: 0.9, drive: 1.3 });
    S.bus('bass', { gain: 0.8, duck: { by: 'kick', depth: 0.5, hold: 0.03, release: 0.12 } });
    S.bus('music', { gain: 0.66, hp: 150, duck: { by: 'kick', depth: 0.5, hold: 0.02, release: 0.16 } });
    S.bus('fx', { gain: 0.85, drive: 1.4 });
    S.bus('end', { gain: 0.5 });
    // the two worlds never overlap: studio buses close on the frame a film starts and open on the frame it ends, and the other way round
    for (const b of QUIET) S.automate(b, [[L1a - 0.003, 1], [L1a, 0], [L1b - 0.0005, 0], [L1b, 1], [L2a - 0.003, 1], [L2a, 0]]);
    for (const b of LOUD) S.automate(b, [[L1a - 0.0005, 0], [L1a, 1], [L1b - 0.003, 1], [L1b, 0], [L2a - 0.0005, 0], [L2a, 1], [L2b - 0.003, 1], [L2b, 0]]);
    for (const c of H.kinds.cuts.slice(1)) for (const b of ['music', 'hall']) S.automate(b, [[c - 0.004, 1], [c - 0.0005, 0], [c, 1]]);   // film to film: a choke on the cut

    // studio helpers
    const pulse = (t, g = 1, o = {}) => { S.kick(t, { f0: hz(note('Ab1')), f1: 115, snap: 70, click: 0.08, drive: 1.1, decay: 0.24, gain: g, bus: 'pulse', duck: 0, ...o }); S.trigger('pulse', t, Math.min(1, g)); };
    const pip = (t, n, o = {}) => S.tick(t, { note: n, decay: 0.03, gain: 0.5, bus: 'ui', send: { room: 0.25 }, ...o });
    const pad = (t, notes, dur, o = {}) => S.stab(t, { notes, dur, a: 0.3, d: 0.2, s: 0.85, r: 0.35, voices: 3, detune: 9, cut: [650, 950], cutTime: 0, drive: 1, width: 0.7, gain: 1, bus: 'pad', send: { room: 0.3 }, ...o });
    const soft = (t, n, o = {}) => S.pluck(t, { note: n, decay: 0.16, cut: [2600, 500], cutTime: 0.04, q: 1.2, gain: 0.5, bus: 'ui', send: { room: 0.3 }, ...o });
    const typeOn = (keys, text, pan) => keys.forEach((t, i) => { const space = text.length === keys.length && text[i] === ' '; S.key(t, { ...(space ? { tone: 0.72, body: 1.5, bright: 0.8 } : {}), gain: 1, pan: pan + 0.3 * ((i * 0.618) % 1 - 0.5), bus: 'keys', send: { room: 0.2 } }); });
    // film helpers
    const kick = (t, o = {}) => S.kick(t, { f0: hz(note('Ab1')), ...o });
    const boom = (t, o = {}) => S.impact(t, { f: hz(note('Ab1')), send: { hall: 0.25 }, ...o });
    const back = (t, g = 1, o = {}) => { S.snare(t, { gain: g, send: { hall: 0.15 }, ...o }); S.clap(t, { gain: g * 0.5, send: { hall: 0.2 } }); };

    // ── the roll: one film-advance tick per beat, 01 to 36 ────────────────────────
    beatTimes(H).forEach((t, i) => S.shutter(t, { gap: 0.026, f: i % 4 ? 1350 : 1550, gain: i % 4 ? 0.85 : 1, pan: -0.35, bus: 'clock', send: { room: 0.1 } }));
    // room tone: the studio is never digitally silent
    S.air(0, L1a, { f: [320, 320], q: 0.5, a: 1.0, r: 0.01, gain: 0.02, bus: 'air' });
    S.air(L1b, L2a, { f: [320, 320], q: 0.5, a: 0.01, r: 0.01, gain: 0.02, bus: 'air' });

    // ── bar 1 · cold open: a caret, a question ────────────────────────────────────
    const O = H.open, BR = H.brief;
    pad(0, CH.open, BR.press, { a: 1.4, cut: [300, 620], gain: 0.8 });                              // a low fifth fades in and holds to the press
    typeOn(O.keys, TEXT.open, 0);
    pad(O.pull[0], N('Bb3 Eb4 F4'), O.pull[1] - O.pull[0], { a: O.pull[1] - O.pull[0], r: 1.1, cut: [500, 1500], gain: 0.55 });   // the pull-back: a low swell
    S.air(O.box[0], O.box[1], { f: [2400, 6000], q: 2.2, a: 0.25, r: 0.2, pan: [-0.3, 0.3], gain: 0.5, bus: 'air', send: { room: 0.3 } });   // the outline draws itself
    O.parts.forEach((t, i) => pip(t, ['Eb6', 'F6', 'Ab6', 'Bb6'][i % 4], { pan: -0.6 + 0.4 * i }));      // plus, plug, Autonomous, send: four small ticks, rising
    O.chips.forEach((t, i) => pip(t, ['C6', 'Eb6', 'F6'][i % 3], { gain: 0.3, pan: -0.5 + 0.5 * i }));   // three softer

    // ── bar 2 · the brief; the press ──────────────────────────────────────────────
    S.air(O.edgesOut[0], O.edgesOut[1], { f: [1800, 500], q: 1.2, a: 0.04, r: 0.16, gain: 0.35, bus: 'air' });   // the film edges slide out
    typeOn(BR.keys, TEXT.brief, -0.15);
    S.bell(BR.sendWakes, { notes: ['Bb5'], dur: 0.5, index: 0.8, gain: 0.55, pan: 0.5, bus: 'ui', send: { room: 0.4 } });   // send wakes
    S.riser(BR.travel[0], BR.press, { f: [300, 3800], tone: [hz(note('Bb3')), hz(note('Bb4'))], toneGain: 0.3, curve: 2, gain: 0.55, bus: 'air', send: { room: 0.2 } });
    pad(BR.travel[0], N('Bb3 Eb4 F4 Bb4'), BR.press - BR.travel[0], { a: BR.press - BR.travel[0], r: 0.01, cut: [500, 2200], gain: 0.7 });
    for (const b of ['pad', 'air', 'room']) S.automate(b, [[BR.press - 0.004, 1], [BR.press, 0], [BR.release - 0.0005, 0], [BR.release, 1]]);   // ...and cut to silence while the button is held
    S.key(BR.press, { tone: 0.6, body: 1.8, up: 0, vary: 0, gain: 1.6, pan: 0.5, bus: 'ui' });      // click down
    S.key(BR.release, { tone: 1.25, body: 0.6, up: 0, vary: 0, gain: 1.3, pan: 0.5, bus: 'ui', send: { room: 0.3 } });   // click up
    S.bell(BR.release, { notes: ['Ab5', 'Eb6'], dur: 0.4, index: 0.7, gain: 0.35, pan: 0.5, bus: 'ui', send: { room: 0.4 } });

    // ── bar 3 · the crew: six cards land, wake in turn, and a groove assembles ────
    const C = H.crew;
    S.whoosh(C.fold[0], C.fold[1], { f: [2600, 1000, 320], peak: 0.1, shape: [1, 1.6], pan: [0, 0.6], gain: 0.8, bus: 'air', send: { room: 0.2 } });
    pulse(BR.release, 0.9);
    pad(C.fold[0], CH.Db, C.thin[0] - C.fold[0], { a: 0.2, r: C.thin[1] - C.thin[0] });
    C.cards.forEach((t, i) => S.slam(t, { f: 105 + 9 * (i % 3), f1: 190, decay: 0.045, click: 0.3, tok: 800 + 120 * i, drive: 1, gain: 0.55, pan: -0.6 + 0.6 * (i % 3), bus: 'ui', send: { room: 0.25 } }));
    const wakeNotes = N('Ab4 Bb4 C5 Eb5 F5 Ab5');
    C.wakes.forEach((t, i) => { soft(t, wakeNotes[i % 6], { gain: 0.6, pan: -0.6 + 0.6 * (i % 3) }); pip(t, wakeNotes[i % 6] + 24, { gain: 0.3, pan: -0.6 + 0.6 * (i % 3) }); });
    // each waking card brings a part in: pulse, hats, bass, shaker
    S.grid(C.wakes[0], C.push[0], S.beat, (t) => free(t) && pulse(t, 0.85));
    S.grid(C.wakes[1] ?? C.wakes[0], C.thin[0], s8, (t) => free(t) && S.hat(t, { gain: 0.55, decay: 0.03, pan: 0.25, bus: 'pulse' }), s8 / 2 + s16);
    S.grid(C.wakes[4] ?? C.wakes[0], C.thin[0], s16, (t, i) => S.hat(t, { gain: i % 2 ? 0.2 : 0.3, decay: 0.018, tune: 1.4, pan: -0.3, bus: 'pulse' }));
    S.grid(C.wakes[4] ?? C.wakes[0], C.thin[0], S.beat * 0.75, (t) => S.sub(t, { note: 'Db2', drop: 0, dur: 0.12, decay: 0.3, drive: 1.2, click: 0, gain: 0.7, bus: 'pulse' }), C.wakes[4] ?? C.wakes[0]);
    S.bell(C.pick, { notes: ['Eb6'], dur: 0.4, index: 0.9, gain: 0.7, bus: 'ui', send: { room: 0.4 } });   // the director's pick: one clear blip
    pip(C.pick, 'Eb7', { gain: 0.35 });
    S.riser(C.push[0], C.push[1], { f: [400, 5200], tone: [hz(note('Eb4')), hz(note('Eb5'))], toneGain: 0.3, curve: 2.4, gain: 0.7, bus: 'air', send: { room: 0.2 } });   // push through the card

    // ── bar 4 · it studies an edit that already works ─────────────────────────────
    const R = H.ref;
    pulse(R.land, 1.2);
    S.impact(R.land, { f: hz(note('Ab1')), size: 0.35, crack: 0.25, rumble: 0.3, tail: 0.5, gain: 0.6, bus: 'pulse', send: { room: 0.3 } });   // land
    S.air(R.land, R.land + 0.46, { f: [3200, 700], q: 0.9, a: 0.008, r: 0.4, gain: 0.7, bus: 'air', send: { room: 0.3 } });                    // ...and air
    pad(R.land, CH.Ebsus, R.whip[0] - R.land, { a: 0.15 });
    pip(R.pick, 'Bb6', { gain: 0.45, pan: -0.55 }); S.bell(R.pick, { notes: ['F6'], dur: 0.25, index: 0.6, gain: 0.25, pan: -0.55, bus: 'ui' });
    const rowNotes = N('Bb4 C5 Eb5 F5');
    R.rows.forEach((t, i) => { S.rim(t, { f: 620, f2: 2100, decay: 0.03, click: 0.5, gain: 0.5, pan: 0.3, bus: 'pulse', send: { room: 0.2 } }); soft(t, rowNotes[i % 4], { gain: 0.7, pan: 0.3 }); });   // each row snaps in
    // inside the reel: a club through a wall, on eighths; its three cuts are the stamp, the needle and the crowd
    S.grid(R.land, R.whip[0], s8, (t) => S.kick(t, { f0: 58, f1: 150, snap: 0, click: 0, decay: 0.2, gain: 1, pan: -0.5, bus: 'reel', duck: 0 }));
    if (R.reelCuts[0] !== undefined) S.slam(R.reelCuts[0], { f: 90, f1: 170, decay: 0.07, click: 0.2, tok: 700, gain: 0.5, pan: -0.55, bus: 'ui', send: { room: 0.3 } });
    if (R.reelCuts[1] !== undefined) S.scrape(R.reelCuts[1], R.reelCuts[1] + 0.07, { f: [3000, 1800], rough: [240, 140], squeal: 0, pan: [-0.6, -0.5], gain: 0.5, bus: 'ui', send: { room: 0.2 } });
    if (R.reelCuts[2] !== undefined) S.air(R.reelCuts[2], R.whip[0], { f: [700, 1500], q: 1.1, a: 0.12, r: 0.3, pan: [-0.55, -0.55], gain: 0.55, bus: 'mon' });
    S.grid(R.land, R.whip[0], S.beat, (t) => free(t) && pulse(t, 0.8));
    S.grid(R.rows.at(-1) + 0.1, R.whip[0], s8, (t) => free(t) && S.hat(t, { gain: 0.45, decay: 0.03, pan: 0.25, bus: 'pulse' }), s8 / 2 + s16);
    S.grid(R.land, R.whip[0], S.beat * 1.5, (t) => S.sub(t, { note: 'Eb2', drop: 0, dur: 0.14, decay: 0.35, drive: 1.2, click: 0, gain: 0.7, bus: 'pulse' }), R.land);
    confirmTimes(H).forEach((t, i) => pip(t, ['Bb5', 'C6', 'Eb6', 'F6'][i % 4], { gain: 0.45, pan: 0.3 }));   // the rows confirm
    S.whoosh(R.whip[0], R.whip[1], { f: [500, 3000, 800], peak: 0.5, pan: [-0.7, 0.7], gain: 0.8, bus: 'air', send: { room: 0.2 } });

    // ── bar 5 · it draws every shot first; six fills in triplets; a breath ────────
    const BD = H.board, lastFill = BD.fills.at(-1);
    pulse(R.whip[1] - (R.whip[1] - R.whip[0]) / 2, 0.8);
    pad(R.whip[1] - (R.whip[1] - R.whip[0]) / 2, CH.Fm, lastFill - R.whip[1], { a: 0.2, r: 0.12 });
    pencilTimes(H).forEach((t, i, a) => {                                                           // pencil: three short strokes per frame, left to right
      const each = (BD.pencil[1] - a.at(-1)) / 3;
      for (let k = 0; k < 3; k++) S.scrape(t + k * each, t + k * each + 0.09, { f: [3800 - 300 * k, 2600], q: 2, rough: [330, 210], squeal: 0, pan: [-0.6 + 0.24 * i, -0.5 + 0.24 * i], gain: 0.42, bus: 'ui', send: { room: 0.15 } });
    });
    const fillNotes = N('F4 Ab4 Bb4 C5 Db5 Eb5'), fillCh = ['F4 Ab4 C5', 'Ab4 C5 Eb5', 'Bb4 Db5 F5', 'C5 Eb5 G5', 'Db5 F5 Ab5', 'Eb5 G5 Bb5'].map(N);
    BD.fills.forEach((t, i) => {                                                                    // each tile: a white flash, then its colour, heard through the interface
      const j = i % 6, g = 0.7 + 0.06 * j, pan = -0.6 + 0.24 * j;
      S.rim(t, { f: 700 + 60 * j, f2: 2300, decay: 0.028, click: 0.6, gain: 0.55 * g, pan, bus: 'pulse', send: { room: 0.2 } });
      soft(t, fillNotes[j], { gain: 0.8 * g, pan });
      S.stab(t, { notes: fillCh[j], dur: 0.07, r: 0.03, voices: 3, cut: [6000, 1500], gain: 1.1 * g, pan, bus: 'mon', send: 0 });
      if (i % 3 === 0) pulse(t, 0.9);
    });
    S.air(lastFill + 0.03, L1a, { f: [900, 2600], q: 1.5, a: L1a - lastFill - 0.04, r: 0.005, gain: 0.25, bus: 'air' });   // the breath before the doors

    // ── LOUD · DOORS 6AM: ii, then V — a question, at full weight ─────────────────
    const D = H.doors, [d0, d1] = D.slams;
    kick(d0, { gain: 1 }); boom(d0, { size: 0.55, crack: 0.4, tail: 0.5, gain: 0.8 });
    S.slam(d0, { gain: 0.9, pan: -0.2 }); back(d0, 0.7);
    S.hat(d0, { open: true, decay: 0.4, tune: 0.9, gain: 0.45, send: { hall: 0.2 } });
    S.sub(d0, { note: 'Bb1', dur: Math.max(0.04, d1 - d0 - 0.01), decay: 0.4, gain: 0.9 });
    S.stab(d0, { notes: CH.doors1, dur: Math.max(0.04, d1 - d0 - 0.02), r: 0.02, voices: 5, cut: [9500, 2500], gain: 1, send: { hall: 0.2 } });
    S.rim(D.stamp, { f: 540, f2: 2250, decay: 0.05, click: 1.2, gain: 1.3, pan: 0.4, send: { hall: 0.2 } });      // the stamp
    S.tick(D.stamp, { f: 5200, decay: 0.03, gain: 0.7, pan: 0.4, bus: 'fx' });
    kick(d1, { gain: 1 }); S.slam(d1, { f: 66, gain: 0.9, pan: 0.2 }); S.clap(d1, { gain: 0.5, send: { hall: 0.2 } });
    S.sub(d1, { note: 'Eb2', dur: L1b - d1 - 0.03, decay: 0.9, gain: 0.9 });
    S.stab(d1, { notes: CH.doors2, dur: 0.1, r: 0.03, voices: 5, cut: [10000, 2500], gain: 1, send: { hall: 0.2 } });
    S.stab(D.sun[0], { notes: CH.doors2, dur: L1b - D.sun[0] - 0.01, a: Math.max(0.05, D.sun[1] - D.sun[0]), d: 0.01, s: 1, r: 0.01, voices: 5, cut: [1200, 11000], cutTime: 0, gain: 1.05, send: { hall: 0.25 } });   // the sun: brass, rising
    S.riser(D.sun[0], L1b, { f: [900, 9000], tone: [hz(note('Eb4')), hz(note('Eb5'))], curve: 1.3, gain: 0.5, bus: 'fx' });
    S.grid(d1 + 0.05, L1b, s16, (t, i) => S.hat(t, { gain: 0.3, pan: i % 2 ? 0.3 : -0.2 }), L1a);
    S.grid(d1 + 0.05, L1b, S.beat, (t) => back(t, 0.85), L1a + S.beat / 2);
    S.grid(d1 + 0.05, L1b, S.beat, (t) => { kick(t, { gain: 0.85, decay: 0.24 }); S.bass(t, { note: 'Eb2', dur: 0.1, cut: [2000, 500], cutTime: 0.06, gain: 0.8 }); }, L1a + S.beat * 0.75);

    // ── bar 6 · it cuts on the beat: dry, tight, locked to the grid ───────────────
    const T = H.cut;
    pad(T.cut, CH.Db, T.playhead[1] - T.cut, { a: 0.02, cut: [600, 800], gain: 0.75, send: { room: 0.1 } });
    T.lands.forEach((t, i) => {                                                                     // every clip: a kick, a snap, a note
      const pan = -0.5 + (1.0 * i) / Math.max(1, T.lands.length - 1);
      pulse(t, 1.15, { decay: 0.16, click: 0.2, snap: 160 });
      S.rim(t, { f: 900, f2: 2500, decay: 0.022, click: 0.7, gain: 0.6, pan, bus: 'pulse', send: 0 });
      S.sub(t, { note: 'Db2', drop: 0, dur: 0.09, decay: 0.2, drive: 1.3, click: 0, gain: 0.8, bus: 'pulse' });
      soft(t, N('Ab4 C5 Eb5 F5 Ab5 C6')[i % 6], { gain: 0.55, pan, send: { room: 0.1 } });
    });
    // the film under the playhead, heard through the monitor: a kick on every grid line, until the critic stops it
    const stopAt = H.critic.note;
    S.grid(T.playhead[0], stopAt, T.grid, (t, i) => S.kick(t, { f0: 60, f1: 320, snap: 500, click: 0.5, decay: 0.07, drive: 1.5, gain: (i % 4 ? 0.6 : 1) * (t < T.playhead[1] ? 1 : 0.7), pan: 0.1, bus: 'mon', duck: 0 }), T.playhead[0]);
    S.grid(T.playhead[0], stopAt, T.grid * 2, (t) => S.hat(t, { gain: 0.5, decay: 0.02, pan: 0.1, bus: 'mon' }), T.playhead[0] + T.grid);

    // ── bar 7 · then it watches its own film: the note, a held breath, the fix ────
    const CR = H.critic;
    S.whoosh(T.pull[0], T.pull[1], { f: [2400, 900, 380], peak: 0.1, shape: [1, 1.5], pan: [0.2, 0], gain: 0.7, bus: 'air', send: { room: 0.2 } });
    pulse(T.pull[0], 0.9);
    pad(T.pull[0], CH.Bbm, CR.note - T.pull[0], { a: 0.12, r: 0.06, cut: [560, 720] });
    S.tapeStop(CR.note, { bus: 'mon', dur: 0.09, mute: 0 });                                        // the film stops
    S.bell(CR.note, { notes: ['Bb5', 'E6'], dur: 0.9, ratio: 2, index: 1.1, gain: 0.75, pan: -0.3, bus: 'ui', send: { room: 0.5 } });   // the note: a tritone. Something is wrong
    pip(CR.note, 'E7', { gain: 0.35, pan: 0.4 });                                                   // brackets snap onto the caption
    pad(CR.note + 0.02, N('Bb2 E4'), CR.swap - CR.note - 0.04, { a: 0.3, r: 0.03, cut: [400, 600], gain: 0.5 });   // the held breath
    S.blip(CR.range, { note: 'Bb4', glide: 12, dur: 0.22, gain: 0.5, pan: 0.3, bus: 'ui', send: { room: 0.3 } });   // the range is dragged out
    pip(CR.range, 'Bb5', { gain: 0.4, pan: 0.3 });
    S.grid(CR.render[0], CR.render[1] - 0.02, s16 / 2, (t, i) => pip(t, i % 2 ? 'F6' : 'Bb5', { gain: 0.16 + 0.03 * i, decay: 0.015, pan: 0.3, send: { room: 0.15 } }), CR.render[0]);   // re-rendering one shot
    S.bell(CR.swap, { notes: ['Eb5', 'Bb5'], dur: 1.0, index: 1.0, gain: 0.9, bus: 'ui', send: { room: 0.5 } });   // fixed: E falls to E flat, an open fifth. Right, but not home
    pip(CR.swap, 'Eb7', { gain: 0.4 }); pulse(CR.swap, 1);
    S.slam(CR.swap, { f: 110, f1: 200, decay: 0.05, click: 0.3, tok: 900, drive: 1, gain: 0.5, pan: -0.3, bus: 'ui', send: { room: 0.25 } });   // the v2 card
    pad(CR.swap, N('Eb3 Bb3 F4 Ab4'), L2a - CR.swap - 0.02, { a: 0.1, r: 0.02 });                   // V sus, waiting
    S.whoosh(CR.whip[0], CR.whip[1], { f: [500, 3000, 800], peak: 0.5, pan: [-0.7, 0.7], gain: 0.8, bus: 'air', send: { room: 0.2 } });
    H.kinds.phones.forEach((t, i) => { soft(t, N('Bb4 Eb5 Ab5')[i % 3], { gain: 0.75, pan: -0.5 + 0.5 * i }); S.slam(t, { f: 120 + 12 * i, f1: 210, decay: 0.04, click: 0.35, tok: 1000 + 200 * i, drive: 1, gain: 0.45, pan: -0.5 + 0.5 * i, bus: 'ui', send: { room: 0.25 } }); });   // three phones
    S.grid(CR.whip[1] - 0.2, L2a, S.beat, (t) => free(t) && pulse(t, 0.8));
    S.revCymbal(L2a, 0.28, { gain: 0.4, bus: 'air' });                                              // one quiet beat, breathing in

    // ── LOUD · three kinds of film: IV, V, vi ─────────────────────────────────────
    const K = H.kinds, [k0, k1, k2] = K.cuts;
    // human-led: warm, a voice
    kick(k0, { gain: 1 }); S.clap(k0, { gain: 0.45, send: { hall: 0.2 } });
    S.sub(k0, { note: 'Db2', dur: Math.max(0.1, k1 - k0 - 0.2), decay: 0.7, gain: 0.95 });
    S.stab(k0, { notes: CH.human, dur: k1 - k0 - 0.02, r: 0.01, voices: 5, cut: [5000, 1400], cutTime: 0.2, gain: 0.7, send: { hall: 0.2 } });
    const sung = [['u', 'i'], ['o', 'o'], ['a', 'a'], ['e', 'i']], tops = N('F4 Ab4 Eb4 Db5');
    K.words.forEach((t, i, a) => {                                                                  // WE · OPEN · AT · SIX.
      const last = t === K.punch, next = a[i + 1] ?? k1;
      S.vox(t, { notes: [note('Db3'), note('Ab3'), tops[i % 4], tops[i % 4] + (last ? 7 : 0)], vowel: sung[i % 4][0], to: sung[i % 4][1], dur: next - t - 0.02, r: 0.015, gain: last ? 1.15 : 0.95, send: { hall: 0.25 } });
      if (i && !last) S.hat(t, { gain: 0.35, pan: i % 2 ? 0.3 : -0.3 });
      if (i === 2) back(t, 0.7);
    });
    kick(K.punch, { gain: 0.95, decay: 0.26 }); back(K.punch, 0.85); S.bass(K.punch, { note: 'Db2', dur: k1 - K.punch - 0.02, cut: [2400, 500], cutTime: 0.08, gain: 0.9 });   // the punch-in
    // launch: bright, cinematic — a sub drop, the product lands, and it shines
    kick(k1, { gain: 1 });
    S.sub(k1, { note: 'Eb2', drop: 19, glide: 0.09, dur: k2 - k1 - 0.03, decay: 1.0, gain: 1 });
    S.stab(k1, { notes: CH.launch, dur: k2 - k1 - 0.02, r: 0.01, voices: 7, detune: 24, cut: [11000, 2600], cutTime: 0.35, gain: 0.85, send: { hall: 0.3 } });
    S.stinger(k1, { notes: N('Eb5 Bb5 G6'), dur: 0.7, ratio: 3.5, index: 1.8, sub: 0, air: 0.4, gain: 0.5, bus: 'music', send: { hall: 0.4 } });
    S.whoosh(K.title[0], K.title[1], { f: [1500, 6000, 3000], peak: 0.6, pan: [-0.5, 0.3], gain: 0.5, bus: 'fx' });
    boom(K.loaf, { size: 0.8, body: 0.9, crack: 0.9, tail: 0.8, gain: 1 }); S.slam(K.loaf, { f: 60, click: 1.2, tok: 2600, gain: 0.9 });   // the loaf lands
    S.shatter(K.loaf, { pings: 18, spread: 0.3, f: [3200, 12000], burst: 0.35, gain: 0.5, send: { hall: 0.3 } });                       // rays
    S.grid(K.loaf + 0.08, k2, S.beat, (t) => back(t, 0.9, { decay: 0.26 }), k1 + S.beat / 2);
    S.grid(K.loaf + 0.08, k2, S.beat, (t) => kick(t, { gain: 0.8, decay: 0.24 }), k1 + S.beat * 0.75);
    S.riser(k2 - 0.2, k2, { f: [1500, 10000], tone: null, curve: 2, gain: 0.45, bus: 'fx' });
    // motion graphics: the Nike film, in its own key, with its barrage
    const F1 = hz(note('F1')), climb = ['F2', 'Ab2', 'Bb2', 'C3', 'Eb3'], climbCh = ['F4 Ab4 C5', 'Ab4 C5 Eb5', 'Bb4 Db5 F5', 'C5 Eb5 G5', 'Eb5 G5 Bb5'].map(N);
    kick(k2, { f0: F1, gain: 1 }); S.impact(k2, { f: F1, size: 0.5, crack: 0.4, tail: 0.5, gain: 0.75, send: { hall: 0.2 } }); S.slam(k2, { gain: 0.9 });
    S.stab(k2, { notes: CH.motion, dur: 0.065, r: 0.02, voices: 5, cut: [9500, 2000], gain: 1, send: { hall: 0.15 } });
    S.bass(k2, { note: 'F1', dur: 0.07, cut: [2400, 500], cutTime: 0.05, drive: 3, gain: 1 });
    K.swaps.forEach((t, i) => {                                                                     // five colour swaps: a sixteenth-triplet roll, climbing
      const j = i % 5, g = 0.8 + 0.05 * j;
      S.slam(t, { f: 56 + 4 * j, click: 0.9, tok: 1800 + 300 * j, gain: 0.8 * g, pan: i % 2 ? 0.4 : -0.4 });
      S.stab(t, { notes: climbCh[j], dur: 0.05, r: 0.02, voices: 5, cut: [7000 + 900 * j, 1800], gain: 0.85 * g, send: { hall: 0.15 } });
      S.bass(t, { note: climb[j], dur: 0.06, cut: [2200, 600], cutTime: 0.04, drive: 3, gain: 0.85 });
      if (i % 2) kick(t, { f0: F1, gain: 0.8, decay: 0.2, click: 0.3 }); else S.snare(t, { gain: 0.75 * g, decay: 0.1, send: { hall: 0.1 } });
    });
    S.grid(k2 + 0.02, L2b, 1 / 24, (t, i) => S.hat(t, { gain: 0.14 + 0.2 * ((t - k2) / (L2b - k2)), pan: i % 2 ? 0.3 : -0.3 }), k2);
    S.riser(k2, L2b, { f: [600, 10000], tone: [hz(note('F4')), hz(note('F5'))], curve: 1.5, gain: 0.5, bus: 'fx' });

    // ── bar 9 · the roll: a motor-drive burst, the scan, the collapse ─────────────
    const E = H.end, lastExposure = E.strips.at(-1) + (E.framesPerStrip - 1) * E.frameGap;
    S.air(E.cut, E.out, { f: [300, 300], q: 0.5, a: 0.01, r: 0.5, gain: 0.012, bus: 'end' });
    E.strips.forEach((t, r) => S.shutter(t, { gap: 0.011, f: 2500 + 260 * r, gain: 1.5, pan: -0.25 + 0.1 * r, bus: 'end', send: { tail: 0.12 } }));   // six strips
    exposureTimes(H).forEach((t, i) => S.tick(t, { f: 5200 + 260 * (i % E.framesPerStrip), decay: 0.01, gain: 0.3, pan: -0.6 + (1.2 * (i % E.framesPerStrip)) / Math.max(1, E.framesPerStrip - 1), bus: 'end' }));   // 36 exposures
    S.riser(E.cut, lastExposure + 0.03, { f: [300, 800], tone: [95, 150], toneGain: 0.9, noise: 0.5, curve: 0.25, width: 0.3, gain: 0.5, bus: 'end' });   // the motor
    const nScan = E.strips.length * E.framesPerStrip, dScan = (E.scan[1] - E.scan[0]) / nScan;
    for (let i = 0; i < nScan; i++) S.tick(E.scan[0] + i * dScan, { f: 2400 * Math.pow(2, i / nScan), decay: 0.012, gain: 0.45, pan: -0.6 + (1.2 * (i % E.framesPerStrip)) / Math.max(1, E.framesPerStrip - 1), bus: 'end', send: { tail: 0.08 } });   // the highlight runs 01..36
    S.slam(E.collapse, { f: 120, f1: 280, decay: 0.05, click: 0.5, tok: 1400, drive: 1, gain: 0.6, bus: 'end', send: { tail: 0.15 } });   // the sheet folds
    S.air(E.collapse, E.open, { f: [700, 7000], q: 2.5, a: E.open - E.collapse - 0.01, r: 0.004, gain: 1.3, bus: 'end' });               // ...to a line
    S.revCymbal(E.open, E.open - E.collapse, { gain: 0.5, bus: 'end' });

    // ── the wordmark: A flat major, plain. The first moment with nothing left to resolve ──
    S.stab(E.open, { notes: CH.home, dur: E.out - E.open, a: 0.05, d: 0.6, s: 0.72, r: 0.3, voices: 5, detune: 10, cut: [2800, 950], cutTime: 1.3, drive: 1, gain: 1.2, bus: 'end', send: { tail: 0.4 } });
    S.bell(E.open, { notes: N('Ab3 Eb4 C5'), dur: 4.5, ratio: 1, index: 1.5, gain: 1.5, bus: 'end', send: { tail: 0.5 } });
    S.bell(E.open, { notes: N('Ab5 C6'), dur: 1.4, ratio: 1, index: 0.8, gain: 0.35, bus: 'end', send: { tail: 0.6 } });
    S.sub(E.open, { note: 'Ab1', drop: 0, dur: 1.4, decay: 2.2, drive: 1.3, click: 0, attack: 0.02, release: 0.5, gain: 0.7, bus: 'end' });
    // the razor: one clean metallic snick; the halves ring down
    S.rim(E.razor, { f: 2300, f2: 5600, decay: 0.03, click: 1, gain: 0.9, pan: 0.1, bus: 'end', send: { tail: 0.2 } });
    S.tick(E.razor, { f: 6300, decay: 0.32, gain: 0.5, pan: -0.2, bus: 'end', send: { tail: 0.3 } });
    S.tick(E.razor, { f: 6390, decay: 0.3, gain: 0.5, pan: 0.3, bus: 'end', send: { tail: 0.3 } });
    S.whoosh(E.razor, E.razor + 0.045, { f: [11000, 7000, 3000], peak: 0.08, q: 2, shape: [1, 1.5], air: 0.6, pan: [-0.2, 0.3], gain: 0.5, bus: 'end' });
    // the hold: alive. The chord breathes once more and a glint runs down the cut, twice
    S.stab(E.caret, { notes: N('Ab3 C4 Eb4 Ab4'), dur: 1.0, a: 0.9, d: 0.01, s: 1, r: 0.9, voices: 3, detune: 12, cut: [500, 1700], cutTime: 0, drive: 1, gain: 0.55, bus: 'end', send: { tail: 0.5 } });
    E.glints.forEach((t, i) => {
      S.air(t, t + E.glintLength, { f: [9500, 5200], q: 3, a: 0.08, r: 0.22, pan: [0.05, 0.2], gain: 0.35, bus: 'end', send: { tail: 0.5 } });
      S.bell(t, { notes: [['Eb6', 'Ab6'][i % 2]], dur: 0.9, ratio: 1, index: 0.5, gain: 0.22, pan: 0.15, bus: 'end', send: { tail: 0.7 } });
    });
  },
};

// node handmade/cut36-launch/score.mjs — compare HITS with the film's TIMING export (same keys) and list what has moved
if (process.argv[1] && import.meta.url.endsWith('/cut36-launch/score.mjs') && process.argv[1].endsWith('score.mjs') && process.argv[1].includes('cut36-launch')) {
  const { TIMING } = await import('./film.mjs'); const out = [];
  const walk = (h, t, path) => {
    if (typeof h === 'number' && typeof t === 'number') { if (Math.abs(h - t) > 0.0006) out.push(`${path}: HITS ${h}  film ${+t.toFixed(4)}`); }
    else if (Array.isArray(h) && Array.isArray(t)) { if (h.length !== t.length) out.push(`${path}: HITS has ${h.length} entries, film has ${t.length}: [${t.map((x) => +x.toFixed(4)).join(', ')}]`); else h.forEach((x, i) => walk(x, t[i], `${path}[${i}]`)); }
    else if (h && t && typeof h === 'object' && typeof t === 'object') for (const k of Object.keys(h)) if (k in t) walk(h[k], t[k], path ? `${path}.${k}` : k);
  };
  walk(HITS, TIMING, '');
  console.log(out.length ? `HITS differs from film.mjs TIMING in ${out.length} place(s):\n  ${out.join('\n  ')}` : 'HITS matches film.mjs TIMING on every shared key.');
}
