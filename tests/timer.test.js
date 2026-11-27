import { test, expect } from 'vitest';
import { MODES } from '../src/core/modes.js';
import { createTimer, start, pause, resume, reset, remainingMs, advance, skip } from '../src/core/timer.js';

const MIN = 60000;

function runFocusRounds(mode, n) {
  let s = start(createTimer(mode), 0);
  let t = 0;
  let last;
  for (let i = 0; i < n; i++) {
    // finish focus
    t = s.phaseStartedAt + s.phaseDurationMs;
    last = advance(s, t);
    s = last.state;
    if (i < n - 1) {
      // finish break
      t = s.phaseStartedAt + s.phaseDurationMs;
      s = advance(s, t).state;
    }
  }
  return { s, last };
}

test('default pomodoro focus is 25 min', () => {
  expect(remainingMs(start(createTimer(MODES.pomodoro), 0), 0)).toBe(25 * MIN);
});

test('focus moves to short break', () => {
  const s = start(createTimer(MODES.pomodoro), 0);
  const { state, finished } = advance(s, 25 * MIN);
  expect(state.phase).toBe('short');
  expect(state.phaseDurationMs).toBe(5 * MIN);
  expect(finished.phase).toBe('focus');
  expect(finished.startedAt).toBe(0);
  expect(finished.endedAt).toBe(25 * MIN);
});

test('advance before the end changes nothing', () => {
  const s = start(createTimer(MODES.pomodoro), 0);
  const r = advance(s, 10 * MIN);
  expect(r.finished).toBe(null);
  expect(r.state.phase).toBe('focus');
});

test('4th focus round goes to long break (20 min)', () => {
  const { s } = runFocusRounds(MODES.pomodoro, 4);
  expect(s.phase).toBe('long');
  expect(s.phaseDurationMs).toBe(20 * MIN);
  expect(s.completedFocusRounds).toBe(4);
});

test('3rd focus round goes to short break in pomodoro', () => {
  const { s } = runFocusRounds(MODES.pomodoro, 3);
  expect(s.phase).toBe('short');
});

test('deep mode 3rd round goes to long break (30 min)', () => {
  const { s } = runFocusRounds(MODES.deep, 3);
  expect(s.phase).toBe('long');
  expect(s.phaseDurationMs).toBe(30 * MIN);
});

test('long break returns to focus', () => {
  const { s } = runFocusRounds(MODES.pomodoro, 4);
  const r = advance(s, s.phaseStartedAt + s.phaseDurationMs);
  expect(r.state.phase).toBe('focus');
  expect(r.finished.phase).toBe('long');
});

test('pause freezes remaining', () => {
  let s = start(createTimer(MODES.pomodoro), 0);
  s = pause(s, 10 * MIN);
  expect(remainingMs(s, 20 * MIN)).toBe(15 * MIN);
  expect(advance(s, 60 * MIN).finished).toBe(null);
  s = resume(s, 20 * MIN);
  expect(remainingMs(s, 20 * MIN)).toBe(15 * MIN);
  expect(remainingMs(s, 30 * MIN)).toBe(5 * MIN);
});

test('resumes correctly after a long gap', () => {
  const s = start(createTimer(MODES.pomodoro), 0);
  const r = advance(s, 26 * MIN);
  expect(r.state.phase).toBe('short');
  expect(r.state.phaseStartedAt).toBe(25 * MIN);
  expect(remainingMs(r.state, 26 * MIN)).toBe(4 * MIN);
});

test('remainingMs never negative', () => {
  const s = start(createTimer(MODES.pomodoro), 0);
  expect(remainingMs(s, 99 * MIN)).toBe(0);
});

test('skip ends the current phase now', () => {
  const s = start(createTimer(MODES.pomodoro), 0);
  const k = skip(s, 3 * MIN);
  const r = advance(k, 3 * MIN);
  expect(r.finished.phase).toBe('focus');
  expect(r.finished.endedAt).toBe(3 * MIN);
  expect(r.state.phase).toBe('short');
  expect(r.state.phaseStartedAt).toBe(3 * MIN);
});

test('reset returns to idle', () => {
  const s = reset(start(createTimer(MODES.pomodoro), 0));
  expect(s.phase).toBe('idle');
  expect(s.running).toBe(false);
  expect(s.completedFocusRounds).toBe(0);
});

test('idle timer shows full focus duration', () => {
  expect(remainingMs(createTimer(MODES.deep), 0)).toBe(50 * MIN);
});
