const { buildContextPayloadWithStats, estimateTokens, truncateToTokens } = require('./context-engine');
const { discoverContext } = require('./discover');
const { loadMemory } = require('./memory');
const { buildProjectResourceContext } = require('../utils/project-resources');

function metricDetail(stats) {
  return [
    `${stats.filesIncluded}/${stats.filesScanned} files`,
    `~${stats.totalTokens} ctx tokens`,
    `saved ~${stats.savedTokens} tokens`,
  ].join(', ');
}

async function buildOptimizedPromptContext(projectPath, prompt, opts = {}) {
  const {
    codeBudget = 3200,
    memoryBudget = 700,
    resourceBudget = 1200,
    onStep,
  } = opts;

  const emitStep = (name, status, detail) => {
    if (onStep) onStep(name, status, detail);
  };

  emitStep('memory', 'running');
  const rawMemory = await loadMemory(projectPath);
  const memoryContent = truncateToTokens(rawMemory, memoryBudget);
  const memoryPayload = memoryContent
    ? `### Project Memory (.claude/config.md)\n${memoryContent}`
    : '';
  const memoryTokens = estimateTokens(memoryPayload);
  emitStep('memory', 'done', memoryPayload ? `~${memoryTokens} tokens` : 'No .claude/config.md');

  emitStep('resources', 'running');
  const resourceContext = buildProjectResourceContext(projectPath, prompt, resourceBudget);
  emitStep(
    'resources',
    'done',
    `${resourceContext.stats.includedAgents}/${resourceContext.stats.availableAgents} agents, ` +
      `${resourceContext.stats.includedSkills}/${resourceContext.stats.availableSkills} skills`
  );

  emitStep('discover', 'running');
  const discovery = await discoverContext(projectPath, prompt);
  emitStep(
    'discover',
    'done',
    `${discovery.totalMatched || 0} matches from ${discovery.totalScanned || 0} files`
  );

  emitStep('context', 'running');
  const codeContext = buildContextPayloadWithStats(discovery, codeBudget);
  const totalTokens = memoryTokens + resourceContext.stats.usedTokens + codeContext.stats.usedTokens;
  const savedTokens = Math.max(0, (discovery.estimatedFullTokens || 0) - totalTokens);
  const stats = {
    memoryTokens,
    resourceTokens: resourceContext.stats.usedTokens,
    codeTokens: codeContext.stats.usedTokens,
    totalTokens,
    savedTokens,
    filesIncluded: codeContext.stats.includedFiles,
    filesMatched: discovery.totalMatched || 0,
    filesScanned: discovery.totalScanned || 0,
    agentsIncluded: resourceContext.stats.includedAgents,
    skillsIncluded: resourceContext.stats.includedSkills,
    contextBudget: memoryBudget + resourceBudget + codeBudget,
    includedPaths: codeContext.stats.includedPaths,
    resourcePaths: resourceContext.stats.includedPaths,
  };
  emitStep('context', 'done', metricDetail(stats));

  const guidancePayload = [memoryPayload, resourceContext.payload]
    .filter(Boolean)
    .join('\n\n');

  return {
    guidancePayload,
    codePayload: codeContext.payload,
    discovery,
    stats,
  };
}

module.exports = { buildOptimizedPromptContext, metricDetail };
