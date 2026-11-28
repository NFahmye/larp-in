import { test, expect } from 'vitest';
import { DEFAULT_DISTRACTIONS as D, matchDistraction, createTracker, observe, isBroken } from '../src/core/distraction.js';

test('matches Valorant by owner name', () => {
  expect(matchDistraction({ title: 'VALORANT  ', owner: { name: 'VALORANT-Win64-Shipping' } }, D)).toBe('Valorant');
});

test('matches tiktok tab title case-insensitively', () => {
  expect(matchDistraction({ title: 'For You | tiktok - Google Chrome', owner: { name: 'Google Chrome' } }, D)).toBe('TikTok');
});

test('undefined window is not a distraction', () => {
  expect(matchDistraction(undefined, D)).toBe(null);
  expect(matchDistraction({}, D)).toBe(null);
});

test('ordinary window returns null', () => {
  expect(matchDistraction({ title: 'Chapter 3.pdf - Adobe Acrobat', owner: { name: 'Adobe Acrobat' } }, D)).toBe(null);
});

test('one episode warns once', () => {
  let t = createTracker();
  const a = observe(t, 'Valorant', 0); t = a.tracker;
  const b = observe(t, 'Valorant', 3000); t = b.tracker;
  const c = observe(t, 'Valorant', 6000); t = c.tracker;
  expect([a.newEpisode, b.newEpisode, c.newEpisode]).toEqual([true, false, false]);
  expect(t.totalMs).toBe(6000);
});

test('returning then leaving again is a new episode', () => {
  let t = createTracker();
  t = observe(t, 'YouTube', 0).tracker;
  t = observe(t, null, 3000).tracker;
  const r = observe(t, 'YouTube', 6000);
  expect(r.newEpisode).toBe(true);
  expect(r.tracker.totalMs).toBe(3000);
});

test('61s distracted is broken, 60s is not', () => {
  let t = createTracker();
  t = observe(t, 'Steam', 0).tracker;
  t = observe(t, 'Steam', 60000).tracker;
  expect(isBroken(t)).toBe(false);
  t = observe(t, 'Steam', 61000).tracker;
  expect(isBroken(t)).toBe(true);
});

test('gaps longer than maxGapMs are capped', () => {
  let t = createTracker();
  t = observe(t, 'YouTube', 0, 6000).tracker;
  t = observe(t, 'YouTube', 600000, 6000).tracker;
  expect(t.totalMs).toBe(6000);
});
