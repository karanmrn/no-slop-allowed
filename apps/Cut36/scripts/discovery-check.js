import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(path.join(os.tmpdir(), 'cut36-discovery-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const log = path.join(dir, 'search.log');
const ytDlp = path.join(dir, 'yt-dlp');
writeFileSync(ytDlp, `#!/bin/sh
if [ "$1" = --version ]; then
  echo 2026.11.23
else
  printf '%s\\n' "$*" >> "$CUT36_TEST_SEARCH_LOG"
fi
`);
chmodSync(ytDlp, 0o700);
process.env.CUT36_DATA = dir;
process.env.CUT36_YTDLP = ytDlp;
process.env.CUT36_TEST_SEARCH_LOG = log;
process.env.FAL_KEY = '';
const { discover } = await import('../server/discovery.js');
const { scout } = await import('../server/scout.js');

async function commandsFor(action) {
  writeFileSync(log, '');
  await action();
  return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
}

test('live discovery searches for brand films from a standalone launch brief', async () => {
  const commands = await commandsFor(() => discover({
    brief: 'Launch film for an oat milk brand', live: true,
  }));
  assert.equal(commands.length, 2);
  assert.ok(commands.every((cmd) => /duration<=130/.test(cmd) && !cmd.includes('#shorts')));
  assert.ok(commands.some((cmd) => /ytsearch10:oat milk brand commercial/i.test(cmd)));
});

test('a live non-brand search with no footage still looks for short edits', async () => {
  const commands = await commandsFor(() => scout({
    brief: 'History of sourdough in five dates', hasFootage: false, liveEnabled: true,
    intake: { editType: 'motion', format: 'motion_graphics', liveQueries: ['history in five dates edit'] },
  }));
  assert.ok(commands.some((cmd) => /duration<=75.*#shorts/.test(cmd)));
});

test('an explicit song still gets a short-form search for a launch brief', async () => {
  const commands = await commandsFor(() => discover({
    brief: 'Launch film for an oat milk brand', format: 'launch', song: 'Poster Boy', live: true,
  }));
  assert.ok(commands.some((cmd) => /duration<=75.*Poster Boy edit #shorts/.test(cmd)));
});

test('curated discovery does not issue live brand searches', async () => {
  const commands = await commandsFor(() => discover({
    brief: 'Launch film for an oat milk brand', format: 'launch',
  }));
  assert.deepEqual(commands, []);
});

test('standalone discovery reads explicit format cues and exposes analysed references', async () => {
  const briefs = [
    ['A motion-graphics cutaway of an electric motor', 'motion', 'motion_graphics'],
    ['Launch film for an oat milk brand', 'launch', 'launch'],
    ['A talking-head clip about my app', 'talking', 'human_led'],
    ['Make something memorable', null, null],
  ];
  for (const [brief, editType, format] of briefs) {
    const evidence = await discover({ brief });
    assert.equal(evidence.query.edit_type, editType);
    assert.equal(evidence.query.format, format);
    assert.ok(evidence.references.length);
  }
});
