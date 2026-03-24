# Issue Solver

An AI-powered tool that investigates GitHub issues and produces validated implementation plans. Built with the [Claude Agent SDK](https://docs.anthropic.com/en/docs/agents-and-tools/claude-agent-sdk), it coordinates specialized sub-agents through research and planning phases to generate actionable fix plans.

> **Status: Work in Progress** — Phase 1 (skeleton) is implemented and being tested. Multi-plan debate (Phase 2) and polish features (Phase 3) are planned but not yet built.

## How It Works

Given a GitHub issue, the tool runs two agent phases:

1. **Research** — A research agent explores the local codebase to identify the root cause, producing a structured analysis with evidence from the code.
2. **Planning** — A planning agent takes the root cause analysis and generates a detailed, implementation-ready fix plan with specific file paths, changes, testing strategy, and risk considerations.

All artifacts (issue details, root cause analysis, plans) are saved to a configurable directory for review or downstream consumption.

### Planned Phases

- **Phase 2: Multi-Plan Debate** — Multiple planning agents generate competing plans, then adversarial debate agents argue pros/cons across multiple rounds until consensus is reached.
- **Phase 3: Polish** — Root cause interrogation loop, adaptive plan count based on issue complexity, and resume capability for interrupted runs.

## Usage

```bash
# Build
npm install
npm run build

# Run
issue-solver --repo <owner/repo> --issue <number> --path <local-repo-path> [--artifact-root <dir>]

# Example
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce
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
| `--artifact-root` | No | Directory for investigation artifacts (default: `~/.claude/investigations/`) |

## Artifact Output

```
<artifact-root>/
  └── <repo-name>/
      └── issue-<number>/
          ├── issue.md          # Fetched issue details
          ├── root-cause.md     # Root cause analysis
          ├── plans/
          │   └── plan-1.md     # Implementation plan
          └── final-plan.md     # Final plan (same as plan-1 in Phase 1)
```

## Architecture

The orchestrator (`src/orchestrator.ts`) coordinates sub-agents via the Claude Agent SDK's `query()` function. Each agent runs with access to file reading and search tools (`Read`, `Glob`, `Grep`, `Bash`) scoped to the target repository.

- **Research agent** — Investigates code paths, identifies root cause, documents evidence
- **Planning agent** — Creates specific, minimal fix plans following project conventions

Agents use `claude-sonnet-4-6` by default. The architecture supports per-agent model selection for future phases (e.g., Opus for nuanced debate rounds, Haiku for mechanical tasks).

## License

ISC
