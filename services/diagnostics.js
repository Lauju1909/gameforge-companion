const fs = require('fs');
const path = require('path');
const os = require('os');

const REPO_ISSUES_URL = 'https://github.com/Lauju1909/gameforge-companion/issues/new';

function sanitizeText(text) {
  const user = os.userInfo().username;
  if (!user) return String(text || '');
  const escaped = user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(text || '').replace(new RegExp(`([\\\\/]Users[\\\\/])${escaped}`, 'gi'), '$1<USER>');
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

module.exports = {
  listAvailableLogs,
  createBugReport
};
