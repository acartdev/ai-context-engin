import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '../App';
import './index.css';

if (!(window as any).electronAPI) {
  const unavailable = async () => ({ success: false, error: 'Electron preload API is unavailable' });
  const fallbackAgents = [
    { id: 'memory', name: 'Memory', description: 'Loads .claude/config.md conventions' },
    { id: 'discover', name: 'Discover', description: 'Finds relevant project files' },
    { id: 'context', name: 'Context', description: 'Builds compact snippet payloads' },
    { id: 'planner', name: 'Planner', description: 'Creates implementation steps' },
    { id: 'implementer', name: 'Implementer', description: 'Generates unified diffs' },
    { id: 'fixer', name: 'Fixer', description: 'Repairs failed diffs from errors' },
    { id: 'git', name: 'Git Ops', description: 'Reads history, applies diffs, commits' },
    { id: 'safety', name: 'Safety', description: 'Validates diffs and guarded commands' },
    { id: 'claude', name: 'Claude CLI', description: 'Runs Claude Code slash commands' },
  ];

  (window as any).electronAPI = {
    dialog: { openFolder: async () => null },
    git: {
      log: unavailable,
      diff: unavailable,
      apply: unavailable,
      commit: unavailable,
      revert: unavailable,
    },
    project: {
      resources: async () => ({ success: true, agents: [], skills: [] }),
      mentions: async () => ({ success: true, targets: [] }),
      explorer: async () => ({ success: true, entries: [], relativePath: '', configSource: 'default' }),
      searchFiles: async () => ({ success: true, matches: [], scanned: 0, truncated: false }),
    },
    claude: {
      commands: async () => ({
        success: true,
        commands: [
          { name: 'resume', description: 'List or resume Claude sessions', source: 'app' },
          { name: 'continue', description: 'Continue the latest Claude session', source: 'claude-cli' },
          { name: 'new', description: 'Start a fresh Claude session', source: 'app' },
          { name: 'clear', description: 'Clear the current app run', source: 'app' },
          { name: 'status', description: 'Show Claude authentication status', source: 'claude-cli' },
          { name: 'mcp', description: 'Configure MCP servers', source: 'claude-cli' },
          { name: 'plugin', description: 'Manage Claude Code plugins', source: 'claude-cli' },
          { name: 'memory', description: 'Show project Claude memory', source: 'app' },
          { name: 'superpower', description: 'Run /superpower if installed', source: 'pass-through' },
        ],
      }),
      runCommand: unavailable,
    },
    agent: {
      list: async () => ({ success: true, agents: fallbackAgents }),
      discover: unavailable,
      plan: unavailable,
      implement: unavailable,
      fix: unavailable,
      run: unavailable,
      onProgress: () => () => undefined,
      offProgress: () => undefined,
    },
    memory: { load: async () => '' },
  };
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
