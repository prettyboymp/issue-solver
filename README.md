# Issue Solver

An AI-powered tool that investigates GitHub issues and produces validated implementation plans. Built with the [Claude Agent SDK](https://docs.anthropic.com/en/docs/agents-and-tools/claude-agent-sdk), it coordinates specialized sub-agents through research, solution framing, multi-plan generation, adversarial debate, and plan refinement to produce implementation-ready fix plans with documented rationale.

> **Status: Work in Progress** — Phase 1 (skeleton) and Phase 2 (multi-plan debate + solution framing + interactive feedback) are implemented. Phase 3 polish features (root cause interrogation, adaptive plan count heuristic) are planned.

## How It Works

Given a GitHub issue, the tool runs through up to six phases:

1. **Research** — A research agent explores the local codebase to identify the root cause, producing a structured analysis with evidence from the code.
2. **Solution Framing** — An adversarial agent challenges the issue's proposed solution, separating the trigger (the concrete problem) from the request (the proposed fix). It looks for existing mechanisms, misconfigurations, or simpler fixes that might eliminate the need for the requested feature.
3. **Plan Generation** — Multiple planning agents independently generate competing implementation plans in parallel, informed by both the root cause and the framing analysis.
4. **Adversarial Debate** — One debate agent per perspective (independent of plan count) evaluates all plans. Agents can advocate for a plan, propose a synthesis combining the best elements of multiple plans, or reject all plans if none are viable. Early rounds use Sonnet; later rounds escalate to Opus.
5. **Consensus** — Agents converge on an outcome: a specific plan, a synthesis, or rejection. If consensus isn't reached within the round limit, agents cast a final vote. A summary documents the decision, key arguments, and why alternatives were rejected.
6. **Refinement** — The chosen plan (or synthesized approach) is refined by incorporating improvements identified during the debate.

All artifacts are saved to a configurable directory for review or downstream consumption. If an artifact already exists (e.g., `root-cause.md`, individual plans), that step is skipped — allowing interrupted runs to resume without redoing work.

### Interactive Mode

Steps can be flagged as interactive with `--interactive`. When an interactive step completes, the tool pauses (exit code 10) and saves a session ID. You can then:

- **Approve**: Re-run the same command — the existing artifact is used and the next step runs
- **Revise**: Re-run with `--feedback <step> "your feedback"` — the agent resumes its session, investigates your feedback, and produces an updated artifact
- **Redo**: Delete the artifact file and re-run from scratch

This enables a human-in-the-loop workflow where you can steer the research or challenge the framing before plans are generated.

### Single Plan Mode

Use `--plans 1` for a single plan. The plan still goes through the debate step — each perspective agent reviews it, surfaces issues, and identifies improvements. Use `--plans 1 --stop-after plans` to skip the debate entirely.

## Usage

```bash
# Build
npm install
npm run build

# Run (default: 3 plans + debate)
issue-solver --repo <owner/repo> --issue <number> --path <local-repo-path>

# Interactive research + framing
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce \
  --interactive research,framing

# Send feedback to revise the research
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce \
  --interactive research,framing \
  --feedback research "look at how checkout-draft is registered and what exclude_from_search controls"

# Custom debate perspectives
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce \
  --perspectives "security,backward compatibility,architecture,performance"

# Run just through framing, then stop
issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce \
  --stop-after framing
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
| `--plans` | No | Number of plans to generate, 1-4 (default: 3) |
| `--max-rounds` | No | Max debate rounds before voting (default: 8) |
| `--perspectives` | No | Comma-separated debate perspectives (default: security,code quality,architecture,performance) |
| `--interactive` | No | Comma-separated steps to pause after for review (research, framing) |
| `--feedback` | No | Resume a paused step with feedback: `--feedback <step> "message"` |
| `--stop-after` | No | Stop after step: research, framing, plans, debate |
| `--artifact-root` | No | Directory for investigation artifacts (default: `~/.claude/investigations/`) |

## Artifact Output

```
<artifact-root>/
  └── <repo-name>/
      └── issue-<number>/
          ├── issue.md              # Fetched issue details
          ├── root-cause.md         # Root cause analysis
          ├── framing.md            # Solution framing (challenge to issue's approach)
          ├── sessions.json         # Agent session IDs for resumption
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

The orchestrator (`src/orchestrator.ts`) coordinates sub-agents via the Claude Agent SDK's `query()` function. Each agent runs with access to file reading and search tools (`Read`, `Glob`, `Grep`, `Bash`) scoped to the target repository. Sessions can be resumed via stored session IDs for the interactive feedback loop.

- **Research agent** — Investigates code paths, identifies root cause, documents evidence
- **Framing agent** — Adversarially challenges the issue's proposed solution, looks for simpler alternatives
- **Planning agents** — Create specific, minimal fix plans following project conventions
- **Debate agents** — One per perspective, evaluates all plans independently. Can advocate for a plan, propose a synthesis, or reject all plans
- **Consensus agent** — Summarizes the debate decision and rationale
- **Refinement agent** — Produces the final plan incorporating debate improvements

### Model Strategy

- **Research / Planning**: Sonnet (fast, capable)
- **Solution Framing**: Opus (deep skeptical analysis)
- **Debate rounds 1-2**: Sonnet (rapid position exploration)
- **Debate rounds 3+**: Opus (escalated for nuanced tradeoff analysis)
- **Consensus summary**: Sonnet
- **Plan refinement**: Opus (deep, precise final output)

### Planned (Phase 3)

- Root cause interrogation loop — a validator agent challenges the research agent's conclusions
- Adaptive plan count — orchestrator determines 1-4 plans based on issue complexity

## License

ISC
