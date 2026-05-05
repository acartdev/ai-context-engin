const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { estimateTokens } = require('./context-engine');

const IGNORED_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', '__pycache__',
  '.venv', 'venv', 'coverage', '.nyc_output', '.cache', 'vendor',
]);

const CODE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.py', '.go', '.rs', '.java', '.rb',
  '.php', '.c', '.cpp', '.h', '.hpp', '.cs', '.swift', '.kt', '.vue',
  '.svelte', '.md', '.json', '.yaml', '.yml', '.toml', '.env.example',
  '.sh', '.bash', '.zsh', '.sql', '.graphql', '.prisma',
]);

const LOCKFILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb']);
const DEPENDENCY_KEYWORDS = new Set([
  'dependency',
  'dependencies',
  'package',
  'install',
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'version',
  'lockfile',
  'upgrade',
]);

/**
 * Walk the directory tree and return all indexable files
 */
function walkDir(dir, files = [], depth = 0) {
  if (depth > 8) return files;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (_) { return files; }

  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, files, depth + 1);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (CODE_EXTENSIONS.has(ext)) {
        files.push(fullPath);
      }
    }
  }
  return files;
}

/**
 * Extract keywords from user prompt
 */
function extractKeywords(prompt) {
  const stopWords = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'be', 'have', 'had', 'do', 'does',
    'will', 'would', 'could', 'should', 'may', 'might', 'shall', 'can',
    'and', 'or', 'but', 'not', 'with', 'this', 'that', 'for', 'on', 'in',
    'to', 'of', 'at', 'by', 'from', 'up', 'it', 'its',
  ]);

  const rawWords = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s_\-\.]/g, ' ')
    .split(/\s+/)
    .flatMap((word) => word.split(/[_\-.]/g).concat(word))
    .filter((w) => w.length > 2 && !stopWords.has(w));

  return [...new Set(rawWords)];
}

function extractFileHints(prompt) {
  const fileHints = prompt.match(/[a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+/g) || [];
  const mentionHints = [...String(prompt || '').matchAll(/@(?:"([^"]+)"|([^\s]+))/g)]
    .map((match) => match[1] || match[2])
    .filter(Boolean);

  return [...new Set([...fileHints, ...mentionHints].map((hint) => hint.replace(/\/$/, '').toLowerCase()))];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getChangedFiles(projectPath) {
  try {
    const output = execFileSync('git', ['status', '--porcelain'], {
      cwd: projectPath,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    });

    return new Set(
      output
        .split('\n')
        .map((line) => line.slice(3).trim())
        .filter(Boolean)
        .map((filePath) => filePath.split(' -> ').pop().toLowerCase())
    );
  } catch (_) {
    return new Set();
  }
}

/**
 * Score a file based on keyword relevance
 */
function scoreFile(filePath, content, keywords, fileHints, changedFiles, projectRoot) {
  const relativePath = path.relative(projectRoot, filePath).toLowerCase();
  const basename = path.basename(filePath).toLowerCase();
  const contentLower = content.toLowerCase();
  let score = 0;
  const dependencyPrompt = keywords.some((keyword) => DEPENDENCY_KEYWORDS.has(keyword));

  if (LOCKFILES.has(basename) && !dependencyPrompt && !fileHints.includes(basename)) {
    return 0;
  }

  if (changedFiles.has(relativePath)) score += 28;
  if (/^(package\.json|pnpm-lock\.yaml|package-lock\.json|vite\.config|tsconfig|next\.config|tailwind\.config)/.test(basename)) {
    score += 4;
  }

  for (const hint of fileHints) {
    if (relativePath.endsWith(hint) || relativePath.includes(hint)) score += 35;
    if (relativePath === hint || relativePath.startsWith(`${hint}/`)) score += 50;
  }

  for (const kw of keywords) {
    // Filename match weights higher
    if (basename === kw) score += 18;
    else if (basename.includes(kw)) score += 14;
    else if (relativePath.includes(kw)) score += 10;

    // Content matches
    const occurrences = (contentLower.match(new RegExp(escapeRegExp(kw), 'g')) || []).length;
    score += Math.min(occurrences, 5) * 2;
  }

  return score;
}

/**
 * Extract a snippet around the first keyword match (max N lines)
 */
function extractSnippet(content, keywords, maxLines = 40) {
  const lines = content.split('\n');
  if (lines.length <= maxLines) return content;

  // Find the line with the first keyword hit
  let bestLine = 0;
  let bestScore = 0;
  for (let i = 0; i < lines.length; i++) {
    const lineLower = lines[i].toLowerCase();
    const score = keywords.reduce((s, kw) => s + (lineLower.includes(kw) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; bestLine = i; }
  }

  const half = Math.floor(maxLines / 2);
  const start = Math.max(0, bestLine - half);
  const end = Math.min(lines.length, start + maxLines);
  const snippet = lines.slice(start, end).join('\n');
  const prefix = start > 0 ? `// ... (lines 1-${start} omitted)\n` : '';
  const suffix = end < lines.length ? `\n// ... (lines ${end + 1}-${lines.length} omitted)` : '';
  return prefix + snippet + suffix;
}

/**
 * Main discovery function
 * Returns top N relevant files with snippets
 */
async function discoverContext(projectPath, prompt, maxFiles = 15) {
  const keywords = extractKeywords(prompt);
  const fileHints = extractFileHints(prompt);
  const changedFiles = getChangedFiles(projectPath);

  const allFiles = walkDir(projectPath);
  const scored = [];
  let estimatedFullTokens = 0;

  for (const filePath of allFiles) {
    let content;
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 500 * 1024) continue; // skip files > 500KB
      content = fs.readFileSync(filePath, 'utf8');
    } catch (_) { continue; }

    estimatedFullTokens += estimateTokens(content);
    const score = scoreFile(filePath, content, keywords, fileHints, changedFiles, projectPath);
    if (score > 0) {
      scored.push({ filePath, content, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, maxFiles);

  const results = top.map(({ filePath, content, score }) => ({
    path: filePath,
    relativePath: path.relative(projectPath, filePath),
    snippet: extractSnippet(content, keywords, 40),
    fullLength: content.split('\n').length,
    snippetTokens: estimateTokens(extractSnippet(content, keywords, 40)),
    score,
  }));

  return {
    files: results,
    keywords,
    fileHints,
    changedFiles: [...changedFiles],
    totalScanned: allFiles.length,
    totalMatched: scored.length,
    estimatedFullTokens,
    estimatedSnippetTokens: results.reduce((sum, file) => sum + file.snippetTokens, 0),
  };
}

module.exports = { discoverContext, extractKeywords };
