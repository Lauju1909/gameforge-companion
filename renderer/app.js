let detectedGames = {};
let activeRimworldSave = null;
let speechEnabled = localStorage.getItem('gf_speech') === 'true';
let highContrastEnabled = localStorage.getItem('gf_high_contrast') === 'true';

function announceForScreenReader(text, speakAloud = true) {
  const sr = document.getElementById('sr-announcer');
  if (sr) {
    sr.textContent = '';
    setTimeout(() => { sr.textContent = text; }, 30);
  }
  if (speakAloud && speechEnabled && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = 'de-DE';
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore TTS errors
    }
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  announceForScreenReader(message);
  setTimeout(() => el.remove(), 4000);
}

// ==================== ACCESSIBILITY CONTROLS ====================
function applyAccessibilityState() {
  document.body.classList.toggle('high-contrast', highContrastEnabled);
  const contrastBtn = document.getElementById('btn-a11y-contrast');
  const speechBtn = document.getElementById('btn-a11y-speech');
  if (contrastBtn) {
    contrastBtn.classList.toggle('pinned', highContrastEnabled);
    contrastBtn.setAttribute('aria-pressed', String(highContrastEnabled));
  }
  if (speechBtn) {
    speechBtn.classList.toggle('pinned', speechEnabled);
    speechBtn.setAttribute('aria-pressed', String(speechEnabled));
  }
}
applyAccessibilityState();

document.getElementById('btn-a11y-contrast').addEventListener('click', () => {
  highContrastEnabled = !highContrastEnabled;
  localStorage.setItem('gf_high_contrast', String(highContrastEnabled));
  applyAccessibilityState();
  showToast(
    highContrastEnabled ? 'Hoher Kontrast und grosse Schrift aktiviert.' : 'Standard-Ansicht wiederhergestellt.',
    'success'
  );
});

document.getElementById('btn-a11y-speech').addEventListener('click', () => {
  speechEnabled = !speechEnabled;
  localStorage.setItem('gf_speech', String(speechEnabled));
  applyAccessibilityState();
  showToast(
    speechEnabled ? 'Sprachausgabe aktiviert. Elemente werden jetzt vorgelesen.' : 'Sprachausgabe deaktiviert.',
    'success'
  );
});

// Read focused controls aloud when Speech mode is enabled (for blind users navigating with Tab)
document.addEventListener('focusin', (e) => {
  if (!speechEnabled) return;
  const el = e.target;
  if (!el) return;
  const label =
    el.getAttribute('aria-label') ||
    el.closest('.trainer-row')?.querySelector('.trainer-name')?.textContent ||
    el.textContent?.trim();
  if (label) {
    const state = el.type === 'checkbox' ? (el.checked ? ', aktiviert' : ', deaktiviert') : '';
    announceForScreenReader(`${label}${state}`, true);
  }
});

// ==================== WINDOW CONTROLS & HOTKEYS ====================
document.getElementById('btn-min').addEventListener('click', () => window.api.window.minimize());
document.getElementById('btn-max').addEventListener('click', () => window.api.window.maximize());
document.getElementById('btn-close').addEventListener('click', () => window.api.window.close());
document.getElementById('btn-pin').addEventListener('click', async () => {
  const pinned = await window.api.window.togglePin();
  document.getElementById('btn-pin').classList.toggle('pinned', pinned);
  showToast(pinned ? 'Overlay-Modus aktiv (Immer im Vordergrund)' : 'Overlay-Modus deaktiviert');
});

document.getElementById('btn-hotkeys').addEventListener('click', async () => {
  const active = await window.api.hotkeys.toggle();
  document.getElementById('btn-hotkeys').classList.toggle('pinned', active);
  showToast(active ? 'Globale Hotkeys (Alt+F1..F8) aktiviert' : 'Globale Hotkeys pausiert');
});

let audioCtx = null;
function playToggleBeep(enabled) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    if (enabled) {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(990, now + 0.06);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(340, now + 0.06);
    }
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch {
    // ignore audio errors
  }
}

document.addEventListener('change', (e) => {
  if (e.target && e.target.classList && e.target.classList.contains('toggle') && e.isTrusted) {
    playToggleBeep(e.target.checked);
  }
});

window.api.hotkeys.onTriggered(({ slot, label }) => {
  const activePanel = document.querySelector('.game-panel.active');
  if (!activePanel) return;
  const checkbox = activePanel.querySelector(`input[data-hotkey-slot="${slot}"]`);
  if (!checkbox) return;

  checkbox.checked = !checkbox.checked;
  checkbox.dispatchEvent(new Event('change', { bubbles: true }));
  playToggleBeep(checkbox.checked);

  const rowName =
    checkbox.closest('.trainer-row')?.querySelector('.trainer-name')?.textContent || `Slot ${slot}`;
  showToast(`[${label}] ${rowName}: ${checkbox.checked ? 'AN' : 'AUS'}`, checkbox.checked ? 'success' : 'info');
});

// Lazy-load Factorio & RimWorld only when their tab is opened for instant startup
const loadedTabs = { satisfactory: true, factorio: false, rimworld: false };

// ==================== NAVIGATION & SUBTABS ====================
document.querySelectorAll('.game-nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const game = btn.dataset.game;
    document.querySelectorAll('.game-nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.game-panel').forEach((p) => p.classList.remove('active'));
    document.getElementById(`panel-${game}`).classList.add('active');
    if (game === 'factorio' && !loadedTabs.factorio) {
      loadedTabs.factorio = true;
      loadFactorio();
    } else if (game === 'rimworld' && !loadedTabs.rimworld) {
      loadedTabs.rimworld = true;
      loadRimworld();
    }
  });
});

document.querySelectorAll('.subtab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.sftab;
    document.querySelectorAll('.subtab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.subtab-pane').forEach((p) => p.classList.remove('active'));
    document.getElementById(`sftab-${target}`).classList.add('active');
  });
});

