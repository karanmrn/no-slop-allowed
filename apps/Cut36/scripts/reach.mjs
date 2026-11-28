#!/usr/bin/env node
// reach — read the owner's own saved / liked Instagram reels and X bookmarks through their signed-in browser.
//
// The idea comes from a reel the owner saved (a review of Panniantong/Agent-Reach): an agent should be able to
// read the feeds its owner already curated instead of asking for pasted links. This does it with what Cut36
// already has (scripts/brave-bridge.mjs), read-only and slowly, because it is the owner's main account.
//
//   node scripts/brave-bridge.mjs serve                       # once; accept Brave's "allow remote debugging" prompt
//   node scripts/reach.mjs ig-saved    [--pages 40] [--out references/research/ig-saved.json]
//   node scripts/reach.mjs ig-liked    [--max 200]  [--out references/research/ig-liked.json]
//   node scripts/reach.mjs x-bookmarks [--out references/research/x-bookmarks.json]
//   node scripts/reach.mjs x-thread <https://x.com/user/status/id>     # the author's own posts in a thread (prompts live in replies)
//   node scripts/reach.mjs download <feed.json> --dir references/saved [--match "motion|animation"] [--codes A,B,C]
//
// It never clicks like/follow/post, never types, and only touches tabs it opened itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.BRAVE_BRIDGE_PORT || 9333);
const [, , cmd, ...argv] = process.argv;
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function bridge(op, ...args) {
  const res = await fetch(`http://127.0.0.1:${PORT}/cmd`, { method: 'POST', body: JSON.stringify({ op, args: args.map(String) }) }).catch(() => null);
  if (!res) throw new Error('browser bridge is not running: node scripts/brave-bridge.mjs serve');
  const j = await res.json();
  if (j.error) throw new Error(`${op}: ${j.error}`);
  return j;
}
const ev = async (tab, js) => (await bridge('eval', tab, js)).value;
/** start a long loop inside the page, then poll a flag: one CDP call must stay under the bridge's 60 s limit */
async function runInPage(tab, startJs, doneExpr, readExpr, { everyMs = 4000, maxMs = 15 * 60000, label = '' } = {}) {
  await ev(tab, startJs);
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    await sleep(everyMs);
    const s = await ev(tab, `(${doneExpr})`);
    if (label) process.stderr.write(`\r${label} ${JSON.stringify(s)}      `);
    if (s && s.done) break;
  }
  if (label) process.stderr.write('\n');
  return JSON.parse(await ev(tab, `JSON.stringify(${readExpr})`));
}
function save(out, data) { if (!out) { console.log(JSON.stringify(data, null, 1)); return; } fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, JSON.stringify(data, null, 1)); console.log(`${data.length} items -> ${out}`); }

// what we keep of an Instagram media item
const IG_PICK = `(m)=>{ const vv=(m.video_versions||[]).slice().sort((a,b)=>(b.width*b.height)-(a.width*a.height)); const mi=m.clips_metadata&&m.clips_metadata.music_info&&m.clips_metadata.music_info.music_asset_info; const os=m.clips_metadata&&m.clips_metadata.original_sound_info;
  return { code:m.code, pk:String(m.pk), product:m.product_type, user:m.user&&m.user.username, caption:(m.caption&&m.caption.text)||'', duration:m.video_duration||null, plays:m.play_count||m.ig_play_count||null, likes:m.like_count??null, comments:m.comment_count??null, reshares:m.reshare_count??null, taken_at:m.taken_at||null,
    audio: mi?{title:mi.title, artist:mi.display_artist, id:String(mi.audio_cluster_id||'')}: os?{title:os.original_audio_title, id:String(os.audio_asset_id||''), original:true}:null,
    url:'https://www.instagram.com/reel/'+m.code+'/', video:vv[0]&&vv[0].url||null, observed_at:Math.floor(Date.now()/1000) }; }`;
const IG_HEADERS = `{'x-ig-app-id':'936619743392459','x-requested-with':'XMLHttpRequest'}`;

async function igSaved() {
  const pages = Number(opt('pages', 40));
  const { tab } = await bridge('open', 'https://www.instagram.com/', 1280, 900);
  try {
    if (/accounts\/login/.test(await ev(tab, 'location.href'))) throw new Error('Instagram is signed out in this browser; ask the owner to sign in');
    const items = await runInPage(tab, `(()=>{ const pick=${IG_PICK}; window.__r={items:[],done:false,err:null};
      (async()=>{ let max='',n=0; try { while(n<${pages}){ const r=await fetch('/api/v1/feed/saved/posts/'+(max?('?max_id='+encodeURIComponent(max)):''),{headers:${IG_HEADERS},credentials:'include'}); if(!r.ok){ window.__r.err=r.status; break; } const j=await r.json(); for(const it of (j.items||[])) window.__r.items.push(pick(it.media||it)); n++; if(!j.more_available||!j.next_max_id) break; max=j.next_max_id; await new Promise(r=>setTimeout(r,1500+Math.random()*700)); } } catch(e){ window.__r.err=String(e); } window.__r.done=true; })(); return 'started'; })()`,
    `{done:window.__r.done,n:window.__r.items.length,err:window.__r.err}`, 'window.__r.items', { label: 'ig-saved' });
    save(opt('out'), items);
  } finally { await bridge('close', tab).catch(() => {}); }
}

