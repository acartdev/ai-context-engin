# ⚡ Git Dashboard — AI-Powered Git Workflow

A desktop Electron app that acts as an **AI-controlled Git workflow** with **human oversight**. Powered by Claude (Anthropic). Diff-first. Token-efficient. No chatbot.

---

## Screenshot

```
┌─────────────┬────────────────────────────────────────────────────┐
│  Sidebar    │  Prompt: "Add input validation to the login form"   │
│  ─────────  │  [ Run ]  [ Plan Only ]  [ AUTO: OFF ]              │
│  Projects   │  ────────────────────────────────────────────────── │
│  ─────────  │  DiffViewer                                         │
│  Git Hist   │  +++ b/src/auth/login.ts                            │
│  abc1234    │  @@ -12,6 +12,18 @@                                 │
│  def5678    │  + if (!email.includes('@')) throw new Error(...)    │
│  ...        │  ─────────── [ ✓ Apply ] [ ✗ Reject ] ──────────── │
│             │  Logs: discover ✔  plan ✔  implement ◐              │
└─────────────┴────────────────────────────────────────────────────┘
```

---

## Features

| Feature | Description |
|---|---|
| 🔍 **Context Discovery** | Keyword-based file finder, sends snippets (not full files) |
| 📋 **Step-by-step Planning** | Claude produces a plan first — no surprise changes |
| ⚡ **Diff-first Workflow** | Every change shown as unified diff before applying |
| ✅ **Human Approval** | Apply or reject each diff individually |
| 🔄 **Auto Mode** | Toggle for fully automated plan → implement → commit |
| 🧠 **Project Memory** | Reads `.claude/config.md` for project conventions |
| 🔐 **Safety Guards** | Blocks dangerous commands, limits diff size |
| 📜 **Git History** | Browse commits, view diffs, revert capability |
| 🖥️ **Claude Code CLI** | Uses `claude --dangerously-skip-permissions` — no API key needed |

---

## Prerequisites

- Node.js 18+
- Git installed and in PATH
- **Claude Code CLI** installed and logged in:
  ```bash
  npm install -g @anthropic-ai/claude-code
  claude login   # authenticate once
  ```

---

## Setup

```bash
# 1. Clone and install
git clone <repo>
cd git-dashboard
npm install

# 2. Start (no API key needed — uses Claude Code CLI auth)
npm start

# Optional: if claude binary is not in PATH
export CLAUDE_BIN=/path/to/claude
npm start
```

---

## Project Structure

```
git-dashboard/
├── electron/
│   ├── main.js          # Electron main process + IPC handlers
│   └── preload.js       # Secure context bridge (contextIsolation)
├── renderer/
│   └── src/
│       ├── App.tsx
│       ├── store/index.ts          # Zustand global state
│       └── components/
│           ├── Sidebar.tsx         # Project selector + git history
│           ├── PromptPanel.tsx     # Prompt input + Run/Plan/Auto
│           ├── DiffViewer.tsx      # Unified diff display + Apply/Reject
│           ├── LogsPanel.tsx       # Execution step log
│           └── EmptyState.tsx      # Welcome screen
├── agent/
│   ├── claude-client.js    # Anthropic API wrapper
│   ├── discover.js         # Keyword-based file relevance finder
│   ├── context-engine.js   # Compresses context to <3k tokens
│   ├── planner.js          # Generates step-by-step plan (no code)
│   ├── implementer.js      # Generates unified diffs per step
│   ├── fixer.js            # Generates fix diffs from error logs
│   ├── memory.js           # Reads .claude/ project memory
│   └── executor.js         # Orchestrates the full agent loop
├── git/
│   └── git-ops.js          # git log, diff, apply, commit, revert
├── utils/
│   └── safety.js           # Diff validator, command guard
├── .claude/
│   └── config.md           # Project memory (edit this for your project)
├── vite.config.js
├── tailwind.config.js
└── package.json
```

---

## How It Works

### Semi-Auto Mode (default)
```
User types prompt
    → discover (find relevant files by keyword)
    → plan (Claude produces N steps, shown to user)
    → User clicks Run
    → implement step 1 → show diff → User: Apply/Reject
    → implement step 2 → show diff → User: Apply/Reject
    → commit (with AI: prefix)
```

### Auto Mode
```
User types prompt → toggle AUTO ON → Run
    → discover → plan → implement all → apply all → commit → done
```

---

## Token Optimization

The context engine ensures Claude never sees more than needed:

- Files scored by keyword relevance to the prompt
- Only top 15 files included
- Each file: max 40-line snippet around relevant section
- Total context capped at ~3,000 tokens
- Plans and diffs kept separate (no contamination)

---

## Safety

| Check | Limit |
|---|---|
| Max files per diff | 5 |
| Max lines changed | 200 |
| Blocked: `rm -rf`, `sudo`, `git push --force`, `curl \| sh` | Always |
| `.env` / secret files | Protected |

---

## Project Memory (`.claude/`)

Add a `.claude/config.md` to any project to inject conventions into every prompt:

```markdown
# Project Memory
## Architecture
This is a Next.js app with Prisma + PostgreSQL.
## Conventions
- Use zod for all validation
- Always add JSDoc to exported functions
- Tests in __tests__ directories
```

---

## Example Prompts

```
Add rate limiting to the /api/auth/login endpoint
Refactor the UserService to use the repository pattern
Add unit tests for the calculateDiscount function
Fix the TypeScript error in src/components/Table.tsx
Extract the email sending logic into a separate EmailService class
```

---

## Build for Production

```bash
npm run build
# Output: dist-electron/
```

---

## Architecture Decisions

**Why diff-first?** Diffs are the minimal unit of change — they're reviewable, reversible, and token-efficient. Full file rewrites are dangerous and wasteful.

**Why snippet context?** Sending full files wastes tokens and degrades Claude's focus. Keyword-scored snippets give Claude exactly what it needs.

**Why Zustand?** Lightweight, zero-boilerplate state that works great with Electron's IPC event model.

**Why not Monaco?** This is not a code editor. The diff viewer is read-only, intentionally. The intelligence is in the agent, not the UI.