// ==================== 1-CLICK LAUNCH ====================
document.querySelectorAll('[data-launch]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const gameId = btn.dataset.launch;
    let options = {};
    if (gameId === 'factorio') {
      options = readFactorioForm();
    } else if (gameId === 'rimworld') {
      options = {
        devMode: document.getElementById('rw-devMode').checked,
        autoBackup: true,
        activeSavePath: activeRimworldSave
      };
    } else if (gameId === 'satisfactory') {
      options = {
        ...readSatisfactoryForm(),
        categories: readSatisfactoryCategories(),
        autoBackup: document.getElementById('sf-autoBackup').checked
      };
    }

    try {
      const res = await window.api.games.launch({ gameId, options });
      const summary = res.actions?.length ? ` (${res.actions.join(' • ')})` : '';
      showToast(`Starte ${gameId}${summary}`, 'success');
      if (gameId === 'factorio') loadFactorio();
      if (gameId === 'satisfactory') loadSatisfactory();
    } catch (err) {
      showToast(err.message || 'Spiel konnte nicht gestartet werden.', 'error');
    }
  });
});

// ==================== GAME DETECTION ====================
async function refreshDetection() {
  detectedGames = await window.api.games.detect();
  for (const id of ['satisfactory', 'factorio', 'rimworld']) {
    const g = detectedGames[id];
    const statusEl = document.getElementById(`status-${id}`);
    const dotEl = document.getElementById(`dot-${id}`);
    if (g.install.found) {
      statusEl.textContent = 'Installiert (Lokal)';
      dotEl.classList.add('online');
    } else if (g.dataExists) {
      statusEl.textContent = 'Spielstaende gefunden';
      dotEl.classList.add('online');
    } else {
      statusEl.textContent = 'Bereit (Steam-Start)';
      dotEl.classList.remove('online');
    }
  }
}

document.getElementById('btn-create-shortcut').addEventListener('click', async () => {
  try {
    await window.api.updater.createShortcut();
    document.getElementById('btn-create-shortcut').textContent = 'Desktop-Verknuepfung aktualisieren';
    showToast('Desktop-Verknuepfung erstellt! Sie aktualisiert sich bei jedem Update automatisch.', 'success');
  } catch (err) {
    showToast(err.message || 'Verknuepfung konnte nicht erstellt werden.', 'error');
  }
});

document.getElementById('btn-test-overlay').addEventListener('click', async () => {
  const items = [];
  if (document.getElementById('sf-infiniteMachines')?.checked) items.push('Maschinen-Turbo (Alle 290+ Rezepte: 0,5 s & 1x Material)');
  if (document.getElementById('sf-freeHubUnlocks')?.checked) items.push('HUB, MAM & Shop ohne Material');
  if (document.getElementById('sf-freeBuilding')?.checked) items.push('Kostenlos bauen (0 Material)');
  if (document.getElementById('sf-godMode')?.checked) items.push('God-Mode (Alt+F3)');
  if (document.getElementById('sf-noFallDamage')?.checked) items.push('Kein Fallschaden (Alt+4)');
  if (!items.length) items.push('GameForge Companion bereit (Hotkeys: Alt+F1 bis Alt+F6)');
  await window.api.overlay.test({ gameName: 'Satisfactory', items });
});

document.getElementById('btn-rescan').addEventListener('click', async () => {
  await refreshAll();
  showToast('Alle Spiele und Ordner wurden neu gescannt.', 'success');
});

// ==================== SATISFACTORY ====================
const sfProgressPanel = document.getElementById('sf-progress-panel');
const sfProgressStep = document.getElementById('sf-progress-step');
const sfProgressPct = document.getElementById('sf-progress-pct');
const sfProgressFill = document.getElementById('sf-progress-fill');
const sfProgressLog = document.getElementById('sf-progress-log');

function startSfProgress(step, initialLog) {
  sfProgressPanel.style.display = 'flex';
  sfProgressPct.textContent = '5%';
  sfProgressFill.style.width = '5%';
  sfProgressStep.textContent = step;
  sfProgressLog.textContent = initialLog || '';
}

window.api.satisfactory.onInstallProgress(({ percent, step, log }) => {
  sfProgressPanel.style.display = 'flex';
  if (typeof percent === 'number') {
    sfProgressPct.textContent = `${percent}%`;
    sfProgressFill.style.width = `${percent}%`;
  }
  if (step) sfProgressStep.textContent = step;
  if (log) {
    sfProgressLog.textContent += (sfProgressLog.textContent ? '\n' : '') + log;
    sfProgressLog.scrollTop = sfProgressLog.scrollHeight;
  }
});

function readSatisfactoryForm() {
  const extra = document.getElementById('sf-flightMode').checked;
  return {
    unlimitedItems: document.getElementById('sf-unlimitedItems').checked,
    fillAllContainers: document.getElementById('sf-fillAllContainers').checked,
    godMode: document.getElementById('sf-godMode').checked,
    noFallDamage: document.getElementById('sf-noFallDamage').checked,
    infiniteMachines: document.getElementById('sf-infiniteMachines').checked,
    flightMode: extra,
    noPower: extra,
    unlockAll: extra
  };
}

function readSatisfactoryCategories() {
  const cats = {};
  document.querySelectorAll('.sf-cat-toggle').forEach((el) => {
    cats[el.dataset.cat] = el.checked;
  });
  return cats;
}

