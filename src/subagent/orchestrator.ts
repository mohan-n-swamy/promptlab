import * as fs from 'fs';
import * as path from 'path';
import { PromptLabConfig } from '../config/schema';
import { TestCase, CaseScore, CriteriaConfig } from '../data/types';
import { ParsedPrompt, MUTATION_TYPES } from '../prompt/types';
import { parsePrompt, getSectionNames, replaceSection } from '../prompt/parser';
import { assemblePrompt } from '../prompt/assembler';
import { loadCriteria } from '../eval/criteria-generator';
import { parseJudgeOutput } from '../eval/judge';
import { countPasses, countPassesForCases, formatResultsTable } from '../eval/scorer';
import { StateManager } from '../loop/state';
import { shouldKeep } from '../loop/selection';
import { sampleBatch, selectValidationCases } from '../data/sampler';
import { buildReplayBatches, buildReplayScoringBatches } from './batch-builder';
import { info, warn } from '../utils/logger';
import { MutationTracker } from '../tracker/mutation-tracker';
import { PROMPT_ENGINEERING_REFERENCE } from '../eval/prompt-engineering-reference';

/**
 * Subagent orchestrator — phase-based CLI for external agent execution.
 */
export class SubagentOrchestrator {
  private config: PromptLabConfig;
  private state: StateManager;
  private criteria: CriteriaConfig;
  private testCases: TestCase[];
  private parsed: ParsedPrompt;
  private optimizableSections: string[];
  private contextBuilder?: (tc: TestCase) => string;
  private tracker: MutationTracker;

  constructor(config: PromptLabConfig) {
    this.config = config;
    this.state = new StateManager(config.output.dir);
    const priorsPath = path.join(__dirname, '..', '..', 'data', 'mutation_priors.json');
    this.tracker = new MutationTracker(priorsPath);
    this.criteria = loadCriteria(config.criteria.path);
    this.testCases = JSON.parse(fs.readFileSync(config.test_cases.path, 'utf-8'));
    this.parsed = parsePrompt(config.prompt.path, {
      format: config.prompt.format,
      delimiters: config.prompt.delimiters,
    });

    const frozen = new Set(config.prompt.frozen_sections);
    const allNames = getSectionNames(this.parsed);
    const primary = config.prompt.primary_sections.filter(s => !frozen.has(s) && allNames.includes(s));
    const secondary = allNames.filter(s => !frozen.has(s) && !primary.includes(s));
    this.optimizableSections = primary.length > 0 ? [...primary, ...secondary] : allNames.filter(s => !frozen.has(s));

    if (config.context.builder) {
      const mod = require(config.context.builder);
      this.contextBuilder = mod.buildContext ?? mod.default;
    }
  }

  /**
   * Initialize: parse prompt, select validation cases, write state.
   */
  init(): void {
    const fullPrompt = assemblePrompt(this.parsed);

    this.state.writePrompt(fullPrompt);
    this.state.writeBestPrompt(fullPrompt);
    this.state.writeFile('original_prompt.txt', fullPrompt);

    for (const section of this.parsed.sections) {
      this.state.writeSection(section.name, section.content);
    }

    const validationIds = selectValidationCases(
      this.testCases,
      this.config.test_cases.validation.count,
      this.config.test_cases.validation.strategy,
      this.config.test_cases.validation.manual_ids,
    );

    this.state.writeState({
      cycle: 0,
      sectionIndex: 0,
      mutationIndex: 0,
      consecutiveRejects: 0,
      bestScore: 0,
      baselineScore: 0,
      validationCaseIds: validationIds,
      totalCases: this.testCases.length,
      batchSize: this.config.test_cases.batch.size,
    });
    this.state.initResults();

    info(`Initialized: ${this.testCases.length} cases, ${this.parsed.sections.length} sections`);
    info(`Validation IDs: ${validationIds.join(', ')}`);
    info(`Optimizable sections: ${this.optimizableSections.join(', ')}`);
  }

