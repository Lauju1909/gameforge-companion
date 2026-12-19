let detectedGames = {};
let activeRimworldSave = null;
let speechEnabled = localStorage.getItem('gf_speech') === 'true';
let highContrastEnabled = localStorage.getItem('gf_high_contrast') === 'true';
let appSettings = {
  ui: { highContrast: false, speech: false },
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
let sfRecipeCatalog = { source: 'bundled', recipes: [] };
const openRecipeCategories = new Set();
const collapsedDuringSearch = new Set();
let sfAutoSyncTimer = null;
let sfRateInputTimer = null;

function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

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
  window.api.settings.save({ ui: { highContrast: highContrastEnabled } }).catch(() => {});
  applyAccessibilityState();
  showToast(
    highContrastEnabled ? 'Hoher Kontrast und grosse Schrift aktiviert.' : 'Standard-Ansicht wiederhergestellt.',
    'success'
  );
});

document.getElementById('btn-a11y-speech').addEventListener('click', () => {
  speechEnabled = !speechEnabled;
  localStorage.setItem('gf_speech', String(speechEnabled));
  window.api.settings.save({ ui: { speech: speechEnabled } }).catch(() => {});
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
    osc.type = 'triangle';
    if (enabled) {
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.setValueAtTime(1110, now + 0.1);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(310, now + 0.1);
    }
    gain.gain.setValueAtTime(0.65, now);
    gain.gain.setValueAtTime(0.65, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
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
  if (checkbox.disabled) {
    const reqMod = checkbox.dataset.requiresMod || 'Mod';
    showToast(`[${label}] Nicht moeglich: Mod „${reqMod}“ ist nicht installiert!`, 'error');
    return;
  }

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
      // Flush any newly typed speed value before launching
      const rateEl = document.getElementById('sf-target-rate');
      if (rateEl && Number(rateEl.value) >= 10) {
        appSettings.satisfactory.targetRatePerMin = Math.max(10, Math.min(60000, Math.round(Number(rateEl.value))));
      }
      const modeEl = document.getElementById('sf-ownmod-mode');
      if (modeEl) appSettings.satisfactory.mode = modeEl.value || 'rate';
      const bpEl = document.getElementById('sf-byproduct-mode');
      if (bpEl) appSettings.satisfactory.byproductMode = bpEl.value || 'normal';

      options = {
        ...readSatisfactoryForm(),
        categories: readSatisfactoryCategories(),
        mode: appSettings.satisfactory.mode || 'rate',
        byproductMode: appSettings.satisfactory.byproductMode || 'normal',
        targetPerMin: appSettings.satisfactory.targetRatePerMin || 10000,
        recipeOverrides: appSettings.satisfactory.recipeOverrides || {},
        freeHubUnlocks: Boolean(document.getElementById('sf-freeHubUnlocks')?.checked),
        freeBuilding: Boolean(document.getElementById('sf-freeBuilding')?.checked),
        autoSend: Boolean(document.getElementById('sf-autoSend')?.checked),
        autoBackup: Boolean(document.getElementById('sf-autoBackup')?.checked)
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
  const rateStr = (appSettings.satisfactory.targetRatePerMin || 10000).toLocaleString('de-DE');
  if (document.getElementById('sf-infiniteMachines')?.checked) items.push(`Maschinen-Turbo (${rateStr} pro Minute)`);
  if (document.getElementById('sf-freeHubUnlocks')?.checked) items.push('HUB, MAM & Shop ohne Material');
  if (document.getElementById('sf-freeBuilding')?.checked) items.push('Kostenlos bauen (0 Material)');
  if (document.getElementById('sf-godMode')?.checked) items.push('Unverwundbar (Alt+F3)');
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

const SF_CATEGORY_META = [
  { key: 'smelter', title: 'Schmelzofen & Gießerei', desc: 'Eisen-, Kupfer-, Caterium-, Stahl- & Alubarren' },
  { key: 'constructor', title: 'Konstruktor (Basis-Teile)', desc: 'Platten, Stangen, Schrauben, Beton, Draht, Kabel, Rohre, Quarz' },
  { key: 'assembler', title: 'Fabrikator (Baugruppen)', desc: 'Verstaerkte Platten, Rotor, Rahmen, Stator, Motor, Platinen' },
  { key: 'manufacturer', title: 'Manufaktor & High-Tech', desc: 'Schwere Rahmen, Computer, Supercomputer, Teilchenbeschleuniger' },
  { key: 'refinery', title: 'Raffinerie, Mixer & Umfüllanlage', desc: 'Kunststoff, Gummi, Treibstoff, Fluessigkeiten & Alu-Verarbeitung' },
  { key: 'spaceElevator', title: 'Weltraumlift (Projekt-Teile)', desc: 'Intelligente Beschichtung, Vielseitige Rahmen, Autom. Verkabelung' }
];

function readSatisfactoryCategories() {
  return { ...(appSettings.satisfactory?.categories || {}) };
}

function formatRate(val) {
  return `${Math.round(Number(val) || 0).toLocaleString('de-DE')} / Min`;
}

const BYPRODUCT_PRESETS = [
  { label: 'Kein', pct: -100 },
  { label: '-75%', pct: -75 },
  { label: '-50%', pct: -50 },
  { label: '-25%', pct: -25 },
  { label: 'Normal', pct: 0 },
  { label: '+25%', pct: 25 },
  { label: '+50%', pct: 50 },
  { label: '+75%', pct: 75 },
  { label: '+100%', pct: 100 }
];

function computeByproductLiveRate(recipe, cycle, globalBpMode, ov = {}) {
  const bp = recipe.byproduct;
  if (!bp) return null;
  const baseProdAmt = Math.max(1, recipe.baseProductAmount || 1);
  const scaleRatio = cycle.outputAmount / baseProdAmt;
  const normalPerMin = ((bp.baseAmount * scaleRatio) * 60) / cycle.duration;

  if (typeof ov.byproductRatePerMin === 'number' && ov.byproductRatePerMin >= 0) {
    return {
      rate: Math.round(ov.byproductRatePerMin * 10) / 10,
      modeLabel: ov.byproductRatePerMin === 0 ? 'Kein Abfallprodukt' : 'Eigener Wert',
      activePct: ov.byproductRatePerMin === 0 ? -100 : null
    };
  }

  let effectivePct = 0;
  if (typeof ov.byproductPct === 'number') {
    effectivePct = ov.byproductPct;
  } else if (globalBpMode === 'none') {
    effectivePct = -100;
  } else if (typeof globalBpMode === 'string' && /^pct:(-?\d+)$/.test(globalBpMode)) {
    effectivePct = parseInt(globalBpMode.split(':')[1], 10);
  }

  if (effectivePct <= -100) {
    return { rate: 0, modeLabel: 'Kein Abfallprodukt', activePct: -100 };
  }
  const factor = Math.max(0, (100 + effectivePct) / 100);
  const rate = Math.round(normalPerMin * factor * 10) / 10;
  const label = effectivePct === 0 ? 'Normal' : `${effectivePct > 0 ? '+' : ''}${effectivePct}%`;
  return { rate, modeLabel: label, activePct: effectivePct };
}

function computeCyclePreview(targetPerMin, baseProductAmount = 1) {
  const rate = Math.max(10, Math.min(60000, Number(targetPerMin) || 10000));
  const baseAmt = Math.max(1, Math.round(Number(baseProductAmount) || 1));
  const minNeededAmount = Math.ceil((rate * 0.05) / 60);
  const maxAllowed = Math.max(baseAmt, 50);
  const outputAmount = Math.min(maxAllowed, Math.max(baseAmt, minNeededAmount));
  const duration = Math.max(0.05, Number(((outputAmount * 60) / rate).toFixed(3)));
  return { outputAmount, duration, rate };
}

// ==================== PER-RECIPE OVERCLOCK & SOMERSLOOP (like in Satisfactory) ====================
// Satisfactory rules:
//  - Clock speed 1% - 250% per machine. Over 100% needs Power Shards: 1 = 150%, 2 = 200%, 3 = 250%.
//  - Output & inputs scale linearly with clock speed.
//  - Power = base power x (clock)^1.321929.
//  - Somersloops (Production Amplification) only raise OUTPUT (inputs stay the same).
//    Each slot adds the machine's boost (Constructor/Smelter 1 slot = 2x, Foundry/Fabrikator/Refinery 2 slots x0.5, Manufaktor/Mixer 4 slots x0.25).
//    Power is multiplied by (output boost)^2.
const OC_PRESETS = [50, 100, 150, 200, 250];

function fmtNum(v, digits = 1) {
  const f = 10 ** digits;
  return (Math.round(Number(v) * f) / f).toLocaleString('de-DE');
}

function pruneRecipeOverride(id) {
  const all = appSettings.satisfactory.recipeOverrides;
  const ov = all[id];
  if (!ov) return;
  const meaningful = Object.keys(ov).some((k) => ov[k] !== undefined && ov[k] !== null);
  if (!meaningful) delete all[id];
}

function hasOcOverride(ov) {
  return Boolean(ov && ((Number(ov.clockPct) >= 1 && Number(ov.clockPct) !== 100) || Number(ov.sloopSlots) > 0));
}

function isOverrideCustom(ov) {
  return Boolean(
    ov &&
      (typeof ov.enabled === 'boolean' ||
        Number(ov.ratePerMin) > 0 ||
        typeof ov.byproductPct === 'number' ||
        typeof ov.byproductRatePerMin === 'number' ||
        hasOcOverride(ov))
  );
}

function resetTurboKeepOverclock(id) {
  const all = appSettings.satisfactory.recipeOverrides;
  const ov = all[id];
  if (!ov) return;
  const keep = {};
  if (ov.clockPct !== undefined) keep.clockPct = ov.clockPct;
  if (ov.sloopSlots !== undefined) keep.sloopSlots = ov.sloopSlots;
  if (Object.keys(keep).length) all[id] = keep;
  else delete all[id];
}

function getRecipeClockPct(ov) {
  const v = Number(ov && ov.clockPct);
  return v >= 1 && v <= 250 ? Math.round(v) : 100;
}

function computeRecipeOverclock(r, ov, mainBase, bpBase) {
  const clockPct = getRecipeClockPct(ov);
  const maxSlots = Math.max(0, Number(r.sloopSlots) || 0);
  const slots = Math.max(0, Math.min(maxSlots, Math.round(Number(ov && ov.sloopSlots) || 0)));
  const boostMult = 1 + slots * (Number(r.sloopBoost) || 1);
  const clock = clockPct / 100;
  const outFactor = clock * boostMult;
  const exp = Number(r.powerExponent) || 1.321929;
  const powerFactor = Math.pow(clock, exp) * boostMult * boostMult;
  const shards = clockPct > 100 ? Math.ceil((clockPct - 100) / 50) : 0;
  return {
    clockPct,
    slots,
    maxSlots,
    boostMult,
    shards,
    isDefault: clockPct === 100 && slots === 0,
    mainPerMin: mainBase * outFactor,
    bpPerMin: bpBase * outFactor,
    powerMin: (Number(r.powerMin) || 0) * powerFactor,
    powerMax: (Number(r.powerMax) || 0) * powerFactor
  };
}

function buildOverclockHtml(r, oc) {
  const presetBtns = OC_PRESETS.map(
    (p) =>
      `<button type="button" class="oc-preset-btn${oc.clockPct === p ? ' active' : ''}" data-oc="${p}">${p}%</button>`
  ).join('');

  let sloopOpts = '';
  if (oc.maxSlots > 0) {
    for (let n = 0; n <= oc.maxSlots; n += 1) {
      const mult = 1 + n * (Number(r.sloopBoost) || 1);
      sloopOpts += `<option value="${n}"${n === oc.slots ? ' selected' : ''}>${
        n === 0 ? 'Ohne Somersloop (1x)' : `${n} von ${oc.maxSlots} Slots (${String(mult).replace('.', ',')}x)`
      }</option>`;
    }
  }
  const sloopHtml =
    oc.maxSlots > 0
      ? `<span class="oc-label">Somersloop:</span><select class="oc-sloop-select" aria-label="Somersloop-Slots fuer ${r.name}">${sloopOpts}</select>`
      : `<span class="oc-label oc-muted">Somersloop: ${r.machine} hat keinen Slot</span>`;

  const powerStr =
    r.powerMax <= 0
      ? 'variabel'
      : Math.abs(oc.powerMin - oc.powerMax) < 0.05
        ? `${fmtNum(oc.powerMax, 1)} MW`
        : `${fmtNum(oc.powerMin, 0)}\u2013${fmtNum(oc.powerMax, 0)} MW`;

  const resultParts = [
    `Ergebnis pro Maschine: <strong>${fmtNum(oc.mainPerMin)} ${r.unit}</strong>`
  ];
  if (r.byproduct) {
    resultParts.push(`Abfallprodukt: <strong>${fmtNum(oc.bpPerMin)} ${r.byproduct.unit}</strong>`);
  }
  resultParts.push(`Strom: <strong>${powerStr}</strong>`);
  const needs = [];
  if (oc.shards > 0) needs.push(`${oc.shards} Kraftschnecke${oc.shards > 1 ? 'n' : ''}`);
  if (oc.slots > 0) needs.push(`${oc.slots} Somersloop${oc.slots > 1 ? 's' : ''}`);
  if (needs.length) resultParts.push(`Benoetigt: <strong>${needs.join(' + ')}</strong>`);

  return `
    <div class="recipe-oc-bar${oc.isDefault ? '' : ' is-active'}">
      <div class="recipe-oc-controls">
        <span class="oc-label">&#9889; Uebertaktung:</span>
        ${presetBtns}
        <input type="number" class="oc-clock-input" min="1" max="250" step="1" value="${oc.clockPct}" aria-label="Taktrate in Prozent fuer ${r.name}" title="Taktrate 1% bis 250% (ueber 100% brauchst du Kraftschnecken wie im Spiel)" />
        <span class="oc-label">%</span>
        ${sloopHtml}
        ${oc.isDefault ? '' : '<button type="button" class="oc-reset-btn" title="Uebertaktung dieses Rezepts zuruecksetzen">&#8634;</button>'}
      </div>
      <div class="recipe-oc-line">${resultParts.join(' &bull; ')}</div>
    </div>
  `;
}

function updateSaveBadge(text) {
  const badge = document.getElementById('sf-settings-save-badge');
  if (badge) badge.textContent = text;
}

function applySatisfactorySettingsToUI() {
  const sf = appSettings.satisfactory;
  const rate = Math.max(10, Math.min(60000, Number(sf.targetRatePerMin) || 10000));

  const rateInput = document.getElementById('sf-target-rate');
  if (rateInput && Number(rateInput.value) !== rate) rateInput.value = rate;

  const modeSel = document.getElementById('sf-ownmod-mode');
  if (modeSel) modeSel.value = sf.mode || 'rate';

  const bpSel = document.getElementById('sf-byproduct-mode');
  if (bpSel) bpSel.value = sf.byproductMode || 'normal';

  const autoSendEl = document.getElementById('sf-autoSend');
  if (autoSendEl) autoSendEl.checked = sf.autoSend !== false;

  const autoBackupEl = document.getElementById('sf-autoBackup');
  if (autoBackupEl) autoBackupEl.checked = sf.autoBackup !== false;

  const hotkeyRateLbl = document.getElementById('sf-hotkey-rate-label');
  if (hotkeyRateLbl) hotkeyRateLbl.textContent = formatRate(rate);

  document.querySelectorAll('.sf-rate-preset').forEach((btn) => {
    const isMatch = Number(btn.dataset.rate) === rate;
    btn.classList.toggle('btn-primary', isMatch);
    btn.classList.toggle('btn-secondary', !isMatch);
  });
}

function persistSatisfactorySettings(syncToGameIfActive = true) {
  updateSaveBadge('Speichere...');
  applySatisfactorySettingsToUI();

  window.api.settings
    .save({ satisfactory: appSettings.satisfactory })
    .then(() => {
      const turboOn = Boolean(document.getElementById('sf-infiniteMachines')?.checked);
      if (!syncToGameIfActive || !turboOn) {
        updateSaveBadge('Einstellungen gespeichert');
        return;
      }
      clearTimeout(sfAutoSyncTimer);
      updateSaveBadge('Gespeichert • Uebernehme ins Spiel...');
      sfAutoSyncTimer = setTimeout(async () => {
        try {
          const sf = appSettings.satisfactory;
          const res = await window.api.satisfactory.toggleOwnMod({
            enabled: true,
            categories: sf.categories,
            mode: sf.mode,
            byproductMode: sf.byproductMode || 'normal',
            targetPerMin: sf.targetRatePerMin,
            recipeOverrides: sf.recipeOverrides
          });
          if (res?.deployed) {
            const stateEl = document.getElementById('sf-ownmod-state');
            if (stateEl) {
              stateEl.textContent = `Aktiv (${res.count} Rezepte, ${formatRate(res.targetPerMin)})`;
            }
            updateSaveBadge(`Gespeichert & aktiv (${res.count} Rezepte)`);
          } else {
            updateSaveBadge('Einstellungen gespeichert');
          }
        } catch {
          updateSaveBadge('Einstellungen gespeichert');
        }
      }, 450);
    })
    .catch(() => {
      updateSaveBadge('Fehler beim Speichern');
    });
}

function renderRecipeAccordion() {
  const container = document.getElementById('sf-recipe-accordion');
  const summaryEl = document.getElementById('sf-recipe-summary');
  const resetAllBtn = document.getElementById('sf-reset-recipe-overrides');
  if (!container) return;

  const sf = appSettings.satisfactory;
  const globalRate = Math.max(10, Math.min(60000, Number(sf.targetRatePerMin) || 10000));
  const overrides = sf.recipeOverrides || {};
  const cats = sf.categories || {};
  const recipes = sfRecipeCatalog.recipes || [];

  const rawSearch = (document.getElementById('sf-recipe-search')?.value || '').trim();
  const searchNorm = normalizeSearchText(rawSearch);
  const filter = document.getElementById('sf-recipe-filter')?.value || 'all';
  const clearBtn = document.getElementById('sf-clear-search');
  if (clearBtn) clearBtn.style.display = rawSearch ? 'inline-flex' : 'none';
  const isFilteredView = Boolean(searchNorm) || filter !== 'all';

  let totalEnabled = 0;
  let totalCustom = 0;
  for (const r of recipes) {
    const ov = overrides[r.id];
    const isOn = ov && typeof ov.enabled === 'boolean' ? ov.enabled : cats[r.category] !== false;
    if (isOn) totalEnabled += 1;
    if (isOverrideCustom(ov)) totalCustom += 1;
  }

  if (summaryEl) {
    summaryEl.innerHTML = `<strong>${totalEnabled} von ${recipes.length} Rezepten mit Turbo aktiv</strong> &bull; Turbo-Tempo: <strong>${formatRate(globalRate)}</strong>${
      totalCustom > 0 ? ` &bull; <strong>${totalCustom} einzeln angepasst</strong>` : ''
    }${totalEnabled === 0 ? ' &bull; <strong>Alle Maschinen auf Satisfactory Spiel-Standard</strong>' : ''}`;
  }
  if (resetAllBtn) {
    resetAllBtn.style.display = totalCustom > 0 ? 'inline-flex' : 'none';
  }

  if (!recipes.length) {
    container.innerHTML = '<div class="empty-state">Noch keine Rezepte geladen. Bitte Satisfactory-Ordner pruefen.</div>';
    return;
  }

  container.innerHTML = '';

  for (const meta of SF_CATEGORY_META) {
    const catRecipes = recipes.filter((r) => r.category === meta.key);
    const catEnabledDefault = cats[meta.key] !== false;

    // Filter recipes inside this category
    const visibleRecipes = catRecipes.filter((r) => {
      const ov = overrides[r.id];
      const isOn = ov && typeof ov.enabled === 'boolean' ? ov.enabled : catEnabledDefault;
      const isCustom = isOverrideCustom(ov);

      if (filter === 'custom' && !isCustom) return false;
      if (filter === 'enabled' && !isOn) return false;
      if (filter === 'disabled' && isOn) return false;

      if (searchNorm) {
        const hay = normalizeSearchText(
          `${r.name} ${r.ingredientsText || ''} ${r.productsText || ''} ${r.machine} ${meta.title}`
        );
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    if (isFilteredView && visibleRecipes.length === 0) continue;

    let catActiveCount = 0;
    let catCustomCount = 0;
    for (const r of catRecipes) {
      const ov = overrides[r.id];
      const isOn = ov && typeof ov.enabled === 'boolean' ? ov.enabled : catEnabledDefault;
      if (isOn) catActiveCount += 1;
      if (isOverrideCustom(ov)) catCustomCount += 1;
    }

    const isOpen = isFilteredView
      ? !collapsedDuringSearch.has(meta.key)
      : openRecipeCategories.has(meta.key);

    const itemEl = document.createElement('div');
    itemEl.className = `cat-accordion-item${isOpen ? ' open' : ''}`;

    const headerEl = document.createElement('div');
    headerEl.className = 'cat-accordion-header';
    headerEl.innerHTML = `
      <div class="cat-accordion-left">
        <span class="cat-chevron">&#9654;</span>
        <div>
          <div class="cat-title">${meta.title}</div>
          <div class="cat-meta">${meta.desc} &bull; <strong>${catActiveCount}/${catRecipes.length} mit Turbo</strong> &bull; ${
            catActiveCount > 0 ? `Turbo: ${formatRate(globalRate)}` : 'Satisfactory Spiel-Standard'
          }${catCustomCount > 0 ? ` &bull; ${catCustomCount} angepasst` : ''}</div>
        </div>
      </div>
      <div class="cat-accordion-right">
        <button type="button" class="btn btn-ghost btn-sm sf-cat-default-btn" title="Diese Kategorie auf normales Satisfactory-Originaltempo zuruecksetzen">Spiel-Standard</button>
        <span class="pill">${isOpen ? 'Zuklappen' : 'Aufklappen'} (${visibleRecipes.length})</span>
        <input type="checkbox" class="toggle sf-cat-toggle" data-cat="${meta.key}" ${catEnabledDefault ? 'checked' : ''} aria-label="${meta.title} komplett umschalten" />
      </div>
    `;

    const catDefaultBtn = headerEl.querySelector('.sf-cat-default-btn');
    catDefaultBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      appSettings.satisfactory.categories[meta.key] = false;
      for (const r of catRecipes) {
        resetTurboKeepOverclock(r.id);
      }
      persistSatisfactorySettings(true);
      renderRecipeAccordion();
      showToast(`${meta.title}: auf Satisfactory Spiel-Standard zurueckgesetzt!`, 'info');
    });

    const catToggle = headerEl.querySelector('.sf-cat-toggle');
    catToggle.addEventListener('click', (e) => e.stopPropagation());
    catToggle.addEventListener('change', (e) => {
      appSettings.satisfactory.categories[meta.key] = e.target.checked;
      // Clear individual enabled overrides inside this category so the master switch cleanly applies to all
      for (const r of catRecipes) {
        const ov = appSettings.satisfactory.recipeOverrides[r.id];
        if (ov && typeof ov.enabled === 'boolean') {
          delete ov.enabled;
          pruneRecipeOverride(r.id);
        }
      }
      persistSatisfactorySettings(true);
      renderRecipeAccordion();
    });

    headerEl.addEventListener('click', () => {
      if (isFilteredView) {
        if (collapsedDuringSearch.has(meta.key)) {
          collapsedDuringSearch.delete(meta.key);
        } else {
          collapsedDuringSearch.add(meta.key);
        }
      } else if (openRecipeCategories.has(meta.key)) {
        openRecipeCategories.delete(meta.key);
      } else {
        openRecipeCategories.add(meta.key);
      }
      renderRecipeAccordion();
    });

    const bodyEl = document.createElement('div');
    bodyEl.className = 'cat-accordion-body';

    if (isOpen) {
      for (const r of visibleRecipes) {
        const ov = overrides[r.id] || {};
        const isOn = typeof ov.enabled === 'boolean' ? ov.enabled : catEnabledDefault;
        const customRate = Number(ov.ratePerMin) > 0 ? Number(ov.ratePerMin) : '';
        const hasCustomBp = typeof ov.byproductPct === 'number' || typeof ov.byproductRatePerMin === 'number';
        const isCustom = typeof ov.enabled === 'boolean' || customRate !== '' || hasCustomBp || hasOcOverride(ov);
        const effectiveRate = customRate || globalRate;

        const cycle = computeCyclePreview(effectiveRate, r.baseProductAmount || 1);
        const durStr = String(cycle.duration).replace('.', ',');
        const activeText = isOn
          ? `${formatRate(effectiveRate)} (${cycle.outputAmount} Stueck alle ${durStr} s)`
          : `${r.baseRatePerMin} ${r.unit} (Spiel-Standard)`;

        const bpVanillaPerMin = r.byproduct
          ? Math.round(((r.byproduct.baseAmount * r.baseRatePerMin) / Math.max(1, r.baseProductAmount || 1)) * 10) / 10
          : 0;
        const bpLive = r.byproduct
          ? computeByproductLiveRate(r, cycle, sf.byproductMode || 'normal', ov)
          : null;
        const customBpInputVal =
          typeof ov.byproductRatePerMin === 'number' && ov.byproductRatePerMin >= 0 ? ov.byproductRatePerMin : '';
        const bpPlaceholder = isOn && bpLive ? bpLive.rate : bpVanillaPerMin;
        const bpActiveBtnPct = isOn && bpLive ? bpLive.activePct : 0;

        // Per-recipe overclock (Kraftschnecken) & Somersloop calculator - exactly like the in-game machine panel
        const oc = computeRecipeOverclock(r, ov, isOn ? effectiveRate : r.baseRatePerMin, r.byproduct ? (isOn && bpLive ? bpLive.rate : bpVanillaPerMin) : 0);
        const ocHtml = buildOverclockHtml(r, oc);
        const bpHtml = r.byproduct
          ? `
            <div class="recipe-byproduct-bar">
              <div class="recipe-byproduct-live">
                Abfallprodukt (<strong>${r.byproduct.name}</strong>): <strong>${
                  isOn
                    ? `${bpLive.rate.toLocaleString('de-DE')} ${r.byproduct.unit} (${bpLive.modeLabel})`
                    : `${bpVanillaPerMin.toLocaleString('de-DE')} ${r.byproduct.unit} (Spiel-Standard)`
                }</strong>
              </div>
              <div class="recipe-byproduct-controls">
                ${BYPRODUCT_PRESETS.map(
                  (p) =>
                    `<button type="button" class="bp-preset-btn${bpActiveBtnPct === p.pct ? ' active' : ''}" data-bp-pct="${p.pct}">${p.label}</button>`
                ).join('')}
                <input type="number" class="bp-rate-input" min="0" max="60000" step="1" value="${customBpInputVal}" placeholder="${bpPlaceholder}" title="Eigene Menge pro Minute fuer ${r.byproduct.name} eingeben (Spiel-Standard: ${bpVanillaPerMin} ${r.byproduct.unit})" aria-label="Eigene Menge pro Minute fuer Abfallprodukt ${r.byproduct.name}" />
                <span style="font-size:11px;color:var(--text-muted);">${r.byproduct.unit}</span>
              </div>
            </div>
          `
          : '';

        const ratePlaceholder = isOn ? globalRate : r.baseRatePerMin;

        const rowEl = document.createElement('div');
        rowEl.className = `recipe-item-row${isCustom ? ' is-custom' : ''}${!isOn ? ' is-disabled' : ''}`;
        rowEl.innerHTML = `
          <div class="recipe-item-info">
            <div class="recipe-item-name">
              <span>${r.name}</span>
              ${r.isAlternate ? '<span class="recipe-alt-badge">Alternativ</span>' : ''}
            </div>
            ${r.ingredientsText || r.productsText ? `<div class="recipe-item-sub" style="color:#cbd5e1;"><strong>Rezept:</strong> ${r.ingredientsText || '?'} &rarr; ${r.productsText || r.name}</div>` : ''}
            <div class="recipe-item-sub">${r.machine} &bull; Spiel-Standard: ${r.baseRatePerMin} ${r.unit} &bull; Aktiv: <strong>${activeText}</strong></div>
            ${ocHtml}
            ${bpHtml}
          </div>
          <div class="recipe-item-controls">
            <input type="number" class="recipe-rate-input" min="10" max="60000" step="1" value="${customRate}" placeholder="${ratePlaceholder}" aria-label="Tempo pro Minute fuer ${r.name}" title="${isOn ? `Eigene Zahl (10 bis 60.000) oder leer fuer Turbo-Tempo (${formatRate(globalRate)})` : `Satisfactory Spiel-Standard: ${r.baseRatePerMin} / Min (einfach eigene Zahl eintippen zum Aendern)`}" />
            <span class="recipe-rate-unit">/ Min</span>
            ${isCustom ? '<button type="button" class="btn btn-ghost recipe-reset-btn" title="Auf Spiel-Standard zuruecksetzen">&#8634;</button>' : ''}
            <input type="checkbox" class="toggle recipe-enable-toggle" ${isOn ? 'checked' : ''} aria-label="${r.name} ein- oder ausschalten" />
          </div>
        `;

        if (r.byproduct) {
          rowEl.querySelectorAll('.bp-preset-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
              const pct = Number(btn.dataset.bpPct);
              if (!appSettings.satisfactory.recipeOverrides[r.id]) {
                appSettings.satisfactory.recipeOverrides[r.id] = {};
              }
              delete appSettings.satisfactory.recipeOverrides[r.id].byproductRatePerMin;
              appSettings.satisfactory.recipeOverrides[r.id].byproductPct = pct;
              if (!isOn) appSettings.satisfactory.recipeOverrides[r.id].enabled = true;
              persistSatisfactorySettings(true);
              renderRecipeAccordion();
            });
          });
          const bpRateInp = rowEl.querySelector('.bp-rate-input');
          if (bpRateInp) {
            bpRateInp.addEventListener('change', () => {
              const raw = bpRateInp.value.trim();
              if (!appSettings.satisfactory.recipeOverrides[r.id]) {
                appSettings.satisfactory.recipeOverrides[r.id] = {};
              }
              if (raw !== '' && Number(raw) >= 0) {
                delete appSettings.satisfactory.recipeOverrides[r.id].byproductPct;
                appSettings.satisfactory.recipeOverrides[r.id].byproductRatePerMin = Math.min(60000, Math.round(Number(raw)));
                if (!isOn) appSettings.satisfactory.recipeOverrides[r.id].enabled = true;
              } else {
                delete appSettings.satisfactory.recipeOverrides[r.id].byproductRatePerMin;
              }
              persistSatisfactorySettings(true);
              renderRecipeAccordion();
            });
          }
        }

        // Per-recipe overclock / Somersloop controls (saved per recipe; pure calculator like the in-game machine panel)
        const setOc = (patch) => {
          if (!appSettings.satisfactory.recipeOverrides[r.id]) {
            appSettings.satisfactory.recipeOverrides[r.id] = {};
          }
          const target = appSettings.satisfactory.recipeOverrides[r.id];
          for (const [k, v] of Object.entries(patch)) {
            if (v === null) delete target[k];
            else target[k] = v;
          }
          pruneRecipeOverride(r.id);
          persistSatisfactorySettings(false);
          renderRecipeAccordion();
        };
        rowEl.querySelectorAll('.oc-preset-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const pct = Number(btn.dataset.oc);
            setOc({ clockPct: pct === 100 ? null : pct });
          });
        });
        const ocClockInp = rowEl.querySelector('.oc-clock-input');
        if (ocClockInp) {
          ocClockInp.addEventListener('change', () => {
            const v = Math.round(Number(ocClockInp.value));
            if (v >= 1 && v <= 250) {
              setOc({ clockPct: v === 100 ? null : v });
            } else {
              showToast('Taktrate muss zwischen 1% und 250% liegen.', 'error');
              renderRecipeAccordion();
            }
          });
        }
        const ocSloopSel = rowEl.querySelector('.oc-sloop-select');
        if (ocSloopSel) {
          ocSloopSel.addEventListener('change', () => {
            const n = Number(ocSloopSel.value) || 0;
            setOc({ sloopSlots: n > 0 ? n : null });
          });
        }
        const ocResetBtn = rowEl.querySelector('.oc-reset-btn');
        if (ocResetBtn) {
          ocResetBtn.addEventListener('click', () => setOc({ clockPct: null, sloopSlots: null }));
        }

        const rateInp = rowEl.querySelector('.recipe-rate-input');
        rateInp.addEventListener('change', () => {
          const val = Number(rateInp.value);
          if (!appSettings.satisfactory.recipeOverrides[r.id]) {
            appSettings.satisfactory.recipeOverrides[r.id] = {};
          }
          if (val >= 10) {
            appSettings.satisfactory.recipeOverrides[r.id].ratePerMin = Math.min(60000, Math.round(val));
            // If the category is OFF (Spiel-Standard) and the user types a custom speed, auto-enable this single recipe!
            if (!isOn) {
              appSettings.satisfactory.recipeOverrides[r.id].enabled = true;
            }
          } else {
            delete appSettings.satisfactory.recipeOverrides[r.id].ratePerMin;
            pruneRecipeOverride(r.id);
          }
          persistSatisfactorySettings(true);
          renderRecipeAccordion();
        });

        const toggleInp = rowEl.querySelector('.recipe-enable-toggle');
        toggleInp.addEventListener('change', () => {
          if (!appSettings.satisfactory.recipeOverrides[r.id]) {
            appSettings.satisfactory.recipeOverrides[r.id] = {};
          }
          if (toggleInp.checked === catEnabledDefault) {
            delete appSettings.satisfactory.recipeOverrides[r.id].enabled;
            pruneRecipeOverride(r.id);
          } else {
            appSettings.satisfactory.recipeOverrides[r.id].enabled = toggleInp.checked;
          }
          persistSatisfactorySettings(true);
          renderRecipeAccordion();
        });

        const resetBtn = rowEl.querySelector('.recipe-reset-btn');
        if (resetBtn) {
          resetBtn.addEventListener('click', () => {
            delete appSettings.satisfactory.recipeOverrides[r.id];
            persistSatisfactorySettings(true);
            renderRecipeAccordion();
          });
        }

        bodyEl.appendChild(rowEl);
      }
    }

    itemEl.appendChild(headerEl);
    itemEl.appendChild(bodyEl);
    container.appendChild(itemEl);
  }

  if (!container.children.length) {
    container.innerHTML = '<div class="empty-state">Kein Rezept passt zu deiner Suche oder deinem Filter.</div>';
  }
}