async function loadSatisfactory() {
  const data = await window.api.satisfactory.overview();

  document.getElementById('sf-save-count').textContent = data.saves.length;
  document.getElementById('sf-bp-count').textContent = data.blueprints.length;
  document.getElementById('sf-bak-count').textContent = data.backups.length;

  const fsStat = data.ficsitStatus || {};
  if (fsStat.vanillaMode) {
    document.getElementById('sf-sml-state').textContent = 'Vanilla-Modus (Alle Mods aus)';
  } else if (data.modLoader?.smlInstalled) {
    document.getElementById('sf-sml-state').textContent = `Aktiv (Profil: ${fsStat.activeProfile || 'Default'})`;
  } else {
    document.getElementById('sf-sml-state').textContent = 'Nicht installiert';
  }

  const profSelect = document.getElementById('sf-profile-select');
  if (profSelect) {
    const profiles = fsStat.profiles?.length ? fsStat.profiles : ['Default'];
    const activeProf = fsStat.activeProfile || profiles[0];
    profSelect.innerHTML = '';
    for (const name of profiles) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      if (name === activeProf) opt.selected = true;
      profSelect.appendChild(opt);
    }
  }

  const own = data.ownMod || {};
  document.getElementById('sf-ownmod-state').textContent = own.installed
    ? `Aktiv (${own.activeCount} Rezepte, v${own.installedVersion || own.version})`
    : 'Aus (Normal)';

  // Dynamically adapt main setup button when mods are already installed
  const setupBtn = document.getElementById('sf-setup-all-mods');
  if (setupBtn) {
    setupBtn.textContent =
      data.modLoader?.smlInstalled || own.anyInstalled
        ? 'Mods neu installieren / aktualisieren'
        : 'Alle Satisfactory-Mods einrichten';
  }

  // Show Mod-Update Banner automatically if installed mod is older than current version
  const banner = document.getElementById('sf-mod-update-banner');
  const bannerTitle = document.getElementById('sf-mod-update-title');
  const bannerSub = document.getElementById('sf-mod-update-sub');
  const bannerList = document.getElementById('sf-mod-update-features');

  function showModUpdateBanner(fromVer, toVer, features) {
    bannerTitle.textContent = `Mod-Update verfuegbar: v${fromVer || 'alt'} \u2192 v${toVer}`;
    bannerSub.textContent = 'Deine installierte Mod ist aelter. Neue Funktionen sind verfuegbar:';
    bannerList.innerHTML = '';
    for (const feat of features || []) {
      const li = document.createElement('li');
      li.textContent = feat;
      bannerList.appendChild(li);
    }
    banner.style.display = 'flex';
  }

  if (own.localUpdateAvailable) {
    showModUpdateBanner(own.installedVersion, own.version, own.features);
  } else {
    banner.style.display = 'none';
    // Also check remote manifest silently if mod is already installed
    if (own.anyInstalled) {
      window.api.satisfactory
        .checkOwnModUpdate()
        .then((upd) => {
          if (upd && upd.updateAvailable) {
            showModUpdateBanner(upd.installedVersion, upd.remoteVersion, upd.features);
          }
        })
        .catch(() => {});
    }
  }

  const freeHubEl = document.getElementById('sf-freeHubUnlocks');
  const freeBuildEl = document.getElementById('sf-freeBuilding');
  if (freeHubEl) freeHubEl.checked = Boolean(own.freeHubActive);
  if (freeBuildEl) freeBuildEl.checked = Boolean(own.freeBuildingActive);

  const guideInstallEl = document.getElementById('sf-guide-install-path');
  const guideModsEl = document.getElementById('sf-guide-mods-path');
  const guidePatchesEl = document.getElementById('sf-guide-patches-path');
  if (guideInstallEl) {
    guideInstallEl.textContent = data.installDir || 'Noch nicht gefunden (bitte ueber "Spiel-Ordner (mit .exe)" waehlen)';
  }
  if (guideModsEl) {
    guideModsEl.textContent = data.modLoader?.modsDir || 'Noch kein Spiel-Ordner ausgewaehlt';
  }
  if (guidePatchesEl) {
    guidePatchesEl.textContent = own.targetDir || 'Noch kein Spiel-Ordner ausgewaehlt';
  }

  const p = data.profile?.options || data.profile || {};
  document.getElementById('sf-unlimitedItems').checked = Boolean(p.unlimitedItems);
  document.getElementById('sf-fillAllContainers').checked = Boolean(p.fillAllContainers);
  document.getElementById('sf-godMode').checked = Boolean(p.godMode);
  document.getElementById('sf-noFallDamage').checked = Boolean(p.noFallDamage);
  document.getElementById('sf-infiniteMachines').checked = Boolean(own.installed || p.infiniteMachines);
  document.getElementById('sf-flightMode').checked = Boolean(p.flightMode);

  const itemsEl = document.getElementById('sf-items-list');
  itemsEl.innerHTML = '';
  for (const item of data.items || []) {
    const row = document.createElement('div');
    row.className = 'resource-row';
    row.innerHTML = `
      <div>
        <div class="resource-name">${item.name}</div>
        <div class="resource-count">${item.id}</div>
      </div>
      <div class="resource-actions">
        <button class="btn btn-secondary btn-sm" data-give="!give ${item.id} ${item.stack}">+${item.stack}</button>
        <button class="btn btn-primary btn-sm" data-give="!give ${item.id} 99999">Max</button>
      </div>
    `;
    itemsEl.appendChild(row);
  }

  itemsEl.querySelectorAll('[data-give]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cmd = btn.dataset.give;
      if (document.getElementById('sf-autoSend')?.checked) {
        const res = await window.api.satisfactory.sendCommand(cmd);
        showToast(
          res.sent ? `Direkt an Satisfactory gesendet: ${cmd}` : `Kopiert (Spiel laeuft nicht): ${cmd}`,
          'success'
        );
      } else {
        await window.api.satisfactory.copyCommand(cmd);
        showToast(`Spawner-Befehl kopiert: ${cmd}`, 'success');
      }
    });
  });

  const savesEl = document.getElementById('sf-saves-list');
  if (!data.saves.length) {
    savesEl.innerHTML = '<div class="empty-state">Noch keine Satisfactory-Savegames gefunden.</div>';
    return;
  }

  savesEl.innerHTML = '';
  for (const s of data.saves) {
    const row = document.createElement('div');
    row.className = 'save-row';
    row.innerHTML = `
      <div>
        <div class="save-name">${s.name}</div>
        <div class="save-meta">${s.sizeMB} MB &middot; ${new Date(s.modifiedAt).toLocaleString('de-DE')}</div>
      </div>
      <button class="btn btn-secondary btn-sm" data-sf-backup="${s.path}">Backup</button>
    `;
    savesEl.appendChild(row);
  }

  savesEl.querySelectorAll('[data-sf-backup]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await window.api.satisfactory.backup(btn.dataset.sfBackup);
        showToast(`Satisfactory Backup erstellt: ${res.backupName}`, 'success');
        await loadSatisfactory();
      } catch (err) {
        showToast(err.message || 'Backup fehlgeschlagen.', 'error');
      }
    });
  });
}

const SF_TOGGLE_COMMANDS = {
  'sf-unlimitedItems': '!nocost',
  'sf-fillAllContainers': '!giveall 500',
  'sf-godMode': '!god',
  'sf-noFallDamage': '!nofalldamage',
  'sf-flightMode': '!fly'
};

