const api = window.lockin;
const $ = (id) => document.getElementById(id);
const CIRC = 2 * Math.PI * 54;

let settings;
let subjects = [];
let lastState = null;
let currentTip = null;

const fmt = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const PHASE_NAME = { idle: 'Ready', focus: 'Focus', short: 'Short break', long: 'Long break' };
const subjectName = (code) => subjects.find((s) => s.code === code)?.name ?? code;

// ---------- tabs ----------
function selectTab(name) {
  document.querySelectorAll('nav button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === name)));
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.id !== name; });
  if (name === 'stats') renderStats();
  if (name === 'settings') fillSettings();
  window.dispatchEvent(new CustomEvent('lockin:tab', { detail: name }));
}
document.querySelectorAll('nav button').forEach((b) => {
  b.addEventListener('click', () => selectTab(b.dataset.tab));
});
// Shared with today.js
window.lockinUI = {
  selectTab,
  state: () => lastState,
  settings: () => settings,
};

// ---------- sound (soft two-note chime, no audio files) ----------
function chime() {
  if (!settings?.soundOn) return;
  const ctx = new AudioContext();
  [523.25, 659.25].forEach((freq, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    const t0 = ctx.currentTime + i * 0.22;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.15, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + 1.3);
  });
  setTimeout(() => ctx.close(), 2000);
}

// ---------- focus tab ----------
function applyTheme() {
  document.documentElement.dataset.theme = settings.theme === 'dark' ? 'dark' : 'light';
}

function renderModeButtons(state) {
  const locked = state && state.phase !== 'idle';
  document.querySelectorAll('#mode button').forEach((b) => {
    const m = settings.modes[b.dataset.mode];
    b.textContent = `${b.dataset.mode === 'deep' ? 'Deep' : 'Pomodoro'} ${m.focusMin}/${m.shortMin}`;
    b.setAttribute('aria-pressed', String(b.dataset.mode === settings.mode));
    b.disabled = locked;
  });
  $('subject').disabled = locked;
  if (locked && state.subject && [...$('subject').options].some((o) => o.value === state.subject)) $('subject').value = state.subject;
}

async function showTip(kind) {
  currentTip = await api.getTip(kind, currentTip);
  $('tipText').textContent = currentTip;
}

function render(state) {
  const prevPhase = lastState?.phase;
  lastState = state;
  document.body.dataset.phase = state.phase;

  $('time').textContent = fmt(state.remainingMs);
  $('phaseLabel').textContent = state.running || state.phase === 'idle' ? PHASE_NAME[state.phase] : 'Paused';
  const roundNo = (state.completedFocusRounds % state.roundsBeforeLong) + (state.phase === 'focus' || state.phase === 'idle' ? 1 : 0);
  $('roundLabel').textContent = state.phase === 'idle' || state.phase === 'focus'
    ? `Round ${roundNo} of ${state.roundsBeforeLong}`
    : `${state.completedFocusRounds} round${state.completedFocusRounds === 1 ? '' : 's'} done`;

  const frac = state.durationMs ? state.remainingMs / state.durationMs : 1;
  const p = $('progress');
  p.style.strokeDasharray = `${CIRC}`;
  p.style.strokeDashoffset = `${CIRC * (1 - frac)}`;

  $('mainBtn').textContent = state.phase === 'idle' ? 'Start' : state.running ? 'Pause' : 'Resume';
  $('skipBtn').hidden = state.phase === 'idle';
  $('resetBtn').hidden = state.phase === 'idle';

  const onBreak = state.phase === 'short' || state.phase === 'long';
  $('tip').hidden = !onBreak;
  if (onBreak && prevPhase !== state.phase) showTip(state.phase);

  if ($('banner').dataset.kind === 'distracted' && (!state.distractedLabel || state.phase !== 'focus')) $('banner').hidden = true;
  renderModeButtons(state);
}

$('mainBtn').addEventListener('click', () => {
  const s = lastState;
  if (!s || s.phase === 'idle') api.start($('subject').value);
  else if (s.running) api.pause();
  else api.resume();
});
$('skipBtn').addEventListener('click', () => api.skip());
$('resetBtn').addEventListener('click', () => api.reset());
$('anotherTip').addEventListener('click', () => showTip(lastState?.phase === 'long' ? 'long' : 'short'));
$('miniBtn').addEventListener('click', () => api.toggleMini());

document.querySelectorAll('#mode button').forEach((b) => {
  b.addEventListener('click', async () => {
    if (b.disabled || b.dataset.mode === settings.mode) return;
    settings.mode = b.dataset.mode;
    await api.setMode(settings.mode);
    renderModeButtons(lastState);
  });
});

