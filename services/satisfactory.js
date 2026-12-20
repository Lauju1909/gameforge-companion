const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const DEFAULT_PROFILE = {
  unlimitedItems: false,
  fillAllContainers: false,
  godMode: false,
  noFallDamage: false,
  infiniteMachines: false,
  flightMode: false,
  noPower: false,
  unlockAll: false
};

const ITEM_CATALOG = [
  { id: 'Desc_IronPlate_C', name: 'Eisenplatten', stack: 500 },
  { id: 'Desc_Cement_C', name: 'Beton', stack: 500 },
  { id: 'Desc_IronPlateReinforced_C', name: 'Verstaerkte Eisenplatten', stack: 200 },
  { id: 'Desc_ModularFrameHeavy_C', name: 'Schwere Modulare Rahmen', stack: 100 },
  { id: 'Desc_Computer_C', name: 'Computer', stack: 100 },
  { id: 'Desc_ComputerSuper_C', name: 'Supercomputer', stack: 100 },
  { id: 'Desc_Motor_C', name: 'Motoren', stack: 100 },
  { id: 'Desc_MotorLightweight_C', name: 'Turbomotoren', stack: 100 },
  { id: 'Desc_CrystalShard_C', name: 'Energieschnecken / Power Shards', stack: 100 },
  { id: 'Desc_WAT1_C', name: 'Somersloop', stack: 50 },
  { id: 'Desc_WAT2_C', name: 'Mercer-Sphaere', stack: 50 },
  { id: 'Desc_ResourceSinkCoupon_C', name: 'FICSIT-Coupons (Tickets)', stack: 500 }
];

const CONSOLE_PRESETS = [
  {
    id: 'unlimitedItems',
    hotkey: 'F1',
    name: 'Unbegrenzte Items (Kostenlos bauen & Spawnen)',
    category: 'Items',
    description: 'Kein Materialverbrauch beim Bauen + beliebige Items sofort ins Inventar geben.',
    command: '!nocost'
  },
  {
    id: 'fillAllContainers',
    hotkey: 'F2',
    name: 'Alle Container voll mit Items',
    category: 'Lager',
    description: 'Fuellt Lagercontainer vollstaendig auf (ueber Pak Utility / Mod-Preset).',
    command: '!giveall 500'
  },
  {
    id: 'godMode',
    hotkey: 'F3',
    name: 'God-Mode (Unverwundbar)',
    category: 'Spieler',
    description: 'Kein Schaden durch Gegner, Gas, Strahlung oder Explosionen.',
    command: '!god'
  },
  {
    id: 'noFallDamage',
    hotkey: 'F4',
    name: 'Kein Fallschaden',
    category: 'Spieler',
    description: 'Schaltet jeglichen Fallschaden komplett aus (auch ohne Jetpack).',
    command: '!nofalldamage'
  },
  {
    id: 'infiniteMachines',
    hotkey: 'F5',
    name: 'Unendliche Maschinen (Kein Material & Keine Zeit)',
    category: 'Fabrik',
    description: 'Maschinen produzieren sofort & unendlich ohne Eingangs-Material und ohne Produktionszeit.',
    command: '!instantcraft'
  },
  {
    id: 'flightMode',
    hotkey: 'F6',
    name: 'Flugmodus (AGS / Pak Utility)',
    category: 'Bewegung',
    description: 'Freies Fliegen ueber deine gesamte Fabrik.',
    command: '!fly'
  },
  {
    id: 'noPower',
    hotkey: 'F7',
    name: 'Kein Stromverbrauch',
    category: 'Fabrik',
    description: 'Alle Maschinen laufen dauerhaft ohne Stromnetz.',
    command: '!nopower'
  },
  {
    id: 'fog',
    hotkey: 'F8',
    name: 'Nebel deaktivieren (Konsole)',
    category: 'Grafik',
    description: 'Entfernt volumetrischen Nebel fuer klare Sicht.',
    command: 'r.Fog 0'
  }
];

function getBackupDir(savesDir) {
  return path.join(savesDir, '_GameForge_Backups');
}

function getProfilePath(configDir) {
  return path.join(configDir, 'GameForge_Satisfactory_Profile.json');
}

