const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawn } = require('child_process');

const FICSIT_RELEASE_URL =
  'https://github.com/satisfactorymodding/ficsit-cli/releases/download/v0.7.1/ficsit_windows_amd64.exe';

const RECOMMENDED_MODS = [
  {
    ref: 'ContentLib',
    name: 'ContentLib',
    desc: 'Laedt unsere eigenen GameForge-Rezept-Patches fuer normale Maschinen (0 Material & 0.1s Zeit)'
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
  },
  {
    ref: 'ViewThroughCollectibles',
    name: 'View-through Collectibles (Karten-Radar)',
    desc: 'Zeigt Somersloops, Mercer-Sphaeren, Kraftschnecken & Absturzstellen (Festplatten) auf der Karte, dem Kompass und durch Waende an'
  },
  {
    ref: 'PioneerCaveSurvey',
    name: 'Pioneer Cave Survey (Hoehlen-Scanner)',
    desc: 'Fuegt ca. 150 Hoehleneingaenge zum Objekt-Scanner hinzu (piept immer schneller in der Naehe eines Eingangs)'
  },
  {
    ref: 'MapTeleport',
    name: 'Map Teleport (Karten-Klick-Teleport)',
    desc: 'Karte (M) oeffnen und mit Shift + Linksklick (oder Strg + Klick) auf eine aufgedeckte Stelle teleportieren'
  },
  {
    ref: 'GamesOMGTeleport',
    name: 'Schnecken- & Fundort-Teleporter (F9)',
    desc: 'Druecke F9 fuer jede Schnecke, Somersloop, Mercer-Sphaere & Festplatte – anklicken und exakt daneben stehen (F10 = zurueck)'
  },
  {
    ref: 'ShortenHardDriveResearch',
    name: 'Festplatten-Forschung verkuerzen',
    desc: 'Verkuerzt die Festplatten-Analyse in der MAM (z. B. auf wenige Sekunden statt 10 Minuten)'
  },
  {
    ref: 'FlexSplines',
    name: 'Laengere Baender & Rohre (Flex Splines)',
    desc: 'Erlaubt deutlich laengere und flexiblere Foerderbaender, Rohre, Gleise, Stromleitungen & Hypertubes'
  },
  {
    ref: 'AutoSort',
    name: 'Inventar automatisch sortieren (Auto-Sort)',
    desc: 'Sortiert dein Inventar automatisch jedes Mal sauber, wenn du es oeffnest'
  },
  {
    ref: 'Togglepack',
    name: 'Jetpack & Hoverpack per Taste wechseln',
    desc: 'Wechselt mit nur einer Taste sofort zwischen Jetpack und Hoverpack hin und her'
  }
];

function getBinPath(userDataDir) {
  return path.join(userDataDir, 'bin', 'ficsit.exe');
}

function getFicsitConfigDir() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'ficsit');
}

