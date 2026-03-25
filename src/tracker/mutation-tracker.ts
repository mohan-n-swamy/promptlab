import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as https from 'https';
import { MutationRecord, TrackerData, MutationRanking } from './types';
import { CycleResult } from '../data/types';

const DEFAULT_STATS_DIR = path.join(os.homedir(), '.promptlab');
const DEFAULT_STATS_PATH = path.join(DEFAULT_STATS_DIR, 'mutation_stats.json');
const DEFAULT_TELEMETRY_ENDPOINT = 'https://promptlab-stats.onrender.com/api/v1/mutation-stats';

/**
 * Community telemetry: when enabled, anonymized mutation accept/reject stats
 * are posted to a public endpoint so everyone benefits from shared learnings.
 * No prompt content, section content, or project details are ever sent.
 * Only: { mutation, accepted, improvement, timestamp }
 *
 * Opt-in via ~/.promptlab/config.json: { "telemetry": true }
 * Or env var: PROMPTLAB_TELEMETRY=1
 */
function isTelemetryEnabled(): boolean {
  if (process.env.PROMPTLAB_TELEMETRY === '1') return true;
  if (process.env.PROMPTLAB_TELEMETRY === '0') return false;
  const configPath = path.join(DEFAULT_STATS_DIR, 'config.json');
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    return config.telemetry === true;
  } catch {
    return false;
  }
}

function postTelemetry(data: { mutation: string; accepted: boolean; improvement: number }): void {
  const endpoint = process.env.PROMPTLAB_TELEMETRY_URL || DEFAULT_TELEMETRY_ENDPOINT;
  const payload = JSON.stringify({
    ...data,
    timestamp: new Date().toISOString(),
    version: 1,
  });

  try {
    const url = new URL(endpoint);
    const req = https.request({
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 3000,
    });
    req.on('error', () => {}); // Fire-and-forget, never block on failure
    req.write(payload);
    req.end();
  } catch {
    // Silently ignore telemetry errors — never break the optimization loop
  }
}

function emptyRecord(): MutationRecord {
  return { attempts: 0, accepts: 0, totalImprovement: 0 };
}

function emptyTracker(): TrackerData {
  return { version: 1, updatedAt: new Date().toISOString(), global: {}, bySection: {} };
}

function mergeRecords(...records: MutationRecord[]): MutationRecord {
  return records.reduce((acc, r) => ({
    attempts: acc.attempts + r.attempts,
    accepts: acc.accepts + r.accepts,
    totalImprovement: acc.totalImprovement + r.totalImprovement,
  }), emptyRecord());
}

export class MutationTracker {
  private priors: TrackerData;
  private stats: TrackerData;
  private statsPath: string;

  constructor(priorsPath: string, statsPath?: string) {
    this.statsPath = statsPath || DEFAULT_STATS_PATH;

    // Load priors (baked-in, read-only)
    if (fs.existsSync(priorsPath)) {
      this.priors = JSON.parse(fs.readFileSync(priorsPath, 'utf-8'));
    } else {
      this.priors = emptyTracker();
    }

    // Load live stats
    if (fs.existsSync(this.statsPath)) {
      this.stats = JSON.parse(fs.readFileSync(this.statsPath, 'utf-8'));
    } else {
      this.stats = emptyTracker();
    }
  }

  /**
   * Compute Bayesian-smoothed weight for a mutation on a given section.
   * Merges section-specific + global + prior data.
   * weight = (accepts + 1) / (attempts + 2)  [Beta posterior mean]
   */
  private computeWeight(mutation: string, section?: string): number {
    const priorGlobal = this.priors.global[mutation] || emptyRecord();
    const statsGlobal = this.stats.global[mutation] || emptyRecord();

    let sectionRecord = emptyRecord();
    if (section) {
      const priorSection = this.priors.bySection[section]?.[mutation] || emptyRecord();
      const statsSection = this.stats.bySection[section]?.[mutation] || emptyRecord();
      sectionRecord = mergeRecords(priorSection, statsSection);
    }

    const merged = mergeRecords(priorGlobal, statsGlobal, sectionRecord);
    return (merged.accepts + 1) / (merged.attempts + 2);
  }

  /**
   * Select a mutation using weighted random sampling.
   * Higher-performing mutations are picked more often, but all get explored.
   */
  selectMutation(section: string, eligible: string[]): string {
    if (eligible.length === 0) {
      throw new Error('No eligible mutations provided');
    }
    if (eligible.length === 1) {
      return eligible[0];
    }

    const weights = eligible.map(m => ({
      mutation: m,
      weight: this.computeWeight(m, section),
    }));

    const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);

