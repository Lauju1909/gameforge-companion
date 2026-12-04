const fs = require('fs');
const path = require('path');
const https = require('https');

const MOD_VERSION = '3.8.2';
const MOD_FEATURES = [
  'Alle 290+ Satisfactory-Maschinen-Rezepte frei einstellbar in Stueck pro Minute (100 bis 60.000 / Min)',
  'Jedes einzelne Rezept per Suche findbar & einzeln ein-/ausschaltbar oder mit eigenem Tempo',
  'HUB, MAM & AWESOME-Shop ohne Material freischalten (341 Freischaltungen)',
  'Kostenlos bauen mit der Bau-Pistole (549 Bau-Rezepte auf 0 Material)',
  '100% rueckstandsfrei einzeln ein- & ausschaltbar'
];
const META_FILENAME = 'GameForge_Mod_Meta.json';
const REPO_MOD_DIR = path.resolve(__dirname, '..', 'mods', 'satisfactory');
const REPO_PATCHES_DIR = path.join(REPO_MOD_DIR, 'ContentLib', 'RecipePatches');
const REMOTE_MANIFEST_URL =
  'https://raw.githubusercontent.com/Lauju1909/gameforge-companion/main/mods/satisfactory/manifest.json';
const REMOTE_PATCH_BASE_URL =
  'https://raw.githubusercontent.com/Lauju1909/gameforge-companion/main/mods/satisfactory/ContentLib/RecipePatches';

