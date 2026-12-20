const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawn } = require('child_process');

const IS_LINUX = process.platform === 'linux';
const FICSIT_RELEASE_URL = IS_LINUX
  ? process.arch === 'arm64'
    ? 'https://github.com/satisfactorymodding/ficsit-cli/releases/download/v0.7.1/ficsit_linux_arm64'
    : 'https://github.com/satisfactorymodding/ficsit-cli/releases/download/v0.7.1/ficsit_linux_amd64'
  : 'https://github.com/satisfactorymodding/ficsit-cli/releases/download/v0.7.1/ficsit_windows_amd64.exe';

const RECOMMENDED_MODS = [
  {
    ref: 'ContentLib',
    name: 'Maschinen-Turbo & Rezepte (ContentLib)',
    desc: 'Wofuer: Wird fuer deinen Maschinen-Turbo (Tab 2), kostenloses Bauen und kostenlose HUB/MAM-Freischaltungen gebraucht.',
    timing: 'Vor Spielstart',
    core: true
  },
  {
    ref: 'UtilityMod',
    name: 'Live-Cheats & Befehle (Pak Utility Mod)',
    desc: 'Wofuer: Schaltet alle Live-Tasten frei (Alt+F1 bis Alt+F6: Kostenlos bauen, God-Mode, Fliegen, Kein Strom, Weltkarte aufdecken, Item-Spawner).',
    timing: 'Live im Spiel',
    core: true
  },
  {
    ref: 'EasyCheat',
    name: 'In-Game Cheat-Menue (EasyCheat)',
    desc: 'Wofuer: Oeffnet direkt im Spiel ein zusaetzliches Cheat-Menue (im Chat /c w tippen) fuer Items, Tageszeit und Teleport.',
    timing: 'Live im Spiel',
    core: true
  },
  {
    ref: 'Cartograph',
    name: 'Gebaude & Fabriken auf der Karte (Cartograph)',
    desc: 'Wofuer: Zeigt alle deine gebauten Fabriken, Maschinen, Fundamente und Foerderbaender direkt auf der In-Game-Karte (M) an.',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'ViewThroughCollectibles',
    name: 'Schnecken, Somersloops & Festplatten sehen',
    desc: 'Wofuer: Zeigt Kraftschnecken, Somersloops, Mercer-Sphaeren & Absturzstellen auf der Karte (M), dem Kompass und durch Waende an.',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'PioneerCaveSurvey',
    name: 'Hoehleneingaenge mit Scanner finden',
    desc: 'Wofuer: Dein Objekt-Scanner piept in der Naehe von ca. 150 Hoehleneingaengen immer schneller (im MAM unter „Caving“ freischalten).',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'MapTeleport',
    name: 'Auf Karte klicken & hinteleportieren',
    desc: 'Wofuer: Karte (M) oeffnen und mit Shift + Linksklick auf eine aufgedeckte Stelle klicken, um direkt dorthin zu teleportieren.',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'GamesOMGTeleport',
    name: 'Schnecken- & Hoehlen-Teleporter (F9)',
    desc: 'Wofuer: Im Spiel F9 druecken, eine Schnecke, Somersloop oder Festplatte anklicken und sofort daneben stehen (auch in Hoehlen; F10 = zurueck).',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'ShortenHardDriveResearch',
    name: 'Festplatten-Analyse verkuerzen',
    desc: 'Wofuer: Verkuerzt die 10-Minuten-Wartezeit bei Festplatten in der MAM (unter ESC -> Optionen -> Mods bis auf „sofort“ einstellbar).',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'FlexSplines',
    name: 'Laengere Foerderbaender & Rohre (Flex Splines)',
    desc: 'Wofuer: Erlaubt viel laengere Foerderbaender, Rohre, Gleise, Stromleitungen & Hypertubes am Stueck.',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'CurveBuilder',
    name: 'Kurven & Kreise bauen (Curve Builder)',
    desc: 'Wofuer: Beim Bauen von Fundamenten Taste R druecken und „Curve“ waehlen, um runde Kurven & Kreise zu ziehen.',
    warning: 'Hinweis: Fuegt dem Spiel neue Bau-Funktionen/Sachen hinzu (nach grossen Spiel-Updates ggf. kurz pausiert, bis die Mod aktualisiert ist).',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'AutoSort',
    name: 'Inventar automatisch aufraeumen (Auto-Sort)',
    desc: 'Wofuer: Sortiert dein Inventar automatisch jedes Mal sauber, sobald du es oeffnest.',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'Togglepack',
    name: 'Jetpack & Hoverpack per Taste wechseln',
    desc: 'Wofuer: Wechselt mit nur einer Taste sofort zwischen Jetpack und Hoverpack hin und her.',
    timing: 'Vor Spielstart',
    core: false
  },
  {
    ref: 'GameForgeHotel',
    name: 'Hotel, Restaurant & Weihnachten (GameForgeHotel)',
    desc: 'Wofuer: 23 interagierbare Hotel-, Restaurant- und Weihnachtsmoebel komplett auf Deutsch (Betten, Stuehle, Sofa, gedeckte Tische mit Essen, Kamin, Weihnachtsbaum, Schneemann, Geschenke, Adventskranz, Lampen & Lichterketten).',
    warning: 'Hinweis: Fuegt dem Spiel eigene Moebel hinzu (bei grossen Spiel-Updates ueber GameForge aktualisieren).',
    timing: 'Vor Spielstart',
    core: false,
    bundled: true,
    zipFile: 'GameForgeHotel-Windows.zip'
  }
];

