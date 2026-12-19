const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    togglePin: () => ipcRenderer.invoke('window:togglePin')
  },
  hotkeys: {
    toggle: () => ipcRenderer.invoke('hotkeys:toggle'),
    status: () => ipcRenderer.invoke('hotkeys:status'),
    onTriggered: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('hotkey:triggered', handler);
      return () => ipcRenderer.removeListener('hotkey:triggered', handler);
    }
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
    installMod: (options) => ipcRenderer.invoke('rimworld:installMod', options),
    uninstallMod: () => ipcRenderer.invoke('rimworld:uninstallMod'),
    inspect: (savePath) => ipcRenderer.invoke('rimworld:inspect', savePath),
    boostResource: (payload) => ipcRenderer.invoke('rimworld:boostResource', payload),
    maxNeeds: (savePath) => ipcRenderer.invoke('rimworld:maxNeeds', savePath),
    backup: (savePath) => ipcRenderer.invoke('rimworld:backup', savePath),
    setDevMode: (enabled) => ipcRenderer.invoke('rimworld:setDevMode', enabled)
  },
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (partial) => ipcRenderer.invoke('settings:save', partial)
  },
  satisfactory: {
    overview: () => ipcRenderer.invoke('satisfactory:overview'),
    recipes: () => ipcRenderer.invoke('satisfactory:recipes'),
    saveProfile: (profile) => ipcRenderer.invoke('satisfactory:saveProfile', profile),
    enableConsole: () => ipcRenderer.invoke('satisfactory:enableConsole'),
    backup: (savePath) => ipcRenderer.invoke('satisfactory:backup', savePath),
    copyCommand: (text) => ipcRenderer.invoke('satisfactory:copyCommand', text),
    sendCommand: (text) => ipcRenderer.invoke('satisfactory:sendCommand', text),
    ficsitStatus: () => ipcRenderer.invoke('satisfactory:ficsitStatus'),
    installModPack: (payload) => ipcRenderer.invoke('satisfactory:installModPack', payload),
    toggleMod: (payload) => ipcRenderer.invoke('satisfactory:toggleMod', payload),
    uninstallAllMods: (payload) => ipcRenderer.invoke('satisfactory:uninstallAllMods', payload),
    verifyMods: () => ipcRenderer.invoke('satisfactory:verifyMods'),
    repairMods: (payload) => ipcRenderer.invoke('satisfactory:repairMods', payload),
    toggleOwnMod: (payload) => ipcRenderer.invoke('satisfactory:toggleOwnMod', payload),
    toggleFreeHub: (enabled) => ipcRenderer.invoke('satisfactory:toggleFreeHub', enabled),
    toggleFreeBuilding: (enabled) => ipcRenderer.invoke('satisfactory:toggleFreeBuilding', enabled),
    checkOwnModUpdate: () => ipcRenderer.invoke('satisfactory:checkOwnModUpdate'),
    updateOwnMod: (categories) => ipcRenderer.invoke('satisfactory:updateOwnMod', categories),
    setVanilla: (vanilla) => ipcRenderer.invoke('satisfactory:setVanilla', vanilla),
    selectProfile: (profileName) => ipcRenderer.invoke('satisfactory:selectProfile', profileName),
    createProfile: (profileName) => ipcRenderer.invoke('satisfactory:createProfile', profileName),
    onInstallProgress: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('satisfactory:installProgress', handler);
      return () => ipcRenderer.removeListener('satisfactory:installProgress', handler);
    }
  },
  updater: {
    info: () => ipcRenderer.invoke('updater:info'),
    check: () => ipcRenderer.invoke('updater:check'),
    apply: () => ipcRenderer.invoke('updater:apply'),
    relaunch: () => ipcRenderer.invoke('updater:relaunch'),
    createShortcut: () => ipcRenderer.invoke('updater:createShortcut'),
    hasShortcut: () => ipcRenderer.invoke('updater:hasShortcut'),
    onDownloadProgress: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('updater:downloadProgress', handler);
      return () => ipcRenderer.removeListener('updater:downloadProgress', handler);
    }
  },
  overlay: {
    test: (payload) => ipcRenderer.invoke('overlay:test', payload)
  },
  diagnostics: {
    listLogs: () => ipcRenderer.invoke('diagnostics:listLogs'),
    createReport: (payload) => ipcRenderer.invoke('diagnostics:createReport', payload)
  }
});
