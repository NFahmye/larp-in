import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tidyName, naturalCompare, scanItems } from '../src/core/items.js';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lockin-items-'));
}
function touch(root, rel) {
  const p = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 'x');
}

test('tidyName', () => {
  expect(tidyName('CMPF123 - Chapter 6-1.pdf')).toBe('Chapter 6-1');
  expect(tidyName('Chapter 6_ Input and Output_Part I_3101a51e62222a6ec7b17120f06851a5.pptx')).toBe('Chapter 6_ Input and Output_Part I');
  expect(tidyName('HBSP_11e_2_3_Lecture_Slides (3).pdf')).toBe('HBSP_11e_2_3_Lecture_Slides');
  expect(tidyName('Chapter 1A - Number System (Part I) (1).pdf')).toBe('Chapter 1A - Number System (Part I)');
  expect(tidyName('Tutorial 2 copy.pdf')).toBe('Tutorial 2');
});

test('natural order', () => {
  expect(['Chapter 10', 'Chapter 2', 'Chapter 1'].sort(naturalCompare)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 10']);
});

test('scans lecture and prep folders recursively', async () => {
  const d = tmp();
  touch(d, 'MTCF114 Calculus/1 Lecture Notes/Chapter 2.pdf');
  touch(d, 'MTCF114 Calculus/1 Lecture Notes/week 3/Chapter 3.pptx');
  touch(d, 'MTCF114 Calculus/4 Exam Prep/Past Final.pdf');
  touch(d, 'MTCF114 Calculus/2 Assignments/A1.pdf');
  touch(d, 'MTCF114 Calculus/1 Lecture Notes/~$tmp.docx');
  touch(d, 'MTCF114 Calculus/1 Lecture Notes/notes.png');
  const items = await scanItems(d);
  expect(items.map((i) => [i.id, i.kind, i.subject, i.autoName])).toEqual([
    ['MTCF114 Calculus/1 Lecture Notes/Chapter 2.pdf', 'lecture', 'MTCF114', 'Chapter 2'],
    ['MTCF114 Calculus/1 Lecture Notes/week 3/Chapter 3.pptx', 'lecture', 'MTCF114', 'Chapter 3'],
    ['MTCF114 Calculus/4 Exam Prep/Past Final.pdf', 'prep', 'MTCF114', 'Past Final'],
  ]);
  expect(items[0].fileName).toBe('Chapter 2.pdf');
  expect(fs.existsSync(items[0].path)).toBe(true);
});

test('Nota Kuliah counts as lecture', async () => {
  const d = tmp();
  touch(d, 'ISLF102 Islamic Studies/1 Nota Kuliah/Topik 1 - Al-Quran.pptx');
  const items = await scanItems(d);
  expect(items).toHaveLength(1);
  expect(items[0].kind).toBe('lecture');
  expect(items[0].subject).toBe('ISLF102');
});

test('sorted by subject, lecture before prep, natural name order', async () => {
  const d = tmp();
  touch(d, 'PHYF154 Physics/1 Lecture Notes/Chapter 10.pdf');
  touch(d, 'PHYF154 Physics/1 Lecture Notes/Chapter 2.pdf');
  touch(d, 'CMPF114 Computing/4 Exam Prep/Sample.pdf');
  touch(d, 'CMPF114 Computing/1 Lecture Notes/Chapter 1.pptx');
  const items = await scanItems(d);
  expect(items.map((i) => i.autoName)).toEqual(['Chapter 1', 'Sample', 'Chapter 2', 'Chapter 10']);
});

test('missing class dir returns []', async () => {
  expect(await scanItems(path.join(os.tmpdir(), 'nope-not-here-123'))).toEqual([]);
});
