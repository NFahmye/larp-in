import { test, expect } from 'vitest';
import { daysUntil, upcoming, nearestEventFor, validateEvent } from '../src/core/events.js';

const NOW = new Date(2026, 10, 28, 15, 0).getTime(); // 28 Nov 2026 15:00 local
const ev = (id, subject, date, title = 'Test', kind = 'test') => ({ id, subject, title, date, kind });

test('event today counts, yesterday hidden', () => {
  expect(daysUntil('2026-11-28', NOW)).toBe(0);
  expect(daysUntil('2026-11-27', NOW)).toBe(-1);
  expect(daysUntil('2026-11-29', NOW)).toBe(1);
  const list = upcoming([ev('a', 'X', '2026-11-27'), ev('b', 'X', '2026-11-28')], NOW);
  expect(list.map((e) => e.id)).toEqual(['b']);
});

test('late evening still today', () => {
  const late = new Date(2026, 10, 28, 23, 30).getTime();
  expect(daysUntil('2026-11-28', late)).toBe(0);
  expect(daysUntil('2026-12-01', late)).toBe(3);
});

test('upcoming sorted and limited to 3', () => {
  const list = upcoming([
    ev('d', 'X', '2026-12-10'), ev('a', 'X', '2026-12-01', 'B'), ev('b', 'X', '2026-12-01', 'A'),
    ev('c', 'X', '2026-11-30'),
  ], NOW);
  expect(list.map((e) => e.id)).toEqual(['c', 'b', 'a']);
});

test('nearestEventFor picks soonest future', () => {
  const events = [ev('a', 'MTCF114', '2026-12-05'), ev('b', 'MTCF114', '2026-12-01'), ev('c', 'MTCF114', '2026-11-20'), ev('d', 'PHYF154', '2026-11-29')];
  expect(nearestEventFor('MTCF114', events, NOW).id).toBe('b');
  expect(nearestEventFor('CMPF123', events, NOW)).toBe(null);
});

test('validateEvent rejects 2026-02-30 and empty title', () => {
  expect(validateEvent(ev('a', 'MTCF114', '2026-12-01'))).toBe(null);
  expect(validateEvent(ev('a', 'MTCF114', '2026-02-30'))).toMatch(/date/i);
  expect(validateEvent(ev('a', 'MTCF114', '2026-12-01', '  '))).toMatch(/title/i);
  expect(validateEvent(ev('a', '', '2026-12-01'))).toMatch(/subject/i);
  expect(validateEvent(ev('a', 'MTCF114', '2026-12-01', 'x'.repeat(61)))).toMatch(/title/i);
  expect(validateEvent({ ...ev('a', 'MTCF114', '2026-12-01'), kind: 'party' })).toMatch(/kind/i);
});
