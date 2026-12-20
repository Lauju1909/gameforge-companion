const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const APP_ROOT = path.resolve(__dirname, '..');
const REPO_OWNER = 'Lauju1909';
const REPO_NAME = 'gameforge-companion';
const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;

function getLocalVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function parseSemver(v) {
  return String(v || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(remoteVer, localVer) {
  const r = parseSemver(remoteVer);
  const l = parseSemver(localVer);
  for (let i = 0; i < 3; i++) {
    if ((r[i] || 0) > (l[i] || 0)) return true;
    if ((r[i] || 0) < (l[i] || 0)) return false;
  }
  return false;
}

function fetchJson(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Zu viele Weiterleitungen.'));
    https
      .get(
        url,
        {
          headers: {
            'User-Agent': 'GameForge-Companion-Updater',
            Accept: 'application/vnd.github+json'
          }
        },
        (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume();
            return resolve(fetchJson(res.headers.location, redirects + 1));
          }
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => {
            if (res.statusCode !== 200) {
              return reject(new Error(`Update-Server antwortete mit HTTP ${res.statusCode}.`));
            }
            try {
              resolve(JSON.parse(body));
            } catch (err) {
              reject(err);
            }
          });
        }
      )
      .on('error', reject);
  });
}

function downloadBinary(url, destPath, onProgress = () => {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Zu viele Weiterleitungen beim Download.'));
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    https
      .get(url, { headers: { 'User-Agent': 'GameForge-Companion-Updater' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(downloadBinary(res.headers.location, destPath, onProgress, redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Download fehlgeschlagen (HTTP ${res.statusCode}).`));
        }

        const total = parseInt(res.headers['content-length'] || '0', 10);
        let received = 0;
        let lastPct = -1;

        res.on('data', (chunk) => {
          received += chunk.length;
          if (total > 0) {
            const pct = Math.min(100, Math.floor((received / total) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress({
                percent: pct,
                receivedMB: (received / (1024 * 1024)).toFixed(1),
                totalMB: (total / (1024 * 1024)).toFixed(1)
              });
            }
          }
        });

        const tmpPath = `${destPath}.part`;
        const out = fs.createWriteStream(tmpPath);
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => {
            if (fs.existsSync(destPath)) {
              try { fs.unlinkSync(destPath); } catch {}
            }
            fs.renameSync(tmpPath, destPath);
            resolve(destPath);
          });
        });
        out.on('error', (err) => {
          try { fs.unlinkSync(tmpPath); } catch {}
          reject(err);
        });
      })
      .on('error', reject);
  });
}

let cachedLatest = null;

function getChangelog() {
  try {
    const raw = fs.readFileSync(path.join(APP_ROOT, 'changelog.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function getRepoInfo() {
  const version = getLocalVersion();
  return {
    configured: true,
    mode: 'standalone-https',
    version,
    changelog: getChangelog()
  };
}

async function checkForUpdates() {
  const localVersion = getLocalVersion();
  const release = await fetchJson(LATEST_RELEASE_API);
  const remoteVersion = String(release.tag_name || localVersion).replace(/^v/i, '');
  const isLinux = process.platform === 'linux';
  const targetExt = isLinux ? '.appimage' : '.exe';
  const exeAsset = (release.assets || []).find((a) =>
    String(a.name || '').toLowerCase().endsWith(targetExt)
  );

  const updateAvailable = isNewerVersion(remoteVersion, localVersion) && Boolean(exeAsset);

  cachedLatest = {
    remoteVersion,
    releaseUrl: release.html_url,
    releaseNotes: String(release.body || '').trim(),
    assetName: exeAsset ? exeAsset.name : null,
    downloadUrl: exeAsset ? exeAsset.browser_download_url : null
  };

  return {
    configured: true,
    version: localVersion,
    remoteVersion,
    releaseNotes: cachedLatest.releaseNotes,
    updateAvailable,
    assetName: cachedLatest.assetName,
    message: updateAvailable
      ? `Neue Version v${remoteVersion} verfuegbar!`
      : `Du hast bereits die neueste Version (v${localVersion}).`
  };
}

function getDesktopShortcutPath() {
  return path.join(os.homedir(), 'Desktop', 'GameForge Companion.lnk');
}

function hasDesktopShortcut() {
  return fs.existsSync(getDesktopShortcutPath());
}

function getCurrentExePath() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function createDesktopShortcut(targetExe = getCurrentExePath()) {
  if (process.platform === 'linux') {
    const desktopDir = path.join(os.homedir(), 'Desktop');
    const appsDir = path.join(os.homedir(), '.local', 'share', 'applications');
    fs.mkdirSync(appsDir, { recursive: true });
    const entry = `[Desktop Entry]\nType=Application\nName=GameForge Companion\nExec="${targetExe}"\nTerminal=false\nCategories=Game;Utility;\n`;
    const desktopFile = path.join(appsDir, 'gameforge-companion.desktop');
    fs.writeFileSync(desktopFile, entry, 'utf8');
    try { fs.chmodSync(desktopFile, 0o755); } catch {}
    if (fs.existsSync(desktopDir)) {
      const userDesk = path.join(desktopDir, 'GameForge-Companion.desktop');
      fs.writeFileSync(userDesk, entry, 'utf8');
      try { fs.chmodSync(userDesk, 0o755); } catch {}
    }
    return Promise.resolve({ created: true, lnkPath: desktopFile, targetExe });
  }
  return new Promise((resolve, reject) => {
    const lnkPath = getDesktopShortcutPath();
    const safeLnk = lnkPath.replace(/'/g, "''");
    const safeTarget = String(targetExe).replace(/'/g, "''");
    const safeWorkDir = path.dirname(String(targetExe)).replace(/'/g, "''");

    const ps = `
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut('${safeLnk}')
$s.TargetPath = '${safeTarget}'
$s.WorkingDirectory = '${safeWorkDir}'
$s.Description = 'GameForge Companion - Satisfactory, Factorio & RimWorld'
$s.Save()
Write-Output "OK"
`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true },
      (err) => {
        if (err) return reject(err);
        resolve({ created: true, lnkPath, targetExe });
      }
    );
  });
}

function updateAllExistingShortcuts(targetExe = getCurrentExePath()) {
  return new Promise((resolve) => {
    if (!targetExe || !path.basename(String(targetExe)).toLowerCase().startsWith('gameforge-companion')) {
      return resolve({ updatedCount: 0, files: [] });
    }

    const safeTarget = String(targetExe).replace(/'/g, "''");
    const safeWorkDir = path.dirname(String(targetExe)).replace(/'/g, "''");
    const ps = `
$ws = New-Object -ComObject WScript.Shell
$roots = @(
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs')
)
$updated = @()
foreach ($r in $roots) {
  if (-not (Test-Path $r)) { continue }
  Get-ChildItem -Path $r -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $s = $ws.CreateShortcut($_.FullName)
      if ($s.TargetPath -and ($s.TargetPath -match 'GameForge-Companion.*\\.exe$')) {
        if ($s.TargetPath -ne '${safeTarget}') {
          $s.TargetPath = '${safeTarget}'
          $s.WorkingDirectory = '${safeWorkDir}'
          $s.Save()
          $updated += $_.FullName
        }
      }
    } catch {}
  }
}
$updated -join '|'
`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true },
      (_err, stdout) => {
        const files = String(stdout || '')
          .trim()
          .split('|')
          .filter(Boolean);
        resolve({ updatedCount: files.length, files });
      }
    );
  });
}

function scheduleOldExeDeletion(oldExePath, newExePath) {
  if (!oldExePath || !fs.existsSync(oldExePath)) return;
  if (path.resolve(oldExePath).toLowerCase() === path.resolve(newExePath).toLowerCase()) return;
  // Only delete if it's actually a GameForge-Companion portable .exe (safety guard!)
  if (!path.basename(oldExePath).toLowerCase().startsWith('gameforge-companion')) return;

  const safeOld = oldExePath.replace(/'/g, "''");
  const ps = `Start-Sleep -Seconds 3; for ($i=0; $i -lt 10; $i++) { try { if (Test-Path '${safeOld}') { Remove-Item -LiteralPath '${safeOld}' -Force -ErrorAction Stop }; break } catch { Start-Sleep -Seconds 1 } }`;
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', ps],
    { detached: true, stdio: 'ignore', windowsHide: true }
  );
  child.unref();
}

async function applyUpdate(onProgress = () => {}) {
  if (!cachedLatest || !cachedLatest.downloadUrl) {
    await checkForUpdates();
  }
  if (!cachedLatest || !cachedLatest.downloadUrl) {
    throw new Error('Keine neue .exe-Datei zum Herunterladen gefunden.');
  }

  // Save directly next to the portable .exe if running packaged, otherwise into Downloads
  const targetDir = process.env.PORTABLE_EXECUTABLE_DIR || path.join(os.homedir(), 'Downloads');
  const targetFile = path.join(targetDir, cachedLatest.assetName || `GameForge-Companion-${cachedLatest.remoteVersion}.exe`);
  const oldExeFile = process.env.PORTABLE_EXECUTABLE_FILE || null;

  await downloadBinary(cachedLatest.downloadUrl, targetFile, onProgress);

  // Automatically update ALL existing Desktop & Start Menu shortcuts pointing to any old GameForge-Companion*.exe
  const shortcutSync = await updateAllExistingShortcuts(targetFile);
  if (hasDesktopShortcut() && shortcutSync.updatedCount === 0) {
    try {
      await createDesktopShortcut(targetFile);
    } catch {
      // non-fatal
    }
  }

  const child = spawn(targetFile, [], {
    cwd: targetDir,
    detached: true,
    stdio: 'ignore'
  });
  child.unref();

  // Cleanly delete the old portable .exe right after this process exits
  if (oldExeFile) {
    scheduleOldExeDeletion(oldExeFile, targetFile);
  }

  return {
    updated: true,
    version: cachedLatest.remoteVersion,
    downloadedTo: targetFile,
    shortcutUpdated: hasDesktopShortcut(),
    oldExeScheduledForDelete: Boolean(oldExeFile)
  };
}

module.exports = {
  getLocalVersion,
  getRepoInfo,
  checkForUpdates,
  applyUpdate,
  createDesktopShortcut,
  hasDesktopShortcut,
  updateAllExistingShortcuts
};
