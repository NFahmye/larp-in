import { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSession } from './session.js';
import { loadSettings, saveSettings } from '../core/settings.js';
import { listSubjects } from '../core/subjects.js';
import { loadHistory, appendRound } from '../core/history.js';
import { focusMinutesBySubject, todayRange, weekRange, currentStreak } from '../core/stats.js';
import { pickTip } from '../core/tips.js';
import { createCooldown } from '../core/cooldown.js';
import { createOrganiser } from './organiser.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const renderer = (f) => path.join(here, '..', 'renderer', f);
const APP_ICON = path.join(here, '..', '..', 'build', 'icon.png');

const COLORS = { focus: '#6B8FB3', break: '#8FAE9A', warn: '#D98E7A', idle: '#9AA3AD' };

// Small round tray icon drawn in code (BGRA bitmap), so no image files are needed.
function dotIcon(hex) {
  const size = 32;
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  const buf = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      const a = Math.max(0, Math.min(1, 13.5 - d));
      const i = (y * size + x) * 4;
      buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = Math.round(a * 255);
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 });
}

const fmt = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

let mainWin, miniWin, tray, session, settings;
let quitting = false;
let organiser;
const files = {};
const icons = {};
const distractToast = createCooldown(60000); // at most one distraction toast per minute

async function realActiveWindow() {
  const { activeWindow } = await import('get-windows');
  return activeWindow();
}

function send(type, payload) {
  for (const w of [mainWin, miniWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('lockin:event', { type, payload });
  }
}

function notify(title, body) {
  if (Notification.isSupported()) new Notification({ title, body, silent: true }).show();
}

function setTray(state) {
  if (!tray) return;
  let key = 'idle';
  if (state.distractedLabel) key = 'warn';
  else if (state.phase === 'focus') key = 'focus';
  else if (state.phase === 'short' || state.phase === 'long') key = 'break';
  tray.setImage(icons[key]);
  const label = state.phase === 'idle' ? 'Lock-In — ready' : `Lock-In — ${state.phase} ${fmt(state.remainingMs)}`;
  tray.setToolTip(label);
}

function onEvent(type, payload) {
  send(type, payload);
  if (type === 'tick') setTray(payload);
  if (type === 'distracted') {
    setTray(session.state());
    if (distractToast.tryFire(Date.now())) notify('Lock-In', `You're in ${payload.label} — ${fmt(payload.remainingMs)} left on ${payload.subject}`);
  }
  if (type === 'focus-back') setTray(session.state());
  if (type === 'interrupted') notify('Session stopped', 'Your laptop was asleep, so that round was stopped. Start again when you’re ready.');
  if (type === 'phase-end' && !payload.skipped) {
    if (payload.next === 'focus') notify('Break over', 'Ready for the next focus round.');
    else notify(payload.next === 'long' ? 'Long break' : 'Break time', 'Stand up and look away from the screen.');
  }
}

async function getStats() {
  const rounds = await loadHistory(files.history);
  const now = Date.now();
  const t = todayRange(now), w = weekRange(now);
  return {
    today: focusMinutesBySubject(rounds, t.fromMs, t.toMs),
    week: focusMinutesBySubject(rounds, w.fromMs, w.toMs),
    streak: currentStreak(rounds, now),
  };
}

function createMain() {
  mainWin = new BrowserWindow({
    width: 420, height: 720, minWidth: 380, minHeight: 600,
    title: 'Lock-In', icon: APP_ICON, backgroundColor: '#F4F2EE', autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  mainWin.loadFile(renderer('index.html'));
  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); mainWin.hide(); }
  });
}

function createMini() {
  const { workArea } = screen.getPrimaryDisplay();
  miniWin = new BrowserWindow({
    width: 220, height: 90, x: workArea.x + workArea.width - 240, y: workArea.y + 20,
    frame: false, alwaysOnTop: true, resizable: false, skipTaskbar: true, show: false,
    backgroundColor: '#F4F2EE',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  miniWin.loadFile(renderer('mini.html'));
  miniWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); miniWin.hide(); }
  });
}

function toggleMini() {
  if (miniWin.isVisible()) miniWin.hide();
  else miniWin.showInactive();
}

function showMain() {
  mainWin.show();
  mainWin.focus();
}

function registerIpc() {
  ipcMain.handle('lockin:getSubjects', () => listSubjects(settings.classDir));
  ipcMain.handle('lockin:getSettings', () => settings);
  ipcMain.handle('lockin:saveSettings', async (_e, next) => {
    settings = next;
    await saveSettings(files.settings, settings);
    session.applySettings(settings);
    await organiser.rescan();
    return settings;
  });
  ipcMain.handle('lockin:getStats', () => getStats());
  ipcMain.handle('lockin:getTip', (_e, kind, previous) => pickTip(kind, previous));
  ipcMain.handle('lockin:getState', () => session.state());
  ipcMain.handle('lockin:start', (_e, subject) => session.start(subject));
  ipcMain.handle('lockin:pause', () => session.pause());
  ipcMain.handle('lockin:resume', () => session.resume());
  ipcMain.handle('lockin:skip', () => session.skip());
  ipcMain.handle('lockin:reset', () => session.reset());
  ipcMain.handle('lockin:setMode', async (_e, mode) => {
    await session.setMode(mode);
    settings = { ...settings, mode };
    await saveSettings(files.settings, settings);
  });
  ipcMain.handle('lockin:toggleMini', () => toggleMini());
  ipcMain.handle('lockin:showMain', () => showMain());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showMain());
  app.setAppUserModelId('com.naqib.lockin');

  app.whenReady().then(async () => {
    const data = app.getPath('userData');
    files.settings = path.join(data, 'settings.json');
    files.history = path.join(data, 'history.json');
    settings = await loadSettings(files.settings);

    for (const [k, v] of Object.entries(COLORS)) icons[k] = dotIcon(v);

    organiser = createOrganiser({
      dataDir: data,
      historyFile: files.history,
      getSettings: () => settings,
      getSession: () => session,
    });
    organiser.rescan().catch(() => {});

    session = createSession({
      settings,
      now: () => Date.now(),
      getActiveWindow: globalThis.__lockinTestHooks?.getActiveWindow ?? realActiveWindow,
      onEvent,
      saveRound: (r) => appendRound(files.history, r),
      getSubjectItems: (code) => organiser.getSubjectItems(code),
    });

    registerIpc();
    organiser.registerIpc();
    createMain();
    createMini();

    tray = new Tray(icons.idle);
    tray.setToolTip('Lock-In');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Show Lock-In', click: showMain },
      { label: 'Mini timer', click: toggleMini },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit(); } },
    ]));
    tray.on('click', showMain);
  });

  app.on('before-quit', () => { quitting = true; session?.stop(); });
  app.on('window-all-closed', () => { /* stay in tray */ });
}