async function loadSatisfactory() {
  const [data, catalog] = await Promise.all([
    window.api.satisfactory.overview(),
    window.api.satisfactory.recipes().catch(() => ({ source: 'bundled', recipes: [] }))
  ]);
  sfRecipeCatalog = catalog || { source: 'bundled', recipes: [] };
  applySatisfactorySettingsToUI();
  renderRecipeAccordion();

  document.getElementById('sf-save-count').textContent = data.saves.length;
  document.getElementById('sf-bp-count').textContent = data.blueprints.length;
  document.getElementById('sf-bak-count').textContent = data.backups.length;

  const missingDirEl = document.getElementById('sf-missing-dir-hint');
  if (missingDirEl) {
    missingDirEl.style.display = data.installDir ? 'none' : 'block';
  }

  const fsStat = data.ficsitStatus || {};
  lastFicsitStatus = fsStat;
  const modDetails = fsStat.modDetails || {};
  renderSfModSections(fsStat);

  // Block & warn on cheats whose required mod is not installed
  const hasModMeta = Object.keys(modDetails).length > 0;
  document.querySelectorAll('#sftab-trainer input[data-requires-mod]').forEach((inp) => {
    const reqMod = inp.dataset.requiresMod;
    const installed = hasModMeta ? Boolean(modDetails[reqMod]?.installed) : true;
    inp.disabled = !installed;
    const row = inp.closest('.trainer-row');
    if (row) row.classList.toggle('is-mod-missing', !installed);
    const warnEl = document.getElementById(`${inp.id}-warn`);
    if (warnEl) {
      warnEl.style.display = installed ? 'none' : 'inline-block';
      warnEl.textContent = `\u26a0 Mod nicht installiert (${reqMod})`;
    }
  });
  const clearFowBtn = document.getElementById('sf-clear-fow');
  const clearFowWarn = document.getElementById('sf-clear-fow-warn');
  const utilityInstalled = hasModMeta ? Boolean(modDetails.UtilityMod?.installed) : true;
  if (clearFowBtn) {
    clearFowBtn.disabled = !utilityInstalled;
    const row = clearFowBtn.closest('.trainer-row');
    if (row) row.classList.toggle('is-mod-missing', !utilityInstalled);
  }
  if (clearFowWarn) {
    clearFowWarn.style.display = utilityInstalled ? 'none' : 'inline-block';
    clearFowWarn.textContent = '\u26a0 Mod nicht installiert (UtilityMod)';
  }
  const installedCount = Object.values(modDetails).filter((d) => d.installed).length + (fsStat.extraInstalledMods?.length || 0);
  if (fsStat.vanillaMode) {
    document.getElementById('sf-sml-state').textContent = 'Vanilla-Modus (Alle Mods aus)';
  } else if (data.modLoader?.smlInstalled) {
    document.getElementById('sf-sml-state').textContent = `Aktiv (${installedCount} Mod${installedCount === 1 ? '' : 's'} \u2022 Profil: ${fsStat.activeProfile || 'Default'})`;
  } else {
    document.getElementById('sf-sml-state').textContent = 'Nicht installiert';
  }

  const contentLibInstalled = hasModMeta ? Boolean(modDetails.ContentLib?.installed) : true;
  const tab2Warn = document.getElementById('sf-tab2-contentlib-warn');
  if (tab2Warn) tab2Warn.style.display = contentLibInstalled ? 'none' : 'block';

  const spawnerWarn = document.getElementById('sf-spawner-warn');
  if (spawnerWarn) spawnerWarn.style.display = utilityInstalled ? 'none' : 'inline-block';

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
    ? contentLibInstalled
      ? `Aktiv (${own.activeCount} Rezepte, ${formatRate(appSettings.satisfactory.targetRatePerMin)})`
      : 'Bereit (ContentLib nicht installiert!)'
    : 'Aus (Normal)';

  // Dynamically adapt main setup button when mods are already installed
  const setupBtn = document.getElementById('sf-setup-all-mods');
  if (setupBtn) {
    setupBtn.textContent =
      data.modLoader?.smlInstalled || own.anyInstalled
        ? '\u2699 Mods auswaehlen / aktualisieren'
        : '\u2699 Mods auswaehlen & einrichten';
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
  document.getElementById('sf-infiniteMachines').checked = Boolean((own.installed || p.infiniteMachines) && contentLibInstalled);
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
  'sf-fillAllContainers': '!unlockall',
  'sf-godMode': '!god',
  'sf-noFallDamage': '!noclip',
  'sf-flightMode': ['!fly', '!nopower']
};

function renderSfModSections(fsStat) {
  const installedEl = document.getElementById('sf-installed-mods-list');
  const uninstalledEl = document.getElementById('sf-uninstalled-mods-list');
  const installedCnt = document.getElementById('sf-installed-mods-count');
  const uninstalledCnt = document.getElementById('sf-uninstalled-mods-count');
  if (!installedEl || !uninstalledEl) return;

  const mods = Array.isArray(fsStat.recommendedMods) ? fsStat.recommendedMods : [];
  const modDetails = fsStat.modDetails || {};
  const extraInstalled = Array.isArray(fsStat.extraInstalledMods) ? fsStat.extraInstalledMods : [];
  const installedMods = [
    ...mods.filter((m) => Boolean(modDetails[m.ref]?.installed)),
    ...extraInstalled
  ];
  const uninstalledMods = mods.filter((m) => !modDetails[m.ref]?.installed);

  if (installedCnt) installedCnt.textContent = `${installedMods.length} installiert`;
  if (uninstalledCnt) uninstalledCnt.textContent = `${uninstalledMods.length} verfuegbar`;

  const buildRow = (mod, isInstalled) => {
    const inProfile = typeof mod.inProfile === 'boolean' ? mod.inProfile : Boolean(modDetails[mod.ref]?.inProfile);
    const row = document.createElement('div');
    row.className = 'trainer-row';
    row.style.cursor = 'default';
    const timingClass = mod.timing === 'Live im Spiel' ? 'badge-live' : 'badge-startup';
    const profileBadge = inProfile
      ? '<span class="badge-profile-on">Im Profil</span>'
      : '<span class="badge-off">Nicht im Profil</span>';
    const coreBadge = mod.core ? '<span class="pill">Basis</span>' : '';
    const warnHtml = mod.warning ? `<div class="sf-mod-check-warning">&#9888; ${mod.warning}</div>` : '';
    const btnText = isInstalled ? 'Deinstallieren' : 'Installieren';
    const btnClass = isInstalled ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm';
    row.innerHTML = `
      <div class="trainer-meta">
        <span class="hotkey">${mod.core ? 'Basis' : 'Mod'}</span>
        <div>
          <div class="trainer-name">
            <span>${mod.name}</span>
            ${coreBadge}
            <span class="${timingClass}">${mod.timing || 'Vor Spielstart'}</span>
            ${profileBadge}
          </div>
          <div class="trainer-desc">${mod.desc || ''}${warnHtml}</div>
        </div>
      </div>
      <button type="button" class="${btnClass}" data-sf-mod-action="${mod.ref}" data-enable="${isInstalled ? '0' : '1'}">${btnText}</button>
    `;
    const btn = row.querySelector('[data-sf-mod-action]');
    btn.addEventListener('click', async () => {
      const enable = btn.dataset.enable === '1';
      const selectedProfile = document.getElementById('sf-profile-select')?.value || 'Default';
      btn.disabled = true;
      startSfProgress(
        enable ? `Installiere ${mod.name}...` : `Deinstalliere ${mod.name}...`,
        `[ficsit.app] ${mod.ref} -> ${enable ? 'Installieren' : 'Deinstallieren'}`
      );
      try {
        await window.api.satisfactory.toggleMod({
          modRef: mod.ref,
          enabled: enable,
          profileName: selectedProfile,
          removeFromProfile: !enable
        });
        await loadSatisfactory();
        showToast(
          enable
            ? `${mod.name} installiert! (Wirkt ab dem naechsten Spielstart)`
            : `${mod.name} komplett deinstalliert!`,
          'success'
        );
      } catch (err) {
        sfProgressStep.textContent = `Fehler bei ${mod.name}`;
        sfProgressLog.textContent += `\n[FEHLER] ${err.message || 'Unbekannter Fehler'}`;
        showToast(err.message || `${mod.name} konnte nicht geaendert werden.`, 'error');
      } finally {
        btn.disabled = false;
      }
    });
    return row;
  };

  installedEl.innerHTML = '';
  if (!detectedGames?.satisfactory?.install?.found && !installedMods.length) {
    installedEl.innerHTML = '<div class="empty-state">Bitte oben zuerst „Satisfactory-Ordner waehlen“ klicken, um installierte Mods zu pruefen.</div>';
  } else if (!installedMods.length) {
    installedEl.innerHTML = '<div class="empty-state">Noch keine Mods installiert &ndash; waehle unten bei „Nicht installierte Mods“ aus.</div>';
  } else {
    for (const m of installedMods) installedEl.appendChild(buildRow(m, true));
  }

  uninstalledEl.innerHTML = '';
  if (!uninstalledMods.length) {
    uninstalledEl.innerHTML = '<div class="empty-state">Alle verfuegbaren Mods sind bereits installiert!</div>';
  } else {
    for (const m of uninstalledMods) uninstalledEl.appendChild(buildRow(m, false));
  }
}

document.querySelectorAll('#sftab-trainer .toggle').forEach((inp) => {
  inp.addEventListener('change', async () => {
    try {
      await window.api.satisfactory.saveProfile(readSatisfactoryForm());

      // Toggle own ContentLib machine mod directly on/off when Alt+F5 / sf-infiniteMachines changes
      if (inp.id === 'sf-infiniteMachines') {
        const sf = appSettings.satisfactory;
        const res = await window.api.satisfactory.toggleOwnMod({
          enabled: inp.checked,
          categories: sf.categories,
          mode: sf.mode,
          targetPerMin: sf.targetRatePerMin,
          recipeOverrides: sf.recipeOverrides
        });
        await loadSatisfactory();
        showToast(
          inp.checked
            ? `Maschinen-Turbo AN (${res.count || 0} Rezepte auf ${formatRate(sf.targetRatePerMin)})!`
            : 'Maschinen-Turbo AUS (alle Maschinen wieder normal)!',
          'success'
        );
        return;
      }

      const rawCmd = SF_TOGGLE_COMMANDS[inp.id];
      if (rawCmd && document.getElementById('sf-autoSend')?.checked) {
        const cmds = Array.isArray(rawCmd) ? rawCmd : [rawCmd];
        const sentList = [];
        for (const cmd of cmds) {
          const res = await window.api.satisfactory.sendCommand(cmd);
          if (res.sent) sentList.push(cmd);
        }
        if (sentList.length) {
          showToast(`Im Spiel umgeschaltet (${sentList.join(' + ')})`, 'success');
        } else {
          await window.api.satisfactory.copyCommand(cmds.join(' '));
          showToast(`Befehl kopiert (${cmds[0]}) – falls Spiel laeuft: Enter druecken & Strg+V`, 'info');
        }
      }
    } catch {
      // ignore silent autosave errors
    }
  });
});

document.getElementById('sf-clear-fow').addEventListener('click', async () => {
  const cmd = '!clearfow';
  try {
    const res = await window.api.satisfactory.sendCommand(cmd);
    if (res && res.sent) {
      showToast('Karten-Nebel im Spiel aufgedeckt (!clearfow gesendet)!', 'success');
    } else {
      await window.api.satisfactory.copyCommand(cmd);
      showToast('Befehl !clearfow kopiert – im Spiel Enter druecken & mit Strg+V einfuegen!', 'info');
    }
  } catch {
    await window.api.satisfactory.copyCommand(cmd);
    showToast('Befehl !clearfow kopiert!', 'info');
  }
});

document.getElementById('sf-open-scim-map').addEventListener('click', () => {
  window.api.games.openUrl('https://satisfactory-calculator.com/en/interactive-map');
  showToast('SCIM Hoehlen-Karte im Browser geoeffnet (rechts unter Map Options „Caves“ aktivieren)!', 'info');
});

document.getElementById('sf-verify-mods-btn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const repairBtn = document.getElementById('sf-repair-mods-btn');
  btn.disabled = true;
  startSfProgress('Pruefe alle installierten Mods & Dateien auf Fehler...', '[Pruefung] Starte Mod-Check...');
  try {
    const res = await window.api.satisfactory.verifyMods();
    sfProgressPct.textContent = '100%';
    sfProgressFill.style.width = '100%';
    const lines = [];
    for (const c of res.checks || []) lines.push(`[OK] ${c}`);
    for (const iss of res.issues || []) lines.push(`[FEHLER] ${iss}`);
    sfProgressLog.textContent = lines.join('\n') || '[OK] Pruefung abgeschlossen.';
    if (repairBtn) repairBtn.style.display = res.ok ? 'none' : 'inline-flex';
    if (res.ok) {
      sfProgressStep.textContent = `Alles in Ordnung (${res.installedCount} Mod(s), 0 Fehler)!`;
      showToast(`Alles in Ordnung: ${res.installedCount} Mod(s) geprueft, 0 Fehler!`, 'success');
    } else {
      sfProgressStep.textContent = `${res.issues.length} Problem(e) gefunden – klicke auf „Fehler automatisch beheben“!`;
      showToast(`${res.issues.length} Problem(e) gefunden – jetzt „Fehler automatisch beheben“ klicken!`, 'error');
    }
    await loadSatisfactory();
  } catch (err) {
    sfProgressStep.textContent = 'Fehler bei der Pruefung';
    sfProgressLog.textContent += `\n[FEHLER] ${err.message || 'Unbekannter Fehler'}`;
    showToast(err.message || 'Pruefung fehlgeschlagen.', 'error');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('sf-repair-mods-btn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  const selectedProfile = document.getElementById('sf-profile-select')?.value || 'Default';
  startSfProgress('Behebe gefundene Mod-Fehler...', `[Reparatur] Starte automatische Reparatur (${selectedProfile})...`);
  try {
    const res = await window.api.satisfactory.repairMods({ profileName: selectedProfile });
    const lines = [];
    for (const fx of res.fixed || []) lines.push(`[REPARIERT] ${fx}`);
    for (const c of res.checks || []) lines.push(`[OK] ${c}`);
    for (const iss of res.issues || []) lines.push(`[REST-HINWEIS] ${iss}`);
    sfProgressLog.textContent = lines.join('\n') || '[OK] Reparatur abgeschlossen.';
    if (res.ok) {
      btn.style.display = 'none';
      sfProgressStep.textContent = `Alle Fehler behoben (${res.installedCount} Mod(s), 0 Fehler)!`;
      showToast(`Alle Fehler automatisch behoben (${res.installedCount} Mods aktiv)!`, 'success');
    } else {
      sfProgressStep.textContent = `Teilweise behoben (${res.issues.length} Hinweis(e) uebrig).`;
      showToast(`Reparatur abgeschlossen – ${res.issues.length} Hinweis(e) uebrig.`, 'info');
    }
    await loadSatisfactory();
  } catch (err) {
    sfProgressStep.textContent = 'Reparatur fehlgeschlagen';
    sfProgressLog.textContent += `\n[FEHLER] ${err.message || 'Unbekannter Fehler'}`;
    showToast(err.message || 'Fehler konnten nicht behoben werden.', 'error');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('sf-uninstall-all-mods-btn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  const selectedProfile = document.getElementById('sf-profile-select')?.value || 'Default';
  startSfProgress('Deinstalliere alle Mods...', `[Deinstallieren] Profil "${selectedProfile}"...`);
  try {
    await window.api.satisfactory.uninstallAllMods({ profileName: selectedProfile });
    await loadSatisfactory();
    showToast('Alle Mods wurden komplett deinstalliert!', 'success');
  } catch (err) {
    sfProgressStep.textContent = 'Fehler beim Deinstallieren';
    sfProgressLog.textContent += `\n[FEHLER] ${err.message || 'Unbekannter Fehler'}`;
    showToast(err.message || 'Mods konnten nicht deinstalliert werden.', 'error');
  } finally {
    btn.disabled = false;
  }
});

let lastFicsitStatus = {};

function openSfModsModal() {
  const backdrop = document.getElementById('sf-mods-modal-backdrop');
  const listEl = document.getElementById('sf-mods-checklist');
  if (!backdrop || !listEl) return;

  const mods = Array.isArray(lastFicsitStatus.recommendedMods) ? lastFicsitStatus.recommendedMods : [];
  const modDetails = lastFicsitStatus.modDetails || {};
  const anyActive = Object.values(modDetails).some((d) => d.installed || d.inProfile);

  listEl.innerHTML = '';
  for (const mod of mods) {
    const info = modDetails[mod.ref] || {};
    const isInstalled = Boolean(info.installed);
    const inProfile = Boolean(info.inProfile);
    const defaultChecked = anyActive ? (isInstalled || inProfile) : Boolean(mod.core);
    const row = document.createElement('label');
    row.className = 'sf-mod-check-row';
    const timingClass = mod.timing === 'Live im Spiel' ? 'badge-live' : 'badge-startup';
    const installedBadge = isInstalled
      ? '<span class="badge-on">&#9679; Installiert</span>'
      : '<span class="badge-off">&#9675; Nicht installiert</span>';
    const profileBadge = inProfile
      ? '<span class="badge-profile-on">Im Profil</span>'
      : '';
    const coreBadge = mod.core ? '<span class="pill">Basis</span>' : '';
    const warnHtml = mod.warning ? `<div class="sf-mod-check-warning">&#9888; ${mod.warning}</div>` : '';
    row.innerHTML = `
      <input type="checkbox" class="sf-mod-checkbox" value="${mod.ref}" data-core="${mod.core ? '1' : '0'}" ${defaultChecked ? 'checked' : ''} />
      <div>
        <div class="sf-mod-check-title">
          <span>${mod.name}</span>
          ${coreBadge}
          <span class="${timingClass}">${mod.timing || 'Vor Spielstart'}</span>
          ${installedBadge}
          ${profileBadge}
        </div>
        <div class="sf-mod-check-desc">${mod.desc || ''}</div>
        ${warnHtml}
      </div>
    `;
    listEl.appendChild(row);
  }

  backdrop.style.display = 'flex';
}

function closeSfModsModal() {
  const backdrop = document.getElementById('sf-mods-modal-backdrop');
  if (backdrop) backdrop.style.display = 'none';
}

document.getElementById('sf-setup-all-mods').addEventListener('click', () => {
  openSfModsModal();
});

document.getElementById('sf-mods-btn-cancel').addEventListener('click', closeSfModsModal);
document.getElementById('sf-mods-modal-backdrop').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeSfModsModal();
});

document.getElementById('sf-mods-select-all').addEventListener('click', () => {
  document.querySelectorAll('.sf-mod-checkbox').forEach((cb) => { cb.checked = true; });
});
document.getElementById('sf-mods-select-core').addEventListener('click', () => {
  document.querySelectorAll('.sf-mod-checkbox').forEach((cb) => { cb.checked = cb.dataset.core === '1'; });
});
document.getElementById('sf-mods-select-none').addEventListener('click', () => {
  document.querySelectorAll('.sf-mod-checkbox').forEach((cb) => { cb.checked = false; });
});

document.getElementById('sf-mods-btn-install').addEventListener('click', async (e) => {
  const selectedRefs = Array.from(document.querySelectorAll('.sf-mod-checkbox:checked')).map((cb) => cb.value);
  closeSfModsModal();

  const btn = document.getElementById('sf-setup-all-mods');
  const installBtn = e.currentTarget;
  btn.disabled = true;
  installBtn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = 'Richte ein...';
  startSfProgress(
    `Richte ${selectedRefs.length} ausgewaehlte Mod(s) ein...`,
    `[Start] Ausgewaehlt: ${selectedRefs.length ? selectedRefs.join(', ') : 'Keine'}`
  );

  try {
    await window.api.satisfactory.saveProfile(readSatisfactoryForm());
    await window.api.satisfactory.enableConsole();
    const selectedProfile = document.getElementById('sf-profile-select')?.value || 'Default';
    const sf = appSettings.satisfactory;
    const res = await window.api.satisfactory.installModPack({
      modRefs: selectedRefs,
      syncRecommended: true,
      categories: sf.categories,
      mode: sf.mode,
      targetPerMin: sf.targetRatePerMin,
      recipeOverrides: sf.recipeOverrides,
      profileName: selectedProfile
    });
    await loadSatisfactory();
    showToast(
      `${selectedRefs.length} ausgewaehlte Mod(s) im Profil "${selectedProfile}" eingerichtet (${res.ownModDeploy?.count || 0} eigene Rezepte aktiv)!`,
      'success'
    );
  } catch (err) {
    sfProgressStep.textContent = 'Fehler bei der Einrichtung';
    sfProgressLog.textContent += `\n[FEHLER] ${err.message || 'Unbekannter Fehler'}`;
    showToast(err.message || 'Satisfactory-Mods konnten nicht eingerichtet werden.', 'error');
  } finally {
    btn.disabled = false;
    installBtn.disabled = false;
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
    appSettings.satisfactory.targetRatePerMin = rate;
    persistSatisfactorySettings(true);
    renderRecipeAccordion();
  });
});

const sfTargetRateInput = document.getElementById('sf-target-rate');
sfTargetRateInput.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  if (val >= 10 && val <= 60000) {
    clearTimeout(sfRateInputTimer);
    sfRateInputTimer = setTimeout(() => {
      appSettings.satisfactory.targetRatePerMin = Math.round(val);
      persistSatisfactorySettings(true);
      renderRecipeAccordion();
    }, 350);
  }
});
sfTargetRateInput.addEventListener('change', (e) => {
  clearTimeout(sfRateInputTimer);
  const rate = Math.max(10, Math.min(60000, Math.round(Number(e.target.value) || 10000)));
  e.target.value = rate;
  appSettings.satisfactory.targetRatePerMin = rate;
  persistSatisfactorySettings(true);
  renderRecipeAccordion();
});

