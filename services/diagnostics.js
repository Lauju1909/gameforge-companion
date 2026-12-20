const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');

const REPO_ISSUES_URL = 'https://github.com/Lauju1909/gameforge-companion/issues/new';
const NTFY_TOPIC = 'gameforge-companion-lauju1909-bugs';
const NTFY_URL = `https://ntfy.sh/${NTFY_TOPIC}`;

function sanitizeText(text) {
  const user = os.userInfo().username;
  if (!user) return String(text || '');
  const escaped = user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(text || '').replace(new RegExp(`([\\\\/]Users[\\\\/])${escaped}`, 'gi'), '$1<USER>');
}

const actionHistory = [];
const MAX_ACTION_HISTORY = 120;
const errorHistory = [];
const MAX_ERROR_HISTORY = 80;
let pendingQueueDir = null;

function setQueueDir(dir) {
  pendingQueueDir = dir || null;
}

function recordError(source, errOrMsg, extra = null) {
  try {
    const msg = errOrMsg && errOrMsg.stack ? errOrMsg.stack : String(errOrMsg || 'Unbekannter Fehler');
    errorHistory.push({
      time: new Date().toISOString(),
      source: String(source || 'app'),
      message: sanitizeText(msg).slice(0, 1500),
      extra: extra ? sanitizeText(JSON.stringify(extra)).slice(0, 500) : undefined
    });
    if (errorHistory.length > MAX_ERROR_HISTORY) {
      errorHistory.splice(0, errorHistory.length - MAX_ERROR_HISTORY);
    }
  } catch {
    // ignore
  }
}

function getErrorHistory() {
  return [...errorHistory];
}

function recordAction(action, payload = null, result = null) {
  try {
    actionHistory.push({
      time: new Date().toISOString(),
      action,
      payload: payload !== null ? sanitizeText(JSON.stringify(payload)).slice(0, 600) : undefined,
      result: result !== null ? sanitizeText(JSON.stringify(result)).slice(0, 600) : undefined
    });
    if (actionHistory.length > MAX_ACTION_HISTORY) {
      actionHistory.splice(0, actionHistory.length - MAX_ACTION_HISTORY);
    }
  } catch {
    // ignore
  }
}

function getActionHistory() {
  return [...actionHistory];
}

function readLogHead(filePath, maxLines = 80) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(32 * 1024);
    const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const lines = buf.slice(0, bytes).toString('utf8').split(/\r?\n/);
    return sanitizeText(lines.slice(0, maxLines).join('\n').trim());
  } catch {
    return null;
  }
}

function readContentLibLines(filePath, maxLines = 250) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const allLines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const out = [];
    // Always capture every GameForge_Patch_ line + 5 lines after it first (never crowded out by 549 Build patches!)
    for (let i = 0; i < allLines.length; i++) {
      if (/GameForge_Patch_/i.test(allLines[i])) {
        for (let j = i; j < Math.min(allLines.length, i + 6); j++) {
          out.push(allLines[j]);
        }
      }
    }
    const general = allLines
      .filter((line) => /ContentLib|RecipePatch|SchematicPatch|LogSML|LogSatisfactoryModLoader|GameForgeHotel|Cartograph|CurveBuilder|PioneerCaveSurvey|ViewThroughCollectibles|MapTeleport|GamesOMGTeleport|FlexSplines|AutoSort|ShortenHardDriveResearch|Togglepack|EasyCheat|UtilityMod|Fatal|Ensure condition failed|Error:|Warning:/i.test(line))
      .filter((line) => !/LogEOSSDK|LogHttp|LogSynthBenchmark|Loading Assets of Mod:|GameForge_Build_/i.test(line));
    const combined = [...out, ...general];
    if (!combined.length) return null;
    return sanitizeText(combined.slice(0, maxLines).join('\n').trim());
  } catch {
    return null;
  }
}

function readLogTail(filePath, maxLines = 150) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }
  try {
    const stat = fs.statSync(filePath);
    const readSize = Math.min(stat.size, 64 * 1024); // read last 64 KB max
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(readSize);
    fs.readSync(fd, buf, 0, readSize, Math.max(0, stat.size - readSize));
    fs.closeSync(fd);

    const lines = buf.toString('utf8').split(/\r?\n/);
    return sanitizeText(lines.slice(-maxLines).join('\n').trim());
  } catch (err) {
    return `[Konnte Log nicht lesen: ${err.message}]`;
  }
}