  /**
   * Prepare: select batch, determine mutation target.
   */
  prepare(): void {
    const optState = this.state.readState();
    const section = this.optimizableSections[optState.sectionIndex % this.optimizableSections.length];
    const eligible = MUTATION_TYPES as unknown as string[];
    const mutationType = this.tracker.selectMutation(section, eligible);

    const rotatingCount = this.config.test_cases.batch.size - this.config.test_cases.validation.count;
    const { batch } = sampleBatch(this.testCases, optState.validationCaseIds, rotatingCount, optState.cycle);

    // Store selected mutation in state for buildMutation to use
    this.state.writeFile('current_mutation.txt', mutationType);

    info(JSON.stringify({
      phase: 'prepare',
      cycle: optState.cycle,
      section,
      mutationType,
      batchSize: batch.length,
    }, null, 2));
  }

  /**
   * Build mutation prompt file for external agent.
   */
  buildMutation(): void {
    const optState = this.state.readState();
    const section = this.optimizableSections[optState.sectionIndex % this.optimizableSections.length];
    const mutationType = this.state.fileExists('current_mutation.txt')
      ? this.state.readFile('current_mutation.txt').trim()
      : this.tracker.selectMutation(section, MUTATION_TYPES as unknown as string[]);
    const sectionContent = this.state.readSection(section);
    const prompt = this.state.readPrompt();
    const otherContext = prompt.replace(sectionContent, '[TARGET SECTION REMOVED]');

    // Load baseline or previous cycle scores for worst-case analysis
    let failures: Array<{ caseId: string; failureReasons: string[] }> = [];
    try {
      const baselineScores: CaseScore[] = this.state.readBaselineScores();
      const worst = baselineScores
        .map(r => ({ ...r, totalPasses: Object.values(r.scores).filter(v => v === 'YES').length }))
        .sort((a, b) => a.totalPasses - b.totalPasses)
        .slice(0, 5);
      failures = worst.map(w => ({
        caseId: w.case_id,
        failureReasons: w.failures.map(f => `${f.criterion}: ${f.evidence}`),
      }));
    } catch {
      // No baseline scores yet
    }

    const MUTATION_DESCRIPTIONS: Record<string, string> = {
      reword: 'Rewrite with clearer, more precise language. Keep same structure and rules. Use imperative mood. Be specific, not vague.',
      reorder: 'Reorder rules by importance (most impactful first). LLMs have primacy bias. Group related rules. Keep all rules.',
      add_example: 'Add 1-2 concrete worked examples showing correct behavior. Show input → correct output. Include incorrect examples where helpful.',
      remove_redundancy: 'Merge overlapping rules. Remove filler and vague quantifiers. Eliminate contradictions. Shorter but same coverage.',
      sharpen_boundary: 'Make decision boundaries more precise. Replace vague criteria with explicit if/then rules. Define the "else" path.',
      add_cot: 'Add a step-by-step reasoning checklist the system should mentally run through before responding. Use <thinking> style internal reasoning steps. Keep it short (3-5 steps max).',
      xml_structure: 'Restructure this section using semantic XML tags to separate concerns clearly. Wrap related rules in descriptive tags. Keep all existing rules — just reorganize into tagged blocks.',
      add_context_why: 'For each major rule, add a brief WHY explanation. LLMs generalize better when they understand motivation. Keep explanations to one sentence each.',
      positive_reframe: 'Convert all negative instructions ("don\'t do X", "never Y") into positive instructions ("do A instead", "always B"). Positive framing is more effective than prohibitions.',
      explicit_routing: 'Convert all vague decision points into explicit IF/THEN/ELSE rules. Every decision path must have: 1) exact trigger condition, 2) action to take, 3) explicit ELSE/default path.',
      data_grounding: 'Add explicit data availability declarations. List what data the system HAS vs DOES NOT have access to. Add trust levels and anti-hallucination rules.',
      anti_pattern_fix: 'Audit for prompt engineering anti-patterns: contradictory rules, implicit assumptions, vague quantifiers, redundant rules, missing default paths. Fix all found issues.',
      self_critique: 'Add a post-generation verification step: "Before finalizing, verify your response satisfies [key constraints]." Makes the model self-check against stated rules.',
      escape_hatch: 'Add explicit fallback clauses for when the system cannot complete the task. "If [data] is unavailable, [specific fallback]." Reduces hallucination.',
      task_decomposition: 'Split monolithic instructions into numbered sequential sub-steps. Each step independently verifiable.',
      response_prefix: 'Add output format priming by showing the first tokens of the desired response structure to lock the output shape.',
      repeat_instruction: 'Duplicate the most critical instruction at the end of the section to exploit recency bias.',
      role_persona: 'Add or refine a specific expert persona with domain expertise, experience level, and behavioral style.',
      risk_tiering: 'Classify actions into risk tiers: Tier 1 (safe, proceed), Tier 2 (moderate, confirm), Tier 3 (high, require authorization).',
      output_structure_template: 'Replace free-form output instructions with a rigid structural template defining exact fields, types, and constraints.',
      generate_knowledge_first: 'Add a pre-reasoning step that generates relevant domain knowledge before applying it to the task.',
      rephrase_before_respond: 'Add instructions to rephrase the user\'s input before generating a response, reducing misinterpretation.',
      system2_attention: 'Add instructions to identify and discard irrelevant context before reasoning about the core task.',
      skeleton_then_detail: 'Add instructions to outline the response structure first, then fill each section with detail.',
      step_back_abstraction: 'Add instructions to derive high-level principles from the specific problem before reasoning toward a solution.',
    };

    const failureBlock = failures.map((f, i) =>
      `Case ${i + 1} (${f.caseId}):\n  Failures: ${f.failureReasons.join('; ')}`
    ).join('\n\n');

    const mutationPrompt = `You are an expert prompt engineer optimizing a system prompt to improve quality scores. Apply Anthropic's prompt engineering best practices when rewriting.

## TASK: ${MUTATION_DESCRIPTIONS[mutationType] || mutationType}

${PROMPT_ENGINEERING_REFERENCE}

## SECTION TO MODIFY: ${section}

\`\`\`
${sectionContent}
\`\`\`

## WORST-PERFORMING CASES (the system failed on these — your rewrite should fix them):

${failureBlock || '(no specific failures identified)'}

## OTHER SECTIONS (context only — do NOT modify):

${otherContext.slice(0, 4000)}

## OUTPUT RULES:
1. Output ONLY the rewritten section content. No code fences, no explanation, no preamble.
2. Keep roughly the same length (+-20%).
3. Section must be self-contained.
4. Do NOT remove safety/guardrail rules.`;

    this.state.writeMutationPrompt(mutationPrompt);
    info(`Wrote mutation_prompt.txt (${mutationPrompt.length} chars)`);
  }

