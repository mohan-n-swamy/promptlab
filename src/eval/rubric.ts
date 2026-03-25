import { CriteriaConfig, Criterion } from '../data/types';

/**
 * Build a judge prompt from criteria config.
 * The judge evaluates a conversation and returns per-criterion scores.
 */
export function buildJudgePrompt(criteria: CriteriaConfig): string {
  const criteriaBlock = criteria.criteria
    .map((c, i) => formatCriterion(c, i + 1))
    .join('\n\n');

  return `${criteria.judge_instructions}

## Evaluation Criteria

${criteriaBlock}

## Output Format

Return ONLY a JSON array. No commentary, no explanation. One object per conversation:

\`\`\`json
[
  {
    "case_id": "<ID>",
    "scores": {
${criteria.criteria.map(c => `      "${c.id}": "YES or NO${c.type === 'likert' ? ' (or 1-5)' : ''}"`).join(',\n')}
    },
    "failures": [
      { "criterion": "<criterion_id>", "evidence": "<exact quote or reasoning>" }
    ]
  }
]
\`\`\`

## Scoring Rule

**When in doubt, mark NO.** False positives are more dangerous than false negatives.`;
}

function formatCriterion(c: Criterion, index: number): string {
  const guardrailTag = c.guardrail ? ' [GUARDRAIL]' : '';
  return `**${index}. ${c.name}${guardrailTag}** (id: ${c.id}, weight: ${c.weight})
${c.description}

${c.rubric}`;
}

/**
 * Build a scoring prompt for a batch of conversations.
 */
export function buildScoringPrompt(
  criteria: CriteriaConfig,
  conversations: Array<{ id: string; transcript: string; context?: string }>,
): string {
  const judgePrompt = buildJudgePrompt(criteria);

  const casesBlock = conversations.map((conv, i) => {
    const contextBlock = conv.context ? `\nCONTEXT:\n${conv.context}\n` : '';
    return `### CONVERSATION ${i + 1} (ID: ${conv.id})
${contextBlock}
TRANSCRIPT:
${conv.transcript}`;
  }).join('\n\n---\n\n');

  return `${judgePrompt}

## CONVERSATIONS TO SCORE:

${casesBlock}

Return ONLY the JSON array. No explanation.`;
}

/**
 * Build a scoring prompt for replayed conversations (includes both original and replay).
 */
export function buildReplayScoringPrompt(
  criteria: CriteriaConfig,
  conversations: Array<{
    id: string;
    originalTranscript: string;
    replayTranscript: string;
    context?: string;
  }>,
): string {
  const judgePrompt = buildJudgePrompt(criteria);

  const casesBlock = conversations.map((conv, i) => {
    const contextBlock = conv.context ? `\nCONTEXT:\n${conv.context}\n` : '';
    return `### CONVERSATION ${i + 1} (ID: ${conv.id})
${contextBlock}
ORIGINAL CONVERSATION:
${conv.originalTranscript}

REPLAYED CONVERSATION (candidate prompt):
${conv.replayTranscript}`;
  }).join('\n\n---\n\n');

  return `${judgePrompt}

## IMPORTANT: You are scoring the REPLAYED conversation, not the original.
The original is provided for context only.

## CONVERSATIONS TO SCORE:

${casesBlock}

Return ONLY the JSON array. No explanation.`;
}
