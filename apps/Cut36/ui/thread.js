// Thread renderers — one component per ThreadItem type in docs/api.md.
import { html, useState, useRef, useEffect } from './vendor/preact-htm.js';
import { Icon, Spinner } from './icons.js';
import { cx, fmtTime, fmtRange, fmtDur, fmtCount, fmtMs, isPrecise, engine, shotLabel, bus } from './util.js';

// ---- shared bits --------------------------------------------------------------------------------
export function Thumb({ src, video, t = 0.5, cls = '', alt = '' }) {
  if (src) return html`<img class=${cx('thumb', cls)} src=${src} alt=${alt} draggable=${false} />`;
  if (video) return html`<video class=${cx('thumb', cls)} src=${`${video}#t=${t}`} preload="metadata" muted playsinline tabindex="-1"></video>`;
  return html`<span class=${cx('thumb thumb-empty', cls)}><${Icon} name="film" /></span>`;
}

export function Switch({ on, disabled, busy, onChange, label }) {
  return html`<button type="button" role="switch" aria-checked=${on ? 'true' : 'false'} aria-label=${label} disabled=${disabled || busy}
    class=${cx('switch', on && 'on', busy && 'busy')} onClick=${(e) => { e.stopPropagation(); onChange(!on); }}><i></i></button>`;
}

function Rich({ text }) {
  const lines = String(text || '').split('\n');
  return lines.map((line, i) => html`${i > 0 && html`<br />`}${line.split(/(\*\*[^*]+\*\*)/).map((part) => (/^\*\*.+\*\*$/.test(part) ? html`<strong>${part.slice(2, -2)}</strong>` : part))}`);
}

const PART_LABELS = { spread: ['Spread', 'spread'], outlier: ['× followers', '× foll.'], comments: ['Comments', 'comm.'], likes: ['Likes', 'likes'] };
const PART_ORDER = ['spread', 'outlier', 'comments', 'likes'];

/** The engagement signal with its working shown: four parts, hollow when the number was not observable. */
export function SignalBar({ signal, detail = false }) {
  if (!signal) return null;
  const parts = signal.parts || {};
  const seen = PART_ORDER.filter((k) => parts[k] && parts[k].observed).length;
  const score = Math.round((signal.score || 0) * 100);
  const head = html`<div class="sig-head"><span class="sig-score"><b>${score}</b> signal</span><span class="sig-cov">${seen} of 4 observed</span></div>`;
  if (detail) {
    return html`<div class="sig detail" title=${(signal.notes || []).join(' ')}>${head}
      ${PART_ORDER.map((k) => { const p = parts[k] || {}; return html`<div class=${cx('sig-row', !p.observed && 'hollow')}>
        <span class="sig-name">${PART_LABELS[k][0]}</span>
        <span class="sig-track"><i style=${`width:${p.observed ? Math.max(4, Math.round((p.value || 0) * 100)) : 0}%`}></i></span>
        <span class="sig-raw">${p.observed ? (k === 'outlier' ? `${p.raw}×` : typeof p.raw === 'number' && !/%/.test(p.unit || '') ? fmtCount(p.raw) : `${p.raw}%`) : 'not seen'}</span>
      </div>`; })}
    </div>`;
  }
  return html`<div class="sig" title=${(signal.notes || []).join(' ')}>${head}
    <div class="sig-segs">${PART_ORDER.map((k) => { const p = parts[k] || {}; return html`<span class=${cx('sig-seg', !p.observed && 'hollow')}>
      <span class="sig-track"><i style=${`width:${p.observed ? Math.max(6, Math.round((p.value || 0) * 100)) : 0}%`}></i></span>
      <em>${PART_LABELS[k][1]}</em></span>`; })}</div>
  </div>`;
}