async function igLiked() {
  const max = Number(opt('max', 200));
  const { tab } = await bridge('open', 'https://www.instagram.com/your_activity/interactions/likes/', 1280, 900);
  try {
    await sleep(3000);
    // the likes grid is a server-driven screen: record its responses, then page it by scrolling its own scroller
    await ev(tab, `(()=>{ if(window.__cap) return; window.__cap=[]; const oo=XMLHttpRequest.prototype.open, os=XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.open=function(m,u){ this.__u=u; return oo.apply(this,arguments); }; XMLHttpRequest.prototype.send=function(b){ this.addEventListener('load',()=>{ try{ if(/liked_/.test(String(this.__u))) window.__cap.push(String(this.responseText||'')); }catch(e){} }); return os.apply(this,arguments); }; })()`);
    await bridge('goto', tab, 'https://www.instagram.com/your_activity/interactions/comments/'); await sleep(1500);
    await ev(tab, `history.back()`); await sleep(4000);
    const ids = await runInPage(tab, `(()=>{ window.__l={ids:[],done:false}; const read=()=>{ const seen=new Map(); for(const t of window.__cap){ const re=/\\\\"(\\d{15,25}_\\d+)\\\\", \\\\"([A-Za-z0-9_-]{6,16})\\\\", \\\\"([a-z_]+)\\\\"/g; let m; while((m=re.exec(t))) if(!seen.has(m[1])) seen.set(m[1],{id:m[1],code:m[2],product:m[3]}); } window.__l.ids=[...seen.values()]; };
      (async()=>{ const el=[...document.querySelectorAll('div')].filter(e=>{const s=getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+50&&e.clientHeight>300;}).sort((a,b)=>b.scrollHeight-a.scrollHeight)[0]; let last=-1,idle=0; for(let i=0;i<60&&el;i++){ el.scrollTop=el.scrollHeight; el.dispatchEvent(new Event('scroll',{bubbles:true})); await new Promise(r=>setTimeout(r,2200)); read(); if(window.__l.ids.length>=${max}) break; if(el.scrollHeight===last){ if(++idle>=2) break; } else idle=0; last=el.scrollHeight; } read(); window.__l.done=true; })(); return 'started'; })()`,
    `{done:window.__l.done,n:window.__l.ids.length}`, 'window.__l.ids', { label: 'ig-liked ids' });
    const want = ids.slice(0, max);
    const items = await runInPage(tab, `(()=>{ const pick=${IG_PICK}; const ids=${JSON.stringify(want)}; window.__r={items:[],done:false,err:null};
      (async()=>{ for(const x of ids){ try{ const r=await fetch('/api/v1/media/'+x.id.split('_')[0]+'/info/',{headers:${IG_HEADERS},credentials:'include'}); if(!r.ok){ window.__r.err=r.status; if(r.status===429||r.status===401) break; } else { const j=await r.json(); const m=(j.items||[])[0]; if(m) window.__r.items.push(pick(m)); } }catch(e){ window.__r.err=String(e); } await new Promise(r=>setTimeout(r,1500+Math.random()*700)); } window.__r.done=true; })(); return 'started'; })()`,
    `{done:window.__r.done,n:window.__r.items.length,err:window.__r.err}`, 'window.__r.items', { label: 'ig-liked info' });
    save(opt('out'), items);
  } finally { await bridge('close', tab).catch(() => {}); }
}

const X_GRAB = `()=>{ for(const a of document.querySelectorAll('article[data-testid="tweet"]')){ const link=[...a.querySelectorAll('a[href*="/status/"]')].map(e=>e.getAttribute('href')).find(h=>/^\\/[^/]+\\/status\\/\\d+$/.test(h)); if(!link||window.__x.map.has(link)) continue;
  window.__x.map.set(link,{ url:'https://x.com'+link, user:link.split('/')[1], time:(a.querySelector('time')||{}).dateTime||null, text:(a.querySelector('[data-testid="tweetText"]')||{}).innerText||'', truncated:!!a.querySelector('[data-testid="tweet-text-show-more-link"]'), has_video:!!a.querySelector('video,[data-testid="videoPlayer"],[data-testid="videoComponent"]'), images:[...a.querySelectorAll('[data-testid="tweetPhoto"] img')].length, links:[...a.querySelectorAll('a[href^="https://t.co/"]')].map(e=>e.innerText.replace(/\\s+/g,'')).slice(0,30), all:a.innerText.slice(0,1500), observed_at:Math.floor(Date.now()/1000) }); } }`;