document.querySelectorAll('#sftab-trainer .toggle').forEach((inp) => {
  inp.addEventListener('change', async () => {
    try {
      await window.api.satisfactory.saveProfile(readSatisfactoryForm());

      // Toggle own ContentLib machine mod directly on/off when Alt+F5 / sf-infiniteMachines changes
      if (inp.id === 'sf-infiniteMachines') {
        const res = await window.api.satisfactory.toggleOwnMod({
          enabled: inp.checked,
          categories: readSatisfactoryCategories()
        });
        await loadSatisfactory();
        showToast(
          inp.checked
            ? `Eigene Maschinen-Mod AN (${res.count || 0} Rezepte aktiv)!`
            : 'Eigene Maschinen-Mod AUS (alle Maschinen wieder normal Vanilla)!',
          'success'
        );
        return;
      }

      const cmd = SF_TOGGLE_COMMANDS[inp.id];
      if (cmd && document.getElementById('sf-autoSend')?.checked) {
        const res = await window.api.satisfactory.sendCommand(cmd);
        if (res.sent) showToast(`Automatisch an Satisfactory gesendet: ${cmd}`, 'success');
      }
    } catch {
      // ignore silent autosave errors
    }
  });
});

document.getElementById('sf-setup-all-mods').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = 'Richte ein...';
  startSfProgress('Starte Satisfactory Mod-Einrichtung...', '[Start] Speichere Profil & schalte Konsole (F6) frei...');

  try {
    await window.api.satisfactory.saveProfile(readSatisfactoryForm());
    await window.api.satisfactory.enableConsole();
    const selectedProfile = document.getElementById('sf-profile-select')?.value || 'Default';
    const res = await window.api.satisfactory.installModPack({
      modRefs: ['ContentLib', 'UtilityMod', 'EasyCheat'],
      categories: readSatisfactoryCategories(),
      profileName: selectedProfile
    });
    await loadSatisfactory();
    showToast(`Alle Satisfactory-Mods im Profil "${selectedProfile}" eingerichtet (${res.ownModDeploy?.count || 0} eigene Rezepte aktiv)!`, 'success');
  } catch (err) {
    sfProgressStep.textContent = 'Fehler bei der Einrichtung';
    sfProgressLog.textContent += `\n[FEHLER] ${err.message || 'Unbekannter Fehler'}`;
    showToast(err.message || 'Satisfactory-Mods konnten nicht eingerichtet werden.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
});

document.getElementById('sf-vanilla-btn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  startSfProgress('Wechsle in den 100% Vanilla-Modus...', '[Vanilla] Entferne eigene Patches & schalte Mods aus...');
  try {
    await window.api.satisfactory.setVanilla(true);
    await loadSatisfactory();
    showToast('Satisfactory ist jetzt wieder 100% Vanilla (alle Mods & Patches aus)!', 'success');
  } catch (err) {
    sfProgressStep.textContent = 'Fehler beim Vanilla-Wechsel';
    sfProgressLog.textContent += `\n[FEHLER] ${err.message}`;
    showToast(err.message || 'Vanilla-Wechsel fehlgeschlagen.', 'error');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('sf-freeHubUnlocks').addEventListener('change', async (e) => {
  try {
    const res = await window.api.satisfactory.toggleFreeHub(e.target.checked);
    await loadSatisfactory();
    showToast(
      e.target.checked
        ? `HUB, MAM & Shop ohne Material AN (${res.count} Freischaltungen) – beim Spielstart aktiv!`
        : 'HUB, MAM & Shop wieder normal (Standard-Kosten)!',
      'success'
    );
  } catch (err) {
    e.target.checked = !e.target.checked;
    showToast(err.message || 'Konnte HUB-Option nicht umschalten.', 'error');
  }
});

document.getElementById('sf-freeBuilding').addEventListener('change', async (e) => {
  try {
    const res = await window.api.satisfactory.toggleFreeBuilding(e.target.checked);
    await loadSatisfactory();
    showToast(
      e.target.checked
        ? `Kostenlos bauen AN (${res.count} Bau-Rezepte auf 0 Material) – beim Spielstart aktiv!`
        : 'Kostenlos bauen wieder AUS (Standard-Baukosten)!',
      'success'
    );
  } catch (err) {
    e.target.checked = !e.target.checked;
    showToast(err.message || 'Konnte Kostenlos-bauen nicht umschalten.', 'error');
  }
});

document.querySelectorAll('.sf-rate-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    const rate = Number(btn.dataset.rate) || 10000;
    const input = document.getElementById('sf-target-rate');
    if (input) input.value = rate;
    document.querySelectorAll('.sf-rate-preset').forEach((b) => {
      b.classList.remove('btn-primary');
      b.classList.add('btn-secondary');
    });
    btn.classList.remove('btn-secondary');
    btn.classList.add('btn-primary');
  });
});

document.getElementById('sf-apply-ownmod').addEventListener('click', async () => {
  try {
    const mode = document.getElementById('sf-ownmod-mode')?.value || 'rate';
    const targetPerMin = Number(document.getElementById('sf-target-rate')?.value) || 10000;
    const res = await window.api.satisfactory.toggleOwnMod({
      enabled: true,
      categories: readSatisfactoryCategories(),
      mode,
      targetPerMin
    });
    await loadSatisfactory();
    showToast(
      `Maschinen-Turbo angewendet (${res.count} Rezepte auf ${targetPerMin.toLocaleString('de-DE')} Items/Min)!`,
      'success'
    );
  } catch (err) {
    showToast(err.message || 'Kategorien konnten nicht angewendet werden.', 'error');
  }
});

document.getElementById('sf-disable-ownmod').addEventListener('click', async () => {
  try {
    await window.api.satisfactory.toggleOwnMod({ enabled: false });
    await loadSatisfactory();
    showToast('Eigene Maschinen-Mod komplett ausgeschaltet (Vanilla-Rezepte aktiv)!', 'success');
  } catch (err) {
    showToast(err.message || 'Konnte eigene Mod nicht deaktivieren.', 'error');
  }
});

