# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

An Agent SDK orchestrator that investigates GitHub issues and produces validated implementation plans. Given a repo + issue number + local repo path, it runs sub-agents through: root cause research → solution framing → parallel plan generation → adversarial multi-perspective debate → consensus → plan refinement. All artifacts are saved to a configurable investigation directory (`~/.claude/investigations/` by default).

## Build & Run

```bash
npm run build          # tsc → dist/
npm start              # node dist/index.js (needs args)

# Full invocation:
node dist/index.js --repo owner/repo --issue 123 --path /local/repo/path

# Options:
#   --plans <1-4>           Number of plans (default: 3)
#   --max-rounds <n>        Max debate rounds (default: 8)
#   --perspectives <csv>    Debate perspectives (default: security,code quality,architecture,performance)
#   --interactive <steps>   Pause for review after steps (research,framing)
#   --feedback <step> <msg> Resume a paused step with feedback
#   --stop-after <step>     Stop after: research, framing, plans, debate
#   --artifact-root <dir>   Override artifact output directory
```

No test suite exists yet.

## Architecture

**Orchestrator pattern** (`src/orchestrator.ts`): The `solve()` function drives the entire pipeline. Sub-agents are Claude Agent SDK `query()` calls with tool access (Read, Glob, Grep, Bash) pointed at the target repo's working directory.

**Agent types** (all in `src/agents/`):
- **Research** (`research.ts`) — investigates root cause, outputs `root-cause.md`
- **Framing** (`framing.ts`) — adversarially challenges the issue's proposed solution, outputs `framing.md`. Separates the trigger (concrete problem) from the request (proposed fix) and looks for simpler alternatives.
- **Planning** (`planning.ts`) — generates implementation plans informed by root cause + framing (run in parallel when `planCount > 1`)
- **Debate** (`debate.ts`) — one agent per perspective (decoupled from plan count), evaluates all plans. Can advocate, propose synthesis, or reject all plans. Converges or votes.

**Model escalation**: Research/planning use Sonnet. Framing uses Opus. Debate rounds 1-2 use Sonnet, rounds 3+ escalate to Opus. Voting and refinement use Opus.

**Artifact resumability**: The orchestrator checks for existing artifacts (root-cause, framing, plans) before running agents, allowing partial reruns.

**Interactive feedback loop**: Steps flagged with `--interactive` pause (exit code 10) after saving artifacts + session IDs. The `--feedback` flag resumes the agent session with user input via the SDK's `resume` option. Session IDs are persisted in `sessions.json` in the artifact directory.

**Key types**: `GitHubIssue` (fetched via `gh` CLI), `ArtifactStore` (filesystem persistence + session ID storage), `DebatePosition`/`DebateRound` (debate state), `AgentResult` (result text + session ID).

## Design Notes

See `notes.md` for full design spec, phasing plan, and resolved questions. Phase 2 (multi-plan debate + framing + interactive feedback) is implemented. Phase 3 adds root cause interrogation loop and complexity-based plan count heuristics.
