import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  RefreshCcw,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../store';

const api = (window as any).electronAPI;
const ROOT_PATH = '';

type ExplorerEntry = {
  name: string;
  type: 'file' | 'folder';
  path: string;
  relativePath: string;
  hasChildren?: boolean;
};

type ExplorerResult = {
  success: boolean;
  entries?: ExplorerEntry[];
  error?: string;
  configSource?: string;
};

type SearchResult = {
  success: boolean;
  matches?: ExplorerEntry[];
  scanned?: number;
  truncated?: boolean;
  error?: string;
  configSource?: string;
};

function parentPath(relativePath: string) {
  const parts = relativePath.split('/').filter(Boolean);
  return parts.slice(0, -1).join('/');
}

function parentLabel(relativePath: string) {
  return parentPath(relativePath) || '.';
}

function ancestorPaths(relativePath: string, includeSelf: boolean) {
  const parts = relativePath.split('/').filter(Boolean);
  const directories = includeSelf ? parts : parts.slice(0, -1);
  const paths: string[] = [];
  let current = '';

  directories.forEach((part) => {
    current = current ? `${current}/${part}` : part;
    paths.push(current);
  });

  return paths;
}

function SearchSummary({
  searching,
  count,
  scanned,
  truncated,
}: {
  searching: boolean;
  count: number;
  scanned: number;
  truncated: boolean;
}) {
  if (searching) return <span>Searching</span>;
  return (
    <span>
      {count}
      {truncated ? '+' : ''} found, {scanned} scanned
    </span>
  );
}