document.getElementById('sf-update-ownmod').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  startSfProgress('Pruefe Update fuer eigene Maschinen-Mod...', '[Mod-Update] Verbinde...');
  try {
    const res = await window.api.satisfactory.updateOwnMod(readSatisfactoryCategories());
    await loadSatisfactory();
    showToast(`Eigene Maschinen-Mod aktualisiert (${res.count} Rezepte, Quelle: ${res.source})!`, 'success');
  } catch (err) {
    showToast(err.message || 'Mod-Update fehlgeschlagen.', 'error');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('sf-banner-update-btn').addEventListener('click', () => {
  document.getElementById('sf-apply-ownmod').click();
});
document.getElementById('sf-banner-reinstall-btn').addEventListener('click', () => {
  document.getElementById('sf-setup-all-mods').click();
});
document.getElementById('sf-banner-remove-btn').addEventListener('click', () => {
  document.getElementById('sf-vanilla-btn').click();
});

document.getElementById('sf-apply-profile').addEventListener('click', async () => {
  try {
    const res = await window.api.satisfactory.saveProfile(readSatisfactoryForm());
    showToast(`Satisfactory-Profil gespeichert (${res.generatedCommands.length} Befehle kopiert)!`, 'success');
  } catch (err) {
    showToast(err.message || 'Profil konnte nicht gespeichert werden.', 'error');
  }
});

document.getElementById('sf-enable-console').addEventListener('click', async () => {
  try {
    const res = await window.api.satisfactory.enableConsole();
    showToast(`Konsole in Input.ini freigeschaltet (Taste: ${res.consoleKey})!`, 'success');
  } catch (err) {
    showToast(err.message || 'Input.ini konnte nicht geschrieben werden.', 'error');
  }
});

document.getElementById('sf-profile-select').addEventListener('change', async (e) => {
  const chosen = e.target.value;
  try {
    await window.api.satisfactory.selectProfile(chosen);
    await loadSatisfactory();
    showToast(`SMM-Profil auf "${chosen}" gewechselt!`, 'success');
  } catch (err) {
    showToast(err.message || 'Profil konnte nicht gewechselt werden.', 'error');
  }
});

document.getElementById('sf-create-profile-btn').addEventListener('click', async () => {
  const input = document.getElementById('sf-new-profile-name');
  const name = input.value.trim();
  if (!name) return showToast('Bitte zuerst einen Namen fuer das neue Profil eingeben.', 'error');
  try {
    await window.api.satisfactory.createProfile(name);
    input.value = '';
    await loadSatisfactory();
    showToast(`Neues SMM-Profil "${name}" erstellt & aktiviert!`, 'success');
  } catch (err) {
    showToast(err.message || 'Profil konnte nicht erstellt werden.', 'error');
  }
});

document.getElementById('sf-pick-install').addEventListener('click', async () => {
  try {
    const updated = await window.api.games.pickFolder('satisfactory', 'installDir');
    if (updated) {
      detectedGames = updated;
      await refreshDetection();
      await loadSatisfactory();
      showToast('Satisfactory Spiel-Ordner erfolgreich erkannt & gespeichert!', 'success');
    }
  } catch (err) {
    showToast(err.message || 'Falscher Ordner ausgewaehlt.', 'error');
  }
});

document.getElementById('sf-refresh').addEventListener('click', loadSatisfactory);
document.getElementById('sf-open-saves').addEventListener('click', () => {
  const p = detectedGames.satisfactory?.dataPaths?.savesDir;
  if (p) window.api.games.openFolder(p);
});
document.getElementById('sf-pick-saves').addEventListener('click', async () => {
  const updated = await window.api.games.pickFolder('satisfactory', 'savesDir');
  if (updated) {
    detectedGames = updated;
    await loadSatisfactory();
    showToast('Satisfactory Saves-Ordner aktualisiert.', 'success');
  }
});

// ==================== FACTORIO ====================
const facSpeedInput = document.getElementById('fac-runSpeed');
const facSpeedVal = document.getElementById('fac-speed-val');
facSpeedInput.addEventListener('input', () => {
  facSpeedVal.textContent = `${Number(facSpeedInput.value).toFixed(1)}x`;
});

function readFactorioForm() {
  return {
    godMode: document.getElementById('fac-godMode').checked,
    cheatMode: document.getElementById('fac-cheatMode').checked,
    instantCraft: document.getElementById('fac-instantCraft').checked,
    instantMine: document.getElementById('fac-instantMine').checked,
    longReach: document.getElementById('fac-longReach').checked,
    researchAll: document.getElementById('fac-researchAll').checked,
    noPollution: document.getElementById('fac-noPollution').checked,
    alwaysDay: document.getElementById('fac-alwaysDay').checked,
    starterPack: document.getElementById('fac-starterPack').checked,
    infiniteMachines: document.getElementById('fac-infiniteMachines').checked,
    fillAllChests: document.getElementById('fac-fillAllChests').checked,
    runSpeedMultiplier: Number(facSpeedInput.value)
  };
}

function renderFactorioStatus(status) {
  document.getElementById('fac-mod-state').textContent = status.installed
    ? `Aktiv (v${status.modVersion})`
    : 'Vanilla (Mod aus)';
  document.getElementById('fac-mods-path').textContent = status.modsDir;

  const c = status.config || {};
  document.getElementById('fac-godMode').checked = Boolean(c.godMode);
  document.getElementById('fac-cheatMode').checked = Boolean(c.cheatMode);
  document.getElementById('fac-instantCraft').checked = Boolean(c.instantCraft);
  document.getElementById('fac-instantMine').checked = Boolean(c.instantMine);
  document.getElementById('fac-longReach').checked = Boolean(c.longReach);
  document.getElementById('fac-researchAll').checked = Boolean(c.researchAll);
  document.getElementById('fac-noPollution').checked = Boolean(c.noPollution);
  document.getElementById('fac-alwaysDay').checked = Boolean(c.alwaysDay);
  document.getElementById('fac-starterPack').checked = Boolean(c.starterPack);
  document.getElementById('fac-infiniteMachines').checked = Boolean(c.infiniteMachines);
  document.getElementById('fac-fillAllChests').checked = Boolean(c.fillAllChests);
  facSpeedInput.value = c.runSpeedMultiplier || 1;
  facSpeedVal.textContent = `${Number(facSpeedInput.value).toFixed(1)}x`;
}

async function loadFactorio() {
  const status = await window.api.factorio.status();
  renderFactorioStatus(status);
}

let facSaveTimer = null;
document.querySelectorAll('#panel-factorio input').forEach((inp) => {
  inp.addEventListener('change', () => {
    clearTimeout(facSaveTimer);
    facSaveTimer = setTimeout(async () => {
      try {
        const status = await window.api.factorio.apply(readFactorioForm());
        document.getElementById('fac-mod-state').textContent = status.installed
          ? `Aktiv (v${status.modVersion}) • Auto-Sync`
          : 'Vanilla (Mod aus)';
      } catch {}
    }, 250);
  });
});

document.getElementById('fac-setup-all-mods').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const status = await window.api.factorio.apply(readFactorioForm());
    renderFactorioStatus(status);
    showToast('Factorio-Mod vollstaendig eingerichtet & aktiviert!', 'success');
  } catch (err) {
    showToast(err.message || 'Fehler beim Einrichten der Factorio-Mod.', 'error');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('fac-uninstall-btn').addEventListener('click', async () => {
  try {
    const status = await window.api.factorio.uninstall();
    renderFactorioStatus(status);
    showToast('Factorio-Mod entfernt – Factorio ist wieder 100% Vanilla!', 'success');
  } catch (err) {
    showToast(err.message || 'Fehler beim Entfernen.', 'error');
  }
});

document.getElementById('fac-open-mods').addEventListener('click', () => {
  const p = detectedGames.factorio?.dataPaths?.modsDir;
  if (p) window.api.games.openFolder(p);
});

document.getElementById('fac-pick-mods').addEventListener('click', async () => {
  const updated = await window.api.games.pickFolder('factorio', 'modsDir');
  if (updated) {
    detectedGames = updated;
    await loadFactorio();
    showToast('Factorio Mods-Ordner aktualisiert.', 'success');
  }
});

// ==================== RIMWORLD ====================
const rwSelect = document.getElementById('rw-save-select');

function renderRimworldResources(inspection) {
  const list = document.getElementById('rw-resource-list');
  const pill = document.getElementById('rw-active-save-pill');

  if (!inspection) {
    pill.textContent = 'Kein Save gewaehlt';
    list.innerHTML = '<div class="empty-state">Waehle links ein RimWorld-Savegame aus.</div>';
    return;
  }

  pill.textContent = inspection.saveName;
  list.innerHTML = '';

  for (const [defName, info] of Object.entries(inspection.resources)) {
    const row = document.createElement('div');
    row.className = 'resource-row';
    row.innerHTML = `
      <div>
        <div class="resource-name">${info.label}</div>
        <div class="resource-count">Aktuell: <strong>${info.total.toLocaleString('de-DE')}</strong> (${info.stacks} Stapel)</div>
      </div>
      <div class="resource-actions">
        <button class="btn btn-secondary btn-sm" data-boost="${defName}" data-amt="500">+500</button>
        <button class="btn btn-primary btn-sm" data-boost="${defName}" data-amt="5000">+5.000</button>
      </div>
    `;
    list.appendChild(row);
  }

  list.querySelectorAll('[data-boost]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!activeRimworldSave) return;
      const defName = btn.dataset.boost;
      const amount = Number(btn.dataset.amt);
      try {
        const res = await window.api.rimworld.boostResource({
          savePath: activeRimworldSave,
          defName,
          amount
        });
        renderRimworldResources(res.inspection);
        showToast(`+${amount} ${defName} hinzugefuegt (Backup erstellt)!`, 'success');
      } catch (err) {
        showToast(err.message || 'Ressource konnte nicht bearbeitet werden.', 'error');
      }
    });
  });
}