/** 9:16 reference tile: poster at rest, plays muted on hover. */
export function RefPoster({ r, playing, sound = false, children }) {
  const [hover, setHover] = useState(false);
  const live = playing || hover;
  return html`<div class="ref-poster" onMouseEnter=${() => setHover(true)} onMouseLeave=${() => setHover(false)}>
    <${Thumb} src=${r.thumb} video=${r.video} alt="" />
    ${live && html`<video class="ref-live" src=${r.video} autoplay loop muted=${!(sound && playing)} playsinline></video>`}
    <div class="ref-scrim">${r.format && html`<i class="ref-format">${typeof r.format === 'string' ? r.format : r.format.name}</i>`}<b>@${r.creator}</b><span>${r.title}</span></div>
    ${children}
  </div>`;
}
export const Metrics = ({ r }) => html`<div class="metrics">
  <div><b>${fmtCount(r.metrics?.likes)}</b><span>likes</span></div>
  <div><b>${fmtCount(r.metrics?.comments)}</b><span>comments</span></div>
  <div><b>${r.metrics?.views != null ? fmtCount(r.metrics.views) : fmtTime(r.duration)}</b><span>${r.metrics?.views != null ? 'views' : 'length'}</span></div>
</div>`;

// ---- item renderers -----------------------------------------------------------------------------
function UserItem({ item, duration }) {
  const att = item.attachments || [];
  return html`<div class=${cx('msg-user', item._local && 'local')}>
    <div class="bubble">
      ${att.length > 0 && html`<div class="bubble-att">${att.map((a) => (a.kind === 'video' || a.kind === 'image'
        ? html`<${Thumb} src=${a.thumb} video=${a.localUrl} cls="att" alt=${a.name} />`
        : html`<span class="att-file"><${Icon} name=${a.kind === 'audio' ? 'audio' : 'film'} />${a.name}</span>`))}</div>`}
      ${item.range && html`<button class="chip-range" onClick=${() => bus.emit('select-range', item.range)}><${Icon} name="film" size=${12} />${fmtRange(item.range, isPrecise(duration))}</button>`}
      ${item.text && html`<div class="bubble-text">${item.text}</div>`}
    </div>
  </div>`;
}

const Director = ({ item }) => html`<div class="msg-director"><${Rich} text=${item.text} /></div>`;

function StepGlyph({ status }) {
  if (status === 'running') return html`<span class="glyph"><${Spinner} /></span>`;
  if (status === 'failed') return html`<span class="glyph danger"><${Icon} name="alert" /></span>`;
  if (status === 'skipped') return html`<span class="glyph mute"><${Icon} name="skip" /></span>`;
  return html`<span class="glyph ok"><${Icon} name="check" /></span>`;
}
function StepRow({ step }) {
  const [open, setOpen] = useState(step.status === 'failed');
  const can = !!step.detail;
  return html`<div class="step-wrap">
    <div class=${cx('step', can && 'can', step.status)} onClick=${can ? () => setOpen(!open) : undefined} role=${can ? 'button' : undefined}>
      <${StepGlyph} status=${step.status} />
      <span class="role">${step.role}</span>
      <span class="step-text">${step.text}</span>
      ${can && html`<span class=${cx('caret', open && 'open')}><${Icon} name="right" size=${12} /></span>`}
      <span class="step-ms">${fmtMs(step.ms)}</span>
    </div>
    ${open && can && html`<pre class="step-detail">${step.detail}</pre>`}
  </div>`;
}
function Steps({ item }) {
  const steps = item.steps || [];
  const allDone = steps.length > 0 && steps.every((s) => s.status === 'done' || s.status === 'skipped');
  const [override, setOverride] = useState(null);
  const collapsed = override == null ? !!item.collapsed && allDone : override;
  const total = steps.reduce((a, s) => a + (s.ms || 0), 0);
  const failed = steps.some((s) => s.status === 'failed');
  if (collapsed) {
    return html`<div class="steps"><button class="steps-sum" onClick=${() => setOverride(false)}>
      <${StepGlyph} status=${failed ? 'failed' : 'done'} />
      <span class="steps-title">${item.title}</span>
      <span class="steps-meta">${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${total ? ` · ${fmtMs(total)}` : ''}</span>
      <span class="caret"><${Icon} name="right" size=${12} /></span>
    </button></div>`;
  }
  return html`<div class="steps">
    ${allDone && item.collapsed && html`<button class="steps-sum open" onClick=${() => setOverride(true)}>
      <${StepGlyph} status="done" /><span class="steps-title">${item.title}</span>
      <span class="caret open"><${Icon} name="right" size=${12} /></span></button>`}
    ${steps.map((st) => html`<${StepRow} key=${st.id} step=${st} />`)}
  </div>`;
}

