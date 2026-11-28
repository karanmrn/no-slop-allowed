// Right panel: the latest video, a one-track timeline whose only job is "point at a part", and compare.
import { html, useState, useRef, useEffect, useLayoutEffect, useMemo } from './vendor/preact-htm.js';
import { Icon, Spinner } from './icons.js';
import { cx, clamp, fmtTime, fmtRange, fmtDur, isPrecise, engine, shotLabel, useBus, bus } from './util.js';

/** What the panel can show for a project: tabs, and the blocks + source for each view. */
export function panelModel(p) {
  if (!p) return { tabs: [], pending: null };
  const versions = p.versions || [];
  const thread = p.thread || [];
  const lastUser = thread.map((t) => t.type).lastIndexOf('user');
  const lastVer = thread.map((t) => t.type).lastIndexOf('version');
  const active = p.status === 'running' || p.status === 'waiting';
  const pending = active && (p.shots || []).length > 0 && (versions.length === 0 || (p.state === 'revising' && lastUser > lastVer)) ? versions.length + 1 : null;
  const tabs = [];
  if (p.reference) tabs.push({ key: 'ref', label: 'Reference' });
  for (const v of versions) tabs.push({ key: v.v, label: `v${v.v}` });
  if (pending) tabs.push({ key: 'next', label: `v${pending}`, pending: true });
  return { tabs, pending };
}
export function viewSource(p, view) {
  if (!p) return null;
  if (view === 'ref' && p.reference) {
    const r = p.reference; const edges = [0, ...(r.cuts || []).filter((c) => c > 0 && c < r.duration), r.duration];
    const blocks = edges.slice(0, -1).map((a, i) => ({ id: `c${i + 1}`, start: a, dur: edges[i + 1] - a, tag: String(i + 1), thumb: null, status: 'done', progress: 1, title: `Reference cut ${i + 1}` }));
    return { kind: 'ref', url: r.video, poster: r.thumb, duration: r.duration, blocks, name: 'Reference' };
  }
  const shots = p.shots || [];
  const blocks = shots.map((s) => ({ id: s.id, start: s.start, dur: s.dur, tag: `${shotLabel(s.id)} · ${engine(s.primary).tag}`, short: shotLabel(s.id), color: engine(s.primary).color, thumb: s.thumb, status: s.status, progress: s.progress, title: `${s.label} — ${s.why || ''}` }));
  const total = shots.reduce((a, s) => Math.max(a, s.start + s.dur), 0);
  if (view === 'next') return { kind: 'next', url: null, duration: total, blocks, name: 'Rendering' };
  const v = (p.versions || []).find((x) => x.v === view);
  if (!v) return null;
  return { kind: 'version', url: v.url, duration: v.duration || total, blocks, name: `v${v.v}`, v };
}

// ---- timeline -----------------------------------------------------------------------------------
function ruler(duration) {
  const step = duration <= 8 ? 1 : duration <= 40 ? 5 : 10;
  const minor = duration <= 8 ? 0.5 : duration <= 40 ? 1 : 5;
  const ticks = [];
  for (let t = 0; t <= duration + 1e-6; t += minor) ticks.push({ t: Math.round(t * 100) / 100, major: Math.abs(t / step - Math.round(t / step)) < 1e-6 });
  return ticks;
}

