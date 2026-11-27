import { test, expect } from 'vitest';
import { focusMinutesBySubject, todayRange, weekRange, currentStreak } from '../src/core/stats.js';

// Local-time helper: d(2026, 11, 28, 10) = 28 Nov 2026 10:00 local
const d = (y, m, day, h = 10, min = 0) => new Date(y, m - 1, day, h, min).getTime();
const r = (startedAt, over = {}) => ({
  id: String(startedAt), subject: 'MTCF114', mode: 'pomodoro', startedAt,
  endedAt: startedAt + 1500000, focusMs: 1500000, distractedMs: 0, completed: true, broken: false, ...over,
});

const NOW = d(2026, 11, 28, 15); // Saturday

test('today range is local midnight to midnight', () => {
  const { fromMs, toMs } = todayRange(NOW);
  expect(fromMs).toBe(d(2026, 11, 28, 0));
  expect(toMs).toBe(d(2026, 11, 29, 0));
});

test('week starts Monday', () => {
  expect(weekRange(NOW).fromMs).toBe(d(2026, 11, 23, 0));
  expect(weekRange(d(2026, 11, 23, 9)).fromMs).toBe(d(2026, 11, 23, 0));
  expect(weekRange(d(2026, 11, 29, 9)).fromMs).toBe(d(2026, 11, 23, 0)); // Sunday
});

test('minutes summed per subject today, broken rounds included only if completed', () => {
  const rounds = [
    r(d(2026, 11, 28, 9)),
    r(d(2026, 11, 28, 10), { broken: true }),
    r(d(2026, 11, 28, 11), { subject: 'CMPF123' }),
    r(d(2026, 11, 27, 11)),
  ];
  const { fromMs, toMs } = todayRange(NOW);
  expect(focusMinutesBySubject(rounds, fromMs, toMs)).toEqual({ MTCF114: 50, CMPF123: 25 });
});

test('incomplete rounds excluded', () => {
  const rounds = [r(d(2026, 11, 28, 9), { completed: false, focusMs: 600000 })];
  const { fromMs, toMs } = todayRange(NOW);
  expect(focusMinutesBySubject(rounds, fromMs, toMs)).toEqual({});
});

test('streak counts consecutive local days', () => {
  const rounds = [r(d(2026, 11, 28, 9)), r(d(2026, 11, 27, 9)), r(d(2026, 11, 26, 23, 50))];
  expect(currentStreak(rounds, NOW)).toBe(3);
});

test('gap day resets streak', () => {
  const rounds = [r(d(2026, 11, 28, 9)), r(d(2026, 11, 26, 9))];
  expect(currentStreak(rounds, NOW)).toBe(1);
});

test('no round today but yesterday keeps streak', () => {
  const rounds = [r(d(2026, 11, 27, 9)), r(d(2026, 11, 26, 9))];
  expect(currentStreak(rounds, NOW)).toBe(2);
});

test('incomplete rounds do not count for streak', () => {
  expect(currentStreak([r(d(2026, 11, 28, 9), { completed: false })], NOW)).toBe(0);
});