document.getElementById('sf-ownmod-mode').addEventListener('change', (e) => {
  appSettings.satisfactory.mode = e.target.value || 'rate';
  persistSatisfactorySettings(true);
});

document.getElementById('sf-byproduct-mode').addEventListener('change', (e) => {
  appSettings.satisfactory.byproductMode = e.target.value || 'normal';
  persistSatisfactorySettings(true);
  renderRecipeAccordion();
});

document.getElementById('sf-autoSend').addEventListener('change', (e) => {
  appSettings.satisfactory.autoSend = e.target.checked;
  persistSatisfactorySettings(false);
});

document.getElementById('sf-autoBackup').addEventListener('change', (e) => {
  appSettings.satisfactory.autoBackup = e.target.checked;
  persistSatisfactorySettings(false);
});

document.getElementById('sf-recipe-search').addEventListener('input', () => {
  collapsedDuringSearch.clear();
  renderRecipeAccordion();
});

document.getElementById('sf-clear-search').addEventListener('click', () => {
  const inp = document.getElementById('sf-recipe-search');
  if (inp) {
    inp.value = '';
    inp.focus();
  }
  collapsedDuringSearch.clear();
  renderRecipeAccordion();
});

document.getElementById('sf-recipe-filter').addEventListener('change', () => {
  collapsedDuringSearch.clear();
  renderRecipeAccordion();
});

