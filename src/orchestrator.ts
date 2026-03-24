import { query } from "@anthropic-ai/claude-agent-sdk";
import { GitHubIssue, fetchIssue } from "./utils/github";
import { ArtifactStore } from "./utils/artifacts";
import { buildResearchPrompt, RESEARCH_SYSTEM_PROMPT } from "./agents/research";
import { buildPlanningPrompt, PLANNING_SYSTEM_PROMPT } from "./agents/planning";
import {
  DEFAULT_PERSPECTIVES,
  Perspective,
  DebatePosition,
  DebateRound,
  buildDebateSystemPrompt,
  buildDebateRoundPrompt,
  buildVotePrompt,
  buildConsensusSummaryPrompt,
  buildRefinementPrompt,
  REFINEMENT_SYSTEM_PROMPT,
  CONSENSUS_SYSTEM_PROMPT,
} from "./agents/debate";

export interface SolverConfig {
  repo: string;
  issueNumber: number;
  repoPath: string;
  artifactRoot?: string;
  planCount: number;
  maxDebateRounds: number;
  perspectives?: string[];
}

async function runAgent(opts: {
  prompt: string;
  systemPrompt: string;
  cwd: string;
  model?: string;
  label?: string;
}): Promise<string> {
  let result = "";
  const prefix = opts.label ? `  [${opts.label}]` : "  ";

  for await (const message of query({
    prompt: opts.prompt,
    options: {
      systemPrompt: opts.systemPrompt,
      model: opts.model || "claude-sonnet-4-6",
      cwd: opts.cwd,
      allowedTools: ["Read", "Glob", "Grep", "Bash"],
      maxTurns: 30,
      permissionMode: "bypassPermissions",
    },
  })) {
    if (message.type === "assistant") {
      for (const block of message.message.content) {
        if (block.type === "tool_use") {
          const args = block.input as Record<string, unknown>;
          const summary =
            block.name === "Read"
              ? `Reading ${args.file_path}`
              : block.name === "Grep"
                ? `Searching for "${args.pattern}"`
                : block.name === "Glob"
                  ? `Finding files: ${args.pattern}`
                  : block.name === "Bash"
                    ? `Running: ${String(args.command).substring(0, 80)}`
                    : `${block.name}`;
          console.log(`${prefix} ${summary}`);
        }
      }
    }
    if (message.type === "result" && message.subtype === "success") {
      result = message.result;
    }
  }

  return result;
}

