import { query } from "@anthropic-ai/claude-agent-sdk";
import { GitHubIssue, fetchIssue } from "./utils/github";
import { ArtifactStore } from "./utils/artifacts";
import { buildResearchPrompt, RESEARCH_SYSTEM_PROMPT } from "./agents/research";
import { buildPlanningPrompt, PLANNING_SYSTEM_PROMPT } from "./agents/planning";
import { buildFramingPrompt, FRAMING_SYSTEM_PROMPT } from "./agents/framing";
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
  stopAfter?: string;
  interactive?: string[];
  feedback?: { step: string; message: string };
}

interface AgentResult {
  result: string;
  sessionId: string;
}

async function runAgent(opts: {
  prompt: string;
  systemPrompt?: string;
  cwd: string;
  model?: string;
  label?: string;
  resume?: string;
}): Promise<AgentResult> {
  let result = "";
  let sessionId = "";
  const prefix = opts.label ? `  [${opts.label}]` : "  ";

  const queryOpts: Record<string, unknown> = {
    model: opts.model || "claude-sonnet-4-6",
    cwd: opts.cwd,
    allowedTools: ["Read", "Glob", "Grep", "Bash"],
    maxTurns: 30,
    permissionMode: "bypassPermissions",
  };

  if (opts.resume) {
    queryOpts.resume = opts.resume;
  }
  if (opts.systemPrompt) {
    queryOpts.systemPrompt = opts.systemPrompt;
  }

  for await (const message of query({
    prompt: opts.prompt,
    options: queryOpts as Parameters<typeof query>[0]["options"],
  })) {
    if (message.session_id) {
      sessionId = message.session_id;
    }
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

  return { result, sessionId };
}

const PAUSE_EXIT_CODE = 10;

function wrapFeedback(feedback: string): string {
  return `REVISION REQUEST

The reviewer has provided feedback on your previous analysis. You must:
1. Investigate the reviewer's points by reading relevant code
2. Produce a COMPLETE, SELF-CONTAINED updated analysis that incorporates your new findings
3. Your response must be the ENTIRE updated artifact in full — not a summary, not a conversational reply, not "nothing changed." Rewrite the whole analysis from scratch incorporating what you've learned.

Reviewer feedback:
${feedback}

REMEMBER: Your response replaces the previous artifact entirely. Output the complete updated analysis in the same structured markdown format as before.`;
}

function pauseForFeedback(step: string, artifactPath: string): never {
  console.log(`\n  Paused at "${step}" step — waiting for feedback.`);
  console.log(`  Artifact: ${artifactPath}`);
  console.log(`\n  To approve and continue: re-run the same command`);
  console.log(`  To revise: re-run with --feedback ${step} "your feedback"`);
  console.log(`  To redo from scratch: delete the artifact and re-run`);
  return process.exit(PAUSE_EXIT_CODE);
}

type DebateOutcome =
  | { type: "plan"; plan: number }
  | { type: "synthesis"; elements: string }
  | { type: "none"; reason: string };

function parseDebateResponse(response: string): {
  preferredPlan: number | "none" | "synthesis";
  argument: string;
  synthesisElements?: string;
  confidence: number;
} {
  try {
    const cleaned = response.replace(/```(?:json)?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return {
      preferredPlan: parsed.preferredPlan,
      argument: parsed.argument || "",
      synthesisElements: parsed.synthesisElements || undefined,
      confidence: parsed.confidence || 5,
    };
  } catch {
    const planMatch = response.match(/preferredPlan["\s:]+(\d+)/);
    const noneMatch = response.match(/preferredPlan["\s:]+["']none["']/);
    const synthMatch = response.match(/preferredPlan["\s:]+["']synthesis["']/);
    return {
      preferredPlan: noneMatch ? "none" : synthMatch ? "synthesis" : planMatch ? parseInt(planMatch[1], 10) : 1,
      argument: response,
      confidence: 5,
    };
  }
}

function parseVoteResponse(response: string): { plan: number | "none" | "synthesis"; synthesisElements?: string } {
  try {
    const cleaned = response.replace(/```(?:json)?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return {
      plan: parsed.preferredPlan,
      synthesisElements: parsed.synthesisElements || undefined,
    };
  } catch {
    const planMatch = response.match(/preferredPlan["\s:]+(\d+)/);
    return { plan: planMatch ? parseInt(planMatch[1], 10) : 1 };
  }
}

function checkConvergence(positions: DebatePosition[]): DebateOutcome | null {
  if (positions.length === 0) return null;
  const first = positions[0].preferredPlan;
  const allAgree = positions.every((p) => p.preferredPlan === first);
  if (!allAgree) return null;

  if (first === "none") {
    const reasons = positions.map((p) => `${p.perspective}: ${p.argument}`).join("\n");
    return { type: "none", reason: reasons };
  }
  if (first === "synthesis") {
    const elements = positions
      .map((p) => p.synthesisElements)
      .filter(Boolean)
      .join("\n\n");
    return { type: "synthesis", elements };
  }
  return { type: "plan", plan: first as number };
}

function tallyVotes(votes: { plan: number | "none" | "synthesis"; synthesisElements?: string }[]): DebateOutcome {
  const counts: Record<string, number> = {};
  for (const vote of votes) {
    const key = String(vote.plan);
    counts[key] = (counts[key] || 0) + 1;
  }

  let maxCount = 0;
  let winnerKey = String(votes[0].plan);
  for (const [key, count] of Object.entries(counts)) {
    if (count > maxCount) {
      maxCount = count;
      winnerKey = key;
    }
  }

  if (winnerKey === "none") {
    const reasons = votes.filter((v) => v.plan === "none").map((v) => v.synthesisElements || "").join("\n");
    return { type: "none", reason: reasons || "All plans rejected by majority vote." };
  }
  if (winnerKey === "synthesis") {
    const elements = votes
      .filter((v) => v.plan === "synthesis")
      .map((v) => v.synthesisElements)
      .filter(Boolean)
      .join("\n\n");
    return { type: "synthesis", elements };
  }
  return { type: "plan", plan: parseInt(winnerKey, 10) };
}

export async function solve(config: SolverConfig): Promise<void> {
  const { repo, issueNumber, repoPath, artifactRoot, planCount, maxDebateRounds, stopAfter } = config;
  const interactiveSteps = new Set(config.interactive || []);
  const perspectives = config.perspectives && config.perspectives.length > 0
    ? config.perspectives
    : DEFAULT_PERSPECTIVES;

  const shouldStop = (step: string) => {
    if (stopAfter === step) {
      console.log(`\nStopped after "${step}" step.`);
      console.log(`Artifacts saved to: ${store.basePath}`);
      return true;
    }
    return false;
  };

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
  if (config.feedback?.step === "research" && existingRootCause) {
    console.log("Step 1: Revising root cause with feedback...");
    const sessionId = store.getSession("research");
    const agentResult = await runAgent({
      prompt: wrapFeedback(config.feedback.message),
      cwd: repoPath,
      label: "research",
      resume: sessionId || undefined,
    });
    rootCause = agentResult.result;
    store.save("root-cause.md", rootCause);
    store.saveSession("research", agentResult.sessionId);
    console.log("  Root cause analysis updated.");
    if (interactiveSteps.has("research")) {
      pauseForFeedback("research", `${store.basePath}/root-cause.md`);
    }
  } else if (existingRootCause) {
    console.log("Step 1: Root cause analysis already exists, skipping.");
    rootCause = existingRootCause;
  } else {
    console.log("Step 1: Researching root cause...");
    const agentResult = await runAgent({
      prompt: buildResearchPrompt(issue),
      systemPrompt: RESEARCH_SYSTEM_PROMPT,
      cwd: repoPath,
      label: "research",
    });
    rootCause = agentResult.result;
    store.save("root-cause.md", rootCause);
    store.saveSession("research", agentResult.sessionId);
    console.log("  Root cause analysis saved.");
    if (interactiveSteps.has("research")) {
      pauseForFeedback("research", `${store.basePath}/root-cause.md`);
    }
  }
  console.log();
  if (shouldStop("research")) return;

  // Step 2: Solution framing — challenge the issue's proposed approach
  let framing: string | undefined;
  const existingFraming = store.read("framing.md");
  if (config.feedback?.step === "framing" && existingFraming) {
    console.log("Step 2: Revising solution framing with feedback...");
    const sessionId = store.getSession("framing");
    const agentResult = await runAgent({
      prompt: wrapFeedback(config.feedback.message),
      cwd: repoPath,
      model: "claude-opus-4-6",
      label: "framing",
      resume: sessionId || undefined,
    });
    framing = agentResult.result;
    store.save("framing.md", framing);
    store.saveSession("framing", agentResult.sessionId);
    console.log("  Solution framing updated.");
    if (interactiveSteps.has("framing")) {
      pauseForFeedback("framing", `${store.basePath}/framing.md`);
    }
  } else if (existingFraming) {
    console.log("Step 2: Solution framing already exists, skipping.");
    framing = existingFraming;
  } else {
    console.log("Step 2: Challenging the issue's proposed solution...");
    const agentResult = await runAgent({
      prompt: buildFramingPrompt(issue, rootCause),
      systemPrompt: FRAMING_SYSTEM_PROMPT,
      cwd: repoPath,
      model: "claude-opus-4-6",
      label: "framing",
    });
    framing = agentResult.result;
    store.save("framing.md", framing);
    store.saveSession("framing", agentResult.sessionId);
    console.log("  Solution framing saved.");
    if (interactiveSteps.has("framing")) {
      pauseForFeedback("framing", `${store.basePath}/framing.md`);
    }
  }
  console.log();
  if (shouldStop("framing")) return;

  // Step 3: Generate plans
  console.log(`Step 3: Generating ${planCount} plan${planCount > 1 ? "s" : ""} ${planCount > 1 ? "in parallel" : ""}...`);
  const planPromises: Promise<string>[] = [];
  for (let i = 1; i <= planCount; i++) {
    const existing = store.read(`plans/plan-${i}.md`);
    if (existing) {
      console.log(`  Plan ${i} already exists, skipping.`);
      planPromises.push(Promise.resolve(existing));
    } else {
      planPromises.push(
        runAgent({
          prompt: buildPlanningPrompt(issue, rootCause, framing),
          systemPrompt: PLANNING_SYSTEM_PROMPT,
          cwd: repoPath,
          label: `plan-${i}`,
        }).then((r) => r.result)
      );
    }
  }

  const plans = await Promise.all(planPromises);
  for (let i = 0; i < plans.length; i++) {
    store.save(`plans/plan-${i + 1}.md`, plans[i]);
  }
  console.log(`  ${planCount} plans generated.\n`);
  if (shouldStop("plans")) return;

  // Step 4: Adversarial debate
  console.log(`Step 4: Adversarial debate (max ${maxDebateRounds} rounds)...`);
  console.log(`  Perspectives: ${perspectives.join(", ")}`);
  console.log(`  Plans: ${planCount}`);
  const debateHistory: DebateRound[] = [];
  let outcome: DebateOutcome | null = null;

  for (let round = 1; round <= maxDebateRounds; round++) {
    console.log(`  Round ${round}...`);

    // Determine model: Sonnet for early rounds, Opus for later
    const model = round <= 2 ? "claude-sonnet-4-6" : "claude-opus-4-6";
    if (round === 3) {
      console.log("    Escalating to Opus for deeper analysis.");
    }

    // Run one agent per perspective (independent of plan count)
    const roundPromises = perspectives.map((perspective, idx) => {
      const agentLabel = `debate-${perspective}`;
      return runAgent({
        prompt: buildDebateRoundPrompt(
          issue,
          rootCause,
          plans,
          debateHistory,
          perspective
        ),
        systemPrompt: buildDebateSystemPrompt(perspective),
        cwd: repoPath,
        model,
        label: agentLabel,
      });
    });

    const rawResults = await Promise.all(roundPromises);
    const rawResponses = rawResults.map((r) => r.result);

    // Parse responses into positions
    const positions: DebatePosition[] = rawResponses.map((response, idx) => {
      const parsed = parseDebateResponse(response);
      return {
        agent: `Agent ${idx + 1}`,
        perspective: perspectives[idx],
        preferredPlan: parsed.preferredPlan,
        argument: parsed.argument,
        synthesisElements: parsed.synthesisElements,
      };
    });

    const roundData: DebateRound = { roundNumber: round, positions };
    debateHistory.push(roundData);

    // Save round artifact
    const roundMd = positions
      .map((p) => {
        const pref = p.preferredPlan === "none" ? "none (all rejected)" : p.preferredPlan === "synthesis" ? "synthesis" : `Plan ${p.preferredPlan}`;
        let entry = `## ${p.agent} (${p.perspective}) — ${pref}\n\n${p.argument}`;
        if (p.synthesisElements) {
          entry += `\n\n**Synthesis proposal:** ${p.synthesisElements}`;
        }
        return entry;
      })
      .join("\n\n---\n\n");
    store.save(`debate/round-${round}.md`, `# Debate Round ${round}\n\n${roundMd}`);

    // Log positions
    for (const p of positions) {
      const pref = p.preferredPlan === "none" ? "none" : p.preferredPlan === "synthesis" ? "synthesis" : `Plan ${p.preferredPlan}`;
      console.log(`    ${p.agent} (${p.perspective}): ${pref}`);
    }

    // Check convergence
    outcome = checkConvergence(positions);
    if (outcome !== null) {
      if (outcome.type === "plan") {
        console.log(`  Consensus reached: Plan ${outcome.plan}\n`);
      } else if (outcome.type === "synthesis") {
        console.log(`  Consensus reached: Synthesis\n`);
      } else {
        console.log(`  Consensus reached: All plans rejected\n`);
      }
      break;
    }
  }

  // If no consensus, vote
  if (outcome === null) {
    console.log(`  No consensus after ${maxDebateRounds} rounds. Voting...`);

    const votePromises = perspectives.map((perspective, idx) => {
      return runAgent({
        prompt: buildVotePrompt(issue, plans, debateHistory),
        systemPrompt: buildDebateSystemPrompt(perspective),
        cwd: repoPath,
        model: "claude-opus-4-6",
        label: `vote-${idx + 1}`,
      });
    });

    const voteResults = await Promise.all(votePromises);
    const votes = voteResults.map((r) => parseVoteResponse(r.result));

    for (let i = 0; i < votes.length; i++) {
      const pref = votes[i].plan === "none" ? "none" : votes[i].plan === "synthesis" ? "synthesis" : `Plan ${votes[i].plan}`;
      console.log(`    Agent ${i + 1} (${perspectives[i]}): ${pref}`);
    }

    outcome = tallyVotes(votes);
    if (outcome.type === "plan") {
      console.log(`  Vote result: Plan ${outcome.plan}\n`);
    } else if (outcome.type === "synthesis") {
      console.log(`  Vote result: Synthesis\n`);
    } else {
      console.log(`  Vote result: All plans rejected\n`);
    }
  }

  // Handle rejection — pause for user input
  if (outcome.type === "none") {
    console.log("  All plans were rejected by the debate agents.");
    console.log("  Reason:\n");
    console.log(`  ${outcome.reason.split("\n").join("\n  ")}`);
    store.save("debate/consensus.md", `# Debate Outcome: All Plans Rejected\n\n${outcome.reason}`);
    console.log(`\n  Artifacts saved to: ${store.basePath}`);
    console.log("  Delete plans and re-run to try new approaches, or review the rejection reasons.");
    return;
  }

  // Step 5: Generate consensus summary
  console.log("Step 5: Generating consensus summary...");
  const consensusResult = await runAgent({
    prompt: buildConsensusSummaryPrompt(issue, plans, debateHistory, outcome),
    systemPrompt: CONSENSUS_SYSTEM_PROMPT,
    cwd: repoPath,
    model: "claude-sonnet-4-6",
    label: "consensus",
  });
  store.save("debate/consensus.md", consensusResult.result);
  console.log("  Consensus summary saved.\n");

  // Step 6: Refine chosen plan
  console.log("Step 6: Refining chosen plan...");
  let planToRefine: string;
  if (outcome.type === "plan") {
    planToRefine = plans[outcome.plan - 1];
  } else {
    // Synthesis — the consensus document describes what to combine
    planToRefine = `SYNTHESIS: The debate converged on combining elements from multiple plans.\n\n${outcome.elements}\n\nSee the consensus document for details on which elements to combine.`;
  }
  const refinedResult = await runAgent({
    prompt: buildRefinementPrompt(issue, rootCause, planToRefine, consensusResult.result),
    systemPrompt: REFINEMENT_SYSTEM_PROMPT,
    cwd: repoPath,
    model: "claude-opus-4-6",
    label: "refinement",
  });
  store.save("final-plan.md", refinedResult.result);
  console.log("  Final plan saved.\n");

  console.log("Done.");
  console.log(`\nAll artifacts saved to: ${store.basePath}`);
}
