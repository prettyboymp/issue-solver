import { execSync } from "child_process";

export interface GitHubIssue {
  number: number;
  title: string;
  body: string;
  labels: string[];
  state: string;
  url: string;
  repo: string;
}

export function fetchIssue(repo: string, issueNumber: number): GitHubIssue {
  const raw = execSync(
    `gh issue view ${issueNumber} --repo ${repo} --json number,title,body,labels,state,url`,
    { encoding: "utf-8" }
  );
  const data = JSON.parse(raw);
  return {
    number: data.number,
    title: data.title,
    body: data.body,
    labels: data.labels.map((l: { name: string }) => l.name),
    state: data.state,
    url: data.url,
    repo,
  };
}

export function getRepoRoot(repo: string): string | null {
  // Try to find a local checkout of the repo
  // For now, assume the user has it checked out and we can find it
  try {
    const result = execSync(`gh repo view ${repo} --json name --jq .name`, {
      encoding: "utf-8",
    }).trim();
    return result;
  } catch {
    return null;
  }
}
