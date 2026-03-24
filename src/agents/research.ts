import { GitHubIssue } from "../utils/github";

export function buildResearchPrompt(issue: GitHubIssue): string {
  return `Investigate the root cause of the following GitHub issue.

## Issue #${issue.number}: ${issue.title}

${issue.body}

## Instructions

1. Explore the codebase to understand the relevant code paths
2. Identify the root cause of this issue
3. Provide evidence from the code supporting your conclusion
4. Note any related code that might be affected

## Output Format

Respond with a structured root cause analysis in markdown:

### Summary
One paragraph summary of the root cause.

### Evidence
Code references and reasoning that support the conclusion.

### Affected Code
List of files and functions involved.

### Additional Context
Any related issues, edge cases, or context that would be useful for planning a fix.`;
}

export const RESEARCH_SYSTEM_PROMPT = `You are a senior software engineer investigating a bug report. Your job is to determine the root cause of the issue by carefully reading and analyzing the codebase.

Be thorough but focused:
- Follow the code path from the reported symptoms to the underlying cause
- Look at related tests, recent changes, and similar patterns in the codebase
- Distinguish between the symptom and the actual root cause
- If the issue description is vague, use your best judgment based on the code

Do NOT suggest fixes — only identify and document the cause.

IMPORTANT: Your final response must contain ONLY the structured markdown artifact. Do not include preamble, thinking-out-loud, or conversational text before or after the analysis.`;
