import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSession } from '../src/main/session.js';
import { DEFAULT_SETTINGS } from '../src/core/settings.js';

const MIN = 60000;
let win;
let events;
let saved;

function make(over = {}) {
  events = [];
  saved = [];
  return createSession({
    settings: { ...DEFAULT_SETTINGS, modes: { ...DEFAULT_SETTINGS.modes, pomodoro: { focusMin: 2, shortMin: 1, longMin: 3, roundsBeforeLong: 4 } } },
    now: () => Date.now(),
    getActiveWindow: async () => win,
    onEvent: (type, payload) => events.push({ type, payload }),
    saveRound: async (r) => { saved.push(r); },
    ...over,
  });
}

const ofType = (t) => events.filter((e) => e.type === t);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 28, 10, 0));
  win = { title: 'Chapter 3.pdf', owner: { name: 'Adobe Acrobat' } };
});
afterEach(() => vi.useRealTimers());

test('emits distracted once per episode', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(3000);
  win = { title: 'VALORANT', owner: { name: 'VALORANT-Win64-Shipping' } };
  await vi.advanceTimersByTimeAsync(12000);
  const d = ofType('distracted');
  expect(d).toHaveLength(1);
  expect(d[0].payload.label).toBe('Valorant');
  expect(d[0].payload.subject).toBe('MTCF114');
  win = { title: 'Chapter 3.pdf', owner: { name: 'Adobe Acrobat' } };
  await vi.advanceTimersByTimeAsync(3000);
  expect(ofType('focus-back')).toHaveLength(1);
  s.stop();
});

test('no distraction checks during break', async () => {
  const getActiveWindow = vi.fn(async () => win);
  const s = make({ getActiveWindow });
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000);
  expect(s.state().phase).toBe('short');
  getActiveWindow.mockClear();
  await vi.advanceTimersByTimeAsync(30000);
  expect(getActiveWindow).not.toHaveBeenCalled();
  s.stop();
});

test('saves completed round with broken=true after 61s distracted', async () => {
  const s = make();
  s.start('PHYF154');
  win = { title: 'Twitch - Google Chrome', owner: { name: 'Google Chrome' } };
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ subject: 'PHYF154', mode: 'pomodoro', completed: true, broken: true, focusMs: 2 * MIN });
  expect(saved[0].distractedMs).toBeGreaterThan(60000);
  expect(ofType('round-saved')).toHaveLength(1);
  expect(ofType('phase-end')[0].payload.finished.phase).toBe('focus');
  s.stop();
});

test('clean round is not broken and tracker resets for next round', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000);
  expect(saved[0]).toMatchObject({ completed: true, broken: false, distractedMs: 0 });
  s.stop();
});

test('getActiveWindow throwing is ignored', async () => {
  const s = make({ getActiveWindow: async () => { throw new Error('denied'); } });
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(10000);
  expect(ofType('distracted')).toHaveLength(0);
  expect(s.state().phase).toBe('focus');
  s.stop();
});

test('skip during focus saves an incomplete round', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(30000);
  await s.skip();
  expect(saved).toHaveLength(1);
  expect(saved[0].completed).toBe(false);
  expect(s.state().phase).toBe('short');
  s.stop();
});

test('reset during focus saves an incomplete round and goes idle', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(30000);
  await s.reset();
  expect(saved[0].completed).toBe(false);
  expect(s.state().phase).toBe('idle');
  s.stop();
});

test('pause stops the clock', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(30000);
  s.pause();
  await vi.advanceTimersByTimeAsync(5 * MIN);
  expect(s.state().remainingMs).toBe(90000);
  expect(saved).toHaveLength(0);
  s.stop();
});

test('long sleep does not record phantom rounds', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(30000);
  s.stop();
  // simulate lid closed for 2 hours: clock jumps, no timers ran
  vi.setSystemTime(Date.now() + 2 * 60 * MIN);
  const s2 = s; // same session object; restart its loop by calling tick via a new interval
  await s2._tickForTest();
  await vi.advanceTimersByTimeAsync(0);
  expect(saved.filter((r) => r.completed)).toHaveLength(0);
  expect(saved).toHaveLength(1);
  expect(saved[0].completed).toBe(false);
  expect(s.state().phase).toBe('idle');
  expect(ofType('phase-end')).toHaveLength(0);
  expect(ofType('interrupted')).toHaveLength(1);
});

test('round ending on time while awake still records normally', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(2 * MIN + 2000);
  expect(saved.filter((r) => r.completed)).toHaveLength(1);
  expect(ofType('interrupted')).toHaveLength(0);
  s.stop();
});

test('double skip records once and only skips focus', async () => {
  const s = make();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(30000);
  const a = s.skip();
  const b = s.skip();
  await Promise.all([a, b]);
  await vi.advanceTimersByTimeAsync(0);
  expect(saved).toHaveLength(1);
  // second click skipped the break -> focus again, but only one focus record
  expect(saved[0].completed).toBe(false);
});