  /**
   * Apply mutation result: build candidate prompt.
   */
  applyMutation(): void {
    const optState = this.state.readState();
    const section = this.optimizableSections[optState.sectionIndex % this.optimizableSections.length];
    const mutated = this.state.readMutationResult();
    const original = this.state.readSection(section);

    if (mutated === original || mutated.length < 10) {
      info(JSON.stringify({ applied: false, reason: 'No meaningful change' }));
      return;
    }

    this.state.writeSection(section, mutated);
    const candidatePrompt = this.rebuildFromSections();
    this.state.writeCandidatePrompt(candidatePrompt);
    this.state.writeSection(section, original); // restore original

    info(JSON.stringify({
      applied: true,
      section,
      originalChars: original.length,
      mutatedChars: mutated.length,
    }));
  }

  /**
   * Build replay batch files for external agents.
   */
  buildReplay(): void {
    const optState = this.state.readState();
    const rotatingCount = this.config.test_cases.batch.size - this.config.test_cases.validation.count;
    const { batch } = sampleBatch(this.testCases, optState.validationCaseIds, rotatingCount, optState.cycle);
    const candidatePrompt = this.state.readCandidatePrompt();
    const chunkSize = Math.ceil(batch.length / this.config.test_cases.batch.parallel_chunks);

    const batches = buildReplayBatches(candidatePrompt, batch, chunkSize, this.contextBuilder);
    for (let i = 0; i < batches.length; i++) {
      this.state.writeFile(`replay_batch${i}.txt`, batches[i]);
    }

    info(JSON.stringify({
      phase: 'build-replay',
      batches: batches.length,
      files: batches.map((_, i) => `replay_batch${i}.txt`),
    }, null, 2));
  }

