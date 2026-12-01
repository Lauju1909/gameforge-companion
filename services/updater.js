const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const APP_ROOT = path.resolve(__dirname, '..');

function runGit(args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: APP_ROOT, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error((stderr || stdout || err.message).trim()));
        return;
      }
      resolve(stdout.trim());
    });
  });
}

function getLocalVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

async function getRepoInfo() {
  const version = getLocalVersion();
  try {
    const remoteUrl = await runGit(['remote', 'get-url', 'origin']);
    const branch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
    const localCommit = await runGit(['rev-parse', '--short', 'HEAD']);
    return { configured: true, version, remoteUrl, branch, localCommit };
  } catch {
    return { configured: false, version, remoteUrl: null, branch: 'main', localCommit: null };
  }
}

async function checkForUpdates() {
  const info = await getRepoInfo();
  if (!info.configured) {
    return {
      ...info,
      updateAvailable: false,
      message: 'Kein GitHub-Remote konfiguriert.'
    };
  }

  await runGit(['fetch', 'origin', info.branch]);
  const behindStr = await runGit(['rev-list', '--count', `HEAD..origin/${info.branch}`]);
  const behind = parseInt(behindStr, 10) || 0;
  const remoteCommit = await runGit(['rev-parse', '--short', `origin/${info.branch}`]);

  let remoteVersion = info.version;
  try {
    const remotePkg = await runGit(['show', `origin/${info.branch}:package.json`]);
    remoteVersion = JSON.parse(remotePkg).version || info.version;
  } catch {
    // keep local version
  }

  return {
    ...info,
    remoteCommit,
    remoteVersion,
    behind,
    updateAvailable: behind > 0,
    message:
      behind > 0
        ? `Update verfuegbar: ${behind} neue Aenderung(en) (v${remoteVersion}, ${remoteCommit}).`
        : `App ist aktuell (v${info.version}, ${info.localCommit}).`
  };
}

async function applyUpdate() {
  const info = await getRepoInfo();
  if (!info.configured) {
    throw new Error('Kein GitHub-Repository verbunden.');
  }

  const output = await runGit(['pull', '--ff-only', 'origin', info.branch]);
  const newVersion = getLocalVersion();
  const newCommit = await runGit(['rev-parse', '--short', 'HEAD']);

  return {
    updated: true,
    output,
    version: newVersion,
    commit: newCommit
  };
}

module.exports = {
  getLocalVersion,
  getRepoInfo,
  checkForUpdates,
  applyUpdate
};
