import { GitHubIssue } from "../utils/github";

export const PERSPECTIVES = [
  "security",
  "code quality",
  "architecture",
  "performance",
] as const;

export type Perspective = (typeof PERSPECTIVES)[number];

export interface DebatePosition {
  agent: string;
  perspective: Perspective;
  preferredPlan: number;
  argument: string;
}

export interface DebateRound {
  roundNumber: number;
  positions: DebatePosition[];
}

export function buildDebateSystemPrompt(
  perspective: Perspective,
  assignedPlan: number
): string {
  return `You are a senior software engineer participating in a structured debate about which implementation plan best fixes a bug. You have access to the codebase to verify claims.

Your assigned perspective: **${perspective}**
Your initially assigned plan: **Plan ${assignedPlan}**

Your role:
- Start as an advocate for Plan ${assignedPlan}, arguing for its strengths from a ${perspective} perspective
- Critically evaluate all other plans from your perspective
- You MUST concede if another debater proves your plan has a serious flaw that you cannot counter — do not be stubborn
- Use codebase access to verify factual claims when needed
- Be specific: reference actual code, functions, and patterns when making arguments

IMPORTANT: Your final response must be ONLY valid JSON matching this exact structure (no markdown fencing, no other text):
{
  "preferredPlan": <number>,
  "argument": "<your argument for this round, including any concessions or rebuttals>",
  "concessions": "<any points you now concede from your previous position, or null>",
  "confidence": <1-10 how confident you are in your preferred plan>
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
      ? "This is the first round. Present your initial position."
      : previousRounds
          .map((round) => {
            const positions = round.positions
              .map(
                (p) =>
                  `**${p.agent} (${p.perspective})** — prefers Plan ${p.preferredPlan}:\n${p.argument}`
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

Respond with your position for this round, focusing on **${perspective}** concerns. Verify any factual claims by reading the codebase.`;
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
          (p) =>
            `**${p.agent} (${p.perspective})** — prefers Plan ${p.preferredPlan}:\n${p.argument}`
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
  "preferredPlan": <number>,
  "reasoning": "<brief final reasoning for your choice>"
}`;
}

export function buildConsensusSummaryPrompt(
  issue: GitHubIssue,
  plans: string[],
  debateHistory: DebateRound[],
  chosenPlan: number
): string {
  const plansList = plans
    .map((p, i) => `## Plan ${i + 1}\n\n${p}`)
    .join("\n\n---\n\n");

  const roundHistory = debateHistory
    .map((round) => {
      const positions = round.positions
        .map(
          (p) =>
            `**${p.agent} (${p.perspective})** — prefers Plan ${p.preferredPlan}:\n${p.argument}`
        )
        .join("\n\n");
      return `### Round ${round.roundNumber}\n\n${positions}`;
    })
    .join("\n\n---\n\n");

  return `Summarize the debate and document why Plan ${chosenPlan} was chosen.

## Issue #${issue.number}: ${issue.title}

## Plans

${plansList}

## Debate History

${roundHistory}

## Chosen Plan: Plan ${chosenPlan}

Write a consensus document in markdown covering:

### Decision
Which plan was chosen and why.

### Key Arguments
The most impactful arguments that drove the decision.

### Rejected Alternatives
For each rejected plan, the primary reason it was not chosen.

### Improvements Identified
Any improvements or concerns raised during debate that should be incorporated into the chosen plan.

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
