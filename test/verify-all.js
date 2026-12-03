const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const detector = require('../services/detector');
const sfMod = require('../services/satisfactory-mod');
const ficsit = require('../services/ficsit');
const factorio = require('../services/factorio');
const rimworld = require('../services/rimworld');
const updater = require('../services/updater');
const { assertValidContentLibPatch, runCiChecks } = require('./ci-lint');

async function run() {
  console.log('=== 1. Generate & Validate 38 Satisfactory Repo Mod Files + Manifest ===');
  const gen = sfMod.generateRepoModFiles();
  assert.strictEqual(gen.count, 38, 'Expected 38 Satisfactory recipes');
  for (const r of sfMod.MACHINE_RECIPES) {
    const raw = fs.readFileSync(path.join(gen.dir, r.file), 'utf8');
    const lines = raw.split(/\r?\n/);
    assert.ok(lines[0].startsWith('//Game/FactoryGame/Recipes/'), `Invalid target line in ${r.file}`);
    const parsed = JSON.parse(lines.slice(1).join('\n'));
    assert.strictEqual(parsed.ClearProducts, true);
    assert.strictEqual(parsed.ManufacturingDuration, 0.25);
    assert.ok(parsed.Products[0].Amount <= 50, 'Amount must not exceed stack size');
    assert.strictEqual(parsed.Products[0].Item, r.product);
  }
  console.log(`PASS: All ${gen.count} ContentLib RecipePatches + manifest.json valid.`);

  console.log('\n=== 2. Game Detection ===');
  const detected = detector.detectAllGames();
  assert.strictEqual(detected.satisfactory.install.found, true, 'Satisfactory should be detected');
  assert.strictEqual(detected.factorio.install.found, true, 'Factorio should be detected');
  const sfInstallDir = detected.satisfactory.install.installDir;
  console.log(`PASS: Satisfactory detected at ${sfInstallDir}`);

  console.log('\n=== 3. Satisfactory SMM-Safe Mod Install, Category Toggle & Clean Vanilla Restore ===');
  const userData = path.join(process.env.APPDATA, 'gameforge-companion');

  // Test partial categories (smelter + constructor only)
  const partial = sfMod.deployToGame(sfInstallDir, true, {
    smelter: true,
    constructor: true,
    assembler: false,
    manufacturer: false,
    refinery: false,
    spaceElevator: false
  });
  assert.ok(partial.count > 10 && partial.count < partial.totalCount, `Expected partial subset, got ${partial.count}/${partial.totalCount}`);
  console.log(`PASS: Partial category toggle wrote ${partial.count}/${partial.totalCount} patches.`);

  // Test clean Vanilla mode (everything OFF)
  sfMod.deployToGame(sfInstallDir, false);
  const afterOff = sfMod.getInstalledStatus(sfInstallDir);
  assert.strictEqual(afterOff.activeCount, 0, 'Expected 0 patches when disabled');
  await ficsit.setVanillaMode(userData, sfInstallDir, true, () => {});
  const ficsitVanillaStatus = await ficsit.getStatus(userData, sfInstallDir);
  assert.strictEqual(ficsitVanillaStatus.vanillaMode, true, 'Expected vanillaMode=true');
  console.log('PASS: Clean Vanilla Restore verified (0 patches, ficsit vanillaMode=true).');

  // Test re-enabling WITH ALREADY-REGISTERED ficsit/SMM installation
  await ficsit.installModPack(userData, ['ContentLib', 'UtilityMod', 'EasyCheat'], sfInstallDir, () => {});
  // Test Recipe Catalog (deduplication, all 291 German recipes, per-recipe overrides & exact 500/min math)
  const catalog = sfMod.getRecipeCatalog(sfInstallDir);
  assert.strictEqual(catalog.source, 'game-docs-all');
  assert.ok(catalog.recipes.length >= 291, `Expected all 291+ catalog recipes, got ${catalog.recipes.length}`);
  const uniqueIds = new Set(catalog.recipes.map((r) => r.id));
  assert.strictEqual(uniqueIds.size, catalog.recipes.length, 'Recipe catalog must have zero duplicate IDs');
  const sampleOff = catalog.recipes[0];
  const sampleCustom = catalog.recipes[1];
  const ovRes = sfMod.deployToGame(sfInstallDir, true, sfMod.DEFAULT_CATEGORIES, 'rate', 500, {
    [sampleOff.id]: { enabled: false },
    [sampleCustom.id]: { ratePerMin: 250 }
  });
  assert.strictEqual(ovRes.count, catalog.recipes.length - 1, 'Disabled single recipe should be excluded');
  assert.ok(ovRes.customOverrideCount >= 1, 'Custom recipe override should be counted');
  // Verify exact 500/min patch math on Plastic (2 items in 0.24s = 500/min!)
  const plasticPatchRaw = fs.readFileSync(path.join(ovRes.targetDir, 'GameForge_Patch_All_Recipe_Plastic_C.json'), 'utf8');
  const plasticPatchJson = JSON.parse(plasticPatchRaw.split(/\r?\n/).slice(1).join('\n'));
  const plasticPerMin = Math.round((2 * 60) / plasticPatchJson.ManufacturingDuration);
  assert.strictEqual(plasticPerMin, 500, `Expected exact 500/min for Plastic, got ${plasticPerMin}/min`);
  console.log(`PASS: All ${catalog.recipes.length} German recipes, per-recipe overrides & exact 500/min Plastic (2 in ${plasticPatchJson.ManufacturingDuration}s) verified.`);

  // Restore full default deploy
  const fullDeploy = sfMod.deployToGame(sfInstallDir, true);
  assert.ok(fullDeploy.count >= 250, `Expected 250+ all-recipe patches from en-US.json, got ${fullDeploy.count}`);
  const modsDir = path.join(sfInstallDir, 'FactoryGame', 'Mods');
  for (const modFolder of ['SML', 'ContentLib', 'UtilityMod', 'EasyCheat']) {
    assert.ok(fs.existsSync(path.join(modsDir, modFolder)), `Missing ${modFolder} in FactoryGame\\Mods`);
  }
  const ficsitActiveStatus = await ficsit.getStatus(userData, sfInstallDir);
  assert.strictEqual(ficsitActiveStatus.vanillaMode, false, 'Expected vanillaMode=false after install');
  console.log(`PASS: SMM-safe re-enable verified (SML, ContentLib, UtilityMod, EasyCheat + ${fullDeploy.count} ALL-recipe patches active).`);

  // Verify strict ContentLib validation (NO // inside JSON, NO $schema, exact math) on ALL 291 patches!
  for (const r of catalog.recipes) {
    const pRaw = fs.readFileSync(path.join(fullDeploy.targetDir, `GameForge_Patch_All_${r.id}.json`), 'utf8');
    assertValidContentLibPatch(`GameForge_Patch_All_${r.id}.json`, pRaw, { requireFullItemPaths: true });
  }
  console.log(`PASS: All ${catalog.recipes.length} live Satisfactory patches passed strict ContentLib parser validation (0 // errors)!`);

  // Test automatic migration of the OLD meta file (app versions < 3.8.1 left it inside ContentLib's RecipePatches!)
  const patchDirForMeta = path.join(sfInstallDir, 'FactoryGame', 'Configs', 'ContentLib', 'RecipePatches');
  const legacyMeta = path.join(patchDirForMeta, 'GameForge_Mod_Meta.json');
  const newMeta = path.join(sfInstallDir, 'FactoryGame', 'Configs', 'GameForgeCompanion', 'GameForge_Mod_Meta.json');
  fs.mkdirSync(patchDirForMeta, { recursive: true });
  fs.writeFileSync(legacyMeta, JSON.stringify({ installedVersion: '3.0.0', patchCount: 5 }), 'utf8');
  sfMod.getInstalledStatus(sfInstallDir); // app start / status check must migrate automatically
  assert.ok(!fs.existsSync(legacyMeta), 'Legacy meta must be auto-moved out of RecipePatches on status check');
  assert.ok(fs.existsSync(newMeta), 'Meta must exist in new GameForgeCompanion folder');
  fs.writeFileSync(legacyMeta, JSON.stringify({ installedVersion: '3.0.0' }), 'utf8');
  sfMod.deployToGame(sfInstallDir, false); // even with turbo OFF the legacy file must be moved
  assert.ok(!fs.existsSync(legacyMeta), 'Legacy meta must be auto-moved even when turbo is switched off');
  const leftover = fs.readdirSync(patchDirForMeta).filter((f) => !f.startsWith('GameForge_') || f === 'GameForge_Mod_Meta.json');
  assert.strictEqual(leftover.length, 0, `RecipePatches must contain only real patches, found: ${leftover.join(', ')}`);
  console.log('PASS: Old meta file is auto-migrated out of ContentLib folder (status check + turbo off + redeploy).');

  // Test Free HUB/MAM Unlocks & Free Building + Clean Remove
  const hubRes = sfMod.deployFreeHubUnlocks(sfInstallDir, true);
  assert.ok(hubRes.count >= 300, `Expected 300+ HUB/MAM/Shop schematics, got ${hubRes.count}`);
  for (const f of fs.readdirSync(hubRes.schematicDir).filter((x) => x.startsWith('GameForge_Schematic_'))) {
    assertValidContentLibPatch(f, fs.readFileSync(path.join(hubRes.schematicDir, f), 'utf8'));
  }
  const buildRes = sfMod.deployFreeBuilding(sfInstallDir, true);
  assert.ok(buildRes.count >= 200, `Expected 200+ BuildGun recipes, got ${buildRes.count}`);
  for (const f of fs.readdirSync(buildRes.targetDir).filter((x) => x.startsWith('GameForge_Build_'))) {
    assertValidContentLibPatch(f, fs.readFileSync(path.join(buildRes.targetDir, f), 'utf8'));
  }
  const stWithAll = sfMod.getInstalledStatus(sfInstallDir);
  assert.strictEqual(stWithAll.freeHubActive, true);
  assert.strictEqual(stWithAll.freeBuildingActive, true);
  console.log(`PASS: Free HUB/MAM (${hubRes.count} schematics) & Free Building (${buildRes.count} build recipes) verified.`);

  // Cleanly turn off Free HUB & Free Building
  sfMod.deployFreeHubUnlocks(sfInstallDir, false);
  sfMod.deployFreeBuilding(sfInstallDir, false);
  const stAfterOff = sfMod.getInstalledStatus(sfInstallDir);
  assert.strictEqual(stAfterOff.freeHubActive, false);
  assert.strictEqual(stAfterOff.freeBuildingActive, false);
  console.log('PASS: Free HUB & Free Building cleanly turned OFF (0 leftover files).');

  console.log('\n=== 4. Factorio Own Mod Install & Clean Vanilla Uninstall ===');
  const facTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-fac-'));
  try {
    const facInstalled = factorio.installOrUpdateMod(facTmp, {
      godMode: true,
      infiniteMachines: true,
      fillAllChests: true,
      runSpeedMultiplier: 3
    });
    assert.strictEqual(facInstalled.installed, true);
    assert.ok(fs.existsSync(path.join(facInstalled.modDir, 'data-final-fixes.lua')));
    assert.ok(fs.existsSync(path.join(facInstalled.modDir, 'control.lua')));

    const facRemoved = factorio.uninstallMod(facTmp);
    assert.strictEqual(facRemoved.installed, false);
    const modList = JSON.parse(fs.readFileSync(path.join(facTmp, 'mod-list.json'), 'utf8'));
    const entry = modList.mods.find((m) => m.name === 'GameForgeCompanion');
    assert.strictEqual(entry.enabled, false);
    console.log('PASS: Factorio mod install & clean Vanilla uninstall verified.');
  } finally {
    fs.rmSync(facTmp, { recursive: true, force: true });
  }

  console.log('\n=== 5. RimWorld Own Mod Install & Clean Vanilla Uninstall ===');
  const rwTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-rw-'));
  try {
    const rwMods = path.join(rwTmp, 'Mods');
    const rwCfg = path.join(rwTmp, 'Config');
    fs.mkdirSync(rwCfg, { recursive: true });
    fs.writeFileSync(
      path.join(rwCfg, 'ModsConfig.xml'),
      '<?xml version="1.0" encoding="utf-8"?>\n<ModsConfigData>\n  <activeMods>\n    <li>ludeon.rimworld</li>\n  </activeMods>\n</ModsConfigData>\n',
      'utf8'
    );

    const rwInst = rimworld.installRimworldMod(rwMods, rwCfg, { bigStacks: true, instantCraft: true });
    assert.strictEqual(rwInst.installed, true);
    assert.strictEqual(rwInst.enabledInConfig, true);

    const rwRem = rimworld.uninstallRimworldMod(rwMods, rwCfg);
    assert.strictEqual(rwRem.installed, false);
    assert.strictEqual(rwRem.enabledInConfig, false);
    console.log('PASS: RimWorld mod install & clean Vanilla uninstall verified.');
  } finally {
    fs.rmSync(rwTmp, { recursive: true, force: true });
  }

  console.log('\n=== 6. Standalone HTTPS App Updater (No Git) ===');
  const upd = await updater.checkForUpdates();
  assert.strictEqual(upd.configured, true);
  assert.strictEqual(upd.version, updater.getLocalVersion());
  assert.ok(upd.remoteVersion, 'Should fetch remote release version via HTTPS');
  console.log(`PASS: Standalone HTTPS updater works (local v${upd.version}, remote v${upd.remoteVersion}).`);

  console.log('\n=== 7. Full UI HTML IDs <-> app.js <-> preload.js <-> main.js IPC Wiring Audit ===');
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'main.js'), 'utf8');

  const idRefs = [...appJs.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  const missingIds = idRefs.filter((id) => !html.includes(`id="${id}"`));
  assert.strictEqual(missingIds.length, 0, `Missing HTML IDs: ${missingIds.join(', ')}`);

  const ipcRefs = [...preloadJs.matchAll(/ipcRenderer\.invoke\(['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const missingHandlers = ipcRefs.filter((ch) => !mainJs.includes(`ipcMain.handle('${ch}'`));
  assert.strictEqual(missingHandlers.length, 0, `Missing IPC handlers: ${missingHandlers.join(', ')}`);
  console.log(`PASS: All ${idRefs.length} UI element IDs & all ${ipcRefs.length} IPC channels verified 100%!`);

  console.log('\nALL TESTS PASSED 100%!');
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
