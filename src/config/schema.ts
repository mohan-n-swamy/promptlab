import { z } from 'zod';

export const PromptLabConfigSchema = z.object({
  version: z.string().default('1'),

  prompt: z.object({
    path: z.string(),
    format: z.enum(['markdown', 'xml', 'delimited', 'auto']).default('auto'),
    delimiters: z.object({
      start: z.string(),
      end: z.string().nullable().default(null),
    }).optional(),
    frozen_sections: z.array(z.string()).default([]),
    primary_sections: z.array(z.string()).default([]),
  }),

  test_cases: z.object({
    path: z.string(),
    validation: z.object({
      count: z.number().int().min(1).default(5),
      strategy: z.enum(['diverse', 'worst', 'random', 'manual']).default('diverse'),
      manual_ids: z.array(z.string()).optional(),
    }).default({}),
    batch: z.object({
      size: z.number().int().min(1).default(50),
      parallel_chunks: z.number().int().min(1).default(5),
    }).default({}),
  }),

  criteria: z.object({
    path: z.string().default('./criteria.yaml'),
    auto_generate: z.boolean().default(true),
    use_case: z.string().default(''),
  }).default({}),

  models: z.object({
    mutation: z.string().default('claude-sonnet-4-6'),
    replay: z.string().default('claude-sonnet-4-6'),
    judge: z.string().default('claude-sonnet-4-6'),
  }).default({}),

  thresholds: z.object({
    min_improvement: z.number().default(2),
    max_regression_per_criterion: z.number().default(0.2),
    guardrail_regression: z.boolean().default(false),
    staleness_trigger: z.number().int().default(5),
  }).default({}),

  execution: z.object({
    mode: z.enum(['api', 'subagent']).default('api'),
    max_cycles: z.number().int().min(1).default(30),
    concurrency: z.number().int().min(1).default(5),
    throttle_ms: z.number().int().min(0).default(200),
  }).default({}),

  context: z.object({
    builder: z.string().nullable().default(null),
  }).default({}),

  output: z.object({
    dir: z.string().default('./.promptlab'),
  }).default({}),
});

export type PromptLabConfig = z.infer<typeof PromptLabConfigSchema>;
