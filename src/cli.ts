#!/usr/bin/env node

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import YAML from 'yaml';
import 'dotenv/config';

import { loadConfig } from './config/loader';
import { generateCriteria, loadCriteria, writeCriteria } from './eval/criteria-generator';
import { parsePrompt, getSectionNames } from './prompt/parser';
import { assemblePrompt } from './prompt/assembler';
import { loadTestCases } from './data/loader';
import { selectValidationCases } from './data/sampler';
import { runOptimization } from './loop/runner';
import { SubagentOrchestrator, generateLoopScript } from './subagent/orchestrator';
import { buildScoringPrompt } from './eval/rubric';
import { judgeConversations } from './eval/judge';
import { formatResultsTable, countPasses } from './eval/scorer';
import { StateManager } from './loop/state';
import { info, setLogLevel } from './utils/logger';

const program = new Command();

program
  .name('promptlab')
  .description('Generic LLM prompt optimization framework')
  .version('0.1.0');

// ==================== INIT ====================

program
  .command('init')
  .description('Parse prompt, generate criteria, score baseline')
  .option('--criteria-only', 'Only generate criteria.yaml for editing')
  .option('--config <path>', 'Path to promptlab.yaml')
  .action(async (opts) => {
    const config = loadConfig(opts.config);

    if (opts.criteriaOnly) {
      if (!config.criteria.use_case) {
        console.error('Error: criteria.use_case must be set in promptlab.yaml');
        process.exit(1);
      }
      info('Generating criteria from use-case description...');
      const criteria = await generateCriteria(config.criteria.use_case, config.models.judge);
      writeCriteria(config.criteria.path, criteria);
      info(`Wrote ${criteria.criteria.length} criteria to ${config.criteria.path}`);
      info('Edit this file before running optimization.');
      return;
    }

    // Full init
    const parsed = parsePrompt(config.prompt.path, {
      format: config.prompt.format,
      delimiters: config.prompt.delimiters,
    });

    info(`Parsed prompt: ${parsed.sections.length} sections (${parsed.format} format)`);
    for (const s of parsed.sections) {
      info(`  ${s.name}: ${s.content.length} chars`);
    }

    // Generate criteria if needed
    if (config.criteria.auto_generate && !fs.existsSync(config.criteria.path)) {
      if (config.criteria.use_case) {
        info('Generating criteria...');
        const criteria = await generateCriteria(config.criteria.use_case, config.models.judge);
        writeCriteria(config.criteria.path, criteria);
        info(`Wrote ${criteria.criteria.length} criteria to ${config.criteria.path}`);
      } else {
        info('Skipping criteria generation (no use_case set)');
      }
    }

    // Initialize state
    const state = new StateManager(config.output.dir);
    const fullPrompt = assemblePrompt(parsed);
    state.writePrompt(fullPrompt);
    state.writeBestPrompt(fullPrompt);
    state.writeFile('original_prompt.txt', fullPrompt);
    for (const s of parsed.sections) {
      state.writeSection(s.name, s.content);
    }

    info(`State initialized in ${config.output.dir}`);
  });

// ==================== VALIDATE ====================

program
  .command('validate')
  .description('Validate config, test cases, and criteria')
  .option('--config <path>', 'Path to promptlab.yaml')
  .action((opts) => {
    try {
      const config = loadConfig(opts.config);
      info('Config: OK');

      const testCases = loadTestCases(config.test_cases.path);
      info(`Test cases: ${testCases.length} valid`);

      const parsed = parsePrompt(config.prompt.path, {
        format: config.prompt.format,
        delimiters: config.prompt.delimiters,
      });
      info(`Prompt: ${parsed.sections.length} sections (${parsed.format})`);

      if (fs.existsSync(config.criteria.path)) {
        const criteria = loadCriteria(config.criteria.path);
        info(`Criteria: ${criteria.criteria.length} criteria`);
        const guardrails = criteria.criteria.filter(c => c.guardrail);
        info(`  Guardrails: ${guardrails.length}`);
        const totalWeight = criteria.criteria.reduce((s, c) => s + c.weight, 0);
        info(`  Total weight: ${totalWeight.toFixed(2)}`);
      } else {
        info('Criteria: not found (run init --criteria-only)');
      }

      const frozen = new Set(config.prompt.frozen_sections);
      const optimizable = getSectionNames(parsed).filter(s => !frozen.has(s));
      info(`Optimizable sections: ${optimizable.join(', ')}`);

      info('\nValidation passed.');
    } catch (err: any) {
      console.error(`Validation failed: ${err.message}`);
      process.exit(1);
    }
  });

// ==================== BASELINE ====================

