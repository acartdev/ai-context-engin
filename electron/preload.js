const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  dialog: {
    openFolder: () => ipcRenderer.invoke('dialog:openFolder'),
  },
  git: {
    log: (projectPath) => ipcRenderer.invoke('git:log', projectPath),
    diff: (projectPath, commitHash) => ipcRenderer.invoke('git:diff', projectPath, commitHash),
    apply: (projectPath, diffContent) => ipcRenderer.invoke('git:apply', projectPath, diffContent),
    commit: (projectPath, message) => ipcRenderer.invoke('git:commit', projectPath, message),
    revert: (projectPath, commitHash) => ipcRenderer.invoke('git:revert', projectPath, commitHash),
  },
  project: {
    resources: (projectPath) => ipcRenderer.invoke('project:resources', projectPath),
    mentions: (projectPath, query) => ipcRenderer.invoke('project:mentions', projectPath, query),
    explorer: (projectPath, relativePath) =>
      ipcRenderer.invoke('project:explorer', projectPath, relativePath),
    searchFiles: (projectPath, query) => ipcRenderer.invoke('project:searchFiles', projectPath, query),
  },
  claude: {
    commands: (projectPath) => ipcRenderer.invoke('claude:commands', projectPath),
    runCommand: (projectPath, commandText, activeSessionId) =>
      ipcRenderer.invoke('claude:runCommand', projectPath, commandText, activeSessionId),
  },
  agent: {
    list: () => ipcRenderer.invoke('agent:list'),
    discover: (projectPath, prompt) => ipcRenderer.invoke('agent:discover', projectPath, prompt),
    plan: (projectPath, prompt) => ipcRenderer.invoke('agent:plan', projectPath, prompt),
    implement: (projectPath, step, fullPlan) =>
      ipcRenderer.invoke('agent:implement', projectPath, step, fullPlan),
    fix: (projectPath, errorLog, lastDiff) =>
      ipcRenderer.invoke('agent:fix', projectPath, errorLog, lastDiff),
    run: (projectPath, prompt, autoMode) =>
      ipcRenderer.invoke('agent:run', projectPath, prompt, autoMode),
    onProgress: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('agent:progress', listener);
      return () => ipcRenderer.removeListener('agent:progress', listener);
    },
    offProgress: () => ipcRenderer.removeAllListeners('agent:progress'),
  },
  memory: {
    load: (projectPath) => ipcRenderer.invoke('memory:load', projectPath),
  },
});
