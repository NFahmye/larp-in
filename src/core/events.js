// Test / exam / assignment dates. Dates are 'YYYY-MM-DD' in local time.
export const KINDS = ['test', 'exam', 'assignment'];

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

export function daysUntil(date, nowMs) {
  const target = parseDate(date);
  const n = new Date(nowMs);
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  // Math.round absorbs DST hour shifts.
  return Math.round((target - today) / 86400000);
}

const byDate = (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title);

export function upcoming(events, nowMs, limit = 3) {
  return events.filter((e) => parseDate(e.date) && daysUntil(e.date, nowMs) >= 0).sort(byDate).slice(0, limit);
}

export function nearestEventFor(subject, events, nowMs) {
  return upcoming(events.filter((e) => e.subject === subject), nowMs, 1)[0] ?? null;
}

export function validateEvent(e) {
  if (!e || typeof e.subject !== 'string' || !e.subject.trim()) return 'Pick a subject.';
  if (typeof e.title !== 'string' || !e.title.trim()) return 'Give it a title, like "Test 3".';
  if (e.title.trim().length > 60) return 'Keep the title under 60 characters.';
  if (!parseDate(e.date)) return 'Pick a valid date.';
  if (!KINDS.includes(e.kind)) return 'Pick a kind: test, exam or assignment.';
  return null;
}
