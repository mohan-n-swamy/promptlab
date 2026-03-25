import { TestCase, CriteriaConfig } from '../data/types';
import { buildReplayPrompt } from '../replay/engine';
import { buildScoringPrompt, buildReplayScoringPrompt } from '../eval/rubric';

/**
 * Build replay batch files for subagent processing.
 */
export function buildReplayBatches(
  systemPrompt: string,
  testCases: TestCase[],
  batchSize: number,
  contextBuilder?: (tc: TestCase) => string,
): string[] {
  const batches: string[] = [];
  for (let i = 0; i < testCases.length; i += batchSize) {
    const chunk = testCases.slice(i, i + batchSize);
    batches.push(buildReplayPrompt(systemPrompt, chunk, contextBuilder));
  }
  return batches;
}

/**
 * Build scoring batch files for subagent processing (baseline, no replay).
 */
export function buildBaselineScoringBatches(
  criteria: CriteriaConfig,
  testCases: TestCase[],
  batchSize: number,
): string[] {
  const batches: string[] = [];
  for (let i = 0; i < testCases.length; i += batchSize) {
    const chunk = testCases.slice(i, i + batchSize);
    const conversations = chunk.map(tc => ({
      id: tc.id,
      transcript: tc.messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n'),
      context: tc.context ? JSON.stringify(tc.context) : undefined,
    }));
    batches.push(buildScoringPrompt(criteria, conversations));
  }
  return batches;
}

/**
 * Build scoring batch files for replayed conversations.
 */
export function buildReplayScoringBatches(
  criteria: CriteriaConfig,
  testCases: TestCase[],
  replayResults: Array<{ testCaseId: string; turns: any[] }>,
  batchSize: number,
): string[] {
  const batches: string[] = [];
  for (let i = 0; i < testCases.length; i += batchSize) {
    const chunk = testCases.slice(i, i + batchSize);
    const conversations = chunk.map(tc => {
      const replay = replayResults.find(r => r.testCaseId === tc.id);
      return {
        id: tc.id,
        originalTranscript: tc.messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n'),
        replayTranscript: replay
          ? replay.turns.map((t: any) => `USER: ${t.userMessage}\nASSISTANT: ${t.assistantResponse ?? t.botResponse ?? ''}`).join('\n')
          : 'No replay available',
        context: tc.context ? JSON.stringify(tc.context) : undefined,
      };
    });
    batches.push(buildReplayScoringPrompt(criteria, conversations));
  }
  return batches;
}
