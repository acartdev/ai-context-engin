const { callClaudeResult } = require('./claude-client');
const { extractDiff } = require('./implementer');

async function fixError(errorLog, lastDiff, contextPayload = '', projectPath = process.cwd()) {
  const systemPrompt = [
    'You fix failed patches or build errors.',
    'Return only a git-apply compatible unified diff.',
    'Keep the change as small as possible.',
  ].join('\n');

  const userMessage = [
    `Error log:\n${errorLog}`,
    lastDiff ? `Previous diff:\n${lastDiff}` : '',
    contextPayload ? `Relevant context:\n${contextPayload}` : '',
  ].filter(Boolean).join('\n\n');

  const result = await callClaudeResult(systemPrompt, userMessage, 4000, { cwd: projectPath });

  return { success: true, diff: extractDiff(result.output), raw: result.output, usage: result.usage };
}

module.exports = { fixError };