function TreeRows({
  entries,
  depth,
  expandedPaths,
  entriesByPath,
  loadingPath,
  selectedPath,
  onToggleFolder,
  onSelectFile,
}: {
  entries: ExplorerEntry[];
  depth: number;
  expandedPaths: Set<string>;
  entriesByPath: Record<string, ExplorerEntry[]>;
  loadingPath: string | null;
  selectedPath: string | null;
  onToggleFolder: (entry: ExplorerEntry) => void;
  onSelectFile: (entry: ExplorerEntry) => void;
}) {
  return (
    <>
      {entries.map((entry) => {
        const isFolder = entry.type === 'folder';
        const isExpanded = expandedPaths.has(entry.relativePath);
        const selected = selectedPath === entry.relativePath;
        const children = entriesByPath[entry.relativePath] || [];
        const Icon = isFolder ? (isExpanded ? FolderOpen : Folder) : FileText;

        return (
          <div key={entry.relativePath}>
            <button
              type="button"
              onClick={() => (isFolder ? onToggleFolder(entry) : onSelectFile(entry))}
              className={`group flex h-7 w-full items-center gap-1.5 pr-2 text-left text-sm transition ${
                selected ? 'bg-surface-3 text-white' : 'text-zinc-300 hover:bg-surface-2 hover:text-white'
              }`}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              title={entry.relativePath}
            >
              {isFolder && entry.hasChildren ? (
                <span className="flex h-4 w-4 items-center justify-center text-muted group-hover:text-white">
                  {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
              ) : (
                <span className="h-4 w-4 shrink-0" />
              )}
              <Icon
                size={15}
                className={`shrink-0 ${isFolder ? 'text-accent' : 'text-muted group-hover:text-zinc-200'}`}
              />
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
            </button>

            {isFolder && isExpanded ? (
              loadingPath === entry.relativePath ? (
                <div
                  className="h-7 truncate pr-2 text-sm text-muted"
                  style={{ paddingLeft: `${28 + (depth + 1) * 12}px` }}
                >
                  Loading...
                </div>
              ) : children.length > 0 ? (
                <TreeRows
                  entries={children}
                  depth={depth + 1}
                  expandedPaths={expandedPaths}
                  entriesByPath={entriesByPath}
                  loadingPath={loadingPath}
                  selectedPath={selectedPath}
                  onToggleFolder={onToggleFolder}
                  onSelectFile={onSelectFile}
                />
              ) : (
                <div
                  className="h-7 truncate pr-2 text-sm text-muted"
                  style={{ paddingLeft: `${28 + (depth + 1) * 12}px` }}
                >
                  Empty
                </div>
              )
            ) : null}
          </div>
        );
      })}
    </>
  );
}

export default function FileExplorerPanel() {
  const project = useStore((state) => state.project);
  const [entriesByPath, setEntriesByPath] = useState<Record<string, ExplorerEntry[]>>({});
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [loadingPath, setLoadingPath] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<ExplorerEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMeta, setSearchMeta] = useState({ scanned: 0, truncated: false });
  const [configSource, setConfigSource] = useState('default');
  const [error, setError] = useState<string | null>(null);
  const searchRequest = useRef(0);

  const loadDirectory = useCallback(
    async (relativePath = ROOT_PATH, projectPath = project?.path) => {
      if (!projectPath) return false;

      setLoadingPath(relativePath);
      setError(null);

      try {
        const result: ExplorerResult = await api.project.explorer(projectPath, relativePath);
        if (!result.success) throw new Error(result.error || 'Could not load folder.');

        setEntriesByPath((current) => ({
          ...current,
          [relativePath]: result.entries || [],
        }));
        setConfigSource(result.configSource || 'default');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setLoadingPath((current) => (current === relativePath ? null : current));
      }
    },
    [project?.path]
  );

  useEffect(() => {
    setEntriesByPath({});
    setExpandedPaths(new Set());
    setSelectedPath(null);
    setQuery('');
    setMatches([]);
    setSearchMeta({ scanned: 0, truncated: false });
    setError(null);

    if (project?.path) {
      void loadDirectory(ROOT_PATH, project.path);
    }
  }, [loadDirectory, project?.path]);

  useEffect(() => {
    const trimmed = query.trim();

    if (!project?.path || !trimmed) {
      setMatches([]);
      setSearching(false);
      setSearchMeta({ scanned: 0, truncated: false });
      return undefined;
    }

    let cancelled = false;
    const requestId = searchRequest.current + 1;
    searchRequest.current = requestId;
    setSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const result: SearchResult = await api.project.searchFiles(project.path, trimmed);
        if (cancelled || searchRequest.current !== requestId) return;
        if (!result.success) throw new Error(result.error || 'Search failed.');

        setMatches(result.matches || []);
        setSearchMeta({
          scanned: result.scanned || 0,
          truncated: Boolean(result.truncated),
        });
        setConfigSource(result.configSource || 'default');
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setMatches([]);
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled && searchRequest.current === requestId) setSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [project?.path, query]);

  async function refreshTree() {
    if (!project?.path) return;
    setEntriesByPath({});
    setExpandedPaths(new Set());
    setSelectedPath(null);
    await loadDirectory(ROOT_PATH, project.path);
  }

  async function toggleFolder(entry: ExplorerEntry) {
    setSelectedPath(entry.relativePath);

    if (!entry.hasChildren) return;

    if (expandedPaths.has(entry.relativePath)) {
      setExpandedPaths((current) => {
        const next = new Set(current);
        next.delete(entry.relativePath);
        return next;
      });
      return;
    }

    setExpandedPaths((current) => {
      const next = new Set(current);
      next.add(entry.relativePath);
      return next;
    });

    if (!entriesByPath[entry.relativePath]) {
      await loadDirectory(entry.relativePath);
    }
  }

  function selectFile(entry: ExplorerEntry) {
    setSelectedPath(entry.relativePath);
  }

  async function revealEntry(entry: ExplorerEntry) {
    if (!project?.path) return;

    const paths = ancestorPaths(entry.relativePath, entry.type === 'folder');
    setSelectedPath(entry.relativePath);
    setQuery('');

    setExpandedPaths((current) => {
      const next = new Set(current);
      paths.forEach((pathName) => next.add(pathName));
      return next;
    });

    for (const pathName of paths) {
      await loadDirectory(pathName, project.path);
    }
  }

  const rootEntries = entriesByPath[ROOT_PATH] || [];
  const hasSearch = query.trim().length > 0;
  const usingVscodeConfig = configSource === '.vscode/settings.json';

  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-3 py-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-muted">
            Explorer
          </div>
          <button
            type="button"
            onClick={refreshTree}
            disabled={!project}
            className="rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-white disabled:opacity-40"
            title="Refresh explorer"
          >
            <RefreshCcw size={15} />
          </button>
        </div>

        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-2.5 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={!project}
            placeholder="Search files"
            className="h-9 w-full rounded-md border border-border bg-surface-2 pl-8 pr-8 text-sm text-white outline-none transition placeholder:text-muted focus:border-accent disabled:opacity-50"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1.5 top-1.5 rounded-md p-1 text-muted transition hover:bg-surface-3 hover:text-white"
              title="Clear search"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        {project ? (
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted">
            <span className="truncate">{usingVscodeConfig ? 'VS Code config' : 'Default excludes'}</span>
            {hasSearch ? (
              <SearchSummary
                searching={searching}
                count={matches.length}
                scanned={searchMeta.scanned}
                truncated={searchMeta.truncated}
              />
            ) : (
              <span>{rootEntries.length} root items</span>
            )}
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-2">
        {!project ? (
          <div className="px-4 py-5 text-sm text-muted">Open a project to browse files.</div>
        ) : error ? (
          <div className="mx-3 flex items-start gap-2 rounded-md border border-red-900/60 bg-red-950/25 px-3 py-2 text-sm text-red-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
        ) : hasSearch ? (
          matches.length === 0 && !searching ? (
            <div className="px-4 py-5 text-sm text-muted">No files found.</div>
          ) : (
            <div>
              {matches.map((entry) => {
                const Icon = entry.type === 'folder' ? Folder : FileText;
                return (
                  <button
                    type="button"
                    key={entry.relativePath}
                    onClick={() => void revealEntry(entry)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left transition hover:bg-surface-2"
                    title={entry.relativePath}
                  >
                    <Icon
                      size={15}
                      className={`shrink-0 ${entry.type === 'folder' ? 'text-accent' : 'text-muted'}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-white">{entry.name}</span>
                      <span className="block truncate font-mono text-[11px] text-muted">
                        {parentLabel(entry.relativePath)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )
        ) : loadingPath === ROOT_PATH && rootEntries.length === 0 ? (
          <div className="px-4 py-5 text-sm text-muted">Loading...</div>
        ) : rootEntries.length === 0 ? (
          <div className="px-4 py-5 text-sm text-muted">No visible files.</div>
        ) : (
          <TreeRows
            entries={rootEntries}
            depth={0}
            expandedPaths={expandedPaths}
            entriesByPath={entriesByPath}
            loadingPath={loadingPath}
            selectedPath={selectedPath}
            onToggleFolder={(entry) => void toggleFolder(entry)}
            onSelectFile={selectFile}
          />
        )}
      </div>
    </section>
  );
}
