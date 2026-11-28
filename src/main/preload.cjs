const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(`lockin:${name}`, ...args);

contextBridge.exposeInMainWorld('lockin', {
  getSubjects: call('getSubjects'),
  getSettings: call('getSettings'),
  saveSettings: call('saveSettings'),
  getStats: call('getStats'),
  getTip: call('getTip'),
  getState: call('getState'),
  start: call('start'),
  pause: call('pause'),
  resume: call('resume'),
  skip: call('skip'),
  reset: call('reset'),
  setMode: call('setMode'),
  toggleMini: call('toggleMini'),
  showMain: call('showMain'),
  getToday: call('getToday'),
  setCovered: call('setCovered'),
  renameItem: call('renameItem'),
  openItem: call('openItem'),
  saveEvent: call('saveEvent'),
  deleteEvent: call('deleteEvent'),
  startSubject: call('startSubject'),
  onEvent: (cb) => {
    const handler = (_e, msg) => cb(msg.type, msg.payload);
    ipcRenderer.on('lockin:event', handler);
    return () => ipcRenderer.removeListener('lockin:event', handler);
  },
});
