const { callClaudeResult } = require('./claude-client');

function extractDiff(output) {
  const fenced = output.match(/```(?:diff|patch)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : output.trim();
  const diffStart = candidate.search(/^(diff --git|---\s|\*\*\* Begin Patch)/m);

  if (diffStart === -1) return candidate;
  return candidate.slice(diffStart).trim();
}

async function implementStep(step, contextPayload, memory = '', fullPlan = [], projectPath = process.cwd()) {
  const systemPrompt = [
    'You generate minimal unified diffs for an existing project.',
    'Follow project guidance, AGENTS, and skills when they are provided.',
    'Use the relevant snippets to make targeted changes and avoid unrelated churn.',
    'Return only a git-apply compatible unified diff.',
    'Do not explain the patch. Do not rewrite whole files unless necessary.',
  ].join('\n');

  const userMessage = [
    memory ? `Project guidance:\n${memory}` : 'Project guidance: none',
    fullPlan && fullPlan.length ? `Full plan:\n${fullPlan.map((item, index) => `${index + 1}. ${item}`).join('\n')}` : '',
    contextPayload ? `Relevant code snippets:\n${contextPayload}` : 'Relevant code snippets: none found',
    `Implement this step:\n${step}`,
  ].filter(Boolean).join('\n\n');

  const result = await callClaudeResult(systemPrompt, userMessage, 4000, { cwd: projectPath });
  const diff = extractDiff(result.output);

  return { success: true, step, diff, raw: result.output, usage: result.usage };
}

module.exports = { implementStep, extractDiff };