function getBinPath(userDataDir) {
  return path.join(userDataDir, 'bin', IS_LINUX ? 'ficsit' : 'ficsit.exe');
}

function getFicsitConfigDir() {
  if (IS_LINUX) {
    const home = os.homedir();
    const nativeDir = path.join(home, '.local', 'share', 'ficsit');
    const flatpakDir = path.join(home, '.var', 'app', 'com.ficsit.SatisfactoryModManager', 'data', 'ficsit');
    if (!fs.existsSync(path.join(nativeDir, 'profiles.json')) && fs.existsSync(path.join(flatpakDir, 'profiles.json'))) {
      return flatpakDir;
    }
    return nativeDir;
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'ficsit');
}

function normalizeWinPath(p) {
  const resolved = path.resolve(String(p || '')).replace(/[\\/]+$/, '');
  return IS_LINUX ? resolved : resolved.toLowerCase();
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
  if (IS_LINUX) {
    try { fs.chmodSync(binPath, 0o755); } catch {}
  }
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
function updateFicsitProfile(
  modRefs,
  profileName = 'Default',
  enabled = true,
  syncRecommended = false,
  removeFromProfile = false
) {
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

  if (syncRecommended && enabled) {
    const selectedSet = new Set(modRefs);
    for (const rec of RECOMMENDED_MODS) {
      if (!selectedSet.has(rec.ref) && data.profiles[profileName].mods[rec.ref]) {
        data.profiles[profileName].mods[rec.ref].enabled = false;
      }
    }
  }

  for (const ref of modRefs) {
    if (enabled) {
      data.profiles[profileName].mods[ref] = { version: '>=0.0.0', enabled: true };
    } else if (removeFromProfile) {
      delete data.profiles[profileName].mods[ref];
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
  const lockMods = {};
  if (!vanillaMode && installDir) {
    const modsRoot = path.join(installDir, 'FactoryGame', 'Mods');
    if (fs.existsSync(modsRoot)) {
      const profileLockName = `${activeProfile.toLowerCase()}-lock.json`;
      const lockCandidates = [profileLockName, 'default-lock.json'];
      for (const entry of fs.readdirSync(modsRoot, { withFileTypes: true })) {
        if (entry.isFile() && lockCandidates.includes(entry.name.toLowerCase())) {
          const lockJson = readJsonSafe(path.join(modsRoot, entry.name));
          if (lockJson && lockJson.mods && typeof lockJson.mods === 'object') {
            Object.assign(lockMods, lockJson.mods);
          }
        }
      }
    }
  }

  const modDetails = {};
  for (const m of RECOMMENDED_MODS) {
    const hasFolder = Boolean(
      !vanillaMode && installDir && fs.existsSync(path.join(installDir, 'FactoryGame', 'Mods', m.ref))
    );
    const inLock = Boolean(!vanillaMode && lockMods[m.ref]);
    const installed = hasFolder || inLock;
    const inProfile = Boolean(profileMods[m.ref]?.enabled);
    modDetails[m.ref] = {
      installed,
      inProfile,
      active: !vanillaMode && (installed || inProfile)
    };
  }
  const isModActive = (modRef) => Boolean(modDetails[modRef]?.active);
  const knownRefsLower = new Set(RECOMMENDED_MODS.map((m) => m.ref.toLowerCase()));
  const ignoredFoldersLower = new Set(['sml', 'gameforgeownmod', 'gamefeatures']);
  const extraMap = new Map();
  if (!vanillaMode && installDir) {
    const modsRoot = path.join(installDir, 'FactoryGame', 'Mods');
    if (fs.existsSync(modsRoot)) {
      for (const entry of fs.readdirSync(modsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const lower = entry.name.toLowerCase();
        if (ignoredFoldersLower.has(lower) || knownRefsLower.has(lower)) continue;
        extraMap.set(lower, {
          ref: entry.name,
          name: entry.name,
          desc: 'Manuell oder ueber Mod-Manager installierte Mod',
          timing: 'Vor Spielstart',
          inProfile: Boolean(profileMods[entry.name]?.enabled)
        });
      }
    }
    for (const ref of Object.keys(lockMods)) {
      const lower = ref.toLowerCase();
      if (ignoredFoldersLower.has(lower) || knownRefsLower.has(lower) || extraMap.has(lower)) continue;
      extraMap.set(lower, {
        ref,
        name: ref,
        desc: 'Manuell oder ueber Mod-Manager installierte Mod',
        timing: 'Vor Spielstart',
        inProfile: Boolean(profileMods[ref]?.enabled)
      });
    }
  }
  const extraInstalledMods = Array.from(extraMap.values());
  return {
    cliInstalled: fs.existsSync(binPath),
    binPath,
    registeredInFicsit: Boolean(existing),
    activeProfile,
    profiles: prof.profiles,
    vanillaMode,
    collectiblesMapActive: isModActive('ViewThroughCollectibles'),
    cartographActive: isModActive('Cartograph'),
    caveSurveyActive: isModActive('PioneerCaveSurvey'),
    mapTeleportActive: isModActive('MapTeleport'),
    itemTeleportActive: isModActive('GamesOMGTeleport'),
    shortHardDriveActive: isModActive('ShortenHardDriveResearch'),
    flexSplinesActive: isModActive('FlexSplines'),
    curveBuilderActive: isModActive('CurveBuilder'),
    autoSortActive: isModActive('AutoSort'),
    togglepackActive: isModActive('Togglepack'),
    modDetails,
    extraInstalledMods,
    activeMap: Object.fromEntries(RECOMMENDED_MODS.map((m) => [m.ref, isModActive(m.ref)])),
    recommendedMods: RECOMMENDED_MODS
  };
}

function getBundledModDef(modRef) {
  return RECOMMENDED_MODS.find((m) => m.ref === modRef && m.bundled) || null;
}

function isBundledMod(modRef) {
  return Boolean(getBundledModDef(modRef));
}

function extractBundledModZip(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(zipPath)) {
      return reject(new Error(`Gebündelte Mod-Datei nicht gefunden: ${zipPath}`));
    }
    if (fs.existsSync(destDir)) {
      try { fs.rmSync(destDir, { recursive: true, force: true }); } catch {}
    }
    fs.mkdirSync(destDir, { recursive: true });
    const cmd = IS_LINUX ? 'unzip' : 'powershell.exe';
    const args = IS_LINUX
      ? ['-o', zipPath, '-d', destDir]
      : ['-NoProfile', '-Command', `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`];
    const child = spawn(cmd, args, { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => { err += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Entpacken fehlgeschlagen (Code ${code}): ${err}`));
      resolve(destDir);
    });
  });
}

async function installBundledMod(modRef, installDir, push = () => {}) {
  const def = getBundledModDef(modRef);
  if (!def) return;
  if (IS_LINUX) {
    throw new Error(`${def.name} enthaelt aktuell nur die Windows-Version (Linux-Build folgt noch).`);
  }
  const zipPath = path.join(__dirname, '..', 'mods', def.zipFile);
  const destDir = path.join(installDir, 'FactoryGame', 'Mods', modRef);
  push({ percent: 90, step: `Installiere ${def.name}...`, log: `[Bundled] Entpacke ${def.zipFile} -> ${destDir}` });
  await extractBundledModZip(zipPath, destDir);
  push({ percent: 95, step: `${modRef} installiert.`, log: `[Bundled] ${modRef} erfolgreich installiert.` });
}

function uninstallBundledMod(modRef, installDir, push = () => {}) {
  const destDir = path.join(installDir, 'FactoryGame', 'Mods', modRef);
  if (fs.existsSync(destDir)) {
    fs.rmSync(destDir, { recursive: true, force: true });
    push({ percent: 95, step: `${modRef} entfernt.`, log: `[Bundled] ${destDir} entfernt.` });
  }
}

async function installModPack(
  userDataDir,
  modRefs = ['ContentLib', 'UtilityMod', 'EasyCheat'],
  installDir = null,
  emit = () => {},
  requestedProfile = null,
  syncRecommended = false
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

  const remoteRefs = modRefs.filter((r) => !isBundledMod(r));
  const bundledRefs = modRefs.filter((r) => isBundledMod(r));

  push({
    percent: 58,
    step: `Aktualisiere Profil "${activeProfile}" (${modRefs.join(', ')})...`,
    log: `[Profil] Aktiviere ${remoteRefs.join(', ')} in "${activeProfile}"`
  });
  updateFicsitProfile(remoteRefs, activeProfile, true, syncRecommended);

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

  for (const bRef of bundledRefs) {
    await installBundledMod(bRef, installDir, push);
  }
  if (syncRecommended) {
    for (const def of RECOMMENDED_MODS.filter((m) => m.bundled)) {
      if (!bundledRefs.includes(def.ref)) {
        uninstallBundledMod(def.ref, installDir, push);
      }
    }
  }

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
  requestedProfile = null,
  removeFromProfile = false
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

  if (isBundledMod(cleanRef)) {
    if (enabled) {
      const smlDir = path.join(installDir, 'FactoryGame', 'Mods', 'SML');
      if (!fs.existsSync(smlDir)) {
        updateFicsitProfile([], activeProfile, true, false);
        await runCliStreaming(binPath, ['apply'], (line) => {
          push({ percent: 75, step: 'Installiere SML Mod-Loader...', log: line });
        });
      }
      await installBundledMod(cleanRef, installDir, push);
    } else {
      uninstallBundledMod(cleanRef, installDir, push);
    }
    push({
      percent: 100,
      step: enabled ? `${cleanRef} ist jetzt aktiv!` : `${cleanRef} wurde sauber deinstalliert!`,
      log: `[OK] ${cleanRef} -> ${enabled ? 'aktiv' : 'deinstalliert'}`
    });
    return { success: true, modRef: cleanRef, enabled, profile: activeProfile, removeFromProfile, logs };
  }

  push({
    percent: 64,
    step: enabled
      ? `Aktiviere "${cleanRef}" im Profil "${activeProfile}"...`
      : `Deinstalliere "${cleanRef}" aus Profil "${activeProfile}"...`,
    log: `[Profil] ${cleanRef} -> ${enabled ? 'AN' : removeFromProfile ? 'ENTFERNT' : 'AUS'} (${activeProfile})`
  });
  updateFicsitProfile([cleanRef], activeProfile, enabled, false, removeFromProfile);

  push({
    percent: 76,
    step: enabled ? `Lade & installiere ${cleanRef} von ficsit.app...` : `Deinstalliere ${cleanRef} sauber...`,
    log: '[Apply] Starte ficsit apply...'
  });
  await runCliStreaming(binPath, ['apply'], (line) => {
    push({ percent: 90, step: 'Aktualisiere Mods in FactoryGame\\Mods...', log: line });
  });

  if (!enabled && cleanRef !== 'SML' && cleanRef !== 'GameForgeOwnMod') {
    const leftoverDir = path.join(installDir, 'FactoryGame', 'Mods', cleanRef);
    if (fs.existsSync(leftoverDir)) {
      try {
        fs.rmSync(leftoverDir, { recursive: true, force: true });
        push({ percent: 95, step: `Restordner ${cleanRef} bereinigt.`, log: `[Cleanup] ${leftoverDir} entfernt` });
      } catch {}
    }
  }

  push({
    percent: 100,
    step: enabled ? `${cleanRef} ist jetzt aktiv!` : `${cleanRef} wurde sauber deinstalliert!`,
    log: `[OK] ${cleanRef} -> ${enabled ? 'aktiv' : 'deinstalliert'}`
  });

  return { success: true, modRef: cleanRef, enabled, profile: activeProfile, removeFromProfile, logs };
}

async function uninstallAllMods(userDataDir, installDir = null, emit = () => {}, requestedProfile = null) {
  if (!installDir || !fs.existsSync(installDir)) {
    throw new Error('Satisfactory-Installationsordner wurde noch nicht gefunden.');
  }

  const push = (payload) => emit(payload);
  const binPath = await ensureCli(userDataDir, push);
  const existing = findExistingInstallation(installDir);
  const activeProfile = String(requestedProfile || existing?.profile || listProfiles().selectedProfile || 'Default').trim();

  push({
    percent: 30,
    step: `Entferne alle Mods aus Profil "${activeProfile}"...`,
    log: `[Uninstall-All] Bereinige Profil "${activeProfile}"...`
  });

  const cfgDir = getFicsitConfigDir();
  const profilesPath = path.join(cfgDir, 'profiles.json');
  const data = readJsonSafe(profilesPath);
  if (data?.profiles?.[activeProfile]) {
    data.profiles[activeProfile].mods = {};
    fs.writeFileSync(profilesPath, JSON.stringify(data, null, 2), 'utf8');
  }

  push({ percent: 60, step: 'Deinstalliere alle Mods ueber ficsit-cli...', log: '[Apply] Starte ficsit apply...' });
  await runCliStreaming(binPath, ['apply'], (line) => {
    push({ percent: 85, step: 'Raeume FactoryGame\\Mods auf...', log: line });
  });

  const modsRoot = path.join(installDir, 'FactoryGame', 'Mods');
  if (fs.existsSync(modsRoot)) {
    for (const entry of fs.readdirSync(modsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === 'SML' || entry.name === 'GameFeatures') continue;
      try {
        fs.rmSync(path.join(modsRoot, entry.name), { recursive: true, force: true });
      } catch {}
    }
  }

  push({ percent: 100, step: 'Alle Mods wurden sauber deinstalliert!', log: '[OK] Alle Mods entfernt.' });
  return { success: true, profile: activeProfile };
}

async function verifyMods(userDataDir, installDir = null) {
  const issues = [];
  const checks = [];

  if (!installDir || !fs.existsSync(installDir)) {
    issues.push('Satisfactory-Installationsordner wurde noch nicht gewaehlt.');
    return { ok: false, issues, checks, installedCount: 0 };
  }
  checks.push(`Spiel-Ordner gefunden: ${installDir}`);

  const modsRoot = path.join(installDir, 'FactoryGame', 'Mods');
  if (!fs.existsSync(modsRoot)) {
    issues.push('Ordner FactoryGame\\Mods existiert noch nicht (noch keine Mods eingerichtet).');
    return { ok: false, issues, checks, installedCount: 0 };
  }

  const st = await getStatus(userDataDir, installDir);
  if (st.vanillaMode) {
    issues.push('Vanilla-Modus ist aktiv – alle Mods sind momentan pausiert.');
  }

  const smlExists = fs.existsSync(path.join(modsRoot, 'SML')) || fs.existsSync(path.join(modsRoot, 'default-lock.json'));
  if (!smlExists) {
    issues.push('Mod-Loader (SML) fehlt im Mods-Ordner.');
  } else {
    checks.push('SML (Mod-Loader) ist vorhanden.');
  }

  let installedCount = 0;
  for (const mod of RECOMMENDED_MODS) {
    const info = st.modDetails?.[mod.ref] || {};
    if (info.installed) {
      installedCount += 1;
      const directDir = path.join(modsRoot, mod.ref);
      const gfDir = path.join(modsRoot, 'GameFeatures', mod.ref);
      const hasFiles = fs.existsSync(directDir) || fs.existsSync(gfDir);
      if (!hasFiles) {
        issues.push(`${mod.name} (${mod.ref}): steht in Lockfile, aber Mod-Ordner fehlt auf der Festplatte.`);
      }
    } else if (info.inProfile) {
      issues.push(`${mod.name} (${mod.ref}): ist im Profil aktiviert, aber noch nicht heruntergeladen/installiert.`);
    }
  }
  checks.push(`${installedCount} empfohlene Mod(s) geprueft.`);

  const patchDir = path.join(installDir, 'FactoryGame', 'Configs', 'ContentLib', 'RecipePatches');
  if (fs.existsSync(patchDir)) {
    const files = fs.readdirSync(patchDir).filter((f) => f.endsWith('.json'));
    let badJson = 0;
    for (const f of files) {
      try {
        JSON.parse(fs.readFileSync(path.join(patchDir, f), 'utf8').replace(/^\uFEFF/, ''));
      } catch {
        badJson += 1;
        issues.push(`Beschaedigte Rezept-Datei: ${f}`);
      }
    }
    if (badJson === 0 && files.length > 0) {
      checks.push(`${files.length} ContentLib-Patch-Datei(en) sind gueltig.`);
    }
  }

  return { ok: issues.length === 0, issues, checks, installedCount };
}

async function repairMods(userDataDir, installDir = null, emit = () => {}, requestedProfile = null) {
  if (!installDir || !fs.existsSync(installDir)) {
    throw new Error('Satisfactory-Installationsordner wurde noch nicht gefunden. Bitte oben ueber „Satisfactory-Ordner waehlen“ auswaehlen.');
  }

  const push = (payload) => emit(payload);
  const fixed = [];
  const binPath = await ensureCli(userDataDir, push);
  let existing = findExistingInstallation(installDir);
  const activeProfile = String(requestedProfile || existing?.profile || listProfiles().selectedProfile || 'Default').trim();

  if (!existing) {
    push({ percent: 25, step: 'Registriere Satisfactory-Ordner im Mod-Manager...', log: `[Repair] installation add "${installDir}"` });
    await runCliStreaming(binPath, ['installation', 'add', installDir, activeProfile], (line) => {
      push({ percent: 35, step: 'Ordner registriert.', log: line });
    });
    fixed.push('Satisfactory-Ordner im Mod-Manager registriert');
    existing = findExistingInstallation(installDir);
  }

  if (existing && existing.vanilla) {
    push({ percent: 45, step: 'Beende Vanilla-Modus (aktiviere Mods wieder)...', log: '[Repair] set-vanilla --off' });
    await runCliStreaming(binPath, ['installation', 'set-vanilla', installDir, '--off'], (line) => {
      push({ percent: 50, step: 'Mod-Modus wieder aktiviert.', log: line });
    });
    fixed.push('Vanilla-Modus deaktiviert (Mods wieder aktiv)');
  }

  // Clean profiles.json legacy/invalid entries
  const profilesPath = path.join(getFicsitConfigDir(), 'profiles.json');
  const profData = readJsonSafe(profilesPath);
  if (profData?.profiles?.[activeProfile]?.mods?.ItemDispenser) {
    delete profData.profiles[activeProfile].mods.ItemDispenser;
    fs.writeFileSync(profilesPath, JSON.stringify(profData, null, 2), 'utf8');
    fixed.push('Ungueltigen Mod-Eintrag (ItemDispenser) bereinigt');
  }

  // Remove broken ContentLib JSON files if any
  const patchDir = path.join(installDir, 'FactoryGame', 'Configs', 'ContentLib', 'RecipePatches');
  if (fs.existsSync(patchDir)) {
    for (const f of fs.readdirSync(patchDir).filter((x) => x.endsWith('.json'))) {
      const full = path.join(patchDir, f);
      try {
        JSON.parse(fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, ''));
      } catch {
        try {
          fs.unlinkSync(full);
          fixed.push(`Beschaedigte Rezept-Datei entfernt: ${f}`);
        } catch {}
      }
    }
  }

  push({ percent: 65, step: 'Stelle fehlende Mods & SML ueber ficsit-cli wieder her...', log: '[Repair] Starte ficsit apply...' });
  await runCliStreaming(binPath, ['apply'], (line) => {
    push({ percent: 88, step: 'Repariere Mod-Dateien...', log: line });
  });
  fixed.push('SML & alle Profil-Mods neu abgeglichen/heruntergeladen');

  const after = await verifyMods(userDataDir, installDir);
  push({
    percent: 100,
    step: after.ok ? 'Alle Fehler erfolgreich behoben!' : `Reparatur abgeschlossen (${after.issues.length} Hinweis(e) uebrig).`,
    log: `[OK] Reparatur fertig (${fixed.length} Schritt(e))`
  });

  return { ...after, fixed };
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
  uninstallAllMods,
  verifyMods,
  repairMods,
  setVanillaMode
};
