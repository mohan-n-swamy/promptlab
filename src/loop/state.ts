import * as fs from 'fs';
import * as path from 'path';
import { OptimizationState, CycleResult } from '../data/types';

export class StateManager {
  private baseDir: string;

  constructor(outputDir: string) {
    this.baseDir = outputDir;
    fs.mkdirSync(path.join(this.baseDir, 'sections'), { recursive: true });
  }

  readState(): OptimizationState {
    return JSON.parse(fs.readFileSync(path.join(this.baseDir, 'state.json'), 'utf-8'));
  }

  writeState(state: OptimizationState): void {
    fs.writeFileSync(path.join(this.baseDir, 'state.json'), JSON.stringify(state, null, 2));
  }

  readPrompt(): string {
    return fs.readFileSync(path.join(this.baseDir, 'prompt.txt'), 'utf-8');
  }

  writePrompt(prompt: string): void {
    fs.writeFileSync(path.join(this.baseDir, 'prompt.txt'), prompt);
  }

  writeBestPrompt(prompt: string): void {
    fs.writeFileSync(path.join(this.baseDir, 'best_prompt.txt'), prompt);
  }

  readSection(name: string): string {
    return fs.readFileSync(path.join(this.baseDir, 'sections', `${name}.txt`), 'utf-8');
  }

  writeSection(name: string, content: string): void {
    fs.writeFileSync(path.join(this.baseDir, 'sections', `${name}.txt`), content);
  }

  appendResult(result: CycleResult): void {
    fs.appendFileSync(
      path.join(this.baseDir, 'results.jsonl'),
      JSON.stringify(result) + '\n',
    );
  }

  readResults(): CycleResult[] {
    const filepath = path.join(this.baseDir, 'results.jsonl');
    if (!fs.existsSync(filepath)) return [];
    const raw = fs.readFileSync(filepath, 'utf-8').trim();
    if (!raw) return [];
    return raw.split('\n').map(line => JSON.parse(line));
  }

  writeBaselineScores(scores: any[]): void {
    fs.writeFileSync(
      path.join(this.baseDir, 'baseline_scores.json'),
      JSON.stringify(scores, null, 2),
    );
  }

  readBaselineScores(): any[] {
    return JSON.parse(fs.readFileSync(path.join(this.baseDir, 'baseline_scores.json'), 'utf-8'));
  }

  writeCandidatePrompt(prompt: string): void {
    fs.writeFileSync(path.join(this.baseDir, 'candidate_prompt.txt'), prompt);
  }

  readCandidatePrompt(): string {
    return fs.readFileSync(path.join(this.baseDir, 'candidate_prompt.txt'), 'utf-8');
  }

  writeMutationResult(content: string): void {
    fs.writeFileSync(path.join(this.baseDir, 'mutation_result.txt'), content);
  }

  readMutationResult(): string {
    return fs.readFileSync(path.join(this.baseDir, 'mutation_result.txt'), 'utf-8').trim();
  }

  writeMutationPrompt(content: string): void {
    fs.writeFileSync(path.join(this.baseDir, 'mutation_prompt.txt'), content);
  }

  writeFile(name: string, content: string): void {
    fs.writeFileSync(path.join(this.baseDir, name), content);
  }

  readFile(name: string): string {
    return fs.readFileSync(path.join(this.baseDir, name), 'utf-8');
  }

  fileExists(name: string): boolean {
    return fs.existsSync(path.join(this.baseDir, name));
  }

  initResults(): void {
    fs.writeFileSync(path.join(this.baseDir, 'results.jsonl'), '');
  }
}
