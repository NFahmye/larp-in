// Pure timer state machine. All times are wall-clock milliseconds,
// so a laptop that sleeps mid-round still shows the right time on wake.

const MIN = 60000;

function durationFor(phase, config) {
  if (phase === 'focus' || phase === 'idle') return config.focusMin * MIN;
  if (phase === 'short') return config.shortMin * MIN;
  return config.longMin * MIN;
}

export function createTimer(config) {
  return {
    phase: 'idle',
    running: false,
    phaseStartedAt: null,
    phaseDurationMs: durationFor('focus', config),
    pausedRemainingMs: null,
    completedFocusRounds: 0,
    config,
  };
}

export function start(state, nowMs) {
  if (state.phase !== 'idle') return state;
  return {
    ...state,
    phase: 'focus',
    running: true,
    phaseStartedAt: nowMs,
    phaseDurationMs: durationFor('focus', state.config),
    pausedRemainingMs: null,
  };
}

export function remainingMs(state, nowMs) {
  if (state.phase === 'idle') return state.phaseDurationMs;
  if (!state.running) return Math.max(0, state.pausedRemainingMs);
  return Math.max(0, state.phaseStartedAt + state.phaseDurationMs - nowMs);
}

export function pause(state, nowMs) {
  if (!state.running || state.phase === 'idle') return state;
  return { ...state, running: false, pausedRemainingMs: remainingMs(state, nowMs) };
}

export function resume(state, nowMs) {
  if (state.running || state.phase === 'idle') return state;
  // Re-anchor so that start + duration - now === pausedRemaining.
  return {
    ...state,
    running: true,
    phaseStartedAt: nowMs - (state.phaseDurationMs - state.pausedRemainingMs),
    pausedRemainingMs: null,
  };
}

export function reset(state) {
  return createTimer(state.config);
}

export function skip(state, nowMs) {
  if (state.phase === 'idle') return state;
  const elapsed = state.running
    ? nowMs - state.phaseStartedAt
    : state.phaseDurationMs - state.pausedRemainingMs;
  return {
    ...state,
    running: true,
    phaseStartedAt: nowMs - elapsed,
    phaseDurationMs: Math.max(0, elapsed),
    pausedRemainingMs: null,
  };
}

export function advance(state, nowMs) {
  if (state.phase === 'idle' || !state.running) return { state, finished: null };
  const endsAt = state.phaseStartedAt + state.phaseDurationMs;
  if (endsAt > nowMs) return { state, finished: null };

  const finished = { phase: state.phase, startedAt: state.phaseStartedAt, endedAt: endsAt };
  let next;
  let completed = state.completedFocusRounds;
  if (state.phase === 'focus') {
    completed += 1;
    next = completed % state.config.roundsBeforeLong === 0 ? 'long' : 'short';
  } else {
    next = 'focus';
  }
  return {
    finished,
    state: {
      ...state,
      phase: next,
      phaseStartedAt: endsAt,
      phaseDurationMs: durationFor(next, state.config),
      completedFocusRounds: completed,
    },
  };
}
