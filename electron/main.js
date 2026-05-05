const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = process.env.NODE_ENV === 'development';
const shouldOpenDevTools = process.env.OPEN_DEVTOOLS === '1';

// Import agent modules
const { discoverContext } = require('../agent/discover');
const { planTask } = require('../agent/planner');
const { implementStep } = require('../agent/implementer');
const { fixError } = require('../agent/fixer');
const { buildOptimizedPromptContext } = require('../agent/prompt-context');
const { runClaudeCommand } = require('../agent/claude-command');
const { loadMemory } = require('../agent/memory');
const { executeAgentLoop } = require('../agent/executor');
const { getGitLog, getDiff, applyDiff, revertCommit, commitChanges } = require('../git/git-ops');
const { discoverClaudeCommands } = require('../utils/claude-commands');
const { listProjectDirectory, searchProjectFiles } = require('../utils/file-explorer');
const { listMentionTargets } = require('../utils/project-mentions');
const { scanProjectResources } = require('../utils/project-resources');
const { validateDiff } = require('../utils/safety');

let mainWindow;

const availableAgents = [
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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#0a0a0f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    if (shouldOpenDevTools) mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ─── IPC Handlers ────────────────────────────────────────────────────────────

ipcMain.handle('dialog:openFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  });
  if (result.canceled) return null;
  const projectPath = result.filePaths[0];
  const hasGit = fs.existsSync(path.join(projectPath, '.git'));
  const hasClaude = fs.existsSync(path.join(projectPath, '.claude'));
  return { path: projectPath, hasGit, hasClaude };
});

ipcMain.handle('git:log', async (_, projectPath) => {
  return getGitLog(projectPath);
});

ipcMain.handle('git:diff', async (_, projectPath, commitHash) => {
  return getDiff(projectPath, commitHash);
});

ipcMain.handle('git:apply', async (_, projectPath, diffContent) => {
  const validation = validateDiff(diffContent);
  if (!validation.valid) return { success: false, error: validation.reason };
  return applyDiff(projectPath, diffContent);
});

ipcMain.handle('git:commit', async (_, projectPath, message) => {
  return commitChanges(projectPath, message);
});

ipcMain.handle('git:revert', async (_, projectPath, commitHash) => {
  return revertCommit(projectPath, commitHash);
});

ipcMain.handle('agent:discover', async (_, projectPath, prompt) => {
  return discoverContext(projectPath, prompt);
});

ipcMain.handle('agent:list', async () => {
  return { success: true, agents: availableAgents };
});

ipcMain.handle('project:resources', async (_, projectPath) => {
  return scanProjectResources(projectPath);
});

ipcMain.handle('project:mentions', async (_, projectPath, query) => {
  return listMentionTargets(projectPath, query);
});

ipcMain.handle('project:explorer', async (_, projectPath, relativePath) => {
  try {
    return await listProjectDirectory(projectPath, relativePath);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle('project:searchFiles', async (_, projectPath, query) => {
  try {
    return await searchProjectFiles(projectPath, query);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle('claude:commands', async (_, projectPath) => {
  return discoverClaudeCommands(projectPath);
});

ipcMain.handle('claude:runCommand', async (_, projectPath, commandText, activeSessionId) => {
  return runClaudeCommand(projectPath, commandText, activeSessionId);
});

ipcMain.handle('agent:plan', async (_, projectPath, prompt) => {
  const context = await buildOptimizedPromptContext(projectPath, prompt);
  const result = await planTask(prompt, context.codePayload, context.guidancePayload, projectPath);
  return { ...result, metrics: context.stats };
});

ipcMain.handle('agent:implement', async (_, projectPath, step, fullPlan) => {
  const context = await buildOptimizedPromptContext(projectPath, `${fullPlan?.join('\n') || ''}\n${step}`);
  const result = await implementStep(step, context.codePayload, context.guidancePayload, fullPlan, projectPath);
  return { ...result, metrics: context.stats };
});

ipcMain.handle('agent:fix', async (_, projectPath, errorLog, lastDiff) => {
  return fixError(errorLog, lastDiff, '', projectPath);
});

// Streaming agent loop — sends progress events back to renderer
ipcMain.handle('agent:run', async (event, projectPath, prompt, autoMode) => {
  const send = (type, data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('agent:progress', { type, data });
    }
  };
  return executeAgentLoop({ projectPath, prompt, autoMode, send });
});

ipcMain.handle('memory:load', async (_, projectPath) => {
  return loadMemory(projectPath);
});
