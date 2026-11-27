import { test, expect } from 'vitest';
import { TIPS, pickTip } from '../src/core/tips.js';

test('short tip comes from short list', () => {
  expect(TIPS.short).toContain(pickTip('short'));
  expect(TIPS.long).toContain(pickTip('long'));
});

test('lists match the design', () => {
  expect(TIPS.short).toHaveLength(6);
  expect(TIPS.long).toHaveLength(5);
  expect(TIPS.short[1]).toBe('20-20-20: look at something 20 feet away for 20 seconds.');
});

test('another tip differs from previous', () => {
  for (let i = 0; i < 50; i++) {
    const prev = TIPS.short[i % TIPS.short.length];
    expect(pickTip('short', prev)).not.toBe(prev);
  }
  // even when rand always picks index 0
  expect(pickTip('short', TIPS.short[0], () => 0)).not.toBe(TIPS.short[0]);
});

test('no tip mentions phone or scroll', () => {
  for (const t of [...TIPS.short, ...TIPS.long]) {
    expect(t).not.toMatch(/phone|scroll|screen|tiktok|instagram|youtube/i);
  }
});
