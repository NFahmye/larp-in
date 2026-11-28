// Allows an action at most once per window (e.g. one distraction toast per minute).
export function createCooldown(windowMs) {
  let last = -Infinity;
  return {
    tryFire(nowMs) {
      if (nowMs - last < windowMs) return false;
      last = nowMs;
      return true;
    },
  };
}
