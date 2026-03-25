import * as fs from 'fs';
import * as path from 'path';
import { PromptLabConfig } from '../config/schema';
import { TestCase, CaseScore, CriteriaConfig, CycleResult } from '../data/types';
import { ParsedPrompt, MutationType, MUTATION_TYPES } from '../prompt/types';
import { parsePrompt, replaceSection, getSectionNames } from '../prompt/parser';
import { assemblePrompt, diffSections } from '../prompt/assembler';
import { loadCriteria } from '../eval/criteria-generator';
import { buildScoringPrompt, buildReplayScoringPrompt } from '../eval/rubric';
import { judgeConversations } from '../eval/judge';
import { countPasses, countPassesForCases, formatResultsTable } from '../eval/scorer';
import { replayAll } from '../replay/engine';
import { StateManager } from './state';
import { shouldKeep } from './selection';
import { sampleBatch, selectValidationCases } from '../data/sampler';
import { complete } from '../utils/anthropic';
import { MutationTracker } from '../tracker/mutation-tracker';
import { info, warn } from '../utils/logger';
import { PROMPT_ENGINEERING_REFERENCE } from '../eval/prompt-engineering-reference';

/**
 * Build a generic mutation prompt with Anthropic prompt engineering best practices.
 */
function buildMutationPrompt(
  sectionName: string,
  sectionContent: string,
  mutationType: MutationType,
  failures: Array<{ caseId: string; failureReasons: string[] }>,
  otherContext: string,
): string {
  const MUTATION_DESCRIPTIONS: Record<string, string> = {
    reword: 'Rewrite with clearer, more precise language. Keep same structure and rules. Replace ambiguous phrases with specific instructions. Use imperative mood. Be specific, not vague.',
    reorder: 'Reorder rules by importance (most impactful first). LLMs have primacy bias — they pay more attention to earlier content. Group related rules together. Keep all rules.',
    add_example: 'Add 1-2 concrete worked examples showing correct behavior for the failure cases below. Show input → correct output pairs. Include both correct AND incorrect examples where helpful.',
    remove_redundancy: 'Merge overlapping rules. Remove filler and vague quantifiers. Eliminate contradictions. Shorter but same coverage. Every sentence should earn its place.',
    sharpen_boundary: 'Make decision boundaries more precise. Replace vague criteria ("when appropriate") with explicit if/then rules. Clarify edge cases. Define the "else" path.',
    add_cot: 'Add a step-by-step reasoning checklist the system should mentally run through before responding. Use <thinking> style internal reasoning steps. Example: "Before responding, verify: 1) What is the intent? 2) Do I have the data to resolve this? 3) Does this need escalation?" Keep it short (3-5 steps max).',
    xml_structure: 'Restructure this section using semantic XML tags to separate concerns clearly. Wrap related rules in descriptive tags like <escalation_rules>, <greeting_rules>, <data_lookup>. This helps the LLM parse complex sections unambiguously. Keep all existing rules — just reorganize into tagged blocks.',
    add_context_why: 'For each major rule or instruction, add a brief WHY explanation. Claude generalizes better when it understands motivation. Example: "Always verify order exists before sharing status" → "Always verify order exists before sharing status — customers sometimes reference old/cancelled orders, and sharing stale data erodes trust." Keep explanations to one sentence each.',
    positive_reframe: 'Convert all negative instructions ("don\'t do X", "never Y", "avoid Z") into positive instructions ("do A instead", "always B", "prefer C"). Positive framing is more effective than prohibitions. Example: "Don\'t ask for info you already have" → "Check context data before asking — use what you already know."',
    explicit_routing: 'Convert all vague decision points into explicit IF/THEN/ELSE rules. Replace "escalate when appropriate", "if needed", "when necessary" with specific triggers. Every decision path must have: 1) exact trigger condition, 2) action to take, 3) explicit ELSE/default path. Format: IF [specific condition] THEN [action] ELSE [fallback].',
    data_grounding: 'Add explicit data availability declarations. List what data the system HAS access to vs what it DOES NOT. Add trust level markers: system data = verified, user-stated = unverified. Add anti-hallucination rules: "Never invent data not present in context. If data is missing, say so."',
    anti_pattern_fix: 'Audit this section for prompt engineering anti-patterns and fix them: 1) Contradictory rules (rules that conflict with each other), 2) Implicit assumptions (rules depending on unstated context), 3) Vague quantifiers ("some", "a few", "appropriate" → replace with specific numbers/criteria), 4) Redundant rules (same rule stated multiple ways → consolidate to one), 5) Missing default paths (decision trees without else/fallback). Fix all found issues.',
    self_critique: 'Add a post-generation verification step. Append "Before finalizing, verify your response satisfies: [list key constraints from this section]." This makes the model self-check against stated rules before committing to an answer, catching constraint violations.',
    escape_hatch: 'Add explicit fallback clauses for when the system cannot complete the task. For each action that depends on data or conditions, add "If [data/condition] is unavailable, [specific fallback action]." This reduces hallucination by giving the model a safe exit instead of forcing it to guess.',
    task_decomposition: 'Split monolithic instructions into explicitly numbered sequential sub-steps. Convert "Handle X by doing A, B, and C" into "Step 1: A. Step 2: B. Step 3: C." Each step should be independently verifiable. This improves reliability on complex multi-part tasks.',
    response_prefix: 'Add output format priming by starting the expected response structure in the instructions. Show the first few tokens of the desired format so the model continues in that pattern. Example: end with "Respond as: {status: ..., action: ..., message: ...}" to lock the output shape.',
    repeat_instruction: 'Duplicate the single most critical instruction or constraint at the end of the section, after all context and examples. LLMs weight the end of prompts heavily (recency bias). Repeating the core rule at the bottom ensures it is not buried under examples or context.',
    role_persona: 'Add or refine a specific expert persona definition. Go beyond generic "you are helpful" — specify domain expertise, experience level, behavioral style, and what the role cares about. Example: "You are a senior clinical pharmacist with 15 years experience who prioritizes patient safety over speed."',
    risk_tiering: 'Classify all actions into explicit risk tiers. Tier 1 (safe): read-only, informational — proceed freely. Tier 2 (moderate): state-changing but reversible — confirm understanding. Tier 3 (high): irreversible or sensitive — require explicit authorization. Map each action in this section to a tier.',
    output_structure_template: 'Replace free-form output instructions with a rigid structural template. Define exact fields, their types, and constraints. Example: instead of "provide a summary" use "Output: {verdict: PASS|FAIL, confidence: 0-100, evidence: [quote], next_action: string}". Structured output reduces ambiguity and enables downstream parsing.',
    generate_knowledge_first: 'Add a pre-reasoning step that generates relevant domain knowledge or facts before applying them to the task. Insert "First, list the key facts relevant to this situation: ..." before the main action. This grounds the response in explicit knowledge rather than implicit assumptions.',
    rephrase_before_respond: 'Add instructions for the system to rephrase the user\'s input in its own words before generating a response. "Before answering, restate what the user is asking in your own words to confirm understanding." This reduces misinterpretation of ambiguous inputs.',
    system2_attention: 'Add instructions to identify and discard irrelevant context or distractors before reasoning. "First, identify which parts of the context are relevant to the user\'s actual question. Ignore irrelevant details." This prevents the model from being misled by noise in the input.',
    skeleton_then_detail: 'Add instructions to first outline the response structure as a skeleton, then fill each section with substantive detail. "First, outline the key points you will cover. Then expand each point." This improves organization and completeness of complex responses.',
    step_back_abstraction: 'Add instructions to derive high-level principles from the specific problem before reasoning toward a solution. "Before answering, identify the general principle or pattern at work here." This reduces errors from getting lost in surface-level details.',
  };

  const failureBlock = failures.slice(0, 5).map((f, i) =>
    `Case ${i + 1} (${f.caseId}):\n  Failures: ${f.failureReasons.join('; ')}`
  ).join('\n\n');

  return `You are an expert prompt engineer optimizing a system prompt to improve quality scores. Apply Anthropic's prompt engineering best practices when rewriting.

## TASK: ${MUTATION_DESCRIPTIONS[mutationType] || mutationType}

${PROMPT_ENGINEERING_REFERENCE}

## SECTION TO MODIFY: ${sectionName}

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
3. Section must be self-contained — no references to other sections by name.
4. Do NOT remove safety/guardrail rules.
5. Apply the prompt engineering best practices above — especially: specificity over vagueness, imperative mood, explicit if/then logic, and primacy ordering.`;
}

