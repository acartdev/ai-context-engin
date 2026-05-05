const { execFile } = require('child_process');
const { findClaudeBin, parseClaudeJsonOutput } = require('./claude-client');
const { loadMemory } = require('./memory');
const {
  formatSessionList,
  isClaudeSessionId,
  listClaudeSessions,
  resolveSessionId,
} = require('../utils/claude-sessions');

const CLI_COMMANDS = {
  agents: (rest) => ['agents', ...splitArgs(rest)],
  auth: (rest) => ['auth', ...splitArgs(rest)],
  'auto-mode': (rest) => ['auto-mode', ...splitArgs(rest)],
  doctor: (rest) => ['doctor', ...splitArgs(rest)],
  install: (rest) => ['install', ...splitArgs(rest)],
  login: (rest) => ['auth', 'login', ...splitArgs(rest)],
  logout: (rest) => ['auth', 'logout', ...splitArgs(rest)],
  mcp: (rest) => ['mcp', ...splitArgs(rest)],
  plugin: (rest) => ['plugin', ...splitArgs(rest)],
  plugins: (rest) => ['plugin', ...splitArgs(rest)],
  project: (rest) => ['project', ...splitArgs(rest)],
  'setup-token': (rest) => ['setup-token', ...splitArgs(rest)],
  status: (rest) => ['auth', 'status', ...(rest.trim() ? splitArgs(rest) : ['--text'])],
  ultrareview: (rest) => ['ultrareview', ...splitArgs(rest)],
  update: (rest) => ['update', ...splitArgs(rest)],
  upgrade: (rest) => ['upgrade', ...splitArgs(rest)],
};

const INTERACTIVE_ONLY_COMMANDS = {
  compact:
    'Claude Code /compact rewrites the active interactive transcript. This app runs Claude through non-interactive `claude -p`, so use /clear to start fresh or /resume <session-id> <prompt> to continue a saved session.',
  config:
    'Claude Code /config opens an interactive settings UI. Use `claude config` in a terminal if your Claude Code version supports it, or edit Claude settings directly.',
  cost:
    'Use the app usage panel for current run cost and token totals. /cost is an interactive Claude Code display command.',
  model:
    'Claude Code /model changes the interactive session model. In this app, start a fresh run from the selected Claude CLI defaults, or configure the model in Claude Code settings.',
  permissions:
    'Claude Code /permissions opens an interactive permission editor. This app runs with the configured CLI permission mode and cannot show that editor inside non-interactive output.',
  'terminal-setup':
    'Claude Code /terminal-setup modifies the interactive shell integration. Run it inside Claude Code CLI in a terminal.',
  vim:
    'Claude Code /vim toggles the interactive editor mode. It has no effect in this app textarea.',
};

const INIT_PROMPT = [
  'Initialize this repository for Claude Code.',
  'Inspect the project conventions and create or update CLAUDE.md with concise guidance for future Claude Code sessions.',
  'Keep the file focused on commands, architecture, tests, and repository-specific workflow.',
].join(' ');

function splitArgs(input) {
  const args = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match;

  while ((match = pattern.exec(input || ''))) {
    args.push(match[1] ?? match[2] ?? match[3]);
  }

  return args;
}

