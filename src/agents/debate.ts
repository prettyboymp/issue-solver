import { GitHubIssue } from "../utils/github";

export const DEFAULT_PERSPECTIVES = [
  "security",
  "code quality",
  "architecture",
  "performance",
];

export type Perspective = string;

export interface DebatePosition {
  agent: string;
  perspective: Perspective;
  preferredPlan: number | "none" | "synthesis";
  argument: string;
  synthesisElements?: string;
}

export interface DebateRound {
  roundNumber: number;
  positions: DebatePosition[];
}

export function buildDebateSystemPrompt(
  perspective: Perspective
): string {
  return `You are a senior software engineer participating in a structured debate about which implementation plan best fixes a bug. You have access to the codebase to verify claims.

Your assigned perspective: **${perspective}**

Your role:
- Evaluate ALL plans from a ${perspective} perspective — pick the one you think is best, or propose a synthesis
- Be specific: reference actual code, functions, and patterns when making arguments
- Use codebase access to verify factual claims when needed
- You MUST change your position if another debater proves a serious flaw you cannot counter — do not be stubborn
- You CAN propose a synthesis of good elements from multiple plans if no single plan is best overall
- You CAN reject all plans if none are viable from your perspective — but you must explain what specific blocker makes them unworkable, not just "could be better"

IMPORTANT: Your final response must be ONLY valid JSON matching this exact structure (no markdown fencing, no other text):
{
  "preferredPlan": <number, or "none" if all plans are rejected, or "synthesis" if proposing a combination>,
  "argument": "<your argument for this round, including any concessions or rebuttals>",
  "synthesisElements": "<if preferredPlan is 'synthesis', describe which elements from which plans should be combined and why — otherwise null>",
  "concessions": "<any points you now concede from your previous position, or null>",
  "confidence": <1-10 how confident you are in your position>
}`;
}

export function buildDebateRoundPrompt(
  issue: GitHubIssue,
  rootCause: string,
  plans: string[],
  previousRounds: DebateRound[],
  perspective: Perspective
): string {
  const plansList = plans
    .map((p, i) => `## Plan ${i + 1}\n\n${p}`)
    .join("\n\n---\n\n");

  const roundHistory =
    previousRounds.length === 0
      ? "This is the first round. Present your initial evaluation of all plans."
      : previousRounds
          .map((round) => {
            const positions = round.positions
              .map(
                (p) => {
                  let header = `**${p.agent} (${p.perspective})** — prefers `;
                  if (p.preferredPlan === "none") {
                    header += "none (all rejected)";
                  } else if (p.preferredPlan === "synthesis") {
                    header += "synthesis";
                  } else {
                    header += `Plan ${p.preferredPlan}`;
                  }
                  let body = `${header}:\n${p.argument}`;
                  if (p.synthesisElements) {
                    body += `\n\nSynthesis proposal: ${p.synthesisElements}`;
                  }
                  return body;
                }
              )
              .join("\n\n");
            return `### Round ${round.roundNumber}\n\n${positions}`;
          })
          .join("\n\n---\n\n");

  return `Evaluate the following implementation plans for fixing this issue.

## Issue #${issue.number}: ${issue.title}

${issue.body}

## Root Cause

${rootCause}

## Plans

${plansList}

## Debate History

${roundHistory}

Evaluate from your **${perspective}** perspective. You may:
- Advocate for a single plan
- Propose a synthesis combining the best elements of multiple plans
- Reject all plans if none are viable (explain the specific blocker)

Verify any factual claims by reading the codebase.`;
}

export function buildVotePrompt(
  issue: GitHubIssue,
  plans: string[],
  debateHistory: DebateRound[]
): string {
  const plansList = plans
    .map((p, i) => `## Plan ${i + 1}\n\n${p}`)
    .join("\n\n---\n\n");

  const roundHistory = debateHistory
    .map((round) => {
      const positions = round.positions
        .map(
          (p) => {
            const pref = p.preferredPlan === "none" ? "none" : p.preferredPlan === "synthesis" ? "synthesis" : `Plan ${p.preferredPlan}`;
            return `**${p.agent} (${p.perspective})** — prefers ${pref}:\n${p.argument}`;
          }
        )
        .join("\n\n");
      return `### Round ${round.roundNumber}\n\n${positions}`;
    })
    .join("\n\n---\n\n");

  return `The debate has reached its round limit without full consensus. Cast your final vote.

## Issue #${issue.number}: ${issue.title}

## Plans

${plansList}

## Full Debate History

${roundHistory}

IMPORTANT: Respond with ONLY valid JSON (no markdown fencing, no other text):
{
  "preferredPlan": <number, or "none", or "synthesis">,
  "reasoning": "<brief final reasoning for your choice>",
  "synthesisElements": "<if synthesis, describe the combination — otherwise null>"
}`;
}

