import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJsonStore } from '../src/core/jsonStore.js';

function file() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lockin-store-')), 'progress.json');
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const counter = (f) => createJsonStore(f, () => 0, (v) => typeof v === 'number');

test('missing file loads empty', async () => {
  expect(await createJsonStore(file(), () => ({ items: {} }), isObj).load()).toEqual({ items: {} });
});

test('update then load round-trips', async () => {
  const f = file();
  const s = createJsonStore(f, () => ({ items: {} }), isObj);
  const v = await s.update((cur) => ({ items: { ...cur.items, a: { covered: true } } }));
  expect(v).toEqual({ items: { a: { covered: true } } });
  expect(await createJsonStore(f, () => ({ items: {} }), isObj).load()).toEqual(v);
});

test('concurrent updates all apply', async () => {
  const s = counter(file());
  await Promise.all(Array.from({ length: 10 }, () => s.update((v) => v + 1)));
  expect(await s.load()).toBe(10);
});

test('corrupt store backed up and reset', async () => {
  const f = file();
  fs.writeFileSync(f, '{x');
  const s = createJsonStore(f, () => ({ items: {} }), isObj);
  expect(await s.load()).toEqual({ items: {} });
  const bak = fs.readdirSync(path.dirname(f)).find((n) => n.endsWith('.bak'));
  expect(fs.readFileSync(path.join(path.dirname(f), bak), 'utf8')).toBe('{x');
  await s.update(() => ({ items: { b: { covered: true } } }));
  expect((await s.load()).items.b.covered).toBe(true);
});

test('invalid shape treated as corrupt', async () => {
  const f = file();
  fs.writeFileSync(f, '[1,2]');
  expect(await createJsonStore(f, () => ({ items: {} }), isObj).load()).toEqual({ items: {} });
  expect(fs.readdirSync(path.dirname(f)).some((n) => n.endsWith('.bak'))).toBe(true);
});

test('locked corrupt file falls back to copy for backup', async () => {
  const f = file();
  fs.writeFileSync(f, '{x');
  const realFs = await import('node:fs/promises');
  const ops = { ...realFs, rename: async (a, b) => { if (String(b).endsWith('.bak')) throw Object.assign(new Error('locked'), { code: 'EPERM' }); return realFs.rename(a, b); } };
  const s = createJsonStore(f, () => ({ items: {} }), isObj, ops);
  expect(await s.load()).toEqual({ items: {} });
  const bak = fs.readdirSync(path.dirname(f)).find((n) => n.endsWith('.bak'));
  expect(fs.readFileSync(path.join(path.dirname(f), bak), 'utf8')).toBe('{x');
});

test('no backup possible: update refuses to overwrite', async () => {
  const f = file();
  fs.writeFileSync(f, '{x');
  const realFs = await import('node:fs/promises');
  const deny = async () => { throw Object.assign(new Error('locked'), { code: 'EPERM' }); };
  const ops = { ...realFs, rename: async (a, b) => (String(b).endsWith('.bak') ? deny() : realFs.rename(a, b)), copyFile: deny };
  const s = createJsonStore(f, () => ({ items: {} }), isObj, ops);
  await expect(s.update(() => ({ items: { a: {} } }))).rejects.toThrow(/backup/i);
  expect(fs.readFileSync(f, 'utf8')).toBe('{x');
});