function getGameLogPaths() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const localLow = path.join(os.homedir(), 'AppData', 'LocalLow');

  const list = [
    {
      id: 'satisfactory',
      label: 'Satisfactory Spiel-Log (FactoryGame.log)',
      path: path.join(localAppData, 'FactoryGame', 'Saved', 'Logs', 'FactoryGame.log')
    },
    {
      id: 'smm',
      label: 'Satisfactory Mod Manager Log',
      path: path.join(localAppData, 'SatisfactoryModManager', 'logs', 'SatisfactoryModManager.log')
    },
    {
      id: 'factorio',
      label: 'Factorio Spiel-Log (factorio-current.log)',
      path: path.join(appData, 'Factorio', 'factorio-current.log')
    },
    {
      id: 'factorio-prev',
      label: 'Factorio Vorheriges Log (factorio-previous.log)',
      path: path.join(appData, 'Factorio', 'factorio-previous.log')
    },
    {
      id: 'rimworld',
      label: 'RimWorld Spiel-Log (Player.log)',
      path: path.join(localLow, 'Ludeon Studios', 'RimWorld by Ludeon Studios', 'Player.log')
    },
    {
      id: 'rimworld-prev',
      label: 'RimWorld Vorheriges Log (Player-prev.log)',
      path: path.join(localLow, 'Ludeon Studios', 'RimWorld by Ludeon Studios', 'Player-prev.log')
    }
  ];

  // Linux Steam Proton Satisfactory log
  if (process.platform === 'linux') {
    const protonLog = path.join(
      os.homedir(),
      '.local', 'share', 'Steam', 'steamapps', 'compatdata', '526870', 'pfx',
      'drive_c', 'users', 'steamuser', 'AppData', 'Local', 'FactoryGame', 'Saved', 'Logs', 'FactoryGame.log'
    );
    list.unshift({
      id: 'satisfactory-proton',
      label: 'Satisfactory Proton Log (FactoryGame.log)',
      path: protonLog
    });
  }

  // Also include the newest Satisfactory CrashContext if a crash occurred
  const sfCrashDir = path.join(localAppData, 'FactoryGame', 'Saved', 'Crashes');
  if (fs.existsSync(sfCrashDir)) {
    try {
      const crashFolders = fs
        .readdirSync(sfCrashDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => ({ name: d.name, mtime: fs.statSync(path.join(sfCrashDir, d.name)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      if (crashFolders.length) {
        const ctxXml = path.join(sfCrashDir, crashFolders[0].name, 'CrashContext.runtime-xml');
        if (fs.existsSync(ctxXml)) {
          list.unshift({
            id: 'satisfactory-crash',
            label: `Satisfactory Absturz-Bericht (${crashFolders[0].name})`,
            path: ctxXml
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // Also include the newest backup FactoryGame-backup-*.log if present
  const sfLogsDir = path.join(localAppData, 'FactoryGame', 'Saved', 'Logs');
  if (fs.existsSync(sfLogsDir)) {
    try {
      const backups = fs
        .readdirSync(sfLogsDir)
        .filter((f) => /^FactoryGame-backup-.*\.log$/i.test(f))
        .map((f) => ({ f, mtime: fs.statSync(path.join(sfLogsDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      if (backups.length) {
        list.splice(1, 0, {
          id: 'satisfactory-backup',
          label: `Satisfactory Vorheriges Log (${backups[0].f})`,
          path: path.join(sfLogsDir, backups[0].f)
        });
      }
    } catch {
      // ignore
    }
  }

  return list;
}

function listAvailableLogs() {
  return getGameLogPaths().map((entry) => {
    const exists = fs.existsSync(entry.path);
    let sizeKB = 0;
    if (exists) {
      try {
        sizeKB = Math.round(fs.statSync(entry.path).size / 1024);
      } catch {}
    }
    return { ...entry, exists, sizeKB };
  });
}

function createBugReport({
  title,
  game,
  description,
  includeLogs = true,
  appVersion = 'unknown',
  diagnosticsSummary = {}
}) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reportsDir = path.join(os.homedir(), 'Downloads', 'GameForge-Fehlerberichte');
  fs.mkdirSync(reportsDir, { recursive: true });

  const sections = [
    `# GameForge Companion Fehlerbericht`,
    `- Datum: ${new Date().toLocaleString('de-DE')}`,
    `- App-Version: v${appVersion}`,
    `- Spiel: ${game || 'Allgemein'}`,
    `- System: ${os.type()} ${os.release()} (${os.arch()})`,
    '',
    '## Beschreibung vom Nutzer',
    sanitizeText(description || '(Keine Beschreibung angegeben)'),
    '',
    '## App- & Mod-Status',
    '```json',
    sanitizeText(JSON.stringify(diagnosticsSummary, null, 2)),
    '```'
  ];

  const collectedLogs = [];
  if (errorHistory.length) {
    sections.push(
      '',
      `## Automatisch erfasste App- & Mod-Fehler (letzte ${errorHistory.length})`,
      '```json',
      sanitizeText(JSON.stringify(errorHistory, null, 2)),
      '```'
    );
  }
  if (actionHistory.length) {
    sections.push(
      '',
      `## App-Aktionsprotokoll (Was wurde gedrueckt / uebergeben, letzte ${actionHistory.length} Aktionen)`,
      '```json',
      sanitizeText(JSON.stringify(actionHistory, null, 2)),
      '```'
    );
  }

  if (includeLogs) {
    for (const logDef of getGameLogPaths()) {
      const tail = readLogTail(logDef.path, 150);
      if (tail) {
        collectedLogs.push(logDef.label);
        if (logDef.id === 'satisfactory' || logDef.id === 'satisfactory-backup') {
          const head = readLogHead(logDef.path, 60);
          if (head) {
            sections.push('', `## Start (${logDef.label})`, '```text', head, '```');
          }
          const clLines = readContentLibLines(logDef.path, 250);
          if (clLines) {
            sections.push('', `## Mods, ContentLib & Fehler (${logDef.label})`, '```text', clLines, '```');
          }
        }
        sections.push('', `## Ende (${logDef.label})`, '```text', tail, '```');
      }
    }
  }

  const fullReport = sections.join('\n');
  const reportFile = path.join(reportsDir, `Fehlerbericht_${stamp}.txt`);
  fs.writeFileSync(reportFile, fullReport, 'utf8');

  // Build concise GitHub Issue URL (URL length limit safe ~3500 chars)
  const issueTitle = `[${game || 'App'}] ${String(title || 'Fehlerbericht').trim()}`.slice(0, 120);
  const shortBody = [
    `**App-Version:** v${appVersion} | **Spiel:** ${game || 'Allgemein'} | **OS:** ${os.type()} ${os.release()}`,
    '',
    '### Beschreibung',
    sanitizeText(description || '(Keine Beschreibung)'),
    '',
    '### Gesammelte Logs',
    collectedLogs.length ? collectedLogs.map((l) => `- ${l}`).join('\n') : '- Keine Spiel-Logs gefunden',
    '',
    `*(Der komplette Bericht inkl. aller Log-Dateien wurde in die Zwischenablage kopiert & lokal gespeichert: \`${path.basename(reportFile)}\` — einfach hier mit Strg+V einfuegen oder die Datei anhaengen!)*`
  ].join('\n');

  const githubIssueUrl = `${REPO_ISSUES_URL}?title=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(shortBody)}`;

  return {
    reportFile,
    reportsDir,
    collectedLogs,
    fullReport,
    githubIssueUrl
  };
}

function sendToNtfy({ title, game, description, reportFile, fullReport }) {
  return new Promise((resolve, reject) => {
    const cleanTitle = `[${game || 'App'}] ${String(title || 'Fehlerbericht').replace(/[^\x20-\x7E]/g, '')}`.slice(0, 100);
    const filename = path.basename(reportFile || 'Fehlerbericht.txt');
    let rawText = String(fullReport || description || 'Fehlerbericht');
    if (Buffer.byteLength(rawText, 'utf8') > 900 * 1024) {
      rawText = rawText.slice(0, 450000) + '\n\n...[Gekuerzt wegen 900KB Upload-Limit]...\n\n' + rawText.slice(-350000);
    }
    const bodyBuf = Buffer.from(rawText, 'utf8');

    const req = https.request(
      NTFY_URL,
      {
        method: 'PUT',
        timeout: 15000,
        headers: {
          Title: cleanTitle,
          Filename: filename,
          Tags: 'beetle,gameforge',
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': bodyBuf.length
        }
      },
      (res) => {
        let resp = '';
        res.on('data', (c) => (resp += c));
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve({ sent: true, topic: NTFY_TOPIC, response: JSON.parse(resp) });
            } catch {
              resolve({ sent: true, topic: NTFY_TOPIC });
            }
          } else {
            reject(new Error(`ntfy.sh antwortete mit HTTP ${res.statusCode}: ${resp}`));
          }
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error('ntfy.sh Zeitueberschreitung (15s)')));
    req.on('error', reject);
    req.write(bodyBuf);
    req.end();
  });
}

function queuePendingReport(payload) {
  if (!pendingQueueDir) return;
  try {
    const qFile = path.join(pendingQueueDir, 'pending-bug-reports.json');
    let arr = [];
    if (fs.existsSync(qFile)) {
      try { arr = JSON.parse(fs.readFileSync(qFile, 'utf8')); } catch { arr = []; }
    }
    if (!Array.isArray(arr)) arr = [];
    arr.push({ ...payload, queuedAt: new Date().toISOString() });
    if (arr.length > 10) arr = arr.slice(-10);
    fs.mkdirSync(pendingQueueDir, { recursive: true });
    fs.writeFileSync(qFile, JSON.stringify(arr, null, 2), 'utf8');
  } catch {}
}

async function flushPendingReports() {
  if (!pendingQueueDir) return 0;
  const qFile = path.join(pendingQueueDir, 'pending-bug-reports.json');
  if (!fs.existsSync(qFile)) return 0;
  let arr = [];
  try { arr = JSON.parse(fs.readFileSync(qFile, 'utf8')); } catch { return 0; }
  if (!Array.isArray(arr) || !arr.length) return 0;

  const remaining = [];
  let sentCount = 0;
  for (const item of arr) {
    try {
      await sendToNtfy(item);
      sentCount++;
    } catch {
      remaining.push(item);
    }
  }
  try {
    if (remaining.length) {
      fs.writeFileSync(qFile, JSON.stringify(remaining, null, 2), 'utf8');
    } else {
      fs.unlinkSync(qFile);
    }
  } catch {}
  return sentCount;
}

module.exports = {
  NTFY_TOPIC,
  NTFY_URL,
  setQueueDir,
  recordAction,
  getActionHistory,
  recordError,
  getErrorHistory,
  listAvailableLogs,
  createBugReport,
  sendToNtfy,
  queuePendingReport,
  flushPendingReports
};
