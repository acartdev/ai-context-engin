/**
 * Claude Code CLI Client
 * Runs `claude --dangerously-skip-permissions -p "<prompt>"` as a subprocess.
 * No API key needed — uses Claude Code's existing auth session.
 */

const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const os = require('os');
const fs = require('fs');
const path = require('path');

const execFileAsync = promisify(execFile);

function toNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function normalizeClaudeUsage(result) {
  if (!result || typeof result !== 'object') return null;

  const usage = result.usage || result.message?.usage || {};
  const inputTokens = toNumber(usage.input_tokens ?? usage.inputTokens);
  const outputTokens = toNumber(usage.output_tokens ?? usage.outputTokens);
  const cacheCreationInputTokens = toNumber(
    usage.cache_creation_input_tokens ?? usage.cacheCreationInputTokens
  );
  const cacheReadInputTokens = toNumber(
    usage.cache_read_input_tokens ?? usage.cacheReadInputTokens
  );
  const totalCostUsd = toNumber(result.total_cost_usd ?? result.totalCostUsd);
  const durationMs = toNumber(result.duration_ms ?? result.durationMs);
  const durationApiMs = toNumber(result.duration_api_ms ?? result.durationApiMs);
  const numTurns = toNumber(result.num_turns ?? result.numTurns);
  const totalTokens =
    inputTokens + outputTokens + cacheCreationInputTokens + cacheReadInputTokens;

  if (
    totalTokens === 0 &&
    totalCostUsd === 0 &&
    durationMs === 0 &&
    durationApiMs === 0 &&
    numTurns === 0
  ) {
    return null;
  }

  const metrics = {
    inputTokens,
    outputTokens,
    cacheCreationInputTokens,
    cacheReadInputTokens,
    totalTokens,
    totalCostUsd,
    durationMs,
    durationApiMs,
    numTurns,
    calls: 1,
  };

  const sessionId = result.session_id || result.sessionId;
  if (typeof sessionId === 'string' && sessionId) metrics.sessionId = sessionId;

  return metrics;
}

function extractJsonResultText(result) {
  if (typeof result?.result === 'string') return result.result;

  const content = result?.message?.content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  if (typeof content === 'string') return content;
  return '';
}

function parseClaudeJsonOutput(stdout) {
  const raw = String(stdout || '').trim();
  if (!raw) return { output: '', usage: null, raw: '' };

  try {
    const parsed = JSON.parse(raw);
    const output = extractJsonResultText(parsed).trim();
    return {
      output: output || raw,
      usage: normalizeClaudeUsage(parsed),
      raw,
    };
  } catch (_) {
    return { output: raw, usage: null, raw };
  }
}

/**
 * Detect where the `claude` binary lives.
 * Claude Code installs globally via npm, so it's usually in PATH.
 */
function findClaudeBin() {
  // Honour explicit override
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;

  // Common locations
  const candidates = [
    'claude',                                   // already in PATH
    path.join(os.homedir(), '.npm-global', 'bin', 'claude'),
    '/usr/local/bin/claude',
    '/opt/homebrew/bin/claude',
  ];
  return candidates[0]; // execFile will throw if not found
}

/**
 * Call Claude Code CLI synchronously, capturing stdout.
 *
 * @param {string} systemPrompt  – injected as a system-role instruction
 * @param {string} userMessage   – the actual task / context
 * @param {number} _maxTokens    – ignored (CLI controls tokens); kept for API compat
 * @param {object} opts
 * @param {string} [opts.cwd]    – working directory for the claude process
 * @returns {Promise<string>}    – stdout text from Claude
 */
async function callClaudeResult(systemPrompt, userMessage, _maxTokens = 1000, opts = {}) {
  const claudeBin = findClaudeBin();

  // Combine system + user into a single prompt string.
  // Claude Code -p accepts a single prompt; we prepend the system instruction.
  const fullPrompt = `${systemPrompt}\n\n---\n\n${userMessage}`;

  // Write prompt to a temp file to avoid shell-quoting nightmares
  const tmpFile = path.join(os.tmpdir(), `gd-prompt-${Date.now()}.txt`);
  fs.writeFileSync(tmpFile, fullPrompt, 'utf8');

  try {
    const { stdout, stderr } = await execFileAsync(
      claudeBin,
      [
        '--dangerously-skip-permissions',
        '--output-format', 'json',
        '-p', fullPrompt,          // -p = print mode (non-interactive, returns output)
      ],
      {
        cwd: opts.cwd || process.cwd(),
        maxBuffer: 8 * 1024 * 1024,  // 8 MB
        timeout: 120_000,             // 2 min max
        env: { ...process.env },
      }
    );

    if (stderr && !stdout) {
      throw new Error(`Claude CLI stderr: ${stderr.trim()}`);
    }

    const result = parseClaudeJsonOutput(stdout);
    if (result.usage && opts.onUsage) opts.onUsage(result.usage);
    return result;
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }
}

async function callClaude(systemPrompt, userMessage, _maxTokens = 1000, opts = {}) {
  const result = await callClaudeResult(systemPrompt, userMessage, _maxTokens, opts);
  return result.output;
}

/**
 * Streaming version — spawns claude and emits chunks via onChunk callback.
 * Useful for the executor's live log panel.
 *
 * @param {string} systemPrompt
 * @param {string} userMessage
 * @param {function} onChunk  – called with each stdout chunk (string)
 * @param {object} opts
 * @param {string} [opts.cwd]
 * @returns {Promise<string>} – full accumulated output
 */
function callClaudeStreaming(systemPrompt, userMessage, onChunk, opts = {}) {
  return new Promise((resolve, reject) => {
    const claudeBin = findClaudeBin();
    const fullPrompt = `${systemPrompt}\n\n---\n\n${userMessage}`;

    const child = spawn(
      claudeBin,
      ['--dangerously-skip-permissions', '-p', fullPrompt],
      {
        cwd: opts.cwd || process.cwd(),
        env: { ...process.env },
      }
    );

    let output = '';
    let errorOutput = '';

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      output += text;
      if (onChunk) onChunk(text);
    });

    child.stderr.on('data', (chunk) => {
      errorOutput += chunk.toString();
    });

    child.on('close', (code) => {
      if (code !== 0 && !output) {
        reject(new Error(`Claude CLI exited ${code}: ${errorOutput.trim()}`));
      } else {
        resolve(output.trim());
      }
    });

    child.on('error', (err) => {
      if (err.code === 'ENOENT') {
        reject(new Error(
          'claude CLI not found. Install it with: npm install -g @anthropic-ai/claude-code\n' +
          'Or set CLAUDE_BIN env var to the full path.'
        ));
      } else {
        reject(err);
      }
    });
  });
}

module.exports = {
  callClaude,
  callClaudeResult,
  callClaudeStreaming,
  findClaudeBin,
  parseClaudeJsonOutput,
};