document.getElementById('sf-enable-all-cats').addEventListener('click', () => {
  for (const m of SF_CATEGORY_META) appSettings.satisfactory.categories[m.key] = true;
  for (const [id, ov] of Object.entries(appSettings.satisfactory.recipeOverrides || {})) {
    if (ov && typeof ov.enabled === 'boolean') {
      delete ov.enabled;
      pruneRecipeOverride(id);
    }
  }
  persistSatisfactorySettings(true);
  renderRecipeAccordion();
  showToast('Alle 291 Rezepte wurden aktiviert!', 'success');
});

document.getElementById('sf-disable-all-cats').addEventListener('click', () => {
  for (const m of SF_CATEGORY_META) appSettings.satisfactory.categories[m.key] = false;
  for (const [id, ov] of Object.entries(appSettings.satisfactory.recipeOverrides || {})) {
    if (ov && typeof ov.enabled === 'boolean') {
      delete ov.enabled;
      pruneRecipeOverride(id);
    }
  }
  persistSatisfactorySettings(true);
  renderRecipeAccordion();
  showToast('Alle Kategorien wurden deaktiviert – du kannst jetzt einzelne Rezepte gezielt einschalten.', 'info');
});

document.getElementById('sf-expand-all-cats').addEventListener('click', () => {
  collapsedDuringSearch.clear();
  for (const m of SF_CATEGORY_META) openRecipeCategories.add(m.key);
  renderRecipeAccordion();
});

