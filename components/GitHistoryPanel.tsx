import { GitCommitVertical, RefreshCcw } from 'lucide-react';
import { useStore } from '../store';

const api = (window as any).electronAPI;

export default function GitHistoryPanel() {
  const {
    project,
    commits,
    selectedCommit,
    setCommits,
    setSelectedCommit,
  } = useStore();

  async function refreshCommits() {
    if (!project) return;
    const result = await api.git.log(project.path);
    if (result.success) setCommits(result.commits);
  }

  return (
    <section className="flex h-full flex-col bg-surface-1">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">Git History</div>
        <button
          type="button"
          onClick={refreshCommits}
          disabled={!project}
          className="rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-white disabled:opacity-40"
          title="Refresh commits"
        >
          <RefreshCcw size={15} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!project ? (
          <div className="px-4 py-5 text-sm text-muted">Open a project to load history.</div>
        ) : commits.length === 0 ? (
          <div className="px-4 py-5 text-sm text-muted">No commits loaded.</div>
        ) : (
          commits.map((commit) => (
            <button
              type="button"
              key={commit.hash}
              onClick={() => setSelectedCommit(commit.hash)}
              className={`block w-full border-b border-border/70 px-4 py-3 text-left transition ${
                selectedCommit === commit.hash ? 'bg-surface-3' : 'hover:bg-surface-2'
              }`}
            >
              <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                <GitCommitVertical size={14} />
                <span className="font-mono text-accent">{commit.shortHash}</span>
                <span className="min-w-0 truncate">{commit.relativeDate}</span>
              </div>
              <div className="line-clamp-2 text-sm leading-5 text-white">{commit.subject}</div>
              <div className="mt-1 truncate text-xs text-muted">{commit.author}</div>
            </button>
          ))
        )}
      </div>
    </section>
  );
}
