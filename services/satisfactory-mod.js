const fs = require('fs');
const path = require('path');

const REPO_MOD_ROOT = path.resolve(__dirname, '..', 'mods', 'satisfactory', 'ContentLib', 'RecipePatches');

// Base-game Satisfactory recipes for normal machines (Smelter, Constructor, Assembler, Manufacturer, Foundry)
const MACHINE_RECIPES = [
  {
    file: 'GameForge_Patch_IronIngot.json',
    target: '//Game/FactoryGame/Recipes/Smelter/Recipe_IngotIron.Recipe_IngotIron_C',
    product: 'Desc_IronIngot',
    amount: 500
  },
  {
    file: 'GameForge_Patch_CopperIngot.json',
    target: '//Game/FactoryGame/Recipes/Smelter/Recipe_IngotCopper.Recipe_IngotCopper_C',
    product: 'Desc_CopperIngot',
    amount: 500
  },
  {
    file: 'GameForge_Patch_SteelIngot.json',
    target: '//Game/FactoryGame/Recipes/Foundry/Recipe_IngotSteel.Recipe_IngotSteel_C',
    product: 'Desc_SteelIngot',
    amount: 500
  },
  {
    file: 'GameForge_Patch_IronPlate.json',
    target: '//Game/FactoryGame/Recipes/Constructor/Recipe_IronPlate.Recipe_IronPlate_C',
    product: 'Desc_IronPlate',
    amount: 500
  },
  {
    file: 'GameForge_Patch_IronRod.json',
    target: '//Game/FactoryGame/Recipes/Constructor/Recipe_IronRod.Recipe_IronRod_C',
    product: 'Desc_IronRod',
    amount: 500
  },
  {
    file: 'GameForge_Patch_Screw.json',
    target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Screw.Recipe_Screw_C',
    product: 'Desc_IronScrew',
    amount: 500
  },
  {
    file: 'GameForge_Patch_Concrete.json',
    target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Concrete.Recipe_Concrete_C',
    product: 'Desc_Cement',
    amount: 500
  },
  {
    file: 'GameForge_Patch_Wire.json',
    target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Wire.Recipe_Wire_C',
    product: 'Desc_Wire',
    amount: 500
  },
  {
    file: 'GameForge_Patch_Cable.json',
    target: '//Game/FactoryGame/Recipes/Constructor/Recipe_Cable.Recipe_Cable_C',
    product: 'Desc_Cable',
    amount: 500
  },
  {
    file: 'GameForge_Patch_ReinforcedIronPlate.json',
    target: '//Game/FactoryGame/Recipes/Assembler/Recipe_IronPlateReinforced.Recipe_IronPlateReinforced_C',
    product: 'Desc_IronPlateReinforced',
    amount: 200
  },
  {
    file: 'GameForge_Patch_Rotor.json',
    target: '//Game/FactoryGame/Recipes/Assembler/Recipe_Rotor.Recipe_Rotor_C',
    product: 'Desc_Rotor',
    amount: 200
  },
  {
    file: 'GameForge_Patch_ModularFrame.json',
    target: '//Game/FactoryGame/Recipes/Assembler/Recipe_ModularFrame.Recipe_ModularFrame_C',
    product: 'Desc_ModularFrame',
    amount: 200
  },
  {
    file: 'GameForge_Patch_Motor.json',
    target: '//Game/FactoryGame/Recipes/Assembler/Recipe_Motor.Recipe_Motor_C',
    product: 'Desc_Motor',
    amount: 200
  },
  {
    file: 'GameForge_Patch_HeavyModularFrame.json',
    target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_ModularFrameHeavy.Recipe_ModularFrameHeavy_C',
    product: 'Desc_ModularFrameHeavy',
    amount: 100
  },
  {
    file: 'GameForge_Patch_Computer.json',
    target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_Computer.Recipe_Computer_C',
    product: 'Desc_Computer',
    amount: 100
  },
  {
    file: 'GameForge_Patch_Supercomputer.json',
    target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_ComputerSuper.Recipe_ComputerSuper_C',
    product: 'Desc_ComputerSuper',
    amount: 100
  },
  {
    file: 'GameForge_Patch_TurboMotor.json',
    target: '//Game/FactoryGame/Recipes/Manufacturer/Recipe_MotorLightweight.Recipe_MotorLightweight_C',
    product: 'Desc_MotorLightweight',
    amount: 100
  }
];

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
  fs.mkdirSync(REPO_MOD_ROOT, { recursive: true });
  for (const r of MACHINE_RECIPES) {
    fs.writeFileSync(path.join(REPO_MOD_ROOT, r.file), buildPatchContent(r), 'utf8');
  }
  return { dir: REPO_MOD_ROOT, count: MACHINE_RECIPES.length };
}

function getTargetPatchDir(installDir) {
  if (!installDir) return null;
  return path.join(installDir, 'FactoryGame', 'Configs', 'ContentLib', 'RecipePatches');
}

function deployToGame(installDir, enabled = true) {
  generateRepoModFiles();
  const targetDir = getTargetPatchDir(installDir);
  if (!targetDir) {
    return { deployed: false, reason: 'Satisfactory-Installationsordner noch nicht erkannt.' };
  }

  fs.mkdirSync(targetDir, { recursive: true });

  if (!enabled) {
    for (const r of MACHINE_RECIPES) {
      const p = path.join(targetDir, r.file);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    return { deployed: false, removed: true, targetDir };
  }

  for (const r of MACHINE_RECIPES) {
    fs.writeFileSync(path.join(targetDir, r.file), buildPatchContent(r), 'utf8');
  }

  return { deployed: true, count: MACHINE_RECIPES.length, targetDir };
}

module.exports = {
  MACHINE_RECIPES,
  generateRepoModFiles,
  deployToGame
};
