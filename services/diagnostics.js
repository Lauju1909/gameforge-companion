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

function readContentLibLines(filePath, maxLines = 120) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const matches = raw
      .split(/\r?\n/)
      .filter((line) => /ContentLib|GameForge|RecipePatch|SchematicPatch|LogSML/i.test(line));
    if (!matches.length) return null;
    return sanitizeText(matches.slice(0, maxLines).join('\n').trim());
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

  return [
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
      id: 'rimworld',
      label: 'RimWorld Spiel-Log (Player.log)',
      path: path.join(localLow, 'Ludeon Studios', 'RimWorld by Ludeon Studios', 'Player.log')
    }
  ];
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
  if (includeLogs) {
    for (const logDef of getGameLogPaths()) {
      const tail = readLogTail(logDef.path, 150);
      if (tail) {
        collectedLogs.push(logDef.label);
        sections.push('', `## Log: ${logDef.label}`, '```text', tail, '```');
      }
      if (logDef.id === 'satisfactory') {
        const clLines = readContentLibLines(logDef.path, 120);
        if (clLines) {
          sections.push('', '## Satisfactory ContentLib / Mod-Start-Log', '```text', clLines, '```');
        }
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
    const bodyBuf = Buffer.from(fullReport || description || 'Fehlerbericht', 'utf8');

    const req = https.request(
      NTFY_URL,
      {
        method: 'PUT',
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

    req.on('error', reject);
    req.write(bodyBuf);
    req.end();
  });
}

module.exports = {
  NTFY_TOPIC,
  NTFY_URL,
  listAvailableLogs,
  createBugReport,
  sendToNtfy
};
