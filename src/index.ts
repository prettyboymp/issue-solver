#!/usr/bin/env node

import { solve } from "./orchestrator";
import { DEFAULT_PERSPECTIVES } from "./agents/debate";

function usage(): never {
  console.error(
    `Usage: issue-solver --repo <owner/repo> --issue <number> --path <local-repo-path> [options]`
  );
  console.error(`\nOptions:`);
  console.error(`  --plans <n>              Number of plans to generate (default: 3, use 1 to skip debate)`);
  console.error(`  --max-rounds <n>         Max debate rounds before voting (default: 8)`);
  console.error(`  --perspectives <list>    Comma-separated debate perspectives`);
  console.error(`                           (default: ${DEFAULT_PERSPECTIVES.join(",")})`);
  console.error(`  --artifact-root <dir>    Root directory for artifacts`);
  console.error(`\nExample:`);
  console.error(
    `  issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce`
  );
  console.error(
    `  issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce \\`
  );
  console.error(
    `    --perspectives "security,backward compatibility,architecture,performance"`
  );
  return process.exit(1);
}

function parseArgs(args: string[]): {
  repo: string;
  issue: number;
  path: string;
  artifactRoot?: string;
  plans: number;
  maxRounds: number;
  perspectives?: string[];
} {
  let repo: string | undefined;
  let issue: number | undefined;
  let path: string | undefined;
  let artifactRoot: string | undefined;
  let plans = 3;
  let maxRounds = 8;
  let perspectives: string[] | undefined;

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--repo":
        repo = args[++i];
        break;
      case "--issue":
        issue = parseInt(args[++i], 10);
        break;
      case "--path":
        path = args[++i];
        break;
      case "--artifact-root":
        artifactRoot = args[++i];
        break;
      case "--plans":
        plans = parseInt(args[++i], 10);
        break;
      case "--max-rounds":
        maxRounds = parseInt(args[++i], 10);
        break;
      case "--perspectives":
        perspectives = args[++i].split(",").map((p) => p.trim());
        break;
      case "--help":
      case "-h":
        usage();
    }
  }

  if (!repo || !issue || !path) {
    usage();
  }

  if (isNaN(issue)) {
    console.error("Error: --issue must be a number");
    return process.exit(1);
  }

  if (plans < 1 || plans > 4) {
    console.error("Error: --plans must be between 1 and 4");
    return process.exit(1);
  }

  return { repo, issue, path, artifactRoot, plans, maxRounds, perspectives };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const activePerspectives = args.perspectives || DEFAULT_PERSPECTIVES;

  console.log("Issue Solver");
  console.log("============");
  if (args.plans > 1) {
    console.log(`Mode: ${args.plans} plans + adversarial debate (max ${args.maxRounds} rounds)`);
    console.log(`Perspectives: ${activePerspectives.join(", ")}`);
  } else {
    console.log("Mode: Single plan (no debate)");
  }

  await solve({
    repo: args.repo,
    issueNumber: args.issue,
    repoPath: args.path,
    artifactRoot: args.artifactRoot,
    planCount: args.plans,
    maxDebateRounds: args.maxRounds,
    perspectives: args.perspectives,
  });
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
