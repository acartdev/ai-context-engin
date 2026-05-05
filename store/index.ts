import { create } from 'zustand';

export type Project = {
  path: string;
  hasGit: boolean;
  hasClaude: boolean;
};

export type Commit = {
  hash: string;
  shortHash: string;
  author: string;
  relativeDate: string;
  subject: string;
};

export type StepStatus = 'running' | 'done' | 'error';

export type AgentStep = {
  name: string;
  status: StepStatus;
  detail?: string;
};

export type AvailableAgent = {
  id: string;
  name: string;
  description: string;
};

export type ProjectResource = {
  id: string;
  type: 'agent' | 'skill';
  name: string;
  description: string;
  path: string;
  source: string;
};

export type DiffItem = {
  step: string;
  diff: string;
  index?: number;
  status?: 'pending' | 'applied' | 'rejected';
};

export type ContextMetrics = {
  memoryTokens: number;
  resourceTokens: number;
  codeTokens: number;
  totalTokens: number;
  savedTokens: number;
  filesIncluded: number;
  filesMatched: number;
  filesScanned: number;
  agentsIncluded: number;
  skillsIncluded: number;
  contextBudget: number;
  includedPaths: string[];
  resourcePaths: string[];
};

export type ClaudeUsageMetrics = {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  durationMs: number;
  durationApiMs: number;
  numTurns: number;
  calls: number;
  sessionId?: string;
};

export type CommandOutput = {
  command: string;
  output: string;
  error?: string;
  args?: string[];
};

type StoreState = {
  project: Project | null;
  prompt: string;
  autoMode: boolean;
  selectedCommit: string | null;
  commits: Commit[];
  commitDiff: string;
  plan: string[];
  diffs: DiffItem[];
  steps: AgentStep[];
  availableAgents: AvailableAgent[];
  projectAgents: ProjectResource[];
  projectSkills: ProjectResource[];
  usedAgentIds: string[];
  contextMetrics: ContextMetrics | null;
  claudeUsage: ClaudeUsageMetrics | null;
  activeClaudeSessionId: string | null;
  commandOutput: CommandOutput | null;
  isRunning: boolean;
  setProject: (project: Project | null) => void;
  setPrompt: (prompt: string) => void;
  setAutoMode: (autoMode: boolean) => void;
  setSelectedCommit: (hash: string | null) => void;
  setCommits: (commits: Commit[]) => void;
  setCommitDiff: (commitDiff: string) => void;
  setPlan: (plan: string[]) => void;
  clearRun: () => void;
  setAvailableAgents: (availableAgents: AvailableAgent[]) => void;
  setProjectResources: (agents: ProjectResource[], skills: ProjectResource[]) => void;
  setContextMetrics: (metrics: ContextMetrics | null) => void;
  setActiveClaudeSessionId: (sessionId: string | null) => void;
  addClaudeUsage: (usage: Partial<ClaudeUsageMetrics> | null | undefined) => void;
  setCommandOutput: (commandOutput: CommandOutput | null) => void;
  addUsedAgent: (agentId: string) => void;
  addStep: (step: AgentStep) => void;
  updateStep: (name: string, patch: Partial<AgentStep>) => void;
  addDiff: (diff: DiffItem) => void;
  updateDiffStatus: (index: number, status: NonNullable<DiffItem['status']>) => void;
  setIsRunning: (isRunning: boolean) => void;
};

export const useStore = create<StoreState>((set) => ({
  project: null,
  prompt: '',
  autoMode: false,
  selectedCommit: null,
  commits: [],
  commitDiff: '',
  plan: [],
  diffs: [],
  steps: [],
  availableAgents: [],
  projectAgents: [],
  projectSkills: [],
  usedAgentIds: [],
  contextMetrics: null,
  claudeUsage: null,
  activeClaudeSessionId: null,
  commandOutput: null,
  isRunning: false,
  setProject: (project) =>
    set({
      project,
      selectedCommit: null,
      commitDiff: '',
      commits: [],
      projectAgents: [],
      projectSkills: [],
      activeClaudeSessionId: null,
    }),
  setPrompt: (prompt) => set({ prompt }),
  setAutoMode: (autoMode) => set({ autoMode }),
  setSelectedCommit: (selectedCommit) => set({ selectedCommit, commitDiff: '' }),
  setCommits: (commits) => set({ commits }),
  setCommitDiff: (commitDiff) => set({ commitDiff }),
  setPlan: (plan) => set({ plan }),
  clearRun: () =>
    set({
      plan: [],
      diffs: [],
      steps: [],
      usedAgentIds: [],
      contextMetrics: null,
      claudeUsage: null,
      commandOutput: null,
      commitDiff: '',
      selectedCommit: null,
    }),
  setAvailableAgents: (availableAgents) => set({ availableAgents }),
  setProjectResources: (projectAgents, projectSkills) => set({ projectAgents, projectSkills }),
  setContextMetrics: (contextMetrics) => set({ contextMetrics }),
  setActiveClaudeSessionId: (activeClaudeSessionId) => set({ activeClaudeSessionId }),
  addClaudeUsage: (usage) =>
    set((state) => {
      if (!usage) return {};

      const current = state.claudeUsage;
      const value = (metric: keyof ClaudeUsageMetrics) => {
        const next = usage[metric];
        return typeof next === 'number' && Number.isFinite(next) ? next : 0;
      };

      const sessionId = usage.sessionId || current?.sessionId;
      const merged: ClaudeUsageMetrics = {
        inputTokens: (current?.inputTokens || 0) + value('inputTokens'),
        outputTokens: (current?.outputTokens || 0) + value('outputTokens'),
        cacheCreationInputTokens:
          (current?.cacheCreationInputTokens || 0) + value('cacheCreationInputTokens'),
        cacheReadInputTokens:
          (current?.cacheReadInputTokens || 0) + value('cacheReadInputTokens'),
        totalTokens: (current?.totalTokens || 0) + value('totalTokens'),
        totalCostUsd: (current?.totalCostUsd || 0) + value('totalCostUsd'),
        durationMs: (current?.durationMs || 0) + value('durationMs'),
        durationApiMs: (current?.durationApiMs || 0) + value('durationApiMs'),
        numTurns: (current?.numTurns || 0) + value('numTurns'),
        calls: (current?.calls || 0) + (value('calls') || 1),
      };

      if (sessionId) merged.sessionId = sessionId;
      return { claudeUsage: merged };
    }),
  setCommandOutput: (commandOutput) => set({ commandOutput }),
  addUsedAgent: (agentId) =>
    set((state) => ({
      usedAgentIds: state.usedAgentIds.includes(agentId)
        ? state.usedAgentIds
        : [...state.usedAgentIds, agentId],
    })),
  addStep: (step) => set((state) => ({ steps: [...state.steps, step] })),
  updateStep: (name, patch) =>
    set((state) => ({
      steps: state.steps.map((step) => (step.name === name ? { ...step, ...patch } : step)),
    })),
  addDiff: (diff) =>
    set((state) => ({
      diffs: [...state.diffs, { ...diff, status: diff.status || 'pending' }],
    })),
  updateDiffStatus: (index, status) =>
    set((state) => ({
      diffs: state.diffs.map((diff, diffIndex) =>
        diffIndex === index ? { ...diff, status } : diff
      ),
    })),
  setIsRunning: (isRunning) => set({ isRunning }),
}));
