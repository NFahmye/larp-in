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
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
  modes: { pomodoro: { focusMin: 1, shortMin: 1, longMin: 1, roundsBeforeLong: 4 } },
  soundOn: false,
}));

let fake = { title: 'Chapter 3.pdf - Adobe Acrobat', owner: { name: 'Adobe Acrobat' } };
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
app.whenReady().then(run);
async function run() {
try {
  await wait(3000);
  const m = mainWin();
  m.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) errors.push(msg); });
  log('subjects', await js(m, `[...document.querySelectorAll('#subject option')].map(o => o.value).join(',')`));
  await shot(m, '1-idle');

  await js(m, `document.getElementById('subject').value = 'MTCF114'; document.getElementById('mainBtn').click()`);
  await wait(5000);
  fake = { title: 'Twitch - Google Chrome', owner: { name: 'Google Chrome' } };
  await wait(7000);
  log('banner visible', await js(m, `!document.getElementById('banner').hidden`), await js(m, `document.getElementById('banner').textContent`));
  await shot(m, '2-distracted');
  await js(m, `window.lockin.toggleMini()`);
  await wait(1500);
  await shot(miniWin(), '3-mini-distracted');

  fake = { title: 'Chapter 3.pdf - Adobe Acrobat', owner: { name: 'Adobe Acrobat' } };
  await wait(4000);
  log('banner hidden after return', await js(m, `document.getElementById('banner').hidden`));

  await wait(50000); // focus (1 min) ends
  log('phase', await js(m, `document.body.dataset.phase`), 'tip', await js(m, `document.getElementById('tipText').textContent`));
  await shot(m, '4-break-tip');
  const t1 = await js(m, `document.getElementById('tipText').textContent`);
  await js(m, `document.getElementById('anotherTip').click()`);
  await wait(500);
  const t2 = await js(m, `document.getElementById('tipText').textContent`);
  log('another tip changed', t1 !== t2);

  await js(m, `document.querySelector('[data-tab=stats]').click()`);
  await wait(800);
  log('stats today', await js(m, `document.getElementById('todayTotal').textContent`), 'streak', await js(m, `document.getElementById('streak').textContent`));
  await shot(m, '5-stats');

  await js(m, `document.querySelector('[data-tab=settings]').click()`);
  await wait(500);
  await js(m, `document.querySelector('[name=dark]').checked = true; document.getElementById('settingsForm').requestSubmit()`);
  await wait(800);
  await shot(m, '6-settings-dark');
  await js(m, `document.querySelector('[data-tab=focus]').click()`);
  await wait(500);
  await shot(m, '7-focus-dark-break');

  const hist = JSON.parse(fs.readFileSync(path.join(data, 'history.json'), 'utf8'));
  log('history', JSON.stringify(hist.map(({ subject, completed, broken, distractedMs }) => ({ subject, completed, broken, distractedMs }))));
} catch (e) {
  errors.push(String(e?.stack || e));
}
log('renderer errors', JSON.stringify(errors));
app.exit(0);
}
