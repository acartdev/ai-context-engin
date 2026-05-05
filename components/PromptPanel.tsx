import { useEffect, useMemo, useState } from 'react';
import { FileText, Folder, ListChecks, Play, Sparkles, Terminal } from 'lucide-react';
import { useStore } from '../store';

const api = (window as any).electronAPI;

type ClaudeCommand = {
  name: string;
  description: string;
  path?: string;
  source: string;
};

type MentionTarget = {
  type: 'file' | 'folder';
  name: string;
  path: string;
  insertText: string;
};

type Suggestion =
  | { kind: 'command'; command: ClaudeCommand }
  | { kind: 'mention'; target: MentionTarget };

function activeToken(value: string) {
  const match = value.match(/(?:^|\s)([/@][^\s]*)$/);
  return match ? match[1] : '';
}

function replaceActiveToken(value: string, replacement: string) {
  return value.replace(/(^|\s)([/@][^\s]*)$/, `$1${replacement}`);
}

function parseSlashCommand(value: string) {
  const match = value.trim().match(/^\/([a-zA-Z0-9:_-]+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return { name: match[1].toLowerCase(), rest: match[2] || '' };
}

function formatUsage(usage: ReturnType<typeof useStore.getState>['claudeUsage']) {
  if (!usage) return 'No Claude usage recorded for the current app run.';

  return [
    `Total cost: $${usage.totalCostUsd.toFixed(4)}`,
    `Total tokens: ${usage.totalTokens.toLocaleString()}`,
    `Input: ${usage.inputTokens.toLocaleString()}`,
    `Output: ${usage.outputTokens.toLocaleString()}`,
    `Cache write: ${usage.cacheCreationInputTokens.toLocaleString()}`,
    `Cache read: ${usage.cacheReadInputTokens.toLocaleString()}`,
    `Calls: ${usage.calls}`,
    usage.sessionId ? `Session: ${usage.sessionId}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export default function PromptPanel() {
  const {
    project,
    prompt,
    autoMode,
    plan,
    isRunning,
    activeClaudeSessionId,
    claudeUsage,
    setPrompt,
    setAutoMode,
    setPlan,
    setContextMetrics,
    setCommandOutput,
    setIsRunning,
    setActiveClaudeSessionId,
    addClaudeUsage,
    clearRun,
    addUsedAgent,
    addStep,
    updateStep,
    addDiff,
  } = useStore();

  const [commands, setCommands] = useState<ClaudeCommand[]>([]);
  const [mentions, setMentions] = useState<MentionTarget[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  const token = activeToken(prompt);
  const trimmedPrompt = prompt.trim();
  const parsedSlashCommand = parseSlashCommand(trimmedPrompt);
  const isClaudeCommand = trimmedPrompt.startsWith('/');
  const canRunWithoutProject =
    parsedSlashCommand?.name === 'clear' ||
    parsedSlashCommand?.name === 'cost' ||
    (parsedSlashCommand?.name === 'new' && !parsedSlashCommand.rest.trim());
  const disabled = (!project && !canRunWithoutProject) || !trimmedPrompt || isRunning;

  useEffect(() => {
    if (!project?.path) {
      setCommands([]);
      return;
    }

    api.claude.commands(project.path).then((result: any) => {
      if (result.success) setCommands(result.commands || []);
    });
  }, [project?.path]);

  useEffect(() => {
    if (!project?.path || !token.startsWith('@')) {
      setMentions([]);
      return;
    }

    api.project.mentions(project.path, token.slice(1)).then((result: any) => {
      if (result.success) setMentions(result.targets || []);
    });
  }, [project?.path, token]);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (token.startsWith('/')) {
      const query = token.slice(1).toLowerCase();
      return commands
        .filter((command) => command.name.toLowerCase().includes(query))
        .slice(0, 8)
        .map((command) => ({ kind: 'command', command }));
    }

    if (token.startsWith('@')) {
      return mentions
        .slice(0, 8)
        .map((target) => ({ kind: 'mention', target }));
    }

    return [];
  }, [commands, mentions, token]);

  function applySuggestion(suggestion: Suggestion) {
    if (suggestion.kind === 'command') {
      setPrompt(replaceActiveToken(prompt, `/${suggestion.command.name} `));
    } else {
      setPrompt(replaceActiveToken(prompt, `${suggestion.target.insertText} `));
    }
    setSuggestionsOpen(false);
  }

  async function createPlan() {
    if (!project || !prompt.trim() || isClaudeCommand) return;

    clearRun();
    setIsRunning(true);
    addUsedAgent('memory');
    addUsedAgent('discover');
    addUsedAgent('context');
    addUsedAgent('planner');
    addStep({ name: 'memory', status: 'running' });
    addStep({ name: 'resources', status: 'running' });
    addStep({ name: 'discover', status: 'running' });
    addStep({ name: 'context', status: 'running' });
    addStep({ name: 'plan', status: 'running' });

    try {
      const result = await api.agent.plan(project.path, prompt.trim());
      if (!result.success) throw new Error(result.error || 'Plan failed');
      if (result.metrics) setContextMetrics(result.metrics);
      if (result.usage) addClaudeUsage(result.usage);
      updateStep('memory', {
        status: 'done',
        detail: result.metrics ? `~${result.metrics.memoryTokens} tokens` : undefined,
      });
      updateStep('resources', {
        status: 'done',
        detail: result.metrics
          ? `${result.metrics.agentsIncluded} agents, ${result.metrics.skillsIncluded} skills`
          : undefined,
      });
      updateStep('discover', {
        status: 'done',
        detail: result.metrics
          ? `${result.metrics.filesMatched} matches from ${result.metrics.filesScanned} files`
          : undefined,
      });
      updateStep('context', {
        status: 'done',
        detail: result.metrics
          ? `${result.metrics.filesIncluded}/${result.metrics.filesScanned} files, ~${result.metrics.totalTokens} ctx tokens`
          : undefined,
      });
      setPlan(result.steps || []);
      updateStep('plan', { status: 'done', detail: `${result.steps?.length || 0} steps` });
    } catch (err) {
      updateStep('memory', { status: 'error', detail: 'Plan failed' });
      updateStep('resources', { status: 'error', detail: 'Plan failed' });
      updateStep('discover', { status: 'error', detail: 'Plan failed' });
      updateStep('context', { status: 'error', detail: 'Plan failed' });
      updateStep('plan', { status: 'error', detail: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsRunning(false);
    }
  }

  async function runClaudeCommand() {
    if (!trimmedPrompt) return;

    const localCommand = parseSlashCommand(trimmedPrompt);
    if (localCommand?.name === 'clear') {
      clearRun();
      setActiveClaudeSessionId(null);
      setPrompt('');
      setSuggestionsOpen(false);
      setCommandOutput({
        command: trimmedPrompt,
        output: 'Claude context cleared. The next Claude command will start fresh unless you use /resume or /continue.',
      });
      return;
    }

    if (localCommand?.name === 'new' && !localCommand.rest.trim()) {
      clearRun();
      setActiveClaudeSessionId(null);
      setPrompt('');
      setSuggestionsOpen(false);
      setCommandOutput({
        command: trimmedPrompt,
        output: 'New Claude context ready. Type a prompt, or use /new <prompt> to create a fresh saved Claude session.',
      });
      return;
    }

    if (localCommand?.name === 'cost') {
      setCommandOutput({
        command: trimmedPrompt,
        output: formatUsage(claudeUsage),
      });
      setPrompt('');
      setSuggestionsOpen(false);
      return;
    }

    if (!project) return;

    clearRun();
    setIsRunning(true);
    addUsedAgent('claude');
    addStep({ name: 'claude_command', status: 'running', detail: trimmedPrompt });

    try {
      const result = await api.claude.runCommand(project.path, trimmedPrompt, activeClaudeSessionId);
      if (result.usage) {
        addClaudeUsage(result.usage);
        if (result.usage.sessionId) setActiveClaudeSessionId(result.usage.sessionId);
      }
      setCommandOutput({
        command: trimmedPrompt,
        output: result.output || '',
        error: result.success ? undefined : result.error || 'Claude command failed',
        args: result.args,
      });
      updateStep('claude_command', {
        status: result.success ? 'done' : 'error',
        detail: result.success ? 'Command completed' : result.error,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setCommandOutput({ command: trimmedPrompt, output: '', error: message });
      updateStep('claude_command', { status: 'error', detail: message });
    } finally {
      setIsRunning(false);
    }
  }

  async function run() {
    if (!trimmedPrompt) return;

    if (isClaudeCommand) {
      await runClaudeCommand();
      return;
    }

    if (!project) return;

    clearRun();
    setIsRunning(true);

    try {
      const result = await api.agent.run(project.path, prompt.trim(), autoMode);
      if (!result.success) throw new Error(result.error || 'Agent run failed');
      if (result.steps) setPlan(result.steps);
    } catch (err) {
      addStep({ name: 'run', status: 'error', detail: err instanceof Error ? err.message : String(err) });
      setIsRunning(false);
    }
  }

  async function implementPlan() {
    if (!project || plan.length === 0) return;

    setIsRunning(true);
    for (let index = 0; index < plan.length; index += 1) {
      const step = plan[index];
      const name = `implement_${index + 1}`;
      addUsedAgent('memory');
      addUsedAgent('discover');
      addUsedAgent('context');
      addUsedAgent('implementer');
      addUsedAgent('safety');
      addStep({ name, status: 'running', detail: step });

      try {
        const result = await api.agent.implement(project.path, step, plan);
        if (!result.success) throw new Error(result.error || 'Implementation failed');
        if (result.metrics) setContextMetrics(result.metrics);
        if (result.usage) addClaudeUsage(result.usage);
        addDiff({ step, diff: result.diff, index });
        updateStep(name, { status: 'done' });
      } catch (err) {
        updateStep(name, { status: 'error', detail: err instanceof Error ? err.message : String(err) });
        break;
      }
    }
    setIsRunning(false);
  }

  return (
    <div className="space-y-3 bg-surface-1 px-5 py-4">
      <div className="relative">
        <textarea
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            setSuggestionsOpen(true);
          }}
          onFocus={() => setSuggestionsOpen(true)}
          onKeyDown={(event) => {
            if ((event.key === 'Tab' || event.key === 'Enter') && suggestionsOpen && suggestions.length > 0) {
              event.preventDefault();
              applySuggestion(suggestions[0]);
            } else if (event.key === 'Escape') {
              setSuggestionsOpen(false);
            }
          }}
          placeholder="Describe a code change, use / for Claude commands, or @ to mention files"
          className="min-h-20 w-full resize-y rounded-md border border-border bg-surface-0 px-3 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-muted focus:border-accent"
        />

        {suggestionsOpen && suggestions.length > 0 ? (
          <div className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-md border border-border bg-surface-2 shadow-2xl">
            {suggestions.map((suggestion) => (
              <button
                type="button"
                key={
                  suggestion.kind === 'command'
                    ? `command-${suggestion.command.name}`
                    : `mention-${suggestion.target.path}`
                }
                onMouseDown={(event) => {
                  event.preventDefault();
                  applySuggestion(suggestion);
                }}
                className="flex w-full items-start gap-3 border-b border-border/70 px-3 py-2 text-left transition last:border-b-0 hover:bg-surface-3"
              >
                <span className="mt-0.5 rounded-md border border-border bg-surface-1 p-1 text-accent">
                  {suggestion.kind === 'command' ? (
                    <Terminal size={14} />
                  ) : suggestion.target.type === 'folder' ? (
                    <Folder size={14} />
                  ) : (
                    <FileText size={14} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-white">
                    {suggestion.kind === 'command'
                      ? `/${suggestion.command.name}`
                      : suggestion.target.insertText}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted">
                    {suggestion.kind === 'command'
                      ? `${suggestion.command.description} · ${suggestion.command.source}`
                      : suggestion.target.path}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={run}
          disabled={disabled}
          className="inline-flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-black transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isClaudeCommand ? <Terminal size={16} /> : <Play size={16} />}
          {isClaudeCommand ? 'Run command' : 'Run'}
        </button>
        <button
          type="button"
          onClick={createPlan}
          disabled={disabled || isClaudeCommand}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-white transition hover:border-accent hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ListChecks size={16} />
          Plan only
        </button>
        <button
          type="button"
          onClick={implementPlan}
          disabled={!project || plan.length === 0 || isRunning || isClaudeCommand}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-white transition hover:border-accent hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={16} />
          Implement plan
        </button>
        <label className="ml-auto inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={autoMode}
            onChange={(event) => setAutoMode(event.target.checked)}
            disabled={isClaudeCommand}
            className="h-4 w-4 accent-accent disabled:opacity-50"
          />
          AUTO
        </label>
      </div>
    </div>
  );
}
