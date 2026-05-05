const fs = require('fs');
const path = require('path');
const { scanProjectResources } = require('./project-resources');

const BUILT_IN_COMMANDS = [
  { name: 'resume', description: 'List or resume Claude sessions for this project', source: 'app' },
  { name: 'continue', description: 'Continue the most recent Claude session', source: 'claude-cli' },
  { name: 'new', description: 'Start a fresh Claude session with a prompt', source: 'app' },
  { name: 'clear', description: 'Clear the current app run and command output', source: 'app' },
  { name: 'status', description: 'Show Claude authentication status', source: 'claude-cli' },
  { name: 'login', description: 'Sign in to Claude Code', source: 'claude-cli' },
  { name: 'logout', description: 'Log out from Claude Code', source: 'claude-cli' },
  { name: 'doctor', description: 'Check Claude Code health and configuration', source: 'claude-cli' },
  { name: 'agents', description: 'Manage Claude Code agents', source: 'claude-cli' },
  { name: 'mcp', description: 'Configure and manage MCP servers', source: 'claude-cli' },
  { name: 'plugin', description: 'Manage Claude Code plugins', source: 'claude-cli' },
  { name: 'plugins', description: 'Manage Claude Code plugins', source: 'claude-cli' },
  { name: 'project', description: 'Manage Claude Code project state', source: 'claude-cli' },
  { name: 'memory', description: 'Show project Claude memory loaded by this app', source: 'app' },
  { name: 'init', description: 'Initialize CLAUDE.md for this project', source: 'app' },
  { name: 'compact', description: 'Interactive-only: compact Claude Code context', source: 'interactive-only' },
  { name: 'config', description: 'Interactive-only: open Claude Code configuration', source: 'interactive-only' },
  { name: 'cost', description: 'Interactive-only: show Claude Code session cost', source: 'interactive-only' },
  { name: 'model', description: 'Interactive-only: change Claude Code model', source: 'interactive-only' },
  { name: 'permissions', description: 'Interactive-only: edit Claude Code permissions', source: 'interactive-only' },
  { name: 'ultrareview', description: 'Run cloud-hosted multi-agent code review', source: 'claude-cli' },
  { name: 'upgrade', description: 'Check for updates and install if available', source: 'claude-cli' },
  { name: 'help', description: 'Show command usage inside this app', source: 'app' },
  { name: 'superpower', description: 'Run /superpower if installed as a Claude command or skill', source: 'pass-through' },
];

const COMMAND_DIRS = [
  '.claude/commands',
  '.codex/commands',
  '.agents/commands',
  'commands',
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
    if (!stat.isFile() || stat.size > 128 * 1024) return '';
    return fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    return '';
  }
}

function stripMarkdown(text) {
  return String(text || '')
    .replace(/^[-*>#\s]+/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
}

function parseDescription(content) {
  const frontmatter = content.match(/^---\s*[\s\S]*?\bdescription:\s*["']?(.+?)["']?\s*[\r\n][\s\S]*?---/);
  if (frontmatter) return stripMarkdown(frontmatter[1]);

  const paragraph = content
    .replace(/^---[\s\S]*?---/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('#') && !line.startsWith('```'));

  return paragraph ? stripMarkdown(paragraph).slice(0, 150) : 'Project Claude command';
}

function walk(dir, results = [], depth = 0) {
  if (depth > 4 || results.length >= 80) return results;

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return results;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(fullPath, results, depth + 1);
    else if (entry.isFile() && entry.name.endsWith('.md')) results.push(fullPath);
  }

  return results;
}

function discoverClaudeCommands(projectPath) {
  const commands = new Map(BUILT_IN_COMMANDS.map((command) => [command.name, command]));

  for (const dir of COMMAND_DIRS) {
    const commandDir = path.join(projectPath, dir);
    if (!exists(commandDir)) continue;

    for (const filePath of walk(commandDir)) {
      const relativePath = path.relative(projectPath, filePath).split(path.sep).join('/');
      const name = path.basename(filePath, '.md');
      const content = safeRead(filePath);
      commands.set(name, {
        name,
        description: parseDescription(content),
        path: relativePath,
        source: 'project-command',
      });
    }
  }

  const resources = scanProjectResources(projectPath);
  if (resources.success) {
    for (const skill of resources.skills) {
      const commandName = skill.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      if (commandName && !commands.has(commandName)) {
        commands.set(commandName, {
          name: commandName,
          description: skill.description,
          path: skill.path,
          source: 'project-skill',
        });
      }
    }
  }

  return {
    success: true,
    commands: [...commands.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

module.exports = { discoverClaudeCommands };
