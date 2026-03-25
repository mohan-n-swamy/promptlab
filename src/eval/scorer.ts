import { CaseScore, Criterion, CriteriaConfig } from '../data/types';

/**
 * Count total YES passes across all cases and scoreable criteria.
 */
export function countPasses(results: CaseScore[], criteria: Criterion[]): number {
  let total = 0;
  for (const r of results) {
    for (const c of criteria) {
      if (r.scores[c.id] === 'YES') total++;
    }
  }
  return total;
}

/**
 * Count passes for a subset of cases (e.g., validation set).
 */
export function countPassesForCases(
  results: CaseScore[],
  criteria: Criterion[],
  caseIds: string[],
): number {
  const subset = results.filter(r => caseIds.includes(r.case_id));
  return countPasses(subset, criteria);
}

/**
 * Compute weighted score across all cases.
 */
export function computeWeightedScore(results: CaseScore[], criteria: Criterion[]): number {
  if (results.length === 0) return 0;

  let totalWeightedScore = 0;
  for (const c of criteria) {
    const yesCount = results.filter(r => r.scores[c.id] === 'YES').length;
    const applicable = results.filter(r => r.scores[c.id] !== 'N/A' && r.scores[c.id] !== undefined).length;
    if (applicable > 0) {
      totalWeightedScore += (yesCount / applicable) * c.weight;
    }
  }

  return totalWeightedScore;
}

/**
 * Compute per-criterion pass rates.
 */
export function computePassRates(
  results: CaseScore[],
  criteria: Criterion[],
): Record<string, { rate: number; yes: number; total: number }> {
  const rates: Record<string, { rate: number; yes: number; total: number }> = {};

  for (const c of criteria) {
    const yes = results.filter(r => r.scores[c.id] === 'YES').length;
    const no = results.filter(r => r.scores[c.id] === 'NO').length;
    const total = yes + no;
    rates[c.id] = {
      rate: total > 0 ? yes / total : 0,
      yes,
      total,
    };
  }

  return rates;
}

/**
 * Check if any guardrail criterion regressed.
 */
export function hasGuardrailRegression(
  candidateResults: CaseScore[],
  baselineResults: CaseScore[],
  criteria: CriteriaConfig,
  validationIds: string[],
): boolean {
  const guardrails = criteria.criteria.filter(c => c.guardrail);
  const valCandidate = candidateResults.filter(r => validationIds.includes(r.case_id));
  const valBaseline = baselineResults.filter(r => validationIds.includes(r.case_id));

  for (const g of guardrails) {
    const candidatePasses = valCandidate.filter(r => r.scores[g.id] === 'YES').length;
    const baselinePasses = valBaseline.filter(r => r.scores[g.id] === 'YES').length;
    if (candidatePasses < baselinePasses) return true;
  }

  return false;
}

/**
 * Check for per-criterion regression exceeding threshold.
 */
export function hasCriterionRegression(
  candidateResults: CaseScore[],
  baselineResults: CaseScore[],
  criteria: CriteriaConfig,
  validationIds: string[],
  maxRegression: number,
): { regressed: boolean; criterion?: string } {
  const valCandidate = candidateResults.filter(r => validationIds.includes(r.case_id));
  const valBaseline = baselineResults.filter(r => validationIds.includes(r.case_id));
  const n = valBaseline.length;
  if (n === 0) return { regressed: false };

  for (const c of criteria.criteria) {
    const baselineYes = valBaseline.filter(r => r.scores[c.id] === 'YES').length;
    const candidateYes = valCandidate.filter(r => r.scores[c.id] === 'YES').length;
    if (baselineYes - candidateYes > n * maxRegression) {
      return { regressed: true, criterion: c.id };
    }
  }

  return { regressed: false };
}

/**
 * Format a results summary table for console output.
 */
export function formatResultsTable(
  results: CaseScore[],
  criteria: CriteriaConfig,
): string {
  const rates = computePassRates(results, criteria.criteria);
  const lines: string[] = [
    'Criterion                          | Pass Rate | Count',
    '-----------------------------------|-----------|------',
  ];

  for (const c of criteria.criteria) {
    const r = rates[c.id];
    const tag = c.guardrail ? ' [G]' : '';
    const name = `${c.name}${tag}`.padEnd(35);
    const rate = r ? `${(r.rate * 100).toFixed(1)}%`.padStart(8) : '    N/A ';
    const count = r ? `${r.yes}/${r.total}` : 'N/A';
    lines.push(`${name} | ${rate} | ${count}`);
  }

  const totalPasses = countPasses(results, criteria.criteria);
  lines.push(`\nTotal passes: ${totalPasses}`);

  return lines.join('\n');
}
