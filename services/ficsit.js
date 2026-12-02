const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawn } = require('child_process');

const FICSIT_RELEASE_URL =
  'https://github.com/satisfactorymodding/ficsit-cli/releases/download/v0.7.1/ficsit_windows_amd64.exe';

// Verified exact mod_reference IDs from https://api.ficsit.app/v2/query
const RECOMMENDED_MODS = [
  {
    ref: 'ContentLib',
    name: 'ContentLib',
    desc: 'Laedt unsere 17 eigenen GameForge-Rezept-Patches fuer normale Maschinen (0 Material & 0.1s Zeit)'
  },
  {
    ref: 'UtilityMod',
    name: 'Pak Utility Mod',
    desc: 'Aktiviert !god, !fly, !nocost, !nopower, !nofalldamage und !give im Chat'
  },
  {
    ref: 'EasyCheat',
    name: 'EasyCheat',
    desc: 'In-Game Cheat-Menue, Item-Spawner & God-Mode'
  }
];

function getBinPath(userDataDir) {
  return path.join(userDataDir, 'bin', 'ficsit.exe');
}

function getFicsitConfigDir() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'ficsit');
}

function downloadFile(url, destPath, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    const request = (targetUrl, redirects = 0) => {
      if (redirects > 5) return reject(new Error('Zu viele Weiterleitungen beim Download.'));
      https
        .get(targetUrl, { headers: { 'User-Agent': 'GameForge-Companion' } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume();
            return request(res.headers.location, redirects + 1);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return reject(new Error(`Download fehlgeschlagen (HTTP ${res.statusCode}).`));
          }

          const total = parseInt(res.headers['content-length'] || '0', 10);
          let received = 0;
          let lastPct = -1;

          const tmpPath = `${destPath}.tmp`;
          const file = fs.createWriteStream(tmpPath);

          res.on('data', (chunk) => {
            received += chunk.length;
            if (total > 0) {
              const pct = Math.min(100, Math.floor((received / total) * 100));
              if (pct !== lastPct && (pct % 5 === 0 || pct === 100)) {
                lastPct = pct;
                onProgress(pct, received, total);
              }
            }
          });

          res.pipe(file);
          file.on('finish', () => {
            file.close(() => {
              if (fs.existsSync(destPath)) {
                try { fs.unlinkSync(destPath); } catch {}
              }
              fs.renameSync(tmpPath, destPath);
              resolve(destPath);
            });
          });
          file.on('error', (err) => {
            try { fs.unlinkSync(tmpPath); } catch {}
            reject(err);
          });
        })
        .on('error', reject);
    };

    request(url);
  });
}

async function ensureCli(userDataDir, emit = () => {}) {
  const binPath = getBinPath(userDataDir);
  if (fs.existsSync(binPath)) {
    emit({ percent: 35, step: 'ficsit-cli bereits vorhanden.', log: `[OK] ficsit.exe gefunden: ${binPath}` });
    return binPath;
  }

  emit({ percent: 5, step: 'Lade ficsit-cli (v0.7.1) herunter...', log: `[Download] ${FICSIT_RELEASE_URL}` });
  await downloadFile(FICSIT_RELEASE_URL, binPath, (pct, rec, tot) => {
    const mbRec = (rec / (1024 * 1024)).toFixed(1);
    const mbTot = (tot / (1024 * 1024)).toFixed(1);
    const scaled = 5 + Math.floor(pct * 0.3); // 5% -> 35%
    emit({
      percent: scaled,
      step: `Lade ficsit-cli herunter (${mbRec} / ${mbTot} MB)...`,
      log: pct % 25 === 0 ? `[Download] ficsit-cli ${pct}% (${mbRec} MB)` : null
    });
  });

  emit({ percent: 35, step: 'ficsit-cli heruntergeladen.', log: `[OK] Gespeichert unter ${binPath}` });
  return binPath;
}

function runCliStreaming(binPath, args, onLine = () => {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binPath, args, { windowsHide: true });
    let combined = '';

    const handleChunk = (data) => {
      const text = data.toString('utf8');
      combined += text;
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line) onLine(line);
      }
    };

    child.stdout.on('data', handleChunk);
    child.stderr.on('data', handleChunk);

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolve(combined.trim());
      } else {
        reject(new Error(combined.trim() || `ficsit-cli beendet mit Code ${code}`));
      }
    });
  });
}

