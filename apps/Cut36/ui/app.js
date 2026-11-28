// Cut36 studio — a thin client. The server owns the project; this renders what it is sent.
import { html, render, useState, useEffect, useRef, useLayoutEffect } from './vendor/preact-htm.js';
import { loadApi, mockScenario } from './api.js';
import { Icon, Spinner } from './icons.js';
import { Thread, Thumb, Switch, SignalBar, RefPoster, Metrics, RunCard } from './thread.js';
import { Panel, panelModel } from './panel.js';
import { cx, fmtTime, fmtRange, fmtDur, isPrecise, bus, useBus, useDismiss, titleFrom } from './util.js';

// ---- store --------------------------------------------------------------------------------------
const store = {
  s: { boot: null, bootError: null, route: { view: 'new' }, project: null, projectLoading: false, loadError: null, localItems: [],
    draft: { text: '', files: [] }, range: null, panelView: null, unseen: {}, compare: false, sidebar: true, sidebarBefore: true,
    pop: null, library: null, libraryError: null, toast: null, dragging: false, preset: null, sending: false, link: 'live' },
  subs: new Set(),
  set(p) { const patch = typeof p === 'function' ? p(this.s) : p; if (!patch) return; this.s = { ...this.s, ...patch }; this.subs.forEach((f) => f()); },
};
const set = (p) => store.set(p);
const get = () => store.s;
let api = null;
let unsub = null;
let flipFrom = null;
let toastTimer = 0;
let fileSeq = 0;

function toast(text, action) { clearTimeout(toastTimer); set({ toast: { text, action } }); toastTimer = setTimeout(() => set({ toast: null }), 4200); }
const rowOf = (p) => ({ id: p.id, title: p.title, status: p.status, updatedAt: p.updatedAt, thumb: (p.shots || []).find((x) => x.thumb)?.thumb || (p.assets || [])[0]?.thumb || null, format: p.format, versions: (p.versions || []).length });
function patchRow(id, patch) { set((s) => (s.boot ? { boot: { ...s.boot, projects: s.boot.projects.map((r) => (r.id === id ? { ...r, ...patch } : r)) } } : null)); }
const started = (shots) => (shots || []).some((x) => x.status === 'rendering' || x.status === 'done');
function defaultView(p) { const m = panelModel(p); if (m.pending && !(p.versions || []).length) return started(p.shots) || !p.reference ? 'next' : 'ref'; if ((p.versions || []).length) return p.versions[p.versions.length - 1].v; return p.reference ? 'ref' : null; }

function onEvent(id, ev) {
  const s = get(); const p = s.project;
  if (!p || p.id !== id) return;
  if (ev.type === 'item' && ev.item) {
    const item = ev.item; const i = p.thread.findIndex((x) => x.id === item.id);
    const thread = i >= 0 ? p.thread.map((x, k) => (k === i ? item : x)) : [...p.thread, item];
    // the server's copy replaces our optimistic one
    const localItems = s.localItems.filter((l) => (item.type === 'user' ? l.type !== 'user' : l.type === 'user'));
    set({ project: { ...p, thread }, localItems });
  } else if (ev.type === 'project' && ev.patch) {
    const next = { ...p, ...ev.patch };
    const out = { project: next };
    const had = (p.versions || []).length; const has = (next.versions || []).length;
    if (!p.reference && next.reference && !has && !(next.shots || []).length) out.panelView = 'ref';
    if (!has && !started(p.shots) && started(next.shots)) out.panelView = 'next'; // the first render starts: show the cut filling in
    if (has > had) {
      const nv = next.versions[has - 1].v; const prev = had ? p.versions[had - 1].v : null;
      if (s.compare) out.unseen = { ...s.unseen, [nv]: true };
      else if (s.panelView === 'next' || s.panelView === prev || s.panelView == null) { out.panelView = nv; if (had) toast(`v${nv} is ready`, { label: 'Compare', run: () => act.setCompare(true) }); }
      else { out.unseen = { ...s.unseen, [nv]: true }; toast(`v${nv} is ready`, { label: 'View', run: () => act.setView(nv) }); }
    }
    if (next.status === 'running' && s.range) out.range = null;
    set(out);
    patchRow(id, rowOf(next));
  }
}

async function load(id, quiet) {
  try {
    const p = await api.getProject(id);
    if (get().route.id !== id) return;
    set((s) => ({ project: p, projectLoading: false, loadError: null, panelView: quiet && s.panelView != null ? s.panelView : defaultView(p),
      localItems: s.localItems.filter((l) => (l.type === 'user' ? !p.thread.some((t) => t.type === 'user') : !p.thread.some((t) => t.type !== 'user'))) }));
    patchRow(id, rowOf(p));
  } catch (e) {
    if (get().route.id === id) set({ projectLoading: false, loadError: `Couldn’t open this edit. ${e.message}` });
  }
}
function subscribe(id) {
  if (unsub) unsub();
  unsub = api.subscribe(id, (ev) => onEvent(id, ev), () => load(id, true), (link) => set({ link }));
}

