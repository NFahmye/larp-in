// Today tab: "Next up" suggestion, upcoming dates, progress checklist,
// and the "What did you cover?" card after each completed focus round.
const api = window.lockin;
const ui = window.lockinUI;
const $ = (id) => document.getElementById(id);

const AUTO_SAVE_MS = 10000;
const DAY = 86400000;

let data = null;
let sugIndex = 0;
let focusMin = 25;
const expanded = new Set();

// ---------- helpers ----------
function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) n.append(c);
  return n;
}

function daysUntil(date) {
  const [y, m, d] = date.split('-').map(Number);
  const n = new Date();
  return Math.round((new Date(y, m - 1, d) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / DAY);
}
function when(date) {
  const d = daysUntil(date);
  return d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
}
const subjectLabel = (code) => {
  const s = data?.subjects.find((x) => x.code === code);
  return s && s.name !== s.code ? `${s.code} · ${s.name}` : code;
};
const itemById = (id) => data?.items.find((i) => i.id === id);
const isIdle = () => (ui.state()?.phase ?? 'idle') === 'idle';

// ---------- load + render ----------
async function refresh() {
  try {
    const s = ui.settings() ?? (await api.getSettings());
    focusMin = s.modes[s.mode].focusMin;
  } catch { /* keep last */ }
  data = await api.getToday();
  render();
}

function render() {
  if (!data) return;
  const empty = !data.classDirOk || data.items.length === 0;
  const emptyBox = $('todayEmpty');
  emptyBox.hidden = !empty;
  if (empty) {
    emptyBox.innerHTML = '';
    emptyBox.append(
      data.classDirOk
        ? `No lecture notes found in ${data.classDir}. Lock-In looks for folders named "Lecture Notes" or "Nota Kuliah" inside each subject. `
        : `Can't find your class folder at ${data.classDir}. `,
      el('button', { class: 'link', onclick: () => ui.selectTab('settings') }, 'Check it in Settings.'),
    );
  }
  renderNext();
  renderDates();
  renderSubjects();
}

function renderNext() {
  const card = $('nextCard');
  const list = data.suggestions;
  card.hidden = list.length === 0;
  if (!list.length) return;
  const s = list[sugIndex % list.length];
  $('nextSubject').textContent = subjectLabel(s.subject);
  const item = s.itemId ? itemById(s.itemId) : null;
  $('nextItem').textContent = item ? (s.kind === 'prep' ? `Exam prep · ${item.name}` : item.name) : '';
  $('nextItem').hidden = !item;
  $('nextReason').textContent = s.reason;
  $('nextOpen').hidden = !item;
  $('nextOther').hidden = list.length < 2;
  updateStartLabel();
}

function updateStartLabel() {
  $('nextStart').textContent = isIdle() ? `Start ${focusMin} min` : 'Go to timer';
}

function renderDates() {
  const up = $('upcomingList');
  up.innerHTML = '';
  if (!data.upcoming.length) up.append(el('li', { class: 'muted' }, 'No dates yet. Add your next test or exam.'));
  for (const e of data.upcoming) {
    up.append(el('li', {}, el('span', { class: 'date-what' }, `${e.subject} · ${e.title}`), el('span', { class: 'date-when' }, when(e.date))));
  }
  const future = data.events.filter((e) => daysUntil(e.date) >= 0);
  $('allDates').hidden = future.length === 0;
  const all = $('allDatesList');
  all.innerHTML = '';
  for (const e of future) {
    all.append(el('li', {},
      el('span', {}, `${e.date} · ${e.subject} · ${e.title} (${e.kind})`),
      el('button', { class: 'link danger', title: 'Delete', 'aria-label': `Delete ${e.title}`, onclick: async () => { await api.deleteEvent(e.id); refresh(); } }, '✕'),
    ));
  }
}

function renderSubjects() {
  const box = $('subjectList');
  box.innerHTML = '';
  for (const s of data.subjects) {
    const mine = data.items.filter((i) => i.subject === s.code);
    if (!mine.length) continue;
    const p = data.progress[s.code] ?? { covered: 0, total: 0 };
    const open = expanded.has(s.code);
    const row = el('button', {
      class: 'subject-row', 'aria-expanded': String(open),
      onclick: () => { open ? expanded.delete(s.code) : expanded.add(s.code); renderSubjects(); },
    },
    el('span', { class: 'subject-name' }, subjectLabel(s.code)),
    el('span', { class: 'subject-count' }, p.total ? `${p.covered}/${p.total}` : ''),
    el('span', { class: 'track' }, el('span', { class: 'fill' })));
    // CSP blocks inline style attributes; setting the property is allowed.
    row.querySelector('.fill').style.width = `${p.total ? (p.covered / p.total) * 100 : 0}%`;
    box.append(row);
    if (!open) continue;
    const list = el('div', { class: 'checklist' });
    const lectures = mine.filter((i) => i.kind === 'lecture');
    const prep = mine.filter((i) => i.kind === 'prep');
    for (const it of lectures) list.append(itemRow(it, true));
    if (prep.length) {
      list.append(el('div', { class: 'sub-head' }, 'Exam prep'));
      for (const it of prep) list.append(itemRow(it, false));
    }
    box.append(list);
  }
}

function itemRow(it, checkable) {
  const nameSpan = el('span', { class: 'item-name', title: it.fileName }, it.name);
  const row = el('div', { class: `item${it.covered ? ' done' : ''}` });
  if (checkable) {
    row.append(el('input', {
      type: 'checkbox', checked: it.covered, 'aria-label': `Covered: ${it.name}`,
      onchange: async (e) => { await api.setCovered([it.id], e.target.checked); refresh(); },
    }));
  } else {
    row.append(el('span', { class: 'bullet' }, '•'));
  }
  row.append(nameSpan,
    el('button', { class: 'link', onclick: () => openFile(it.id) }, 'Open'),
    el('button', { class: 'link', onclick: () => startRename(row, nameSpan, it) }, 'Rename'));
  return row;
}

function startRename(row, span, it) {
  const input = el('input', { type: 'text', value: it.name, maxlength: '80', class: 'rename', 'aria-label': 'New name' });
  span.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    if (save) await api.renameItem(it.id, input.value.trim() === it.autoName ? '' : input.value);
    refresh();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
}

async function openFile(id) {
  const err = await api.openItem(id);
  if (err) {
    $('nextReason').textContent = `Couldn't open the file: ${err}`;
    return;
  }
  refresh();
}

// ---------- next-up buttons ----------
$('nextStart').addEventListener('click', async () => {
  const s = data?.suggestions[sugIndex % data.suggestions.length];
  if (s && isIdle()) await api.startSubject(s.subject);
  ui.selectTab('focus');
});
$('nextOpen').addEventListener('click', () => {
  const s = data?.suggestions[sugIndex % data.suggestions.length];
  if (s?.itemId) openFile(s.itemId);
});
$('nextOther').addEventListener('click', () => {
  sugIndex += 1;
  renderNext();
});

// ---------- dates form ----------
$('addDateBtn').addEventListener('click', () => {
  const f = $('dateForm');
  const sel = f.elements.subject;
  sel.innerHTML = '';
  for (const s of data?.subjects ?? []) sel.append(el('option', { value: s.code }, subjectLabel(s.code)));
  const d = new Date(Date.now() + 7 * DAY);
  f.elements.date.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  f.elements.title.value = '';
  $('dateError').textContent = '';
  f.hidden = false;
  f.elements.title.focus();
});
$('dateCancel').addEventListener('click', () => { $('dateForm').hidden = true; });
$('dateForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const res = await api.saveEvent({
    subject: f.elements.subject.value, title: f.elements.title.value, date: f.elements.date.value, kind: f.elements.kind.value,
  });
  if (res.error) {
    $('dateError').textContent = res.error;
    return;
  }
  f.hidden = true;
  refresh();
});

