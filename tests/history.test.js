import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadHistory, appendRound } from '../src/core/history.js';

function file() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lockin-hist-')), 'history.json');
}

const round = (over = {}) => ({
  id: 'r1', subject: 'MTCF114', mode: 'pomodoro', startedAt: 1, endedAt: 2,
  focusMs: 1500000, distractedMs: 0, completed: true, broken: false, ...over,
});

test('missing file loads empty', async () => {
  expect(await loadHistory(file())).toEqual([]);
});

test('append then load round-trips', async () => {
  const f = file();
  await appendRound(f, round());
  await appendRound(f, round({ id: 'r2' }));
  const h = await loadHistory(f);
  expect(h.map((r) => r.id)).toEqual(['r1', 'r2']);
  expect(fs.existsSync(f + '.tmp')).toBe(false);
});

test('corrupt file is backed up and reset', async () => {
  const f = file();
  fs.writeFileSync(f, '{oops');
  expect(await loadHistory(f)).toEqual([]);
  const bak = fs.readdirSync(path.dirname(f)).find((n) => n.endsWith('.bak'));
  expect(fs.readFileSync(path.join(path.dirname(f), bak), 'utf8')).toBe('{oops');
});

test('append after corrupt file keeps going', async () => {
  const f = file();
  fs.writeFileSync(f, '{oops');
  await appendRound(f, round());
  expect((await loadHistory(f)).length).toBe(1);
});

test('concurrent appends keep every round', async () => {
  const f = file();
  await Promise.all([1, 2, 3, 4, 5].map((i) => appendRound(f, round({ id: `r${i}` }))));
  expect((await loadHistory(f)).map((r) => r.id).sort()).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
});

test('second corruption does not overwrite first backup', async () => {
  const f = file();
  fs.writeFileSync(f, '{one');
  await loadHistory(f);
  fs.writeFileSync(f, '{two');
  await loadHistory(f);
  const baks = fs.readdirSync(path.dirname(f)).filter((n) => n.startsWith('history.json.') && n.endsWith('.bak'));
  const contents = baks.map((b) => fs.readFileSync(path.join(path.dirname(f), b), 'utf8')).sort();
  expect(contents).toEqual(['{one', '{two']);
});