async function xBookmarks() {
  const { tab } = await bridge('open', 'https://x.com/i/bookmarks', 1280, 900);
  try {
    await sleep(3000);
    if (/login|i\/flow/.test(await ev(tab, 'location.href'))) throw new Error('X is signed out in this browser; ask the owner to sign in');
    const items = await runInPage(tab, `(()=>{ window.__x={map:new Map(),done:false}; const grab=${X_GRAB};
      (async()=>{ let same=0,last=0; for(let i=0;i<120;i++){ grab(); window.scrollBy(0,1400); await new Promise(r=>setTimeout(r,1300)); grab(); if(window.__x.map.size===last) same++; else same=0; last=window.__x.map.size; if(same>=5) break; } window.__x.done=true; })(); return 'started'; })()`,
    `{done:window.__x.done,n:window.__x.map.size}`, '[...window.__x.map.values()]', { label: 'x-bookmarks' });
    save(opt('out'), items);
  } finally { await bridge('close', tab).catch(() => {}); }
}

/** the author's own posts in a thread, each expanded: generation prompts are usually posted as self-replies */
async function xThread(url) {
  const m = /x\.com\/([^/]+)\/status\/(\d+)/.exec(url || ''); if (!m) throw new Error('usage: reach.mjs x-thread https://x.com/<user>/status/<id>');
  const author = m[1];
  const { tab } = await bridge('open', url, 1280, 900);
  try {
    await sleep(3500);
    const posts = await runInPage(tab, `(()=>{ window.__t={seen:new Map(),done:false};
      const grab=()=>{ for(const a of document.querySelectorAll('article[data-testid="tweet"]')){ const who=(a.querySelector('[data-testid="User-Name"]')||{}).innerText||''; if(!new RegExp('@${author}\\\\b','i').test(who)) continue; const link=[...a.querySelectorAll('a[href*="/status/"]')].map(e=>e.getAttribute('href')).find(h=>/^\\/[^/]+\\/status\\/\\d+$/.test(h)); if(!link||window.__t.seen.has(link)) continue; window.__t.seen.set(link,{url:'https://x.com'+link,text:(a.querySelector('[data-testid="tweetText"]')||{}).innerText||'',truncated:!!a.querySelector('[data-testid="tweet-text-show-more-link"]')}); } };
      (async()=>{ grab(); for(let i=0;i<10;i++){ window.scrollBy(0,700); await new Promise(r=>setTimeout(r,900)); grab(); } window.__t.done=true; })(); return 'started'; })()`,
    `{done:window.__t.done,n:window.__t.seen.size}`, '[...window.__t.seen.values()]', { everyMs: 2500 });
    for (const p of posts.filter((x) => x.truncated)) { // open each long reply on its own page to read it whole
      const id = p.url.split('/').pop();
      await sleep(4000); await bridge('goto', tab, p.url); await sleep(3000);
      const full = await ev(tab, `(()=>{ const a=[...document.querySelectorAll('article[data-testid="tweet"]')].find(a=>a.querySelector('a[href*="/status/${id}"]')); const t=a&&a.querySelector('[data-testid="tweetText"]'); return t?t.innerText:null; })()`);
      if (full) { p.text = full; p.truncated = false; }
    }
    save(opt('out'), posts);
  } finally { await bridge('close', tab).catch(() => {}); }
}

async function download(feedFile) {
  const dir = opt('dir', 'references/saved'); const match = opt('match') ? new RegExp(opt('match'), 'i') : null; const codes = opt('codes') ? new Set(opt('codes').split(',')) : null;
  const feed = JSON.parse(fs.readFileSync(feedFile, 'utf8')); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const it of feed) {
    const isX = /x\.com\//.test(it.url || ''); const id = isX ? `${it.user}-${it.url.split('/').pop()}` : it.code;
    if (!id) continue;
    if (codes ? !codes.has(id) && !codes.has(it.code) : match && !match.test(`${it.caption || ''} ${it.text || ''}`)) continue;
    if (isX && !it.has_video) continue;
    const out = path.join(dir, `${id}.mp4`); if (fs.existsSync(out) && fs.statSync(out).size > 0) continue;
    if (isX) spawnSync(path.join(ROOT, '.tools/yt-dlp'), ['-q', '--no-warnings', '--no-playlist', '-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', '-o', out, it.url], { stdio: 'inherit' });
    else if (it.video) { const r = await fetch(it.video, { headers: { 'user-agent': 'Mozilla/5.0' } }).catch(() => null); if (r && r.ok) fs.writeFileSync(out, Buffer.from(await r.arrayBuffer())); await sleep(600); }
    if (fs.existsSync(out) && fs.statSync(out).size > 0) { n++; console.log(`ok ${id}`); } else console.log(`FAIL ${id} (media links expire: re-run the feed command, then download again)`);
  }
  console.log(`${n} downloaded to ${dir}`);
}

const cmds = { 'ig-saved': igSaved, 'ig-liked': igLiked, 'x-bookmarks': xBookmarks, 'x-thread': () => xThread(argv[0]), download: () => download(argv[0]) };
if (!cmds[cmd]) { console.error('usage: reach.mjs <ig-saved|ig-liked|x-bookmarks|x-thread <url>|download <feed.json>> [options]'); process.exit(2); }
cmds[cmd]().catch((e) => { console.error(`reach: ${e.message}`); process.exit(1); });
