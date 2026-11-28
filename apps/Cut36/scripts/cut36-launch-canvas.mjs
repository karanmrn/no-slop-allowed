// The designed parts of the Cut36 launch film: the studio itself, in the poster playbook and the studio's own colours.
// Every picture is a real capture of the running studio or a real storyboard frame it drew today.
export default (x) => {
  const old = x.shots[0].layers.find((l) => l.template === 'canvas-film').props.film;
  const U = '/home/d/yastavulu/cut36/.tools/tmp/c36/';
  const b = 60 / 95.7; const r3 = (n) => Math.round(n * 1000) / 1000;
  const brand = { bg: '#0b0b0c', fg: '#f4f4f1', accent: '#7C6CFF', font: null, bodyFont: null, logo: null, button: { bg: '#7C6CFF', fg: '#0b0b0c', radius: 1 } };
  const build = (plan) => { let t = 0; const sections = plan.map((s) => { const { beats, ...rest } = s; const sec = { ...rest, start: r3(t), dur: r3(beats * b) }; t += sec.dur; return sec; }); return { ...old, look: 'poster', name: 'Cut36', handle: '', brand, sections, total: r3(t) }; };
  const film1 = build([
    { play: 'statement', beats: 4, text: 'One *brief* in.', kicker: 'Cut36' },
    { play: 'product', beats: 4, text: 'Talk to it', kicker: 'the studio', asset: U + 'ui-start.png', ar: 1 },
    { play: 'product', beats: 4, text: 'Storyboard', kicker: 'drawn first', asset: U + 'ui-storyboard.png', ar: 1 },
    { play: 'product', beats: 4, text: 'The cut', kicker: 'every shot', asset: U + 'ui-timeline.png', ar: 1 },
    { play: 'product', beats: 4, text: 'It reviews itself', kicker: 'the critic', asset: U + 'ui-review.png', ar: 1 },
  ]);
  const film2 = build([{ play: 'statement', beats: 4, text: 'One finished *film* out.', kicker: 'Cut36' }]);
  const shot = (film, s, id) => ({ id, start: 0, beat: 'story', label: s.play, why: '', dur: s.dur, transition: 'cut', continuous: true, line: '', picture: s.text, layers: [{ engine: 'motion', role: 'base', template: 'canvas-film', props: { film, window: [s.start, s.dur] } }] });
  x.shots = [...film1.sections.map((s, i) => shot(film1, s, 's' + (i + 1))), shot(film2, film2.sections[0], 's6')];
  x.files = {}; x.lint = {}; x.voice = null; x.canvas = { look: 'poster', sections: [] };
  console.log('canvas seconds', film1.total, '+', film2.total);
};
