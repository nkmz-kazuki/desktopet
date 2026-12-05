const { contextBridge, ipcRenderer } = require('electron');

function on(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('petAPI', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  setPetForm: (petForm) => ipcRenderer.invoke('pet:set-form', petForm),
  setActiveProvider: (providerId) => ipcRenderer.invoke('provider:set-active', providerId),
  clearApiKey: () => ipcRenderer.invoke('settings:clear-key'),
  getWeather: (force = false) => ipcRenderer.invoke('weather:get', force),
  sendChat: (message) => ipcRenderer.invoke('chat:send', message),
  regenerateChat: (turnId) => ipcRenderer.invoke('chat:regenerate', turnId),
  copyText: (text) => ipcRenderer.invoke('clipboard:copy-text', text),
  startVoiceInput: () => ipcRenderer.invoke('voice:start-input'),
  clearChat: () => ipcRenderer.invoke('chat:clear'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:set-ignore-mouse', ignore),
  moveBy: (x, y) => ipcRenderer.send('window:move-by', { x, y }),
  getDesktopLayout: () => ipcRenderer.invoke('window:get-layout'),
  onDesktopLayout: (callback) => on('desktop-layout', callback),
  previewScale: (scale) => ipcRenderer.send('window:preview-scale', scale),
  openApiKeys: () => ipcRenderer.invoke('external:open-api-keys'),
  openConversationFolder: () => ipcRenderer.invoke('conversation:open-folder'),
  chooseConversationDirectory: () => ipcRenderer.invoke('conversation:choose-directory'),
  hide: () => ipcRenderer.send('app:hide'),
  quit: () => ipcRenderer.send('app:quit'),
  onOpenChat: (callback) => on('open-chat', callback),
  onOpenSettings: (callback) => on('open-settings', callback),
  onOpenContextPreview: (callback) => on('open-context-preview', callback),
  onRequestWeather: (callback) => on('request-weather', callback),
});
