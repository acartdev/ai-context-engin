import React, { useEffect } from 'react';
import Sidebar from './components/Sidebar';
import PromptPanel from './components/PromptPanel';
import DiffViewer from './components/DiffViewer';
import LogsPanel from './components/LogsPanel';
import EmptyState from './components/EmptyState';
import GitHistoryPanel from './components/GitHistoryPanel';
import { useStore } from './store';
import { agentIdForStepName } from './src/agentStatus';

const api = (window as any).electronAPI;

export default function App() {
  const {
    project,
    selectedCommit,
    commitDiff,
    setAvailableAgents,
    setContextMetrics,
    setCommitDiff,
    setCommits,
    setProjectResources,
  } = useStore();

  useEffect(() => {
    api.agent.list().then((result: any) => {
      if (result.success) setAvailableAgents(result.agents);
    });
  }, []);

  useEffect(() => {
    if (!project?.path) {
      setProjectResources([], []);
      return;
    }

    api.project.resources(project.path).then((result: any) => {
      if (result.success) setProjectResources(result.agents || [], result.skills || []);
    });
  }, [project?.path]);

  // Load git log when project changes
  useEffect(() => {
    if (!project?.path) return;
    api.git.log(project.path).then((result: any) => {
      if (result.success) setCommits(result.commits);
    });
  }, [project?.path]);

  // Load commit diff when selected
  useEffect(() => {
    if (!selectedCommit || !project?.path) return;
    api.git.diff(project.path, selectedCommit).then((result: any) => {
      if (result.success) setCommitDiff(result.diff);
    });
  }, [selectedCommit, project?.path]);

  // Subscribe to agent progress events
  useEffect(() => {
    api.agent.onProgress((event: any) => {
      const store = useStore.getState();
      const { type, data } = event;
      if (type === 'step') {
        const existing = store.steps.find((s) => s.name === data.name);
        if (existing) store.updateStep(data.name, { status: data.status, detail: data.detail });
        else store.addStep({ name: data.name, status: data.status, detail: data.detail });

        const agentId = agentIdForStepName(data.name);
        if (agentId) store.addUsedAgent(agentId);
      } else if (type === 'plan') {
        store.addUsedAgent('planner');
        store.setPlan(data.steps);
      } else if (type === 'diff') {
        store.addUsedAgent('implementer');
        store.addUsedAgent('safety');
        store.addDiff(data);
      } else if (type === 'metrics' && data.type === 'context') {
        store.setContextMetrics(data.data);
      } else if (type === 'metrics' && data.type === 'claude') {
        store.addClaudeUsage(data.data);
      } else if (type === 'complete' || type === 'error') {
        store.setIsRunning(false);
      } else if (type === 'await_approval') {
        store.setIsRunning(false);
      }
    });
    return () => api.agent.offProgress();
  }, []);

  return (
    <div className="flex h-screen bg-surface-0 text-white overflow-hidden font-sans">
      {/* Sidebar */}
      <aside className="w-72 flex-shrink-0 border-r border-border bg-surface-1 flex flex-col">
        <Sidebar />
      </aside>

      {/* Main area */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {!project ? (
          <EmptyState />
        ) : (
          <>
            {/* Top: AI progress */}
            <div className="h-72 overflow-hidden border-b border-border">
              <LogsPanel />
            </div>

            {/* Middle: Diff Viewer */}
            <div className="flex-1 overflow-hidden border-b border-border">
              <DiffViewer />
            </div>

            {/* Bottom: Prompt */}
            <div>
              <PromptPanel />
            </div>
          </>
        )}
      </main>

      <aside className="w-72 flex-shrink-0 border-l border-border bg-surface-1">
        <GitHistoryPanel />
      </aside>
    </div>
  );
}
