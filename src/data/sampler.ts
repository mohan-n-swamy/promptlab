import { TestCase } from './types';

export interface SampleResult {
  batch: TestCase[];
  validationCases: TestCase[];
  rotatingCases: TestCase[];
}

/**
 * Select validation cases using diverse tag-based strategy.
 */
export function selectValidationCases(
  allCases: TestCase[],
  count: number,
  strategy: 'diverse' | 'worst' | 'random' | 'manual',
  manualIds?: string[],
): string[] {
  if (strategy === 'manual' && manualIds) {
    return manualIds.slice(0, count);
  }

  if (strategy === 'random') {
    const shuffled = [...allCases].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count).map(tc => tc.id);
  }

  // 'diverse' strategy: pick one from each unique tag, then fill randomly
  if (strategy === 'diverse') {
    const ids: string[] = [];
    const usedTags = new Set<string>();

    // First pass: one case per unique tag
    for (const tc of allCases) {
      if (ids.length >= count) break;
      const tags = tc.tags ?? [];
      const newTag = tags.find(t => !usedTags.has(t));
      if (newTag) {
        ids.push(tc.id);
        for (const t of tags) usedTags.add(t);
      }
    }

    // Fill remaining slots
    for (const tc of allCases) {
      if (ids.length >= count) break;
      if (!ids.includes(tc.id)) ids.push(tc.id);
    }

    return ids;
  }

  // 'worst' — just return first N (caller should sort by score first)
  return allCases.slice(0, count).map(tc => tc.id);
}

/**
 * Sample a batch of test cases: pinned validation + rotating cases.
 */
export function sampleBatch(
  allCases: TestCase[],
  validationIds: string[],
  rotatingCount: number,
  cycle: number,
): SampleResult {
  const validationCases = validationIds
    .map(id => allCases.find(tc => tc.id === id)!)
    .filter(Boolean);

  const nonValidation = allCases.filter(tc => !validationIds.includes(tc.id));
  const startIdx = (cycle * rotatingCount) % Math.max(nonValidation.length, 1);
  const rotatingCases: TestCase[] = [];

  for (let i = 0; i < rotatingCount && nonValidation.length > 0; i++) {
    rotatingCases.push(nonValidation[(startIdx + i) % nonValidation.length]);
  }

  return {
    batch: [...validationCases, ...rotatingCases],
    validationCases,
    rotatingCases,
  };
}
