// Runs a study session: drives the timer, watches for distractions
// during focus, and records each focus round.
import * as T from '../core/timer.js';
import { matchDistraction, createTracker, observe, isBroken } from '../core/distraction.js';
import { matchItem } from '../core/titleMatch.js';

const TICK_MS = 1000;
const CHECK_MS = 3000;
// If a phase ended more than this long ago, the laptop was asleep or the app was
// frozen: stop the session instead of inventing the rounds that "happened".
const OVERDUE_MS = 60000;
// Seen on screen this long in a round -> pre-ticked as covered.
const PRETICK_MS = 60000;
// A file opened this long before pressing Start still counts for the round.
const CARRY_OPEN_MS = 10 * 60000;

export function createSession({ settings, now, getActiveWindow, onEvent, saveRound, getSubjectItems = () => [] }) {
  let cfg = settings;
  let timer = T.createTimer(cfg.modes[cfg.mode]);
  let tracker = createTracker();
  let subject = 'OTHER';
  let checking = false;
  // What this focus round touched: files opened via Lock-In, and ms each file was on screen.
  let roundItems = freshRoundItems();
  let idleOpened = []; // [{ id, at }] opened while no focus round was running

  function freshRoundItems() {
    return { opened: [], matchedMs: new Map(), lastId: null, lastAt: null };
  }

  function pretick() {
    const ids = [...roundItems.opened];
    for (const [id, ms] of roundItems.matchedMs) if (ms >= PRETICK_MS && !ids.includes(id)) ids.push(id);
    return ids;
  }

  const emit = (type, payload) => {
    try { onEvent(type, payload); } catch { /* UI errors never stop the timer */ }
  };

  function state() {
    const t = now();
    return {
      phase: timer.phase,
      running: timer.running,
      remainingMs: T.remainingMs(timer, t),
      durationMs: timer.phaseDurationMs,
      completedFocusRounds: timer.completedFocusRounds,
      roundsBeforeLong: timer.config.roundsBeforeLong,
      subject,
      mode: cfg.mode,
      distractedLabel: tracker.current,
    };
  }

  // Builds the round and resets the tracker synchronously; the save runs after,
  // so callers change the timer before anything can interleave.
  function record(startedAt, endedAt, completed, focusMs = endedAt - startedAt) {
    const round = {
      id: `${startedAt}-${Math.random().toString(36).slice(2, 8)}`,
      subject,
      mode: cfg.mode,
      startedAt,
      endedAt,
      focusMs: Math.max(0, focusMs),
      distractedMs: tracker.totalMs,
      completed,
      broken: isBroken(tracker),
    };
    tracker = createTracker();
    roundItems = freshRoundItems();
    return Promise.resolve()
      .then(() => saveRound(round))
      .then(() => emit('round-saved', round))
      .catch((e) => emit('error', { message: `Could not save round: ${e.message}` }));
  }

  function tick() {
    const t = now();
    const saves = [];
    let r = T.advance(timer, t);
    if (r.finished && t - r.finished.endedAt > OVERDUE_MS) {
      const { phase, startedAt } = r.finished;
      if (phase === 'focus') saves.push(record(startedAt, r.finished.endedAt, false));
      tracker = createTracker();
      timer = T.reset(timer);
      emit('interrupted', { phase });
      emit('tick', state());
      return Promise.all(saves);
    }
    while (r.finished) {
      timer = r.state;
      if (r.finished.phase === 'focus') {
        const ids = pretick();
        saves.push(record(r.finished.startedAt, r.finished.endedAt, true));
        emit('cover-prompt', { subject, endedAt: r.finished.endedAt, pretick: ids });
      }
      emit('phase-end', { finished: r.finished, next: timer.phase });
      r = T.advance(timer, t);
    }
    emit('tick', state());
    return Promise.all(saves);
  }

  async function check() {
    if (checking || timer.phase !== 'focus' || !timer.running) return;
    checking = true;
    let win;
    try { win = await getActiveWindow(); } catch { win = undefined; }
    checking = false;
    if (timer.phase !== 'focus' || !timer.running) return;
    const t = now();
    const itemId = matchItem(win?.title, getSubjectItems(subject));
    if (roundItems.lastId && roundItems.lastAt !== null) {
      const add = Math.min(2 * CHECK_MS, Math.max(0, t - roundItems.lastAt));
      roundItems.matchedMs.set(roundItems.lastId, (roundItems.matchedMs.get(roundItems.lastId) ?? 0) + add);
    }
    roundItems.lastId = itemId;
    roundItems.lastAt = t;
    const label = matchDistraction(win, cfg.distractions);
    const wasDistracted = Boolean(tracker.current);
    const res = observe(tracker, label, now(), 2 * CHECK_MS);
    tracker = res.tracker;
    if (res.newEpisode) {
      emit('distracted', { label, remainingMs: T.remainingMs(timer, now()), subject });
    } else if (wasDistracted && !label) {
      emit('focus-back', {});
    }
  }

  const tickId = setInterval(() => { tick(); }, TICK_MS);
  const checkId = setInterval(() => { check(); }, CHECK_MS);

  // Returns the save promise; the caller changes the timer before awaiting it.
  function endFocusEarly() {
    if (timer.phase !== 'focus') return Promise.resolve();
    const t = now();
    const focusMs = timer.phaseDurationMs - T.remainingMs(timer, t);
    return record(t - focusMs, t, false, focusMs);
  }

  return {
    state,
    start(subj) {
      if (timer.phase !== 'idle') return;
      subject = subj || 'OTHER';
      tracker = createTracker();
      roundItems = freshRoundItems();
      const t = now();
      const mine = new Set(getSubjectItems(subject).map((i) => i.id));
      roundItems.opened = idleOpened.filter((o) => t - o.at <= CARRY_OPEN_MS && mine.has(o.id)).map((o) => o.id);
      idleOpened = [];
      timer = T.start(timer, t);
      emit('tick', state());
    },
    pause() {
      timer = T.pause(timer, now());
      tracker = { ...tracker, lastAt: null };
      roundItems.lastAt = null;
      emit('tick', state());
    },
    resume() {
      timer = T.resume(timer, now());
      tracker = { ...tracker, lastAt: null };
      roundItems.lastAt = null;
      emit('tick', state());
    },
    noteOpened(itemId) {
      if (timer.phase === 'focus') {
        if (!roundItems.opened.includes(itemId)) roundItems.opened.push(itemId);
      } else {
        idleOpened = [...idleOpened.filter((o) => o.id !== itemId), { id: itemId, at: now() }];
      }
    },
    async skip() {
      if (timer.phase === 'idle') return;
      const wasFocus = timer.phase === 'focus';
      const saving = endFocusEarly();
      const r = T.advance(T.skip(timer, now()), now());
      timer = r.state;
      if (r.finished) emit('phase-end', { finished: r.finished, next: timer.phase, skipped: true, wasFocus });
      emit('tick', state());
      await saving;
    },
    async reset() {
      const saving = endFocusEarly();
      tracker = createTracker();
      timer = T.reset(timer);
      emit('tick', state());
      await saving;
    },
    async setMode(mode) {
      if (!cfg.modes[mode]) return;
      const saving = endFocusEarly();
      cfg = { ...cfg, mode };
      tracker = createTracker();
      timer = T.createTimer(cfg.modes[mode]);
      emit('tick', state());
      await saving;
    },
    // New settings apply now to distractions; mode lengths apply from the next idle start.
    applySettings(next) {
      cfg = next;
      if (timer.phase === 'idle') timer = T.createTimer(cfg.modes[cfg.mode]);
      emit('tick', state());
    },
    stop() { clearInterval(tickId); clearInterval(checkId); },
    _tickForTest: () => tick(),
  };
}
