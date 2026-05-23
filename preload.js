const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getCalendarData: () => ipcRenderer.invoke('get-calendar-data'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  syncCalendar: () => ipcRenderer.invoke('sync-calendar'),
  getTaskNoteData: () => ipcRenderer.invoke('get-tasknote-data'),
  syncToTaskNote: (task) => ipcRenderer.invoke('sync-to-tasknote', task),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  onSyncStatus: (callback) => ipcRenderer.on('sync-status', (event, status) => callback(status)),
  showNotification: (title, body) => ipcRenderer.send('show-notification', title, body),
  checkTaskNoteInstalled: () => ipcRenderer.invoke('check-tasknote-installed'),
  launchTaskNote: () => ipcRenderer.invoke('launch-tasknote'),
  installTaskNote: () => ipcRenderer.invoke('install-tasknote')
});
