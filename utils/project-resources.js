const fs = require('fs');
const path = require('path');
const { estimateTokens, truncateToTokens } = require('../agent/context-engine');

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

const AGENT_DIRS = [
  '.claude/agents',
  '.codex/agents',
  '.agents/agents',
  '.agents',
  'agents',
];

const SKILL_DIRS = [
  '.claude/skills',
  '.codex/skills',
  '.agents/skills',
  'skills',
];

function exists(filePath) {
  try {
    return fs.existsSync(filePath);
  } catch (_) {
    return false;
  }
}

function safeRead(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > 256 * 1024) return '';
    return fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    return '';
  }
}

function normalizeRelative(projectPath, filePath) {
  return path.relative(projectPath, filePath).split(path.sep).join('/');
}

function stripMarkdown(text) {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[-*>#\s]+/g, '')
    .trim();
}

function frontmatterDescription(content) {
  const match = content.match(/^---\s*[\s\S]*?\bdescription:\s*["']?(.+?)["']?\s*[\r\n][\s\S]*?---/);
  return match ? stripMarkdown(match[1]) : '';
}

function titleFromContent(content, fallback) {
  const nameMatch = content.match(/^name:\s*["']?(.+?)["']?\s*$/m);
  if (nameMatch) return stripMarkdown(nameMatch[1]);

  const headingMatch = content.match(/^#\s+(.+?)\s*$/m);
  if (headingMatch) return stripMarkdown(headingMatch[1]);

  return fallback;
}

function descriptionFromContent(content) {
  const fromFrontmatter = frontmatterDescription(content);
  if (fromFrontmatter) return truncate(fromFrontmatter, 150);

  const lines = content
    .replace(/^---[\s\S]*?---/, '')
    .split(/\r?\n/)
    .map((line) => line.trim());

  const paragraph = [];
  let inCodeBlock = false;

  for (const line of lines) {
    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock || !line || line.startsWith('#') || /^<\/?[\w-]+>$/.test(line) || /^[\w-]+:\s+/.test(line)) {
      if (paragraph.length > 0 && !line) break;
      continue;
    }
    paragraph.push(stripMarkdown(line));
    if (paragraph.join(' ').length > 120) break;
  }

  return truncate(paragraph.join(' ') || 'No description found', 150);
}

function truncate(text, maxLength) {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trim()}...`;
}

function resourceFromFile(projectPath, filePath, type, source) {
  const content = safeRead(filePath);
  const relativePath = normalizeRelative(projectPath, filePath);
  const fallback = path.basename(path.dirname(filePath)) === '.'
    ? path.basename(filePath, path.extname(filePath))
    : path.basename(path.dirname(filePath));

  return {
    id: `${type}:${relativePath}`,
    type,
    name: titleFromContent(content, fallback),
    description: descriptionFromContent(content),
    path: relativePath,
    source,
  };
}

function resourceWithContent(projectPath, resource) {
  const filePath = path.join(projectPath, resource.path);
  return {
    ...resource,
    content: safeRead(filePath),
  };
}

function extractQueryTerms(prompt) {
  return [
    ...new Set(
      String(prompt || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s_\-./]/g, ' ')
        .split(/\s+/)
        .flatMap((word) => word.split(/[_\-.]/g).concat(word))
        .filter((word) => word.length > 2)
    ),
  ];
}

function scoreResource(resource, promptTerms) {
  const haystack = `${resource.name} ${resource.description} ${resource.path}`.toLowerCase();
  let score = resource.path.endsWith('AGENTS.md') ? 100 : 0;

  for (const term of promptTerms) {
    if (haystack.includes(term)) score += 12;
  }

  if (resource.type === 'skill' && score > 0) score += 8;
  return score;
}

function buildProjectResourceContext(projectPath, prompt, tokenBudget = 1200) {
  const resources = scanProjectResources(projectPath);
  if (!resources.success) {
    return {
      payload: '',
      stats: {
        tokenBudget,
        usedTokens: 0,
        includedAgents: 0,
        includedSkills: 0,
        includedPaths: [],
      },
    };
  }

  const promptTerms = extractQueryTerms(prompt);
  const ranked = [...resources.agents, ...resources.skills]
    .map((resource) => ({ resource, score: scoreResource(resource, promptTerms) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.resource.path.localeCompare(b.resource.path));

  const chunks = [];
  const includedPaths = [];
  let usedTokens = 0;
  let includedAgents = 0;
  let includedSkills = 0;

  for (const { resource, score } of ranked) {
    const loaded = resourceWithContent(projectPath, resource);
    if (!loaded.content.trim()) continue;

    const maxResourceTokens = resource.path.endsWith('AGENTS.md') ? 420 : 320;
    const trimmedContent = truncateToTokens(loaded.content, maxResourceTokens);
    const chunk = [
      `### ${resource.type.toUpperCase()}: ${resource.name}`,
      `Path: ${resource.path}`,
      `Relevance score: ${score}`,
      '```markdown',
      trimmedContent,
      '```',
    ].join('\n');
    const chunkTokens = estimateTokens(chunk);

    if (usedTokens + chunkTokens > tokenBudget && chunks.length > 0) break;

    chunks.push(chunk);
    includedPaths.push(resource.path);
    usedTokens += chunkTokens;
    if (resource.type === 'agent') includedAgents += 1;
    if (resource.type === 'skill') includedSkills += 1;
  }

  return {
    payload: chunks.join('\n\n'),
    stats: {
      tokenBudget,
      usedTokens,
      includedAgents,
      includedSkills,
      availableAgents: resources.agents.length,
      availableSkills: resources.skills.length,
      includedPaths,
    },
  };
}

function walk(dir, predicate, results = [], depth = 0, maxDepth = 5) {
  if (depth > maxDepth || results.length >= 80) return results;

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return results;
  }

  for (const entry of entries) {
    if (results.length >= 80) break;
    if (entry.name.startsWith('.') && !['.agents', '.claude', '.codex'].includes(entry.name)) continue;
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, predicate, results, depth + 1, maxDepth);
    } else if (entry.isFile() && predicate(fullPath, entry.name)) {
      results.push(fullPath);
    }
  }

  return results;
}