  /**
   * Build scoring batch files for external agents.
   */
  buildScoring(): void {
    const optState = this.state.readState();
    const rotatingCount = this.config.test_cases.batch.size - this.config.test_cases.validation.count;
    const { batch } = sampleBatch(this.testCases, optState.validationCaseIds, rotatingCount, optState.cycle);
    const chunkSize = Math.ceil(batch.length / this.config.test_cases.batch.parallel_chunks);

    // Collect replay results
    const numBatches = this.config.test_cases.batch.parallel_chunks;
    const allReplays: any[] = [];
    for (let i = 0; i < numBatches; i++) {
      const file = `replay_batch${i}_result.json`;
      if (this.state.fileExists(file)) {
        const raw = JSON.parse(this.state.readFile(file));
        allReplays.push(...(Array.isArray(raw) ? raw : []));
      }
    }

    const scoringBatches = buildReplayScoringBatches(this.criteria, batch, allReplays, chunkSize);
    for (let i = 0; i < scoringBatches.length; i++) {
      this.state.writeFile(`scoring_batch${i}.txt`, scoringBatches[i]);
    }

    info(JSON.stringify({
      phase: 'build-scoring',
      batches: scoringBatches.length,
      files: scoringBatches.map((_, i) => `scoring_batch${i}.txt`),
    }, null, 2));
  }

  /**
   * Decide: compare scores, accept/reject, update state.
   */
  decide(): void {
    const optState = this.state.readState();
    const section = this.optimizableSections[optState.sectionIndex % this.optimizableSections.length];
    const mutationType = this.state.fileExists('current_mutation.txt')
      ? this.state.readFile('current_mutation.txt').trim()
      : MUTATION_TYPES[optState.mutationIndex % MUTATION_TYPES.length];

    // Collect scoring results
    const numBatches = this.config.test_cases.batch.parallel_chunks;
    const candidateResults: CaseScore[] = [];
    for (let i = 0; i < numBatches; i++) {
      const file = `scoring_batch${i}_result.json`;
      if (this.state.fileExists(file)) {
        const raw = JSON.parse(this.state.readFile(file));
        candidateResults.push(...parseJudgeOutput(JSON.stringify(Array.isArray(raw) ? raw : [])));
      }
    }

    // Get baseline scores for batch
    const rotatingCount = this.config.test_cases.batch.size - this.config.test_cases.validation.count;
    const { batch } = sampleBatch(this.testCases, optState.validationCaseIds, rotatingCount, optState.cycle);
    const batchIds = new Set(batch.map(tc => tc.id));
    const allBaselineScores: CaseScore[] = this.state.readBaselineScores();
    const baselineResults = allBaselineScores.filter(r => batchIds.has(r.case_id));

    const decision = shouldKeep(
      candidateResults, baselineResults, optState.validationCaseIds, this.criteria,
      {
        minImprovement: this.config.thresholds.min_improvement,
        maxRegressionPerCriterion: this.config.thresholds.max_regression_per_criterion,
        guardrailRegression: this.config.thresholds.guardrail_regression,
      },
    );

    const candidateTotal = countPasses(candidateResults, this.criteria.criteria);
    const baselineTotal = countPasses(baselineResults, this.criteria.criteria);

    // Record outcome in global mutation tracker
    this.tracker.record(mutationType, section, decision.keep, candidateTotal - baselineTotal);

    if (decision.keep) {
      const mutated = this.state.readMutationResult();
      this.state.writeSection(section, mutated);
      const newPrompt = this.rebuildFromSections();
      this.state.writePrompt(newPrompt);
      this.state.writeBestPrompt(newPrompt);
      optState.consecutiveRejects = 0;
      optState.bestScore = candidateTotal;
    } else {
      optState.consecutiveRejects++;
      if (optState.consecutiveRejects >= this.config.thresholds.staleness_trigger) {
        optState.sectionIndex++;
        optState.mutationIndex = 0;
        optState.consecutiveRejects = 0;
      }
    }

    // Log
    const result = {
      cycle: optState.cycle,
      section,
      mutationType,
      candidateScore: candidateTotal,
      baselineScore: baselineTotal,
      validationCandidateScore: countPassesForCases(candidateResults, this.criteria.criteria, optState.validationCaseIds),
      validationBaselineScore: countPassesForCases(baselineResults, this.criteria.criteria, optState.validationCaseIds),
      accepted: decision.keep,
      reason: decision.reason,
      perCase: candidateResults,
      timestamp: new Date().toISOString(),
    };
    this.state.appendResult(result);

    // Advance (section cycles deterministically, mutation is selected by tracker)
    optState.cycle++;
    // Rotate section every N cycles to ensure coverage
    if (optState.cycle % MUTATION_TYPES.length === 0) {
      optState.sectionIndex++;
    }
    this.state.writeState(optState);

    info(JSON.stringify({
      phase: 'decide',
      cycle: result.cycle,
      accepted: decision.keep,
      reason: decision.reason,
      candidateTotal,
      baselineTotal,
      section,
      mutationType,
    }, null, 2));
  }