// ---------- cover card ----------
let cover = null; // { subject, ids: string[], timer, startedAt, stopped }
let pendingPrompt = null;

// Interaction pauses the 10 s auto-save; the card then saves itself after
// 30 s without further interaction, so a stray mouse pass never strands it.
const IDLE_SAVE_MS = 30000;
function stopCountdown() {
  if (!cover) return;
  if (!cover.stopped) {
    cover.stopped = true;
    clearInterval(cover.timer);
    $('coverFill').style.width = '0%';
  }
  clearTimeout(cover.idle);
  cover.idle = setTimeout(() => saveCover(), IDLE_SAVE_MS);
}

async function saveCover() {
  if (!cover) return;
  const c = cover;
  cover = null;
  clearInterval(c.timer);
  clearTimeout(c.idle);
  $('cover').hidden = true;
  const ticked = [...$('coverList').querySelectorAll('input:checked')].map((i) => i.value);
  if (ticked.length) await api.setCovered(ticked, true);
  refresh();
}

function closeCover() {
  if (!cover) return;
  clearInterval(cover.timer);
  clearTimeout(cover.idle);
  cover = null;
  $('cover').hidden = true;
}

async function showCover(prompt) {
  if (cover) await saveCover();
  await refresh();
  const mine = data.items.filter((i) => i.subject === prompt.subject);
  const ev = data.events
    .filter((e) => e.subject === prompt.subject && daysUntil(e.date) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const withPrep = ev && daysUntil(ev.date) <= 14;
  const candidates = mine.filter((i) =>
    (i.kind === 'lecture' || (withPrep && i.kind === 'prep')) && (!i.covered || prompt.pretick.includes(i.id)));
  const pre = new Set(prompt.pretick);
  candidates.sort((a, b) => Number(pre.has(b.id)) - Number(pre.has(a.id)));
  if (!candidates.length) return; // nothing left to tick in this subject

  const list = $('coverList');
  list.innerHTML = '';
  for (const it of candidates) {
    list.append(el('label', { class: 'cover-item' },
      el('input', { type: 'checkbox', value: it.id, checked: pre.has(it.id) }),
      el('span', {}, it.kind === 'prep' ? `Exam prep · ${it.name}` : it.name)));
  }
  $('cover').hidden = false; // Save/Skip always shown: one tap either way
  const startedAt = Date.now();
  if (cover) { clearInterval(cover.timer); clearTimeout(cover.idle); }
  cover = { subject: prompt.subject, startedAt, stopped: false, timer: null, idle: null };
  cover.timer = setInterval(() => {
    const left = Math.max(0, AUTO_SAVE_MS - (Date.now() - startedAt));
    $('coverFill').style.width = `${(left / AUTO_SAVE_MS) * 100}%`;
    if (left === 0) saveCover();
  }, 100);
}

$('cover').addEventListener('pointermove', stopCountdown); // real movement only: a resting cursor doesn't stop it
$('cover').addEventListener('pointerdown', stopCountdown);
$('cover').addEventListener('change', stopCountdown);
$('coverSave').addEventListener('click', () => saveCover());
$('coverSkip').addEventListener('click', () => closeCover());

function flushPending() {
  if (pendingPrompt && document.visibilityState === 'visible') {
    const p = pendingPrompt;
    pendingPrompt = null;
    showCover(p);
  }
}
document.addEventListener('visibilitychange', flushPending);
window.addEventListener('focus', flushPending);

// ---------- events ----------
let lastPhase = null;
api.onEvent((type, payload) => {
  if (type === 'tick' && payload.phase !== lastPhase) {
    lastPhase = payload.phase;
    updateStartLabel();
  }
  if (type === 'cover-prompt') {
    if (document.visibilityState === 'visible') showCover(payload);
    else {
      // Window hidden: an older pending card auto-saves its pre-ticks first,
      // just as an open card would, then the newest one waits to be shown.
      if (pendingPrompt?.pretick.length) api.setCovered(pendingPrompt.pretick, true);
      pendingPrompt = payload;
    }
  }
  if (type === 'round-saved' && !$('today').hidden && !cover) refresh();
});

window.addEventListener('lockin:tab', (e) => { if (e.detail === 'today') refresh(); });

refresh();