document.getElementById('sf-collapse-all-cats').addEventListener('click', () => {
  openRecipeCategories.clear();
  for (const m of SF_CATEGORY_META) collapsedDuringSearch.add(m.key);
  renderRecipeAccordion();
});

function resetAllToGameDefault() {
  for (const m of SF_CATEGORY_META) appSettings.satisfactory.categories[m.key] = false;
  appSettings.satisfactory.recipeOverrides = {};
  const inp = document.getElementById('sf-recipe-search');
  if (inp) inp.value = '';
  const flt = document.getElementById('sf-recipe-filter');
  if (flt) flt.value = 'all';
  collapsedDuringSearch.clear();
  persistSatisfactorySettings(true);
  renderRecipeAccordion();
  showToast('Alle 291 Rezepte auf Satisfactory Spiel-Standard (Original-Tempo) geschaltet!', 'success');
}

document.getElementById('sf-reset-all-defaults').addEventListener('click', resetAllToGameDefault);
document.getElementById('sf-rate-game-default').addEventListener('click', resetAllToGameDefault);

document.getElementById('sf-reset-recipe-overrides').addEventListener('click', () => {
  appSettings.satisfactory.recipeOverrides = {};
  persistSatisfactorySettings(true);
  renderRecipeAccordion();
  showToast('Alle Einzel-Rezepte wurden wieder auf den Standard zurueckgesetzt.', 'success');
});