async function inspectSelectedRimworldSave() {
  const savePath = rwSelect.value;
  activeRimworldSave = savePath || null;
  if (!savePath) {
    renderRimworldResources(null);
    return;
  }
  try {
    const inspection = await window.api.rimworld.inspect(savePath);
    renderRimworldResources(inspection);
  } catch (err) {
    showToast(err.message || 'Savegame konnte nicht gelesen werden.', 'error');
  }
}

async function loadRimworld() {
  const overview = await window.api.rimworld.overview();
  document.getElementById('rw-devMode').checked = Boolean(overview.devMode?.enabled);

  const modStatusEl = document.getElementById('rw-mod-status');
  if (overview.modStatus?.installed) {
    modStatusEl.textContent = `Eigene Mod aktiv${overview.modStatus.enabledInConfig ? ' (in ModsConfig.xml)' : ''}`;
  } else if (overview.modsDir) {
    modStatusEl.textContent = `Vanilla (Mod aus) • Ordner bereit`;
  } else {
    modStatusEl.textContent = 'Bitte einmal deinen RimWorld Mods-Ordner waehlen';
  }

  rwSelect.innerHTML = '';
  if (!overview.saves.length) {
    rwSelect.innerHTML = '<option value="">Keine .rws Savegames gefunden</option>';
    activeRimworldSave = null;
    renderRimworldResources(null);
    return;
  }

  for (const s of overview.saves) {
    const opt = document.createElement('option');
    opt.value = s.path;
    opt.textContent = `${s.name} (${s.sizeMB} MB)`;
    rwSelect.appendChild(opt);
  }

  await inspectSelectedRimworldSave();
}

rwSelect.addEventListener('change', inspectSelectedRimworldSave);
document.getElementById('rw-refresh').addEventListener('click', loadRimworld);

document.getElementById('rw-devMode').addEventListener('change', async (e) => {
  try {
    await window.api.rimworld.setDevMode(e.target.checked);
    showToast(e.target.checked ? 'RimWorld Dev-Mode aktiviert!' : 'RimWorld Dev-Mode deaktiviert.', 'success');
  } catch (err) {
    e.target.checked = !e.target.checked;
    showToast(err.message || 'Prefs.xml konnte nicht geaendert werden.', 'error');
  }
});

document.getElementById('rw-backup-btn').addEventListener('click', async () => {
  if (!activeRimworldSave) return showToast('Bitte zuerst ein Savegame waehlen.', 'error');
  try {
    const res = await window.api.rimworld.backup(activeRimworldSave);
    showToast(`Backup erstellt: ${res.backupName}`, 'success');
  } catch (err) {
    showToast(err.message || 'Backup fehlgeschlagen.', 'error');
  }
});

