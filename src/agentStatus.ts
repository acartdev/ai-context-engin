export function agentIdForStepName(stepName: string): string | null {
  if (stepName === 'memory') return 'memory';
  if (stepName === 'claude_command') return 'claude';
  if (stepName === 'resources') return 'context';
  if (stepName === 'discover') return 'discover';
  if (stepName === 'context') return 'context';
  if (stepName === 'plan') return 'planner';
  if (stepName.startsWith('implement_')) return 'implementer';
  if (stepName.startsWith('apply_') || stepName === 'commit' || stepName.startsWith('git_')) return 'git';
  if (stepName === 'safety' || stepName.startsWith('validate')) return 'safety';
  if (stepName === 'fix' || stepName.startsWith('fix_')) return 'fixer';
  return null;
}

export function activeAgentIds(steps: Array<{ name: string; status: string }>) {
  return steps
    .filter((step) => step.status === 'running')
    .map((step) => agentIdForStepName(step.name))
    .filter((agentId): agentId is string => Boolean(agentId));
}
