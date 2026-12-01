const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    togglePin: () => ipcRenderer.invoke('window:togglePin')
  },
  games: {
    detect: () => ipcRenderer.invoke('games:detect'),
    launch: (payload) => ipcRenderer.invoke('games:launch', payload),
    openFolder: (folderPath) => ipcRenderer.invoke('games:openFolder', folderPath),
    pickFolder: (gameId, key) => ipcRenderer.invoke('games:pickFolder', gameId, key),
    openUrl: (url) => ipcRenderer.invoke('games:openUrl', url)
  },
  factorio: {
    status: () => ipcRenderer.invoke('factorio:status'),
    apply: (config) => ipcRenderer.invoke('factorio:apply', config),
    uninstall: () => ipcRenderer.invoke('factorio:uninstall')
  },
  rimworld: {
    overview: () => ipcRenderer.invoke('rimworld:overview'),
    inspect: (savePath) => ipcRenderer.invoke('rimworld:inspect', savePath),
    boostResource: (payload) => ipcRenderer.invoke('rimworld:boostResource', payload),
    maxNeeds: (savePath) => ipcRenderer.invoke('rimworld:maxNeeds', savePath),
    backup: (savePath) => ipcRenderer.invoke('rimworld:backup', savePath),
    setDevMode: (enabled) => ipcRenderer.invoke('rimworld:setDevMode', enabled)
  },
  satisfactory: {
    overview: () => ipcRenderer.invoke('satisfactory:overview'),
    saveProfile: (profile) => ipcRenderer.invoke('satisfactory:saveProfile', profile),
    enableConsole: () => ipcRenderer.invoke('satisfactory:enableConsole'),
    backup: (savePath) => ipcRenderer.invoke('satisfactory:backup', savePath),
    copyCommand: (text) => ipcRenderer.invoke('satisfactory:copyCommand', text)
  },
  updater: {
    info: () => ipcRenderer.invoke('updater:info'),
    check: () => ipcRenderer.invoke('updater:check'),
    apply: () => ipcRenderer.invoke('updater:apply'),
    relaunch: () => ipcRenderer.invoke('updater:relaunch')
  }
});