document.getElementById('rw-max-needs-btn').addEventListener('click', async () => {
  if (!activeRimworldSave) return showToast('Bitte zuerst ein Savegame waehlen.', 'error');
  try {
    const res = await window.api.rimworld.maxNeeds(activeRimworldSave);
    showToast(`Kolonisten-Beduerfnisse aufgefuellt (${res.replacements} Werte, Backup erstellt)!`, 'success');
  } catch (err) {
    showToast(err.message || 'Fehler beim Auffuellen.', 'error');
  }
});

document.getElementById('rw-setup-all-mods').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    await window.api.rimworld.installMod({ bigStacks: true, instantCraft: true });
    await loadRimworld();
    showToast('RimWorld-Mod vollstaendig eingerichtet & in ModsConfig.xml aktiviert!', 'success');
  } catch (err) {
    showToast(err.message || 'RimWorld-Mod konnte nicht eingerichtet werden.', 'error');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('rw-uninstall-mod-btn').addEventListener('click', async () => {
  try {
    await window.api.rimworld.uninstallMod();
    await loadRimworld();
    showToast('RimWorld-Mod entfernt – RimWorld ist wieder 100% Vanilla!', 'success');
  } catch (err) {
    showToast(err.message || 'Mod konnte nicht entfernt werden.', 'error');
  }
});

document.getElementById('rw-open-saves').addEventListener('click', () => {
  const p = detectedGames.rimworld?.dataPaths?.savesDir;
  if (p) window.api.games.openFolder(p);
});

document.getElementById('rw-pick-mods').addEventListener('click', async () => {
  const updated = await window.api.games.pickFolder('rimworld', 'modsDir');
  if (updated) {
    detectedGames = updated;
    await loadRimworld();
    showToast('RimWorld Mods-Ordner gespeichert.', 'success');
  }
});

document.getElementById('rw-pick-saves').addEventListener('click', async () => {
  const updated = await window.api.games.pickFolder('rimworld', 'savesDir');
  if (updated) {
    detectedGames = updated;
    await loadRimworld();
    showToast('RimWorld Saves-Ordner aktualisiert.', 'success');
  }
});

// ==================== STANDALONE HTTPS AUTO-UPDATER & JA/NEIN MODAL ====================
const versionPill = document.getElementById('app-version-pill');
const updaterStatus = document.getElementById('updater-status');
const btnCheckUpdate = document.getElementById('btn-check-update');
const btnApplyUpdate = document.getElementById('btn-apply-update');

const updateBackdrop = document.getElementById('update-modal-backdrop');
const updateModalIcon = document.getElementById('update-modal-icon');
const updateModalTitle = document.getElementById('update-modal-title');
const updateModalVersions = document.getElementById('update-modal-versions');
const updateModalDesc = document.getElementById('update-modal-desc');
const updateModalNotes = document.getElementById('update-modal-notes');
const updateModalProgress = document.getElementById('update-modal-progress');
const updateDlLabel = document.getElementById('update-dl-label');
const updateDlPct = document.getElementById('update-dl-pct');
const updateDlFill = document.getElementById('update-dl-fill');
const updateBtnYes = document.getElementById('update-btn-yes');
const updateBtnNo = document.getElementById('update-btn-no');

function closeUpdateModal() {
  updateBackdrop.style.display = 'none';
}

function openUpdateModal(res) {
  updateModalProgress.style.display = 'none';
  updateDlPct.textContent = '0%';
  updateDlFill.style.width = '0%';
  updateBtnYes.disabled = false;
  updateBtnNo.disabled = false;

  if (res.updateAvailable) {
    updateModalIcon.innerHTML = '&#8635;';
    updateModalTitle.textContent = 'Neues Update verfuegbar!';
    updateModalVersions.textContent = `Aktuell: v${res.version}  \u2192  Neu: v${res.remoteVersion}`;
    updateModalDesc.textContent =
      'Moechtest du die neue Version von GameForge Companion jetzt herunterladen und direkt starten?';
    if (res.releaseNotes) {
      updateModalNotes.textContent = res.releaseNotes;
      updateModalNotes.style.display = 'block';
    } else {
      updateModalNotes.style.display = 'none';
    }
    updateBtnYes.style.display = 'inline-block';
    updateBtnNo.textContent = 'Nein, spaeter';
    updateBackdrop.style.display = 'grid';
    updateBtnYes.focus();
    announceForScreenReader(
      `Neues Update Version ${res.remoteVersion} verfuegbar. Moechtest du jetzt updaten? Druecke Ja oder Nein.`,
      true
    );
  } else {
    updateModalIcon.innerHTML = '&#10003;';
    updateModalTitle.textContent = 'Deine App ist aktuell!';
    updateModalVersions.textContent = `Installierte Version: v${res.version}`;
    updateModalDesc.textContent = 'Du nutzt bereits die neueste verfuegbare Version von GameForge Companion.';
    updateModalNotes.style.display = 'none';
    updateBtnYes.style.display = 'none';
    updateBtnNo.textContent = 'OK, schliessen';
    updateBackdrop.style.display = 'grid';
    updateBtnNo.focus();
    announceForScreenReader(`Deine App ist aktuell. Version ${res.version}.`, true);
  }
}

window.api.updater.onDownloadProgress(({ percent, receivedMB, totalMB }) => {
  updateModalProgress.style.display = 'flex';
  updateDlPct.textContent = `${percent}%`;
  updateDlFill.style.width = `${percent}%`;
  updateDlLabel.textContent = `Lade neue .exe herunter (${receivedMB} / ${totalMB} MB)...`;
});

async function runUpdateDownload() {
  updateBtnYes.disabled = true;
  updateBtnNo.disabled = true;
  btnApplyUpdate.disabled = true;
  updateModalProgress.style.display = 'flex';
  updateDlLabel.textContent = 'Starte Download der neuen .exe...';
  updaterStatus.textContent = 'Lade neue .exe herunter...';
  announceForScreenReader('Update wird heruntergeladen. Bitte warten.', true);

  try {
    const res = await window.api.updater.apply();
    updateDlPct.textContent = '100%';
    updateDlFill.style.width = '100%';
    updateDlLabel.textContent = `Version v${res.version} geladen – starte neu...`;
    showToast(`Version v${res.version} geladen & gestartet!`, 'success');
    setTimeout(() => window.api.updater.relaunch(), 900);
  } catch (err) {
    updateBtnYes.disabled = false;
    updateBtnNo.disabled = false;
    btnApplyUpdate.disabled = false;
    updaterStatus.textContent = 'Update fehlgeschlagen';
    updateDlLabel.textContent = `Fehler: ${err.message || 'Download fehlgeschlagen'}`;
    showToast(err.message || 'Update konnte nicht heruntergeladen werden.', 'error');
  }
}

updateBtnYes.addEventListener('click', runUpdateDownload);
updateBtnNo.addEventListener('click', () => {
  closeUpdateModal();
  announceForScreenReader('Update abgelehnt. Du kannst spaeter jederzeit updaten.', true);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && updateBackdrop.style.display !== 'none' && !updateBtnNo.disabled) {
    closeUpdateModal();
  }
});

