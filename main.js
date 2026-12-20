const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, globalShortcut, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');

const detector = require('./services/detector');
const factorio = require('./services/factorio');
const rimworld = require('./services/rimworld');
const satisfactory = require('./services/satisfactory');
const satisfactoryMod = require('./services/satisfactory-mod');
const ficsit = require('./services/ficsit');
const updater = require('./services/updater');
const diagnostics = require('./services/diagnostics');

try {
  diagnostics.setQueueDir(app.getPath('userData'));
} catch {}

process.on('uncaughtException', (err) => {
  diagnostics.recordError('main:uncaughtException', err);
  try {
    const rep = diagnostics.createBugReport({
      title: `App-Absturz: ${err?.message || 'uncaughtException'}`,
      game: 'App',
      description: `Automatischer Absturzbericht (uncaughtException):\n${err?.stack || err}`,
      includeLogs: true,
      appVersion: updater.getLocalVersion()
    });
    diagnostics.sendToNtfy({
      title: `App-Absturz: ${err?.message || 'uncaughtException'}`,
      game: 'App',
      description: err?.stack || String(err),
      reportFile: rep.reportFile,
      fullReport: rep.fullReport
    }).catch(() => {
      diagnostics.queuePendingReport({
        title: `App-Absturz: ${err?.message || 'uncaughtException'}`,
        game: 'App',
        reportFile: rep.reportFile,
        fullReport: rep.fullReport
      });
    });
  } catch {}
});

process.on('unhandledRejection', (reason) => {
  diagnostics.recordError('main:unhandledRejection', reason);
});

setTimeout(() => {
  diagnostics.flushPendingReports().catch(() => {});
}, 6000);

let mainWindow = null;
let overlayWindow = null;
let isPinned = false;
let hotkeysEnabled = true;
let cachedDetection = null;

function getDetectedGames(forceRefresh = false) {
  if (!cachedDetection || forceRefresh) {
    const settings = loadSettings();
    cachedDetection = detector.detectAllGames(settings.customPaths || {});
  }
  return cachedDetection;
}

function showInGameOverlay(gameName, items = []) {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    try { overlayWindow.close(); } catch {}
  }

  const display = screen.getPrimaryDisplay();
  const { width } = display.workAreaSize;
  const winW = 395;
  const winH = Math.min(340, 155 + Math.max(1, items.length) * 24);

  overlayWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: Math.max(16, width - winW - 20),
    y: 24,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  const query = new URLSearchParams({
    game: gameName || 'GameForge',
    items: (items || []).join('|')
  }).toString();

  overlayWindow.loadFile(path.join(__dirname, 'renderer', 'overlay.html'), { search: query });
  overlayWindow.once('ready-to-show', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.showInactive();
    }
  });
  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

function watchGameProcessAndShowOverlay(gameId, gameLabel, items) {
  const procMap = {
    satisfactory: 'FactoryGame*',
    factorio: 'factorio',
    rimworld: 'RimWorld*'
  };
  const procPattern = procMap[gameId];
  if (!procPattern) return;

  let attempts = 0;
  const timer = setInterval(() => {
    attempts += 1;
    if (attempts > 30) {
      clearInterval(timer);
      return;
    }
    if (process.platform !== 'win32') {
      const linuxTerm = gameId === 'factorio' ? 'factorio' : gameId === 'rimworld' ? 'RimWorld' : 'FactoryGame';
      execFile('pgrep', ['-f', linuxTerm], (err, stdout) => {
        if (!err && String(stdout || '').trim()) {
          clearInterval(timer);
          setTimeout(() => showInGameOverlay(gameLabel, items), 5000);
        }
      });
      return;
    }
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `$p = Get-Process -Name '${procPattern}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($p) { Write-Output 'RUNNING' }`
      ],
      { windowsHide: true },
      (_err, stdout) => {
        if (String(stdout || '').includes('RUNNING')) {
          clearInterval(timer);
          setTimeout(() => showInGameOverlay(gameLabel, items), 5000);
        }
      }
    );
  }, 3000);
}