function Form({ item, act }) {
  const qs = item.questions || [];
  const init = () => { const v = {}; for (const q of qs) v[q.id] = q.kind === 'text' ? '' : q.multi ? (q.recommended ? [q.recommended] : []) : q.recommended; return v; };
  const [val, setVal] = useState(init);
  const [busy, setBusy] = useState(null);
  if (item.status !== 'waiting') {
    const a = item.answer || {};
    const picks = a.surprise ? ['Surprise me — the director chose'] : qs.map((q) => {
      const v = a[q.id]; if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null;
      if (q.kind === 'text') return `“${v}”`;
      return [].concat(v).map((x) => (q.options.find((o) => o.value === x) || {}).label || x).join(' + ');
    }).filter(Boolean);
    return html`<div class="sum-row"><span class="glyph ok"><${Icon} name="check" /></span><span class="sum-text">${picks.join(' · ') || 'Answered'}</span></div>`;
  }
  const pick = (q, v) => setVal((s) => ({ ...s, [q.id]: q.multi ? (s[q.id].includes(v) ? s[q.id].filter((x) => x !== v) : [...s[q.id], v]) : v }));
  const send = async (value, which) => { setBusy(which); try { await act.answer(item.id, value); } finally { setBusy(null); } };
  return html`<div class="card form">
    ${qs.map((q) => html`<div class="q" key=${q.id}>
      <div class="q-label">${q.label}</div>
      ${q.kind === 'text'
        ? html`<input class="q-input" type="text" placeholder=${q.placeholder || ''} value=${val[q.id]} onInput=${(e) => setVal((s) => ({ ...s, [q.id]: e.target.value }))}
            onKeyDown=${(e) => { if (e.key === 'Enter') send(val, 'go'); }} />`
        : html`<div class="chips">${q.options.map((o) => { const on = q.multi ? val[q.id].includes(o.value) : val[q.id] === o.value; return html`
            <button type="button" class=${cx('chip', on && 'on')} aria-pressed=${on ? 'true' : 'false'} title=${o.hint || ''} onClick=${() => pick(q, o.value)}>${o.label}</button>`; })}</div>`}
    </div>`)}
    <div class="card-foot">
      <button class="btn ghost" disabled=${!!busy} onClick=${() => send({ surprise: true }, 'sur')}>${busy === 'sur' ? html`<${Spinner} size=${12} />` : null}${item.surpriseLabel || 'Surprise me'}</button>
      <button class="btn primary" disabled=${!!busy} onClick=${() => send(val, 'go')}>${busy === 'go' ? html`<${Spinner} size=${12} />` : null}${item.submitLabel || 'Make it'}</button>
    </div>
  </div>`;
}

function ConnectorAsk({ item, act }) {
  const reqs = item.requests || [];
  const [val, setVal] = useState(() => Object.fromEntries(reqs.map((r) => [r.connector, false])));
  const [busy, setBusy] = useState(false);
  if (item.status !== 'waiting') {
    const a = item.answer || {};
    const on = reqs.filter((r) => a[r.connector]).map((r) => r.name);
    const off = reqs.filter((r) => !a[r.connector]).map((r) => r.name);
    return html`<div class="sum-row"><span class=${cx('glyph', on.length ? 'ok' : 'mute')}><${Icon} name=${on.length ? 'check' : 'skip'} /></span>
      <span class="sum-text">${[on.length && `${on.join(', ')} switched on`, off.length && `${off.join(', ')} left off — using the fallback`].filter(Boolean).join(' · ')}</span></div>`;
  }
  const go = async () => { setBusy(true); try { await act.answer(item.id, val); } finally { setBusy(false); } };
  return html`<div class="card conn-ask">
    <div class="ask-text">${item.text || item.title}</div>
    ${reqs.map((r) => html`<div class="ask-row" key=${r.connector}>
      <span class="eng-dot" style=${`background:${engine(r.connector).color}`}></span>
      <div class="ask-main">
        <div class="ask-name">${r.name}<span class="ask-shots">${(r.shots || []).map(shotLabel).join(' ')}</span></div>
        <div class="ask-reason">${r.reason}</div>
        <div class="ask-fallback">${!r.installed ? 'Not installed on this machine. ' : ''}${val[r.connector] ? 'Stays on until you switch it off.' : `If it stays off: ${r.fallback}`}</div>
      </div>
      <${Switch} on=${val[r.connector]} disabled=${!r.installed || busy} label=${`Turn ${r.name} on`} onChange=${(v) => setVal((s) => ({ ...s, [r.connector]: v }))} />
    </div>`)}
    <div class="card-foot"><span class="foot-note"></span>
      <button class="btn primary" disabled=${busy} onClick=${go}>${busy ? html`<${Spinner} size=${12} />` : null}Continue</button></div>
  </div>`;
}

