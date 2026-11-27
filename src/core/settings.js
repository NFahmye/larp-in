import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { MODES } from './modes.js';
import { DEFAULT_DISTRACTIONS } from './distraction.js';

export const DEFAULT_SETTINGS = Object.freeze({
  mode: 'pomodoro',
  modes: MODES,
  classDir: 'C:\\Users\\naqib\\OneDrive - Universiti Tenaga Nasional\\CLASS\\Trimester 1 2026-27',
  distractions: DEFAULT_DISTRACTIONS,
  theme: 'light',
  soundOn: true,
});

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Returns a fresh object: defaults deep-merged with overrides. Arrays replace.
function merge(base, over) {
  const out = {};
  for (const [k, v] of Object.entries(base)) {
    out[k] = isPlainObject(v) ? merge(v, {}) : Array.isArray(v) ? [...v] : v;
  }
  if (!isPlainObject(over)) return out;
  for (const [k, v] of Object.entries(over)) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? merge(out[k], v) : v;
  }
  return out;
}

export async function loadSettings(filePath) {
  try {
    return merge(DEFAULT_SETTINGS, JSON.parse(await readFile(filePath, 'utf8')));
  } catch {
    return merge(DEFAULT_SETTINGS, {});
  }
}

export async function saveSettings(filePath, settings) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp';
  await writeFile(tmp, JSON.stringify(settings, null, 2), 'utf8');
  await rename(tmp, filePath);
}
