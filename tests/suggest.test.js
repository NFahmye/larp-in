import { test, expect } from 'vitest';
import { suggest, progressBySubject } from '../src/core/suggest.js';

const DAY = 86400000;
const NOW = new Date(2026, 10, 28, 15, 0).getTime();
const at = (daysAgo) => NOW - daysAgo * DAY;

const it = (subject, name, kind = 'lecture') => ({
  id: `${subject}/${kind}/${name}.pdf`, subject, kind, fileName: `${name}.pdf`, path: '', autoName: name,
});
const round = (subject, daysAgo, completed = true) => ({
  id: `${subject}${daysAgo}`, subject, mode: 'pomodoro', startedAt: at(daysAgo), endedAt: at(daysAgo) + 1500000,
  focusMs: 1500000, distractedMs: 0, completed, broken: false,
});
const prog = (entries) => ({ items: Object.fromEntries(entries) });
const base = { progress: prog([]), events: [], rounds: [], nowMs: NOW };

test('neglected subject wins', () => {
  const items = [it('AAA111', 'Chapter 1'), it('BBB222', 'Chapter 1')];
  const s = suggest({ ...base, items, rounds: [round('AAA111', 0), round('BBB222', 5)] });
  expect(s[0].subject).toBe('BBB222');
  expect(s[0].reason).toBe('Not studied for 5 days');
  expect(s[0].kind).toBe('lecture');
  expect(s.map((x) => x.subject)).toEqual(['BBB222', 'AAA111']);
});

test('test soon beats neglect', () => {
  const items = [it('AAA111', 'Chapter 1'), it('BBB222', 'Chapter 1')];
  const events = [{ id: 'e', subject: 'AAA111', title: 'Test 3', date: '2026-11-30', kind: 'test' }];
  const s = suggest({ ...base, items, events, rounds: [round('AAA111', 0)] });
  expect(s[0].subject).toBe('AAA111');
  expect(s[0].reason).toBe('Test 3 in 2 days');
  expect(s[0].score).toBeCloseTo(26 + 0 + 5);
});

test('event reason wording for today and tomorrow', () => {
  const items = [it('AAA111', 'Chapter 1')];
  const ev = (date) => [{ id: 'e', subject: 'AAA111', title: 'Quiz', date, kind: 'test' }];
  expect(suggest({ ...base, items, events: ev('2026-11-28'), rounds: [round('AAA111', 0)] })[0].reason).toBe('Quiz is today');
  expect(suggest({ ...base, items, events: ev('2026-11-29'), rounds: [round('AAA111', 0)] })[0].reason).toBe('Quiz is tomorrow');
});

test('suggests first uncovered lecture in natural order', () => {
  const items = [it('AAA111', 'Chapter 1'), it('AAA111', 'Chapter 2'), it('AAA111', 'Chapter 10')];
  const progress = prog([[items[0].id, { covered: true }]]);
  const s = suggest({ ...base, items, progress });
  expect(s[0].itemId).toBe(items[1].id);
  expect(s[0].reason).toBe('Not started yet');
});

test('remaining reason when it dominates', () => {
  const items = ['1', '2', '3', '4'].map((n) => it('AAA111', `Chapter ${n}`));
  const s = suggest({ ...base, items, rounds: [round('AAA111', 0)] });
  expect(s[0].reason).toBe('4 of 4 chapters left');
});

test('switches to exam prep when test within 7 days and lectures all covered', () => {
  const lec = it('AAA111', 'Chapter 1');
  const p1 = it('AAA111', 'Past Final', 'prep');
  const p2 = it('AAA111', 'Sample Midterm', 'prep');
  const items = [lec, p2, p1];
  const progress = prog([
    [lec.id, { covered: true }],
    [p1.id, { lastOpenedAt: at(10) }],
    [p2.id, { lastOpenedAt: at(2) }],
  ]);
  const events = [{ id: 'e', subject: 'AAA111', title: 'Final', date: '2026-12-02', kind: 'exam' }];
  const s = suggest({ ...base, items, progress, events });
  expect(s[0].kind).toBe('prep');
  expect(s[0].itemId).toBe(p1.id);
});

test('all covered gives caught-up suggestion', () => {
  const a = it('AAA111', 'Chapter 1');
  const b = it('BBB222', 'Chapter 1');
  const progress = prog([[a.id, { covered: true }], [b.id, { covered: true }]]);
  const s = suggest({ ...base, items: [a, b], progress, rounds: [round('AAA111', 1), round('BBB222', 6)] });
  expect(s[0]).toMatchObject({ subject: 'BBB222', itemId: null, kind: 'caught-up', reason: "You're all caught up. Revise anything, or take the day." });
  expect(s.map((x) => x.subject)).toEqual(['BBB222', 'AAA111']);
});

test('caught-up subjects come after subjects with work', () => {
  const a = it('AAA111', 'Chapter 1');
  const b = it('BBB222', 'Chapter 1');
  const s = suggest({ ...base, items: [a, b], progress: prog([[a.id, { covered: true }]]), rounds: [round('BBB222', 0)] });
  expect(s.map((x) => [x.subject, x.kind])).toEqual([['BBB222', 'lecture'], ['AAA111', 'caught-up']]);
});

test('no items gives no suggestions', () => {
  expect(suggest({ ...base, items: [] })).toEqual([]);
});

test('OTHER never suggested', () => {
  const s = suggest({ ...base, items: [it('OTHER', 'Chapter 1'), it('AAA111', 'Chapter 1')] });
  expect(s.map((x) => x.subject)).toEqual(['AAA111']);
});

test('incomplete rounds do not count as studied', () => {
  const items = [it('AAA111', 'Chapter 1')];
  expect(suggest({ ...base, items, rounds: [round('AAA111', 0, false)] })[0].reason).toBe('Not started yet');
});

test('progressBySubject counts lecture only', () => {
  const items = [it('AAA111', 'Chapter 1'), it('AAA111', 'Chapter 2'), it('AAA111', 'Past', 'prep')];
  const progress = prog([[items[0].id, { covered: true }], [items[2].id, { covered: true }]]);
  expect(progressBySubject(items, progress)).toEqual({ AAA111: { covered: 1, total: 2 } });
});

test('one day reads naturally', () => {
  const items = [it('AAA111', 'Chapter 1'), it('AAA111', 'Chapter 2'), it('AAA111', 'Chapter 3'), it('AAA111', 'Chapter 4'), it('AAA111', 'Chapter 5'), it('AAA111', 'Chapter 6')];
  const progress = prog(items.slice(0, 5).map((i) => [i.id, { covered: true }]));
  expect(suggest({ ...base, items, progress, rounds: [round('AAA111', 1)] })[0].reason).toBe('Not studied for 1 day');
});

test('caught-up subject while others have work gets its own reason', () => {
  const a = it('AAA111', 'Chapter 1');
  const b = it('BBB222', 'Chapter 1');
  const s = suggest({ ...base, items: [a, b], progress: prog([[a.id, { covered: true }]]), rounds: [round('BBB222', 0)] });
  expect(s[1]).toMatchObject({ subject: 'AAA111', kind: 'caught-up', reason: 'All chapters covered. Revise, or pick another subject.' });
});
