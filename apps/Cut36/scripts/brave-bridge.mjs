#!/usr/bin/env node
// brave-bridge — drive the user's running Brave over its DevTools port.
//
// One long-lived daemon holds a single CDP connection (so Brave only asks
// "Allow remote debugging?" once) and a thin CLI talks to it over localhost.
// It only ever touches tabs it opened itself.
//
//   node scripts/brave-bridge.mjs serve            # start daemon (port 9333)
//   node scripts/brave-bridge.mjs open <url>       # -> {"tab":"<id>"}
//   node scripts/brave-bridge.mjs goto <tab> <url>
//   node scripts/brave-bridge.mjs text <tab> [maxChars]
//   node scripts/brave-bridge.mjs eval <tab> '<js expression>'
//   node scripts/brave-bridge.mjs shot <tab> <file.png|.jpg> [full]
//   node scripts/brave-bridge.mjs click <tab> <x> <y>
//   node scripts/brave-bridge.mjs clicksel <tab> '<css selector>'
//   node scripts/brave-bridge.mjs scroll <tab> <dy>
//   node scripts/brave-bridge.mjs type <tab> '<text>'
//   node scripts/brave-bridge.mjs key <tab> <Enter|Escape|...>
//   node scripts/brave-bridge.mjs downloads <tab> <dir>   # route this tab's downloads to dir
//   node scripts/brave-bridge.mjs close <tab> | closeall | list | stop
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BRIDGE_PORT = Number(process.env.BRAVE_BRIDGE_PORT || 9333);
const PROFILE = process.env.BRAVE_PROFILE || path.join(os.homedir(), '.config/BraveSoftware/Brave-Browser');

const [, , cmd, ...args] = process.argv;

if (cmd === 'serve') serve();
else if (!cmd) { console.error('usage: brave-bridge.mjs <serve|open|goto|text|eval|shot|click|clicksel|scroll|type|key|downloads|close|closeall|list|stop> ...'); process.exit(2); }
else client(cmd, args);

async function client(op, a) {
  const body = JSON.stringify({ op, args: a });
  const res = await fetch(`http://127.0.0.1:${BRIDGE_PORT}/cmd`, { method: 'POST', body }).catch((e) => {
    console.error(`bridge not running (${e.cause?.code || e.message}). start it: node scripts/brave-bridge.mjs serve`);
    process.exit(3);
  });
  const out = await res.text();
  process.stdout.write(out.endsWith('\n') ? out : out + '\n');
  process.exit(res.ok ? 0 : 1);
}

