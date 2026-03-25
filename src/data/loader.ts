import * as fs from 'fs';
import { z } from 'zod';
import { TestCase } from './types';

const TestMessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
});

const TestCaseSchema = z.object({
  id: z.string(),
  messages: z.array(TestMessageSchema).min(1),
  context: z.record(z.unknown()).optional(),
  expected: z.object({
    response: z.string().optional(),
    action: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }).optional(),
  metadata: z.record(z.unknown()).optional(),
  tags: z.array(z.string()).optional(),
});

/**
 * Load and validate test cases from a JSON file.
 */
export function loadTestCases(filePath: string): TestCase[] {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error(`Test cases file must contain a JSON array, got ${typeof parsed}`);
  }

  const results: TestCase[] = [];
  const errors: string[] = [];

  for (let i = 0; i < parsed.length; i++) {
    const result = TestCaseSchema.safeParse(parsed[i]);
    if (result.success) {
      results.push(result.data as TestCase);
    } else {
      errors.push(`Case ${i} (${parsed[i]?.id ?? 'no id'}): ${result.error.issues.map(e => e.message).join(', ')}`);
    }
  }

  if (errors.length > 0) {
    console.warn(`Warning: ${errors.length} test cases had validation issues:`);
    for (const e of errors.slice(0, 5)) console.warn(`  ${e}`);
    if (errors.length > 5) console.warn(`  ... and ${errors.length - 5} more`);
  }

  if (results.length === 0) {
    throw new Error('No valid test cases found');
  }

  return results;
}