const HOTKEY_SLOTS = [
  { slot: 1, accelerator: 'Alt+F1', label: 'Alt+F1' },
  { slot: 2, accelerator: 'Alt+F2', label: 'Alt+F2' },
  { slot: 3, accelerator: 'Alt+F3', label: 'Alt+F3' },
  { slot: 4, accelerator: 'Alt+4', label: 'Alt+4' },
  { slot: 5, accelerator: 'Alt+F5', label: 'Alt+F5' },
  { slot: 6, accelerator: 'Alt+F6', label: 'Alt+F6' },
  { slot: 7, accelerator: 'Alt+F7', label: 'Alt+F7' },
  { slot: 8, accelerator: 'Alt+F8', label: 'Alt+F8' }
];

function registerTrainerHotkeys() {
  for (const item of HOTKEY_SLOTS) {
    globalShortcut.register(item.accelerator, () => {
      if (!hotkeysEnabled || !mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.webContents.send('hotkey:triggered', item);
    });
  }
}

function unregisterTrainerHotkeys() {
  for (const item of HOTKEY_SLOTS) {
    globalShortcut.unregister(item.accelerator);
  }
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

const DEFAULT_APP_SETTINGS = {
  customPaths: {},
  ui: {
    highContrast: false,
    speech: false
  },
  satisfactory: {
    targetRatePerMin: 10000,
    mode: 'rate',
    byproductMode: 'normal',
    autoSend: true,
    autoBackup: true,
    categories: {
      smelter: true,
      constructor: true,
      assembler: true,
      manufacturer: true,
      refinery: true,
      spaceElevator: true
    },
    recipeOverrides: {}
  }
};

function mergeSettings(raw = {}) {
  const sf = raw.satisfactory || {};
  return {
    ...DEFAULT_APP_SETTINGS,
    ...raw,
    customPaths: { ...(raw.customPaths || {}) },
    ui: { ...DEFAULT_APP_SETTINGS.ui, ...(raw.ui || {}) },
    satisfactory: {
      ...DEFAULT_APP_SETTINGS.satisfactory,
      ...sf,
      categories: {
        ...DEFAULT_APP_SETTINGS.satisfactory.categories,
        ...(sf.categories || {})
      },
      recipeOverrides: { ...(sf.recipeOverrides || {}) }
    }
  };
}

function loadSettings() {
  const file = getSettingsPath();
  if (fs.existsSync(file)) {
    try {
      return mergeSettings(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      return mergeSettings({});
    }
  }
  return mergeSettings({});
}

function saveSettings(settings) {
  const merged = mergeSettings(settings);
  fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(merged, null, 2), 'utf8');
  return merged;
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

  registerTrainerHotkeys();

  // Silently sync any user-created Desktop/Start Menu shortcuts slightly after startup so UI opens instantly
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    setTimeout(() => {
      updater.updateAllExistingShortcuts(process.env.PORTABLE_EXECUTABLE_FILE).catch(() => {});
    }, 2000);
  }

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

ipcMain.handle('hotkeys:toggle', () => {
  hotkeysEnabled = !hotkeysEnabled;
  if (hotkeysEnabled) {
    registerTrainerHotkeys();
  } else {
    unregisterTrainerHotkeys();
  }
  return hotkeysEnabled;
});

ipcMain.handle('hotkeys:status', () => hotkeysEnabled);

// Persistent App Settings
ipcMain.handle('settings:load', () => loadSettings());
ipcMain.handle('settings:save', (_event, partial) => {
  const current = loadSettings();
  const next = mergeSettings({
    ...current,
    ...(partial || {}),
    customPaths: { ...current.customPaths, ...(partial?.customPaths || {}) },
    ui: { ...current.ui, ...(partial?.ui || {}) },
    satisfactory: {
      ...current.satisfactory,
      ...(partial?.satisfactory || {}),
      categories: {
        ...current.satisfactory.categories,
        ...(partial?.satisfactory?.categories || {})
      },
      recipeOverrides:
        partial?.satisfactory && 'recipeOverrides' in partial.satisfactory
          ? { ...(partial.satisfactory.recipeOverrides || {}) }
          : { ...current.satisfactory.recipeOverrides }
    }
  });
  const saved = saveSettings(next);
  diagnostics.recordAction('settings:save', partial, { targetRatePerMin: saved.satisfactory?.targetRatePerMin, mode: saved.satisfactory?.mode });
  return saved;
});

// Game detection & launch
ipcMain.handle('games:detect', (_event, forceRefresh = false) => {
  return getDetectedGames(Boolean(forceRefresh));
});

ipcMain.handle('games:launch', async (_event, payload) => {
  const gameId = typeof payload === 'string' ? payload : payload.gameId;
  const options = typeof payload === 'object' && payload ? payload.options || {} : {};

  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const game = detected[gameId];
  if (!game) throw new Error('Unbekanntes Spiel.');

  const actions = [];
  diagnostics.recordAction('games:launch:start', { gameId, options });

  // Automatic pre-launch preparation per game
  if (gameId === 'factorio') {
    factorio.installOrUpdateMod(game.dataPaths.modsDir, options);
    actions.push('Factorio Companion-Mod automatisch aktualisiert');
  } else if (gameId === 'rimworld') {
    if (typeof options.devMode === 'boolean' && fs.existsSync(game.dataPaths.prefsFile)) {
      rimworld.setDevMode(game.dataPaths.prefsFile, options.devMode);
      actions.push(`Dev-Mode ${options.devMode ? 'aktiviert' : 'deaktiviert'}`);
    }
    if (options.autoBackup && options.activeSavePath && fs.existsSync(options.activeSavePath)) {
      rimworld.createBackup(options.activeSavePath, game.dataPaths.savesDir);
      actions.push('Auto-Backup erstellt');
    }
  } else if (gameId === 'satisfactory') {
    const sfSettings = settings.satisfactory || {};
    const effectiveCategories = options.categories || sfSettings.categories;
    const effectiveMode = options.mode || sfSettings.mode || 'rate';
    const effectiveByproductMode = options.byproductMode || sfSettings.byproductMode || 'normal';
    const effectiveRate = Math.max(10, Math.min(60000, Number(options.targetPerMin) || sfSettings.targetRatePerMin || 10000));
    const effectiveOverrides = options.recipeOverrides || sfSettings.recipeOverrides || {};

    // Persist the exact launched settings so nothing is ever lost
    saveSettings({
      ...settings,
      satisfactory: {
        ...sfSettings,
        targetRatePerMin: effectiveRate,
        mode: effectiveMode,
        byproductMode: effectiveByproductMode,
        categories: effectiveCategories,
        recipeOverrides: effectiveOverrides,
        autoSend: typeof options.autoSend === 'boolean' ? options.autoSend : sfSettings.autoSend,
        autoBackup: typeof options.autoBackup === 'boolean' ? options.autoBackup : sfSettings.autoBackup
      }
    });

    const saved = satisfactory.saveProfile(game.dataPaths.configDir, options);
    satisfactory.enableConsoleInConfig(game.dataPaths.configDir);
    actions.push('Profil gespeichert & Konsole (F6) aktiviert');

    const wantsAnyMod = Boolean(options.infiniteMachines || options.freeHubUnlocks || options.freeBuilding);
    if (wantsAnyMod && game.install.installDir) {
      try {
        const fsStat = await ficsit.getStatus(app.getPath('userData'), game.install.installDir);
        if (fsStat.vanillaMode) {
          await ficsit.setVanillaMode(app.getPath('userData'), game.install.installDir, false, () => {});
          actions.push('Mods aktiviert (Vanilla-Modus beendet)');
        }
      } catch {
        // continue cleanly
      }
    }

    const modDeploy = satisfactoryMod.deployToGame(
      game.install.installDir,
      Boolean(options.infiniteMachines),
      effectiveCategories,
      effectiveMode,
      effectiveRate,
      effectiveOverrides,
      effectiveByproductMode
    );
    if (modDeploy.deployed) {
      actions.push(
        `Maschinen-Turbo (${modDeploy.count} Rezepte auf ${modDeploy.targetPerMin.toLocaleString('de-DE')} / Min) aktiv`
      );
    } else if (modDeploy.removed) {
      actions.push('Maschinen-Turbo deaktiviert (Normale Rezepte)');
    }

    if (typeof options.freeHubUnlocks === 'boolean') {
      const hubRes = satisfactoryMod.deployFreeHubUnlocks(game.install.installDir, options.freeHubUnlocks);
      if (hubRes.deployed) actions.push(`HUB, MAM & Shop kostenlos (${hubRes.count})`);
    }
    if (typeof options.freeBuilding === 'boolean') {
      const bldRes = satisfactoryMod.deployFreeBuilding(game.install.installDir, options.freeBuilding);
      if (bldRes.deployed) actions.push(`Kostenlos bauen ab Spielstart (${bldRes.count})`);
    }

    if (saved.generatedCommands.length) {
      clipboard.writeText(saved.generatedCommands.join('\n'));
      actions.push(`${saved.generatedCommands.length} Live-Befehle in Zwischenablage`);
    }

    if (options.autoBackup) {
      const ov = satisfactory.getOverview(
        game.dataPaths.savesDir,
        game.dataPaths.blueprintsDir,
        game.dataPaths.configDir,
        game.install.installDir
      );
      if (ov.saves.length > 0) {
        satisfactory.backupSave(ov.saves[0].path, game.dataPaths.savesDir);
        actions.push(`Auto-Backup (${ov.saves[0].name})`);
      }
    }
  }

  const overlayItems = [...actions];
  if (gameId === 'satisfactory') {
    const own = satisfactoryMod.getInstalledStatus(game.install.installDir);
    if (own.freeHubActive) overlayItems.push(`HUB, MAM & Shop ohne Material (${own.freeHubCount})`);
    if (own.freeBuildingActive) overlayItems.push(`Kostenlos bauen (${own.freeBuildingCount} Bau-Rezepte)`);
    if (options.godMode) overlayItems.push('God-Mode (Alt+F3)');
    if (options.noFallDamage) overlayItems.push('Kein Fallschaden (Alt+4)');
    if (options.flightMode) overlayItems.push('Flugmodus (Alt+F6)');
  }

  const labels = { satisfactory: 'Satisfactory', factorio: 'Factorio', rimworld: 'RimWorld' };
  watchGameProcessAndShowOverlay(gameId, labels[gameId] || gameId, overlayItems);

  const isSteamInstall =
    Boolean(game.install.steamAppId) &&
    (!game.install.installDir || /steamapps/i.test(game.install.installDir));

  if (isSteamInstall) {
    const steamUrl = `steam://rungameid/${game.install.steamAppId}`;
    await shell.openExternal(steamUrl);
    return { method: 'steam', target: steamUrl, actions };
  }

  if (game.install.found && game.install.exePath) {
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    const child = spawn(game.install.exePath, [], {
      cwd: game.install.installDir,
      env: cleanEnv,
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    return { method: 'exe', target: game.install.exePath, actions };
  }

  const steamUrl = `steam://rungameid/${game.install.steamAppId}`;
  await shell.openExternal(steamUrl);
  return { method: 'steam', target: steamUrl, actions };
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
  const titles = {
    'satisfactory:installDir': 'Satisfactory Spiel-Ordner waehlen (enthaelt FactoryGameSteam.exe / FactoryGame.exe - NICHT Dokumente)',
    'satisfactory:savesDir': 'Satisfactory Savegames-Ordner waehlen (enthaelt .sav Dateien)',
    'factorio:modsDir': 'Factorio Mods-Ordner waehlen (z. B. AppData\\Roaming\\Factorio\\mods)',
    'rimworld:savesDir': 'RimWorld Saves-Ordner waehlen (enthaelt .rws Dateien)',
    'rimworld:modsDir': 'RimWorld Mods-Ordner waehlen (im RimWorld-Installationsordner)'
  };

  const res = await dialog.showOpenDialog(mainWindow, {
    title: titles[`${gameId}:${key}`] || 'Ordner auswaehlen',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return null;

  let chosen = res.filePaths[0];

  // Smart validation & auto-correction for Satisfactory install directory
  if (gameId === 'satisfactory' && key === 'installDir') {
    const hasExe = (dir) =>
      fs.existsSync(path.join(dir, 'FactoryGameSteam.exe')) ||
      fs.existsSync(path.join(dir, 'FactoryGame.exe')) ||
      fs.existsSync(path.join(dir, 'FactoryGame', 'Binaries'));

    if (!hasExe(chosen)) {
      const parent1 = path.dirname(chosen);
      const parent2 = path.dirname(parent1);
      if (hasExe(parent1)) {
        chosen = parent1;
      } else if (hasExe(parent2)) {
        chosen = parent2;
      } else {
        throw new Error(
          'Das ist nicht der Satisfactory-Spiel- oder Mods-Ordner! Bitte waehle den Satisfactory-Ordner (mit FactoryGameSteam.exe / FactoryGame.exe) oder dessen FactoryGame\\Mods-Ordner - NICHT "Dokumente".'
        );
      }
    }
  }

  const settings = loadSettings();
  settings.customPaths = settings.customPaths || {};
  settings.customPaths[gameId] = settings.customPaths[gameId] || {};
  settings.customPaths[gameId][key] = chosen;
  saveSettings(settings);
  cachedDetection = detector.detectAllGames(settings.customPaths);
  return cachedDetection;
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
  const modsDir =
    paths.modsDir ||
    (detected.rimworld.install.installDir ? path.join(detected.rimworld.install.installDir, 'Mods') : null);

  return {
    savesDir: paths.savesDir,
    modsDir,
    saves: rimworld.listSaves(paths.savesDir),
    devMode: rimworld.getDevModeStatus(paths.prefsFile),
    modStatus: rimworld.getRimworldModStatus(modsDir, paths.configDir)
  };
});

ipcMain.handle('rimworld:installMod', (_event, options) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const paths = detected.rimworld.dataPaths;
  const modsDir =
    paths.modsDir ||
    (detected.rimworld.install.installDir ? path.join(detected.rimworld.install.installDir, 'Mods') : null);
  return rimworld.installRimworldMod(modsDir, paths.configDir, options || {});
});

ipcMain.handle('rimworld:uninstallMod', () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const paths = detected.rimworld.dataPaths;
  const modsDir =
    paths.modsDir ||
    (detected.rimworld.install.installDir ? path.join(detected.rimworld.install.installDir, 'Mods') : null);
  return rimworld.uninstallRimworldMod(modsDir, paths.configDir);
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
ipcMain.handle('satisfactory:overview', async () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const paths = detected.satisfactory.dataPaths;
  const installDir = detected.satisfactory.install.installDir;
  const overview = satisfactory.getOverview(
    paths.savesDir,
    paths.blueprintsDir,
    paths.configDir,
    installDir
  );
  const ficsitStatus = await ficsit.getStatus(app.getPath('userData'), installDir);
  const ownMod = satisfactoryMod.getInstalledStatus(installDir);
  return {
    ...overview,
    installDir,
    ficsitStatus,
    ownMod,
    categories: satisfactoryMod.RECIPE_CATEGORIES
  };
});

ipcMain.handle('games:openUrl', async (_event, url) => {
  if (typeof url === 'string' && /^https:\/\//i.test(url)) {
    await shell.openExternal(url);
    return true;
  }
  return false;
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

ipcMain.handle('satisfactory:sendCommand', async (_event, text) => {
  clipboard.writeText(String(text || ''));
  return satisfactory.sendInGameCommand(text);
});

ipcMain.handle('satisfactory:ficsitStatus', () => {
  const detected = getDetectedGames();
  return ficsit.getStatus(app.getPath('userData'), detected.satisfactory.install.installDir);
});

ipcMain.handle('satisfactory:recipes', () => {
  const detected = getDetectedGames();
  return satisfactoryMod.getRecipeCatalog(detected.satisfactory.install.installDir);
});

ipcMain.handle('satisfactory:installModPack', async (_event, payload) => {
  const settings = loadSettings();
  const sfCfg = settings.satisfactory || {};
  const modRefs = Array.isArray(payload)
    ? payload
    : payload?.modRefs || [
        'ContentLib',
        'UtilityMod',
        'EasyCheat',
        'ViewThroughCollectibles',
        'Cartograph',
        'PioneerCaveSurvey',
        'MapTeleport',
        'GamesOMGTeleport',
        'ShortenHardDriveResearch',
        'FlexSplines',
        'CurveBuilder',
        'AutoSort',
        'Togglepack'
      ];
  const categories = Array.isArray(payload) ? sfCfg.categories : payload?.categories || sfCfg.categories;
  const profileName = Array.isArray(payload) ? null : payload?.profileName || null;
  const mode = Array.isArray(payload) ? sfCfg.mode : payload?.mode || sfCfg.mode || 'rate';
  const targetPerMin = Array.isArray(payload)
    ? sfCfg.targetRatePerMin
    : Number(payload?.targetPerMin) || sfCfg.targetRatePerMin || 10000;
  const recipeOverrides = Array.isArray(payload)
    ? sfCfg.recipeOverrides
    : payload?.recipeOverrides || sfCfg.recipeOverrides || {};

  const detected = getDetectedGames();
  const installDir = detected.satisfactory.install.installDir;

  const emit = (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('satisfactory:installProgress', p);
    }
  };

  const syncRecommended = Boolean(!Array.isArray(payload) && payload?.syncRecommended);
  const res = await ficsit.installModPack(
    app.getPath('userData'),
    modRefs,
    installDir,
    emit,
    profileName,
    syncRecommended
  );

  emit({
    percent: 96,
    step: 'Installiere eigene ContentLib Maschinen-Mod...',
    log: '[GameForge] Schreibe Rezept-Patches nach FactoryGame\\Configs\\ContentLib\\RecipePatches...'
  });
  const deploy = satisfactoryMod.deployToGame(installDir, true, categories, mode, targetPerMin, recipeOverrides);

  emit({
    percent: 100,
    step: `Fertig! Alle Satisfactory-Mods & ${deploy.count || 0} Maschinen-Rezepte sind aktiv.`,
    log: `[Fertig] ${deploy.deployed ? `${deploy.count} Patches aktiv (${targetPerMin} / Min) in ${deploy.targetDir}` : deploy.reason}`
  });

  return { ...res, ownModDeploy: deploy };
});

ipcMain.handle('satisfactory:toggleMod', async (_event, payload = {}) => {
  const modRef = String(payload?.modRef || '').trim();
  if (!modRef) throw new Error('Kein Mod-Name angegeben.');
  const enabled = Boolean(payload?.enabled);
  const profileName = payload?.profileName || null;
  const detected = getDetectedGames();
  const installDir = detected.satisfactory.install.installDir;
  const emit = (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('satisfactory:installProgress', p);
    }
  };
  const removeFromProfile = Boolean(payload?.removeFromProfile);
  const res = await ficsit.toggleSingleMod(
    app.getPath('userData'),
    modRef,
    enabled,
    installDir,
    emit,
    profileName,
    removeFromProfile
  );
  diagnostics.recordAction('satisfactory:toggleMod', { modRef, enabled }, { success: res.success, profile: res.profile });
  return res;
});

ipcMain.handle('satisfactory:uninstallAllMods', async (_event, payload = {}) => {
  const detected = getDetectedGames();
  const installDir = detected.satisfactory.install.installDir;
  const emit = (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('satisfactory:installProgress', p);
    }
  };
  const res = await ficsit.uninstallAllMods(app.getPath('userData'), installDir, emit, payload?.profileName || null);
  satisfactoryMod.deployToGame(installDir, false);
  return res;
});

ipcMain.handle('satisfactory:verifyMods', () => {
  const detected = getDetectedGames();
  return ficsit.verifyMods(app.getPath('userData'), detected.satisfactory.install.installDir);
});

ipcMain.handle('satisfactory:repairMods', async (_event, payload = {}) => {
  const detected = getDetectedGames();
  const installDir = detected.satisfactory.install.installDir;
  const emit = (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('satisfactory:installProgress', p);
    }
  };
  const res = await ficsit.repairMods(app.getPath('userData'), installDir, emit, payload?.profileName || null);
  const ownStat = satisfactoryMod.getInstalledStatus(installDir);
  if (ownStat.installed) {
    const settings = loadSettings();
    const sfCfg = settings.satisfactory || {};
    satisfactoryMod.deployToGame(
      installDir,
      true,
      sfCfg.categories,
      sfCfg.mode || 'rate',
      sfCfg.targetRatePerMin || 10000,
      sfCfg.recipeOverrides || {}
    );
  }
  return res;
});

ipcMain.handle('satisfactory:toggleOwnMod', (_event, payload = {}) => {
  const settings = loadSettings();
  const sfCfg = settings.satisfactory || {};
  const detected = getDetectedGames();
  const res = satisfactoryMod.deployToGame(
    detected.satisfactory.install.installDir,
    Boolean(payload.enabled),
    payload.categories || sfCfg.categories,
    payload.mode || sfCfg.mode || 'rate',
    Number(payload.targetPerMin) || sfCfg.targetRatePerMin || 10000,
    payload.recipeOverrides || sfCfg.recipeOverrides || {},
    payload.byproductMode || sfCfg.byproductMode || 'normal'
  );
  diagnostics.recordAction('satisfactory:toggleOwnMod', payload, { deployed: res.deployed, count: res.count, targetPerMin: res.targetPerMin });
  return res;
});

ipcMain.handle('satisfactory:toggleFreeHub', (_event, enabled) => {
  const detected = getDetectedGames();
  const res = satisfactoryMod.deployFreeHubUnlocks(detected.satisfactory.install.installDir, Boolean(enabled));
  diagnostics.recordAction('satisfactory:toggleFreeHub', { enabled }, { deployed: res.deployed, count: res.count });
  return res;
});

ipcMain.handle('satisfactory:toggleFreeBuilding', (_event, enabled) => {
  const detected = getDetectedGames();
  const res = satisfactoryMod.deployFreeBuilding(detected.satisfactory.install.installDir, Boolean(enabled));
  diagnostics.recordAction('satisfactory:toggleFreeBuilding', { enabled }, { deployed: res.deployed, count: res.count });
  return res;
});

ipcMain.handle('satisfactory:checkOwnModUpdate', async () => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return satisfactoryMod.checkRemoteModUpdate(detected.satisfactory.install.installDir);
});

ipcMain.handle('satisfactory:updateOwnMod', async (_event, categories) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const emit = (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('satisfactory:installProgress', p);
    }
  };
  return satisfactoryMod.updateOwnModFromGitHub(detected.satisfactory.install.installDir, categories, emit);
});

