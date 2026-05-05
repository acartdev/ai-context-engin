import {
  Activity,
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock3,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { AgentStep, useStore } from '../store';
import { agentIdForStepName } from '../src/agentStatus';

function labelForStep(name: string) {
  if (name === 'memory') return 'Memory';
  if (name === 'resources') return 'Agents & Skills';
  if (name === 'discover') return 'Discover';
  if (name === 'context') return 'Context';
  if (name === 'plan') return 'Plan';
  if (name === 'commit' || name === 'git_commit') return 'Commit';
  if (name.startsWith('implement_')) return `Implement ${name.split('_')[1] || ''}`.trim();
  if (name.startsWith('apply_') || name.startsWith('git_apply_')) {
    const parts = name.split('_');
    return `Apply ${parts[parts.length - 1] || ''}`.trim();
  }
  if (name.startsWith('fix_') || name === 'fix') return 'Fix';
  return name.replace(/_/g, ' ');
}

function agentLabel(name: string) {
  const agentId = agentIdForStepName(name);
  if (!agentId) return 'agent';
  if (agentId === 'claude') return 'claude cli';
  if (agentId === 'git') return 'git ops';
  return agentId;
}

function StatusIcon({ status }: { status: AgentStep['status'] }) {
  if (status === 'done') return <CheckCircle2 size={16} className="text-green-400" />;
  if (status === 'error') return <AlertCircle size={16} className="text-red-400" />;
  return <Loader2 size={16} className="animate-spin text-accent" />;
}

function statusClass(status: AgentStep['status']) {
  if (status === 'done') return 'border-green-500/40 bg-green-950/25';
  if (status === 'error') return 'border-red-500/40 bg-red-950/25';
  return 'border-accent/50 bg-accent/10 shadow-[0_0_24px_rgba(239,68,68,0.12)]';
}

function currentStep(steps: AgentStep[]) {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    if (steps[index].status === 'running') return steps[index];
  }

  return steps.length > 0 ? steps[steps.length - 1] : undefined;
}

function formatTokens(value: number) {
  const rounded = Math.round(value);
  if (rounded >= 1_000_000) return `${(rounded / 1_000_000).toFixed(1)}m`;
  if (rounded >= 1_000) return `${(rounded / 1_000).toFixed(1)}k`;
  return String(rounded);
}

