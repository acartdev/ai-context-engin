const fs = require('fs');
const path = require('path');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.next',
  '.cache',
  'vendor',
]);

function normalizeRelative(projectPath, filePath) {
  return path.relative(projectPath, filePath).split(path.sep).join('/');
}

function mentionInsertText(relativePath, type) {
  const suffix = type === 'folder' && !relativePath.endsWith('/') ? '/' : '';
  const value = `${relativePath}${suffix}`;
  return value.includes(' ') ? `@"${value}"` : `@${value}`;
}

function walk(projectPath, dir, query, results, depth = 0) {
  if (depth > 5 || results.length >= 80) return;

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return;
  }

  for (const entry of entries) {
    if (results.length >= 80) return;
    if (entry.name.startsWith('.') && !['.claude', '.codex', '.agents'].includes(entry.name)) continue;
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);
    const relativePath = normalizeRelative(projectPath, fullPath);
    const searchable = relativePath.toLowerCase();
    const type = entry.isDirectory() ? 'folder' : 'file';

    if (!query || searchable.includes(query)) {
      results.push({
        type,
        name: entry.name,
        path: relativePath,
        insertText: mentionInsertText(relativePath, type),
      });
    }

    if (entry.isDirectory()) walk(projectPath, fullPath, query, results, depth + 1);
  }
}

function listMentionTargets(projectPath, query = '') {
  if (!projectPath || !fs.existsSync(projectPath)) {
    return { success: false, error: 'Project path does not exist', targets: [] };
  }

  const normalizedQuery = String(query || '').replace(/^@/, '').toLowerCase();
  const targets = [];
  walk(projectPath, projectPath, normalizedQuery, targets);

  targets.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  return { success: true, targets: targets.slice(0, 40) };
}

module.exports = { listMentionTargets };
