const fs = require('fs');
const path = require('path');

function getBackupDir(savesDir) {
  return path.join(savesDir, '_GameForge_Backups');
}

function listSaves(savesDir) {
  if (!savesDir || !fs.existsSync(savesDir)) {
    return [];
  }

  const entries = fs.readdirSync(savesDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.rws'))
    .map((e) => {
      const fullPath = path.join(savesDir, e.name);
      const stat = fs.statSync(fullPath);
      return {
        name: e.name,
        path: fullPath,
        sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        modifiedAt: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
}

function getDevModeStatus(prefsFile) {
  if (!prefsFile || !fs.existsSync(prefsFile)) {
    return { exists: false, enabled: false, prefsFile };
  }
  const content = fs.readFileSync(prefsFile, 'utf8');
  const match = content.match(/<devMode>(True|False)<\/devMode>/i);
  return {
    exists: true,
    enabled: match ? match[1].toLowerCase() === 'true' : false,
    prefsFile
  };
}

function setDevMode(prefsFile, enabled) {
  if (!prefsFile || !fs.existsSync(prefsFile)) {
    throw new Error('Prefs.xml wurde nicht gefunden. Starte RimWorld mindestens einmal.');
  }
  let content = fs.readFileSync(prefsFile, 'utf8');
  const val = enabled ? 'True' : 'False';
  if (/<devMode>(True|False)<\/devMode>/i.test(content)) {
    content = content.replace(/<devMode>(True|False)<\/devMode>/i, `<devMode>${val}</devMode>`);
  } else {
    content = content.replace('</PrefsData>', `  <devMode>${val}</devMode>\n</PrefsData>`);
  }
  fs.writeFileSync(prefsFile, content, 'utf8');
  return getDevModeStatus(prefsFile);
}

function createBackup(savePath, savesDir) {
  const backupDir = getBackupDir(savesDir);
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const baseName = path.basename(savePath, '.rws');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `${baseName}_${stamp}.rws`;
  const backupPath = path.join(backupDir, backupName);
  fs.copyFileSync(savePath, backupPath);
  return { backupName, backupPath };
}

function inspectSave(savePath) {
  if (!savePath || !fs.existsSync(savePath)) {
    throw new Error('Savegame-Datei nicht gefunden.');
  }

  const content = fs.readFileSync(savePath, 'utf8');
  const resourceDefs = [
    { def: 'Silver', label: 'Silber' },
    { def: 'Steel', label: 'Stahl' },
    { def: 'ComponentIndustrial', label: 'Bauteile' },
    { def: 'ComponentSpacer', label: 'Fortschr. Bauteile' },
    { def: 'Plasteel', label: 'Plastahl' },
    { def: 'Gold', label: 'Gold' },
    { def: 'MedicineIndustrial', label: 'Medizin' },
    { def: 'MedicineUltratech', label: 'Glitzerwelt-Medizin' }
  ];

  const resources = {};
  for (const r of resourceDefs) {
    const regex = new RegExp(
      `<thing[^>]*>\\s*<def>${r.def}</def>[\\s\\S]*?<stackCount>(\\d+)</stackCount>[\\s\\S]*?</thing>`,
      'g'
    );
    let total = 0;
    let stacks = 0;
    let match;
    while ((match = regex.exec(content)) !== null) {
      total += parseInt(match[1], 10) || 0;
      stacks += 1;
    }
    resources[r.def] = { label: r.label, total, stacks };
  }

  return {
    saveName: path.basename(savePath),
    savePath,
    resources
  };
}

function boostResource(savePath, savesDir, defName, addAmount) {
  if (!savePath || !fs.existsSync(savePath)) {
    throw new Error('Savegame-Datei nicht gefunden.');
  }
  const amount = parseInt(addAmount, 10);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Ungueltige Menge.');
  }

  const backup = createBackup(savePath, savesDir);
  const content = fs.readFileSync(savePath, 'utf8');

  const regex = new RegExp(
    `(<thing[^>]*>\\s*<def>${defName}</def>[\\s\\S]*?<stackCount>)(\\d+)(</stackCount>)`
  );

  if (!regex.test(content)) {
    throw new Error(
      `Kein vorhandener Stapel von "${defName}" in diesem Savegame gefunden. Lege zuerst mindestens 1x im Spiel auf die Karte.`
    );
  }

  const updated = content.replace(regex, (_, prefix, currentVal, suffix) => {
    const nextVal = (parseInt(currentVal, 10) || 0) + amount;
    return `${prefix}${nextVal}${suffix}`;
  });

  fs.writeFileSync(savePath, updated, 'utf8');
  return {
    backup,
    inspection: inspectSave(savePath)
  };
}

function maxColonistNeeds(savePath, savesDir) {
  if (!savePath || !fs.existsSync(savePath)) {
    throw new Error('Savegame-Datei nicht gefunden.');
  }
  const backup = createBackup(savePath, savesDir);
  let content = fs.readFileSync(savePath, 'utf8');

  // Refill Food, Rest, Joy needs to 1.0 safely
  let replacements = 0;
  content = content.replace(
    /(<def>(?:Food|Rest|Joy|Comfort|Beauty)<\/def>\s*<curLevel>)([0-9.]+)(<\/curLevel>)/g,
    (_, prefix, _val, suffix) => {
      replacements += 1;
      return `${prefix}1${suffix}`;
    }
  );

  fs.writeFileSync(savePath, content, 'utf8');
  return { backup, replacements };
}

const RW_MOD_ID = 'gameforge.companion';
const RW_MOD_FOLDER = 'GameForgeCompanion';

function getRimworldModStatus(modsDir, configDir) {
  const modDir = modsDir ? path.join(modsDir, RW_MOD_FOLDER) : null;
  const aboutPath = modDir ? path.join(modDir, 'About', 'About.xml') : null;
  const modsConfigPath = configDir ? path.join(configDir, 'ModsConfig.xml') : null;

  let enabledInConfig = false;
  if (modsConfigPath && fs.existsSync(modsConfigPath)) {
    const xml = fs.readFileSync(modsConfigPath, 'utf8');
    enabledInConfig = xml.toLowerCase().includes(`<li>${RW_MOD_ID}</li>`);
  }

  return {
    modsDir,
    installed: Boolean(aboutPath && fs.existsSync(aboutPath)),
    enabledInConfig
  };
}

function installRimworldMod(modsDir, configDir, options = {}) {
  if (!modsDir) {
    throw new Error('RimWorld Mods-Ordner nicht gefunden. Bitte Installations-/Mods-Pfad auswaehlen.');
  }
  const modDir = path.join(modsDir, RW_MOD_FOLDER);
  const aboutDir = path.join(modDir, 'About');
  const patchDir = path.join(modDir, 'Patches');
  fs.mkdirSync(aboutDir, { recursive: true });
  fs.mkdirSync(patchDir, { recursive: true });

  const aboutXml = `<?xml version="1.0" encoding="utf-8"?>
<ModMetaData>
  <name>GameForge Companion</name>
  <author>GameForge Local</author>
  <packageId>${RW_MOD_ID}</packageId>
  <supportedVersions>
    <li>1.4</li>
    <li>1.5</li>
    <li>1.6</li>
  </supportedVersions>
  <description>Lokale Singleplayer-Companion-Mod von GameForge Companion (5000er Stapelgroessen &amp; Sofort-Herstellung).</description>
</ModMetaData>
`;
  fs.writeFileSync(path.join(aboutDir, 'About.xml'), aboutXml, 'utf8');

  const ops = [];
  if (options.bigStacks !== false) {
    ops.push(`  <Operation Class="PatchOperationReplace">
    <xpath>Defs/ThingDef[defName="Silver" or defName="Steel" or defName="Plasteel" or defName="Gold" or defName="ComponentIndustrial" or defName="ComponentSpacer" or defName="MedicineIndustrial" or defName="MedicineUltratech"]/stackLimit</xpath>
    <value><stackLimit>5000</stackLimit></value>
  </Operation>`);
  }
  if (options.instantCraft !== false) {
    ops.push(`  <Operation Class="PatchOperationReplace">
    <xpath>Defs/RecipeDef[workAmount]/workAmount</xpath>
    <value><workAmount>10</workAmount></value>
  </Operation>`);
  }

  const patchXml = `<?xml version="1.0" encoding="utf-8"?>
<Patch>
${ops.join('\n')}
</Patch>
`;
  fs.writeFileSync(path.join(patchDir, 'GameForgePatches.xml'), patchXml, 'utf8');

  // Enable in ModsConfig.xml if present
  const modsConfigPath = configDir ? path.join(configDir, 'ModsConfig.xml') : null;
  if (modsConfigPath && fs.existsSync(modsConfigPath)) {
    let xml = fs.readFileSync(modsConfigPath, 'utf8');
    if (!xml.toLowerCase().includes(`<li>${RW_MOD_ID}</li>`)) {
      xml = xml.replace('</activeMods>', `    <li>${RW_MOD_ID}</li>\n  </activeMods>`);
      fs.writeFileSync(modsConfigPath, xml, 'utf8');
    }
  }

  return getRimworldModStatus(modsDir, configDir);
}

function uninstallRimworldMod(modsDir, configDir) {
  if (modsDir) {
    const modDir = path.join(modsDir, RW_MOD_FOLDER);
    if (fs.existsSync(modDir)) {
      fs.rmSync(modDir, { recursive: true, force: true });
    }
  }
  const modsConfigPath = configDir ? path.join(configDir, 'ModsConfig.xml') : null;
  if (modsConfigPath && fs.existsSync(modsConfigPath)) {
    let xml = fs.readFileSync(modsConfigPath, 'utf8');
    xml = xml.replace(new RegExp(`\\s*<li>${RW_MOD_ID}</li>\\s*`, 'ig'), '\n');
    fs.writeFileSync(modsConfigPath, xml, 'utf8');
  }
  return getRimworldModStatus(modsDir, configDir);
}

module.exports = {
  listSaves,
  getDevModeStatus,
  setDevMode,
  createBackup,
  inspectSave,
  boostResource,
  maxColonistNeeds,
  getRimworldModStatus,
  installRimworldMod,
  uninstallRimworldMod
};