function addUniqueFile(set, filePath) {
  if (exists(filePath)) set.add(path.resolve(filePath));
}

function findAgentFiles(projectPath) {
  const files = new Set();

  walk(projectPath, (_filePath, fileName) => fileName === 'AGENTS.md', [], 0, 4)
    .forEach((filePath) => addUniqueFile(files, filePath));

  for (const dir of AGENT_DIRS) {
    const fullDir = path.join(projectPath, dir);
    if (!exists(fullDir)) continue;

    walk(fullDir, (filePath, fileName) => {
      const relativePath = normalizeRelative(projectPath, filePath);
      return fileName.endsWith('.md') && !relativePath.includes('/skills/');
    }, [], 0, 4).forEach((filePath) => addUniqueFile(files, filePath));
  }

  return [...files];
}

function findSkillFiles(projectPath) {
  const files = new Set();

  for (const dir of SKILL_DIRS) {
    const fullDir = path.join(projectPath, dir);
    if (!exists(fullDir)) continue;

    walk(fullDir, (_filePath, fileName) => /^skill\.md$/i.test(fileName), [], 0, 6)
      .forEach((filePath) => addUniqueFile(files, filePath));
  }

  return [...files];
}

function scanProjectResources(projectPath) {
  if (!projectPath || !exists(projectPath)) {
    return { success: false, error: 'Project path does not exist', agents: [], skills: [] };
  }

  const agents = findAgentFiles(projectPath)
    .map((filePath) => resourceFromFile(projectPath, filePath, 'agent', 'project'))
    .sort((a, b) => a.path.localeCompare(b.path));

  const skills = findSkillFiles(projectPath)
    .map((filePath) => resourceFromFile(projectPath, filePath, 'skill', 'project'))
    .sort((a, b) => a.path.localeCompare(b.path));

  return { success: true, agents, skills };
}

module.exports = { buildProjectResourceContext, scanProjectResources };