program
  .command('baseline')
  .description('Score current prompt against all test cases')
  .option('--config <path>', 'Path to promptlab.yaml')
  .action(async (opts) => {
    const config = loadConfig(opts.config);
    const criteria = loadCriteria(config.criteria.path);
    const testCases = loadTestCases(config.test_cases.path);
    const parsed = parsePrompt(config.prompt.path, {
      format: config.prompt.format,
      delimiters: config.prompt.delimiters,
    });
    const fullPrompt = assemblePrompt(parsed);

    let contextBuilder: ((tc: any) => string) | undefined;
    if (config.context.builder) {
      const mod = require(config.context.builder);
      contextBuilder = mod.buildContext ?? mod.default;
    }

    info('Replaying baseline...');
    const { replayAll } = await import('./replay/engine');
    const chunkSize = Math.ceil(testCases.length / config.test_cases.batch.parallel_chunks);
    const replays = await replayAll(
      fullPrompt, testCases, chunkSize,
      { model: config.models.replay, concurrency: config.execution.concurrency, throttleMs: config.execution.throttle_ms, contextBuilder },
    );

    info('Scoring baseline...');
    const conversations = testCases.map(tc => {
      const replay = replays.find(r => r.testCaseId === tc.id);
      const transcript = replay
        ? replay.turns.map(t => `USER: ${t.userMessage}\nASSISTANT: ${t.assistantResponse}`).join('\n')
        : tc.messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
      return { id: tc.id, transcript };
    });

    const scoringPrompt = buildScoringPrompt(criteria, conversations);
    const scores = await judgeConversations(scoringPrompt, config.models.judge);

    const state = new StateManager(config.output.dir);
    state.writeBaselineScores(scores);

    info('\n' + formatResultsTable(scores, criteria));
    info(`\nTotal passes: ${countPasses(scores, criteria.criteria)}`);
  });

// ==================== OPTIMIZE ====================

program
  .command('optimize')
  .description('Run full optimization loop (API mode)')
  .option('--config <path>', 'Path to promptlab.yaml')
  .option('--cycles <n>', 'Override max cycles', parseInt)
  .option('--sections <list>', 'Target specific sections (comma-separated)')
  .action(async (opts) => {
    const config = loadConfig(opts.config);
    await runOptimization(config, {
      maxCycles: opts.cycles,
      sections: opts.sections?.split(','),
    });
  });

// ==================== CYCLE (subagent mode) ====================

const cycleCmd = program
  .command('cycle <phase>')
  .description('Run a single phase of the optimization cycle (subagent mode)')
  .option('--config <path>', 'Path to promptlab.yaml')
  .action((phase, opts) => {
    const config = loadConfig(opts.config);
    const orchestrator = new SubagentOrchestrator(config);

    switch (phase) {
      case 'init':
        orchestrator.init();
        break;
      case 'prepare':
        orchestrator.prepare();
        break;
      case 'build-mutation':
        orchestrator.buildMutation();
        break;
      case 'apply-mutation':
        orchestrator.applyMutation();
        break;
      case 'build-replay':
        orchestrator.buildReplay();
        break;
      case 'build-scoring':
        orchestrator.buildScoring();
        break;
      case 'decide':
        orchestrator.decide();
        break;
      case 'report':
        orchestrator.report();
        break;
      default:
        console.error(`Unknown phase: ${phase}`);
        console.error('Phases: init, prepare, build-mutation, apply-mutation, build-replay, build-scoring, decide, report');
        process.exit(1);
    }
  });

// ==================== REPORT ====================

program
  .command('report')
  .description('Show optimization results summary')
  .option('--config <path>', 'Path to promptlab.yaml')
  .action((opts) => {
    const config = loadConfig(opts.config);
    const state = new StateManager(config.output.dir);
    const results = state.readResults();

    if (results.length === 0) {
      info('No results yet. Run optimize or cycle phases first.');
      return;
    }

    const accepted = results.filter(r => r.accepted);
    const rejected = results.filter(r => !r.accepted);

    info('=== PromptLab Optimization Report ===\n');
    info(`Total cycles: ${results.length}`);
    info(`Accepted: ${accepted.length}`);
    info(`Rejected: ${rejected.length}`);

    if (accepted.length > 0) {
      info('\nAccepted mutations:');
      for (const r of accepted) {
        info(`  Cycle ${r.cycle}: ${r.section} (${r.mutationType}) +${r.candidateScore - r.baselineScore}`);
      }
    }

    info(`\nScore progression:`);
    for (const r of results) {
      const marker = r.accepted ? '+' : ' ';
      info(`  ${marker} Cycle ${r.cycle}: ${r.candidateScore} (baseline: ${r.baselineScore}) — ${r.reason}`);
    }
  });

// ==================== EXPORT ====================

program
  .command('export')
  .description('Show or apply the best optimized prompt')
  .option('--config <path>', 'Path to promptlab.yaml')
  .option('--apply', 'Write optimized prompt back to source file')
  .action((opts) => {
    const config = loadConfig(opts.config);
    const state = new StateManager(config.output.dir);

    const bestPrompt = state.readFile('best_prompt.txt');
    const originalPrompt = state.readFile('original_prompt.txt');

    if (opts.apply) {
      fs.writeFileSync(config.prompt.path, bestPrompt);
      info(`Optimized prompt written to ${config.prompt.path}`);
    } else {
      const { diffSections } = require('./prompt/assembler');
      info('=== Prompt Diff ===\n');
      info(diffSections(originalPrompt, bestPrompt));
      info(`\nOriginal: ${originalPrompt.length} chars`);
      info(`Optimized: ${bestPrompt.length} chars`);
      info('\nRun with --apply to write the optimized prompt back to the source file.');
    }
  });

// ==================== GENERATE-LOOP ====================

program
  .command('generate-loop')
  .description('Generate run-loop.sh for autonomous overnight subagent execution')
  .option('--config <path>', 'Path to promptlab.yaml')
  .action((opts) => {
    const config = loadConfig(opts.config);
    const script = generateLoopScript(config);
    fs.writeFileSync('run-loop.sh', script, { mode: 0o755 });
    info('Generated run-loop.sh');
    info('Run: bash run-loop.sh');
  });

program.parse();