function formatCost(value: number) {
  if (value <= 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function formatDuration(value: number) {
  if (value <= 0) return '0ms';
  if (value < 1000) return `${Math.round(value)}ms`;
  return `${(value / 1000).toFixed(1)}s`;
}

export default function LogsPanel() {
  const steps = useStore((state) => state.steps);
  const isRunning = useStore((state) => state.isRunning);
  const contextMetrics = useStore((state) => state.contextMetrics);
  const claudeUsage = useStore((state) => state.claudeUsage);

  const total = steps.length;
  const done = steps.filter((step) => step.status === 'done').length;
  const failed = steps.filter((step) => step.status === 'error').length;
  const running = steps.filter((step) => step.status === 'running').length;
  const completed = done + failed;
  const progress = total === 0 ? 0 : Math.round((completed / total) * 100);
  const visibleProgress = isRunning && total > 0 ? Math.max(progress, 8) : progress;
  const activeStep = currentStep(steps);
  const statusText =
    total === 0
      ? 'Idle'
      : failed > 0
        ? 'Needs attention'
        : isRunning || running > 0
          ? 'Working'
          : 'Ready for review';

  return (
    <section className="flex h-full flex-col overflow-hidden bg-surface-1">
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(260px,360px)_1fr] max-lg:grid-cols-1">
        <div className="flex flex-col justify-between overflow-y-auto border-r border-border px-5 py-4 max-lg:border-b max-lg:border-r-0">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-accent/40 bg-accent/10 p-1.5 text-accent">
                  <Sparkles size={16} />
                </span>
                <div>
                  <div className="text-sm font-semibold text-white">AI Progress</div>
                  <div className="text-xs text-muted">{statusText}</div>
                </div>
              </div>
              <div className="rounded-md border border-border bg-surface-2 px-2 py-1 font-mono text-xs text-accent">
                {visibleProgress}%
              </div>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-surface-3">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent to-accent-strong transition-all duration-500"
                style={{ width: `${visibleProgress}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                <div className="text-lg font-semibold text-white">{done}</div>
                <div className="text-[11px] uppercase tracking-wide text-muted">Done</div>
              </div>
              <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                <div className="text-lg font-semibold text-white">{running}</div>
                <div className="text-[11px] uppercase tracking-wide text-muted">Running</div>
              </div>
              <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                <div className="text-lg font-semibold text-white">{failed}</div>
                <div className="text-[11px] uppercase tracking-wide text-muted">Errors</div>
              </div>
            </div>

            {contextMetrics ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                  <div className="font-mono text-sm font-semibold text-accent">
                    ~{contextMetrics.totalTokens}
                  </div>
                  <div className="text-[11px] uppercase tracking-wide text-muted">Ctx tokens</div>
                </div>
                <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                  <div className="font-mono text-sm font-semibold text-green-300">
                    ~{contextMetrics.savedTokens}
                  </div>
                  <div className="text-[11px] uppercase tracking-wide text-muted">Saved</div>
                </div>
                <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                  <div className="font-mono text-sm font-semibold text-white">
                    {contextMetrics.filesIncluded}/{contextMetrics.filesScanned}
                  </div>
                  <div className="text-[11px] uppercase tracking-wide text-muted">Files</div>
                </div>
                <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                  <div className="font-mono text-sm font-semibold text-white">
                    {contextMetrics.agentsIncluded}/{contextMetrics.skillsIncluded}
                  </div>
                  <div className="text-[11px] uppercase tracking-wide text-muted">Agent/skill</div>
                </div>
              </div>
            ) : null}

            {claudeUsage ? (
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <span>Claude usage</span>
                  <span className="font-mono text-accent">{claudeUsage.calls} calls</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                    <div className="font-mono text-sm font-semibold text-accent">
                      {formatCost(claudeUsage.totalCostUsd)}
                    </div>
                    <div className="text-[11px] uppercase tracking-wide text-muted">Cost</div>
                  </div>
                  <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                    <div className="font-mono text-sm font-semibold text-white">
                      {formatTokens(claudeUsage.totalTokens)}
                    </div>
                    <div className="text-[11px] uppercase tracking-wide text-muted">Tokens</div>
                  </div>
                  <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                    <div className="font-mono text-sm font-semibold text-white">
                      {formatTokens(
                        claudeUsage.inputTokens +
                          claudeUsage.cacheCreationInputTokens +
                          claudeUsage.cacheReadInputTokens
                      )}
                    </div>
                    <div className="text-[11px] uppercase tracking-wide text-muted">In/cache</div>
                  </div>
                  <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                    <div className="font-mono text-sm font-semibold text-white">
                      {formatTokens(claudeUsage.outputTokens)}
                    </div>
                    <div className="text-[11px] uppercase tracking-wide text-muted">Out</div>
                  </div>
                  {claudeUsage.durationApiMs > 0 ? (
                    <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                      <div className="font-mono text-sm font-semibold text-white">
                        {formatDuration(claudeUsage.durationApiMs)}
                      </div>
                      <div className="text-[11px] uppercase tracking-wide text-muted">API time</div>
                    </div>
                  ) : null}
                  {claudeUsage.numTurns > 0 ? (
                    <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                      <div className="font-mono text-sm font-semibold text-white">
                        {claudeUsage.numTurns}
                      </div>
                      <div className="text-[11px] uppercase tracking-wide text-muted">Turns</div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-4 rounded-md border border-border bg-surface-2 px-3 py-2">
            <div className="mb-1 flex items-center gap-2 text-xs text-muted">
              {activeStep?.status === 'running' ? (
                <Activity size={14} className="text-accent" />
              ) : (
                <Clock3 size={14} />
              )}
              Current step
            </div>
            <div className="truncate text-sm font-medium text-white">
              {activeStep ? labelForStep(activeStep.name) : 'No activity yet'}
            </div>
            <div className="mt-1 truncate text-xs text-muted">
              {activeStep?.detail || (activeStep ? agentLabel(activeStep.name) : 'Waiting for a run')}
            </div>
          </div>
        </div>

        <div className="min-w-0 overflow-auto px-5 py-4">
          {steps.length === 0 ? (
            <div className="flex h-full min-h-32 items-center justify-center rounded-md border border-dashed border-border bg-surface-2/50 text-sm text-muted">
              AI activity will appear here when a run starts.
            </div>
          ) : (
            <div className="flex min-w-max items-stretch gap-3 pb-1">
              {steps.map((step, index) => (
                <div
                  key={`${step.name}-${index}`}
                  className={`relative flex w-56 flex-shrink-0 flex-col justify-between rounded-md border px-3 py-3 ${statusClass(step.status)}`}
                >
                  {index < steps.length - 1 ? (
                    <div className="absolute left-full top-1/2 h-px w-3 bg-border" />
                  ) : null}

                  <div>
                    <div className="mb-2 flex items-center gap-2">
                      <StatusIcon status={step.status} />
                      <div className="min-w-0 flex-1 truncate text-sm font-medium text-white">
                        {labelForStep(step.name)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted">
                      <Bot size={13} />
                      <span className="truncate">{agentLabel(step.name)}</span>
                    </div>
                  </div>

                  {step.detail ? (
                    <div className="mt-3 line-clamp-2 text-xs leading-4 text-muted">{step.detail}</div>
                  ) : (
                    <div className="mt-3 text-xs text-muted">{step.status}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
