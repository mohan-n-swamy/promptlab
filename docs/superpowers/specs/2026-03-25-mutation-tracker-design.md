# Mutation Performance Tracker — Design Spec

**Date:** 2026-03-25
**Status:** Approved
**Scope:** PromptLab core + autoprompt integration

## Problem

Mutations are selected round-robin (`mutationIndex % MUTATION_TYPES.length`). This wastes cycles on mutation types that rarely work and doesn't learn from experience. Each new project starts from zero.

## Solution

A global mutation performance tracker that:
1. Records accept/reject outcomes per mutation type per section
2. Accumulates knowledge across all projects and runs
3. Uses Bayesian-weighted selection instead of round-robin
4. Ships with baked-in priors from autoprompt's production experience

## Data Model

### `~/.promptlab/mutation_stats.json` (live tracker, updated every cycle)

```json
{
  "version": 1,
  "updatedAt": "2026-03-25T11:45:00Z",
  "global": {
    "reword": { "attempts": 14, "accepts": 5, "totalImprovement": 12.0 },
    "add_cot": { "attempts": 3, "accepts": 2, "totalImprovement": 8.0 }
  },
  "bySection": {
    "STATIC_PLAYBOOK": {
      "add_example": { "attempts": 4, "accepts": 3, "totalImprovement": 9.0 },
      "reorder": { "attempts": 2, "accepts": 0, "totalImprovement": 0.0 }
    },
    "STATIC_ROUTING_RULES": {
      "explicit_routing": { "attempts": 3, "accepts": 2, "totalImprovement": 6.0 }
    }
  }
}
```

### `data/mutation_priors.json` (baked-in, read-only, ships with PromptLab)

Same schema as `mutation_stats.json`. Seeded from autoprompt's 22+ cycles of production experience. Updated manually when significant new data is available.

## Selection Algorithm

```
For section S, mutation M:

sectionStats = bySection[S][M]  // section-specific (may not exist)
globalStats  = global[M]        // cross-section (may not exist)
priorStats   = priors.global[M] // baked-in (always exists for known mutations)

# Cascade: section > global > prior
attempts = section.attempts + global.attempts + prior.attempts
accepts  = section.accepts  + global.accepts  + prior.accepts

# Bayesian-smoothed success rate (Beta distribution posterior mean)
weight(M) = (accepts + 1) / (attempts + 2)

# Selection: weighted random sampling across all eligible mutations
# Higher-weight mutations picked more often, but all get explored
```

**Weight behavior:**
- New mutation, no data: weight = 1/2 = 0.50 (fair trial)
- 8/10 accepted: weight = 9/12 = 0.75 (picked ~1.5x more than baseline)
- 1/10 accepted: weight = 2/12 = 0.17 (picked rarely, never zero)
- 5/10 accepted: weight = 6/12 = 0.50 (neutral)

## Components

### New Files

| File | Purpose |
|------|---------|
| `src/tracker/types.ts` | `MutationRecord`, `TrackerData` interfaces |
| `src/tracker/mutation-tracker.ts` | Core class: load, save, update, select, rank |
| `data/mutation_priors.json` | Baked-in priors from autoprompt |

### Modified Files

| File | Change |
|------|--------|
| `src/prompt/types.ts` | Add 5 new mutation types |
| `src/loop/runner.ts` | Replace round-robin with `tracker.selectMutation()`, call `tracker.record()` after decision |
| `src/subagent/orchestrator.ts` | Same: replace round-robin, add recording |
| `src/data/types.ts` | Remove `mutationIndex` from `OptimizationState` (no longer needed) |

### Autoprompt Changes

| File | Change |
|------|--------|
| `today/helpers.ts` | Replace `getNextTarget()` round-robin with tracker-based selection, add `recordResult()` |
| `today/prompts.ts` | Add 5 new mutation descriptions |
| `prompt/mutator.ts` | Add 5 new mutation descriptions |

## API

