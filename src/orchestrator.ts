import { query } from "@anthropic-ai/claude-agent-sdk";
import { GitHubIssue, fetchIssue } from "./utils/github";
import { ArtifactStore } from "./utils/artifacts";
import { buildResearchPrompt, RESEARCH_SYSTEM_PROMPT } from "./agents/research";
import { buildPlanningPrompt, PLANNING_SYSTEM_PROMPT } from "./agents/planning";

export interface SolverConfig {
  repo: string;
  issueNumber: number;
  repoPath: string;
  artifactRoot?: string;
}

async function runAgent(opts: {
  prompt: string;
  systemPrompt: string;
  cwd: string;
  model?: string;
}): Promise<string> {
  let result = "";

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
    if (message.type === "result" && message.subtype === "success") {
      result = message.result;
    }
  }

  return result;
}

export async function solve(config: SolverConfig): Promise<void> {
  const { repo, issueNumber, repoPath, artifactRoot } = config;

  // Initialize artifact store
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

  // Save issue details
  store.save(
    "issue.md",
    `# Issue #${issue.number}: ${issue.title}\n\n${issue.body}\n\nLabels: ${issue.labels.join(", ") || "none"}\nURL: ${issue.url}\n`
  );

  // Phase 1: Research root cause
  console.log("Step 1: Researching root cause...");
  const rootCause = await runAgent({
    prompt: buildResearchPrompt(issue),
    systemPrompt: RESEARCH_SYSTEM_PROMPT,
    cwd: repoPath,
  });

  store.save("root-cause.md", rootCause);
  console.log("  Root cause analysis saved.\n");

  // Phase 2: Generate plan (single plan for Phase 1)
  console.log("Step 2: Generating implementation plan...");
  const plan = await runAgent({
    prompt: buildPlanningPrompt(issue, rootCause),
    systemPrompt: PLANNING_SYSTEM_PROMPT,
    cwd: repoPath,
  });

  store.save("plans/plan-1.md", plan);
  store.save("final-plan.md", plan);
  console.log("  Plan saved.\n");

  console.log("Done.");
  console.log(`\nAll artifacts saved to: ${store.basePath}`);
}