function normalizeWinPath(p) {
  return path.resolve(String(p || '')).toLowerCase().replace(/[\\/]+$/, '');
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function findExistingInstallation(installDir) {
  const cfgPath = path.join(getFicsitConfigDir(), 'installations.json');
  const data = readJsonSafe(cfgPath);
  if (!data || !Array.isArray(data.installations)) return null;
  const target = normalizeWinPath(installDir);
  return data.installations.find((inst) => normalizeWinPath(inst.path) === target) || null;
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
    emit({ percent: 30, step: 'ficsit-cli bereit.', log: `[OK] ficsit.exe vorhanden` });
    return binPath;
  }

  emit({ percent: 5, step: 'Lade ficsit-cli (v0.7.1) herunter...', log: `[Download] ${FICSIT_RELEASE_URL}` });
  await downloadFile(FICSIT_RELEASE_URL, binPath, (pct, rec, tot) => {
    const mbRec = (rec / (1024 * 1024)).toFixed(1);
    const mbTot = (tot / (1024 * 1024)).toFixed(1);
    const scaled = 5 + Math.floor(pct * 0.25);
    emit({
      percent: scaled,
      step: `Lade ficsit-cli herunter (${mbRec} / ${mbTot} MB)...`,
      log: pct % 25 === 0 ? `[Download] ficsit-cli ${pct}% (${mbRec} MB)` : null
    });
  });

  emit({ percent: 30, step: 'ficsit-cli heruntergeladen.', log: `[OK] Gespeichert unter ${binPath}` });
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

// SMM-safe: preserves user's active profile & all other existing mods!
function updateFicsitProfile(modRefs, profileName = 'Default', enabled = true) {
  const cfgDir = getFicsitConfigDir();
  fs.mkdirSync(cfgDir, { recursive: true });
  const profilesPath = path.join(cfgDir, 'profiles.json');

  let data = readJsonSafe(profilesPath) || {
    profiles: {},
    selected_profile: profileName,
    version: 0
  };

  if (!data.profiles || typeof data.profiles !== 'object') {
    data.profiles = {};
  }
  if (!data.profiles[profileName]) {
    data.profiles[profileName] = { mods: {}, name: profileName, required_targets: null };
  }
  if (!data.profiles[profileName].mods || typeof data.profiles[profileName].mods !== 'object') {
    data.profiles[profileName].mods = {};
  }

  // Always clean legacy invalid mod reference if present
  delete data.profiles[profileName].mods.ItemDispenser;

  for (const ref of modRefs) {
    if (enabled) {
      data.profiles[profileName].mods[ref] = { version: '>=0.0.0', enabled: true };
    } else if (data.profiles[profileName].mods[ref]) {
      data.profiles[profileName].mods[ref].enabled = false;
    }
  }

  if (!data.selected_profile) {
    data.selected_profile = profileName;
  }

  fs.writeFileSync(profilesPath, JSON.stringify(data, null, 2), 'utf8');
  return { profilesPath, profileName };
}

function listProfiles() {
  const profilesPath = path.join(getFicsitConfigDir(), 'profiles.json');
  const data = readJsonSafe(profilesPath);
  if (!data || !data.profiles || typeof data.profiles !== 'object') {
    return { profiles: ['Default'], selectedProfile: 'Default' };
  }
  const names = Object.keys(data.profiles);
  if (!names.length) names.push('Default');
  return {
    profiles: names,
    selectedProfile: data.selected_profile && names.includes(data.selected_profile) ? data.selected_profile : names[0]
  };
}

async function selectProfile(_userDataDir, profileName, installDir = null) {
  const cleanName = String(profileName || '').trim();
  if (!cleanName) throw new Error('Ungueltiger Profilname.');

  const cfgDir = getFicsitConfigDir();
  fs.mkdirSync(cfgDir, { recursive: true });
  const profilesPath = path.join(cfgDir, 'profiles.json');

  let data = readJsonSafe(profilesPath) || { profiles: {}, selected_profile: cleanName, version: 0 };
  if (!data.profiles || typeof data.profiles !== 'object') data.profiles = {};
  if (!data.profiles[cleanName]) {
    data.profiles[cleanName] = { mods: {}, name: cleanName, required_targets: null };
  }
  data.selected_profile = cleanName;
  fs.writeFileSync(profilesPath, JSON.stringify(data, null, 2), 'utf8');

  if (installDir) {
    const instPath = path.join(cfgDir, 'installations.json');
    const instData = readJsonSafe(instPath);
    if (instData && Array.isArray(instData.installations)) {
      const target = normalizeWinPath(installDir);
      const match = instData.installations.find((i) => normalizeWinPath(i.path) === target);
      if (match) {
        match.profile = cleanName;
        fs.writeFileSync(instPath, JSON.stringify(instData, null, 2), 'utf8');
      }
    }
  }

  return listProfiles();
}

async function createProfile(userDataDir, profileName, installDir = null) {
  const cleanName = String(profileName || '').trim();
  if (!cleanName) throw new Error('Bitte einen Profilnamen eingeben.');
  if (cleanName.length > 40) throw new Error('Profilname ist zu lang (max. 40 Zeichen).');
  return selectProfile(userDataDir, cleanName, installDir);
}

async function getStatus(userDataDir, installDir = null) {
  const binPath = getBinPath(userDataDir);
  const existing = installDir ? findExistingInstallation(installDir) : null;
  const prof = listProfiles();
  const activeProfile = existing?.profile || prof.selectedProfile || 'Default';
  const profilesData = readJsonSafe(path.join(getFicsitConfigDir(), 'profiles.json'));
  const profileMods = profilesData?.profiles?.[activeProfile]?.mods || {};
  const vanillaMode = Boolean(existing?.vanilla);
  const isModActive = (modRef) => {
    if (vanillaMode) return false;
    const inProfile = Boolean(profileMods[modRef]?.enabled);
    const inFolder = Boolean(
      installDir && fs.existsSync(path.join(installDir, 'FactoryGame', 'Mods', modRef))
    );
    return inProfile || inFolder;
  };
  return {
    cliInstalled: fs.existsSync(binPath),
    binPath,
    registeredInFicsit: Boolean(existing),
    activeProfile,
    profiles: prof.profiles,
    vanillaMode,
    collectiblesMapActive: isModActive('ViewThroughCollectibles'),
    caveSurveyActive: isModActive('PioneerCaveSurvey'),
    mapTeleportActive: isModActive('MapTeleport'),
    itemTeleportActive: isModActive('GamesOMGTeleport'),
    shortHardDriveActive: isModActive('ShortenHardDriveResearch'),
    flexSplinesActive: isModActive('FlexSplines'),
    autoSortActive: isModActive('AutoSort'),
    togglepackActive: isModActive('Togglepack'),
    recommendedMods: RECOMMENDED_MODS
  };
}

async function installModPack(
  userDataDir,
  modRefs = ['ContentLib', 'UtilityMod', 'EasyCheat'],
  installDir = null,
  emit = () => {},
  requestedProfile = null
) {
  if (!installDir || !fs.existsSync(installDir)) {
    throw new Error(
      'Satisfactory-Installationsordner wurde noch nicht gefunden. Bitte waehle oben ueber "Spiel-Ordner" deinen Satisfactory-Ordner aus.'
    );
  }

  const logs = [];
  const push = (payload) => {
    if (payload.log) logs.push(payload.log);
    emit(payload);
  };

  const binPath = await ensureCli(userDataDir, push);

  // Detect if SMM or ficsit-cli already registered this Satisfactory installation
  let existing = findExistingInstallation(installDir);
  const activeProfile = String(requestedProfile || existing?.profile || listProfiles().selectedProfile || 'Default').trim();

  if (existing) {
    push({
      percent: 40,
      step: `Bestehende Mod-Manager-Installation erkannt (Profil: ${activeProfile}).`,
      log: `[SMM-Kompatibel] Installation bereits registriert (Profil: "${activeProfile}"). Andere Mods bleiben erhalten.`
    });
    if (existing.profile !== activeProfile) {
      await selectProfile(userDataDir, activeProfile, installDir);
      push({ percent: 44, step: `Profil auf "${activeProfile}" gewechselt.`, log: `[Profil] Aktives Profil -> "${activeProfile}"` });
    }
  } else {
    push({
      percent: 40,
      step: 'Registriere Satisfactory-Installationsordner...',
      log: `[Install] Registriere "${installDir}" mit Profil "${activeProfile}"`
    });
    await runCliStreaming(binPath, ['installation', 'add', installDir, activeProfile], (line) => {
      push({ percent: 45, step: 'Satisfactory-Ordner registriert.', log: line });
    });
    existing = findExistingInstallation(installDir);
  }

  // Ensure vanilla mode is OFF so mods actually load
  if (existing && existing.vanilla) {
    push({ percent: 50, step: 'Deaktiviere Vanilla-Modus (aktiviere Mods)...', log: '[Mod-Modus] set-vanilla --off' });
    await runCliStreaming(binPath, ['installation', 'set-vanilla', installDir, '--off'], (line) => {
      push({ percent: 52, step: 'Mod-Modus aktiviert.', log: line });
    });
  }

  push({
    percent: 58,
    step: `Aktualisiere Profil "${activeProfile}" (${modRefs.join(', ')})...`,
    log: `[Profil] Aktiviere ${modRefs.join(', ')} in "${activeProfile}"`
  });
  updateFicsitProfile(modRefs, activeProfile, true);

  push({
    percent: 68,
    step: 'Lade SML + Mods von ficsit.app herunter & installiere...',
    log: '[Apply] Starte ficsit apply...'
  });

  await runCliStreaming(binPath, ['apply'], (line) => {
    push({
      percent: 84,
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
    profile: activeProfile,
    mods: modRefs,
    logs
  };
}

// Cleanly switches Satisfactory back to 100% Vanilla without breaking existing SMM profiles
async function setVanillaMode(userDataDir, installDir, vanilla = true, emit = () => {}) {
  if (!installDir || !fs.existsSync(installDir)) {
    return { vanilla, skipped: true, reason: 'Kein Satisfactory-Ordner gefunden.' };
  }

  const binPath = await ensureCli(userDataDir, emit);
  const existing = findExistingInstallation(installDir);

  if (!existing) {
    return { vanilla, skipped: true, reason: 'Keine Mod-Installation registriert (bereits Vanilla).' };
  }

  const args = vanilla
    ? ['installation', 'set-vanilla', installDir]
    : ['installation', 'set-vanilla', installDir, '--off'];

  emit({
    percent: 40,
    step: vanilla ? 'Schalte auf 100% Vanilla-Modus um...' : 'Aktiviere Mod-Modus wieder...',
    log: `[Vanilla] ficsit ${args.join(' ')}`
  });

  await runCliStreaming(binPath, args, (line) => {
    emit({ percent: 60, step: 'Wende Status an...', log: line });
  });

  await runCliStreaming(binPath, ['apply'], (line) => {
    emit({ percent: 85, step: vanilla ? 'Entferne aktive Mods sauber...' : 'Stelle Mods wieder her...', log: line });
  });

  emit({
    percent: 100,
    step: vanilla ? 'Satisfactory ist jetzt wieder 100% Vanilla!' : 'Satisfactory Mods sind wieder aktiv!',
    log: `[OK] Status: ${vanilla ? 'Vanilla (alle Mods aus)' : 'Mods aktiv'}`
  });

  return { vanilla, success: true };
}

async function toggleSingleMod(
  userDataDir,
  modRef,
  enabled = true,
  installDir = null,
  emit = () => {},
  requestedProfile = null
) {
  if (!installDir || !fs.existsSync(installDir)) {
    throw new Error(
      'Satisfactory-Installationsordner wurde noch nicht gefunden. Bitte waehle oben ueber "Satisfactory-Ordner waehlen" deinen Spiel-Ordner aus.'
    );
  }
  const cleanRef = String(modRef || '').trim();
  if (!cleanRef) throw new Error('Kein Mod-Name angegeben.');

  const logs = [];
  const push = (payload) => {
    if (payload.log) logs.push(payload.log);
    emit(payload);
  };

  const binPath = await ensureCli(userDataDir, push);
  let existing = findExistingInstallation(installDir);
  const activeProfile = String(requestedProfile || existing?.profile || listProfiles().selectedProfile || 'Default').trim();

  if (!existing) {
    push({
      percent: 40,
      step: 'Registriere Satisfactory-Installationsordner...',
      log: `[Install] Registriere "${installDir}" mit Profil "${activeProfile}"`
    });
    await runCliStreaming(binPath, ['installation', 'add', installDir, activeProfile], (line) => {
      push({ percent: 46, step: 'Satisfactory-Ordner registriert.', log: line });
    });
    existing = findExistingInstallation(installDir);
  }

  if (enabled && existing && existing.vanilla) {
    push({ percent: 52, step: 'Aktiviere Mod-Modus (Vanilla aus)...', log: '[Mod-Modus] set-vanilla --off' });
    await runCliStreaming(binPath, ['installation', 'set-vanilla', installDir, '--off'], (line) => {
      push({ percent: 56, step: 'Mod-Modus aktiviert.', log: line });
    });
  }

  push({
    percent: 64,
    step: enabled
      ? `Aktiviere "${cleanRef}" im Profil "${activeProfile}"...`
      : `Deaktiviere "${cleanRef}" im Profil "${activeProfile}"...`,
    log: `[Profil] ${cleanRef} -> ${enabled ? 'AN' : 'AUS'} (${activeProfile})`
  });
  updateFicsitProfile([cleanRef], activeProfile, enabled);

  push({
    percent: 76,
    step: enabled ? `Lade & installiere ${cleanRef} von ficsit.app...` : `Entferne ${cleanRef} sauber...`,
    log: '[Apply] Starte ficsit apply...'
  });
  await runCliStreaming(binPath, ['apply'], (line) => {
    push({ percent: 90, step: 'Aktualisiere Mods in FactoryGame\\Mods...', log: line });
  });

  push({
    percent: 100,
    step: enabled ? `${cleanRef} ist jetzt aktiv!` : `${cleanRef} wurde sauber deaktiviert!`,
    log: `[OK] ${cleanRef} -> ${enabled ? 'aktiv' : 'aus'}`
  });

  return { success: true, modRef: cleanRef, enabled, profile: activeProfile, logs };
}

module.exports = {
  RECOMMENDED_MODS,
  listProfiles,
  selectProfile,
  createProfile,
  getStatus,
  ensureCli,
  installModPack,
  toggleSingleMod,
  setVanillaMode
};
