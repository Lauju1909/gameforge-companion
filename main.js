const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const detector = require('./services/detector');
const factorio = require('./services/factorio');
const rimworld = require('./services/rimworld');
const satisfactory = require('./services/satisfactory');
const updater = require('./services/updater');

let mainWindow = null;
let isPinned = false;

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  const file = getSettingsPath();
  if (fs.existsSync(file)) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return { customPaths: {} };
    }
  }
  return { customPaths: {} };
}

function saveSettings(settings) {
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    backgroundColor: '#0b0e14',
    title: 'GameForge Companion',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  globalShortcut.register('CommandOrControl+Shift+O', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
      mainWindow.focus();
    } else if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Window controls
ipcMain.handle('window:minimize', () => mainWindow?.minimize());
ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});
ipcMain.handle('window:close', () => mainWindow?.close());
ipcMain.handle('window:togglePin', () => {
  if (!mainWindow) return false;
  isPinned = !isPinned;
  mainWindow.setAlwaysOnTop(isPinned, 'screen-saver');
  return isPinned;
});

// Game detection & launch
ipcMain.handle('games:detect', () => {
  const settings = loadSettings();
  return detector.detectAllGames(settings.customPaths || {});
});

ipcMain.handle('games:launch', async (_event, gameId) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const game = detected[gameId];
  if (!game) throw new Error('Unbekanntes Spiel.');

  if (game.install.found && game.install.exePath) {
    const child = spawn(game.install.exePath, [], {
      cwd: game.install.installDir,
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    return { method: 'exe', target: game.install.exePath };
  }

  const steamUrl = `steam://rungameid/${game.install.steamAppId}`;
  await shell.openExternal(steamUrl);
  return { method: 'steam', target: steamUrl };
});

ipcMain.handle('games:openFolder', async (_event, folderPath) => {
  if (!folderPath) return false;
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
  await shell.openPath(folderPath);
  return true;
});

ipcMain.handle('games:pickFolder', async (_event, gameId, key) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return null;

  const chosen = res.filePaths[0];
  const settings = loadSettings();
  settings.customPaths = settings.customPaths || {};
  settings.customPaths[gameId] = settings.customPaths[gameId] || {};
  settings.customPaths[gameId][key] = chosen;
  saveSettings(settings);

  return detector.detectAllGames(settings.customPaths);
});

// Factorio handlers
ipcMain.handle('factorio:status', () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return factorio.getStatus(detected.factorio.dataPaths.modsDir);
});

ipcMain.handle('factorio:apply', (_event, config) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return factorio.installOrUpdateMod(detected.factorio.dataPaths.modsDir, config);
});

ipcMain.handle('factorio:uninstall', () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return factorio.uninstallMod(detected.factorio.dataPaths.modsDir);
});

// RimWorld handlers
ipcMain.handle('rimworld:overview', () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const paths = detected.rimworld.dataPaths;
  return {
    savesDir: paths.savesDir,
    saves: rimworld.listSaves(paths.savesDir),
    devMode: rimworld.getDevModeStatus(paths.prefsFile)
  };
});

ipcMain.handle('rimworld:inspect', (_event, savePath) => {
  return rimworld.inspectSave(savePath);
});

ipcMain.handle('rimworld:boostResource', (_event, { savePath, defName, amount }) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return rimworld.boostResource(savePath, detected.rimworld.dataPaths.savesDir, defName, amount);
});

ipcMain.handle('rimworld:maxNeeds', (_event, savePath) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return rimworld.maxColonistNeeds(savePath, detected.rimworld.dataPaths.savesDir);
});

ipcMain.handle('rimworld:backup', (_event, savePath) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return rimworld.createBackup(savePath, detected.rimworld.dataPaths.savesDir);
});

ipcMain.handle('rimworld:setDevMode', (_event, enabled) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return rimworld.setDevMode(detected.rimworld.dataPaths.prefsFile, enabled);
});

// Satisfactory handlers
ipcMain.handle('satisfactory:overview', () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const paths = detected.satisfactory.dataPaths;
  return satisfactory.getOverview(paths.savesDir, paths.blueprintsDir, paths.configDir);
});

ipcMain.handle('satisfactory:saveProfile', (_event, profile) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const saved = satisfactory.saveProfile(detected.satisfactory.dataPaths.configDir, profile);
  if (saved.generatedCommands.length) {
    clipboard.writeText(saved.generatedCommands.join('\n'));
  }
  return saved;
});

ipcMain.handle('satisfactory:enableConsole', () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return satisfactory.enableConsoleInConfig(detected.satisfactory.dataPaths.configDir);
});

ipcMain.handle('satisfactory:backup', (_event, savePath) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return satisfactory.backupSave(savePath, detected.satisfactory.dataPaths.savesDir);
});

ipcMain.handle('satisfactory:copyCommand', (_event, text) => {
  clipboard.writeText(String(text || ''));
  return true;
});

// GitHub Updater handlers
ipcMain.handle('updater:info', () => updater.getRepoInfo());
ipcMain.handle('updater:check', () => updater.checkForUpdates());
ipcMain.handle('updater:apply', async () => {
  const result = await updater.applyUpdate();
  return result;
});
ipcMain.handle('updater:relaunch', () => {
  app.relaunch();
  app.exit(0);
});
