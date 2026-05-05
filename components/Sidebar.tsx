import { Bot, Files, FolderOpen } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../store';
import AgentsPanel from './AgentsPanel';
import FileExplorerPanel from './FileExplorerPanel';

const api = (window as any).electronAPI;
type SidebarTab = 'agents' | 'explorer';

function projectName(path: string) {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}

export default function Sidebar() {
  const [activeTab, setActiveTab] = useState<SidebarTab>('agents');
  const {
    project,
    setProject,
    setCommits,
  } = useStore();

  async function openFolder() {
    const nextProject = await api.dialog.openFolder();
    if (!nextProject) return;
    setProject(nextProject);
    setActiveTab('explorer');
    const result = await api.git.log(nextProject.path);
    if (result.success) setCommits(result.commits);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-4 py-4">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Project</div>
        <button
          type="button"
          onClick={openFolder}
          className="flex w-full items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-left text-sm transition hover:border-accent hover:bg-surface-3"
        >
          <FolderOpen size={16} className="shrink-0 text-accent" />
          <span className="min-w-0 truncate">{project ? projectName(project.path) : 'Choose folder'}</span>
        </button>
        {project ? (
          <div className="mt-3 space-y-1 text-xs text-muted">
            <div className="truncate" title={project.path}>{project.path}</div>
            <div>{project.hasGit ? 'Git repository' : 'No .git folder'}</div>
            <div>{project.hasClaude ? '.claude memory found' : 'No .claude memory'}</div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 border-b border-border p-2">
        <button
          type="button"
          onClick={() => setActiveTab('agents')}
          className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm transition ${
            activeTab === 'agents'
              ? 'bg-surface-3 text-white'
              : 'text-muted hover:bg-surface-2 hover:text-white'
          }`}
        >
          <Bot size={15} />
          Agents
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('explorer')}
          className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm transition ${
            activeTab === 'explorer'
              ? 'bg-surface-3 text-white'
              : 'text-muted hover:bg-surface-2 hover:text-white'
          }`}
        >
          <Files size={15} />
          Explorer
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'agents' ? (
          <div className="h-full overflow-y-auto">
            <AgentsPanel />
          </div>
        ) : (
          <FileExplorerPanel />
        )}
      </div>
    </div>
  );
}
