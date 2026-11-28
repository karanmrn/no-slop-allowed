// Screenshot the real app (not the mock) for review:  node scripts/app-shot.js <url-path> <out.png> [waitMs] [w] [h]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { findBrowser } from '../engines/motion/index.js';
const [route = '/', out = '.tools/tmp/app.png', wait = '2500', w = '1440', h = '900'] = process.argv.slice(2);
const base = process.env.CUT36_URL || 'http://127.0.0.1:3636';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cut36-shot-'));
const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true, userDataDir: dir, args: ['--no-first-run', '--hide-scrollbars', '--mute-audio', '--password-store=basic', '--disable-extensions'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: Number(w), height: Number(h), deviceScaleFactor: Number(process.env.CUT36_SHOT_SCALE || 1) });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => errors.push('failed: ' + r.url().slice(0, 120)));
  await page.goto(base + route, { waitUntil: 'domcontentloaded' });
  await new Promise((r) => setTimeout(r, Number(wait)));
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  await page.screenshot({ path: out });
  console.log(JSON.stringify({ out, errors: errors.slice(0, 8) }));
} finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
