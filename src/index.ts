#!/usr/bin/env node

import { solve } from "./orchestrator";

function usage(): never {
  console.error(`Usage: issue-solver --repo <owner/repo> --issue <number> --path <local-repo-path> [--artifact-root <dir>]`);
  console.error(`\nExample:`);
  console.error(`  issue-solver --repo woocommerce/woocommerce --issue 123 --path ~/projects/woocommerce`);
  return process.exit(1);
}

function parseArgs(args: string[]): {
  repo: string;
  issue: number;
  path: string;
  artifactRoot?: string;
} {
  let repo: string | undefined;
  let issue: number | undefined;
  let path: string | undefined;
  let artifactRoot: string | undefined;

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
    process.exit(1);
  }

  return { repo, issue, path, artifactRoot };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  console.log("Issue Solver - Phase 1");
  console.log("======================");

  await solve({
    repo: args.repo,
    issueNumber: args.issue,
    repoPath: args.path,
    artifactRoot: args.artifactRoot,
  });
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