api.onEvent((type, payload) => {
  if (type === 'tick') render(payload);
  if (type === 'distracted') {
    const b = $('banner');
    b.dataset.kind = 'distracted';
    b.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = `You're in ${payload.label}.`;
    b.append(strong, ` ${fmt(payload.remainingMs)} left on ${subjectName(payload.subject)} — come back when you're ready.`);
    b.hidden = false;
  }
  if (type === 'focus-back') $('banner').hidden = true;
  if (type === 'interrupted') {
    const b = $('banner');
    b.dataset.kind = 'interrupted';
    b.textContent = "Your laptop was asleep, so that round was stopped. Start again when you're ready.";
    b.hidden = false;
    setTimeout(() => { if (lastState?.phase === 'idle') b.hidden = true; }, 15000);
  }
  if (type === 'phase-end' && !payload.skipped) chime();
  if (type === 'round-saved' && !$('stats').hidden) renderStats();
});

// ---------- stats tab ----------
async function renderStats() {
  const { today, week, streak } = await api.getStats();
  $('todayTotal').textContent = Object.values(today).reduce((a, b) => a + b, 0);
  $('streak').textContent = streak;
  const bars = $('weekBars');
  bars.innerHTML = '';
  const entries = Object.entries(week).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    bars.innerHTML = '<div class="empty">No focus rounds yet this week. Your first one will show up here.</div>';
    return;
  }
  const max = entries[0][1] || 1;
  for (const [code, min] of entries) {
    const el = document.createElement('div');
    el.className = 'bar';
    el.innerHTML = '<div class="top"><span></span><span></span></div><div class="track"><div class="fill"></div></div>';
    el.querySelector('.top span').textContent = code === 'OTHER' ? 'Other' : `${code} ${subjectName(code)}`;
    el.querySelectorAll('.top span')[1].textContent = `${min} min`;
    el.querySelector('.fill').style.width = `${(min / max) * 100}%`;
    bars.append(el);
  }
}

// ---------- settings tab ----------
function fillSettings() {
  const f = $('settingsForm');
  for (const mode of ['pomodoro', 'deep']) {
    for (const k of ['focusMin', 'shortMin', 'longMin', 'roundsBeforeLong']) {
      f.elements[`${mode}.${k}`].value = settings.modes[mode][k];
    }
  }
  f.elements.apps.value = settings.distractions.apps.join(', ');
  f.elements.titleKeywords.value = settings.distractions.titleKeywords.join(', ');
  f.elements.classDir.value = settings.classDir;
  f.elements.dark.checked = settings.theme === 'dark';
  f.elements.soundOn.checked = settings.soundOn;
  $('savedMsg').textContent = '';
}

const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= lo ? Math.min(hi, n) : fallback;
};

$('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const next = structuredClone(settings);
  for (const mode of ['pomodoro', 'deep']) {
    for (const k of ['focusMin', 'shortMin', 'longMin', 'roundsBeforeLong']) {
      const input = f.elements[`${mode}.${k}`];
      next.modes[mode][k] = clampInt(input.value, 1, Number(input.max), settings.modes[mode][k]);
    }
  }
  next.distractions = { apps: list(f.elements.apps.value), titleKeywords: list(f.elements.titleKeywords.value) };
  next.classDir = f.elements.classDir.value.trim() || settings.classDir;
  next.theme = f.elements.dark.checked ? 'dark' : 'light';
  next.soundOn = f.elements.soundOn.checked;
  const dirChanged = next.classDir !== settings.classDir;
  settings = await api.saveSettings(next);
  applyTheme();
  fillSettings();
  if (dirChanged) await loadSubjects();
  renderModeButtons(lastState);
  $('savedMsg').textContent = lastState && lastState.phase !== 'idle'
    ? 'Saved. New times apply after you reset or finish this session.'
    : 'Saved.';
});

// ---------- boot ----------
async function loadSubjects() {
  subjects = await api.getSubjects();
  const sel = $('subject');
  const prev = sel.value;
  sel.innerHTML = '';
  for (const s of subjects) {
    const o = document.createElement('option');
    o.value = s.code;
    o.textContent = s.code === 'OTHER' ? 'Other' : `${s.code} — ${s.name}`;
    sel.append(o);
  }
  if (subjects.some((s) => s.code === prev)) sel.value = prev;
}

(async () => {
  settings = await api.getSettings();
  applyTheme();
  await loadSubjects();
  render(await api.getState());
})();