const RECIPE_CATEGORIES = {
  smelter: 'Schmelzofen & Giesserei (Barren)',
  constructor: 'Konstruktor (Basis-Teile)',
  assembler: 'Fabrikator (Baugruppen)',
  manufacturer: 'Manufaktor (High-Tech)',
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

function formatContentLibPatch(target, jsonObj) {
  // CRITICAL: ContentLib on Windows splits Line 1 (target path) from the JSON body using CRLF (\r\n)!
  // Using Unix LF (\n) causes ContentLib to merge Line 1 + JSON into the UE5 object path and fail!
  const body = JSON.stringify(jsonObj, null, 2).replace(/\r?\n/g, '\r\n');
  return `${target}\r\n${body}\r\n`;
}

// Default mode 'turbo': keeps normal machine inputs (all existing factory belts work!),
// makes machines 10x-90x faster (0.25s) and outputs 50x (<= stack size) -> massively less material per item!
function buildPatchContent(recipe, mode = 'turbo') {
  const safeAmount = Math.min(Number(recipe.amount || 50), 50);

  const json = {
    ClearProducts: true,
    Products: [
      {
        Item: recipe.product,
        Amount: safeAmount
      }
    ],
    ManufacturingDuration: 0.25,
    RequireItemValidation: false
  };

  if (mode === 'multiplier') {
    json.ClearIngredients = true;
    json.Ingredients = [{ Item: recipe.product, Amount: 1 }];
  } else if (mode === 'zero') {
    json.ClearIngredients = true;
    json.Ingredients = [];
  }

  return formatContentLibPatch(recipe.target, json);
}

function generateRepoModFiles(mode = 'turbo') {
  fs.mkdirSync(REPO_PATCHES_DIR, { recursive: true });
  for (const r of MACHINE_RECIPES) {
    fs.writeFileSync(path.join(REPO_PATCHES_DIR, r.file), buildPatchContent(r, mode), 'utf8');
  }
  const manifest = {
    modName: 'GameForge Infinite Machines',
    version: MOD_VERSION,
    mode,
    features: MOD_FEATURES,
    updatedAt: new Date().toISOString(),
    patchCount: MACHINE_RECIPES.length,
    categories: RECIPE_CATEGORIES,
    files: MACHINE_RECIPES.map((r) => ({ file: r.file, category: r.category, product: r.product }))
  };
  fs.writeFileSync(path.join(REPO_MOD_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return { dir: REPO_PATCHES_DIR, count: MACHINE_RECIPES.length, version: MOD_VERSION, mode };
}

function getTargetPatchDir(installDir) {
  if (!installDir) return null;
  return path.join(installDir, 'FactoryGame', 'Configs', 'ContentLib', 'RecipePatches');
}

function getTargetSchematicDir(installDir) {
  if (!installDir) return null;
  return path.join(installDir, 'FactoryGame', 'Configs', 'ContentLib', 'SchematicPatches');
}

// The meta file lives OUTSIDE ContentLib's RecipePatches folder, otherwise ContentLib tries to load it as a
// recipe patch and logs a "could not be loaded" error on every game start.
function getMetaDir(targetDir) {
  return path.join(targetDir, '..', '..', 'GameForgeCompanion');
}

function removeLegacyMeta(targetDir) {
  const legacy = path.join(targetDir, META_FILENAME);
  if (fs.existsSync(legacy)) {
    try { fs.unlinkSync(legacy); } catch {}
  }
}

// Automatically moves an old meta file (from app versions before 3.8.1) out of ContentLib's RecipePatches
// folder into the new location. Runs on every app start / status check / game launch, so users never
// have to do anything manually. Keeps the installed-version info intact.
function migrateLegacyMeta(targetDir) {
  if (!targetDir) return false;
  const legacy = path.join(targetDir, META_FILENAME);
  if (!fs.existsSync(legacy)) return false;
  try {
    const metaDir = getMetaDir(targetDir);
    const newPath = path.join(metaDir, META_FILENAME);
    fs.mkdirSync(metaDir, { recursive: true });
    if (!fs.existsSync(newPath)) {
      fs.copyFileSync(legacy, newPath);
    }
    fs.unlinkSync(legacy);
    return true;
  } catch {
    return false;
  }
}

function readInstalledMeta(targetDir) {
  if (!targetDir) return null;
  migrateLegacyMeta(targetDir);
  const metaPath = path.join(getMetaDir(targetDir), META_FILENAME);
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
}

function writeInstalledMeta(targetDir, version = MOD_VERSION, patchCount = 0, extra = {}) {
  if (!targetDir) return;
  const metaDir = getMetaDir(targetDir);
  fs.mkdirSync(metaDir, { recursive: true });
  removeLegacyMeta(targetDir);
  const meta = {
    installedVersion: version,
    installedAt: new Date().toISOString(),
    patchCount,
    targetPerMin: extra.targetPerMin || 10000,
    mode: extra.mode || 'rate',
    customOverrideCount: extra.customOverrideCount || 0,
    features: MOD_FEATURES
  };
  fs.writeFileSync(path.join(metaDir, META_FILENAME), JSON.stringify(meta, null, 2), 'utf8');
}

function getInstalledStatus(installDir) {
  const targetDir = getTargetPatchDir(installDir);
  const schematicDir = getTargetSchematicDir(installDir);

  const patchFiles =
    targetDir && fs.existsSync(targetDir)
      ? fs.readdirSync(targetDir).filter((f) => f.startsWith('GameForge_Patch_') && f.endsWith('.json'))
      : [];
  const buildFiles =
    targetDir && fs.existsSync(targetDir)
      ? fs.readdirSync(targetDir).filter((f) => f.startsWith('GameForge_Build_') && f.endsWith('.json'))
      : [];
  const schematicFiles =
    schematicDir && fs.existsSync(schematicDir)
      ? fs.readdirSync(schematicDir).filter((f) => f.startsWith('GameForge_Schematic_') && f.endsWith('.json'))
      : [];

  const meta = readInstalledMeta(targetDir);
  const anyInstalled = patchFiles.length > 0 || buildFiles.length > 0 || schematicFiles.length > 0;
  const installedVersion = meta?.installedVersion || (anyInstalled ? 'alt' : null);
  const localUpdateAvailable = Boolean(anyInstalled && installedVersion !== MOD_VERSION);

  return {
    installed: patchFiles.length > 0,
    anyInstalled,
    activeCount: patchFiles.length,
    totalCount: Math.max(patchFiles.length, MACHINE_RECIPES.length),
    freeBuildingActive: buildFiles.length > 0,
    freeBuildingCount: buildFiles.length,
    freeHubActive: schematicFiles.length > 0,
    freeHubCount: schematicFiles.length,
    version: MOD_VERSION,
    installedVersion,
    localUpdateAvailable,
    features: MOD_FEATURES,
    targetDir,
    schematicDir
  };
}

function removePatchesByPrefix(dir, prefix) {
  if (!dir || !fs.existsSync(dir)) return 0;
  let removed = 0;
  for (const file of fs.readdirSync(dir)) {
    if (file.startsWith(prefix) && file.endsWith('.json')) {
      try {
        fs.unlinkSync(path.join(dir, file));
        removed += 1;
      } catch {
        // ignore
      }
    }
  }
  return removed;
}

function removeAllGameForgePatches(targetDir) {
  return removePatchesByPrefix(targetDir, 'GameForge_Patch_');
}

function readSatisfactoryDocs(installDir) {
  if (!installDir) return null;
  const dePath = path.join(installDir, 'CommunityResources', 'Docs', 'de.json');
  const enPath = path.join(installDir, 'CommunityResources', 'Docs', 'en-US.json');
  const docsPath = fs.existsSync(dePath) ? dePath : fs.existsSync(enPath) ? enPath : null;
  if (!docsPath) return null;
  try {
    const buf = fs.readFileSync(docsPath);
    const isUtf16 = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe;
    const raw = buf.toString(isUtf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function deployFreeHubUnlocks(installDir, enabled = true) {
  const schematicDir = getTargetSchematicDir(installDir);
  if (!schematicDir) {
    return { deployed: false, count: 0, reason: 'Satisfactory-Ordner nicht gefunden.' };
  }
  fs.mkdirSync(schematicDir, { recursive: true });
  removePatchesByPrefix(schematicDir, 'GameForge_Schematic_');

  if (!enabled) {
    return { deployed: false, removed: true, count: 0, schematicDir };
  }

  const docs = readSatisfactoryDocs(installDir);
  if (!docs) {
    return { deployed: false, count: 0, reason: 'CommunityResources\\Docs\\en-US.json nicht gefunden.' };
  }

  const schGroup = docs.find((g) => g.NativeClass && g.NativeClass.includes('FGSchematic'));
  if (!schGroup || !Array.isArray(schGroup.Classes)) {
    return { deployed: false, count: 0, reason: 'Keine FGSchematic-Daten gefunden.' };
  }

  const allowedTypes = new Set(['EST_Milestone', 'EST_Tutorial', 'EST_MAM', 'EST_ResourceSink']);
  let written = 0;

  for (const c of schGroup.Classes) {
    if (!c.FullName || !c.FullName.includes('/Game/')) continue;
    if (!allowedTypes.has(c.mType)) continue;

    const target = '/' + c.FullName.replace(/^BlueprintGeneratedClass\s+/, '').trim();
    const safeName = String(c.ClassName || 'Schematic').replace(/[^a-zA-Z0-9_-]/g, '');
    const json = {
      ClearCost: true,
      Cost: [],
      Time: 1
    };
    fs.writeFileSync(
      path.join(schematicDir, `GameForge_Schematic_${safeName}.json`),
      formatContentLibPatch(target, json),
      'utf8'
    );
    written += 1;
  }

  return { deployed: written > 0, count: written, schematicDir };
}

function deployFreeBuilding(installDir, enabled = true) {
  const targetDir = getTargetPatchDir(installDir);
  if (!targetDir) {
    return { deployed: false, count: 0, reason: 'Satisfactory-Ordner nicht gefunden.' };
  }
  fs.mkdirSync(targetDir, { recursive: true });
  removePatchesByPrefix(targetDir, 'GameForge_Build_');

  if (!enabled) {
    return { deployed: false, removed: true, count: 0, targetDir };
  }

  const docs = readSatisfactoryDocs(installDir);
  if (!docs) {
    return { deployed: false, count: 0, reason: 'CommunityResources\\Docs\\en-US.json nicht gefunden.' };
  }

  const recipeGroup = docs.find((g) => g.NativeClass && g.NativeClass.includes('FGRecipe'));
  if (!recipeGroup || !Array.isArray(recipeGroup.Classes)) {
    return { deployed: false, count: 0, reason: 'Keine FGRecipe-Daten gefunden.' };
  }

  let written = 0;
  for (const c of recipeGroup.Classes) {
    if (!c.FullName || !c.FullName.includes('/Game/')) continue;
    if (!String(c.mProducedIn || '').includes('BP_BuildGun')) continue;

    const target = '/' + c.FullName.replace(/^BlueprintGeneratedClass\s+/, '').trim();
    const safeName = String(c.ClassName || 'Build').replace(/[^a-zA-Z0-9_-]/g, '');
    const json = {
      ClearIngredients: true,
      Ingredients: [],
      RequireItemValidation: false
    };
    fs.writeFileSync(
      path.join(targetDir, `GameForge_Build_${safeName}.json`),
      formatContentLibPatch(target, json),
      'utf8'
    );
    written += 1;
  }

  return { deployed: written > 0, count: written, targetDir };
}

function removeAllOwnMods(installDir) {
  const targetDir = getTargetPatchDir(installDir);
  const schematicDir = getTargetSchematicDir(installDir);
  if (targetDir) {
    removeLegacyMeta(targetDir);
    const metaPath = path.join(getMetaDir(targetDir), META_FILENAME);
    if (fs.existsSync(metaPath)) {
      try { fs.unlinkSync(metaPath); } catch {}
    }
    try { fs.rmdirSync(getMetaDir(targetDir)); } catch {}
  }
  return {
    removedRecipes: removePatchesByPrefix(targetDir, 'GameForge_Patch_'),
    removedBuild: removePatchesByPrefix(targetDir, 'GameForge_Build_'),
    removedSchematics: removePatchesByPrefix(schematicDir, 'GameForge_Schematic_')
  };
}

const MACHINE_REGEX =
  /Build_(SmelterMk1|FoundryMk1|ConstructorMk1|AssemblerMk1|ManufacturerMk1|OilRefinery|Blender|Packager|HadronCollider|Converter|QuantumEncoder)/;

function parseItemAmounts(str) {
  const items = [];
  if (!str) return items;
  const regex = /ItemClass="[^']*?'(\/Game\/[^']+)'",Amount=(\d+)/g;
  let m;
  while ((m = regex.exec(str)) !== null) {
    const fullPath = m[1];
    const shortName = (fullPath.split('/').pop() || '').split('.')[0];
    items.push({
      Item: shortName,
      FullPath: fullPath,
      Amount: parseInt(m[2], 10) || 1
    });
  }
  // Fallback regex if quotes differ
  if (!items.length) {
    const fb = /ItemClass="[^"]*\/([^/.']+)\.[^"]*",Amount=(\d+)/g;
    while ((m = fb.exec(str)) !== null) {
      items.push({
        Item: m[1],
        FullPath: m[1],
        Amount: parseInt(m[2], 10) || 1
      });
    }
  }
  return items;
}

const MACHINE_LABELS = [
  [/Build_SmelterMk1/, 'Schmelzofen'],
  [/Build_FoundryMk1/, 'Giesserei'],
  [/Build_ConstructorMk1/, 'Konstruktor'],
  [/Build_AssemblerMk1/, 'Fabrikator'],
  [/Build_ManufacturerMk1/, 'Manufaktor'],
  [/Build_OilRefinery/, 'Raffinerie'],
  [/Build_Blender/, 'Mixer'],
  [/Build_Packager/, 'Umfuellanlage'],
  [/Build_HadronCollider/, 'Teilchenbeschleuniger'],
  [/Build_Converter/, 'Konverter'],
  [/Build_QuantumEncoder/, 'Quantenkodierer']
];

function getMachineLabel(producedIn) {
  const s = String(producedIn || '');
  for (const [rx, label] of MACHINE_LABELS) {
    if (rx.test(s)) return label;
  }
  return 'Maschine';
}

function classifyMachineCategory(producedIn, products = [], className = '') {
  const prodStr = products.map((p) => p.Item).join(' ') + ' ' + String(className || '');
  if (/SpaceElevatorPart|ProjectAssembly/i.test(prodStr)) return 'spaceElevator';
  const s = String(producedIn || '');
  if (/Build_(SmelterMk1|FoundryMk1)/.test(s)) return 'smelter';
  if (/Build_ConstructorMk1/.test(s)) return 'constructor';
  if (/Build_AssemblerMk1/.test(s)) return 'assembler';
  if (/Build_(ManufacturerMk1|HadronCollider|Converter|QuantumEncoder)/.test(s)) return 'manufacturer';
  if (/Build_(OilRefinery|Blender|Packager)/.test(s)) return 'refinery';
  return 'spaceElevator';
}

// Real Satisfactory machine rules (Power Shards / Somersloop), used for the per-recipe overclock calculator.
// Values are read from the game's own Docs\de.json when available; this table is the fallback
// (e.g. Docs report 0 Somersloop slots for the Smelter although the game gives it 1 slot).
const MACHINE_SPECS_FALLBACK = {
  Build_SmelterMk1_C: { slots: 1, boost: 1.0, power: 4 },
  Build_ConstructorMk1_C: { slots: 1, boost: 1.0, power: 4 },
  Build_FoundryMk1_C: { slots: 2, boost: 0.5, power: 16 },
  Build_AssemblerMk1_C: { slots: 2, boost: 0.5, power: 15 },
  Build_OilRefinery_C: { slots: 2, boost: 0.5, power: 30 },
  Build_ManufacturerMk1_C: { slots: 4, boost: 0.25, power: 55 },
  Build_Blender_C: { slots: 4, boost: 0.25, power: 75 },
  Build_Packager_C: { slots: 0, boost: 1.0, power: 10 },
  Build_HadronCollider_C: { slots: 4, boost: 0.25, power: 0 },
  Build_Converter_C: { slots: 2, boost: 0.5, power: 0 },
  Build_QuantumEncoder_C: { slots: 4, boost: 0.25, power: 0 }
};
const VARIABLE_POWER_MACHINES = new Set(['Build_HadronCollider_C', 'Build_Converter_C', 'Build_QuantumEncoder_C']);
const DEFAULT_POWER_EXPONENT = 1.321929;

function getMachineClassFromProducedIn(producedIn) {
  const m = String(producedIn || '').match(MACHINE_REGEX);
  if (!m) return null;
  const key = `Build_${m[1]}_C`;
  return MACHINE_SPECS_FALLBACK[key] ? key : null;
}

function buildMachineSpecs(docs) {
  const specs = {};
  for (const [cls, fb] of Object.entries(MACHINE_SPECS_FALLBACK)) {
    specs[cls] = { machineClass: cls, name: null, slots: fb.slots, boost: fb.boost, power: fb.power, exponent: DEFAULT_POWER_EXPONENT };
  }
  for (const g of docs || []) {
    if (!Array.isArray(g.Classes)) continue;
    for (const c of g.Classes) {
      const spec = specs[c.ClassName];
      if (!spec) continue;
      if (c.mDisplayName) spec.name = String(c.mDisplayName).trim();
      const docSlots = parseInt(c.mProductionShardSlotSize, 10);
      const docBoost = parseFloat(c.mProductionShardBoostMultiplier);
      if (c.mCanChangeProductionBoost === 'False') {
        spec.slots = 0;
      } else if (docSlots > 0) {
        spec.slots = docSlots;
        if (docBoost > 0) spec.boost = docBoost;
      }
      const docPower = parseFloat(c.mPowerConsumption);
      if (docPower > 0) spec.power = docPower;
      const docExp = parseFloat(c.mPowerConsumptionExponent);
      if (docExp > 0) spec.exponent = docExp;
    }
  }
  return specs;
}

let cachedDocsInstallDir = null;
let cachedDocsRecipes = null;

function loadAllRecipesFromGameDocs(installDir, forceRefresh = false) {
  if (!installDir) return null;
  if (!forceRefresh && cachedDocsRecipes && cachedDocsInstallDir === installDir) {
    return cachedDocsRecipes;
  }

  try {
    const docs = readSatisfactoryDocs(installDir);
    if (!docs) return null;

    // Build item display-name lookup map for readable German labels
    const itemNames = new Map();
    for (const g of docs) {
      if (!Array.isArray(g.Classes)) continue;
      for (const c of g.Classes) {
        if (c.ClassName && c.mDisplayName) {
          itemNames.set(c.ClassName, c.mDisplayName);
          itemNames.set(c.ClassName.replace(/_C$/, ''), c.mDisplayName);
        }
      }
    }

    const recipeGroup = docs.find((g) => g.NativeClass && g.NativeClass.includes('FGRecipe'));
    if (!recipeGroup || !Array.isArray(recipeGroup.Classes)) return null;

    const machineSpecs = buildMachineSpecs(docs);
    const seen = new Set();
    const list = [];
    for (const c of recipeGroup.Classes) {
      if (!c.FullName || !c.FullName.includes('/Game/')) continue;
      if (!MACHINE_REGEX.test(c.mProducedIn || '')) continue;

      const ingredients = parseItemAmounts(c.mIngredients);
      const products = parseItemAmounts(c.mProduct);
      // Allow 0-ingredient machine recipes (e.g. Converter: Excited Photonic Matter) so 100% of machine recipes are covered
      if (!products.length) continue;

      const safeName = String(c.ClassName || 'Recipe').replace(/[^a-zA-Z0-9_-]/g, '');
      if (seen.has(safeName)) continue; // Deduplicate recipes cleanly
      seen.add(safeName);

      const target = '/' + c.FullName.replace(/^BlueprintGeneratedClass\s+/, '').trim();
      const duration = Math.max(0.1, parseFloat(c.mManufactoringDuration) || 1);
      const mainProd = products[0];
      const isFluid = mainProd.Amount >= 1000;
      const prodUnits = isFluid ? mainProd.Amount / 1000 : mainProd.Amount;
      const baseRatePerMin = Math.round(((prodUnits * 60) / duration) * 10) / 10;
      const displayName = String(c.mDisplayName || safeName).trim();
      const isAlternate = /^(Alternate|Alternativ):/i.test(displayName) || /Alternate/i.test(safeName);
      const formatParts = (arr) =>
        arr
          .map((p) => {
            const label = itemNames.get(p.Item) || p.Item.replace(/^Desc_/, '').replace(/_C$/, '');
            if (p.Amount >= 1000) {
              const m3 = Math.round((p.Amount / 1000) * 10) / 10;
              return `${m3} m\u00b3 ${label}`;
            }
            return `${p.Amount}x ${label}`;
          })
          .join(' + ');

      const ingredientsText = ingredients.length ? formatParts(ingredients) : 'Nur Strom (0 Material)';
      const productsText = formatParts(products);
      let byproduct = null;
      if (products.length > 1) {
        const bp = products[1];
        const bpIsFluid = bp.Amount >= 1000;
        byproduct = {
          name: itemNames.get(bp.Item) || bp.Item.replace(/^Desc_/, '').replace(/_C$/, ''),
          isFluid: bpIsFluid,
          unit: bpIsFluid ? 'm\u00b3/Min' : 'Stueck/Min',
          baseAmount: bpIsFluid ? bp.Amount / 1000 : bp.Amount
        };
      }

      const machineClass = getMachineClassFromProducedIn(c.mProducedIn);
      const spec = machineClass ? machineSpecs[machineClass] : null;
      const isVariablePower = machineClass ? VARIABLE_POWER_MACHINES.has(machineClass) : false;
      let powerMin = spec ? spec.power : 0;
      let powerMax = powerMin;
      if (isVariablePower) {
        const vc = parseFloat(c.mVariablePowerConsumptionConstant) || 0;
        const vf = parseFloat(c.mVariablePowerConsumptionFactor) || 0;
        powerMin = vc;
        powerMax = vc + vf;
      }

      list.push({
        id: safeName,
        name: displayName,
        isAlternate,
        category: classifyMachineCategory(c.mProducedIn, products, safeName),
        machine: (spec && spec.name) || getMachineLabel(c.mProducedIn),
        machineClass,
        sloopSlots: spec ? spec.slots : 0,
        sloopBoost: spec ? spec.boost : 1,
        powerMin,
        powerMax,
        powerVariable: isVariablePower,
        powerExponent: spec ? spec.exponent : DEFAULT_POWER_EXPONENT,
        baseRatePerMin,
        unit: isFluid ? 'm\u00b3/Min' : 'Stueck/Min',
        ingredientsText,
        productsText,
        byproduct,
        file: `GameForge_Patch_All_${safeName}.json`,
        target,
        ingredients,
        products
      });
    }

    list.sort((a, b) => {
      if (a.isAlternate !== b.isAlternate) return a.isAlternate ? 1 : -1;
      return a.name.localeCompare(b.name, 'de');
    });

    if (list.length > 0) {
      cachedDocsInstallDir = installDir;
      cachedDocsRecipes = list;
      return list;
    }
    return null;
  } catch {
    return null;
  }
}

function getRecipeCatalog(installDir) {
  const all = loadAllRecipesFromGameDocs(installDir);
  if (all) {
    return {
      source: 'game-docs-all',
      categories: RECIPE_CATEGORIES,
      recipes: all.map((r) => {
        const mp = r.products[0] || { Amount: 1 };
        const baseProductAmount = mp.Amount >= 1000 ? Math.max(1, Math.round(mp.Amount / 1000)) : Math.max(1, mp.Amount);
        return {
          id: r.id,
          name: r.name,
          isAlternate: r.isAlternate,
          category: r.category,
          machine: r.machine,
          machineClass: r.machineClass,
          sloopSlots: r.sloopSlots,
          sloopBoost: r.sloopBoost,
          powerMin: r.powerMin,
          powerMax: r.powerMax,
          powerVariable: r.powerVariable,
          powerExponent: r.powerExponent,
          baseRatePerMin: r.baseRatePerMin,
          baseProductAmount,
          unit: r.unit,
          ingredientsText: r.ingredientsText,
          productsText: r.productsText,
          byproduct: r.byproduct || null
        };
      })
    };
  }
  return {
    source: 'bundled',
    categories: RECIPE_CATEGORIES,
    recipes: MACHINE_RECIPES.map((r) => ({
      id: r.file.replace(/^GameForge_Patch_/, '').replace(/\.json$/, ''),
      name: r.product.replace(/^Desc_/, ''),
      isAlternate: false,
      category: r.category,
      machine: RECIPE_CATEGORIES[r.category] || 'Maschine',
      baseRatePerMin: 30,
      unit: 'Stueck/Min',
      productsText: r.product.replace(/^Desc_/, '')
    }))
  };
}

function computeCycleForRate(targetPerMin, baseProductAmount = 1) {
  const rate = Math.max(10, Math.min(60000, Number(targetPerMin) || 10000));
  const baseAmt = Math.max(1, Math.round(Number(baseProductAmount) || 1));
  // Prefer keeping the recipe's native product amount (even if >50, e.g. 52 Steel Screws or 100 Biomass)
  // and adjusting ManufacturingDuration directly (proven 100% reliable in Satisfactory ContentLib!).
  // Only scale outputAmount upward when duration would drop below 0.05s.
  const minNeededAmount = Math.ceil((rate * 0.05) / 60);
  const maxAllowed = Math.max(baseAmt, 50);
  const outputAmount = Math.min(maxAllowed, Math.max(baseAmt, minNeededAmount));
  const duration = Math.max(0.05, Number(((outputAmount * 60) / rate).toFixed(4)));
  const changedAmount = outputAmount !== baseAmt;
  return { outputAmount, duration, rate, baseAmt, changedAmount };
}

function buildDynamicRecipePatch(
  recipe,
  mode = 'rate',
  targetPerMin = 10000,
  byproductMode = 'normal',
  recipeOverride = null
) {
  const mainProd = recipe.products[0] || { Amount: 1 };
  const mainIsFluid = mainProd.Amount >= 1000;
  const baseUnits = mainIsFluid ? Math.max(1, Math.round(mainProd.Amount / 1000)) : Math.max(1, mainProd.Amount);

  const { outputAmount, duration, changedAmount } = computeCycleForRate(targetPerMin, baseUnits);

  const json = {
    ManufacturingDuration: duration,
    RequireItemValidation: false
  };

  if (mode === 'zero') {
    json.ClearIngredients = true;
    json.Ingredients = [];
  } else if (recipe.ingredients && recipe.ingredients.length) {
    json.ClearIngredients = true;
    json.Ingredients = recipe.ingredients.map((ing) => ({
      Item: ing.Item.endsWith('_C') ? ing.Item : `${ing.Item}_C`,
      Amount: ing.Amount >= 1000 ? 100 : 1
    }));
  }

  const hasByproduct = recipe.products.length > 1;
  const ov = recipeOverride && typeof recipeOverride === 'object' ? recipeOverride : {};
  const hasCustomBpRate = typeof ov.byproductRatePerMin === 'number' && ov.byproductRatePerMin >= 0;
  const hasCustomBpPct = typeof ov.byproductPct === 'number';

  // Resolve effective byproduct setting: per-recipe custom rate > per-recipe % > global byproductMode
  let bpAction = 'normal';
  let bpFactor = 1;
  if (hasByproduct) {
    if (hasCustomBpRate) {
      bpAction = ov.byproductRatePerMin === 0 ? 'none' : 'rate';
    } else if (hasCustomBpPct) {
      if (ov.byproductPct <= -100) {
        bpAction = 'none';
      } else if (ov.byproductPct !== 0) {
        bpAction = 'pct';
        bpFactor = Math.max(0.01, (100 + ov.byproductPct) / 100);
      }
    } else if (byproductMode === 'none') {
      bpAction = 'none';
    } else if (byproductMode === 'low') {
      bpAction = 'low';
    } else if (typeof byproductMode === 'string' && /^pct:(-?\d+)$/.test(byproductMode)) {
      const pct = parseInt(byproductMode.split(':')[1], 10);
      if (pct <= -100) bpAction = 'none';
      else if (pct !== 0) {
        bpAction = 'pct';
        bpFactor = Math.max(0.01, (100 + pct) / 100);
      }
    }
  }

  // Rewrite Products when outputAmount scales above native amount OR when byproduct is modified
  if (changedAmount || (hasByproduct && bpAction !== 'normal')) {
    json.ClearProducts = true;
    const primaryItemName = mainProd.Item.endsWith('_C') ? mainProd.Item : `${mainProd.Item}_C`;
    const primaryEntry = {
      Item: primaryItemName,
      Amount: mainIsFluid
        ? Math.min(Math.max(1000, outputAmount * 1000), 50000)
        : outputAmount
    };

    if (bpAction === 'none' && hasByproduct) {
      json.Products = [primaryEntry];
    } else {
      const scaleRatio = outputAmount / baseUnits;
      json.Products = recipe.products.map((prod, idx) => {
        if (idx === 0) return primaryEntry;
        const isFl = prod.Amount >= 1000;
        let amt;
        if (bpAction === 'low') {
          amt = isFl ? 100 : 1;
        } else if (bpAction === 'rate') {
          const wanted = Number(ov.byproductRatePerMin);
          amt = isFl
            ? Math.max(10, Math.min(50000, Math.round(((wanted * duration) / 60) * 1000)))
            : Math.max(1, Math.min(50, Math.round((wanted * duration) / 60)));
        } else if (bpAction === 'pct') {
          amt = isFl
            ? Math.max(10, Math.min(50000, Math.round(prod.Amount * scaleRatio * bpFactor)))
            : Math.max(1, Math.min(50, Math.round(prod.Amount * scaleRatio * bpFactor)));
        } else {
          amt = isFl
            ? Math.min(Math.round(prod.Amount * scaleRatio), 50000)
            : Math.min(Math.round(prod.Amount * scaleRatio), 50);
        }
        return {
          Item: prod.Item.endsWith('_C') ? prod.Item : `${prod.Item}_C`,
          Amount: amt
        };
      });
    }
  }

  return formatContentLibPatch(recipe.target, json);
}

function deployToGame(
  installDir,
  enabled = true,
  categories = DEFAULT_CATEGORIES,
  mode = 'rate',
  targetPerMin = 10000,
  recipeOverrides = {},
  byproductMode = 'normal'
) {
  const targetDir = getTargetPatchDir(installDir);
  if (!targetDir) {
    return { deployed: false, reason: 'Satisfactory-Installationsordner noch nicht erkannt.' };
  }

  fs.mkdirSync(targetDir, { recursive: true });
  migrateLegacyMeta(targetDir);
  removeAllGameForgePatches(targetDir);

  if (!enabled) {
    return { deployed: false, removed: true, count: 0, targetDir };
  }

  const activeCats = { ...DEFAULT_CATEGORIES, ...(categories || {}) };
  const overrides = recipeOverrides && typeof recipeOverrides === 'object' ? recipeOverrides : {};
  const globalRate = Math.max(10, Math.min(60000, Number(targetPerMin) || 10000));

  // Prefer reading ALL 291 real machine recipes directly from Satisfactory's own Docs\de.json!
  const allGameRecipes = loadAllRecipesFromGameDocs(installDir);
  if (allGameRecipes) {
    let written = 0;
    let customCount = 0;
    for (const r of allGameRecipes) {
      const ov = overrides[r.id];
      const isEnabled = ov && typeof ov.enabled === 'boolean' ? ov.enabled : activeCats[r.category] !== false;
      if (!isEnabled) continue;

      const hasCustomRate = ov && Number(ov.ratePerMin) > 0;
      const hasCustomBp = ov && (typeof ov.byproductPct === 'number' || typeof ov.byproductRatePerMin === 'number');
      const effectiveRate = hasCustomRate
        ? Math.max(10, Math.min(60000, Number(ov.ratePerMin)))
        : globalRate;
      if (hasCustomRate || hasCustomBp || (ov && typeof ov.enabled === 'boolean')) customCount += 1;

      fs.writeFileSync(
        path.join(targetDir, r.file),
        buildDynamicRecipePatch(r, mode, effectiveRate, byproductMode, ov),
        'utf8'
      );
      written += 1;
    }
    writeInstalledMeta(targetDir, MOD_VERSION, written, {
      targetPerMin: globalRate,
      mode,
      customOverrideCount: customCount
    });
    return {
      deployed: written > 0,
      count: written,
      totalCount: allGameRecipes.length,
      customOverrideCount: customCount,
      source: 'game-docs-all',
      version: MOD_VERSION,
      mode,
      targetPerMin: globalRate,
      targetDir
    };
  }

  // Fallback to bundled 38 core recipes if Docs\en-US.json is absent
  let written = 0;
  for (const r of MACHINE_RECIPES) {
    if (activeCats[r.category]) {
      fs.writeFileSync(path.join(targetDir, r.file), buildPatchContent(r, mode), 'utf8');
      written += 1;
    }
  }

  writeInstalledMeta(targetDir, MOD_VERSION, written, { targetPerMin: globalRate, mode });
  return {
    deployed: written > 0,
    count: written,
    totalCount: MACHINE_RECIPES.length,
    source: 'bundled',
    version: MOD_VERSION,
    mode,
    targetPerMin: globalRate,
    targetDir
  };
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

async function checkRemoteModUpdate(installDir = null) {
  const status = installDir ? getInstalledStatus(installDir) : null;
  const installedVer = status?.installedVersion || null;
  try {
    const raw = await fetchText(REMOTE_MANIFEST_URL);
    const manifest = JSON.parse(raw);
    const latestVersion = manifest.version || MOD_VERSION;
    const latestFeatures = Array.isArray(manifest.features) && manifest.features.length
      ? manifest.features
      : MOD_FEATURES;
    const updateAvailable = Boolean(
      status?.anyInstalled && installedVer !== latestVersion
    );
    return {
      reachable: true,
      installedVersion: installedVer,
      localVersion: MOD_VERSION,
      remoteVersion: latestVersion,
      remotePatchCount: manifest.patchCount || MACHINE_RECIPES.length,
      updateAvailable,
      features: latestFeatures,
      manifest
    };
  } catch (err) {
    return {
      reachable: false,
      installedVersion: installedVer,
      localVersion: MOD_VERSION,
      remoteVersion: MOD_VERSION,
      updateAvailable: Boolean(status?.localUpdateAvailable),
      features: MOD_FEATURES,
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
  migrateLegacyMeta,
  getRecipeCatalog,
  deployToGame,
  deployFreeHubUnlocks,
  deployFreeBuilding,
  removeAllOwnMods,
  checkRemoteModUpdate,
  updateOwnModFromGitHub
};