document.getElementById('sf-apply-ownmod').addEventListener('click', async () => {
  try {
    const sf = appSettings.satisfactory;
    const rateInput = document.getElementById('sf-target-rate');
    if (rateInput) {
      sf.targetRatePerMin = Math.max(10, Math.min(60000, Math.round(Number(rateInput.value) || 10000)));
    }
    sf.mode = document.getElementById('sf-ownmod-mode')?.value || 'rate';
    sf.byproductMode = document.getElementById('sf-byproduct-mode')?.value || 'normal';
    await window.api.settings.save({ satisfactory: sf });

    const res = await window.api.satisfactory.toggleOwnMod({
      enabled: true,
      categories: sf.categories,
      mode: sf.mode,
      byproductMode: sf.byproductMode,
      targetPerMin: sf.targetRatePerMin,
      recipeOverrides: sf.recipeOverrides
    });
    await loadSatisfactory();
    updateSaveBadge(`Gespeichert & aktiv (${res.count} Rezepte)`);
    showToast(
      `Maschinen-Turbo uebernommen (${res.count} Rezepte auf ${formatRate(sf.targetRatePerMin)})!`,
      'success'
    );
  } catch (err) {
    showToast(err.message || 'Einstellungen konnten nicht uebernommen werden.', 'error');
  }
});

