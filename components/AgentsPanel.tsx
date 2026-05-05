import { Bot, CheckCircle2, Circle, FileText, RadioTower, Sparkles } from 'lucide-react';
import { ProjectResource, useStore } from '../store';
import { activeAgentIds } from '../src/agentStatus';

function Badge({ active, used }: { active: boolean; used: boolean }) {
  if (active) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-accent/60 bg-accent/10 px-2 py-0.5 text-[11px] text-accent">
        <RadioTower size={12} />
        active
      </span>
    );
  }

  if (used) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-green-700/60 bg-green-950/30 px-2 py-0.5 text-[11px] text-green-300">
        <CheckCircle2 size={12} />
        used
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
      <Circle size={12} />
      ready
    </span>
  );
}

function FoundBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
      <Circle size={12} />
      found
    </span>
  );
}

function ResourceList({
  title,
  emptyText,
  resources,
  icon,
}: {
  title: string;
  emptyText: string;
  resources: ProjectResource[];
  icon: 'agent' | 'skill';
}) {
  const Icon = icon === 'skill' ? Sparkles : FileText;

  return (
    <section className="border-b border-border px-4 py-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</div>
        <div className="font-mono text-[11px] text-muted">{resources.length}</div>
      </div>

      {resources.length === 0 ? (
        <div className="text-sm text-muted">{emptyText}</div>
      ) : (
        <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
          {resources.map((resource) => (
            <div key={resource.id} className="rounded-md border border-border bg-surface-2 px-3 py-2">
              <div className="mb-1 flex items-center gap-2">
                <Icon size={14} className={icon === 'skill' ? 'text-accent' : 'text-muted'} />
                <div className="min-w-0 flex-1 truncate text-sm text-white">{resource.name}</div>
                <FoundBadge />
              </div>
              <div className="line-clamp-2 text-xs leading-4 text-muted">{resource.description}</div>
              <div className="mt-1 truncate font-mono text-[11px] text-muted" title={resource.path}>
                {resource.path}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function AgentsPanel() {
  const { project, availableAgents, projectAgents, projectSkills, steps, usedAgentIds } = useStore();
  const activeIds = activeAgentIds(steps);

  return (
    <>
      <section className="border-b border-border px-4 py-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Workflow Agents</div>
          <div className="font-mono text-[11px] text-muted">
            {usedAgentIds.length}/{availableAgents.length}
          </div>
        </div>

        {availableAgents.length === 0 ? (
          <div className="text-sm text-muted">No workflow agents loaded.</div>
        ) : (
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {availableAgents.map((agent) => {
              const active = activeIds.includes(agent.id);
              const used = usedAgentIds.includes(agent.id);

              return (
                <div key={agent.id} className="rounded-md border border-border bg-surface-2 px-3 py-2">
                  <div className="mb-1 flex items-center gap-2">
                    <Bot size={14} className={active ? 'text-accent' : 'text-muted'} />
                    <div className="min-w-0 flex-1 truncate text-sm text-white">{agent.name}</div>
                    <Badge active={active} used={used} />
                  </div>
                  <div className="line-clamp-2 text-xs leading-4 text-muted">{agent.description}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ResourceList
        title="Project Agents"
        emptyText={project ? 'No project agents found.' : 'Open a project to scan agents.'}
        resources={projectAgents}
        icon="agent"
      />

      <ResourceList
        title="Skills"
        emptyText={project ? 'No skills found.' : 'Open a project to scan skills.'}
        resources={projectSkills}
        icon="skill"
      />
    </>
  );
}
