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
  expect(fs.readFileSync(path.join(path.dirname(f), 'history.json.bak'), 'utf8')).toBe('{oops');
});

test('append after corrupt file keeps going', async () => {
  const f = file();
  fs.writeFileSync(f, '{oops');
  await appendRound(f, round());
  expect((await loadHistory(f)).length).toBe(1);
});