function parseSlashCommand(commandText) {
  const trimmed = String(commandText || '').trim();
  const match = trimmed.match(/^\/([a-zA-Z0-9:_-]+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;

  return {
    name: match[1].toLowerCase(),
    rest: match[2] || '',
    raw: trimmed,
  };
}

function runClaude(args, projectPath) {
  return new Promise((resolve) => {
    const usesPrintMode = args.includes('-p') || args.includes('--print');
    const outputArgs =
      usesPrintMode && !args.includes('--output-format')
        ? ['--output-format', 'json', ...args]
        : args;

    execFile(
      findClaudeBin(),
      outputArgs,
      {
        cwd: projectPath,
        env: { ...process.env },
        maxBuffer: 12 * 1024 * 1024,
        timeout: 180_000,
      },
      (error, stdout, stderr) => {
        const parsed = usesPrintMode ? parseClaudeJsonOutput(stdout) : null;

        if (error) {
          resolve({
            success: false,
            output: parsed?.output || stdout.trim(),
            error: stderr.trim() || error.message,
            args: outputArgs,
            usage: parsed?.usage || null,
          });
          return;
        }

        resolve({
          success: true,
          output: parsed?.output || stdout.trim() || stderr.trim(),
          args: outputArgs,
          usage: parsed?.usage || null,
        });
      }
    );
  });
}

function runClaudePrint(projectPath, prompt, sessionId = '') {
  const args = ['--dangerously-skip-permissions'];
  if (isClaudeSessionId(sessionId)) args.push('--resume', sessionId);
  args.push('-p', prompt);
  return runClaude(args, projectPath);
}

function isUnavailableInPrintMode(result) {
  const text = `${result?.error || ''}\n${result?.output || ''}`;
  return /is(?:n't| not) available in this environment/i.test(text);
}

function environmentHelp(commandName) {
  return [
    `/${commandName} is an interactive Claude Code slash command and is not available through this app's non-interactive runner.`,
    '',
    'This app runs Claude through `claude -p` so output can be captured in the UI.',
    'Commands with CLI equivalents are mapped automatically, for example /mcp -> claude mcp and /status -> claude auth status --text.',
    'For interactive-only commands, run Claude Code in a terminal or use the app-local alternatives such as /clear, /new, /resume, and /continue.',
  ].join('\n');
}

async function runClaudePrintWithHint(projectPath, parsed, activeSessionId) {
  const result = await runClaudePrint(projectPath, parsed.raw, activeSessionId);
  if (!isUnavailableInPrintMode(result)) return result;

  return {
    ...result,
    success: false,
    error: `/${parsed.name} is not available in this app environment.`,
    output: environmentHelp(parsed.name),
  };
}

async function runClaudeCommand(projectPath, commandText, activeSessionId = '') {
  const parsed = parseSlashCommand(commandText);
  if (!parsed) {
    return { success: false, error: 'Expected a slash command such as /resume or /doctor' };
  }

  if (parsed.name === 'help') {
    return {
      success: true,
      output: [
        'Claude commands are available from / suggestions.',
        'Use /resume or /resume list to list saved sessions for this project.',
        'Use /resume <session-id> <prompt>, /resume latest <prompt>, or /continue <prompt> for non-interactive session commands.',
        'Use /new <prompt> to start a fresh Claude session.',
        'Use /clear to clear the current app run and forget the active Claude session.',
        'CLI-backed commands such as /status, /mcp, /plugin, /agents, /doctor, and /upgrade are mapped to claude subcommands.',
        'Interactive-only commands return an app explanation instead of the raw "not available in this environment" error.',
        'Project commands and skills are passed through to Claude Code with -p when no safer app mapping exists.',
      ].join('\n'),
      args: [],
    };
  }

  if (parsed.name === 'clear') {
    return {
      success: true,
      output: 'Claude context cleared. The next Claude command will start fresh unless you use /resume or /continue.',
      args: [],
      localAction: 'clear',
    };
  }

  if (parsed.name === 'new') {
    const newPrompt = parsed.rest.trim();
    if (!newPrompt) {
      return {
        success: true,
        output: 'New Claude context ready. Use /new <prompt> to create a fresh saved Claude session.',
        args: [],
        localAction: 'new-session',
      };
    }

    return runClaudePrint(projectPath, newPrompt);
  }

  if (parsed.name === 'init') {
    return runClaudePrint(projectPath, parsed.rest.trim() || INIT_PROMPT, activeSessionId);
  }

  if (parsed.name === 'memory') {
    const memory = await loadMemory(projectPath);
    return {
      success: true,
      output: memory || 'No .claude/config.md memory found for this project.',
      args: [],
    };
  }

  if (parsed.name === 'resume') {
    const [sessionToken, ...promptParts] = splitArgs(parsed.rest);
    const normalizedToken = String(sessionToken || '').toLowerCase();

    if (!sessionToken || normalizedToken === 'list' || normalizedToken === 'ls') {
      const query = normalizedToken === 'list' || normalizedToken === 'ls' ? promptParts.join(' ') : '';
      const sessions = listClaudeSessions(projectPath, { query });
      return {
        success: true,
        output: formatSessionList(sessions, projectPath, query),
        args: [],
      };
    }

    let sessionId = sessionToken;
    if (normalizedToken === 'latest') {
      const [latestSession] = listClaudeSessions(projectPath, { limit: 1 });
      if (!latestSession) {
        return { success: false, error: 'No saved Claude sessions found for this project.' };
      }
      sessionId = latestSession.sessionId;
    } else {
      const resolved = resolveSessionId(projectPath, sessionToken);
      if (!resolved.sessionId) {
        if (resolved.matches.length > 1) {
          return {
            success: false,
            error: `Session id prefix "${sessionToken}" is ambiguous. Use a longer prefix or the full session id.`,
            output: formatSessionList(resolved.matches, projectPath, sessionToken),
            args: [],
          };
        }

        const query = [sessionToken, ...promptParts].join(' ');
        const sessions = listClaudeSessions(projectPath, { query });
        return {
          success: true,
          output: formatSessionList(sessions, projectPath, query),
          args: [],
        };
      }
      sessionId = resolved.sessionId;
    }

    const resumePrompt = promptParts.join(' ') || 'Summarize the resumed session and the next useful action.';
    return runClaude(['--dangerously-skip-permissions', '--resume', sessionId, '-p', resumePrompt], projectPath);
  }

  if (parsed.name === 'continue') {
    const continuePrompt = parsed.rest.trim() || 'Summarize the latest session and the next useful action.';
    if (isClaudeSessionId(activeSessionId)) {
      return runClaudePrint(projectPath, continuePrompt, activeSessionId);
    }
    return runClaude(['--dangerously-skip-permissions', '--continue', '-p', continuePrompt], projectPath);
  }

  if (CLI_COMMANDS[parsed.name]) {
    const result = await runClaude(CLI_COMMANDS[parsed.name](parsed.rest), projectPath);
    if (parsed.name === 'status' && isClaudeSessionId(activeSessionId)) {
      return {
        ...result,
        output: `${result.output || ''}\n\nActive app Claude session: ${activeSessionId}`.trim(),
      };
    }
    return result;
  }

  if (INTERACTIVE_ONLY_COMMANDS[parsed.name]) {
    return {
      success: false,
      error: `/${parsed.name} is interactive-only in this app environment.`,
      output: INTERACTIVE_ONLY_COMMANDS[parsed.name],
      args: [],
    };
  }

  return runClaudePrintWithHint(projectPath, parsed, activeSessionId);
}

module.exports = { parseSlashCommand, runClaudeCommand };
