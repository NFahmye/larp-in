import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listSubjects } from '../src/core/subjects.js';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lockin-subj-'));
}

test('parses course folders', async () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'MTCF114 Calculus for Computing I'));
  fs.mkdirSync(path.join(d, 'CMPF114 Introduction to Computing'));
  fs.mkdirSync(path.join(d, 'Random Notes'));
  expect(await listSubjects(d)).toEqual([
    { code: 'CMPF114', name: 'Introduction to Computing' },
    { code: 'MTCF114', name: 'Calculus for Computing I' },
    { code: 'Random Notes', name: 'Random Notes' },
    { code: 'OTHER', name: 'Other' },
  ]);
});

test('ignores files, only folders', async () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'PHYF154 Physics for Computing I'));
  fs.writeFileSync(path.join(d, 'Trimester.zip'), 'x');
  expect(await listSubjects(d)).toEqual([
    { code: 'PHYF154', name: 'Physics for Computing I' },
    { code: 'OTHER', name: 'Other' },
  ]);
});

test('missing folder returns Other only', async () => {
  expect(await listSubjects(path.join(os.tmpdir(), 'definitely-not-here-xyz'))).toEqual([
    { code: 'OTHER', name: 'Other' },
  ]);
});
