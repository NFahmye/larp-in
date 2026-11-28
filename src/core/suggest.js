// "What should I study next?" — ranks subjects and picks one item in each.
import { daysUntil, nearestEventFor } from './events.js';

const DAY = 86400000;
const SUBJECT_DONE = 'All chapters covered. Revise, or pick another subject.';
const CAUGHT_UP = "You're all caught up. Revise anything, or take the day.";

function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

const entry = (progress, id) => progress?.items?.[id] ?? {};

export function progressBySubject(items, progress) {
  const out = {};
  for (const it of items) {
    if (it.kind !== 'lecture' || it.subject === 'OTHER') continue;
    const p = (out[it.subject] ??= { covered: 0, total: 0 });
    p.total += 1;
    if (entry(progress, it.id).covered) p.covered += 1;
  }
  return out;
}

function lastStudied(rounds, subject) {
  let last = null;
  for (const r of rounds) {
    if (r.completed && r.subject === subject && (last === null || r.startedAt > last)) last = r.startedAt;
  }
  return last;
}

function eventReason(ev, d) {
  if (d === 0) return `${ev.title} is today`;
  if (d === 1) return `${ev.title} is tomorrow`;
  return `${ev.title} in ${d} days`;
}

export function suggest({ items, progress, events, rounds, nowMs }) {
  const subjects = [...new Set(items.map((i) => i.subject))].filter((s) => s !== 'OTHER');
  const today = startOfDay(nowMs);
  const work = [];
  const caughtUp = [];

  for (const subject of subjects) {
    const mine = items.filter((i) => i.subject === subject);
    const lectures = mine.filter((i) => i.kind === 'lecture');
    const uncovered = lectures.filter((i) => !entry(progress, i.id).covered);

    const last = lastStudied(rounds, subject);
    const neglectDays = last === null ? null : Math.round((today - startOfDay(last)) / DAY);
    const neglect = neglectDays === null ? 14 : Math.min(14, neglectDays);

    const ev = nearestEventFor(subject, events, nowMs);
    const d = ev ? daysUntil(ev.date, nowMs) : null;
    const urgency = d !== null && d <= 14 ? (15 - d) * 2 : 0;
    const remaining = lectures.length ? (uncovered.length / lectures.length) * 5 : 0;
    const score = urgency + neglect + remaining;

    let pick = null;
    if (d !== null && d <= 7 && uncovered.length === 0) {
      const prep = mine.find((i) => {
        if (i.kind !== 'prep') return false;
        const opened = entry(progress, i.id).lastOpenedAt;
        return !opened || nowMs - opened > 7 * DAY;
      });
      if (prep) pick = { itemId: prep.id, kind: 'prep' };
    } else if (uncovered.length) {
      pick = { itemId: uncovered[0].id, kind: 'lecture' };
    }

    if (!pick) {
      caughtUp.push({ subject, itemId: null, kind: 'caught-up', reason: CAUGHT_UP, score, last });
      continue;
    }

    // Name the biggest reason; ties prefer urgency, then neglect.
    let reason;
    if (urgency > 0 && urgency >= neglect && urgency >= remaining) reason = eventReason(ev, d);
    else if (neglect >= remaining) reason = neglectDays === null ? 'Not started yet' : `Not studied for ${neglectDays} day${neglectDays === 1 ? "" : "s"}`;
    else reason = `${uncovered.length} of ${lectures.length} chapters left`;

    work.push({ subject, ...pick, reason, score });
  }

  work.sort((a, b) => b.score - a.score || a.subject.localeCompare(b.subject));
  caughtUp.sort((a, b) => (a.last ?? -Infinity) - (b.last ?? -Infinity) || a.subject.localeCompare(b.subject));
  // With other subjects still to do, a finished subject gets its own wording.
  const done = caughtUp.map(({ last, ...s }) => (work.length ? { ...s, reason: SUBJECT_DONE } : s));
  return [...work, ...done];
}