document.getElementById('sf-disable-ownmod').addEventListener('click', async () => {
  try {
    await window.api.satisfactory.toggleOwnMod({ enabled: false });
    await loadSatisfactory();
    showToast('Maschinen-Turbo komplett ausgeschaltet (Normale Spiel-Rezepte aktiv)!', 'success');
  } catch (err) {
    showToast(err.message || 'Konnte Maschinen-Turbo nicht deaktivieren.', 'error');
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
    ? `Installiert & Aktiv (v${status.modVersion})`
    : 'Nicht installiert (Vanilla)';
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

  const isInstalled = Boolean(status.installed);
  const facWarn = document.getElementById('fac-cheats-warn');
  if (facWarn) facWarn.style.display = isInstalled ? 'none' : 'inline-block';
  document.querySelectorAll('#panel-factorio input[type="checkbox"], #panel-factorio input[type="range"]').forEach((inp) => {
    inp.disabled = !isInstalled;
    const row = inp.closest('.trainer-row');
    if (row) row.classList.toggle('is-mod-missing', !isInstalled);
  });

  const facInstEl = document.getElementById('fac-installed-mods-list');
  const facUninstEl = document.getElementById('fac-uninstalled-mods-list');
  const facInstCnt = document.getElementById('fac-installed-mods-count');
  const facUninstCnt = document.getElementById('fac-uninstalled-mods-count');
  if (facInstEl && facUninstEl) {
    if (facInstCnt) facInstCnt.textContent = isInstalled ? '1 installiert' : '0 installiert';
    if (facUninstCnt) facUninstCnt.textContent = isInstalled ? '0 verfuegbar' : '1 verfuegbar';
    const cardHtml = `
      <div class="trainer-row" style="cursor:default;">
        <div class="trainer-meta">
          <span class="hotkey">Lua</span>
          <div>
            <div class="trainer-name">GameForge Factorio-Mod ${isInstalled ? '<span class="badge-on">&#9679; Installiert</span>' : '<span class="badge-off">&#9675; Nicht installiert</span>'}</div>
            <div class="trainer-desc">Schaltet alle Factorio-Cheats frei (God-Mode, Cheat-Mode, Sofort-Crafting, Mega-Reichweite, Tech-Tree, Unendliche Maschinen, Kisten fuellen).</div>
          </div>
        </div>
        <button type="button" class="btn ${isInstalled ? 'btn-danger' : 'btn-primary'} btn-sm" id="fac-mod-toggle-action">${isInstalled ? 'Deinstallieren' : 'Installieren'}</button>
      </div>
    `;
    facInstEl.innerHTML = isInstalled ? cardHtml : '<div class="empty-state">Noch keine Mod installiert &ndash; rechts installieren!</div>';
    facUninstEl.innerHTML = isInstalled ? '<div class="empty-state">Alle verfuegbaren Mods sind installiert!</div>' : cardHtml;
    const actBtn = (isInstalled ? facInstEl : facUninstEl).querySelector('button');
    if (actBtn) {
      actBtn.removeAttribute('id');
      actBtn.addEventListener('click', () => {
        document.getElementById(isInstalled ? 'fac-uninstall-btn' : 'fac-setup-all-mods').click();
      });
    }
  }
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
  const rwInstalled = Boolean(overview.modStatus?.installed);
  if (rwInstalled) {
    modStatusEl.textContent = `Installiert & Aktiv${overview.modStatus.enabledInConfig ? ' (in ModsConfig.xml)' : ''}`;
  } else if (overview.modsDir) {
    modStatusEl.textContent = 'Nicht installiert (Vanilla \u2022 Ordner bereit)';
  } else {
    modStatusEl.textContent = 'Bitte einmal deinen RimWorld Mods-Ordner waehlen';
  }

  const rwInstEl = document.getElementById('rw-installed-mods-list');
  const rwUninstEl = document.getElementById('rw-uninstalled-mods-list');
  const rwInstCnt = document.getElementById('rw-installed-mods-count');
  const rwUninstCnt = document.getElementById('rw-uninstalled-mods-count');
  if (rwInstEl && rwUninstEl) {
    if (rwInstCnt) rwInstCnt.textContent = rwInstalled ? '1 installiert' : '0 installiert';
    if (rwUninstCnt) rwUninstCnt.textContent = rwInstalled ? '0 verfuegbar' : '1 verfuegbar';
    const rwCardHtml = `
      <div class="trainer-row" style="cursor:default;">
        <div class="trainer-meta">
          <span class="hotkey">XML</span>
          <div>
            <div class="trainer-name">GameForge RimWorld-Mod ${rwInstalled ? '<span class="badge-on">&#9679; Installiert</span>' : '<span class="badge-off">&#9675; Nicht installiert</span>'}</div>
            <div class="trainer-desc">Riesige Item-Stapel &amp; Sofort-Crafting (wird automatisch in <code>ModsConfig.xml</code> aktiviert).</div>
          </div>
        </div>
        <button type="button" class="btn ${rwInstalled ? 'btn-danger' : 'btn-primary'} btn-sm" id="rw-mod-toggle-action">${rwInstalled ? 'Deinstallieren' : 'Installieren'}</button>
      </div>
    `;
    rwInstEl.innerHTML = rwInstalled ? rwCardHtml : '<div class="empty-state">Noch keine Mod installiert &ndash; rechts installieren!</div>';
    rwUninstEl.innerHTML = rwInstalled ? '<div class="empty-state">Alle verfuegbaren Mods sind installiert!</div>' : rwCardHtml;
    const rwActBtn = (rwInstalled ? rwInstEl : rwUninstEl).querySelector('button');
    if (rwActBtn) {
      rwActBtn.removeAttribute('id');
      rwActBtn.addEventListener('click', () => {
        document.getElementById(rwInstalled ? 'rw-uninstall-mod-btn' : 'rw-setup-all-mods').click();
      });
    }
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

let cachedChangelog = [];
let currentAppVersion = '';

function openChangelogModal(isAfterUpdate = false) {
  const backdrop = document.getElementById('changelog-modal-backdrop');
  const titleEl = document.getElementById('changelog-modal-title');
  const subEl = document.getElementById('changelog-modal-subtitle');
  const bodyEl = document.getElementById('changelog-modal-body');
  if (!backdrop || !bodyEl) return;

  if (titleEl) {
    titleEl.textContent = isAfterUpdate
      ? `Update erfolgreich! Neu in v${currentAppVersion}`
      : `Was ist neu? (Aktuell: v${currentAppVersion || '?'})`;
  }
  if (subEl) {
    subEl.textContent = isAfterUpdate
      ? 'Hier sind alle neuen Funktionen & Fehlerbehebungen dieses Updates:'
      : 'Alle Aenderungen & bisherigen Updates im Ueberblick:';
  }

  bodyEl.innerHTML = '';
  if (!cachedChangelog.length) {
    bodyEl.innerHTML = '<div class="empty-state">Keine Changelog-Eintraege gefunden.</div>';
  } else {
    for (const entry of cachedChangelog) {
      const isCur = entry.version === currentAppVersion;
      const card = document.createElement('div');
      card.className = `changelog-entry${isCur ? ' is-current' : ''}`;
      const itemsHtml = (entry.changes || []).map((c) => `<li>${c}</li>`).join('');
      card.innerHTML = `
        <div class="changelog-ver-row">
          <div class="changelog-ver-title">
            v${entry.version} &ndash; ${entry.title || 'Update'}
            ${isCur ? '<span class="badge-on">NEU</span>' : ''}
          </div>
          <span class="changelog-date">${entry.date || ''}</span>
        </div>
        <ul class="changelog-items">${itemsHtml}</ul>
      `;
      bodyEl.appendChild(card);
    }
  }

  backdrop.style.display = 'flex';
  const closeBtn = document.getElementById('changelog-btn-close');
  if (closeBtn) closeBtn.focus();
  if (isAfterUpdate && cachedChangelog[0]) {
    announceForScreenReader(
      `Update auf Version ${currentAppVersion}: ${cachedChangelog[0].title}. ${(cachedChangelog[0].changes || []).join(' ')}`
    );
  }
}

function closeChangelogModal() {
  const backdrop = document.getElementById('changelog-modal-backdrop');
  if (backdrop) backdrop.style.display = 'none';
  if (currentAppVersion) {
    localStorage.setItem('gf_last_seen_version', currentAppVersion);
    if (!appSettings.ui) appSettings.ui = {};
    appSettings.ui.lastSeenVersion = currentAppVersion;
    window.api.settings.save({ ui: { lastSeenVersion: currentAppVersion } }).catch(() => {});
  }
}

document.getElementById('btn-changelog').addEventListener('click', () => openChangelogModal(false));
document.getElementById('changelog-btn-close').addEventListener('click', closeChangelogModal);
document.getElementById('changelog-modal-backdrop').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeChangelogModal();
});

async function loadUpdaterInfo() {
  try {
    const info = await window.api.updater.info();
    currentAppVersion = info.version || '';
    cachedChangelog = Array.isArray(info.changelog) ? info.changelog : [];
    versionPill.textContent = `v${info.version}`;
    const brandTag = document.getElementById('brand-version-tag');
    if (brandTag) brandTag.textContent = `COMPANION v${info.version}`;
    updaterStatus.textContent = `Direkt-Updater bereit (v${info.version})`;
    const hasShortcut = await window.api.updater.hasShortcut();
    if (hasShortcut) {
      document.getElementById('btn-create-shortcut').textContent = 'Desktop-Verknuepfung aktualisieren';
    }
    const lastSeen = appSettings.ui?.lastSeenVersion || localStorage.getItem('gf_last_seen_version') || '';
    if (currentAppVersion && lastSeen !== currentAppVersion && cachedChangelog.length > 0) {
      openChangelogModal(true);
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
      openFolder: mode === 'file',
      uiSnapshot: {
        satisfactoryForm: readSatisfactoryForm(),
        freeHubUnlocks: Boolean(document.getElementById('sf-freeHubUnlocks')?.checked),
        freeBuilding: Boolean(document.getElementById('sf-freeBuilding')?.checked),
        targetRateInputValue: document.getElementById('sf-target-rate')?.value,
        modeSelectValue: document.getElementById('sf-ownmod-mode')?.value,
        profileSelectValue: document.getElementById('sf-profile-select')?.value,
        autoSend: Boolean(document.getElementById('sf-autoSend')?.checked),
        autoBackup: Boolean(document.getElementById('sf-autoBackup')?.checked),
        appSettingsSatisfactory: appSettings.satisfactory
      }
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
  try {
    const saved = await window.api.settings.load();
    if (saved) {
      appSettings = saved;
      if (typeof saved.ui?.highContrast === 'boolean') {
        highContrastEnabled = saved.ui.highContrast;
      }
      if (typeof saved.ui?.speech === 'boolean') {
        speechEnabled = saved.ui.speech;
      }
      applyAccessibilityState();
      applySatisfactorySettingsToUI();
    }
  } catch {
    // ignore fallback
  }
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
