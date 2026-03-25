import { TestCase } from '../data/types';
import { complete, completeBatch } from '../utils/anthropic';
import { ReplayResult } from './types';
import YAML from 'yaml';

export interface ReplayOptions {
  model: string;
  concurrency: number;
  throttleMs: number;
  contextBuilder?: (testCase: TestCase) => string;
}

/**
 * Build a replay prompt for a batch of test cases.
 */
export function buildReplayPrompt(
  systemPrompt: string,
  testCases: TestCase[],
  contextBuilder?: (testCase: TestCase) => string,
): string {
  const casesBlock = testCases.map((tc, i) => {
    let contextBlock = '';
    if (contextBuilder) {
      contextBlock = `\nCONTEXT:\n${contextBuilder(tc)}\n`;
    } else if (tc.context) {
      contextBlock = `\nCONTEXT:\n${YAML.stringify(tc.context)}\n`;
    }

    const userMessages = tc.messages
      .filter(m => m.role === 'user')
      .map(m => m.content);

    return `### CASE ${i + 1} (ID: ${tc.id})
${contextBlock}
USER MESSAGES (respond to each in order):
${userMessages.map((m, j) => `${j + 1}. "${m}"`).join('\n')}`;
  }).join('\n\n---\n\n');

  return `You are a REPLAY ENGINE. Simulate how the system responds to conversations.

RULES:
- Respond to messages IN ORDER. Each response considers the full conversation so far.
- Follow the system prompt strictly.
- Use AVAILABLE DATA from context when provided.

## SYSTEM PROMPT:

${systemPrompt}

## TEST CASES:

${casesBlock}

## OUTPUT FORMAT:

Return a JSON array with one object per test case:

\`\`\`json
[
  {
    "testCaseId": "uuid",
    "turns": [
      { "userMessage": "...", "assistantResponse": "...", "action": "respond" }
    ],
    "finalAction": "completed"
  }
]
\`\`\`

Return ONLY the JSON array.`;
}

/**
 * Replay test cases against a candidate prompt using the API.
 */
export async function replayBatch(
  systemPrompt: string,
  testCases: TestCase[],
  options: ReplayOptions,
): Promise<ReplayResult[]> {
  const prompt = buildReplayPrompt(systemPrompt, testCases, options.contextBuilder);

  const result = await complete({
    model: options.model,
    userPrompt: prompt,
    maxTokens: 8192,
    temperature: 0.3,
  });

  return parseReplayOutput(result.content);
}

/**
 * Replay all test cases in parallel chunks.
 */
export async function replayAll(
  systemPrompt: string,
  testCases: TestCase[],
  chunkSize: number,
  options: ReplayOptions,
): Promise<ReplayResult[]> {
  const chunks: TestCase[][] = [];
  for (let i = 0; i < testCases.length; i += chunkSize) {
    chunks.push(testCases.slice(i, i + chunkSize));
  }

  const prompts = chunks.map(chunk =>
    buildReplayPrompt(systemPrompt, chunk, options.contextBuilder)
  );

  const results = await completeBatch(
    prompts.map(p => ({
      model: options.model,
      userPrompt: p,
      maxTokens: 8192,
      temperature: 0.3,
    })),
    options.concurrency,
    options.throttleMs,
  );

  const allReplays: ReplayResult[] = [];
  for (const r of results) {
    allReplays.push(...parseReplayOutput(r.content));
  }

  return allReplays;
}

function parseReplayOutput(raw: string): ReplayResult[] {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(item => ({
      testCaseId: item.testCaseId ?? item.case_id ?? '',
      turns: (item.turns ?? []).map((t: any) => ({
        userMessage: t.userMessage ?? t.user ?? '',
        assistantResponse: t.assistantResponse ?? t.botResponse ?? t.response ?? '',
        action: t.action ?? t.botAction,
      })),
      finalAction: item.finalAction,
    }));
  } catch {
    const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        // fall through
      }
    }
    return [];
  }
}
