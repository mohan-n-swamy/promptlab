import Anthropic from '@anthropic-ai/sdk';
import pLimit from 'p-limit';

let client: Anthropic | null = null;

export function getClient(): Anthropic {
  if (!client) {
    client = new Anthropic();
  }
  return client;
}

export interface CompletionOpts {
  model: string;
  systemPrompt?: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
}

export interface CompletionResult {
  content: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Single completion call with retry logic.
 */
export async function complete(opts: CompletionOpts): Promise<CompletionResult> {
  const anthropic = getClient();
  const maxRetries = 3;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const messages: Anthropic.MessageParam[] = [
        { role: 'user', content: opts.userPrompt },
      ];

      const response = await anthropic.messages.create({
        model: opts.model,
        max_tokens: opts.maxTokens ?? 4096,
        temperature: opts.temperature ?? 0.7,
        system: opts.systemPrompt,
        messages,
      });

      const textBlock = response.content.find(b => b.type === 'text');
      return {
        content: textBlock?.text ?? '',
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    } catch (err: any) {
      lastError = err;
      if (err.status === 429 || err.status === 529) {
        const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('Max retries exceeded');
}

/**
 * Run multiple completions in parallel with concurrency limit.
 */
export async function completeBatch(
  items: CompletionOpts[],
  concurrency: number,
  throttleMs: number = 0,
): Promise<CompletionResult[]> {
  const limit = pLimit(concurrency);

  const tasks = items.map((item, i) =>
    limit(async () => {
      if (throttleMs > 0 && i > 0) {
        await new Promise(r => setTimeout(r, throttleMs));
      }
      return complete(item);
    })
  );

  return Promise.all(tasks);
}