```typescript
interface MutationRecord {
  attempts: number;
  accepts: number;
  totalImprovement: number;
}

interface TrackerData {
  version: number;
  updatedAt: string;
  global: Record<string, MutationRecord>;
  bySection: Record<string, Record<string, MutationRecord>>;
}

class MutationTracker {
  constructor(priorsPath: string, statsPath?: string)
  // statsPath defaults to ~/.promptlab/mutation_stats.json

  // Weighted random selection from eligible mutations for a section
  selectMutation(section: string, eligible: string[]): string

  // Record outcome after a cycle's accept/reject decision
  record(mutation: string, section: string, accepted: boolean, improvement: number): void

  // Full stats for reporting/debugging
  getStats(): TrackerData

  // Ranked list of mutations by weight, optionally filtered by section
  getRanking(section?: string): Array<{
    mutation: string;
    weight: number;
    attempts: number;
    accepts: number;
    avgImprovement: number;
  }>

  // Backfill from existing results.jsonl files
  static backfillFromResults(resultsPath: string, tracker: MutationTracker): void
}
```

## 5 New Mutation Types

Added to both PromptLab and autoprompt:

| Type | Description |
|------|-------------|
| `generate_knowledge_first` | Add a pre-reasoning step that generates relevant domain knowledge or facts before applying them to the task |
| `rephrase_before_respond` | Add instructions for the model to rephrase the user's input in its own words before generating a response, reducing misinterpretation |
| `system2_attention` | Add instructions to identify and discard irrelevant context or distractors before reasoning about the core task |
| `skeleton_then_detail` | Add instructions to first outline the response structure as a skeleton, then fill each section with substantive detail |
| `step_back_abstraction` | Add instructions to derive high-level principles or abstractions from the specific problem before reasoning toward a solution |

## PARTIAL_MUTATIONS Update

For sections with limited optimization (can reword, cannot change semantics), expand the allowed set:
- Current: `['reword', 'positive_reframe', 'add_context_why']`
- New: `['reword', 'positive_reframe', 'add_context_why', 'self_critique', 'rephrase_before_respond']`

## Migration / Backfill

On first run, if `~/.promptlab/mutation_stats.json` doesn't exist:
1. Create it with empty global/bySection
2. If autoprompt's `.autoresearch-today/results.jsonl` exists, backfill from it
3. Merge with baked-in priors for selection

## Integration Points

### PromptLab Runner (runner.ts)

```typescript
// Before loop
const tracker = new MutationTracker(priorsPath);

// In loop — replace mutationIndex logic
const mutationType = tracker.selectMutation(sectionName, eligibleMutations);

// After decision
tracker.record(mutationType, sectionName, decision.keep, candidateTotal - batchBaselineTotal);
```

### PromptLab Orchestrator (orchestrator.ts)

Same pattern. The orchestrator's `prepare()` and `buildMutation()` methods use `tracker.selectMutation()` instead of `MUTATION_TYPES[index % len]`.

### Autoprompt helpers.ts

```typescript
import { MutationTracker } from 'promptlab/tracker';
// or duplicate the class if autoprompt can't import from promptlab

// Replace getNextTarget()
export function getNextTarget(state, tracker): { section, mutationType } {
  const section = OPTIMIZABLE_SECTIONS[state.sectionIndex % OPTIMIZABLE_SECTIONS.length];
  const eligible = PARTIAL_SECTIONS.has(section) ? PARTIAL_MUTATIONS : MUTATION_TYPES;
  const mutationType = tracker.selectMutation(section, eligible);
  return { section, mutationType };
}
```

### Reporting

At end of optimization run, print mutation rankings:
```
Mutation Performance (this run + global):
  add_example      0.72  (13/18 accepted, avg +2.1)
  explicit_routing 0.67  (6/9 accepted, avg +1.8)
  add_cot          0.60  (5/8 accepted, avg +1.5)
  reword           0.45  (8/18 accepted, avg +0.8)
  reorder          0.25  (2/8 accepted, avg +0.3)
```

## Testing

- Unit test `selectMutation` with known weights → verify distribution matches
- Unit test `record` → verify stats file updated correctly
- Unit test merge logic: priors + global + section cascade
- Integration test: run 100 selections, verify higher-weight mutations picked proportionally more
- Edge case: empty stats file, missing section data, unknown mutation type