function References({ item, act, s }) {
  const cands = item.candidates || [];
  const [sel, setSel] = useState(item.chosen || (cands[0] && cands[0].id));
  const [busy, setBusy] = useState(false);
  if (item.status !== 'waiting') {
    const r = cands.find((c) => c.id === item.chosen);
    if (!r) return html`<div class="sum-row"><span class="glyph mute"><${Icon} name="skip" /></span><span class="sum-text">No reference used.</span></div>`;
    return html`<button class="ref-sum" onClick=${() => act.setView('ref')}>
      <${Thumb} src=${r.thumb} video=${r.video} cls="ref-sum-thumb" />
      <span class="ref-sum-main"><b>${r.format ? `${typeof r.format === 'string' ? r.format : r.format.name} · ` : 'Reference · '}@${r.creator}</b><span>${item.reason || r.why || r.title}</span></span>
      <span class="ref-sum-score">${Math.round((r.signal?.score || 0) * 100)}<em>signal</em></span>
    </button>`;
  }
  if (!cands.length) return html`<div class="card"><div class="ask-text">Scout found nothing strong for this — describe the vibe or attach a link.</div></div>`;
  const go = async () => { setBusy(true); try { await act.answer(item.id, sel); } finally { setBusy(false); } };
  const selected = cands.find((c) => c.id === sel);
  return html`<div class="card refs">
    <div class="card-head"><span class="card-title">${item.title}</span><span class="card-meta">${item.pool}</span></div>
    <div class="ref-tiles" style=${`--n:${cands.length}`}>
      ${cands.map((r) => html`<div class=${cx('ref-tile', sel === r.id && 'sel')} key=${r.id} role="button" tabindex="0" aria-pressed=${sel === r.id ? 'true' : 'false'}
          onClick=${() => setSel(r.id)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r.id); } }}>
        <${RefPoster} r=${r}>
          ${item.chosen === r.id && html`<span class="badge pick">Director’s pick</span>`}
          ${sel === r.id && html`<span class="badge check"><${Icon} name="check" size=${12} /></span>`}
        <//>
        <${Metrics} r=${r} />
        <${SignalBar} signal=${r.signal} />
        <div class="ref-why">${r.why}</div>
      </div>`)}
    </div>
    <div class="card-foot">
      <span class="foot-note">${selected && selected.id === item.chosen ? item.reason : selected ? selected.why : ''}</span>
      <button class="btn primary" disabled=${busy || !sel} onClick=${go}>${busy ? html`<${Spinner} size=${12} />` : null}Use this reference</button>
    </div>
  </div>`;
}

function Pitches({ item, act }) {
  const [sel, setSel] = useState(item.chosen || null);
  const [busy, setBusy] = useState(false);
  const waiting = item.status === 'waiting';
  const chosen = waiting ? sel : item.chosen;
  const go = async () => { setBusy(true); try { await act.answer(item.id, sel); } finally { setBusy(false); } };
  return html`<div class=${cx('pitches', !waiting && 'resolved')}>
    <div class="pitch-row" style=${`--n:${(item.pitches || []).length}`}>
      ${(item.pitches || []).map((p) => html`<div key=${p.id} class=${cx('pitch', chosen === p.id && 'sel', waiting && 'can')} role=${waiting ? 'button' : undefined} tabindex=${waiting ? 0 : undefined}
          onClick=${waiting ? () => setSel(p.id) : undefined} onKeyDown=${waiting ? (e) => { if (e.key === 'Enter') setSel(p.id); } : undefined}>
        <div class="pitch-name">${p.name}${chosen === p.id && html`<span class="badge check inline"><${Icon} name="check" size=${12} /></span>`}</div>
        <div class="pitch-log">${p.logline}</div>
        <ul class="pitch-moves">${(p.moves || []).map((m) => html`<li>${m}</li>`)}</ul>
      </div>`)}
    </div>
    ${(item.reason || waiting) && html`<div class="card-foot bare">
      <span class="foot-note">${item.reason ? html`<b>${waiting ? 'Director’s pick: ' : item.status === 'auto' ? 'Chosen by the director: ' : 'Going with this: '}</b>${item.reason}` : ''}</span>
      ${waiting && html`<button class="btn primary" disabled=${busy || !sel} onClick=${go}>${busy ? html`<${Spinner} size=${12} />` : null}Go with this</button>`}
    </div>`}
  </div>`;
}

