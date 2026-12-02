const fs = require('fs');
const path = require('path');
const https = require('https');

const MOD_VERSION = '2.0.0';
const REPO_MOD_DIR = path.resolve(__dirname, '..', 'mods', 'satisfactory');
const REPO_PATCHES_DIR = path.join(REPO_MOD_DIR, 'ContentLib', 'RecipePatches');
const REMOTE_MANIFEST_URL =
  'https://raw.githubusercontent.com/Lauju1909/gameforge-companion/main/mods/satisfactory/manifest.json';
const REMOTE_PATCH_BASE_URL =
  'https://raw.githubusercontent.com/Lauju1909/gameforge-companion/main/mods/satisfactory/ContentLib/RecipePatches';

const RECIPE_CATEGORIES = {
  smelter: 'Schmelzofen & Giesserei (Barren)',
  constructor: 'Konstruktor (Basis-Teile)',
  assembler: 'Manufaktor (Baugruppen)',
  manufacturer: 'Fabrikator (High-Tech)',
  refinery: 'Raffinerie (Kunststoff, Gummi, Alu)',
  spaceElevator: 'Weltraumlift (Projekt-Teile)'
};

// 35 base-game Satisfactory recipes for normal machines (100% runtime-only via ContentLib, never alters save files)
const MACHINE_RECIPES = [
  // Smelter & Foundry
  { category: 'smelter', file: 'GameForge_Patch_IronIngot.json', target: '//Game/FactoryGame/Recipes/Smelter/Recipe_IngotIron.Recipe_IngotIron_C', product: 'Desc_IronIngot', amount: 500 },
  { category: 'smelter', file: 'GameForge_Patch_CopperIngot.json', target: '//Game/FactoryGame/Recipes/Smelter/Recipe_IngotCopper.Recipe_IngotCopper_C', product: 'Desc_CopperIngot', amount: 500 },
  { category: 'smelter', file: 'GameForge_Patch_CateriumIngot.json', target: '//Game/FactoryGame/Recipes/Smelter/Recipe_IngotCaterium.Recipe_IngotCaterium_C', product: 'Desc_GoldIngot', amount: 500 },
  { category: 'smelter', file: 'GameForge_Patch_SteelIngot.json', target: '//Game/FactoryGame/Recipes/Foundry/Recipe_IngotSteel.Recipe_IngotSteel_C', product: 'Desc_SteelIngot', amount: 500 },
  { category: 'smelter', file: 'GameForge_Patch_AluminumIngot.json', target: '//Game/FactoryGame/Recipes/Foundry/Recipe_IngotAluminum.Recipe_IngotAluminum_C', product: 'Desc_AluminumIngot', amount: 500 },

  // Constructor
  { category: 'constructor', file: 'GameForge_Patch_IronPlate.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_IronPlate.Recipe_IronPlate_C', product: 'Desc_IronPlate', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_IronRod.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_IronRod.Recipe_IronRod_C', product: 'Desc_IronRod', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_Screw.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Screw.Recipe_Screw_C', product: 'Desc_IronScrew', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_Concrete.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Concrete.Recipe_Concrete_C', product: 'Desc_Cement', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_Wire.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Wire.Recipe_Wire_C', product: 'Desc_Wire', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_Cable.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Cable.Recipe_Cable_C', product: 'Desc_Cable', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_CopperSheet.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_CopperSheet.Recipe_CopperSheet_C', product: 'Desc_CopperSheet', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_Quickwire.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Quickwire.Recipe_Quickwire_C', product: 'Desc_HighSpeedWire', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_SteelBeam.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_SteelBeam.Recipe_SteelBeam_C', product: 'Desc_SteelPlate', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_SteelPipe.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_SteelPipe.Recipe_SteelPipe_C', product: 'Desc_SteelPipe', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_QuartzCrystal.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_QuartzCrystal.Recipe_QuartzCrystal_C', product: 'Desc_QuartzCrystal', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_Silica.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Silica.Recipe_Silica_C', product: 'Desc_Silica', amount: 500 },
  { category: 'constructor', file: 'GameForge_Patch_AluminumCasing.json', target: '//Game/FactoryGame/Recipes/Constructor/Recipe_AluminumCasing.Recipe_AluminumCasing_C', product: 'Desc_AluminumCasing', amount: 500 },

  // Assembler
  { category: 'assembler', file: 'GameForge_Patch_ReinforcedIronPlate.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_IronPlateReinforced.Recipe_IronPlateReinforced_C', product: 'Desc_IronPlateReinforced', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_Rotor.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_Rotor.Recipe_Rotor_C', product: 'Desc_Rotor', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_ModularFrame.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_ModularFrame.Recipe_ModularFrame_C', product: 'Desc_ModularFrame', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_EncasedIndustrialBeam.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_EncasedIndustrialBeam.Recipe_EncasedIndustrialBeam_C', product: 'Desc_SteelPlateReinforced', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_Stator.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_Stator.Recipe_Stator_C', product: 'Desc_Stator', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_Motor.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_Motor.Recipe_Motor_C', product: 'Desc_Motor', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_CircuitBoard.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_CircuitBoard.Recipe_CircuitBoard_C', product: 'Desc_CircuitBoard', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_AILimiter.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_AILimiter.Recipe_AILimiter_C', product: 'Desc_CircuitBoardHighSpeed', amount: 200 },
  { category: 'assembler', file: 'GameForge_Patch_AlcladSheet.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_AluminumSheet.Recipe_AluminumSheet_C', product: 'Desc_AluminumPlate', amount: 200 },

  // Manufacturer
  { category: 'manufacturer', file: 'GameForge_Patch_HeavyModularFrame.json', target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_ModularFrameHeavy.Recipe_ModularFrameHeavy_C', product: 'Desc_ModularFrameHeavy', amount: 100 },
  { category: 'manufacturer', file: 'GameForge_Patch_Computer.json', target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_Computer.Recipe_Computer_C', product: 'Desc_Computer', amount: 100 },
  { category: 'manufacturer', file: 'GameForge_Patch_HighSpeedConnector.json', target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_HighSpeedConnector.Recipe_HighSpeedConnector_C', product: 'Desc_HighSpeedConnector', amount: 100 },
  { category: 'manufacturer', file: 'GameForge_Patch_CrystalOscillator.json', target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_CrystalOscillator.Recipe_CrystalOscillator_C', product: 'Desc_CrystalOscillator', amount: 100 },
  { category: 'manufacturer', file: 'GameForge_Patch_Supercomputer.json', target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_ComputerSuper.Recipe_ComputerSuper_C', product: 'Desc_ComputerSuper', amount: 100 },
  { category: 'manufacturer', file: 'GameForge_Patch_TurboMotor.json', target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_MotorLightweight.Recipe_MotorLightweight_C', product: 'Desc_MotorLightweight', amount: 100 },

  // Refinery
  { category: 'refinery', file: 'GameForge_Patch_Plastic.json', target: '//Game/FactoryGame/Recipes/OilRefinery/Recipe_Plastic.Recipe_Plastic_C', product: 'Desc_Plastic', amount: 500 },
  { category: 'refinery', file: 'GameForge_Patch_Rubber.json', target: '//Game/FactoryGame/Recipes/OilRefinery/Recipe_Rubber.Recipe_Rubber_C', product: 'Desc_Rubber', amount: 500 },

  // Space Elevator
  { category: 'spaceElevator', file: 'GameForge_Patch_SmartPlating.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_SpaceElevatorPart_1.Recipe_SpaceElevatorPart_1_C', product: 'Desc_SpaceElevatorPart_1', amount: 100 },
  { category: 'spaceElevator', file: 'GameForge_Patch_VersatileFramework.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_SpaceElevatorPart_2.Recipe_SpaceElevatorPart_2_C', product: 'Desc_SpaceElevatorPart_2', amount: 100 },
  { category: 'spaceElevator', file: 'GameForge_Patch_AutomatedWiring.json', target: '//Game/FactoryGame/Recipes/Assembler/Recipe_SpaceElevatorPart_3.Recipe_SpaceElevatorPart_3_C', product: 'Desc_SpaceElevatorPart_3', amount: 100 }
];

const DEFAULT_CATEGORIES = {
  smelter: true,
  constructor: true,
  assembler: true,
  manufacturer: true,
  refinery: true,
  spaceElevator: true
};

function buildPatchContent(recipe) {
  const json = {
    $schema: 'https://raw.githubusercontent.com/budak7273/ContentLib_Documentation/main/JsonSchemas/CL_Recipe.json',
    ClearIngredients: true,
    Ingredients: [],
    Products: [
      {
        Item: recipe.product,
        Amount: recipe.amount
      }
    ],
    ManufacturingDuration: 0.1
  };
  return `${recipe.target}\n${JSON.stringify(json, null, 2)}\n`;
}

function generateRepoModFiles() {
  fs.mkdirSync(REPO_PATCHES_DIR, { recursive: true });
  for (const r of MACHINE_RECIPES) {
    fs.writeFileSync(path.join(REPO_PATCHES_DIR, r.file), buildPatchContent(r), 'utf8');
  }
  const manifest = {
    modName: 'GameForge Infinite Machines',
    version: MOD_VERSION,
    updatedAt: new Date().toISOString(),
    patchCount: MACHINE_RECIPES.length,
    categories: RECIPE_CATEGORIES,
    files: MACHINE_RECIPES.map((r) => ({ file: r.file, category: r.category, product: r.product }))
  };
  fs.writeFileSync(path.join(REPO_MOD_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return { dir: REPO_PATCHES_DIR, count: MACHINE_RECIPES.length, version: MOD_VERSION };
}

function getTargetPatchDir(installDir) {
  if (!installDir) return null;
  return path.join(installDir, 'FactoryGame', 'Configs', 'ContentLib', 'RecipePatches');
}

function getInstalledStatus(installDir) {
  const targetDir = getTargetPatchDir(installDir);
  if (!targetDir || !fs.existsSync(targetDir)) {
    return {
      installed: false,
      activeCount: 0,
      totalCount: MACHINE_RECIPES.length,
      version: MOD_VERSION,
      targetDir
    };
  }
  const files = fs.readdirSync(targetDir).filter((f) => f.startsWith('GameForge_Patch_') && f.endsWith('.json'));
  return {
    installed: files.length > 0,
    activeCount: files.length,
    totalCount: MACHINE_RECIPES.length,
    version: MOD_VERSION,
    targetDir
  };
}

function removeAllGameForgePatches(targetDir) {
  if (!targetDir || !fs.existsSync(targetDir)) return 0;
  let removed = 0;
  for (const file of fs.readdirSync(targetDir)) {
    if (file.startsWith('GameForge_Patch_') && file.endsWith('.json')) {
      try {
        fs.unlinkSync(path.join(targetDir, file));
        removed += 1;
      } catch {
        // ignore
      }
    }
  }
  return removed;
}

function deployToGame(installDir, enabled = true, categories = DEFAULT_CATEGORIES) {
  const targetDir = getTargetPatchDir(installDir);
  if (!targetDir) {
    return { deployed: false, reason: 'Satisfactory-Installationsordner noch nicht erkannt.' };
  }

  fs.mkdirSync(targetDir, { recursive: true });
  removeAllGameForgePatches(targetDir);

  if (!enabled) {
    return { deployed: false, removed: true, count: 0, targetDir };
  }

  const activeCats = { ...DEFAULT_CATEGORIES, ...(categories || {}) };
  let written = 0;
  for (const r of MACHINE_RECIPES) {
    if (activeCats[r.category]) {
      fs.writeFileSync(path.join(targetDir, r.file), buildPatchContent(r), 'utf8');
      written += 1;
    }
  }

  return { deployed: written > 0, count: written, totalCount: MACHINE_RECIPES.length, version: MOD_VERSION, targetDir };
}

function fetchText(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Zu viele Weiterleitungen.'));
    https
      .get(url, { headers: { 'User-Agent': 'GameForge-Companion-ModUpdater' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(fetchText(res.headers.location, redirects + 1));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          if (res.statusCode !== 200) {
            return reject(new Error(`HTTP ${res.statusCode} bei ${url}`));
          }
          resolve(body);
        });
      })
      .on('error', reject);
  });
}

async function checkRemoteModUpdate() {
  try {
    const raw = await fetchText(REMOTE_MANIFEST_URL);
    const manifest = JSON.parse(raw);
    return {
      reachable: true,
      localVersion: MOD_VERSION,
      remoteVersion: manifest.version || MOD_VERSION,
      remotePatchCount: manifest.patchCount || MACHINE_RECIPES.length,
      updateAvailable: manifest.version && manifest.version !== MOD_VERSION,
      manifest
    };
  } catch (err) {
    return {
      reachable: false,
      localVersion: MOD_VERSION,
      remoteVersion: MOD_VERSION,
      updateAvailable: false,
      error: err.message
    };
  }
}

async function updateOwnModFromGitHub(installDir, categories = DEFAULT_CATEGORIES, emit = () => {}) {
  const targetDir = getTargetPatchDir(installDir);
  if (!targetDir) {
    throw new Error('Satisfactory-Installationsordner nicht gefunden.');
  }

  emit({ percent: 20, step: 'Pruefe eigene Mod-Version online...', log: `[Mod-Update] Lade ${REMOTE_MANIFEST_URL}` });
  const check = await checkRemoteModUpdate();

  if (!check.reachable || !check.manifest?.files?.length) {
    emit({
      percent: 60,
      step: 'Offline-Fallback: Installiere integrierte Patches...',
      log: `[Mod-Update] Online nicht erreichbar (${check.error || 'kein Manifest'}) -> nutze eingebaute v${MOD_VERSION}`
    });
    const res = deployToGame(installDir, true, categories);
    emit({ percent: 100, step: `Eigene Mod v${MOD_VERSION} lokal aktualisiert (${res.count} Patches).`, log: `[OK] ${res.count} Patches geschrieben.` });
    return { source: 'bundled', ...res };
  }

  fs.mkdirSync(targetDir, { recursive: true });
  removeAllGameForgePatches(targetDir);

  const activeCats = { ...DEFAULT_CATEGORIES, ...(categories || {}) };
  const wanted = check.manifest.files.filter((f) => activeCats[f.category] !== false);
  let downloaded = 0;

  for (let i = 0; i < wanted.length; i++) {
    const entry = wanted[i];
    const url = `${REMOTE_PATCH_BASE_URL}/${entry.file}`;
    const content = await fetchText(url);
    fs.writeFileSync(path.join(targetDir, entry.file), content, 'utf8');
    downloaded += 1;
    const pct = 25 + Math.floor(((i + 1) / wanted.length) * 70);
    if (i % 5 === 0 || i === wanted.length - 1) {
      emit({
        percent: pct,
        step: `Lade eigene Mod-Patches (${downloaded}/${wanted.length})...`,
        log: `[Mod-Update] ${entry.file} aktualisiert`
      });
    }
  }

  emit({
    percent: 100,
    step: `Eigene Mod v${check.remoteVersion} erfolgreich aktualisiert (${downloaded} Patches)!`,
    log: `[Fertig] ${downloaded} Patches von GitHub nach ${targetDir} geladen.`
  });

  return {
    source: 'github',
    version: check.remoteVersion,
    count: downloaded,
    targetDir
  };
}

module.exports = {
  MOD_VERSION,
  RECIPE_CATEGORIES,
  DEFAULT_CATEGORIES,
  MACHINE_RECIPES,
  generateRepoModFiles,
  getInstalledStatus,
  deployToGame,
  checkRemoteModUpdate,
  updateOwnModFromGitHub
};
