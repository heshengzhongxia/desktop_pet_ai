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
  onChatConfig: (cb) => ipcRenderer.on('chat-config', (_, cfg) => cb(cfg)),
  openChat: () => ipcRenderer.invoke('open-chat'),
  moveWindow: (dx, dy) => ipcRenderer.invoke('move-window', dx, dy),
  showContextMenu: () => ipcRenderer.invoke('show-context-menu'),
  getChatConfig: () => ipcRenderer.invoke('get-chat-config'),
  loadChatHistory: () => ipcRenderer.invoke('load-chat-history'),
  saveChatHistory: (msgs) => ipcRenderer.invoke('save-chat-history', msgs),
  clearChatHistory: () => ipcRenderer.invoke('clear-chat-history'),
  bubbleToChat: (text) => ipcRenderer.invoke('bubble-to-chat', text),
  onBubbleMessage: (cb) => ipcRenderer.on('bubble-message', (_, text) => cb(text)),
});
