// All day boundaries are in local time.

function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function addDays(dayStartMs, n) {
  const d = new Date(dayStartMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

export function todayRange(nowMs) {
  const fromMs = startOfDay(nowMs);
  return { fromMs, toMs: addDays(fromMs, 1) };
}

export function weekRange(nowMs) {
  const today = startOfDay(nowMs);
  const sinceMonday = (new Date(today).getDay() + 6) % 7;
  const fromMs = addDays(today, -sinceMonday);
  return { fromMs, toMs: addDays(fromMs, 7) };
}

export function focusMinutesBySubject(rounds, fromMs, toMs) {
  const out = {};
  for (const r of rounds) {
    if (!r.completed || r.startedAt < fromMs || r.startedAt >= toMs) continue;
    out[r.subject] = (out[r.subject] ?? 0) + r.focusMs / 60000;
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  return out;
}

export function currentStreak(rounds, nowMs) {
  const days = new Set(rounds.filter((r) => r.completed).map((r) => startOfDay(r.startedAt)));
  let day = startOfDay(nowMs);
  if (!days.has(day)) day = addDays(day, -1);
  let streak = 0;
  while (days.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}
