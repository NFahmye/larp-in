import { test, expect } from 'vitest';
import { createCooldown } from '../src/core/cooldown.js';

test('allows first, blocks within window, allows after', () => {
  const c = createCooldown(60000);
  expect(c.tryFire(0)).toBe(true);
  expect(c.tryFire(6000)).toBe(false);
  expect(c.tryFire(59999)).toBe(false);
  expect(c.tryFire(60000)).toBe(true);
});
