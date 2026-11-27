const api = window.lockin;
const $ = (id) => document.getElementById(id);
const NAME = { idle: 'Ready', focus: 'Focus', short: 'Break', long: 'Long break' };

const fmt = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function render(state) {
  document.body.dataset.phase = state.phase;
  document.body.classList.toggle('distracted', Boolean(state.distractedLabel) && state.phase === 'focus');
  $('t').textContent = fmt(state.remainingMs);
  const label = state.running || state.phase === 'idle' ? NAME[state.phase] : 'Paused';
  $('s').textContent = state.phase === 'idle' ? label : `${label} · ${state.subject === 'OTHER' ? 'Other' : state.subject}`;
}

api.onEvent((type, payload) => { if (type === 'tick') render(payload); });
$('t').addEventListener('dblclick', () => api.showMain());

(async () => {
  const settings = await api.getSettings();
  document.documentElement.dataset.theme = settings.theme === 'dark' ? 'dark' : 'light';
  render(await api.getState());
})();
