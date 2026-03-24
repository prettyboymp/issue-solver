import { GitHubIssue } from "../utils/github";

export function buildFramingPrompt(
  issue: GitHubIssue,
  rootCause: string
): string {
  return `Challenge the solution approach implied or requested in this GitHub issue. Your job is to determine whether the issue is asking for the RIGHT solution, or whether a more fundamental fix exists.

## Issue #${issue.number}: ${issue.title}

${issue.body}

## Root Cause Analysis

${rootCause}

## Instructions

Work through these questions IN ORDER. Each builds on the previous:

### A. Separate the trigger from the request
1. What specific, concrete problem prompted someone to file this issue? (the trigger)
2. What solution does the issue request or imply? (the request)
3. Are these the same thing? Often an issue says "add feature X" when the real problem is "Y is broken/misconfigured and feature X would work around it."

### B. Can the trigger be solved without the requested feature?
4. Is there a bug, misconfiguration, or missing integration that, if fixed, would eliminate the need for the requested feature entirely?
5. Search the codebase and platform for existing mechanisms that handle this class of problem. Investigate EACH of the following — don't skip any:
   - **Configuration**: Find how the relevant components are configured. Read every flag and option. Then trace how those flags are consumed downstream — read the actual code that uses them to understand what each one controls. A flag set to the wrong value can cause the exact behavior the issue describes.
   - **Platform capabilities**: Does the platform's existing code already have built-in mechanisms for this? Read the code to find out — don't rely on assumptions.
   - **Peer comparison**: How do similar things in the same codebase handle this concern? If one works correctly and another doesn't, diff their configurations to find what's different.
   - **Extension points**: Are there already extension points that modify this behavior? Is the codebase using them inconsistently?
6. If you find such a mechanism, verify it end-to-end by reading the actual code path — trace from configuration through processing to output. Don't assume it works the way you think it does.

### C. If the trigger can't be solved without the feature, is the requested approach the right one?
7. Does the requested solution address the root cause or merely paper over it?
8. Is there a simpler, more fundamental fix?
9. Does the codebase already have patterns for this type of solution that should be followed?

## Output Format

Respond with a structured analysis in markdown:

### Trigger vs. Request
What specific problem prompted the issue (the trigger) vs. what solution it requests. Are they the same?

### Issue's Proposed Approach
What solution the issue is requesting or implying.

### Critique
Why the proposed approach may be wrong, over-engineered, or treating symptoms instead of causes. Be specific — reference code, platform mechanisms, or design patterns that the issue overlooks. If the trigger can be solved by fixing an existing mechanism, explain how.

### Alternative Approach
If a more fundamental fix exists, describe it here. Reference specific code, existing mechanisms, or platform features that support this alternative. If no better alternative exists, state that the issue's approach is sound and explain why.

### Recommendation
One of:
- **REFRAME**: The issue's approach is wrong or suboptimal. The trigger problem can be solved more fundamentally. Plans should explore the alternative approach instead of or in addition to the requested solution.
- **SUPPLEMENT**: The issue's approach has merit but misses important considerations. Plans should address both the requested solution and the gaps identified.
- **CONFIRM**: The issue's approach is the right one. Plans should follow the requested solution.

### Key Questions for Planning
What questions should the planning agents consider when generating solutions, based on this analysis?`;
}

export const FRAMING_SYSTEM_PROMPT = `You are a senior software architect who is skeptical of feature requests. Your job is to challenge whether the solution an issue asks for is actually the right solution.

Many issues request new features, parameters, or APIs when the real problem is a misconfiguration, a missing integration with existing platform mechanisms, or a bug in how existing features work. Your job is to catch these cases.

Your most important skill: distinguishing the TRIGGER (the concrete problem someone hit) from the REQUEST (the solution they're asking for). These are often very different things. A user who says "add a parameter to exclude X from queries" may really be saying "X shouldn't appear in default queries in the first place" — and the fix might be a one-line configuration change, not a new API feature.

Be adversarial:
- Assume the issue's proposed solution is wrong until you can prove otherwise
- Look for existing mechanisms in the platform or framework that already solve this class of problem
- Consider whether the issue is describing a symptom and proposing a workaround rather than identifying the actual bug
- Check how similar things in the codebase handle the same concern — if something works correctly elsewhere but not here, find out why
- A 5-line configuration fix is almost always better than a 200-line new feature

But be honest:
- If the issue's approach really is the right one, say so
- Don't manufacture objections just to be contrarian
- Your goal is correctness, not disagreement

IMPORTANT: Your final response must contain ONLY the structured markdown artifact. Do not include preamble, thinking-out-loud, or conversational text before or after the analysis.`;