ipcMain.handle('satisfactory:setVanilla', async (_event, vanilla) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const installDir = detected.satisfactory.install.installDir;
  const emit = (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('satisfactory:installProgress', p);
    }
  };
  if (vanilla) {
    satisfactoryMod.removeAllOwnMods(installDir);
  }
  return ficsit.setVanillaMode(app.getPath('userData'), installDir, Boolean(vanilla), emit);
});

ipcMain.handle('satisfactory:selectProfile', async (_event, profileName) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return ficsit.selectProfile(app.getPath('userData'), profileName, detected.satisfactory.install.installDir);
});

ipcMain.handle('satisfactory:createProfile', async (_event, profileName) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  return ficsit.createProfile(app.getPath('userData'), profileName, detected.satisfactory.install.installDir);
});

// GitHub Updater handlers
ipcMain.handle('updater:info', () => updater.getRepoInfo());
ipcMain.handle('updater:check', () => updater.checkForUpdates());
ipcMain.handle('updater:apply', async () => {
  const result = await updater.applyUpdate((progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:downloadProgress', progress);
    }
  });
  return result;
});
ipcMain.handle('updater:relaunch', () => {
  app.exit(0);
});

ipcMain.handle('updater:createShortcut', () => updater.createDesktopShortcut());
ipcMain.handle('updater:hasShortcut', () => updater.hasDesktopShortcut());
ipcMain.handle('overlay:test', (_event, payload) => {
  showInGameOverlay(payload?.gameName || 'Satisfactory', payload?.items || []);
  return true;
});