const act = {
  async boot() {
    try {
      api = await loadApi();
      if (api.ready) await api.ready();
      const boot = await api.bootstrap();
      const pre = api.preset || null;
      const patch = { boot, preset: pre };
      if (pre) {
        patch.draft = { text: pre.text || '', files: (pre.files || []).map((u) => ({ key: `f${++fileSeq}`, name: u.name, kind: u.kind, thumb: u.thumb, localUrl: null, duration: u.duration, progress: 1, upload: u, error: null })) };
        patch.pop = pre.pop || null;
      }
      set(patch);
      if (pre && pre.open && !location.hash) history.replaceState(null, '', `${location.search}#/p/${pre.open}`);
      if (pre && pre.route === 'library' && !location.hash) history.replaceState(null, '', `${location.search}#/library`);
      await act.route();
      if (pre && get().project) set({ range: pre.range || null, compare: !!pre.compare, sidebar: pre.compare ? false : get().sidebar });
    } catch (e) { set({ bootError: e.message || String(e) }); }
    requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.ready = '1'; }));
  },
  async route() {
    const h = location.hash.replace(/^#\/?/, '');
    const m = /^p\/(.+)$/.exec(h);
    if (m) return act.open(decodeURIComponent(m[1]));
    if (unsub) { unsub(); unsub = null; }
    if (h === 'library') { set({ route: { view: 'library' }, project: null, compare: false, range: null }); return act.loadLibrary(); }
    set({ route: { view: 'new' }, project: null, localItems: [], compare: false, range: null, loadError: null });
    bus.emit('focus-composer');
  },
  go(hash) { if (location.hash === hash) act.route(); else location.hash = hash; },
  async open(id) {
    const s = get();
    if (s.project && s.project.id === id && s.route.view === 'project') return;
    if (s.route.id === id && s.projectLoading) return;
    set({ route: { view: 'project', id }, project: null, projectLoading: true, loadError: null, localItems: s.route.id === id ? s.localItems : [], range: null, compare: false, panelView: null, unseen: {}, sidebar: s.compare ? s.sidebarBefore : s.sidebar });
    await load(id);
    if (get().route.id === id) subscribe(id);
  },
  reload() { const id = get().route.id; if (id) { set({ projectLoading: true, loadError: null }); load(id).then(() => subscribe(id)); } },
  async loadLibrary() {
    if (get().library) return;
    try { set({ library: await api.library(), libraryError: null }); } catch (e) { set({ libraryError: e.message }); }
  },

  // ---- composer ----
  setText(text) { set((s) => ({ draft: { ...s.draft, text } })); },
  async savePlaybook() {
    const p = get().project; if (!p) return;
    try { const r = await api.savePlaybook(p.id); set((s) => ({ boot: s.boot ? { ...s.boot, playbooks: r.playbooks || s.boot.playbooks } : s.boot })); toast(`Saved as a playbook: ${r.playbook.name}`); }
    catch (e) { toast(String(e.message || e)); }
  },
  addFiles(list) {
    const files = [...list].filter((f) => /^(video|image|audio)\//.test(f.type) || /\.(mp4|mov|webm|mkv|m4v|png|jpe?g|webp|mp3|wav|m4a)$/i.test(f.name));
    if (!files.length) { if ([...list].length) toast('Only video, image and audio files can be attached.'); return; }
    const entries = files.map((f) => ({ key: `f${++fileSeq}`, name: f.name, kind: (f.type.split('/')[0] || 'video'), thumb: null, localUrl: URL.createObjectURL(f), duration: null, progress: 0, upload: null, error: null, file: f }));
    set((s) => ({ draft: { ...s.draft, files: [...s.draft.files, ...entries] } }));
    entries.forEach((e) => act.uploadFile(e));
    bus.emit('focus-composer');
  },
  async uploadFile(entry) {
    const upd = (patch) => set((s) => ({ draft: { ...s.draft, files: s.draft.files.map((f) => (f.key === entry.key ? { ...f, ...patch } : f)) } }));
    upd({ error: null, progress: 0.02 });
    try { const up = await api.upload(entry.file, (pr) => upd({ progress: Math.max(0.02, pr * 0.98) })); upd({ upload: up, progress: 1, duration: up.duration, thumb: up.thumb || null }); }
    catch (e) { upd({ error: e.message || 'Upload failed', progress: 0 }); }
  },
  removeFile(key) { set((s) => ({ draft: { ...s.draft, files: s.draft.files.filter((f) => { if (f.key === key && f.localUrl) URL.revokeObjectURL(f.localUrl); return f.key !== key; }) } })); },

  async send() {
    const s = get(); const d = s.draft;
    const text = d.text.trim();
    if (s.sending || d.files.some((f) => !f.upload) || (!text && !d.files.length)) return;
    const uploads = d.files.map((f) => f.upload.id);
    const range = s.route.view === 'project' ? s.range : null;
    const local = { id: `local-${Date.now()}`, type: 'user', _local: true, text, range, attachments: d.files.map((f) => ({ name: f.name, kind: f.kind, thumb: f.thumb, localUrl: f.localUrl })) };
    const el = document.querySelector('.composer'); flipFrom = el ? el.getBoundingClientRect() : null;
    if (s.route.view !== 'project') {
      const title = titleFrom(text, d.files);
      const row = { id: 'pending', title, status: 'running', updatedAt: new Date().toISOString(), thumb: d.files[0]?.thumb || null, format: null, versions: 0 };
      const steps = { id: 'local-steps', type: 'steps', _local: true, title: 'Starting', collapsed: false, steps: [{ id: 'l1', role: 'DIRECTOR', text: d.files.length ? 'Reading your clips' : 'Reading the brief', status: 'running', ms: null, detail: null }] };
      set({ sending: true, draft: { text: '', files: [] }, pop: null, route: { view: 'project', id: 'pending' }, projectLoading: false, loadError: null,
        project: { id: 'pending', title, status: 'running', state: 'intake', brief: text, autonomous: s.boot.settings.autonomous, assets: [], reference: null, shots: [], versions: [], thread: [], timing: null },
        localItems: [local, steps], panelView: null, unseen: {}, range: null, compare: false,
        boot: { ...s.boot, projects: [row, ...s.boot.projects] } });
      try {
        const { id } = await api.createProject({ brief: text, uploads, autonomous: !!s.boot.settings.autonomous });
        set((x) => ({ sending: false, route: { view: 'project', id }, project: { ...x.project, id }, boot: { ...x.boot, projects: x.boot.projects.map((r) => (r.id === 'pending' ? { ...r, id } : r)) } }));
        history.replaceState(null, '', `${location.search}#/p/${id}`);
        await load(id);
        subscribe(id);
      } catch (e) {
        set((x) => ({ sending: false, route: { view: 'new' }, project: null, localItems: [], draft: d, boot: { ...x.boot, projects: x.boot.projects.filter((r) => r.id !== 'pending') } }));
        toast(`Couldn’t start the edit. ${e.message}`);
      }
      return;
    }
    const id = s.project.id;
    set({ sending: true, draft: { text: '', files: [] }, localItems: [...s.localItems.filter((l) => l.type !== 'user'), local], range: null });
    try { await api.message(id, { text, range, uploads }); set({ sending: false }); }
    catch (e) { set((x) => ({ sending: false, draft: d, range, localItems: x.localItems.filter((l) => l.id !== local.id) })); toast(`That didn’t send. ${e.message}`); }
  },
  async retry() {
    const s = get(); const p = s.project; if (!p) return;
    const last = [...p.thread].reverse().find((i) => i.type === 'user');
    try { await api.message(p.id, { text: last ? last.text : '', range: last ? last.range || null : null, uploads: [] }); }
    catch (e) { toast(`Retry failed. ${e.message}`); }
  },
  async stop() { const p = get().project; if (!p) return; try { await api.stop(p.id); } catch (e) { toast(`Couldn’t stop. ${e.message}`); } },
  async answer(itemId, value) {
    const s = get(); const p = s.project; if (!p) return;
    const before = p.thread;
    // optimistic: the card collapses at once
    set({ project: { ...p, status: 'running', thread: p.thread.map((i) => (i.id !== itemId ? i : i.type === 'references' || i.type === 'pitches' ? { ...i, status: 'answered', chosen: value } : { ...i, status: 'answered', answer: value })) } });
    const item = p.thread.find((i) => i.id === itemId);
    if (item && item.type === 'connectors') set((x) => ({ boot: { ...x.boot, connectors: x.boot.connectors.map((c) => (value[c.id] && c.installed ? { ...c, enabled: true } : c)) } }));
    try { await api.answer(p.id, { itemId, value }); }
    catch (e) { set((x) => (x.project && x.project.id === p.id ? { project: { ...x.project, status: 'waiting', thread: before } } : null)); toast(`That didn’t go through. ${e.message}`); }
  },

  // ---- panel ----
  setView(key) { set((s) => { const u = { ...s.unseen }; delete u[key]; return { panelView: key, unseen: u, compare: false, range: key === s.panelView ? s.range : null, sidebar: s.compare ? s.sidebarBefore : s.sidebar }; }); },
  setCompare(on) { set((s) => (on === s.compare ? null : on ? { compare: true, sidebarBefore: s.sidebar, sidebar: false, range: null } : { compare: false, sidebar: s.sidebarBefore })); },
  setRange(range) { set({ range }); },

  // ---- settings ----
  async toggleConnector(id, enabled) {
    const before = get().boot.connectors;
    set((s) => ({ boot: { ...s.boot, connectors: before.map((c) => (c.id === id ? { ...c, enabled } : c)) } }));
    try { const r = await api.setConnector(id, enabled); if (r && r.connectors) set((s) => ({ boot: { ...s.boot, connectors: r.connectors } })); }
    catch (e) { set((s) => ({ boot: { ...s.boot, connectors: before } })); toast(`Couldn’t switch that. ${e.message}`); }
  },
  async setAutonomous(v) {
    const before = get().boot.settings;
    set((s) => ({ boot: { ...s.boot, settings: { ...before, autonomous: v } } }));
    try { const r = await api.setSettings({ autonomous: v }); if (r && r.settings) set((s) => ({ boot: { ...s.boot, settings: r.settings } })); }
    catch (e) { set((s) => ({ boot: { ...s.boot, settings: before } })); toast(`Couldn’t save that. ${e.message}`); }
  },
  async rename(id, title) {
    title = title.trim(); if (!title) return;
    const before = get().boot.projects.find((r) => r.id === id);
    patchRow(id, { title }); set((s) => (s.project && s.project.id === id ? { project: { ...s.project, title } } : null));
    try { await api.rename(id, title); } catch (e) { if (before) patchRow(id, { title: before.title }); toast(`Couldn’t rename. ${e.message}`); }
  },
  async remove(id) {
    const before = get().boot.projects;
    set((s) => ({ boot: { ...s.boot, projects: before.filter((r) => r.id !== id) } }));
    if (get().route.id === id) act.go('#/');
    try { await api.remove(id); } catch (e) { set((s) => ({ boot: { ...s.boot, projects: before } })); toast(`Couldn’t delete. ${e.message}`); }
  },
  setPop(pop) { set({ pop }); },
  toggleSidebar() { set((s) => ({ sidebar: !s.sidebar })); },
};

function useStore() { const [, force] = useState(0); useEffect(() => { const f = () => force((n) => n + 1); store.subs.add(f); return () => store.subs.delete(f); }, []); return store.s; }

// ---- sidebar ------------------------------------------------------------------------------------
function RowStatus({ status }) {
  if (status === 'running') return html`<span class="row-status" title="Working"><${Spinner} size=${12} /></span>`;
  if (status === 'waiting') return html`<span class="row-status" title="Waiting for you"><i class="dot accent"></i></span>`;
  if (status === 'error') return html`<span class="row-status" title="Needs attention"><i class="dot danger"></i></span>`;
  return null;
}
function ProjectRow({ r, active, rail }) {
  const [menu, setMenu] = useState(null); // null | 'menu' | 'confirm'
  const [editing, setEditing] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, !!menu, () => setMenu(null));
  const commit = (e) => { const v = e.target.value; setEditing(false); if (v.trim() && v.trim() !== r.title) act.rename(r.id, v); };
  return html`<div class=${cx('prow', active && 'active', menu && 'menu-open')} ref=${ref}>
    <a class="prow-main" href=${`#/p/${r.id}`} title=${r.title} onClick=${(e) => { if (r.id === 'pending' || editing) e.preventDefault(); }}>
      <${Thumb} src=${r.thumb} cls="prow-thumb" />
      ${!rail && (editing
        ? html`<input class="prow-edit" value=${r.title} ref=${(el) => el && el.focus()} onClick=${(e) => e.preventDefault()} onBlur=${commit}
            onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = r.title; e.target.blur(); } }} />`
        : html`<span class="prow-title">${r.title}</span>`)}
    </a>
    ${!rail && !editing && html`<${RowStatus} status=${r.status} />`}
    ${!rail && !editing && r.id !== 'pending' && html`<button class="icon-btn sm prow-more" aria-label=${`More for ${r.title}`} onClick=${() => setMenu(menu ? null : 'menu')}><${Icon} name="dots" /></button>`}
    ${rail && r.status !== 'done' && r.status !== 'stopped' && html`<span class="rail-status"><${RowStatus} status=${r.status} /></span>`}
    ${menu === 'menu' && html`<div class="pop menu" role="menu">
      <button role="menuitem" onClick=${() => { setMenu(null); setEditing(true); }}><${Icon} name="rename" />Rename</button>
      <button role="menuitem" class="danger" onClick=${() => setMenu('confirm')}><${Icon} name="trash" />Delete</button>
    </div>`}
    ${menu === 'confirm' && html`<div class="pop menu confirm">
      <div class="confirm-text">Delete this edit and its renders?</div>
      <div class="confirm-row"><button class="btn ghost sm" onClick=${() => setMenu(null)}>Cancel</button><button class="btn danger sm" onClick=${() => { setMenu(null); act.remove(r.id); }}>Delete</button></div>
    </div>`}
  </div>`;
}
function SharePop({ s, onClose }) {
  const [copied, setCopied] = useState(false);
  const p = s.project && s.project.id !== 'pending' ? s.project : null;
  const url = location.origin + location.pathname + (p ? `#/p/${p.id}` : '');
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const copy = async () => { try { await navigator.clipboard.writeText(url); } catch { const i = document.querySelector('.share-url'); if (i) { i.select(); document.execCommand('copy'); } } setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return html`<div class="pop share" role="dialog" aria-label="Share">
    <div class="pop-title">${p ? 'Share this edit' : 'Share Cut36'}</div>
    <div class="share-row"><input class="share-url" readonly value=${url} onFocus=${(e) => e.target.select()} />
      <button class="btn sm" onClick=${copy}><${Icon} name=${copied ? 'check' : 'copy'} size=${14} />${copied ? 'Copied' : 'Copy link'}</button></div>
    <p class="pop-note">Anyone on the same network who opens this link sees the same ${p ? 'edit' : 'studio'} and can direct it. There are no accounts or invites.${local ? ' From another device, replace “localhost” with this computer’s address.' : ''}</p>
  </div>`;
}
function Sidebar({ s }) {
  const rail = !s.sidebar;
  const rows = s.boot ? s.boot.projects : [];
  const today = new Date().toDateString();
  const groups = [['Today', rows.filter((r) => new Date(r.updatedAt).toDateString() === today)], ['Earlier', rows.filter((r) => new Date(r.updatedAt).toDateString() !== today)]].filter((g) => g[1].length);
  const [share, setShare] = useState(false);
  const shareRef = useRef(null);
  useDismiss(shareRef, share, () => setShare(false));
  return html`<nav class=${cx('sidebar', rail && 'rail')} aria-label="Edits">
    <div class="side-top">
      ${!rail && html`<a class="wordmark" href="#/" aria-label="Cut36 — new edit">Cut36</a>`}
      <button class="icon-btn" aria-label=${rail ? 'Expand sidebar' : 'Collapse sidebar'} title=${rail ? 'Expand sidebar' : 'Collapse sidebar'} onClick=${act.toggleSidebar}><${Icon} name="sidebar" /></button>
      ${!rail && html`<span class="grow"></span>`}
      <button class="icon-btn" aria-label="New edit" title="New edit" onClick=${() => act.go('#/')}><${Icon} name="compose" /></button>
    </div>
    <div class="side-list">
      ${!s.boot && !s.bootError && [0, 1, 2].map(() => html`<div class="prow skeleton"><span class="skel prow-thumb"></span>${!rail && html`<span class="skel line"></span>`}</div>`)}
      ${s.boot && !rows.length && !rail && html`<div class="side-empty">Your edits will appear here.</div>`}
      ${groups.map(([label, list]) => html`
        ${!rail && html`<div class="side-label">${label}</div>`}
        ${list.map((r) => html`<${ProjectRow} key=${r.id} r=${r} rail=${rail} active=${s.route.view === 'project' && s.route.id === r.id} />`)}`)}
    </div>
    <div class="side-foot">
      <a class=${cx('side-link', s.route.view === 'library' && 'active')} href="#/library" title="References"><${Icon} name="grid" />${!rail && html`<span>References</span>`}</a>
      ${!rail && html`<span class="pop-anchor" ref=${shareRef}>
        <button class=${cx('icon-btn', share && 'on')} aria-label="Share" title="Share" onClick=${() => setShare(!share)}><${Icon} name="share" /></button>
        ${share && html`<${SharePop} s=${s} />`}
      </span>`}
    </div>
  </nav>`;
}

// ---- composer -----------------------------------------------------------------------------------
function ConnectorsPop({ s, up }) {
  const list = s.boot ? s.boot.connectors : [];
  return html`<div class=${cx('pop connectors', up && 'up')} role="dialog" aria-label="Connected apps">
    <div class="pop-title">Apps on this machine</div>
    ${list.map((c) => {
      const state = !c.installed ? 'warn' : c.enabled ? 'ok' : 'off';
      const line = !c.installed ? (c.hint || 'Not installed') : `${c.role}${c.version && c.version !== c.name ? ` · ${c.version}` : ''}`;
      return html`<div class=${cx('conn', state)} key=${c.id} title=${c.does}>
        <i class=${cx('dot', state)}></i>
        <div class="conn-main"><b>${c.name}</b><span>${line}</span></div>
        ${c.core && c.installed ? html`<span class="conn-core">Always on</span>`
          : html`<${Switch} on=${c.enabled} disabled=${!c.installed} label=${`${c.name} ${c.enabled ? 'on' : 'off'}`} onChange=${(v) => act.toggleConnector(c.id, v)} />`}
      </div>`; })}
    <p class="pop-note">The director asks in the thread before it uses an app that is off.</p>
  </div>`;
}

function FileTile({ f }) {
  const visual = f.kind === 'video' || f.kind === 'image';
  const busy = !f.upload && !f.error;
  return html`<div class=${cx('file', !visual && 'card-file', f.error && 'failed')} title=${f.error ? `${f.error} — click to retry` : f.name}
      onClick=${f.error ? () => act.uploadFile(f) : undefined}>
    ${visual ? html`<${Thumb} src=${f.thumb || (f.kind === 'image' ? f.localUrl : null)} video=${f.kind === 'video' ? f.localUrl : null} t=${0.1} alt=${f.name} />`
      : html`<span class="file-ic"><${Icon} name=${f.kind === 'audio' ? 'audio' : 'film'} /></span><span class="file-name"><b>${f.name}</b><span>${f.kind}</span></span>`}
    ${visual && f.duration != null && html`<span class="file-dur">${fmtTime(f.duration)}</span>`}
    ${f.error && html`<span class="file-err"><${Icon} name="retry" size=${14} /></span>`}
    ${busy && html`<span class="file-prog"><i style=${`width:${Math.round(f.progress * 100)}%`}></i></span>`}
    <button class="file-x" aria-label=${`Remove ${f.name}`} onClick=${(e) => { e.stopPropagation(); act.removeFile(f.key); }}><${Icon} name="x" size=${10} /></button>
  </div>`;
}

function Composer({ s, centered }) {
  const d = s.draft; const p = s.project;
  const ta = useRef(null); const root = useRef(null); const fileIn = useRef(null); const plug = useRef(null);
  const inProject = s.route.view === 'project';
  const range = inProject ? s.range : null;
  const duration = p && p.versions && p.versions.length ? p.versions[p.versions.length - 1].duration : 0;
  const precise = isPrecise(duration);
  const uploading = d.files.some((f) => !f.upload && !f.error);
  const failed = d.files.some((f) => f.error);
  const hasInput = d.text.trim().length > 0 || d.files.length > 0;
  const running = inProject && p && p.status === 'running';
  const showStop = running && !hasInput && !s.sending;
  const canSend = hasInput && !uploading && !failed && !s.sending && !(inProject && p && p.id === 'pending');
  const auto = !!(s.boot && s.boot.settings.autonomous);
  const onCount = s.boot ? s.boot.connectors.filter((c) => c.enabled).length : 0;
  const placeholder = range ? `What should happen from ${fmtTime(range[0], precise)} to ${fmtTime(range[1], precise)}?`
    : inProject ? (p && p.versions && p.versions.length ? 'Change something, or select part of the video…' : 'Add a direction…')
    : d.files.length ? 'Say what you want, or just press Enter…' : 'Describe the edit, or just drop a clip…';

  useLayoutEffect(() => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(200, el.scrollHeight)}px`; }, [d.text, centered, !!range]);
  useLayoutEffect(() => { // the composer travels from the centre to the dock
    const el = root.current; if (!el || !flipFrom || centered) return;
    const to = el.getBoundingClientRect(); const dx = flipFrom.left + flipFrom.width / 2 - (to.left + to.width / 2); const dy = flipFrom.top - to.top;
    flipFrom = null;
    if (Math.abs(dy) > 8 && el.animate) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }, [centered]);
  useEffect(() => { if (!mockScenario || centered) ta.current && ta.current.focus(); }, [s.route.view, s.route.id]);
  useBus('focus-composer', () => { ta.current && ta.current.focus(); }, []);
  useBus('range-done', () => { ta.current && ta.current.focus(); }, []);
  useDismiss(plug, s.pop === 'connectors', () => act.setPop(null));

  const key = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (canSend) act.send(); }
    else if (e.key === 'Escape' && range) { e.preventDefault(); act.setRange(null); }
    else if (e.key === 'Backspace' && range && !d.text) act.setRange(null);
  };
  const paste = (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); act.addFiles(fs); } };
  return html`<div class=${cx('composer', centered && 'centered', range && 'has-range')} ref=${root} onClick=${(e) => { if (e.target === e.currentTarget) ta.current.focus(); }}>
    ${d.files.length > 0 && html`<div class="files">${d.files.map((f) => html`<${FileTile} key=${f.key} f=${f} />`)}</div>`}
    <div class="text-row">
      ${range && html`<span class="chip-range"><${Icon} name="film" size=${12} />${fmtRange(range, precise)}
        <button aria-label="Remove selection" onClick=${() => { act.setRange(null); ta.current.focus(); }}><${Icon} name="x" size=${10} /></button></span>`}
      <textarea ref=${ta} rows="1" placeholder=${placeholder} value=${d.text} aria-label="Message the director"
        onInput=${(e) => act.setText(e.target.value)} onKeyDown=${key} onPaste=${paste}></textarea>
    </div>
    <div class="controls">
      <input ref=${fileIn} type="file" hidden multiple accept="video/*,image/*,audio/*" onChange=${(e) => { act.addFiles(e.target.files); e.target.value = ''; }} />
      <button class="icon-btn round" aria-label="Attach clips" title="Attach clips" onClick=${() => fileIn.current.click()}><${Icon} name="plus" /></button>
      <span class="pop-anchor" ref=${plug}>
        <button class=${cx('icon-btn round', s.pop === 'connectors' && 'on')} aria-label="Connected apps" aria-expanded=${s.pop === 'connectors' ? 'true' : 'false'} title=${`Apps on this machine · ${onCount} on`}
          onClick=${() => act.setPop(s.pop === 'connectors' ? null : 'connectors')}><${Icon} name="plug" /></button>
        ${s.pop === 'connectors' && html`<${ConnectorsPop} s=${s} up=${!centered} />`}
      </span>
      <button class=${cx('auto', auto && 'on')} role="switch" aria-checked=${auto ? 'true' : 'false'} disabled=${!s.boot}
        title=${auto ? 'Autonomous is on — the director makes every call and only asks before switching an app on' : 'Autonomous is off — the director checks format, reference and pitch with you'}
        onClick=${() => act.setAutonomous(!auto)}><${Icon} name="bolt" size=${14} />Autonomous</button>
      <span class="grow"></span>
      ${uploading && html`<span class="ctl-note">Uploading…</span>`}
      ${failed && html`<span class="ctl-note danger">An upload failed — click it to retry</span>`}
      ${showStop
        ? html`<button class="send stop" aria-label="Stop" title="Stop" onClick=${act.stop}><${Icon} name="stop" /></button>`
        : html`<button class="send" aria-label="Send" title="Send (Enter)" disabled=${!canSend} onClick=${act.send}>${s.sending ? html`<${Spinner} size=${14} />` : html`<${Icon} name="up" />`}</button>`}
    </div>
  </div>`;
}

// ---- library ------------------------------------------------------------------------------------
function Library({ s }) {
  const [playing, setPlaying] = useState(null);
  const cats = s.boot ? s.boot.categories || [] : [];
  const lib = s.library;
  const known = new Set(cats.map((c) => c.id));
  const groups = [...cats.map((c) => ({ ...c, items: (lib || []).filter((r) => r.category === c.id) })), { id: '_other', label: 'Other', blurb: '', items: (lib || []).filter((r) => !known.has(r.category)) }].filter((g) => !lib || g.items.length);
  return html`<div class="library-scroll"><div class="library">
    <header class="lib-head"><h1>References</h1>
      <p>Every edit starts from one of these. They are ranked by fit to your brief first, then by an engagement signal built only from numbers that could be observed — hollow bars were not public.</p></header>
    ${s.libraryError && html`<div class="err"><div class="err-line"><span class="glyph danger"><${Icon} name="alert" /></span><span class="err-text">Couldn’t load the library. ${s.libraryError}</span></div>
      <div class="err-actions"><button class="link" onClick=${() => act.loadLibrary()}><${Icon} name="retry" size=${14} />Try again</button></div></div>`}
    ${lib && !lib.length && html`<div class="side-empty">No references yet. Switch Web scout on and the director will find some for your next edit.</div>`}
    ${groups.map((g) => html`<section class="lib-group" key=${g.id}>
      <div class="lib-ghead"><h2>${g.label}</h2><span>${g.blurb}</span></div>
      <div class="lib-grid">
        ${!lib && [0, 1, 2].map(() => html`<div class="lib-card"><div class="ref-poster"><span class="skel"></span></div><span class="skel line"></span><span class="skel line short"></span></div>`)}
        ${lib && g.items.map((r) => html`<div class=${cx('lib-card', playing === r.id && 'playing')} key=${r.id}>
          <button class="lib-play" aria-label=${`${playing === r.id ? 'Stop' : 'Play'} ${r.title}`} onClick=${() => setPlaying(playing === r.id ? null : r.id)}>
            <${RefPoster} r=${r} playing=${playing === r.id} sound=${true}>
              <span class="badge plat">${r.platform}${r.pool === 'live' ? ' · live' : ''}</span>
              ${playing !== r.id && html`<span class="big-play sm"><${Icon} name="play" size=${16} /></span>`}
            <//>
          </button>
          <${Metrics} r=${r} />
          <${SignalBar} signal=${r.signal} detail=${true} />
        </div>`)}
      </div>
    </section>`)}
  </div></div>`;
}

// ---- app ----------------------------------------------------------------------------------------
const STARTERS = ['Make it look like a trending reel', 'Cut it to the beat', 'Launch teaser for my product'];
const COMMANDS = [['/surprise-me ', 'Surprise me'], ['/style claymation ', 'Claymation'], ['/style liquid-chrome ', 'Liquid chrome']];
const STATUS_TEXT = { intake: 'Reading your footage', form: 'Waiting for your picks', scouting: 'Finding references', reference: 'Choosing a reference', pitching: 'Pitching',
  planning: 'Planning the cut', connectors: 'Waiting for a switch', producing: 'Rendering', assembling: 'Assembling', critiquing: 'Critic is watching', revising: 'Revising', done: '' };

function TopBar({ s }) {
  const p = s.project; if (!p) return html`<header class="topbar"></header>`;
  const shots = p.shots || []; const done = shots.filter((x) => x.status === 'done').length;
  let text = p.status === 'error' ? 'Needs you' : p.status === 'stopped' ? 'Stopped' : p.status === 'done' ? (p.versions.length ? `v${p.versions[p.versions.length - 1].v} · ${fmtDur(p.versions[p.versions.length - 1].duration)}` : '') : STATUS_TEXT[p.state] || '';
  if (p.status === 'running' && p.state === 'producing' && shots.length) text = `Rendering · ${done} of ${shots.length}`;
  return html`<header class="topbar">
    ${!s.sidebar && html`<span class="top-mark">Cut36</span>`}
    <span class="top-title">${p.title}</span>
    <span class="grow"></span>
    ${s.link === 'reconnecting' && html`<span class="top-status warn"><${Spinner} size=${10} />Reconnecting</span>`}
    ${text && s.link !== 'reconnecting' && html`<span class=${cx('top-status', p.status)}>${p.status === 'running' && html`<${Spinner} size=${10} />`}${p.status === 'waiting' && html`<i class="dot accent"></i>`}${p.status === 'error' && html`<i class="dot danger"></i>`}${text}</span>`}
  </header>`;
}

function App() {
  const s = useStore();
  useEffect(() => {
    act.boot();
    const onHash = () => act.route();
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === 'Escape') { const x = get(); if (x.compare) act.setCompare(false); else if (x.range) act.setRange(null); }
      else if (e.key === ' ' && !typing && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { e.preventDefault(); bus.emit('toggle-play'); }
    };
    let depth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const enter = (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; set({ dragging: true }); };
    const over = (e) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) set({ dragging: false }); };
    const drop = (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; set({ dragging: false }); if (get().route.view === 'library') act.go('#/'); act.addFiles(e.dataTransfer.files); };
    const sel = (r) => { const x = get(); const p = x.project; if (!p || !p.versions.length) return; act.setView(p.versions[p.versions.length - 1].v); act.setRange(r); bus.emit('seek', { t: r[0] }); };
    const offSel = bus.on('select-range', sel);
    window.addEventListener('hashchange', onHash); window.addEventListener('keydown', onKey);
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { offSel(); window.removeEventListener('hashchange', onHash); window.removeEventListener('keydown', onKey); };
  }, []);

  const view = s.route.view;
  const p = s.project;
  const hasPanel = view === 'project' && p && !!(p.reference || (p.versions || []).length || (p.shots || []).length);
  const compare = hasPanel && s.compare && panelModel(p).tabs.filter((x) => !x.pending).length >= 2;
  if (s.bootError) {
    return html`<div class="boot-error"><div><span class="wordmark">Cut36</span><h1>Can’t reach the studio server</h1><p>${s.bootError}</p>
      <button class="btn primary" onClick=${() => location.reload()}>Try again</button></div></div>`;
  }
  return html`<div class=${cx('app', compare && 'comparing')}>
    <${Sidebar} s=${s} />
    <div class="main">
      ${view === 'library' ? html`<${Library} s=${s} />`
        : view === 'new' ? html`<main class="center new">
            <div class="hero"><h1>What are we cutting?</h1>
              <${Composer} s=${s} centered=${true} />
              <div class="starters">${STARTERS.map((t) => html`<button class="chip quiet" onClick=${() => { act.setText(t); bus.emit('focus-composer'); }}>${t}</button>`)}</div>
              <div class="starters commands">${COMMANDS.map(([c, label]) => html`<button class="chip quiet cmd" title=${`Starts your brief with ${c.trim()}`} onClick=${() => { act.setText(c + (s.draft.text || '').replace(/^\/\S+( \S+)? /, '')); bus.emit('focus-composer'); }}>${label}</button>`)}
                ${(s.boot?.playbooks || []).slice(0, 4).map((pb) => html`<button class="chip quiet cmd playbook" title=${`Make it the way “${pb.name}” was made`} onClick=${() => { act.setText(`/playbook ${pb.slug} ` + (s.draft.text || '').replace(/^\/\S+( \S+)? /, '')); bus.emit('focus-composer'); }}>▸ ${pb.name}</button>`)}</div>
            </div></main>`
        : html`<main class="center">
            <${TopBar} s=${s} />
            <${Thread} s=${s} act=${act} />
            <div class="dock">
              ${s.toast && html`<div class="toast" role="status">${s.toast.text}${s.toast.action && html`<button onClick=${() => { const a = s.toast.action; set({ toast: null }); a.run(); }}>${s.toast.action.label}</button>`}</div>`}
              <${RunCard} p=${s.project} />
              <${Composer} s=${s} centered=${false} /></div>
          </main>`}
      <div class=${cx('panel-wrap', hasPanel && 'open', compare && 'compare')}>${hasPanel && html`<${Panel} s=${s} act=${act} />`}</div>
      ${view !== 'project' && s.toast && html`<div class="toast floating" role="status">${s.toast.text}</div>`}
      ${s.dragging && html`<div class="drop-overlay"><div><${Icon} name="film" size=${20} /><b>Drop clips to attach</b><span>Video, image or audio</span></div></div>`}
    </div>
  </div>`;
}

render(html`<${App} />`, document.getElementById('app'));