/**
 * Determine optimizable sections (all non-frozen).
 */
function getOptimizableSections(
  parsed: ParsedPrompt,
  config: PromptLabConfig,
): string[] {
  const frozen = new Set(config.prompt.frozen_sections);
  const allNames = getSectionNames(parsed);

  // If primary sections are specified, optimize those first
  if (config.prompt.primary_sections.length > 0) {
    const primary = config.prompt.primary_sections.filter(s => !frozen.has(s) && allNames.includes(s));
    const secondary = allNames.filter(s => !frozen.has(s) && !primary.includes(s));
    return [...primary, ...secondary];
  }

  return allNames.filter(s => !frozen.has(s));
}

export interface RunnerOptions {
  maxCycles?: number;
  sections?: string[];
}

/**
 * Run the full autonomous optimization loop (API mode).
 */
export async function runOptimization(
  config: PromptLabConfig,
  options?: RunnerOptions,
): Promise<void> {
  const state = new StateManager(config.output.dir);
  const criteria = loadCriteria(config.criteria.path);
  const testCases = JSON.parse(fs.readFileSync(config.test_cases.path, 'utf-8')) as TestCase[];
  const parsed = parsePrompt(config.prompt.path, {
    format: config.prompt.format,
    delimiters: config.prompt.delimiters,
  });

  const optimizableSections = options?.sections ??
    getOptimizableSections(parsed, config);
  const maxCycles = options?.maxCycles ?? config.execution.max_cycles;

  // Load custom context builder if configured
  let contextBuilder: ((tc: TestCase) => string) | undefined;
  if (config.context.builder) {
    const mod = require(config.context.builder);
    contextBuilder = mod.buildContext ?? mod.default;
  }

  info(`Starting optimization loop`);
  info(`  Sections: ${optimizableSections.join(', ')}`);
  info(`  Test cases: ${testCases.length}`);
  info(`  Max cycles: ${maxCycles}`);

  // Initialize state
  const fullPrompt = assemblePrompt(parsed);
  state.writePrompt(fullPrompt);
  state.writeBestPrompt(fullPrompt);
  state.writeFile('original_prompt.txt', fullPrompt);

  // Write individual sections
  for (const section of parsed.sections) {
    state.writeSection(section.name, section.content);
  }

  // Select validation cases
  const validationIds = selectValidationCases(
    testCases,
    config.test_cases.validation.count,
    config.test_cases.validation.strategy,
    config.test_cases.validation.manual_ids,
  );

  // Score baseline
  info('Scoring baseline...');
  const baselineReplays = await replayAll(
    fullPrompt, testCases,
    Math.ceil(testCases.length / config.test_cases.batch.parallel_chunks),
    { model: config.models.replay, concurrency: config.execution.concurrency, throttleMs: config.execution.throttle_ms, contextBuilder },
  );

  const baselineScoringConversations = testCases.map(tc => {
    const replay = baselineReplays.find(r => r.testCaseId === tc.id);
    const transcript = replay
      ? replay.turns.map(t => `USER: ${t.userMessage}\nASSISTANT: ${t.assistantResponse}`).join('\n')
      : tc.messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
    return { id: tc.id, transcript, context: tc.context ? JSON.stringify(tc.context) : undefined };
  });

  const baselineScoringPrompt = buildScoringPrompt(criteria, baselineScoringConversations);
  const baselineScores = await judgeConversations(baselineScoringPrompt, config.models.judge);
  state.writeBaselineScores(baselineScores);

  const baselineTotal = countPasses(baselineScores, criteria.criteria);
  info(`Baseline score: ${baselineTotal}`);
  info(formatResultsTable(baselineScores, criteria));

  // Initialize optimization state
  const optState = {
    cycle: 0,
    sectionIndex: 0,
    mutationIndex: 0,
    consecutiveRejects: 0,
    bestScore: baselineTotal,
    baselineScore: baselineTotal,
    validationCaseIds: validationIds,
    totalCases: testCases.length,
    batchSize: config.test_cases.batch.size,
  };
  state.writeState(optState);
  state.initResults();

  // Initialize mutation tracker with baked-in priors
  const priorsPath = path.join(__dirname, '..', '..', 'data', 'mutation_priors.json');
  const tracker = new MutationTracker(priorsPath);

  // Main loop
  for (let cycle = 0; cycle < maxCycles; cycle++) {
    const sectionName = optimizableSections[optState.sectionIndex % optimizableSections.length];
    const eligibleMutations = MUTATION_TYPES as unknown as string[];
    const mutationType = tracker.selectMutation(sectionName, eligibleMutations) as MutationType;

    info(`\n--- Cycle ${cycle + 1}/${maxCycles}: ${sectionName} (${mutationType}) ---`);

    // Sample batch
    const rotatingCount = config.test_cases.batch.size - config.test_cases.validation.count;
    const { batch } = sampleBatch(testCases, validationIds, rotatingCount, cycle);

    // Find worst-performing cases for mutation guidance
    const worstCases = baselineScores
      .map(r => ({
        ...r,
        totalPasses: Object.values(r.scores).filter(v => v === 'YES').length,
      }))
      .sort((a, b) => a.totalPasses - b.totalPasses)
      .slice(0, 5);

    const failures = worstCases.map(w => ({
      caseId: w.case_id,
      failureReasons: w.failures.map(f => `${f.criterion}: ${f.evidence}`),
    }));

    // Build mutation
    const sectionContent = state.readSection(sectionName);
    const otherContext = fullPrompt.replace(sectionContent, '[TARGET SECTION REMOVED]');
    const mutationPrompt = buildMutationPrompt(sectionName, sectionContent, mutationType, failures, otherContext);

    const mutationResult = await complete({
      model: config.models.mutation,
      userPrompt: mutationPrompt,
      maxTokens: 4096,
      temperature: 0.7,
    });

    const mutatedContent = mutationResult.content.trim();
    if (mutatedContent === sectionContent || mutatedContent.length < 10) {
      info('  No meaningful change, skipping');
      optState.consecutiveRejects++;
      advanceTarget(optState, optimizableSections);
      optState.cycle++;
      state.writeState(optState);
      continue;
    }

    // Build candidate prompt
    const candidateParsed = replaceSection(parsed, sectionName, mutatedContent);
    const candidatePrompt = assemblePrompt(candidateParsed);

    // Replay
    info('  Replaying...');
    const candidateReplays = await replayAll(
      candidatePrompt, batch,
      Math.ceil(batch.length / config.test_cases.batch.parallel_chunks),
      { model: config.models.replay, concurrency: config.execution.concurrency, throttleMs: config.execution.throttle_ms, contextBuilder },
    );

    // Score
    info('  Scoring...');
    const candidateConversations = batch.map(tc => {
      const replay = candidateReplays.find(r => r.testCaseId === tc.id);
      const originalTranscript = tc.messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
      const replayTranscript = replay
        ? replay.turns.map(t => `USER: ${t.userMessage}\nASSISTANT: ${t.assistantResponse}`).join('\n')
        : 'No replay available';
      return { id: tc.id, originalTranscript, replayTranscript, context: tc.context ? JSON.stringify(tc.context) : undefined };
    });

    const candidateScoringPrompt = buildReplayScoringPrompt(criteria, candidateConversations);
    const candidateScores = await judgeConversations(candidateScoringPrompt, config.models.judge);

    // Get baseline scores for this batch only
    const batchIds = new Set(batch.map(tc => tc.id));
    const batchBaselineScores = baselineScores.filter(r => batchIds.has(r.case_id));

    // Decision
    const decision = shouldKeep(
      candidateScores, batchBaselineScores, validationIds, criteria,
      {
        minImprovement: config.thresholds.min_improvement,
        maxRegressionPerCriterion: config.thresholds.max_regression_per_criterion,
        guardrailRegression: config.thresholds.guardrail_regression,
      },
    );

    const candidateTotal = countPasses(candidateScores, criteria.criteria);
    const batchBaselineTotal = countPasses(batchBaselineScores, criteria.criteria);
    const candidateVal = countPassesForCases(candidateScores, criteria.criteria, validationIds);
    const baselineVal = countPassesForCases(batchBaselineScores, criteria.criteria, validationIds);

    info(`  ${decision.keep ? 'ACCEPTED' : 'REJECTED'}: ${decision.reason}`);

    // Record outcome in global mutation tracker
    tracker.record(mutationType, sectionName, decision.keep, candidateTotal - batchBaselineTotal);

    if (decision.keep) {
      state.writeSection(sectionName, mutatedContent);
      const newPrompt = assemblePrompt(replaceSection(parsed, sectionName, mutatedContent));
      state.writePrompt(newPrompt);
      state.writeBestPrompt(newPrompt);
      optState.consecutiveRejects = 0;
      optState.bestScore = candidateTotal;
    } else {
      optState.consecutiveRejects++;
      if (optState.consecutiveRejects >= config.thresholds.staleness_trigger) {
        info(`  ${optState.consecutiveRejects} consecutive rejects — switching section`);
        optState.sectionIndex++;
        optState.mutationIndex = 0;
        optState.consecutiveRejects = 0;
      }
    }

    // Log result
    const result: CycleResult = {
      cycle,
      section: sectionName,
      mutationType,
      candidateScore: candidateTotal,
      baselineScore: batchBaselineTotal,
      validationCandidateScore: candidateVal,
      validationBaselineScore: baselineVal,
      accepted: decision.keep,
      reason: decision.reason,
      perCase: candidateScores,
      timestamp: new Date().toISOString(),
    };
    state.appendResult(result);

    advanceTarget(optState, optimizableSections);
    optState.cycle++;
    state.writeState(optState);
  }

  // Final report
  const results = state.readResults();
  const accepted = results.filter(r => r.accepted);
  info(`\n=== Optimization Complete ===`);
  info(`  Cycles: ${results.length}`);
  info(`  Accepted: ${accepted.length}`);
  info(`  Best score: ${optState.bestScore}`);
  info('');
  info(tracker.formatRankingTable());
}

function advanceTarget(state: any, sections: string[]): void {
  state.mutationIndex++;
  if (state.mutationIndex >= MUTATION_TYPES.length) {
    state.mutationIndex = 0;
    state.sectionIndex++;
  }
}