export function Timeline({ src, t, onSeek, range, setRange, selectable, stripes, onEdit, onClear, hint, changed }) {
  const D = Math.max(0.1, src.duration || 0.1);
  const precise = isPrecise(D);
  const trackRef = useRef(null); const barRef = useRef(null); const drag = useRef(null);
  const [barLeft, setBarLeft] = useState(null);
  const [W, setW] = useState(0);
  useLayoutEffect(() => {
    const el = trackRef.current; if (!el) return;
    setW(el.clientWidth);
    if (!window.ResizeObserver) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tagFor = (b) => (!W || !b.short || (b.dur / D) * W - 2 >= b.tag.length * 6 + 9 ? b.tag : b.short);
  const pct = (x) => `${(x / D) * 100}%`;
  const xToT = (clientX) => { const r = trackRef.current.getBoundingClientRect(); return clamp((clientX - r.left) / r.width, 0, 1) * D; };
  const edges = useMemo(() => [...new Set([0, ...src.blocks.map((b) => b.start), ...src.blocks.map((b) => b.start + b.dur), D].map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b), [src.blocks, D]);
  // a span covers every shot it touches — unless Alt is held, then it is exactly what was dragged
  const span = (a, b, free) => {
    let lo = Math.min(a, b); let hi = Math.max(a, b);
    if (free) return hi - lo < 0.1 ? null : [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100];
    const s = [...edges].reverse().find((e) => e <= lo + 1e-3); const e = edges.find((x) => x >= hi - 1e-3);
    lo = s == null ? 0 : s; hi = e == null ? D : e;
    if (hi - lo < 1e-3) { const nx = edges.find((x) => x > lo + 1e-3); hi = nx == null ? D : nx; }
    return [lo, hi];
  };
  const blockAt = (tt) => src.blocks.find((b) => tt >= b.start && tt < b.start + b.dur) || src.blocks[src.blocks.length - 1];

  const down = (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); trackRef.current.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, t0: xToT(e.clientX), moved: false };
  };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 4) return;
    d.moved = true;
    if (!selectable) { onSeek(xToT(e.clientX)); return; }
    const r = span(d.t0, xToT(e.clientX), e.altKey); if (r) setRange(r);
  };
  const up = (e) => {
    const d = drag.current; if (!d) return; drag.current = null;
    try { trackRef.current.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    const tt = xToT(e.clientX);
    if (!selectable) { onSeek(tt); return; }
    if (d.moved) { bus.emit('range-done'); return; }
    if (d.handle) return;
    if (e.shiftKey) { const base = range || [t, t]; setRange(span(Math.min(base[0], tt), Math.max(base[1], tt), e.altKey) || base); bus.emit('range-done'); return; }
    const b = blockAt(tt); if (!b) return;
    setRange([b.start, Math.round((b.start + b.dur) * 1000) / 1000]); onSeek(b.start); bus.emit('range-done');
  };
  const grab = (which) => (e) => { // drag a bracket: the opposite edge is the anchor
    if (e.button !== 0 || !range) return;
    e.preventDefault(); e.stopPropagation(); trackRef.current.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, t0: which === 0 ? range[1] - 0.01 : range[0] + 0.01, moved: true, handle: true };
  };
  const scrub = useRef(false);
  const rDown = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); scrub.current = true; onSeek(xToT(e.clientX)); };
  const rMove = (e) => { if (scrub.current) onSeek(xToT(e.clientX)); };
  const rUp = () => { scrub.current = false; };

  useLayoutEffect(() => {
    if (!range || !trackRef.current || !barRef.current) { setBarLeft(null); return; }
    const tw = trackRef.current.clientWidth; const bw = barRef.current.offsetWidth;
    const mid = ((range[0] + range[1]) / 2 / D) * tw;
    setBarLeft(clamp(mid - bw / 2, 0, Math.max(0, tw - bw)));
  }, [range && range[0], range && range[1], D, src.kind, W]);

  const inRange = (b) => !range || (b.start < range[1] - 1e-3 && b.start + b.dur > range[0] + 1e-3);
  return html`<div class=${cx('tl', range && 'has-range', selectable && 'selectable')}>
    <div class="tl-ruler" onPointerDown=${rDown} onPointerMove=${rMove} onPointerUp=${rUp} onPointerCancel=${rUp}>
      ${ruler(D).map((k) => html`<span class=${cx('tick', k.major && 'major')} style=${`left:${pct(k.t)}`}>${k.major ? html`<em>${fmtTime(k.t)}</em>` : null}</span>`)}
    </div>
    <div class="tl-track" ref=${trackRef} onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; }}>
      ${src.blocks.map((b) => html`<div key=${b.id} title=${b.title}
          class=${cx('blk', b.status, !inRange(b) && 'dim', src.kind === 'ref' && 'refblk', changed && changed.includes(b.id) && 'changed')} style=${`left:${pct(b.start)};width:calc(${pct(b.dur)} - 2px)`}>
        ${b.thumb && html`<span class="blk-film" style=${`background-image:url(${b.thumb})`}></span>`}
        ${b.status === 'rendering' && html`<span class="blk-fill" style=${`width:${Math.round((b.progress || 0) * 100)}%`}></span>`}
        ${b.status === 'rendering' && html`<span class="blk-stripes"></span>`}
        ${b.color && html`<span class="blk-stripe" style=${`background:${b.color}`}></span>`}
        <span class="blk-tag">${tagFor(b)}</span>
        ${b.status === 'failed' && html`<span class="blk-fail"><${Icon} name="alert" size=${12} /></span>`}
      </div>`)}
      ${stripes && html`<div class="tl-rerender" style=${`left:${pct(stripes[0])};width:calc(${pct(stripes[1] - stripes[0])} - 2px)`}><span>RE-RENDERING</span></div>`}
      ${range && html`<div class="tl-range" style=${`left:${pct(range[0])};width:calc(${pct(range[1] - range[0])} - 2px)`}>
        <span class="rng-dur">${fmtDur(range[1] - range[0])}</span>
        <i class="rng-h l" onPointerDown=${grab(0)}></i><i class="rng-h r" onPointerDown=${grab(1)}></i>
      </div>`}
      ${src.kind !== 'next' && html`<div class="tl-playhead" style=${`left:${pct(clamp(t, 0, D))}`}><i></i></div>`}
    </div>
    <div class="tl-under">
      ${range
        ? html`<div class="rng-bar" ref=${barRef} style=${`left:${barLeft == null ? 0 : barLeft}px;visibility:${barLeft == null ? 'hidden' : 'visible'}`}>
            <span class="rng-times">${fmtRange(range, precise)}</span>
            <button class="pill-primary" onClick=${onEdit}>Edit this part</button>
            <button class="icon-btn sm" aria-label="Clear selection" title="Clear (Esc)" onClick=${onClear}><${Icon} name="x" size=${14} /></button>
          </div>`
        : html`<div class="tl-hint">${hint}</div>`}
    </div>
  </div>`;
}

