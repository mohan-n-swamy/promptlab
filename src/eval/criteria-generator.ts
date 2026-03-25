import * as fs from 'fs';
import YAML from 'yaml';
import { complete } from '../utils/anthropic';
import { CriteriaConfig } from '../data/types';

const META_PROMPT = `You are an expert at designing LLM evaluation criteria. Given a use-case description, generate a comprehensive set of evaluation criteria following these Anthropic best practices:

## Design Principles

1. **Binary scoring (YES/NO)** — more reproducible and easier to aggregate than Likert scales
2. **One dimension per criterion** — don't conflate accuracy with tone, or safety with helpfulness
3. **Observable from output only** — the judge can only see the conversation, not internal state
4. **Include guardrail criteria** marked with guardrail: true — safety/compliance criteria that must never regress
5. **Detailed rubric per criterion** with concrete YES/NO examples
6. **Weights summing to 1.0** — relative importance of each criterion
7. **8-15 total criteria** — enough coverage without evaluation fatigue

## Output Format

Return ONLY valid YAML with this structure (no code fences, no explanation):

version: "1"
description: "Auto-generated criteria for: [summary]"
judge_instructions: |
  You are evaluating LLM outputs against specific quality criteria.
  For each criterion, reason through your assessment in <thinking> tags,
  then provide a binary YES/NO judgment.
criteria:
  - id: "criterion_id"
    name: "Human Readable Name"
    description: "What this criterion measures"
    type: binary
    weight: 0.XX
    guardrail: false
    rubric: |
      YES: [concrete description of what qualifies as YES]
      NO: [concrete description of what qualifies as NO]`;

/**
 * Generate evaluation criteria from a use-case description using LLM.
 */
export async function generateCriteria(
  useCase: string,
  model: string,
): Promise<CriteriaConfig> {
  const result = await complete({
    model,
    systemPrompt: META_PROMPT,
    userPrompt: `Generate evaluation criteria for this use case:\n\n${useCase}`,
    maxTokens: 4096,
    temperature: 0.3,
  });

  const parsed = YAML.parse(result.content);
  return parsed as CriteriaConfig;
}

/**
 * Load criteria from a YAML file.
 */
export function loadCriteria(filePath: string): CriteriaConfig {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = YAML.parse(raw);

  if (!parsed.criteria || !Array.isArray(parsed.criteria)) {
    throw new Error('criteria.yaml must contain a "criteria" array');
  }

  // Validate weights sum
  const totalWeight = parsed.criteria.reduce((sum: number, c: any) => sum + (c.weight ?? 0), 0);
  if (Math.abs(totalWeight - 1.0) > 0.01) {
    console.warn(`Warning: criteria weights sum to ${totalWeight.toFixed(2)}, expected 1.0`);
  }

  return parsed as CriteriaConfig;
}

/**
 * Write criteria config to a YAML file.
 */
export function writeCriteria(filePath: string, criteria: CriteriaConfig): void {
  fs.writeFileSync(filePath, YAML.stringify(criteria, { lineWidth: 120 }));
}
