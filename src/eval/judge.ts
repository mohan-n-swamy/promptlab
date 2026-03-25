import { complete } from '../utils/anthropic';
import { CaseScore } from '../data/types';
import { info, warn } from '../utils/logger';

/**
 * Call the judge model to score conversations.
 * Returns parsed CaseScore array.
 */
export async function judgeConversations(
  scoringPrompt: string,
  model: string,
): Promise<CaseScore[]> {
  const result = await complete({
    model,
    userPrompt: scoringPrompt,
    maxTokens: 8192,
    temperature: 0,
  });

  return parseJudgeOutput(result.content);
}

/**
 * Parse judge output JSON, handling common formatting issues.
 */
export function parseJudgeOutput(raw: string): CaseScore[] {
  // Strip markdown code fences if present
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) {
      throw new Error('Judge output must be a JSON array');
    }
    return normalizeScores(parsed);
  } catch (err: any) {
    // Try to extract JSON from the response
    const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        return normalizeScores(parsed);
      } catch {
        // fall through
      }
    }
    warn(`Failed to parse judge output: ${err.message}`);
    warn(`Raw output (first 500 chars): ${raw.slice(0, 500)}`);
    return [];
  }
}

function normalizeScores(raw: any[]): CaseScore[] {
  return raw.map(item => ({
    case_id: item.case_id ?? item.conversation_id ?? item.testCaseId ?? '',
    scores: item.scores ?? {},
    failures: item.failures ?? [],
  }));
}
