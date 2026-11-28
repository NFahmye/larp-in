// Main-process side of the organiser: study items, covered progress, dates.
import { ipcMain, shell } from 'electron';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { access } from 'node:fs/promises';
import { createJsonStore } from '../core/jsonStore.js';
import { scanItems } from '../core/items.js';
import { listSubjects } from '../core/subjects.js';
import { loadHistory } from '../core/history.js';
import { suggest, progressBySubject } from '../core/suggest.js';
import { upcoming, validateEvent } from '../core/events.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createOrganiser({ dataDir, historyFile, getSettings, getSession }) {
  const progressStore = createJsonStore(
    path.join(dataDir, 'progress.json'),
    () => ({ items: {} }),
    (v) => isObj(v) && isObj(v.items),
  );
  const eventsStore = createJsonStore(path.join(dataDir, 'events.json'), () => [], Array.isArray);
  let items = [];

  async function rescan() {
    items = await scanItems(getSettings().classDir);
    return items;
  }

  const getSubjectItems = (code) => items.filter((i) => i.subject === code);
  const known = (id) => items.some((i) => i.id === id);

  async function getToday() {
    const settings = getSettings();
    let classDirOk = true;
    try { await access(settings.classDir); } catch { classDirOk = false; }
    await rescan();
    const [progress, events, rounds, subjects] = await Promise.all([
      progressStore.load(), eventsStore.load(), loadHistory(historyFile), listSubjects(settings.classDir),
    ]);
    const now = Date.now();
    return {
      classDir: settings.classDir,
      classDirOk,
      subjects: subjects.filter((s) => s.code !== 'OTHER'),
      suggestions: suggest({ items, progress, events, rounds, nowMs: now }),
      progress: progressBySubject(items, progress),
      items: items.map((i) => {
        const p = progress.items[i.id] ?? {};
        return { ...i, name: p.name || i.autoName, covered: Boolean(p.covered), lastOpenedAt: p.lastOpenedAt ?? null };
      }),
      upcoming: upcoming(events, now, 3),
      events: [...events].sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  function setCovered(ids, covered) {
    const valid = (Array.isArray(ids) ? ids : []).filter(known);
    const at = Date.now();
    return progressStore.update((p) => {
      for (const id of valid) {
        const cur = p.items[id] ?? {};
        p.items[id] = covered ? { ...cur, covered: true, coveredAt: at } : { ...cur, covered: false, coveredAt: undefined };
      }
      return p;
    });
  }

  function renameItem(id, name) {
    if (!known(id)) return Promise.resolve();
    const clean = String(name ?? '').trim().slice(0, 80);
    return progressStore.update((p) => {
      const cur = p.items[id] ?? {};
      p.items[id] = { ...cur, name: clean || undefined };
      return p;
    });
  }

  async function openItem(id) {
    const it = items.find((i) => i.id === id);
    if (!it) return 'That file is no longer in your class folder.';
    const err = await shell.openPath(it.path);
    if (err) return err;
    getSession().noteOpened(id);
    await progressStore.update((p) => {
      p.items[id] = { ...(p.items[id] ?? {}), lastOpenedAt: Date.now() };
      return p;
    });
    return '';
  }

  async function saveEvent(ev) {
    const e = {
      id: typeof ev?.id === 'string' && ev.id ? ev.id : randomUUID(),
      subject: String(ev?.subject ?? ''),
      title: String(ev?.title ?? '').trim(),
      date: String(ev?.date ?? ''),
      kind: String(ev?.kind ?? ''),
    };
    const err = validateEvent(e);
    if (err) return { error: err };
    await eventsStore.update((list) => [...list.filter((x) => x.id !== e.id), e]);
    return { event: e };
  }

  const deleteEvent = (id) => eventsStore.update((list) => list.filter((x) => x.id !== id));

  function registerIpc() {
    ipcMain.handle('lockin:getToday', () => getToday());
    ipcMain.handle('lockin:setCovered', (_e, ids, covered) => setCovered(ids, Boolean(covered)).then(() => true));
    ipcMain.handle('lockin:renameItem', (_e, id, name) => renameItem(id, name).then(() => true));
    ipcMain.handle('lockin:openItem', (_e, id) => openItem(id));
    ipcMain.handle('lockin:saveEvent', (_e, ev) => saveEvent(ev));
    ipcMain.handle('lockin:deleteEvent', (_e, id) => deleteEvent(id).then(() => true));
    ipcMain.handle('lockin:startSubject', (_e, subject) => {
      const s = getSession();
      if (s.state().phase === 'idle') s.start(subject);
      return s.state();
    });
  }

  return { rescan, getSubjectItems, registerIpc };
}
