#!/usr/bin/env node
// Screenshots of every mock scenario → docs/research/ui-states/<scenario>.png
//   node scripts/ui-shots.js                 all static states
//   node scripts/ui-shots.js --only=review,range
//   node scripts/ui-shots.js --drive         drive the real-time flow + range drag with mouse events
// Needs `node scripts/ui-dev.js` running on :5179. One headless browser, closed when done.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'research', 'ui-states');
const BASE = process.env.UI_BASE || 'http://localhost:5179';
const SCENARIOS = ['empty', 'attached', 'connectors-popover', 'running', 'form', 'references', 'connector-ask', 'storyboard', 'review', 'range', 'revising', 'compare', 'error', 'library'];
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const drive = args.includes('--drive');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUT, { recursive: true });
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cut36-shots-'));
const browser = await puppeteer.launch({
  executablePath: process.env.BROWSER || '/usr/bin/brave', headless: true, userDataDir,
  args: ['--no-first-run', '--hide-scrollbars', '--mute-audio', '--password-store=basic', '--autoplay-policy=no-user-gesture-required'],
});
const problems = [];

async function open(scenario, { width = 1440, height = 900, query = '' } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${scenario}] console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${scenario}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => { const f = r.failure(); if (f && !/ERR_ABORTED/.test(f.errorText)) problems.push(`[${scenario}] request failed: ${r.url()} ${f.errorText}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`[${scenario}] ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/?mock=${scenario}${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function settle(page) {
  // images decoded, the stage video showing a frame, transitions finished
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener('load', r); i.addEventListener('error', r); setTimeout(r, 3000); }))));
    const vids = [...document.querySelectorAll('.frame video')];
    await Promise.all(vids.map((v) => (v.readyState >= 2 && !v.seeking ? null : new Promise((r) => { const done = () => { if (v.readyState >= 2 && !v.seeking) r(); }; v.addEventListener('seeked', done); v.addEventListener('loadeddata', done); setTimeout(r, 4000); }))));
  });
  await sleep(700);
}
async function shot(scenario, opts = {}, name = scenario) {
  const page = await open(scenario, opts);
  await settle(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await page.close();
  console.log('shot', name);
}

try {
  if (!drive) {
    for (const s of SCENARIOS) { if (only.length && !only.includes(s)) continue; await shot(s); }
    if (!only.length || only.includes('review-small')) await shot('review', { width: 1180, height: 760 }, 'review-small');
  } else {
    // 1. the range interaction, with real mouse events
    let page = await open('review');
    await settle(page);
    const box = async (sel) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
    const tr = await box('.tl-track');
    const at = (t) => tr.x + (t / 4.5) * tr.w;
    const read = () => page.evaluate(() => ({ bar: document.querySelector('.rng-times')?.textContent || null, chip: document.querySelector('.composer .chip-range')?.textContent || null,
      placeholder: document.querySelector('.composer textarea').placeholder, focused: document.activeElement === document.querySelector('.composer textarea') }));
    await page.mouse.move(at(1.9), tr.y + 24); await page.mouse.down(); await page.mouse.move(at(2.2), tr.y + 24, { steps: 4 }); await page.mouse.move(at(2.7), tr.y + 24, { steps: 4 }); await page.mouse.up();
    console.log('drag 1.9→2.7 (snaps to shots):', JSON.stringify(await read()));
    await page.keyboard.press('Escape');
    console.log('after Escape:', JSON.stringify(await read()));
    await page.mouse.click(at(0.4), tr.y + 24);
    console.log('click shot 1:', JSON.stringify(await read()));
    await page.keyboard.down('Shift'); await page.mouse.click(at(2.0), tr.y + 24); await page.keyboard.up('Shift');
    console.log('shift+click shot 3:', JSON.stringify(await read()));
    await page.keyboard.press('Escape');
    await page.keyboard.down('Alt'); await page.mouse.move(at(1.0), tr.y + 24); await page.mouse.down(); await page.mouse.move(at(2.0), tr.y + 24, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt');
    console.log('alt-drag 1.0→2.0 (free):', JSON.stringify(await read()));
    await page.click('.pill-primary');
    await page.keyboard.type('Make the motion graphic here better');
    await page.screenshot({ path: path.join(OUT, 'drive-range.png') });
    await page.keyboard.press('Enter');
    await sleep(600);
    console.log('after send:', JSON.stringify(await page.evaluate(() => ({ bubbleRange: document.querySelector('.bubble .chip-range')?.textContent, tabs: [...document.querySelectorAll('.seg-opt')].map((e) => e.textContent + (e.classList.contains('pending') ? '(pending)' : '')), stripes: !!document.querySelector('.tl-rerender'), stop: !!document.querySelector('.send.stop') }))));
    await page.close();

    // 2. the whole journey in real time (sped up), answering each ask the way a person would
    page = await open('flow', { query: '&speed=5' });
    const state = () => page.evaluate(() => ({ items: [...document.querySelectorAll('.item')].map((e) => e.className.replace('item item-', '')).join(','), panel: !!document.querySelector('.panel-wrap.open'), tabs: [...document.querySelectorAll('.seg-opt')].map((e) => e.textContent).join('|'), status: document.querySelector('.top-status')?.textContent || '' }));
    await page.focus('.composer textarea'); await page.keyboard.press('Enter');
    await sleep(150); console.log('t+150ms after Enter:', JSON.stringify(await state()));
    await page.waitForSelector('.form .btn.primary', { timeout: 20000 }); console.log('form:', JSON.stringify(await state()));
    await page.click('.form .chip:nth-child(2)'); await page.click('.form .btn.primary');
    await page.waitForSelector('.refs .btn.primary', { timeout: 20000 }); console.log('references:', JSON.stringify(await state()));
    await page.hover('.ref-tile:nth-child(2) .ref-poster'); await sleep(300);
    await page.click('.refs .btn.primary');
    await page.waitForSelector('.pitches .btn.primary', { timeout: 20000 }); console.log('pitches:', JSON.stringify(await state()));
    await page.click('.pitches .btn.primary');
    await page.waitForSelector('.conn-ask .switch', { timeout: 20000 }); console.log('connector ask:', JSON.stringify(await state()));
    await page.click('.conn-ask .switch'); await page.click('.conn-ask .btn.primary');
    await page.waitForFunction(() => [...document.querySelectorAll('.seg-opt')].some((e) => e.textContent === 'v1' && !e.classList.contains('pending')), { timeout: 60000 });
    await page.waitForFunction(() => !document.querySelector('.top-status .spin'), { timeout: 30000 });
    await settle(page);
    console.log('done:', JSON.stringify(await state()));
    await page.screenshot({ path: path.join(OUT, 'drive-flow-end.png') });
    await page.close();
  }
} finally {
  await browser.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
if (problems.length) { console.log('\nPROBLEMS'); for (const p of [...new Set(problems)]) console.log(' ', p); process.exitCode = 1; } else console.log('\nconsole clean');