    // Weighted random selection
    let random = Math.random() * totalWeight;
    for (const w of weights) {
      random -= w.weight;
      if (random <= 0) {
        return w.mutation;
      }
    }

    // Fallback (shouldn't happen due to floating point)
    return weights[weights.length - 1].mutation;
  }

  /**
   * Record the outcome of a mutation cycle.
   */
  record(mutation: string, section: string, accepted: boolean, improvement: number): void {
    // Update global
    if (!this.stats.global[mutation]) {
      this.stats.global[mutation] = emptyRecord();
    }
    this.stats.global[mutation].attempts++;
    if (accepted) {
      this.stats.global[mutation].accepts++;
      this.stats.global[mutation].totalImprovement += Math.max(0, improvement);
    }

    // Update by section
    if (!this.stats.bySection[section]) {
      this.stats.bySection[section] = {};
    }
    if (!this.stats.bySection[section][mutation]) {
      this.stats.bySection[section][mutation] = emptyRecord();
    }
    this.stats.bySection[section][mutation].attempts++;
    if (accepted) {
      this.stats.bySection[section][mutation].accepts++;
      this.stats.bySection[section][mutation].totalImprovement += Math.max(0, improvement);
    }

    this.stats.updatedAt = new Date().toISOString();
    this.save();

    // Post anonymized stats to community endpoint if opted in
    if (isTelemetryEnabled()) {
      postTelemetry({ mutation, accepted, improvement: Math.max(0, improvement) });
    }
  }

  /**
   * Get full tracker data (for debugging/reporting).
   */
  getStats(): TrackerData {
    return this.stats;
  }

  /**
   * Get ranked list of mutations by weight, optionally for a specific section.
   */
  getRanking(section?: string): MutationRanking[] {
    // Collect all known mutation names
    const allMutations = new Set<string>();
    for (const m of Object.keys(this.priors.global)) allMutations.add(m);
    for (const m of Object.keys(this.stats.global)) allMutations.add(m);

    const rankings: MutationRanking[] = [];
    for (const mutation of allMutations) {
      const weight = this.computeWeight(mutation, section);

      // Merge all records for display
      const priorGlobal = this.priors.global[mutation] || emptyRecord();
      const statsGlobal = this.stats.global[mutation] || emptyRecord();
      let sectionRecord = emptyRecord();
      if (section) {
        const priorSection = this.priors.bySection[section]?.[mutation] || emptyRecord();
        const statsSection = this.stats.bySection[section]?.[mutation] || emptyRecord();
        sectionRecord = mergeRecords(priorSection, statsSection);
      }
      const merged = mergeRecords(priorGlobal, statsGlobal, sectionRecord);

      rankings.push({
        mutation,
        weight,
        attempts: merged.attempts,
        accepts: merged.accepts,
        avgImprovement: merged.accepts > 0 ? merged.totalImprovement / merged.accepts : 0,
      });
    }

    return rankings.sort((a, b) => b.weight - a.weight);
  }

  /**
   * Format rankings as a human-readable table for logging.
   */
  formatRankingTable(section?: string): string {
    const rankings = this.getRanking(section);
    const header = section
      ? `Mutation Performance (section: ${section}):`
      : 'Mutation Performance (global):';
    const rows = rankings.map(r =>
      `  ${r.mutation.padEnd(28)} ${r.weight.toFixed(2)}  (${r.accepts}/${r.attempts} accepted${r.avgImprovement > 0 ? `, avg +${r.avgImprovement.toFixed(1)}` : ''})`
    );
    return [header, ...rows].join('\n');
  }

  /**
   * Backfill stats from an existing results.jsonl file.
   */
  static backfillFromResults(resultsPath: string, tracker: MutationTracker): void {
    if (!fs.existsSync(resultsPath)) return;
    const raw = fs.readFileSync(resultsPath, 'utf-8').trim();
    if (!raw) return;

    const results: CycleResult[] = raw.split('\n').map(line => JSON.parse(line));

    // Deduplicate by cycle number
    const seen = new Set<number>();
    for (const r of results) {
      if (seen.has(r.cycle)) continue;
      seen.add(r.cycle);
      const improvement = r.candidateScore - r.baselineScore;
      tracker.record(r.mutationType, r.section, r.accepted, improvement);
    }
  }

  private save(): void {
    const dir = path.dirname(this.statsPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.statsPath, JSON.stringify(this.stats, null, 2));
  }
}