  /**
   * Generate report.
   */
  report(): void {
    const optState = this.state.readState();
    const results = this.state.readResults();
    const accepted = results.filter(r => r.accepted);

    info(JSON.stringify({
      totalCycles: results.length,
      accepted: accepted.length,
      rejected: results.length - accepted.length,
      bestScore: optState.bestScore,
      acceptedMutations: accepted.map(r => ({
        cycle: r.cycle,
        section: r.section,
        mutationType: r.mutationType,
        improvement: r.candidateScore - r.baselineScore,
      })),
    }, null, 2));
  }

  private rebuildFromSections(): string {
    const sections = this.parsed.sections.map(s => {
      const content = this.state.readSection(s.name);
      return { ...s, content };
    });
    return assemblePrompt({ ...this.parsed, sections });
  }
}

/**
 * Generate a shell script for autonomous overnight execution.
 */
export function generateLoopScript(config: PromptLabConfig): string {
  const maxCycles = config.execution.max_cycles;
  const numBatches = config.test_cases.batch.parallel_chunks;

  return `#!/bin/bash
# PromptLab Autonomous Loop — run overnight with no interaction needed
# Generated by: npx promptlab generate-loop

set -e

MAX_CYCLES=${maxCycles}

echo "Starting PromptLab autonomous optimization loop ($MAX_CYCLES cycles)"

for i in $(seq 1 $MAX_CYCLES); do
  echo ""
  echo "=== Cycle $i/$MAX_CYCLES ==="

  npx promptlab cycle prepare
  npx promptlab cycle build-mutation

  # Dispatch mutation agent
  claude --print --dangerously-skip-permissions \\
    "Read .promptlab/mutation_prompt.txt and write your response to .promptlab/mutation_result.txt" \\
    2>/dev/null || echo "Mutation agent failed, skipping cycle"

  [ ! -f .promptlab/mutation_result.txt ] && continue

  npx promptlab cycle apply-mutation
  npx promptlab cycle build-replay

  # Dispatch parallel replay agents
  for batch in .promptlab/replay_batch*.txt; do
    [ -f "$batch" ] || continue
    result="\${batch%.txt}_result.json"
    claude --print --dangerously-skip-permissions \\
      "Read $batch and write results to $result" \\
      2>/dev/null &
  done
  wait

  npx promptlab cycle build-scoring

  # Dispatch parallel scoring agents
  for batch in .promptlab/scoring_batch*.txt; do
    [ -f "$batch" ] || continue
    result="\${batch%.txt}_result.json"
    claude --print --dangerously-skip-permissions \\
      "Read $batch and write results to $result" \\
      2>/dev/null &
  done
  wait

  npx promptlab cycle decide
done

echo ""
echo "=== Optimization Complete ==="
npx promptlab report
`;
}
