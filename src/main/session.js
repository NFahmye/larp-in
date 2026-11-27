// Runs a study session: drives the timer, watches for distractions
// during focus, and records each focus round.
import * as T from '../core/timer.js';
import { matchDistraction, createTracker, observe, isBroken } from '../core/distraction.js';

const TICK_MS = 1000;
const CHECK_MS = 3000;

export function createSession({ settings, now, getActiveWindow, onEvent, saveRound }) {
  let cfg = settings;
  let timer = T.createTimer(cfg.modes[cfg.mode]);
  let tracker = createTracker();
  let subject = 'OTHER';
  let checking = false;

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

  async function record(startedAt, endedAt, completed) {
    const round = {
      id: `${startedAt}-${Math.random().toString(36).slice(2, 8)}`,
      subject,
      mode: cfg.mode,
      startedAt,
      endedAt,
      focusMs: Math.max(0, endedAt - startedAt),
      distractedMs: tracker.totalMs,
      completed,
      broken: isBroken(tracker),
    };
    tracker = createTracker();
    try {
      await saveRound(round);
      emit('round-saved', round);
    } catch (e) {
      emit('error', { message: `Could not save round: ${e.message}` });
    }
  }

  async function tick() {
    let r = T.advance(timer, now());
    while (r.finished) {
      timer = r.state;
      if (r.finished.phase === 'focus') await record(r.finished.startedAt, r.finished.endedAt, true);
      emit('phase-end', { finished: r.finished, next: timer.phase });
      r = T.advance(timer, now());
    }
    emit('tick', state());
  }

  async function check() {
    if (checking || timer.phase !== 'focus' || !timer.running) return;
    checking = true;
    let win;
    try { win = await getActiveWindow(); } catch { win = undefined; }
    checking = false;
    if (timer.phase !== 'focus' || !timer.running) return;
    const label = matchDistraction(win, cfg.distractions);
    const wasDistracted = Boolean(tracker.current);
    const res = observe(tracker, label, now());
    tracker = res.tracker;
    if (res.newEpisode) {
      emit('distracted', { label, remainingMs: T.remainingMs(timer, now()), subject });
    } else if (wasDistracted && !label) {
      emit('focus-back', {});
    }
  }

  const tickId = setInterval(() => { tick(); }, TICK_MS);
  const checkId = setInterval(() => { check(); }, CHECK_MS);

  async function endFocusEarly() {
    if (timer.phase === 'focus') await record(timer.phaseStartedAt ?? now(), now(), false);
  }

  return {
    state,
    start(subj) {
      if (timer.phase !== 'idle') return;
      subject = subj || 'OTHER';
      tracker = createTracker();
      timer = T.start(timer, now());
      emit('tick', state());
    },
    pause() { timer = T.pause(timer, now()); emit('tick', state()); },
    resume() { timer = T.resume(timer, now()); emit('tick', state()); },
    async skip() {
      if (timer.phase === 'idle') return;
      const wasFocus = timer.phase === 'focus';
      await endFocusEarly();
      const r = T.advance(T.skip(timer, now()), now());
      timer = r.state;
      if (r.finished) emit('phase-end', { finished: r.finished, next: timer.phase, skipped: true, wasFocus });
      emit('tick', state());
    },
    async reset() {
      await endFocusEarly();
      tracker = createTracker();
      timer = T.reset(timer);
      emit('tick', state());
    },
    async setMode(mode) {
      if (!cfg.modes[mode]) return;
      await endFocusEarly();
      cfg = { ...cfg, mode };
      tracker = createTracker();
      timer = T.createTimer(cfg.modes[mode]);
      emit('tick', state());
    },
    // New settings apply now to distractions; mode lengths apply from the next idle start.
    applySettings(next) {
      cfg = next;
      if (timer.phase === 'idle') timer = T.createTimer(cfg.modes[cfg.mode]);
      emit('tick', state());
    },
    stop() { clearInterval(tickId); clearInterval(checkId); },
  };
}
