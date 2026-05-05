import { Check, GitBranch, X } from 'lucide-react';
import { useStore } from '../store';

const api = (window as any).electronAPI;

function statusClass(status?: string) {
  if (status === 'applied') return 'border-green-600/50 bg-green-950/30 text-green-200';
  if (status === 'rejected') return 'border-red-600/50 bg-red-950/30 text-red-200';
  return 'border-border bg-surface-2 text-muted';
}

export default function DiffViewer() {
  const {
    project,
    prompt,
    plan,
    diffs,
    commandOutput,
    selectedCommit,
    commitDiff,
    updateDiffStatus,
    addUsedAgent,
    addStep,
    updateStep,
    setCommits,
  } = useStore();

  async function apply(index: number, diff: string) {
    if (!project) return;
    const stepName = `git_apply_${index + 1}`;
    addUsedAgent('git');
    addUsedAgent('safety');
    addStep({ name: stepName, status: 'running' });
    const result = await api.git.apply(project.path, diff);
    updateStep(stepName, {
      status: result.success ? 'done' : 'error',
      detail: result.success ? undefined : result.error,
    });
    updateDiffStatus(index, result.success ? 'applied' : 'rejected');
  }

  async function commitApplied() {
    if (!project) return;
    addUsedAgent('git');
    addStep({ name: 'git_commit', status: 'running' });
    const commitResult = await api.git.commit(project.path, `AI: ${prompt.slice(0, 72) || 'update'}`);
    updateStep('git_commit', {
      status: commitResult.success ? 'done' : 'error',
      detail: commitResult.success ? undefined : commitResult.error,
    });
    const result = await api.git.log(project.path);
    if (result.success) setCommits(result.commits);
  }

  if (selectedCommit) {
    return (
      <section className="flex h-full flex-col bg-surface-0">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3 text-sm text-muted">
          <GitBranch size={16} />
          Commit diff
        </div>
        <pre className="min-h-0 flex-1 overflow-auto p-5 font-mono text-xs leading-5 text-zinc-200">
          {commitDiff || 'Loading diff...'}
        </pre>
      </section>
    );
  }

  return (
    <section className="grid h-full grid-cols-[minmax(240px,320px)_1fr] bg-surface-0 max-lg:grid-cols-1">
      <aside className="overflow-auto border-r border-border bg-surface-1 p-4 max-lg:max-h-48 max-lg:border-b max-lg:border-r-0">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Plan</div>
        {plan.length === 0 ? (
          <div className="text-sm text-muted">No plan yet.</div>
        ) : (
          <ol className="space-y-2">
            {plan.map((step, index) => (
              <li key={`${step}-${index}`} className="rounded-md border border-border bg-surface-2 p-3 text-sm leading-5">
                <span className="mr-2 font-mono text-xs text-accent">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        )}
      </aside>

      <div className="min-h-0 overflow-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface-0/95 px-5 py-3 backdrop-blur">
          <div className="text-sm text-muted">{diffs.length} pending diff{diffs.length === 1 ? '' : 's'}</div>
          <button
            type="button"
            onClick={commitApplied}
            disabled={!project || !diffs.some((diff) => diff.status === 'applied')}
            className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm transition hover:border-accent hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Commit applied
          </button>
        </div>

        {diffs.length === 0 ? (
          commandOutput ? null : (
            <div className="flex h-full min-h-72 items-center justify-center px-5 text-sm text-muted">
              Generated diffs will appear here.
            </div>
          )
        ) : (
          <div className="space-y-4 p-5">
            {diffs.map((diff, index) => (
              <article key={`${diff.step}-${index}`} className="overflow-hidden rounded-md border border-border bg-surface-1">
                <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
                  <div className="min-w-0 flex-1 truncate text-sm">{diff.step}</div>
                  <span className={`rounded-md border px-2 py-1 text-xs ${statusClass(diff.status)}`}>
                    {diff.status || 'pending'}
                  </span>
                  <button
                    type="button"
                    onClick={() => apply(index, diff.diff)}
                    disabled={diff.status !== 'pending'}
                    className="rounded-md p-1.5 text-green-300 transition hover:bg-green-950 disabled:opacity-40"
                    title="Apply diff"
                  >
                    <Check size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDiffStatus(index, 'rejected')}
                    disabled={diff.status !== 'pending'}
                    className="rounded-md p-1.5 text-red-300 transition hover:bg-red-950 disabled:opacity-40"
                    title="Reject diff"
                  >
                    <X size={16} />
                  </button>
                </header>
                <pre className="max-h-[520px] overflow-auto p-4 font-mono text-xs leading-5 text-zinc-200">
                  {diff.diff}
                </pre>
              </article>
            ))}
          </div>
        )}

        {commandOutput ? (
          <div className={diffs.length === 0 ? 'p-5' : 'px-5 pb-5'}>
            <article className="overflow-hidden rounded-md border border-border bg-surface-1">
              <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-white">{commandOutput.command}</div>
                  <div className="mt-1 text-xs text-muted">
                    {commandOutput.error ? 'Claude command failed' : 'Claude command output'}
                  </div>
                </div>
                <span
                  className={`rounded-md border px-2 py-1 text-xs ${
                    commandOutput.error
                      ? 'border-red-600/50 bg-red-950/30 text-red-200'
                      : 'border-green-600/50 bg-green-950/30 text-green-200'
                  }`}
                >
                  {commandOutput.error ? 'error' : 'done'}
                </span>
              </header>
              <pre className="max-h-[520px] overflow-auto whitespace-pre-wrap p-4 font-mono text-xs leading-5 text-zinc-200">
                {commandOutput.error || commandOutput.output || 'No output returned.'}
              </pre>
            </article>
          </div>
        ) : null}
      </div>
    </section>
  );
}