// ---- video helpers ------------------------------------------------------------------------------
function Stage({ src, vref, onState, resume, shots }) {
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(true);
  useEffect(() => { setReady(false); setPaused(true); }, [src.url]);
  if (src.kind === 'next') {
    const rendering = (shots || []).filter((s) => s.status === 'rendering');
    const done = (shots || []).filter((s) => s.status === 'done').length;
    const cur = rendering[0];
    return html`<div class="stage"><div class="frame skel-frame">
      <div class="frame-msg"><${Spinner} size=${18} />
        <b>${cur ? `Rendering shot ${cur.id.replace(/\D/g, '')} of ${shots.length}` : done === (shots || []).length && done ? 'Assembling the cut' : 'Waiting to render'}</b>
        <span class="mono">${cur ? `${rendering.map((r) => engine(r.primary).tag).join(' + ')} · ${done} of ${shots.length} done` : `${done} of ${(shots || []).length} shots done`}</span>
      </div></div></div>`;
  }
  const meta = (e) => {
    const v = e.currentTarget; const r = resume.current;
    if (r) { try { v.currentTime = clamp(r.t || 0, 0, Math.max(0, (v.duration || 0) - 0.05)); } catch { /* not seekable yet */ } if (r.playing) v.play().catch(() => {}); resume.current = null; }
    onState();
  };
  return html`<div class="stage"><div class=${cx('frame', !ready && 'skel-frame')}>
    <video key=${src.url} ref=${vref} src=${src.url} poster=${src.poster || undefined} playsinline preload="auto" loop
      onLoadedMetadata=${meta} onLoadedData=${() => setReady(true)} onSeeked=${() => setReady(true)}
      onPlay=${() => { setPaused(false); onState(); }} onPause=${() => { setPaused(true); onState(); }} onTimeUpdate=${onState} onSeeking=${onState}
      onClick=${(e) => { const v = e.currentTarget; if (v.paused) v.play().catch(() => {}); else v.pause(); }}></video>
    ${paused && ready && html`<span class="big-play"><${Icon} name="play" size=${22} /></span>`}
  </div></div>`;
}

