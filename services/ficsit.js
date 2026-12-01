const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile } = require('child_process');

const FICSIT_RELEASE_URL =
  'https://github.com/satisfactorymodding/ficsit-cli/releases/download/v0.7.1/ficsit_windows_amd64.exe';

const RECOMMENDED_MODS = [
  {
    ref: 'ContentLib',
    name: 'ContentLib',
    desc: 'Laedt unsere eigene GameForge-Rezept-Mod fuer normale Maschinen (0 Material & 0.1s Zeit)'
  },
  {
    ref: 'UtilityMod',
    name: 'Pak Utility Mod',
    desc: 'Aktiviert !god, !fly, !nocost, !nopower, !nofalldamage und !give im Chat'
  },
  {
    ref: 'EasyCheat',
    name: 'EasyCheat',
    desc: 'In-Game Cheat-Menue, Item-Spawner & God-Mode'
  },
  {
    ref: 'ItemDispenser',
    name: 'Item Dispenser',
    desc: 'Lager-Dispenser fuer sofortigen unbegrenzten Item-Zugriff'
  }
];

function getBinPath(userDataDir) {
  return path.join(userDataDir, 'bin', 'ficsit.exe');
}

function downloadFile(url, destPath) {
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
          const tmpPath = `${destPath}.tmp`;
          const file = fs.createWriteStream(tmpPath);
          res.pipe(file);
          file.on('finish', () => {
            file.close(() => {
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

async function ensureCli(userDataDir) {
  const binPath = getBinPath(userDataDir);
  if (!fs.existsSync(binPath)) {
    await downloadFile(FICSIT_RELEASE_URL, binPath);
  }
  return binPath;
}

function runCli(binPath, args) {
  return new Promise((resolve, reject) => {
    execFile(binPath, args, { windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => {
      const output = `${stdout || ''}\n${stderr || ''}`.trim();
      if (err) {
        reject(new Error(output || err.message));
        return;
      }
      resolve(output);
    });
  });
}

async function getStatus(userDataDir) {
  const binPath = getBinPath(userDataDir);
  const installed = fs.existsSync(binPath);
  return {
    cliInstalled: installed,
    binPath,
    recommendedMods: RECOMMENDED_MODS
  };
}

async function installModPack(
  userDataDir,
  modRefs = ['ContentLib', 'UtilityMod', 'EasyCheat', 'ItemDispenser']
) {
  const binPath = await ensureCli(userDataDir);
  const logs = [];

  // Ensure default profile exists and add requested mods
  for (const modRef of modRefs) {
    try {
      const out = await runCli(binPath, ['profile', 'mods', 'add', 'Default', modRef]);
      logs.push(`[+] ${modRef}: ${out || 'hinzugefuegt'}`);
    } catch (err) {
      logs.push(`[!] ${modRef}: ${err.message}`);
    }
  }

  // Apply mods to detected Satisfactory installation(s)
  try {
    const applyOut = await runCli(binPath, ['apply']);
    logs.push(`[Apply] ${applyOut || 'Mods erfolgreich installiert!'}`);
  } catch (err) {
    throw new Error(
      `ficsit apply fehlgeschlagen (ist Satisfactory installiert?): ${err.message}`
    );
  }

  return {
    success: true,
    mods: modRefs,
    logs
  };
}

module.exports = {
  RECOMMENDED_MODS,
  getStatus,
  ensureCli,
  installModPack
};