function loadProfile(configDir) {
  const file = getProfilePath(configDir);
  if (fs.existsSync(file)) {
    try {
      return { ...DEFAULT_PROFILE, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch {
      return { ...DEFAULT_PROFILE };
    }
  }
  return { ...DEFAULT_PROFILE };
}

function saveProfile(configDir, newProfile) {
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  const merged = { ...DEFAULT_PROFILE, ...newProfile };
  const payload = {
    updatedAt: new Date().toISOString(),
    options: merged,
    generatedCommands: buildCommandBatch(merged)
  };
  fs.writeFileSync(getProfilePath(configDir), JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

function buildCommandBatch(profile) {
  const cmds = [];
  if (profile.godMode) cmds.push('!god');
  if (profile.noFallDamage) cmds.push('!noclip');
  if (profile.unlimitedItems) cmds.push('!nocost');
  if (profile.fillAllContainers) cmds.push('!unlockall');
  if (profile.infiniteMachines) cmds.push('!instantcraft');
  if (profile.flightMode) cmds.push('!fly');
  if (profile.noPower) cmds.push('!nopower');
  if (profile.unlockAll && !profile.fillAllContainers) cmds.push('!unlockall');
  return cmds;
}

function enableConsoleInConfig(configDir) {
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  const inputIni = path.join(configDir, 'Input.ini');
  let content = fs.existsSync(inputIni) ? fs.readFileSync(inputIni, 'utf8') : '';

  if (!content.includes('[/script/engine.inputsettings]')) {
    content += (content && !content.endsWith('\n') ? '\n' : '') + '[/script/engine.inputsettings]\n';
  }
  if (!content.includes('ConsoleKey=F6')) {
    content += 'ConsoleKey=F6\n';
  }

  fs.writeFileSync(inputIni, content, 'utf8');
  return { inputIni, consoleKey: 'F6' };
}

function scanDirectoryRecursive(dir, ext, results = [], depth = 0) {
  if (!dir || !fs.existsSync(dir) || depth > 3) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '_GameForge_Backups') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDirectoryRecursive(fullPath, ext, results, depth + 1);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(ext)) {
      const stat = fs.statSync(fullPath);
      results.push({
        name: entry.name,
        path: fullPath,
        folder: path.basename(dir),
        sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        modifiedAt: stat.mtime.toISOString()
      });
    }
  }
  return results;
}

function detectModLoader(installDir) {
  if (!installDir) return { smlInstalled: false, modsDir: null };
  const modsDir = path.join(installDir, 'FactoryGame', 'Mods');
  const smlDir = path.join(modsDir, 'SML');
  let smlInLock = false;
  if (fs.existsSync(modsDir)) {
    for (const entry of fs.readdirSync(modsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('-lock.json')) {
        try {
          const lockJson = JSON.parse(fs.readFileSync(path.join(modsDir, entry.name), 'utf8'));
          if (lockJson?.mods?.SML) smlInLock = true;
        } catch {}
      }
    }
  }
  return {
    smlInstalled: fs.existsSync(smlDir) || smlInLock,
    modsDir,
    modsDirExists: fs.existsSync(modsDir)
  };
}

function getOverview(savesDir, blueprintsDir, configDir, installDir = null) {
  const saves = scanDirectoryRecursive(savesDir, '.sav').sort(
    (a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt)
  );
  const blueprints = scanDirectoryRecursive(blueprintsDir, '.sbp').sort(
    (a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt)
  );

  const backupDir = getBackupDir(savesDir);
  const backups = fs.existsSync(backupDir)
    ? scanDirectoryRecursive(backupDir, '.sav').sort(
        (a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt)
      )
    : [];

  return {
    savesDir,
    configDir,
    savesDirExists: fs.existsSync(savesDir),
    saves: saves.slice(0, 40),
    blueprints: blueprints.slice(0, 40),
    backups: backups.slice(0, 30),
    profile: loadProfile(configDir),
    modLoader: detectModLoader(installDir),
    items: ITEM_CATALOG,
    presets: CONSOLE_PRESETS
  };
}

function backupSave(savePath, savesDir) {
  if (!savePath || !fs.existsSync(savePath)) {
    throw new Error('Satisfactory-Savegame nicht gefunden.');
  }
  const backupDir = getBackupDir(savesDir);
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const baseName = path.basename(savePath, '.sav');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `${baseName}_${stamp}.sav`);
  fs.copyFileSync(savePath, backupPath);
  return { backupPath, backupName: path.basename(backupPath) };
}

function sendInGameCommand(command) {
  return new Promise((resolve) => {
    const rawCmd = String(command || '').trim();
    if (!rawCmd) return resolve({ sent: false, reason: 'Kein Befehl angegeben.' });
    if (process.platform !== 'win32') {
      return resolve({ sent: false, reason: 'Unter Linux wurde der Befehl in die Zwischenablage kopiert (im Spiel Enter & Strg+V druecken).' });
    }
    const safeCmd = rawCmd.replace(/'/g, "''");

    const psScript = `
$proc = Get-Process -Name "FactoryGame*" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) {
  Write-Output "NOT_RUNNING"
  exit 0
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
[WinFocus]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
Start-Sleep -Milliseconds 120
Set-Clipboard -Value '${safeCmd}'
[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
Start-Sleep -Milliseconds 90
[System.Windows.Forms.SendKeys]::SendWait("^v")
Start-Sleep -Milliseconds 70
[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
Write-Output "SENT"
`;

    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { windowsHide: true },
      (err, stdout) => {
        if (err) {
          resolve({ sent: false, reason: err.message });
          return;
        }
        const out = String(stdout || '').trim();
        if (out.includes('SENT')) {
          resolve({ sent: true, command: safeCmd });
        } else {
          resolve({ sent: false, reason: 'Satisfactory laeuft aktuell nicht.' });
        }
      }
    );
  });
}

module.exports = {
  DEFAULT_PROFILE,
  ITEM_CATALOG,
  CONSOLE_PRESETS,
  getOverview,
  saveProfile,
  enableConsoleInConfig,
  backupSave,
  sendInGameCommand
};
