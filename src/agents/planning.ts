import { GitHubIssue } from "../utils/github";

export function buildPlanningPrompt(
  issue: GitHubIssue,
  rootCause: string,
  framing?: string
): string {
  const framingSection = framing
    ? `\n## Solution Framing Analysis\n\nThe following analysis challenges the issue's proposed approach and may suggest alternatives. Consider this carefully when designing your plan — you are NOT required to follow the issue's requested solution if a better one exists.\n\n${framing}\n`
    : "";

  return `Create a detailed implementation plan to fix the following GitHub issue.

## Issue #${issue.number}: ${issue.title}

${issue.body}

## Root Cause Analysis

${rootCause}
${framingSection}
## Instructions

Based on the root cause analysis${framing ? " and solution framing analysis" : ""} above, create a detailed plan for fixing this issue. The plan should be specific enough that another developer could implement it without ambiguity.

${framing ? "IMPORTANT: Do NOT blindly follow the solution the issue requests. The framing analysis may have identified a more fundamental fix. Your plan should address the actual root cause in the most appropriate way, which may differ from what the issue asks for.\n" : ""}
## Output Format

Respond with a structured plan in markdown:

### Overview
Brief description of the approach.

### Changes Required
For each file that needs to be modified:
- **File path**
- What needs to change and why
- Any new functions, classes, or methods needed

### Testing Strategy
How to verify the fix works:
- Unit tests to add/modify
- Manual testing steps
- Edge cases to consider

### Risks and Considerations
- Backward compatibility concerns
- Performance implications
- Security considerations
- Dependencies or side effects`;
}

export const PLANNING_SYSTEM_PROMPT = `You are a senior software engineer creating an implementation plan to fix a bug. You have access to the codebase and a root cause analysis.

Your plan should be:
- Specific: name exact files, functions, and line ranges where changes are needed
- Complete: cover all changes needed, including tests
- Practical: follow the project's existing patterns and conventions
- Minimal: fix the issue without unnecessary refactoring or scope creep

Read the relevant code before writing the plan to ensure accuracy.

IMPORTANT: Your final response must contain ONLY the structured markdown artifact. Do not include preamble, thinking-out-loud, or conversational text before or after the plan.`;
