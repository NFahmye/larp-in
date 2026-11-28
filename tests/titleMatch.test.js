import { test, expect } from 'vitest';
import { matchItem } from '../src/core/titleMatch.js';

const item = (id, fileName, autoName) => ({ id, subject: 'X', kind: 'lecture', fileName, path: id, autoName });

test('matches pdf title by raw file name', () => {
  const items = [item('a', 'Chapter 3.pdf', 'Chapter 3'), item('b', 'Chapter 4.pdf', 'Chapter 4')];
  expect(matchItem('Chapter 3.pdf - Adobe Acrobat Reader', items)).toBe('a');
});

test('matches by tidied name when raw has hash', () => {
  const items = [item('h', 'Chapter 6_ Input and Output_Part I_3101a51e62222a6ec7b17120f06851a5.pptx', 'Chapter 6_ Input and Output_Part I')];
  expect(matchItem('Chapter 6_ Input and Output_Part I - PowerPoint', items)).toBe('h');
});

test('longest match wins', () => {
  const items = [item('61', 'CMPF123 - Chapter 6-1.pdf', 'Chapter 6-1'), item('610', 'CMPF123 - Chapter 6-10.pdf', 'Chapter 6-10')];
  expect(matchItem('CMPF123 - Chapter 6-10.pdf - Edge', items)).toBe('610');
  expect(matchItem('CMPF123 - Chapter 6-1.pdf - Edge', items)).toBe('61');
});

test('short names ignored', () => {
  expect(matchItem('Ch 1 notes', [item('s', 'Ch 1.pdf', 'Ch 1')])).toBe(null);
});

test('undefined title returns null', () => {
  expect(matchItem(undefined, [item('a', 'Chapter 3.pdf', 'Chapter 3')])).toBe(null);
});

test('case-insensitive', () => {
  expect(matchItem('chapter 3.PDF', [item('a', 'Chapter 3.pdf', 'Chapter 3')])).toBe('a');
});
