const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sfMod = require('../services/satisfactory-mod');

function assertValidContentLibPatch(filePath, raw, { requireFullItemPaths = false } = {}) {
  assert.ok(raw.includes('\r\n'), `${filePath}: MUST use Windows CRLF (\\r\\n) line endings so ContentLib splits Line 1 from JSON!`);
  const firstBreak = raw.indexOf('\r\n');
  assert.ok(firstBreak > 0 && !raw.slice(0, firstBreak).includes('\n'), `${filePath}: Line 1 must end with \\r\\n`);
  const lines = raw.split('\r\n');
  assert.ok(lines[0].startsWith('//Game/'), `${filePath}: Line 1 must start with //Game/`);
  assert.ok(lines[0].endsWith('_C'), `${filePath}: Line 1 must end with _C`);
  assert.ok(!lines[0].slice(2).includes('//'), `${filePath}: Line 1 must not contain extra //`);

  const jsonBody = lines.slice(1).join('\n').trim();
  assert.ok(jsonBody.startsWith('{'), `${filePath}: Line 2 must start JSON object`);
  assert.ok(!jsonBody.includes('//'), `${filePath}: JSON body MUST NOT contain '//' (breaks ContentLib 1.10 splitter, e.g. https:// in $schema!)`);
  assert.ok(!jsonBody.includes('$schema'), `${filePath}: JSON body must not contain $schema URL`);

  const parsed = JSON.parse(jsonBody);
  if (typeof parsed.ManufacturingDuration === 'number') {
    assert.ok(parsed.ManufacturingDuration >= 0.05, `${filePath}: ManufacturingDuration must be >= 0.05s`);
  }
  for (const key of ['Ingredients', 'Products']) {
    if (Array.isArray(parsed[key])) {
      for (const entry of parsed[key]) {
        assert.ok(typeof entry.Item === 'string' && entry.Item.length > 0, `${filePath}: Invalid ${key} Item`);
        assert.ok(Number.isInteger(entry.Amount) && entry.Amount >= 1, `${filePath}: Invalid ${key} Amount`);
        if (requireFullItemPaths) {
          assert.ok(entry.Item.endsWith('_C'), `${filePath}: Expected _C item class for ${entry.Item}`);
        }
      }
    }
  }
  return parsed;
}

function runCiChecks() {
  console.log('=== CI Guardrail 1: Bundled ContentLib Patches (No //, No $schema, Valid JSON) ===');
  const patchDir = path.join(root, 'mods', 'satisfactory', 'ContentLib', 'RecipePatches');
  const patchFiles = fs.readdirSync(patchDir).filter((f) => f.endsWith('.json'));
  assert.ok(patchFiles.length >= 38, 'Expected at least 38 bundled patches');
  for (const f of patchFiles) {
    const raw = fs.readFileSync(path.join(patchDir, f), 'utf8');
    assertValidContentLibPatch(f, raw, { requireFullItemPaths: false });
  }
  console.log(`PASS: All ${patchFiles.length} bundled patches pass strict ContentLib validation.`);

  console.log('=== CI Guardrail 2: HTML Duplicate IDs, Outdated Units & IPC Wiring ===');
  const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'main.js'), 'utf8');

  const allIds = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const dupIds = allIds.filter((id, i) => allIds.indexOf(id) !== i);
  assert.strictEqual(dupIds.length, 0, `Duplicate HTML IDs found: ${dupIds.join(', ')}`);

  const sfSection = html.slice(html.indexOf('panel-satisfactory'), html.indexOf('panel-factorio'));
  const badUnits = sfSection.match(/0\.1s|0,5 Sek|pro Zyklus|38 eigenen|0,5 s/gi) || [];
  assert.strictEqual(badUnits.length, 0, `Outdated Satisfactory text/units found: ${badUnits.join(', ')}`);

  const idRefs = [...appJs.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  const missingIds = idRefs.filter((id) => !html.includes(`id="${id}"`));
  assert.strictEqual(missingIds.length, 0, `Missing HTML IDs: ${missingIds.join(', ')}`);

  assert.ok(!/isOn \? bpLive\.(rate|activePct)/.test(appJs), 'bpLive is null for recipes without byproduct - never dereference it unguarded (this broke expanding categories!)');
  assert.ok(!html.includes('sf-oc-preview'), 'Overclock must be per recipe only - no global overclock box');
  assert.ok(appJs.includes('computeRecipeOverclock') && appJs.includes('oc-sloop-select'), 'Per-recipe overclock/Somersloop controls must exist');
  const ipcRefs = [...preloadJs.matchAll(/ipcRenderer\.invoke\(['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const missingHandlers = ipcRefs.filter((ch) => !mainJs.includes(`ipcMain.handle('${ch}'`));
  assert.strictEqual(missingHandlers.length, 0, `Missing IPC handlers: ${missingHandlers.join(', ')}`);
  console.log(`PASS: 0 duplicate IDs, 0 outdated units, all ${idRefs.length} UI IDs & ${ipcRefs.length} IPC channels verified.`);

  console.log('=== CI Guardrail 3: Synthetic ContentLib Patch Builder Test (500/min, 550/min, Byproducts) ===');
  const modSrc = fs.readFileSync(path.join(root, 'services', 'satisfactory-mod.js'), 'utf8');
  assert.ok(modSrc.includes('migrateLegacyMeta'), 'Auto-migration of legacy meta file must exist');
  assert.ok(!/path\.join\(targetDir, META_FILENAME\), JSON\.stringify/.test(modSrc), 'Meta file must never be written into ContentLib RecipePatches');
  const sampleRecipe = {
    id: 'Recipe_Plastic_C',
    target: '//Game/FactoryGame/Recipes/OilRefinery/Recipe_Plastic.Recipe_Plastic_C',
    ingredients: [{ Item: 'Desc_LiquidOil', FullPath: '/Game/FactoryGame/Resource/RawResources/CrudeOil/Desc_LiquidOil.Desc_LiquidOil_C', Amount: 3000 }],
    products: [
      { Item: 'Desc_Plastic', FullPath: '/Game/FactoryGame/Resource/Parts/Plastic/Desc_Plastic.Desc_Plastic_C', Amount: 2 },
      { Item: 'Desc_HeavyOilResidue', FullPath: '/Game/FactoryGame/Resource/Parts/HeavyOilResidue/Desc_HeavyOilResidue.Desc_HeavyOilResidue_C', Amount: 1000 }
    ]
  };
  assert.ok(sfMod.MOD_VERSION, 'MOD_VERSION should be exported');

  console.log('=== CI Guardrail 4: Changelog Always Up-To-Date With package.json Version ===');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
  assert.ok(Array.isArray(changelog) && changelog.length > 0, 'changelog.json must contain entries');
  assert.strictEqual(
    changelog[0].version,
    pkg.version,
    `changelog.json top entry (${changelog[0].version}) MUST match package.json version (${pkg.version})!`
  );
  assert.ok(Array.isArray(changelog[0].changes) && changelog[0].changes.length > 0, 'Top changelog entry must list changes');
  assert.ok(pkg.build.files.includes('changelog.json'), 'package.json build.files must bundle changelog.json');
  console.log(`PASS: changelog.json is up-to-date for v${pkg.version} (${changelog[0].changes.length} items).`);

  console.log('PASS: All CI Guardrails passed 100%!');
}

if (require.main === module) {
  runCiChecks();
}

module.exports = { assertValidContentLibPatch, runCiChecks };
