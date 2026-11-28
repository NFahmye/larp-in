// Scripted end-to-end check. Run: npx electron tests/e2e/smoke-main.js
// Uses a temp data folder, 1-minute rounds and a fake active window,
// clicks through the UI and saves screenshots to tests/e2e/out/.
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });
const LOG = path.join(out, 'log.txt');
fs.writeFileSync(LOG, 'start\n');
const log = (...a) => fs.appendFileSync(LOG, a.join(' ') + '\n');
process.on('uncaughtException', (e) => log('UNCAUGHT', e.stack));

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lockin-e2e-'));
app.setPath('userData', data);
// A small fake class folder so the test never depends on the real OneDrive one.
const classDir = path.join(data, 'CLASS');
for (const rel of [
  'MTCF114 Calculus for Computing I/1 Lecture Notes/Chapter 1.pdf',
  'MTCF114 Calculus for Computing I/1 Lecture Notes/Chapter 2.pdf',
  'MTCF114 Calculus for Computing I/4 Exam Prep/Past Final.pdf',
  'CMPF123 Web Development/1 Lecture Notes/Chapter 1.pdf',
]) {
  const f = path.join(classDir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, 'x');
}
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
  modes: { pomodoro: { focusMin: 2, shortMin: 1, longMin: 1, roundsBeforeLong: 4 } },
  soundOn: false,
  classDir,
}));

const NEUTRAL = { title: 'Notepad', owner: { name: 'Notepad' } };
const CH1 = { title: 'Chapter 1.pdf - Adobe Acrobat', owner: { name: 'Adobe Acrobat' } };
let fake = NEUTRAL;
globalThis.__lockinTestHooks = { getActiveWindow: async () => fake };

import('../../src/main/main.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows();
const mainWin = () => wins().find((w) => w.getTitle() === 'Lock-In');
const miniWin = () => wins().find((w) => w.getTitle() === 'Lock-In mini');
const js = (w, code) => w.webContents.executeJavaScript(code);
async function shot(w, name) {
  const img = await w.webContents.capturePage();
  fs.writeFileSync(path.join(out, `${name}.png`), img.toPNG());
  log('shot', name);
}

const errors = [];
const hidden = (m, id) => js(m, `document.getElementById('${id}').hidden`);
const text = (m, id) => js(m, `document.getElementById('${id}').textContent.trim().replace(/\s+/g, ' ')`);
app.whenReady().then(run);
async function run() {
try {
  await wait(3500);
  const m = mainWin();
  // Keep the person's real mouse out of the test (it would stop the cover countdown).
  await js(m, `for (const t of ['pointermove','pointerdown','mouseenter']) window.addEventListener(t, (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true); true`);
  m.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });

  // --- Today tab ---
  log('today shown first', !(await hidden(m, 'today')), 'focus hidden', await hidden(m, 'focus'));
  log('next up', await text(m, 'nextSubject'), '|', await text(m, 'nextItem'), '|', await text(m, 'nextReason'), '|', await text(m, 'nextStart'));
  await shot(m, '01-today');

  const d = new Date(Date.now() + 2 * 86400000);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  log('save event', JSON.stringify(await js(m, `window.lockin.saveEvent({subject:'MTCF114', title:'Test 3', date:'${iso}', kind:'test'})`)));
  log('bad event', JSON.stringify(await js(m, `window.lockin.saveEvent({subject:'MTCF114', title:'', date:'${iso}', kind:'test'})`)));
  await js(m, `document.querySelector('[data-tab=focus]').click(); document.querySelector('[data-tab=today]').click()`);
  await wait(800);
  log('upcoming', await text(m, 'upcomingList'));
  log('next up after date', await text(m, 'nextSubject'), '|', await text(m, 'nextItem'), '|', await text(m, 'nextReason'));
  await js(m, `document.querySelector('.subject-row').click()`);
  await wait(300);
  await shot(m, '02-today-date');

  // --- Start from suggestion, study Chapter 1 with a short distraction ---
  fake = CH1;
  await js(m, `document.getElementById('nextStart').click()`);
  await wait(1200);
  log('focus tab after start', !(await hidden(m, 'focus')), 'phase', await js(m, `document.body.dataset.phase`), 'subject', await js(m, `document.getElementById('subject').value`));
  await wait(4000);
  fake = { title: 'Twitch - Google Chrome', owner: { name: 'Google Chrome' } };
  await wait(7000);
  log('banner visible', !(await hidden(m, 'banner')), await text(m, 'banner'));
  await shot(m, '03-distracted');
  await js(m, `window.lockin.toggleMini()`);
  await wait(1500);
  await shot(miniWin(), '04-mini-distracted');
  fake = CH1;
  await wait(4000);
  log('banner hidden after return', await hidden(m, 'banner'));

  // round is 2 min; wait for it to end
  await wait(106000);
  log('phase', await js(m, `document.body.dataset.phase`), 'visibility', await js(m, `document.visibilityState`), 'focused', m.isFocused(), 'visible', m.isVisible());
  log('cover visible', !(await hidden(m, 'cover')), 'items', await js(m, `[...document.querySelectorAll('#coverList label')].map(l => (l.querySelector('input').checked ? '[x] ' : '[ ] ') + l.textContent).join(', ')`));
  log('skip visible during countdown', !(await hidden(m, 'coverActions')));
  await shot(m, '05-cover');
  await wait(11000);
  log('cover auto-saved', await hidden(m, 'cover'));

  // --- break tip still works ---
  log('tip', await text(m, 'tipText'));
  const t1 = await text(m, 'tipText');
  await js(m, `document.getElementById('anotherTip').click()`);
  await wait(500);
  log('another tip changed', t1 !== (await text(m, 'tipText')));
  await shot(m, '06-break-tip');

  await js(m, `document.querySelector('[data-tab=today]').click()`);
  await wait(800);
  log('progress', await text(m, 'subjectList'));
  log('start label during break', await text(m, 'nextStart'));
  await shot(m, '07-today-after');

  await js(m, `document.querySelector('[data-tab=stats]').click()`);
  await wait(800);
  log('stats today', await text(m, 'todayTotal'), 'streak', await text(m, 'streak'));
  await shot(m, '08-stats');

  await js(m, `document.querySelector('[data-tab=settings]').click()`);
  await wait(500);
  await js(m, `document.querySelector('[name=dark]').checked = true; document.getElementById('settingsForm').requestSubmit()`);
  await wait(800);
  await js(m, `document.querySelector('[data-tab=today]').click()`);
  await wait(800);
  await shot(m, '09-today-dark');

  const prog = JSON.parse(fs.readFileSync(path.join(data, 'progress.json'), 'utf8'));
  log('progress.json covered', JSON.stringify(Object.entries(prog.items).filter(([, v]) => v.covered).map(([k]) => k)));
  const hist = JSON.parse(fs.readFileSync(path.join(data, 'history.json'), 'utf8'));
  log('history', JSON.stringify(hist.map(({ subject, completed, broken }) => ({ subject, completed, broken }))));
} catch (e) {
  errors.push(String(e?.stack || e));
}
log('renderer errors', JSON.stringify(errors));
app.exit(0);
}