test('skip while save is pending does not double-record via tick', async () => {
  let release;
  const slow = new Promise((r) => { release = r; });
  const s = make({ saveRound: async (r) => { await slow; saved.push(r); } });
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(2 * MIN - 500);
  const p = s.skip();
  await vi.advanceTimersByTimeAsync(3000);
  release();
  await p;
  await vi.advanceTimersByTimeAsync(0);
  expect(saved).toHaveLength(1);
  s.stop();
});

test('pause while distracted does not count paused time', async () => {
  const s = make({ settings: { ...DEFAULT_SETTINGS, modes: { ...DEFAULT_SETTINGS.modes, pomodoro: { focusMin: 30, shortMin: 1, longMin: 3, roundsBeforeLong: 4 } } } });
  s.start('MTCF114');
  win = { title: 'YouTube - Chrome', owner: { name: 'Google Chrome' } };
  await vi.advanceTimersByTimeAsync(6000);
  s.pause();
  await vi.advanceTimersByTimeAsync(10 * MIN);
  s.resume();
  await vi.advanceTimersByTimeAsync(3000);
  await s.reset();
  await vi.advanceTimersByTimeAsync(0);
  expect(saved[0].distractedMs).toBeLessThan(20000);
  expect(saved[0].broken).toBe(false);
  s.stop();
});

const ch = (n) => ({ id: `MTCF114 C/1 Lecture Notes/Chapter ${n}.pdf`, subject: 'MTCF114', kind: 'lecture', fileName: `Chapter ${n}.pdf`, path: '', autoName: `Chapter ${n}` });
const withItems = () => { win = { title: 'Notepad', owner: { name: 'Notepad' } }; return make({ getSubjectItems: (s) => (s === 'MTCF114' ? [ch(3), ch(4)] : []) }); };

test('cover prompt after completed round pre-ticks opened item', async () => {
  const s = withItems();
  s.start('MTCF114');
  s.noteOpened(ch(4).id);
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000);
  const c = ofType('cover-prompt');
  expect(c).toHaveLength(1);
  expect(c[0].payload).toMatchObject({ subject: 'MTCF114', pretick: [ch(4).id] });
  s.stop();
});

test('window match for 60s pre-ticks item', async () => {
  const s = withItems();
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(30000);
  win = { title: 'Chapter 3.pdf - Adobe Acrobat', owner: { name: 'Adobe Acrobat' } };
  await vi.advanceTimersByTimeAsync(66000);
  win = { title: 'Notepad', owner: { name: 'Notepad' } };
  await vi.advanceTimersByTimeAsync(2 * MIN - 96000 + 1000);
  expect(ofType('cover-prompt')[0].payload.pretick).toEqual([ch(3).id]);
  s.stop();
});

test('30s match does not pre-tick', async () => {
  const s = withItems();
  s.start('MTCF114');
  win = { title: 'Chapter 3.pdf - Adobe Acrobat', owner: { name: 'Adobe Acrobat' } };
  await vi.advanceTimersByTimeAsync(30000);
  win = { title: 'Notepad', owner: { name: 'Notepad' } };
  await vi.advanceTimersByTimeAsync(2 * MIN);
  expect(ofType('cover-prompt')[0].payload.pretick).toEqual([]);
  s.stop();
});

test('no cover prompt on skip', async () => {
  const s = withItems();
  s.start('MTCF114');
  s.noteOpened(ch(3).id);
  await vi.advanceTimersByTimeAsync(10000);
  await s.skip();
  expect(ofType('cover-prompt')).toHaveLength(0);
  s.stop();
});

test('per-round state cleared between rounds', async () => {
  const s = withItems();
  s.start('MTCF114');
  s.noteOpened(ch(3).id);
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000); // focus done
  await vi.advanceTimersByTimeAsync(1 * MIN); // break done -> focus 2
  await vi.advanceTimersByTimeAsync(2 * MIN); // focus 2 done
  const c = ofType('cover-prompt');
  expect(c).toHaveLength(2);
  expect(c[1].payload.pretick).toEqual([]);
  s.stop();
});


test('file opened just before Start is pre-ticked', async () => {
  const s = withItems();
  s.noteOpened(ch(3).id); // idle: opened from the suggestion card first
  await vi.advanceTimersByTimeAsync(20000);
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000);
  expect(ofType('cover-prompt')[0].payload.pretick).toEqual([ch(3).id]);
  s.stop();
});

test('stale or other-subject idle opens are not carried', async () => {
  const s = withItems();
  s.noteOpened(ch(3).id);
  await vi.advanceTimersByTimeAsync(11 * MIN);
  s.noteOpened('CMPF123/x/Chapter 1.pdf');
  s.start('MTCF114');
  await vi.advanceTimersByTimeAsync(2 * MIN + 1000);
  expect(ofType('cover-prompt')[0].payload.pretick).toEqual([]);
  s.stop();
});