export function buildConsensusSummaryPrompt(
  issue: GitHubIssue,
  plans: string[],
  debateHistory: DebateRound[],
  outcome: { type: "plan"; plan: number } | { type: "synthesis"; elements: string } | { type: "none"; reason: string }
): string {
  const plansList = plans
    .map((p, i) => `## Plan ${i + 1}\n\n${p}`)
    .join("\n\n---\n\n");

  const roundHistory = debateHistory
    .map((round) => {
      const positions = round.positions
        .map(
          (p) => {
            const pref = p.preferredPlan === "none" ? "none" : p.preferredPlan === "synthesis" ? "synthesis" : `Plan ${p.preferredPlan}`;
            return `**${p.agent} (${p.perspective})** — prefers ${pref}:\n${p.argument}`;
          }
        )
        .join("\n\n");
      return `### Round ${round.roundNumber}\n\n${positions}`;
    })
    .join("\n\n---\n\n");

  let outcomeSection: string;
  if (outcome.type === "plan") {
    outcomeSection = `## Chosen Plan: Plan ${outcome.plan}`;
  } else if (outcome.type === "synthesis") {
    outcomeSection = `## Outcome: Synthesis\n\nThe debate converged on a synthesized approach combining elements from multiple plans:\n\n${outcome.elements}`;
  } else {
    outcomeSection = `## Outcome: All Plans Rejected\n\nThe debate concluded that none of the proposed plans are viable:\n\n${outcome.reason}`;
  }

  return `Summarize the debate and document the outcome.

## Issue #${issue.number}: ${issue.title}

## Plans

${plansList}

## Debate History

${roundHistory}

${outcomeSection}

Write a consensus document in markdown covering:

### Decision
What was decided and why.

### Key Arguments
The most impactful arguments that drove the decision.

### Rejected Alternatives
For each rejected plan or approach, the primary reason it was not chosen.

### Improvements Identified
Any improvements or concerns raised during debate that should be incorporated.${outcome.type === "synthesis" ? "\n\n### Synthesis Details\nSpecifically which elements from which plans are combined and how they fit together." : ""}${outcome.type === "none" ? "\n\n### Blockers\nThe specific issues that make all plans unviable and what a viable plan would need to address." : ""}

IMPORTANT: Output ONLY the markdown document. No preamble or conversational text.`;
}

export function buildRefinementPrompt(
  issue: GitHubIssue,
  rootCause: string,
  chosenPlan: string,
  consensus: string
): string {
  return `Refine the chosen implementation plan based on debate findings.

## Issue #${issue.number}: ${issue.title}

${issue.body}

## Root Cause

${rootCause}

## Chosen Plan

${chosenPlan}

## Debate Consensus & Improvements

${consensus}

Produce a final, refined implementation plan that incorporates all improvements identified during the debate. The plan should be specific enough that a developer could implement it without ambiguity.

Use the same format as the original plan. Read the codebase to verify any details you're uncertain about.

IMPORTANT: Output ONLY the refined plan in markdown. No preamble or conversational text.`;
}

export const REFINEMENT_SYSTEM_PROMPT = `You are a senior software engineer producing a final implementation plan. You have access to the codebase.

Your job is to take a chosen plan and incorporate improvements identified during a multi-perspective debate. The result should be:
- Complete and self-contained (a reader should not need to reference the debate)
- More detailed and precise than the original plan
- Specific about files, functions, and line ranges
- Practical, following the project's existing patterns

IMPORTANT: Your final response must contain ONLY the structured markdown artifact. No preamble or conversational text.`;

export const CONSENSUS_SYSTEM_PROMPT = `You are a technical writer summarizing a structured debate between software engineers. Produce a clear, neutral summary that documents the decision and rationale.

IMPORTANT: Your final response must contain ONLY the structured markdown artifact. No preamble or conversational text.`;
