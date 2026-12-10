const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  apiBaseUrl: process.env.ASSISTANT_URL || 'http://localhost:8080',
  openUrl: (url) => ipcRenderer.invoke('open-url', url),
  runHostAction: (payload) => ipcRenderer.invoke('host-action', payload),
  getWakeConfig: () => ipcRenderer.invoke('wake:get-config'),
  setWakeConfig: (patch) => ipcRenderer.invoke('wake:set-config', patch),
  showOverlay: () => ipcRenderer.invoke('overlay:show'),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  expandMainWindow: () => ipcRenderer.invoke('overlay:expand'),
  setTtsSpeaking: (speaking) => ipcRenderer.send('tts:speaking', Boolean(speaking)),
  onWakeTriggered: (callback) => {
    const handler = (_event, payload) => callback(payload || {});
    ipcRenderer.on('wake-triggered', handler);
    return () => ipcRenderer.removeListener('wake-triggered', handler);
  },
});