function Transport({ playing, t, D, muted, onToggle, onMute, disabled, right }) {
  const precise = isPrecise(D);
  return html`<div class="transport">
    <button class="icon-btn" disabled=${disabled} aria-label=${playing ? 'Pause' : 'Play'} title="Space" onClick=${onToggle}><${Icon} name=${playing ? 'pause' : 'play'} /></button>
    <span class="tc-now">${fmtTime(t, precise)} <span>/ ${fmtTime(D, precise)}</span></span>
    <span class="grow"></span>${right}
    <button class="icon-btn" disabled=${disabled} aria-label=${muted ? 'Unmute' : 'Mute'} onClick=${onMute}><${Icon} name=${muted ? 'mute' : 'volume'} /></button>
  </div>`;
}

// ---- panel --------------------------------------------------------------------------------------
export function Panel({ s, act }) {
  const p = s.project;
  const { tabs } = panelModel(p);
  const view = tabs.some((x) => x.key === s.panelView) ? s.panelView : (tabs[tabs.length - 1] || {}).key;
  const src = viewSource(p, view);
  const canCompare = tabs.filter((x) => !x.pending).length >= 2;
  const compare = s.compare && canCompare;
  const latest = p && p.versions.length ? p.versions[p.versions.length - 1] : null;
  const dl = compare ? null : src && src.url;
  if (!p || !src) return html`<aside class="panel"><div class="panel-head"></div><div class="stage"><div class="frame skel-frame"></div></div></aside>`;
  return html`<aside class=${cx('panel', compare && 'is-compare')} aria-label="Video">
    <div class="panel-head">
      ${compare ? html`<span class="panel-title">Compare</span>` : html`<div class="seg" role="tablist">
        ${tabs.map((tab) => html`<button key=${tab.key} role="tab" aria-selected=${view === tab.key ? 'true' : 'false'} class=${cx('seg-opt', view === tab.key && 'on', tab.pending && 'pending')}
            onClick=${() => act.setView(tab.key)}>${tab.pending && html`<${Spinner} size=${10} />`}${tab.label}${s.unseen[tab.key] && html`<i class="unseen"></i>`}</button>`)}
      </div>`}
      <span class="grow"></span>
      <button class=${cx('icon-btn', compare && 'on')} disabled=${!canCompare} aria-pressed=${compare ? 'true' : 'false'} title=${canCompare ? (compare ? 'Exit compare (Esc)' : 'Compare side by side') : 'Compare needs two things to play'}
        aria-label="Compare" onClick=${() => act.setCompare(!compare)}><${Icon} name="compare" /></button>
      ${dl ? html`<a class="icon-btn" href=${dl} download=${`${(p.title || 'cut36').replace(/[^\w-]+/g, '-')}-${src.name}.mp4`} title=${`Download ${src.name}`} aria-label="Download"><${Icon} name="download" /></a>`
        : html`<button class="icon-btn" disabled aria-label="Download" title="Nothing to download yet"><${Icon} name="download" /></button>`}
    </div>
    ${compare ? html`<${Compare} s=${s} act=${act} p=${p} tabs=${tabs.filter((x) => !x.pending)} />` : html`<${Single} key="single" s=${s} act=${act} p=${p} src=${src} view=${view} latest=${latest} />`}
  </aside>`;
}

