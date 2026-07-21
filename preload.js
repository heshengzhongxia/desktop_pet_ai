const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  importImage: (name) => ipcRenderer.invoke('import-image', name),
  saveProcessedImage: (data) => ipcRenderer.invoke('save-processed-image', data),
  getActiveWindow: () => ipcRenderer.invoke('get-active-window'),
  startPet: () => ipcRenderer.invoke('start-pet'),
  stopPet: () => ipcRenderer.invoke('stop-pet'),
  showConfig: () => ipcRenderer.invoke('show-config'),
  onPetConfig: (cb) => ipcRenderer.on('pet-config', (_, cfg) => cb(cfg)),
});
