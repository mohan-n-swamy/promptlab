import * as fs from 'fs';
import * as path from 'path';
import YAML from 'yaml';
import { PromptLabConfigSchema, PromptLabConfig } from './schema';

/**
 * Load and validate a promptlab.yaml config file.
 */
export function loadConfig(configPath?: string): PromptLabConfig {
  const resolvedPath = configPath ?? findConfig();
  if (!resolvedPath) {
    throw new Error('No promptlab.yaml found. Run `promptlab init` to create one.');
  }

  const raw = fs.readFileSync(resolvedPath, 'utf-8');
  const parsed = YAML.parse(raw);

  const result = PromptLabConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map(i => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid promptlab.yaml:\n${issues}`);
  }

  // Resolve relative paths against config file directory
  const configDir = path.dirname(path.resolve(resolvedPath));
  const config = result.data;

  config.prompt.path = path.resolve(configDir, config.prompt.path);
  config.test_cases.path = path.resolve(configDir, config.test_cases.path);
  config.criteria.path = path.resolve(configDir, config.criteria.path);
  config.output.dir = path.resolve(configDir, config.output.dir);
  if (config.context.builder) {
    config.context.builder = path.resolve(configDir, config.context.builder);
  }

  return config;
}

function findConfig(): string | null {
  const candidates = ['promptlab.yaml', 'promptlab.yml'];
  for (const name of candidates) {
    const fullPath = path.resolve(name);
    if (fs.existsSync(fullPath)) return fullPath;
  }
  return null;
}
