# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

An Agent SDK orchestrator that investigates GitHub issues and produces validated implementation plans. Given a repo + issue number + local repo path, it runs sub-agents through: root cause research → parallel plan generation → adversarial multi-perspective debate → consensus → plan refinement. All artifacts are saved to a configurable investigation directory (`~/.claude/investigations/` by default).

## Build & Run

```bash
npm run build          # tsc → dist/
npm start              # node dist/index.js (needs args)

# Full invocation:
node dist/index.js --repo owner/repo --issue 123 --path /local/repo/path

# Options:
#   --plans <1-4>           Number of plans (default: 3, use 1 to skip debate)
#   --max-rounds <n>        Max debate rounds (default: 8)
#   --perspectives <csv>    Debate perspectives (default: security,code quality,architecture,performance)
#   --artifact-root <dir>   Override artifact output directory
```

No test suite exists yet.

## Architecture

**Orchestrator pattern** (`src/orchestrator.ts`): The `solve()` function drives the entire pipeline. Sub-agents are Claude Agent SDK `query()` calls with tool access (Read, Glob, Grep, Bash) pointed at the target repo's working directory.

**Agent types** (all in `src/agents/`):
- **Research** — investigates root cause, outputs `root-cause.md`
- **Planning** — generates implementation plans (run in parallel when `planCount > 1`)
- **Debate** — adversarial multi-round debate where each agent advocates for a plan from an assigned perspective, then converges or votes

**Model escalation**: Research/planning use Sonnet. Debate rounds 1-2 use Sonnet, rounds 3+ escalate to Opus. Voting and refinement use Opus.

**Artifact resumability**: The orchestrator checks for existing artifacts (root-cause, plans) before running agents, allowing partial reruns.

**Key types**: `GitHubIssue` (fetched via `gh` CLI), `ArtifactStore` (filesystem persistence), `DebatePosition`/`DebateRound` (debate state).

## Design Notes

See `notes.md` for full design spec, phasing plan, and resolved questions. Currently implementing Phase 2 (multi-plan debate). Phase 3 adds root cause interrogation loop and complexity-based plan count heuristics.
