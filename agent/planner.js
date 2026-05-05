const { callClaudeResult } = require('./claude-client');

function parseSteps(output) {
  const jsonMatch = output.match(/\[[\s\S]*\]/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch (_) {
      // Fall back to line parsing below.
    }
  }

  return output
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').trim())
    .filter((line) => line.length > 0 && !/^```/.test(line))
    .slice(0, 8);
}

async function planTask(prompt, contextPayload, memory = '', projectPath = process.cwd()) {
  const systemPrompt = [
    'You are planning a safe, token-efficient, diff-first code change.',
    'Use project guidance, AGENTS, skills, and relevant snippets as higher priority context.',
    'Prefer the smallest coherent implementation path. Avoid broad refactors unless required.',
    'Return only a JSON array of 1 to 8 concise implementation steps.',
    'Do not include markdown fences or explanatory prose.',
  ].join('\n');

  const userMessage = [
    memory ? `Project guidance:\n${memory}` : 'Project guidance: none',
    contextPayload ? `Relevant code snippets:\n${contextPayload}` : 'Relevant code snippets: none found',
    `User request:\n${prompt}`,
  ].join('\n\n');

  const result = await callClaudeResult(systemPrompt, userMessage, 1000, { cwd: projectPath });
  const steps = parseSteps(result.output);

  return { success: true, steps, raw: result.output, usage: result.usage };
}

module.exports = { planTask };
