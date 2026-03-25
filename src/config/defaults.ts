import { PromptLabConfig } from './schema';

export const DEFAULT_CONFIG: Partial<PromptLabConfig> = {
  version: '1',
  models: {
    mutation: 'claude-sonnet-4-6',
    replay: 'claude-sonnet-4-6',
    judge: 'claude-sonnet-4-6',
  },
  thresholds: {
    min_improvement: 2,
    max_regression_per_criterion: 0.2,
    guardrail_regression: false,
    staleness_trigger: 5,
  },
  execution: {
    mode: 'api',
    max_cycles: 30,
    concurrency: 5,
    throttle_ms: 200,
  },
  output: {
    dir: './.promptlab',
  },
};