function ShotMap({ item, s }) {
  const shots = s.project?.shots || [];
  return html`<div class="card shotmap">
    <div class="card-head"><span class="card-title">${item.title || 'Shot map'}</span>${item.styleKit && html`<span class="kit">${item.styleKit}</span>`}</div>
    ${item.note && html`<div class="card-note">${item.note}</div>`}
    <div class="shot-strip" style=${`--n:${shots.length || 5}`}>
      ${shots.map((sh) => html`<div class=${cx('shot-tile', sh.status)} key=${sh.id} title=${sh.why || ''}>
        <div class="shot-pic">
          ${sh.thumb ? html`<img src=${sh.thumb} alt="" draggable=${false} />` : html`<span class=${cx('skel', sh.status === 'rendering' && 'stripes')}></span>`}
          ${sh.status === 'rendering' && html`<span class="shot-prog"><i style=${`width:${Math.round((sh.progress || 0) * 100)}%`}></i></span>`}
          ${sh.status === 'failed' && html`<span class="shot-fail"><${Icon} name="alert" /></span>`}
        </div>
        <div class="shot-tag"><i style=${`background:${engine(sh.primary).color}`}></i>${shotLabel(sh.id)} · ${engine(sh.primary).tag}<span>${fmtDur(sh.dur)}</span></div>
        <div class="shot-label">${sh.label}</div>
      </div>`)}
      ${!shots.length && [0, 1, 2, 3, 4].map(() => html`<div class="shot-tile"><div class="shot-pic"><span class="skel"></span></div></div>`)}
    </div>
  </div>`;
}

function VersionCard({ item, s, act }) {
  const p = s.project;
  const viewing = s.panelView === item.v && !s.compare;
  const shots = p?.shots || [];
  const th = (shots.find((x) => (item.changed || []).includes(x.id) && x.thumb) || shots.find((x) => x.thumb) || {}).thumb;
  const changed = (item.changed || []).map(shotLabel).join(', ');
  return html`<button class=${cx('ver-card', viewing && 'viewing')} onClick=${() => act.setView(item.v)}>
    <${Thumb} src=${th} video=${item.url} cls="ver-thumb" />
    <span class="ver-main"><b>v${item.v}<span> — ${item.note || 'New version'}</span></b>
      <span>${fmtDur(item.duration)}${changed ? ` · changed ${changed}` : ''}</span></span>
    ${viewing ? html`<span class="tag">Viewing</span>` : html`<span class="ver-open"><${Icon} name="right" /></span>`}
  </button>
  ${p && p.status === 'done' && item.v === (p.versions[p.versions.length - 1] || {}).v && act.savePlaybook && html`<button class="link playbook-save" onClick=${() => act.savePlaybook()} title="Keep the way this film was made, to run on any other product">Love it? Save this as a playbook</button>`}`;
}

