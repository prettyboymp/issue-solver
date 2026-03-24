# Issue Solver — Design Notes

## Goal

Given a GitHub issue, produce a well-validated plan with documented rationale for why it was chosen over alternatives. All artifacts are saved to a configurable investigation directory.

**Not in scope (yet):** Issue validation/reproduction (separate Docker-based tool), implementation, PR creation, review iteration. Those can be separate skills that consume the investigation output.

## Architecture

### Orchestrator

A Claude Agent SDK app (TypeScript). Coordinates sub-agents through the investigation phases: root cause research, plan generation, adversarial debate, and plan refinement.

### Why Agent SDK (not Claude Code agents)

- Claude Code agents are fire-and-forget subprocesses — no multi-turn agent-to-agent communication
- Agent SDK supports flexible communication patterns needed for adversarial debate
- Can configure MCP servers (e.g., context-a8c) on specific agents that need them
- Natural migration path to GitHub Actions later

### Invocation

Local CLI for now: `node solve-issue.js --repo foo/bar --issue 123`

Eventually: GitHub Action triggered by issue label/event.

### MCP / Plugin Access

- Agent SDK supports MCP server configuration per-agent
- context-a8c can be connected for Slack/Linear/GitHub context
- Only give MCP access to agents that need it (e.g., research agent, not debate agents)
- Need to verify auth mechanism works outside Claude Code

## Artifact Persistence

### Directory Structure

Configurable root directory (e.g., `~/.claude/investigations/`), with sub-directories per repo and issue:

```
<root>/
  └── <repo-name>/
      └── issue-<number>/
          ├── root-cause.md
          ├── plans/
          │   ├── plan-1.md
          │   ├── plan-2.md
          │   └── plan-3.md
          ├── debate/
          │   ├── round-1.md
          │   ├── round-2.md
          │   └── consensus.md
          └── final-plan.md
```

Artifacts accumulate as the process runs. If it fails mid-way, you can see where it stopped and potentially resume.

## Flow

### Step 1: Research Root Cause
- **Agent**: Research agent
- **Input**: Issue details (from `gh`)
- **Process**: Investigates codebase to determine why the issue occurs
- **Output**: `root-cause.md` — documented cause with evidence

### Step 1b: Interrogate Root Cause (Phase 3)
- **Agent**: Interrogation agent
- **Input**: Root cause findings
- **Process**: Challenges the research agent's conclusions. If claims don't hold up, research agent goes deeper. Loop until interrogator is satisfied.
- **Output**: Updated `root-cause.md` with validated findings

### Step 2: Generate Plans
- **Agents**: 1-4 planning agents (count based on issue complexity — Phase 3 heuristic)
- **Input**: Issue details + root cause
- **Process**: Each agent independently creates a plan for fixing the issue
- **Output**: `plans/plan-N.md` for each plan

### Step 3: Adversarial Debate
- **Agents**: Multiple debate agents, each initially advocates for one plan
- **Input**: All plans + root cause + project context
- **Process**: Agents argue pros/cons from assigned perspectives (security, code quality, architecture, performance, etc.). Each starts as advocate for their plan but must concede when proven wrong. Multiple rounds mediated by orchestrator.
- **Output**: `debate/round-N.md` for each round, capturing positions and shifts

### Step 4: Consensus
- **Agents**: Same debate agents
- **Input**: Full debate history
- **Process**: Agents converge on a chosen plan
- **Output**: `debate/consensus.md` — chosen plan + rationale for selection and rejection of alternatives

### Step 5: Refine Chosen Plan
- **Agents**: Same debate agents
- **Input**: Chosen plan + debate findings
- **Process**: Incorporate improvements surfaced during debate into the chosen plan
- **Output**: `final-plan.md` — refined, implementation-ready plan

## Phasing

### Phase 1: Skeleton
- Single research agent for root cause (no interrogation loop)
- Single plan (no debate)
- Save all artifacts

### Phase 2: Multi-Plan Debate
- Multiple planning agents
- Adversarial debate system
- Consensus mechanism
- Plan refinement

### Phase 3: Polish
- Root cause interrogation loop (step 2b)
- Plan count heuristic based on issue complexity
- Resume capability for failed runs

## Resolved Questions

### context-a8c Auth
Not a blocker. The MCP server is an npm package (`@automattic/mcp-context-a8c`) invoked via `npx`. Config is a local JSON file (`~/.claude/context-a8c.json`). No OAuth or Claude Code session dependency. Agent SDK can configure it the same way.

### Model Selection
Context in the Agent SDK is local (message arrays managed by orchestrator code). Models can be switched mid-conversation — same message history can be sent to different models on different turns.

**Approach**: Adaptive model escalation.
- **Research / Planning agents**: Sonnet
- **Debate early rounds**: Sonnet (fast exploration of positions)
- **Debate later rounds**: Opus (escalate when debate gets nuanced — orchestrator detects positions shifting or subtle tradeoffs emerging)
- **Mechanical tasks** (summarizing, formatting artifacts): Haiku

This gets speed in the exploration phase and depth when it matters, without paying Opus cost for every turn.

### Debate Termination
Convergence detection with a hard cap. Orchestrator checks after each round whether all agents agree on the same plan. If so, debate ends. If the cap is reached without convergence, agents cast a final vote and majority wins. Cap should be configurable with a reasonable default (e.g., 8-10 rounds). This prevents runaway debates while still allowing thorough discussion.

