function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}

function truncateToTokens(text, tokenBudget) {
  if (!text || estimateTokens(text) <= tokenBudget) return text || '';
  const maxChars = Math.max(0, tokenBudget * 4);
  return `${String(text).slice(0, maxChars).trim()}\n... omitted to fit token budget ...`;
}

function buildContextPayloadWithStats(discovery, tokenBudget = 3000) {
  if (!discovery || !Array.isArray(discovery.files)) {
    return {
      payload: '',
      stats: {
        tokenBudget,
        usedTokens: 0,
        includedFiles: 0,
        omittedFiles: 0,
        scannedFiles: 0,
        includedPaths: [],
      },
    };
  }

  const chunks = [];
  let approxTokens = 0;
  const includedPaths = [];

  for (const file of discovery.files) {
    const header = `### ${file.relativePath} (score: ${file.score}, lines: ${file.fullLength})`;
    const body = `${header}\n\`\`\`\n${file.snippet}\n\`\`\``;
    const bodyTokens = estimateTokens(body);

    if (approxTokens + bodyTokens > tokenBudget && chunks.length > 0) break;

    chunks.push(body);
    includedPaths.push(file.relativePath);
    approxTokens += bodyTokens;
  }

  return {
    payload: chunks.join('\n\n'),
    stats: {
      tokenBudget,
      usedTokens: approxTokens,
      includedFiles: chunks.length,
      omittedFiles: Math.max(0, discovery.files.length - chunks.length),
      scannedFiles: discovery.totalScanned || 0,
      candidateFiles: discovery.files.length,
      includedPaths,
    },
  };
}

function buildContextPayload(discovery, tokenBudget = 3000) {
  return buildContextPayloadWithStats(discovery, tokenBudget).payload;
}

function summarizeContext(discovery) {
  if (!discovery || !Array.isArray(discovery.files)) return 'No files scanned';

  const files = discovery.files
    .slice(0, 5)
    .map((file) => file.relativePath)
    .join(', ');

  const tokenHint = discovery.estimatedFullTokens
    ? `, ~${discovery.estimatedFullTokens} full tokens avoided`
    : '';

  return `${discovery.files.length} matches from ${discovery.totalScanned || 0} files${tokenHint}${
    files ? `: ${files}` : ''
  }`;
}

module.exports = {
  buildContextPayload,
  buildContextPayloadWithStats,
  estimateTokens,
  summarizeContext,
  truncateToTokens,
};