function Critique({ item, s }) {
  if (item.status === 'running') return html`<div class="steps"><div class="step running"><span class="glyph"><${Spinner} /></span><span class="role">CRITIC</span><span class="step-text">Watching v${item.v} against the reference</span></div></div>`;
  const precise = isPrecise((s.project?.versions || []).find((v) => v.v === item.v)?.duration);
  const flags = (item.measured || []).filter((m) => !m.ok).length;
  return html`<div class="critique">
    <div class="crit-head"><span class="role">CRITIC</span><span class="crit-verdict">${item.verdict}</span></div>
    ${(item.measured || []).length > 0 && html`<div class="crit-measured">
      ${item.measured.map((m) => html`<div class=${cx('crit-m', !m.ok && 'flag')}>
        <span class=${cx('glyph', m.ok ? 'ok' : 'warn')}><${Icon} name=${m.ok ? 'check' : 'flag'} size=${14} /></span>
        <span class="crit-label">${m.label}</span><span class="crit-val">${m.value}</span></div>`)}
    </div>`}
    ${(item.notes || []).map((n) => html`<button class="crit-note" onClick=${() => bus.emit('seek', { t: n.t, v: item.v, shot: n.shot })} title="Jump to this moment">
      <span class="tc">${fmtTime(n.t, precise)}</span>
      <span class="note-main"><b>${n.issue}</b><span>${n.evidence}</span><span class="note-fix">${n.fix}</span></span>
      <span class="note-shot">${shotLabel(n.shot)}</span>
    </button>`)}
    ${!(item.notes || []).length && !flags && html`<div class="crit-clear">No notes.</div>`}
  </div>`;
}

function ErrorItem({ item, act, last }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const retry = async () => { setBusy(true); try { await act.retry(); } finally { setBusy(false); } };
  return html`<div class="err">
    <div class="err-line"><span class="glyph danger"><${Icon} name="alert" /></span><span class="err-text">${item.text}</span></div>
    <div class="err-actions">
      ${last && html`<button class="link" disabled=${busy} onClick=${retry}>${busy ? html`<${Spinner} size=${12} />` : html`<${Icon} name="retry" size=${14} />`}Retry</button>`}
      ${item.detail && html`<button class="link mute" onClick=${() => setOpen(!open)}>${open ? 'Hide details' : 'Details'}</button>`}
    </div>
    ${open && item.detail && html`<pre class="step-detail">${item.detail}</pre>`}
  </div>`;
}


/** Work-in-progress the agent wants you to see as it lands: reference frames, keyframes, authored scenes, the raw generated take. */
function Preview({ item }) {
  const [open, setOpen] = useState(false);
  return html`<div class="preview">
    <div class="preview-head"><span class="glyph"><${Icon} name="film" size=${14} /></span><b>${item.title}</b>${item.caption && html`<span>${item.caption}</span>`}</div>
    ${item.video ? html`<video class="preview-video" src=${item.video} controls muted playsinline preload="metadata"></video>`
      : item.image && html`<button class=${cx('preview-image', open && 'open')} onClick=${() => setOpen(!open)} title=${open ? 'Shrink' : 'Enlarge'}><img src=${item.image} alt=${item.title} loading="lazy" /></button>`}
  </div>`;
}

const STAGES = [['research', 'Research'], ['discovery', 'Discovery'], ['script', 'Script'], ['storyboard', 'Storyboard'], ['film', 'Film'], ['edit', 'Edit'], ['review', 'Review']];
// long steps say how long they usually take, so a wait reads as progress rather than a hang
const USUAL = [[/^Generating the film|^Filming the creator/i, 'usually 2–4 min'], [/^Drawing the storyboard/i, 'about a minute'], [/^Rendering \d+ shots|^Shooting \d+ keyframes/i, 'a minute or two'], [/^Script draft|^Writing/i, 'under a minute'], [/^Recording the voiceover/i, 'a few seconds']];
const STAGE_OF = { intake: 'research', form: 'research', scouting: 'discovery', reference: 'discovery', connectors: 'discovery', pitching: 'script', planning: 'script', producing: 'film', assembling: 'edit', critiquing: 'review', revising: 'review', done: 'done' };
const seenAt = new Map(); // step id → when this client first saw it running

