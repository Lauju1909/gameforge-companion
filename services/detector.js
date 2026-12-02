const fs = require('fs');
const path = require('path');
const os = require('os');

const STEAM_APP_IDS = {
  satisfactory: '526870',
  factorio: '427520',
  rimworld: '294100'
};

const GAME_EXE_CANDIDATES = {
  satisfactory: [
    'FactoryGameSteam.exe',
    'FactoryGame.exe'
  ],
  factorio: [
    path.join('bin', 'x64', 'factorio.exe')
  ],
  rimworld: [
    'RimWorldWin64.exe'
  ]
};

const GAME_FOLDER_NAMES = {
  satisfactory: 'Satisfactory',
  factorio: 'Factorio',
  rimworld: 'RimWorld'
};

function getSteamLibraries() {
  const roots = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\SteamLibrary'
  ];

  const libs = new Set();

  for (const root of roots) {
    if (fs.existsSync(root)) {
      libs.add(root);
      const vdfPath = path.join(root, 'steamapps', 'libraryfolders.vdf');
      if (fs.existsSync(vdfPath)) {
        try {
          const content = fs.readFileSync(vdfPath, 'utf8');
          const matches = content.matchAll(/"path"\s+"([^"]+)"/g);
          for (const m of matches) {
            const p = m[1].replace(/\\\\/g, '\\');
            if (fs.existsSync(p)) {
              libs.add(p);
            }
          }
        } catch {
          // ignore parse errors
        }
      }
    }
  }

  return Array.from(libs);
}

function findGameExecutable(gameId) {
  const libraries = getSteamLibraries();
  const folderName = GAME_FOLDER_NAMES[gameId];
  const exeCandidates = GAME_EXE_CANDIDATES[gameId] || [];

  for (const lib of libraries) {
    const baseDir = path.join(lib, 'steamapps', 'common', folderName);
    for (const relExe of exeCandidates) {
      const fullPath = path.join(baseDir, relExe);
      if (fs.existsSync(fullPath)) {
        return {
          found: true,
          installDir: baseDir,
          exePath: fullPath,
          steamAppId: STEAM_APP_IDS[gameId]
        };
      }
    }
  }

  return {
    found: false,
    installDir: null,
    exePath: null,
    steamAppId: STEAM_APP_IDS[gameId]
  };
}

function getDefaultDataPaths() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const localLow = path.join(os.homedir(), 'AppData', 'LocalLow');

  const satisfactoryBase = path.join(localAppData, 'FactoryGame', 'Saved');
  const factorioBase = path.join(appData, 'Factorio');
  const rimworldBase = path.join(localLow, 'Ludeon Studios', 'RimWorld by Ludeon Studios');

  return {
    satisfactory: {
      baseDir: satisfactoryBase,
      savesDir: path.join(satisfactoryBase, 'SaveGames'),
      blueprintsDir: path.join(satisfactoryBase, 'SaveGames', 'blueprints'),
      configDir: path.join(satisfactoryBase, 'Config', 'Windows')
    },
    factorio: {
      baseDir: factorioBase,
      modsDir: path.join(factorioBase, 'mods'),
      savesDir: path.join(factorioBase, 'saves')
    },
    rimworld: {
      baseDir: rimworldBase,
      savesDir: path.join(rimworldBase, 'Saves'),
      configDir: path.join(rimworldBase, 'Config'),
      prefsFile: path.join(rimworldBase, 'Config', 'Prefs.xml')
    }
  };
}

function detectAllGames(customPaths = {}) {
  const defaults = getDefaultDataPaths();
  const result = {};

  for (const gameId of ['satisfactory', 'factorio', 'rimworld']) {
    const install = findGameExecutable(gameId);
    const custom = customPaths[gameId] || {};
    if (custom.installDir && fs.existsSync(custom.installDir)) {
      install.installDir = custom.installDir;
      install.found = true;
      for (const relExe of GAME_EXE_CANDIDATES[gameId] || []) {
        const candidate = path.join(custom.installDir, relExe);
        if (fs.existsSync(candidate)) {
          install.exePath = candidate;
          break;
        }
      }
    }
    const dataPaths = { ...defaults[gameId], ...custom };

    result[gameId] = {
      id: gameId,
      install,
      dataPaths,
      dataExists: fs.existsSync(dataPaths.baseDir) || fs.existsSync(dataPaths.savesDir)
    };
  }

  return result;
}

module.exports = {
  STEAM_APP_IDS,
  detectAllGames,
  getDefaultDataPaths
};