async function loadUpdaterInfo() {
  try {
    const info = await window.api.updater.info();
    versionPill.textContent = `v${info.version}`;
    updaterStatus.textContent = `Direkt-Updater bereit (v${info.version})`;
    const hasShortcut = await window.api.updater.hasShortcut();
    if (hasShortcut) {
      document.getElementById('btn-create-shortcut').textContent = 'Desktop-Verknuepfung aktualisieren';
    }
  } catch {
    updaterStatus.textContent = 'Updater bereit';
  }
}

btnCheckUpdate.addEventListener('click', async () => {
  btnCheckUpdate.disabled = true;
  updaterStatus.textContent = 'Suche nach neuer Version...';
  try {
    const res = await window.api.updater.check();
    updaterStatus.textContent = res.message;
    btnApplyUpdate.style.display = res.updateAvailable ? 'block' : 'none';
    openUpdateModal(res);
  } catch (err) {
    updaterStatus.textContent = 'Update-Check fehlgeschlagen';
    showToast(err.message || 'Update-Pruefung fehlgeschlagen.', 'error');
  } finally {
    btnCheckUpdate.disabled = false;
  }
});

btnApplyUpdate.addEventListener('click', () => {
  window.api.updater.check().then((res) => openUpdateModal(res)).catch(() => runUpdateDownload());
});

// ==================== BUG REPORT MODAL ====================
const bugBackdrop = document.getElementById('bug-modal-backdrop');
const bugLogsSummary = document.getElementById('bug-logs-summary');
const bugTitleInput = document.getElementById('bug-title');
const bugDescInput = document.getElementById('bug-desc');
const bugGameSelect = document.getElementById('bug-game');
const bugIncludeLogs = document.getElementById('bug-include-logs');

function closeBugModal() {
  bugBackdrop.style.display = 'none';
}

document.getElementById('btn-bug-report').addEventListener('click', async () => {
  bugBackdrop.style.display = 'grid';
  bugTitleInput.focus();
  announceForScreenReader('Fehler melden Dialog geoeffnet. Bitte beschreibe das Problem.', true);
  try {
    const logs = await window.api.diagnostics.listLogs();
    const found = logs.filter((l) => l.exists);
    bugLogsSummary.textContent = found.length
      ? `Gefunden (${found.length}): ${found.map((l) => `${l.label} (${l.sizeKB} KB)`).join(', ')}`
      : 'Aktuell keine Spiel-Logdateien gefunden (App-Status wird trotzdem gesammelt).';
  } catch {
    bugLogsSummary.textContent = 'Spiel-Logs werden beim Senden automatisch gesammelt.';
  }
});

async function submitBugReport(mode) {
  const title = bugTitleInput.value.trim() || 'Fehlerbericht';
  const description = bugDescInput.value.trim();
  if (!description) {
    showToast('Bitte beschreibe kurz, was passiert ist.', 'error');
    bugDescInput.focus();
    return;
  }

  const sendDirectBtn = document.getElementById('bug-btn-send-direct');
  if (sendDirectBtn) sendDirectBtn.disabled = true;

  try {
    const res = await window.api.diagnostics.createReport({
      title,
      game: bugGameSelect.value,
      description,
      includeLogs: bugIncludeLogs.checked,
      sendDirect: mode === 'direct',
      openGithub: mode === 'github',
      openFolder: mode === 'file'
    });
    closeBugModal();
    bugTitleInput.value = '';
    bugDescInput.value = '';
    if (mode === 'direct') {
      showToast(`Fehlerbericht inkl. ${res.collectedLogs.length} Spiel-Log(s) direkt gesendet!`, 'success');
    } else if (mode === 'github') {
      showToast(`Bericht gespeichert (${res.collectedLogs.length} Logs) & GitHub Issue geoeffnet!`, 'success');
    } else {
      showToast(`Fehlerbericht gespeichert (${res.collectedLogs.length} Logs) & Ordner geoeffnet!`, 'success');
    }
  } catch (err) {
    showToast(err.message || 'Fehlerbericht konnte nicht gesendet werden.', 'error');
  } finally {
    if (sendDirectBtn) sendDirectBtn.disabled = false;
  }
}

document.getElementById('bug-btn-send-direct').addEventListener('click', () => submitBugReport('direct'));
document.getElementById('bug-btn-send-gh').addEventListener('click', () => submitBugReport('github'));
document.getElementById('bug-btn-save-only').addEventListener('click', () => submitBugReport('file'));
document.getElementById('bug-btn-cancel').addEventListener('click', closeBugModal);

// ==================== INIT ====================
async function refreshAll() {
  await refreshDetection();
  await Promise.all([loadSatisfactory(), loadUpdaterInfo()]);
  // Automatic startup update check slightly deferred so UI is immediately interactive
  setTimeout(() => {
    window.api.updater.check().then((res) => {
      if (res && res.updateAvailable) {
        updaterStatus.textContent = res.message;
        btnApplyUpdate.style.display = 'block';
        openUpdateModal(res);
      }
    }).catch(() => {});
  }, 1200);
}

refreshAll();
