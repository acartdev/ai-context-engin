import { FolderOpen } from 'lucide-react';
import { useStore } from '../store';

const api = (window as any).electronAPI;

export default function EmptyState() {
  const setProject = useStore((state) => state.setProject);

  async function openFolder() {
    const project = await api.dialog.openFolder();
    if (project) setProject(project);
  }

  return (
    <div className="flex h-full items-center justify-center bg-surface-0 px-6">
      <button
        type="button"
        onClick={openFolder}
        className="inline-flex items-center gap-3 rounded-md border border-border bg-surface-2 px-5 py-3 text-sm font-medium text-white transition hover:border-accent hover:bg-surface-3"
      >
        <FolderOpen size={18} />
        Select Git project
      </button>
    </div>
  );
}