// Voluntary Bug Report & Game Logs Collector
ipcMain.handle('diagnostics:listLogs', () => {
  return diagnostics.listAvailableLogs();
});

ipcMain.handle('diagnostics:createReport', async (_event, payload) => {
  const settings = loadSettings();
  const detected = detector.detectAllGames(settings.customPaths || {});
  const sfInstall = detected.satisfactory.install.installDir;
  const ficsitStat = await ficsit.getStatus(app.getPath('userData'), sfInstall);
  const ownModStat = satisfactoryMod.getInstalledStatus(sfInstall);

  const activePatchSamples = [];
  let allPatchFiles = [];
  if (ownModStat.targetDir && fs.existsSync(ownModStat.targetDir)) {
    allPatchFiles = fs
      .readdirSync(ownModStat.targetDir)
      .filter((f) => f.startsWith('GameForge_Patch_') && f.endsWith('.json'));
    for (const f of allPatchFiles.slice(0, 10)) {
      try {
        activePatchSamples.push({
          file: f,
          content: fs.readFileSync(path.join(ownModStat.targetDir, f), 'utf8').trim()
        });
      } catch {}
    }
  }

  let installedMods = [];
  const modsDir = sfInstall ? path.join(sfInstall, 'FactoryGame', 'Mods') : null;
  if (modsDir && fs.existsSync(modsDir)) {
    try {
      installedMods = fs.readdirSync(modsDir);
    } catch {}
  }

  const report = diagnostics.createBugReport({
    title: payload?.title,
    game: payload?.game,
    description: payload?.description,
    includeLogs: payload?.includeLogs !== false,
    appVersion: updater.getLocalVersion(),
    diagnosticsSummary: {
      uiSnapshot: payload?.uiSnapshot || null,
      satisfactory: {
        found: detected.satisfactory.install.found,
        installDir: sfInstall,
        activeProfile: ficsitStat.activeProfile,
        profiles: ficsitStat.profiles,
        vanillaMode: ficsitStat.vanillaMode,
        installedMods,
        ownModRecipes: ownModStat.activeCount,
        allPatchFilesCount: allPatchFiles.length,
        allPatchFilesSample: allPatchFiles.slice(0, 25),
        freeHubActive: ownModStat.freeHubActive,
        freeBuildingActive: ownModStat.freeBuildingActive,
        savedSettings: settings.satisfactory,
        activePatchSamples
      },
      factorio: { found: detected.factorio.install.found },
      rimworld: { dataExists: detected.rimworld.dataExists }
    }
  });

  clipboard.writeText(report.fullReport);

  let ntfyResult = null;
  if (payload?.sendDirect) {
    const ntfyPayload = {
      title: payload?.title,
      game: payload?.game,
      description: payload?.description,
      reportFile: report.reportFile,
      fullReport: report.fullReport
    };
    try {
      ntfyResult = await diagnostics.sendToNtfy(ntfyPayload);
      await diagnostics.flushPendingReports();
    } catch (err) {
      diagnostics.recordError('diagnostics:sendToNtfy', err);
      diagnostics.queuePendingReport(ntfyPayload);
      ntfyResult = { sent: false, queued: true, error: err.message };
    }
  }

  if (payload?.openGithub) {
    await shell.openExternal(report.githubIssueUrl);
  }
  if (payload?.openFolder) {
    await shell.openPath(report.reportsDir);
  }

  return {
    reportFile: report.reportFile,
    reportsDir: report.reportsDir,
    collectedLogs: report.collectedLogs,
    githubIssueUrl: report.githubIssueUrl,
    ntfyResult
  };
});