function Single({ s, act, p, src, view }) {
  const vref = useRef(null);
  const resume = useRef(s.preset && s.preset.seek != null ? { t: s.preset.seek, playing: false } : null);
  const [st, setSt] = useState({ t: resume.current ? resume.current.t : 0, playing: false, muted: false });
  const raf = useRef(0);
  const sync = () => { const v = vref.current; if (!v) return; setSt((o) => ({ t: v.seeking && resume.current ? o.t : v.currentTime, playing: !v.paused, muted: v.muted })); };
  // carry the playhead and play state across a switch
  const prevUrl = useRef(src.url);
  if (prevUrl.current !== src.url) { const v = vref.current; if (v && prevUrl.current && !resume.current) resume.current = { t: v.currentTime, playing: !v.paused }; prevUrl.current = src.url; }
  useEffect(() => {
    if (!st.playing) return;
    const loop = () => { const v = vref.current; if (v) setSt((o) => (Math.abs(o.t - v.currentTime) > 0.01 ? { ...o, t: v.currentTime } : o)); raf.current = requestAnimationFrame(loop); };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [st.playing]);
  const seek = (t) => { const v = vref.current; setSt((o) => ({ ...o, t })); if (v && v.readyState >= 1) { try { v.currentTime = clamp(t, 0, Math.max(0, (v.duration || src.duration) - 0.03)); } catch { /* ignore */ } } else resume.current = { t, playing: false }; };
  const toggle = () => { const v = vref.current; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  useBus('seek', ({ t, v }) => { if (v != null && v !== view && (p.versions || []).some((x) => x.v === v)) { resume.current = { t, playing: false }; act.setView(v); setSt((o) => ({ ...o, t })); } else seek(t); }, [view, src.url]);
  useBus('toggle-play', toggle, [src.url]);
  const selectable = src.kind === 'version' && p.status !== 'running';
  const lastUser = [...(p.thread || [])].reverse().find((i) => i.type === 'user');
  const stripes = src.kind === 'version' && p.state === 'revising' && p.status === 'running' && lastUser && lastUser.range ? lastUser.range : null;
  const hint = src.kind === 'ref' ? `@${p.reference.creator} · ${src.blocks.length} cuts measured`
    : src.kind === 'next' ? 'Shots fill in as they render'
    : p.status === 'running' ? 'Re-rendering — the rest of the cut stays playable'
    : 'Drag across shots to select a part, then say what should change';
  return html`
    <${Stage} src=${src} vref=${vref} onState=${sync} resume=${resume} shots=${p.shots} />
    <${Transport} playing=${st.playing} t=${st.t} D=${src.duration} muted=${st.muted} disabled=${!src.url} onToggle=${toggle}
      onMute=${() => { const v = vref.current; if (v) { v.muted = !v.muted; sync(); } }} />
    <${Timeline} src=${src} t=${st.t} onSeek=${seek} selectable=${selectable} range=${selectable ? s.range : null} setRange=${act.setRange}
      stripes=${stripes} hint=${hint} onEdit=${() => bus.emit('focus-composer')} onClear=${() => act.setRange(null)} />`;
}

function Compare({ s, act, p, tabs }) {
  const keys = tabs.map((x) => x.key);
  const def = () => { const vs = keys.filter((k) => k !== 'ref'); return vs.length >= 2 ? [vs[vs.length - 2], vs[vs.length - 1]] : [keys[0], keys[keys.length - 1]]; };
  const [pair, setPair] = useState(def);
  const a = viewSource(p, keys.includes(pair[0]) ? pair[0] : keys[0]);
  const b = viewSource(p, keys.includes(pair[1]) ? pair[1] : keys[keys.length - 1]);
  const va = useRef(null); const vb = useRef(null);
  const [st, setSt] = useState({ t: s.preset && s.preset.seek != null ? s.preset.seek : 0, playing: false, muted: false });
  const D = b.duration;
  const init = useRef(st.t);
  const each = (fn) => [va.current, vb.current].forEach((v) => v && fn(v));
  const seek = (t) => { setSt((o) => ({ ...o, t })); each((v) => { try { v.currentTime = clamp(t, 0, Math.max(0, (v.duration || D) - 0.03)); } catch { /* ignore */ } }); };
  const toggle = () => { const m = vb.current; if (!m) return; if (m.paused) each((v) => v.play().catch(() => {})); else each((v) => v.pause()); };
  useEffect(() => {
    if (!st.playing) return; let id = 0;
    const loop = () => { const m = vb.current; const o = va.current; if (m) { setSt((x) => ({ ...x, t: m.currentTime }));
      if (o && o.duration && Math.abs(o.currentTime - Math.min(m.currentTime, o.duration)) > 0.18) { try { o.currentTime = Math.min(m.currentTime, o.duration - 0.03); } catch { /* ignore */ } } } id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop); return () => cancelAnimationFrame(id);
  }, [st.playing]);
  useBus('seek', ({ t }) => seek(t), [a.url, b.url]);
  useBus('toggle-play', toggle, [a.url, b.url]);
  const side = (src, ref, i) => html`<div class="cmp-side">
    <div class="cmp-label"><span class="select"><select aria-label=${i ? 'Right side' : 'Left side'} value=${String(src.kind === 'ref' ? 'ref' : src.v.v)}
        onChange=${(e) => { const k = e.target.value === 'ref' ? 'ref' : Number(e.target.value); setPair((pr) => (i ? [pr[0], k] : [k, pr[1]])); }}>
        ${tabs.map((x) => html`<option value=${String(x.key)}>${x.label}</option>`)}</select><${Icon} name="down" size=${12} /></span>
      <span class="cmp-note">${src.kind === 'ref' ? `@${p.reference.creator}` : src.v.note}</span>${i === 1 && html`<span class="cmp-audio" title="Audio plays from this side"><${Icon} name=${st.muted ? 'mute' : 'volume'} size=${12} /></span>`}</div>
    <div class="stage"><div class="frame">
      <video key=${src.url} ref=${ref} src=${src.url} poster=${src.poster || undefined} playsinline preload="auto" loop muted=${i === 0 ? true : st.muted}
        onLoadedMetadata=${(e) => { try { e.currentTarget.currentTime = clamp(init.current, 0, Math.max(0, e.currentTarget.duration - 0.05)); } catch { /* ignore */ } }}
        onPlay=${i ? () => setSt((o) => ({ ...o, playing: true })) : undefined} onPause=${i ? () => setSt((o) => ({ ...o, playing: false })) : undefined}
        onClick=${toggle}></video></div></div>
  </div>`;
  const changed = b.kind === 'version' ? (b.v.changed || []) : [];
  const marks = b.blocks.filter((x) => changed.includes(x.id));
  return html`
    <div class="cmp">${side(a, va, 0)}${side(b, vb, 1)}</div>
    <${Transport} playing=${st.playing} t=${st.t} D=${D} muted=${st.muted} onToggle=${toggle} onMute=${() => setSt((o) => ({ ...o, muted: !o.muted }))} />
    <${Timeline} src=${{ ...b, blocks: b.blocks.map((x) => (changed.includes(x.id) ? { ...x, tag: x.tag } : x)) }} t=${st.t} onSeek=${seek} selectable=${false} range=${null} setRange=${() => {}} changed=${changed}
      hint=${marks.length ? `Changed in ${b.name}: ${marks.map((m) => shotLabel(m.id)).join(', ')}` : `One transport drives both · audio from the right`} />`;
}
