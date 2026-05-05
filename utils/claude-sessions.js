const fs = require('fs');
const os = require('os');
const path = require('path');

const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isClaudeSessionId(value) {
  return SESSION_ID_PATTERN.test(String(value || '').trim());
}

function exists(filePath) {
  try {
    return fs.existsSync(filePath);
  } catch (_) {
    return false;
  }
}

function safeJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function normalizeText(value, maxLength = 140) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}...`;
}

function normalizePrompt(value) {
  const text = normalizeText(value);
  return /^<(local-command|command-name|task-notification)/.test(text) ? '' : text;
}

function projectPathCandidates(projectPath) {
  const values = new Set();
  if (projectPath) values.add(path.resolve(projectPath));

  try {
    values.add(fs.realpathSync(projectPath));
  } catch (_) {
    // The selected folder can still be valid even if realpath is unavailable.
  }

  return [...values];
}

function encodeProjectPath(projectPath) {
  return path.resolve(projectPath).replace(/[\\/]/g, '-');
}

function getClaudeProjectsRoot() {
  return path.join(os.homedir(), '.claude', 'projects');
}

function normalizeSessionEntry(entry, fallback = {}) {
  if (!entry || typeof entry !== 'object') return null;

  const sessionId = entry.sessionId || fallback.sessionId;
  if (!isClaudeSessionId(sessionId)) return null;

  const modified =
    entry.modified ||
    (typeof entry.fileMtime === 'number' ? new Date(entry.fileMtime).toISOString() : '') ||
    fallback.modified ||
    '';

  return {
    sessionId,
    fullPath: entry.fullPath || fallback.fullPath || '',
    firstPrompt: normalizePrompt(entry.firstPrompt || fallback.firstPrompt || ''),
    summary: normalizeText(entry.summary || fallback.summary || ''),
    messageCount:
      typeof entry.messageCount === 'number' && Number.isFinite(entry.messageCount)
        ? entry.messageCount
        : fallback.messageCount,
    created: entry.created || fallback.created || '',
    modified,
    gitBranch: entry.gitBranch || fallback.gitBranch || '',
    projectPath: entry.projectPath || fallback.projectPath || '',
    isSidechain: Boolean(entry.isSidechain || fallback.isSidechain),
  };
}

function readFirstLine(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buffer = Buffer.alloc(32 * 1024);
      const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, 0);
      return buffer.toString('utf8', 0, bytesRead).split(/\r?\n/)[0] || '';
    } finally {
      fs.closeSync(fd);
    }
  } catch (_) {
    return '';
  }
}

function readTailLines(filePath, maxBytes = 96 * 1024) {
  try {
    const stat = fs.statSync(filePath);
    const length = Math.min(stat.size, maxBytes);
    const fd = fs.openSync(filePath, 'r');
    try {
      const buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, Math.max(0, stat.size - length));
      return buffer.toString('utf8').split(/\r?\n/).filter(Boolean);
    } finally {
      fs.closeSync(fd);
    }
  } catch (_) {
    return [];
  }
}

function extractMessageText(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part?.type === 'text' && typeof part.text === 'string') return part.text;
        return '';
      })
      .filter(Boolean)
      .join(' ');
  }

  return '';
}

function parseJsonLine(line) {
  try {
    return JSON.parse(line);
  } catch (_) {
    return null;
  }
}

function sessionFromJsonl(filePath, projectPaths) {
  const sessionId = path.basename(filePath, '.jsonl');
  if (!isClaudeSessionId(sessionId)) return null;

  const firstRecord = parseJsonLine(readFirstLine(filePath));
  const tailRecords = readTailLines(filePath)
    .map(parseJsonLine)
    .filter(Boolean);

  const records = [firstRecord, ...tailRecords].filter(Boolean);
  const stat = fs.statSync(filePath);
  let created = firstRecord?.timestamp || '';
  let modified = '';
  let firstPrompt = '';
  let summary = '';
  let gitBranch = '';
  let cwd = '';
  let isSidechain = false;

  for (const record of records) {
    if (record.timestamp) modified = record.timestamp;
    if (record.cwd) cwd = record.cwd;
    if (record.gitBranch) gitBranch = record.gitBranch;
    if (record.isSidechain) isSidechain = true;
    if (!summary && record.type === 'summary') summary = record.summary || record.message?.summary || '';
    if (!firstPrompt && record.type === 'user') {
      const text = extractMessageText(record.message);
      if (normalizePrompt(text)) firstPrompt = text;
    }
  }

  if (!modified) modified = stat.mtime.toISOString();
  if (!created) created = stat.birthtime.toISOString();

  if (cwd && projectPaths.length > 0 && !projectPaths.includes(path.resolve(cwd))) {
    return null;
  }

  return normalizeSessionEntry(
    {
      sessionId,
      fullPath: filePath,
      firstPrompt,
      summary,
      created,
      modified,
      gitBranch,
      projectPath: cwd,
      isSidechain,
    },
    { fullPath: filePath }
  );
}

function findProjectSessionDirs(projectPath) {
  const root = getClaudeProjectsRoot();
  if (!exists(root)) return [];

  const dirs = new Set();
  for (const candidate of projectPathCandidates(projectPath)) {
    const direct = path.join(root, encodeProjectPath(candidate));
    if (exists(direct)) dirs.add(direct);
  }

  const candidatePaths = new Set(projectPathCandidates(projectPath));
  try {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(root, entry.name);
      const index = safeJson(path.join(dir, 'sessions-index.json'));
      if (!Array.isArray(index?.entries)) continue;

      if (
        index.entries.some(
          (session) => session.projectPath && candidatePaths.has(path.resolve(session.projectPath))
        )
      ) {
        dirs.add(dir);
      }
    }
  } catch (_) {
    // Direct path lookup above is enough for the common case.
  }

  return [...dirs];
}

function listClaudeSessions(projectPath, options = {}) {
  const query = String(options.query || '').trim().toLowerCase();
  const limit = typeof options.limit === 'number' ? options.limit : 20;
  const projectPaths = projectPathCandidates(projectPath);
  const sessionsById = new Map();

  for (const dir of findProjectSessionDirs(projectPath)) {
    const index = safeJson(path.join(dir, 'sessions-index.json'));
    if (Array.isArray(index?.entries)) {
      for (const entry of index.entries) {
        if (entry.projectPath && !projectPaths.includes(path.resolve(entry.projectPath))) continue;
        const session = normalizeSessionEntry(entry);
        if (session && !session.isSidechain) sessionsById.set(session.sessionId, session);
      }
    }

    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
        const filePath = path.join(dir, entry.name);
        const session = sessionFromJsonl(filePath, projectPaths);
        if (session && !session.isSidechain && !sessionsById.has(session.sessionId)) {
          sessionsById.set(session.sessionId, session);
        }
      }
    } catch (_) {
      // Ignore unreadable session directories.
    }
  }

  let sessions = [...sessionsById.values()].sort((a, b) => {
    const bTime = Date.parse(b.modified) || 0;
    const aTime = Date.parse(a.modified) || 0;
    return bTime - aTime;
  });

  if (query) {
    sessions = sessions.filter((session) =>
      [
        session.sessionId,
        session.summary,
        session.firstPrompt,
        session.gitBranch,
        session.projectPath,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }

  return sessions.slice(0, limit);
}

function formatDate(value) {
  const time = Date.parse(value);
  if (!time) return 'unknown date';
  return new Date(time).toISOString().replace('T', ' ').slice(0, 16);
}

function formatSessionList(sessions, projectPath, query = '') {
  const header = query
    ? `Claude sessions for ${projectPath} matching "${query}"`
    : `Claude sessions for ${projectPath}`;

  if (sessions.length === 0) {
    return [
      header,
      '',
      'No saved sessions found for this project.',
      'Start a fresh one with /new <prompt>, or run any normal prompt in this app.',
    ].join('\n');
  }

  const lines = sessions.map((session, index) => {
    const title = session.summary || session.firstPrompt || 'Untitled session';
    const parts = [
      `${index + 1}. ${session.sessionId}`,
      `   ${formatDate(session.modified)}`,
    ];

    if (session.gitBranch) parts.push(`   branch: ${session.gitBranch}`);
    if (typeof session.messageCount === 'number') parts.push(`   messages: ${session.messageCount}`);
    parts.push(`   ${title}`);
    return parts.join('\n');
  });

  return [
    header,
    '',
    ...lines,
    '',
    'Use /resume <session-id> <prompt>, /resume <id-prefix> <prompt>, or /resume latest <prompt>.',
    'Use /new <prompt> for a fresh Claude session, and /clear to clear this app run.',
  ].join('\n');
}

function resolveSessionId(projectPath, token) {
  const value = String(token || '').trim();
  if (isClaudeSessionId(value)) return { sessionId: value, matches: [] };
  if (!value) return { sessionId: '', matches: [] };

  const matches = listClaudeSessions(projectPath, { limit: 100 }).filter((session) =>
    session.sessionId.startsWith(value)
  );

  if (matches.length === 1) return { sessionId: matches[0].sessionId, matches };
  return { sessionId: '', matches };
}

module.exports = {
  isClaudeSessionId,
  listClaudeSessions,
  formatSessionList,
  resolveSessionId,
};
