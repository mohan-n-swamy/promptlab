import { CaseScore, CriteriaConfig } from '../data/types';
import { countPasses, countPassesForCases, hasGuardrailRegression, hasCriterionRegression } from '../eval/scorer';

export interface SelectionResult {
  keep: boolean;
  reason: string;
}

export interface SelectionOptions {
  minImprovement: number;
  maxRegressionPerCriterion: number;
  guardrailRegression: boolean;
}

/**
 * Decide whether to keep a mutation based on scoring results.
 */
export function shouldKeep(
  candidateResults: CaseScore[],
  baselineResults: CaseScore[],
  validationIds: string[],
  criteria: CriteriaConfig,
  options: SelectionOptions,
): SelectionResult {
  // Rule 1: No guardrail regression on validation cases
  if (!options.guardrailRegression) {
    if (hasGuardrailRegression(candidateResults, baselineResults, criteria, validationIds)) {
      return { keep: false, reason: 'Guardrail regression on validation cases' };
    }
  }

  // Rule 2: No excessive regression on any single criterion
  const { regressed, criterion } = hasCriterionRegression(
    candidateResults, baselineResults, criteria, validationIds,
    options.maxRegressionPerCriterion,
  );
  if (regressed) {
    return { keep: false, reason: `${criterion} regressed by >${(options.maxRegressionPerCriterion * 100).toFixed(0)}% on validation set` };
  }

  // Rule 3: Validation score must not drop
  const scoreableCriteria = criteria.criteria;
  const candidateValScore = countPassesForCases(candidateResults, scoreableCriteria, validationIds);
  const baselineValScore = countPassesForCases(baselineResults, scoreableCriteria, validationIds);
  if (candidateValScore < baselineValScore) {
    return { keep: false, reason: `Validation score dropped: ${candidateValScore} < ${baselineValScore}` };
  }

  // Rule 4: Total score must improve by threshold
  const candidateTotal = countPasses(candidateResults, scoreableCriteria);
  const baselineTotal = countPasses(baselineResults, scoreableCriteria);
  if (candidateTotal < baselineTotal + options.minImprovement) {
    return {
      keep: false,
      reason: `Insufficient improvement: ${candidateTotal} vs ${baselineTotal} (need +${options.minImprovement})`,
    };
  }

  return {
    keep: true,
    reason: `Score improved: ${candidateTotal} vs ${baselineTotal} (+${candidateTotal - baselineTotal}, val: ${candidateValScore}/${baselineValScore})`,
  };
}