function writeFicsitProfile(modRefs) {
  const cfgDir = getFicsitConfigDir();
  fs.mkdirSync(cfgDir, { recursive: true });
  const profilesPath = path.join(cfgDir, 'profiles.json');

  let data = {
    profiles: {
      Default: {
        mods: {},
        name: 'Default',
        required_targets: null
      }
    },
    selected_profile: 'Default',
    version: 0
  };

  if (fs.existsSync(profilesPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(profilesPath, 'utf8').replace(/^\uFEFF/, ''));
      if (parsed && parsed.profiles) {
        data = parsed;
      }
    } catch {
      // recreate clean profiles.json
    }
  }

  if (!data.profiles.Default) {
    data.profiles.Default = { mods: {}, name: 'Default', required_targets: null };
  }
  if (!data.profiles.Default.mods || typeof data.profiles.Default.mods !== 'object') {
    data.profiles.Default.mods = {};
  }

  // Remove legacy invalid mod reference if present from older versions
  delete data.profiles.Default.mods.ItemDispenser;

  for (const ref of modRefs) {
    data.profiles.Default.mods[ref] = { version: '>=0.0.0', enabled: true };
  }
  data.selected_profile = 'Default';

  fs.writeFileSync(profilesPath, JSON.stringify(data, null, 2), 'utf8');
  return profilesPath;
}

async function getStatus(userDataDir) {
  const binPath = getBinPath(userDataDir);
  return {
    cliInstalled: fs.existsSync(binPath),
    binPath,
    recommendedMods: RECOMMENDED_MODS
  };
}

async function installModPack(
  userDataDir,
  modRefs = ['ContentLib', 'UtilityMod', 'EasyCheat'],
  installDir = null,
  emit = () => {}
) {
  const logs = [];
  const push = (payload) => {
    if (payload.log) logs.push(payload.log);
    emit(payload);
  };

  const binPath = await ensureCli(userDataDir, push);

  push({
    percent: 45,
    step: `Schreibe Mod-Profil (${modRefs.join(', ')})...`,
    log: `[Profil] Aktiviere Mods: ${modRefs.join(', ')}`
  });
  const profilesPath = writeFicsitProfile(modRefs);
  push({ percent: 50, step: 'Mod-Profil gespeichert.', log: `[OK] ${profilesPath}` });

  if (installDir && fs.existsSync(installDir)) {
    push({
      percent: 58,
      step: 'Registriere Satisfactory-Installationsordner...',
      log: `[Install] ficsit installation add "${installDir}"`
    });
    try {
      await runCliStreaming(binPath, ['installation', 'add', installDir], (line) => {
        push({ percent: 60, step: 'Satisfactory-Ordner registriert.', log: line });
      });
    } catch (err) {
      // Already registered is fine
      push({ percent: 60, step: 'Satisfactory-Ordner geprueft.', log: `[Info] ${err.message}` });
    }
  } else {
    throw new Error(
      'Satisfactory-Installationsordner wurde noch nicht gefunden. Bitte waehle oben ueber "Spiel-Ordner" deinen Satisfactory-Ordner (mit FactoryGame.exe) aus.'
    );
  }

  push({
    percent: 68,
    step: 'Lade SML + Mods von ficsit.app herunter & installiere...',
    log: '[Apply] Starte ficsit apply (laedt SML, ContentLib, UtilityMod, EasyCheat)...'
  });

  await runCliStreaming(binPath, ['apply'], (line) => {
    push({
      percent: 82,
      step: 'Installiere Mods in FactoryGame\\Mods...',
      log: line
    });
  });

  push({
    percent: 92,
    step: 'SML & Mods erfolgreich installiert!',
    log: '[OK] ficsit apply abgeschlossen.'
  });

  return {
    success: true,
    mods: modRefs,
    logs
  };
}

module.exports = {
  RECOMMENDED_MODS,
  getStatus,
  ensureCli,
  installModPack
};
