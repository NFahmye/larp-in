import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/core/settings.js';

function file() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lockin-set-')), 'settings.json');
}

test('defaults match the design', () => {
  expect(DEFAULT_SETTINGS.mode).toBe('pomodoro');
  expect(DEFAULT_SETTINGS.modes.pomodoro.focusMin).toBe(25);
  expect(DEFAULT_SETTINGS.classDir).toBe('C:\\Users\\naqib\\OneDrive - Universiti Tenaga Nasional\\CLASS\\Trimester 1 2026-27');
  expect(DEFAULT_SETTINGS.distractions.apps).toContain('Valorant');
});

test('missing settings returns defaults', async () => {
  expect(await loadSettings(file())).toEqual(DEFAULT_SETTINGS);
});

test('corrupt settings returns defaults', async () => {
  const f = file();
  fs.writeFileSync(f, 'nope{');
  expect(await loadSettings(f)).toEqual(DEFAULT_SETTINGS);
});

test('partial file merges over defaults', async () => {
  const f = file();
  fs.writeFileSync(f, JSON.stringify({ mode: 'deep', modes: { pomodoro: { focusMin: 30 } } }));
  const s = await loadSettings(f);
  expect(s.mode).toBe('deep');
  expect(s.classDir).toBe(DEFAULT_SETTINGS.classDir);
  expect(s.modes.pomodoro).toEqual({ focusMin: 30, shortMin: 5, longMin: 20, roundsBeforeLong: 4 });
});

test('save then load round-trips', async () => {
  const f = file();
  await saveSettings(f, { ...DEFAULT_SETTINGS, theme: 'dark' });
  expect((await loadSettings(f)).theme).toBe('dark');
});

test('loading does not mutate defaults', async () => {
  const f = file();
  fs.writeFileSync(f, JSON.stringify({ modes: { pomodoro: { focusMin: 1 } } }));
  await loadSettings(f);
  expect(DEFAULT_SETTINGS.modes.pomodoro.focusMin).toBe(25);
});