/** Pinned above the composer while the crew is working: which stage, what is happening right now, for how long. */
export function RunCard({ p }) {
  const [, tick] = useState(0);
  const live = p && (p.status === 'running' || p.status === 'waiting');
  useEffect(() => { if (!live) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [live]);
  if (!live) return null;
  const groups = (p.thread || []).filter((i) => i.type === 'steps');
  let cur = null;
  for (const g of groups) for (const st of g.steps) if (st.status === 'running') cur = st;
  if (cur && !seenAt.has(cur.id)) seenAt.set(cur.id, Date.now());
  const secs = cur ? Math.round((Date.now() - seenAt.get(cur.id)) / 1000) : 0;
  const total = Math.round((Date.now() - new Date(p.createdAt).getTime()) / 1000);
  let stage = STAGE_OF[p.state] || 'research';
  // the plan state covers writing, drawing and generating: say which one is actually happening
  if (cur && (p.state === 'planning' || p.state === 'producing')) { if (cur.role === 'ARTIST') stage = 'storyboard'; else if (/^(Generating|Filming|Shooting|Rendering)/i.test(cur.text)) stage = 'film'; else if (cur.role === 'WRITER') stage = 'script'; }
  const idx = STAGES.findIndex((x) => x[0] === stage);
  const usual = cur ? (USUAL.find(([re]) => re.test(cur.text)) || [])[1] : null;
  const shots = p.shots || []; const done = shots.filter((x) => x.status === 'done').length;
  const fmt = (n) => (n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${n}s`);
  const waiting = p.status === 'waiting';
  return html`<div class=${cx('runcard', waiting && 'waiting')} role="status">
    <div class="runcard-stages">${STAGES.map(([k, label], i) => html`<span class=${cx('stage', i < idx && 'done', i === idx && 'now')}>${i < idx ? html`<${Icon} name="check" size=${11} />` : html`<i></i>`}${label}</span>`)}</div>
    <div class="runcard-now">
      ${waiting ? html`<i class="dot accent"></i>` : html`<${Spinner} size=${12} />`}
      <span class="runcard-role">${waiting ? 'YOU' : cur ? cur.role : 'CREW'}</span>
      <span class="runcard-text">${waiting ? 'Waiting for your answer above' : cur ? cur.text : 'Working'}</span>
      ${p.state === 'producing' && shots.length > 0 && html`<span class="runcard-count">${done}/${shots.length} shots</span>`}
      ${usual && !waiting && html`<span class="runcard-usual">${usual}</span>`}
      <span class="runcard-time" title="this step · whole run">${cur && !waiting ? fmt(secs) + ' · ' : ''}${fmt(total)}</span>
    </div>
  </div>`;
}

const RENDER = { preview: Preview, user: UserItem, director: Director, steps: Steps, form: Form, connectors: ConnectorAsk, references: References, pitches: Pitches,
  shotmap: ShotMap, version: VersionCard, critique: Critique, error: ErrorItem };

export function Thread({ s, act }) {
  const p = s.project;
  const ref = useRef(null);
  const stick = useRef(true);
  const items = [...(p?.thread || []), ...s.localItems];
  const duration = p?.versions?.length ? p.versions[p.versions.length - 1].duration : 0;
  const sig = items.length + ':' + (items.length ? JSON.stringify(items[items.length - 1]).length : 0) + ':' + (p?.shots || []).map((x) => x.status).join('');
  useEffect(() => { const el = ref.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [sig, s.project?.id]);
  useEffect(() => { stick.current = true; }, [s.project?.id]);
  useEffect(() => { // keep the newest item in view while the column reflows (panel sliding in, images landing)
    const el = ref.current; if (!el || !window.ResizeObserver) return;
    const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  const onScroll = () => { const el = ref.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140; };
  const lastErr = [...items].reverse().find((i) => i.type === 'error');
  return html`<div class="thread-scroll" ref=${ref} onScroll=${onScroll}>
    <div class="thread">
      ${s.projectLoading && !items.length && html`<div class="thread-skel"><span class="skel bubble-skel"></span><span class="skel line"></span><span class="skel line short"></span></div>`}
      ${items.map((item) => { const C = RENDER[item.type]; if (!C) return null;
        return html`<div class=${cx('item', 'item-' + item.type)} key=${item.id}><${C} item=${item} s=${s} act=${act} duration=${duration} last=${item === lastErr && p?.status === 'error'} /></div>`; })}
      ${s.loadError && html`<div class="item"><div class="err"><div class="err-line"><span class="glyph danger"><${Icon} name="alert" /></span><span class="err-text">${s.loadError}</span></div>
        <div class="err-actions"><button class="link" onClick=${() => act.reload()}><${Icon} name="retry" size=${14} />Try again</button></div></div></div>`}
    </div>
  </div>`;
}