function serve() {
  const [port, wsPath] = fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  let nextId = 1;
  const pending = new Map();
  const tabs = new Map(); // targetId -> { sessionId, w, h }
  const waiters = []; // { sessionId, method, resolve }

  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      clearTimeout(p.timer);
      m.error ? p.reject(new Error(`${p.method}: ${m.error.message}`)) : p.resolve(m.result);
      return;
    }
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (w.method === m.method && (!w.sessionId || w.sessionId === m.sessionId)) { waiters.splice(i, 1); w.resolve(m.params); }
    }
  });
  ws.addEventListener('close', () => { console.error('CDP socket closed'); process.exit(1); });
  ws.addEventListener('error', (e) => { console.error('CDP socket error', e.message || ''); });

  const send = (method, params = {}, sessionId, timeout = 60000) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method}: timeout`)); }, timeout);
    pending.set(id, { resolve, reject, method, timer });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const waitEvent = (sessionId, method, ms = 20000) => new Promise((resolve) => {
    const w = { sessionId, method, resolve };
    waiters.push(w);
    setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); resolve(null); } }, ms);
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tab = (id) => { const t = tabs.get(id); if (!t) throw new Error(`unknown tab ${id} (only tabs opened by the bridge are addressable)`); return t; };
  const evalJs = async (t, expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, t.sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const settle = async (t, ms = 15000) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const state = await evalJs(t, 'document.readyState').catch(() => 'loading');
      if (state === 'complete') break;
      await sleep(250);
    }
    await sleep(900);
  };

  const ops = {
    async open([url, w = 1440, h = 900]) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', background: true });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const t = { sessionId, w: Number(w), h: Number(h) };
      tabs.set(targetId, t);
      await send('Page.enable', {}, sessionId);
      await send('Runtime.enable', {}, sessionId);
      await send('Emulation.setDeviceMetricsOverride', { width: t.w, height: t.h, deviceScaleFactor: 1, mobile: false }, sessionId);
      await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId).catch(() => {});
      if (url) { await send('Page.navigate', { url }, sessionId); await settle(t); }
      return { tab: targetId };
    },
    async goto([id, url]) { const t = tab(id); await send('Page.navigate', { url }, t.sessionId); await settle(t); return { ok: true, url: await evalJs(t, 'location.href') }; },
    async text([id, max = 6000]) { const t = tab(id); const s = await evalJs(t, 'document.body ? document.body.innerText : ""'); return { url: await evalJs(t, 'location.href'), title: await evalJs(t, 'document.title'), text: String(s).slice(0, Number(max)) }; },
    async eval([id, ...js]) { return { value: await evalJs(tab(id), js.join(' ')) }; },
    async shot([id, file, full]) {
      const t = tab(id);
      const format = /\.jpe?g$/i.test(file) ? 'jpeg' : 'png';
      const params = { format, ...(format === 'jpeg' ? { quality: 82 } : {}) };
      if (full) {
        const m = await send('Page.getLayoutMetrics', {}, t.sessionId);
        const size = m.cssContentSize || m.contentSize;
        params.captureBeyondViewport = true;
        params.clip = { x: 0, y: 0, width: Math.min(size.width, 2400), height: Math.min(size.height, 9000), scale: 1 };
      }
      const { data } = await send('Page.captureScreenshot', params, t.sessionId, 45000);
      fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      return { file: path.resolve(file), bytes: fs.statSync(file).size };
    },
    async click([id, x, y]) {
      const t = tab(id); const p = { x: Number(x), y: Number(y), button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }, t.sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p }, t.sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p }, t.sessionId);
      await sleep(700); return { ok: true };
    },
    async clicksel([id, ...sel]) {
      const t = tab(id);
      const r = await evalJs(t, `(()=>{const e=document.querySelector(${JSON.stringify(sel.join(' '))}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2};})()`);
      if (!r) throw new Error('selector not found');
      return ops.click([id, r.x, r.y]);
    },
    async scroll([id, dy = 800]) { const t = tab(id); await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: t.w / 2, y: t.h / 2, deltaX: 0, deltaY: Number(dy) }, t.sessionId); await sleep(900); return { ok: true, scrollY: await evalJs(t, 'window.scrollY') }; },
    async type([id, ...text]) { await send('Input.insertText', { text: text.join(' ') }, tab(id).sessionId); return { ok: true }; },
    async key([id, key]) {
      const t = tab(id); const codes = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowRight: 39, ArrowLeft: 37, Backspace: 8 };
      const base = { key, code: key, windowsVirtualKeyCode: codes[key] || 0, nativeVirtualKeyCode: codes[key] || 0, ...(key === 'Enter' ? { text: '\r' } : {}) };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base }, t.sessionId);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }, t.sessionId);
      await sleep(500); return { ok: true };
    },
    async downloads([id, dir]) {
      const t = tab(id); fs.mkdirSync(dir, { recursive: true });
      await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: path.resolve(dir) }, t.sessionId);
      return { ok: true, dir: path.resolve(dir) };
    },
    async wait([id, ms = 1000]) { tab(id); await sleep(Number(ms)); return { ok: true }; },
    async close([id]) { tab(id); await send('Target.closeTarget', { targetId: id }).catch(() => {}); tabs.delete(id); return { ok: true }; },
    async closeall() { for (const id of [...tabs.keys()]) { await send('Target.closeTarget', { targetId: id }).catch(() => {}); tabs.delete(id); } return { ok: true }; },
    async list() { const out = []; for (const [id, t] of tabs) out.push({ tab: id, url: await evalJs(t, 'location.href').catch(() => '?') }); return { tabs: out }; },
    async stop() { await ops.closeall(); setTimeout(() => process.exit(0), 100); return { ok: true }; },
  };

  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    try {
      const { op, args: a } = JSON.parse(body || '{}');
      if (!ops[op]) throw new Error(`unknown op ${op}`);
      const out = await ops[op](a || []);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message }));
    }
  });

  ws.addEventListener('open', async () => {
    const v = await send('Browser.getVersion').catch((e) => ({ product: `? (${e.message})` }));
    server.listen(BRIDGE_PORT, '127.0.0.1', () => console.log(`BRIDGE_READY ${v.product} on :${BRIDGE_PORT}`));
  });
  process.on('SIGTERM', () => ops.stop());
  process.on('SIGINT', () => ops.stop());
}
