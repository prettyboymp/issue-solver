# Issue Solver

An AI-powered tool that investigates GitHub issues and produces validated implementation plans. Built with the [Claude Agent SDK](https://docs.anthropic.com/en/docs/agents-and-tools/claude-agent-sdk), it coordinates specialized sub-agents through research, multi-plan generation, adversarial debate, and plan refinement to produce implementation-ready fix plans with documented rationale.

> **Status: Work in Progress** — Phase 1 (skeleton) and Phase 2 (multi-plan debate) are implemented. Phase 3 polish features (root cause interrogation, adaptive plan count heuristic, resume capability) are planned.

## How It Works

Given a GitHub issue, the tool runs through up to five phases:

1. **Research** — A research agent explores the local codebase to identify the root cause, producing a structured analysis with evidence from the code.
2. **Plan Generation** — Multiple planning agents independently generate competing implementation plans in parallel.
3. **Adversarial Debate** — Debate agents, each assigned a plan and a perspective (security, code quality, architecture, performance), argue pros/cons across multiple rounds. Early rounds use Sonnet for fast exploration; later rounds escalate to Opus for deeper analysis.
4. **Consensus** — Agents converge on a chosen plan. If consensus isn't reached within the round limit, agents cast a final vote. A summary documents the decision, key arguments, and why alternatives were rejected.
5. **Refinement** — The chosen plan is refined by incorporating improvements identified during the debate.

All artifacts are saved to a configurable directory for review or downstream consumption. If an artifact already exists (e.g., `root-cause.md`, individual plans), that step is skipped — allowing interrupted runs to resume without redoing work.

### Single Plan Mode

Use `--plans 1` to skip the debate and generate a single plan directly (Phase 1 behavior).

## Usage

```bash
# Build
npm install
npm run build

# Run (default: 3 plans + debate)
issue-solver --repo <owner/repo> --issue <number> --path <local-repo-path>

# Single plan mode (no debate)
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce --plans 1

# Full debate with 4 plans
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce --plans 4
```

### Requirements

- Node.js
- [GitHub CLI](https://cli.github.com/) (`gh`) — authenticated and available on PATH
- `ANTHROPIC_API_KEY` environment variable set

### Options

| Flag | Required | Description |
|------|----------|-------------|
| `--repo` | Yes | GitHub repository (`owner/repo`) |
| `--issue` | Yes | Issue number |
| `--path` | Yes | Path to local clone of the repository |
| `--plans` | No | Number of plans to generate, 1-4 (default: 3, use 1 to skip debate) |
| `--max-rounds` | No | Max debate rounds before voting (default: 8) |
| `--artifact-root` | No | Directory for investigation artifacts (default: `~/.claude/investigations/`) |

## Artifact Output

```
<artifact-root>/
  └── <repo-name>/
      └── issue-<number>/
          ├── issue.md              # Fetched issue details
          ├── root-cause.md         # Root cause analysis
          ├── plans/
          │   ├── plan-1.md         # Implementation plans
          │   ├── plan-2.md
          │   └── plan-3.md
          ├── debate/
          │   ├── round-1.md        # Each debate round's positions
          │   ├── round-2.md
          │   └── consensus.md      # Decision + rationale
          └── final-plan.md         # Refined chosen plan
```

## Architecture

The orchestrator (`src/orchestrator.ts`) coordinates sub-agents via the Claude Agent SDK's `query()` function. Each agent runs with access to file reading and search tools (`Read`, `Glob`, `Grep`, `Bash`) scoped to the target repository.

- **Research agent** — Investigates code paths, identifies root cause, documents evidence
- **Planning agents** — Create specific, minimal fix plans following project conventions
- **Debate agents** — Each advocates for a plan from an assigned perspective, with the ability to concede when proven wrong
- **Consensus agent** — Summarizes the debate decision and rationale
- **Refinement agent** — Produces the final plan incorporating debate improvements

### Model Strategy

- **Research / Planning**: Sonnet (fast, capable)
- **Debate rounds 1-2**: Sonnet (rapid position exploration)
- **Debate rounds 3+**: Opus (escalated for nuanced tradeoff analysis)
- **Consensus summary**: Sonnet
- **Plan refinement**: Opus (deep, precise final output)

### Planned (Phase 3)

- Root cause interrogation loop — a validator agent challenges the research agent's conclusions
- Adaptive plan count — orchestrator determines 1-4 plans based on issue complexity
- Resume capability for interrupted runs

## License

ISC