function parseDebateResponse(response: string): {
  preferredPlan: number;
  argument: string;
  confidence: number;
} {
  try {
    // Strip markdown fencing if present
    const cleaned = response.replace(/```(?:json)?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return {
      preferredPlan: parsed.preferredPlan,
      argument: parsed.argument || "",
      confidence: parsed.confidence || 5,
    };
  } catch {
    // If JSON parsing fails, try to extract the plan number from the text
    const planMatch = response.match(/preferredPlan["\s:]+(\d+)/);
    return {
      preferredPlan: planMatch ? parseInt(planMatch[1], 10) : 1,
      argument: response,
      confidence: 5,
    };
  }
}

function parseVoteResponse(response: string): number {
  try {
    const cleaned = response.replace(/```(?:json)?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return parsed.preferredPlan;
  } catch {
    const planMatch = response.match(/preferredPlan["\s:]+(\d+)/);
    return planMatch ? parseInt(planMatch[1], 10) : 1;
  }
}

function checkConvergence(positions: DebatePosition[]): number | null {
  if (positions.length === 0) return null;
  const firstPlan = positions[0].preferredPlan;
  const allAgree = positions.every((p) => p.preferredPlan === firstPlan);
  return allAgree ? firstPlan : null;
}

function tallyVotes(votes: number[]): number {
  const counts: Record<number, number> = {};
  for (const vote of votes) {
    counts[vote] = (counts[vote] || 0) + 1;
  }
  let maxCount = 0;
  let winner = votes[0];
  for (const [plan, count] of Object.entries(counts)) {
    if (count > maxCount) {
      maxCount = count;
      winner = parseInt(plan, 10);
    }
  }
  return winner;
}

function assignPerspectives(planCount: number, perspectives: string[]): Perspective[] {
  // Assign perspectives to agents, cycling through if more plans than perspectives
  const assigned: Perspective[] = [];
  for (let i = 0; i < planCount; i++) {
    assigned.push(perspectives[i % perspectives.length]);
  }
  return assigned;
}

export async function solve(config: SolverConfig): Promise<void> {
  const { repo, issueNumber, repoPath, artifactRoot, planCount, maxDebateRounds } = config;
  const perspectives = config.perspectives && config.perspectives.length > 0
    ? config.perspectives
    : DEFAULT_PERSPECTIVES;

  const store = new ArtifactStore(repo, issueNumber, artifactRoot);
  console.log(`\nArtifacts: ${store.basePath}\n`);

  // Fetch issue details
  console.log(`Fetching issue #${issueNumber} from ${repo}...`);
  let issue: GitHubIssue;
  try {
    issue = fetchIssue(repo, issueNumber);
  } catch (err) {
    console.error(`Failed to fetch issue: ${err}`);
    return;
  }

  console.log(`Issue: ${issue.title}`);
  console.log(`URL: ${issue.url}\n`);

  store.save(
    "issue.md",
    `# Issue #${issue.number}: ${issue.title}\n\n${issue.body}\n\nLabels: ${issue.labels.join(", ") || "none"}\nURL: ${issue.url}\n`
  );

  // Step 1: Research root cause
  let rootCause: string;
  const existingRootCause = store.read("root-cause.md");
  if (existingRootCause) {
    console.log("Step 1: Root cause analysis already exists, skipping.");
    rootCause = existingRootCause;
  } else {
    console.log("Step 1: Researching root cause...");
    rootCause = await runAgent({
      prompt: buildResearchPrompt(issue),
      systemPrompt: RESEARCH_SYSTEM_PROMPT,
      cwd: repoPath,
      label: "research",
    });
    store.save("root-cause.md", rootCause);
    console.log("  Root cause analysis saved.");
  }
  console.log();

  // Step 2: Generate plans
  if (planCount === 1) {
    // Single plan mode (Phase 1 behavior)
    console.log("Step 2: Generating implementation plan...");
    const plan = await runAgent({
      prompt: buildPlanningPrompt(issue, rootCause),
      systemPrompt: PLANNING_SYSTEM_PROMPT,
      cwd: repoPath,
      label: "planning",
    });
    store.save("plans/plan-1.md", plan);
    store.save("final-plan.md", plan);
    console.log("  Plan saved.\n");
    console.log("Done. (Single plan mode — no debate)");
    console.log(`\nAll artifacts saved to: ${store.basePath}`);
    return;
  }

  console.log(`Step 2: Generating ${planCount} implementation plans in parallel...`);
  const planPromises = [];
  for (let i = 1; i <= planCount; i++) {
    const existing = store.read(`plans/plan-${i}.md`);
    if (existing) {
      console.log(`  Plan ${i} already exists, skipping.`);
      planPromises.push(Promise.resolve(existing));
    } else {
      planPromises.push(
        runAgent({
          prompt: buildPlanningPrompt(issue, rootCause),
          systemPrompt: PLANNING_SYSTEM_PROMPT,
          cwd: repoPath,
          label: `plan-${i}`,
        })
      );
    }
  }

  const plans = await Promise.all(planPromises);
  for (let i = 0; i < plans.length; i++) {
    store.save(`plans/plan-${i + 1}.md`, plans[i]);
  }
  console.log(`  ${planCount} plans generated.\n`);

  // Step 3-4: Adversarial debate + consensus
  console.log(`Step 3: Adversarial debate (max ${maxDebateRounds} rounds)...`);
  const agentPerspectives = assignPerspectives(planCount, perspectives);
  const debateHistory: DebateRound[] = [];
  let chosenPlan: number | null = null;

  for (let round = 1; round <= maxDebateRounds; round++) {
    console.log(`  Round ${round}...`);

    // Determine model: Sonnet for early rounds, Opus for later
    const model = round <= 2 ? "claude-sonnet-4-6" : "claude-opus-4-6";
    if (round === 3) {
      console.log("    Escalating to Opus for deeper analysis.");
    }

    // Run all debate agents in parallel for this round
    const roundPromises = agentPerspectives.map((perspective, idx) => {
      const planNum = idx + 1;
      const agentLabel = `debate-${planNum}-${perspective}`;
      return runAgent({
        prompt: buildDebateRoundPrompt(
          issue,
          rootCause,
          plans,
          debateHistory,
          perspective
        ),
        systemPrompt: buildDebateSystemPrompt(perspective, planNum),
        cwd: repoPath,
        model,
        label: agentLabel,
      });
    });

    const rawResponses = await Promise.all(roundPromises);

    // Parse responses into positions
    const positions: DebatePosition[] = rawResponses.map((response, idx) => {
      const parsed = parseDebateResponse(response);
      return {
        agent: `Agent ${idx + 1}`,
        perspective: agentPerspectives[idx],
        preferredPlan: parsed.preferredPlan,
        argument: parsed.argument,
      };
    });

    const roundData: DebateRound = { roundNumber: round, positions };
    debateHistory.push(roundData);

    // Save round artifact
    const roundMd = positions
      .map(
        (p) =>
          `## ${p.agent} (${p.perspective}) — Plan ${p.preferredPlan}\n\n${p.argument}`
      )
      .join("\n\n---\n\n");
    store.save(`debate/round-${round}.md`, `# Debate Round ${round}\n\n${roundMd}`);

    // Log positions
    for (const p of positions) {
      console.log(`    ${p.agent} (${p.perspective}): Plan ${p.preferredPlan}`);
    }

    // Check convergence
    chosenPlan = checkConvergence(positions);
    if (chosenPlan !== null) {
      console.log(`  Consensus reached: Plan ${chosenPlan}\n`);
      break;
    }
  }

  // If no consensus, vote
  if (chosenPlan === null) {
    console.log(`  No consensus after ${maxDebateRounds} rounds. Voting...`);

    const votePromises = agentPerspectives.map((perspective, idx) => {
      return runAgent({
        prompt: buildVotePrompt(issue, plans, debateHistory),
        systemPrompt: buildDebateSystemPrompt(perspective, idx + 1),
        cwd: repoPath,
        model: "claude-opus-4-6",
        label: `vote-${idx + 1}`,
      });
    });

    const voteResponses = await Promise.all(votePromises);
    const votes = voteResponses.map(parseVoteResponse);

    for (let i = 0; i < votes.length; i++) {
      console.log(`    Agent ${i + 1} (${agentPerspectives[i]}): Plan ${votes[i]}`);
    }

    chosenPlan = tallyVotes(votes);
    console.log(`  Vote result: Plan ${chosenPlan}\n`);
  }

  // Step 4: Generate consensus summary
  console.log("Step 4: Generating consensus summary...");
  const consensus = await runAgent({
    prompt: buildConsensusSummaryPrompt(issue, plans, debateHistory, chosenPlan),
    systemPrompt: CONSENSUS_SYSTEM_PROMPT,
    cwd: repoPath,
    model: "claude-sonnet-4-6",
    label: "consensus",
  });
  store.save("debate/consensus.md", consensus);
  console.log("  Consensus summary saved.\n");

  // Step 5: Refine chosen plan
  console.log("Step 5: Refining chosen plan...");
  const refinedPlan = await runAgent({
    prompt: buildRefinementPrompt(issue, rootCause, plans[chosenPlan - 1], consensus),
    systemPrompt: REFINEMENT_SYSTEM_PROMPT,
    cwd: repoPath,
    model: "claude-opus-4-6",
    label: "refinement",
  });
  store.save("final-plan.md", refinedPlan);
  console.log("  Final plan saved.\n");

  console.log("Done.");
  console.log(`\nAll artifacts saved to: ${store.basePath}`);
}
