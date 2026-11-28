export const DEFAULT_DISTRACTIONS = {
  apps: ['Valorant', 'Steam', 'Dota 2', 'League of Legends', 'EA FC'],
  titleKeywords: ['YouTube', 'TikTok', 'Instagram', 'Netflix', 'Twitch'],
};

const BROKEN_AFTER_MS = 60000;

function has(haystack, needle) {
  return typeof haystack === 'string' && needle && haystack.toLowerCase().includes(needle.toLowerCase());
}

// Returns the matched label from the list, or null.
export function matchDistraction(win, list) {
  if (!win) return null;
  const owner = win.owner?.name;
  const title = win.title;
  for (const app of list.apps ?? []) {
    if (has(owner, app) || has(title, app)) return app;
  }
  for (const kw of list.titleKeywords ?? []) {
    if (has(title, kw)) return kw;
  }
  return null;
}

export function createTracker() {
  return { current: null, lastAt: null, totalMs: 0 };
}

// maxGapMs caps one interval, so a pause or sleep between checks isn't counted.
export function observe(tracker, label, nowMs, maxGapMs = Infinity) {
  let totalMs = tracker.totalMs;
  // Count the interval if we were distracted at the previous check:
  // the user was away until we noticed they came back.
  if (tracker.current && tracker.lastAt !== null) {
    totalMs += Math.min(maxGapMs, Math.max(0, nowMs - tracker.lastAt));
  }
  const newEpisode = Boolean(label) && !tracker.current;
  return {
    newEpisode,
    tracker: { current: label || null, lastAt: nowMs, totalMs },
  };
}

export function isBroken(tracker) {
  return tracker.totalMs > BROKEN_AFTER_MS;
}
