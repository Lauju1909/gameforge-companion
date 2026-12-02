const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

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

async function getRepoInfo() {
  const version = getLocalVersion();
  return {
    configured: true,
    mode: 'standalone-https',
    version
  };
}

async function checkForUpdates() {
  const localVersion = getLocalVersion();
  const release = await fetchJson(LATEST_RELEASE_API);
  const remoteVersion = String(release.tag_name || localVersion).replace(/^v/i, '');
  const exeAsset = (release.assets || []).find((a) =>
    String(a.name || '').toLowerCase().endsWith('.exe')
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

  await downloadBinary(cachedLatest.downloadUrl, targetFile, onProgress);

  const child = spawn(targetFile, [], {
    cwd: targetDir,
    detached: true,
    stdio: 'ignore'
  });
  child.unref();

  return {
    updated: true,
    version: cachedLatest.remoteVersion,
    downloadedTo: targetFile
  };
}

module.exports = {
  getLocalVersion,
  getRepoInfo,
  checkForUpdates,
  applyUpdate
};
