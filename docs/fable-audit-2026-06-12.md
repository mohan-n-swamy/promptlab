# Repo Audit & Improvement Plan — promptlab

**Date:** 2026-06-12 · **Method:** 6 parallel audit agents (Architecture, Quality, Security, Testing, Performance, Deps/DevEx/Docs) · **Constraint honored:** analysis only, zero code modified.

---

## Executive Summary

**Health grade: C+ / B- for an early OSS CLI**

The core algorithm is sound — Bayesian strategy selection, 25 mutation types, cross-run learning, and the eval reference file are genuinely well-designed. The problem is a structural split: the same pipeline is implemented twice (API runner + subagent orchestrator) and they have already diverged in correctness-critical ways. One critical bug means multi-accept runs silently discard prior accepted mutations in API mode. One architectural decision (duplication) is the root cause of roughly 40% of all findings.

**Top 3 risks**
1. `runner.ts:309` — stale `parsed` object: every accepted mutation in API mode rebuilds the prompt from the original, silently overwriting cycle-N wins in cycle-N+1. Multi-session overnight runs produce garbage without the user knowing.
2. `runner.ts:31` / `orchestrator.ts:148` — `MUTATION_DESCRIPTIONS` duplicated with diverged content: subagent mode already uses weaker mutation prompts than API mode. Any edit to one won't propagate.
3. Security C1 (`runner.ts:138`): `context.builder` loaded via raw `require()` — arbitrary JS execution from a config file, no allowlist. Critical for a tool intended to run from public repos.

**Top 3 opportunities**
1. Extracting a `core/` pipeline shared by both runner and orchestrator eliminates the duplication root cause and makes both execution modes equivalent by construction.
2. Adding `cache_control` to the static judge header (1200+ tokens repeated per call) cuts judge costs 60–80% with one SDK flag.
3. Adding `"prepare": "tsc"` to `package.json` and a minimal `.github/workflows/ci.yml` (typecheck + build) turns this from "broken on fresh clone" to "works out of the box" — table stakes for OSS.

**What's genuinely strong**
- `src/tracker/mutation-tracker.ts` — genuine cross-run Bayesian learning with persistent priors; well-structured. No other prompt optimizer in OSS does this.
- `src/eval/prompt-engineering-reference.ts` — injecting Anthropic best-practice XML as a first-class artifact into every mutation call is the right design. Not a comment, not a doc — it's load-bearing.
- `src/prompt/parser.ts` — multi-format detection (markdown/xml/delimited/auto) is clean and extensible.
- Config layer (`src/config/schema.ts` + Zod) — validated at load time with good defaults; path to clean error messages is short.
- `subagent/orchestrator.ts:409-415` `rebuildFromSections()` — correct design for state reconstruction; the runner should mirror it.

---

## Repo Map

```
src/
  cli.ts                   Entry + all subcommands (thin, correct)
  config/
    schema.ts              Zod schema + defaults
    loader.ts              findConfig + path resolution
    defaults.ts            DEAD FILE — DEFAULT_CONFIG never imported
  prompt/
    types.ts               MutationType enum, MUTATION_TYPES array
    parser.ts              Multi-format parser (markdown/xml/delimited/auto)
    assembler.ts           Section reassembly + diff
  data/
    types.ts               TestCase, CaseScore, ReplayResult (duplicate — see below)
    loader.ts              Zod-validated loader (BYPASSED by runner + orchestrator)
    sampler.ts             Validation-set sampler
  eval/
    criteria-generator.ts  LLM-generated criteria; no schema validation on output
    rubric.ts              Scoring prompt builder
    judge.ts               62-line Anthropic call wrapper
    scorer.ts              countPasses (used) + computeWeightedScore (DEAD)
    prompt-engineering-reference.ts  35+ Anthropic best practices; load-bearing
  replay/
    engine.ts              Replay + parse
    types.ts               ReplayResult (duplicate of data/types.ts:68)
  loop/
    runner.ts              API-mode autonomous loop (362 lines)
    state.ts               File-based state manager
    selection.ts           shouldKeep decision logic
  subagent/
    orchestrator.ts        Phase-based CLI loop (481 lines) — parallel reimplementation
    batch-builder.ts       buildBaselineScoringBatches (DEAD — never imported)
  tracker/
    mutation-tracker.ts    Bayesian priors + cross-run persistence
  utils/
    anthropic.ts           API client + retry + throttle
    logger.ts              Console logger
data/
  mutation_priors.json     Persisted strategy weights (committed to git)
templates/
  promptlab.yaml           Config template
examples/
  chatbot/, code-reviewer/ Sample use cases
.github/
  DESCRIPTION, FUNDING.yml  No workflows
```

---

## Audit Report

### Critical

**[C1-SEC] Arbitrary code execution via `context.builder`**
`src/config/loader.ts:35`, `src/loop/runner.ts:138`, `src/subagent/orchestrator.ts:51`, `src/cli.ts:151`
`config.context.builder` is `require()`'d with no allowlist, extension check, or content validation. Running `promptlab` against a malicious `promptlab.yaml` from a public repo executes arbitrary JS in the promptlab process. Three separate call sites; all share the same vulnerability.

**[C2-ARCH/PERF] Multi-accept runs silently discard prior accepted mutations (API mode)**
`src/loop/runner.ts:126, 309`
`parsed` is captured from the source file at startup and never updated. `assemblePrompt(replaceSection(parsed, sectionName, mutatedContent))` on line 309 uses the original `parsed.sections`, not the post-accept sections. Cycle 1 accepts section A → disk is correct; cycle 3 accepts section B → `writeBestPrompt` emits original+B, overwriting A's win. The subagent path (`orchestrator.ts:409-415`) does this correctly via `rebuildFromSections()`. The API runner has no equivalent. **Multi-session overnight runs produce wrong output silently.**

**[C3-SEC] Shell script injects `$batch` unquoted into Claude invocation with `--dangerously-skip-permissions`**
`src/subagent/orchestrator.ts:457, 469`
The generated `generate-loop.sh` uses `claude --print --dangerously-skip-permissions "Read $batch and write results..."` where `$batch` is a glob-expanded filename. A crafted filename in `.promptlab/` produces a shell injection into the claude prompt with full permissions bypass.

---

### High

**[H1-ARCH] `MUTATION_DESCRIPTIONS` duplicated and already diverged**
`src/loop/runner.ts:31-57`, `src/subagent/orchestrator.ts:148-174`
Same 25-key map defined twice; the orchestrator copy is trimmed (shorter descriptions per entry). `buildMutationPrompt` behavior already differs between execution modes. Any future edit to a strategy description must be made in two places. Canonical home: `src/prompt/types.ts` beside `MUTATION_TYPES`.

**[H2-QUALITY] Zod-validated loader bypassed by both runner and orchestrator**
`src/loop/runner.ts:125`, `src/subagent/orchestrator.ts:38`
Both use raw `JSON.parse(fs.readFileSync(...)) as TestCase[]`. `src/data/loader.ts` exists, validates, and warns on malformed cases. Bypassing it means a bad test case silently crashes mid-run.

**[H3-PERF] Zero prompt caching on 1200-token static judge header**
`src/eval/rubric.ts:52-73`
Criteria block + judge instructions injected on every judge call. At 30 cycles × 2 judge calls × ~1200 static tokens = 72K+ input tokens of pure cache miss. `@anthropic-ai/sdk 0.39` has `cache_control`; it's not used anywhere. 60–80% judge cost reduction available with one flag.

**[H4-PERF] Baseline scoring sends all test cases in one judge call, no chunking**
`src/loop/runner.ts:168-183`
`judgeConversations(buildScoringPrompt(...allCases))` has no batch split. Replay uses `replayAll` with chunking; scoring does not. Past ~15 verbose test cases the single call hits the 8192 `max_tokens` ceiling and returns a truncated/unparseable response, silently scoring every case as failure.

**[H5-PERF] Worst-case guidance never refreshed after accepted mutations**
`src/loop/runner.ts:222-229`
`worstCases` computed from `baselineScores` at startup, fixed for the entire run. After cycle N accepts a mutation, the worst cases are stale (reflect original-prompt failures, not current-best failures). Mutation guidance degrades toward noise over a long run.

**[H6-SEC] Unconstrained write-anywhere via `output.dir`**
`src/config/loader.ts:33`, `src/loop/state.ts:9`
`path.resolve(configDir, output.dir)` has no containment check. `output: dir: /etc/cron.d` writes state files there. Same for `prompt.path` on `--apply`.

**[H7-SEC] `backfill` command deserializes untrusted JSONL, no schema validation**
`src/cli.ts:374-378`, `src/tracker/mutation-tracker.ts:248-259`
Attacker-controlled mutation names corrupted into `~/.promptlab/mutation_stats.json` corrupt Bayesian priors machine-wide.

**[H8-DEPS] `@anthropic-ai/sdk` 65 minor versions behind**
Installed: 0.39.0 · Latest: 0.104.1. Missing Batch API, new model IDs, streaming reliability fixes, and correctness patches accumulated over 9 months.

**[H9-DEVEX] `dist/` missing on fresh clone — CLI is broken out of the box**
No `"prepare"` script in `package.json`. `"bin": "dist/cli.js"` points to a file that doesn't exist until `npm run build` is run manually. OSS installs from git clone fail silently.

**[H10-DEVEX] No CI**
`.github/` contains only `DESCRIPTION` and `FUNDING.yml`. No typecheck, no build verification, no `npm audit`. Type errors and broken builds land without any gate.

**[H11-DEPS] No `"files"` array in `package.json`**
`npm publish` ships entire repo including `node_modules/`, `src/`, `docs/`, `data/` — estimated 50MB+ vs ~2MB for a filtered publish.

---

### Medium

**[M1-TEST/PERF] `replayBatch` 8192-token cap on multi-case batches; silent empty array on truncation**
`src/replay/engine.ts:83-91`
With 10 cases per chunk and verbose test cases, the model hits the cap, `parseReplayOutput` gets malformed JSON, returns `[]`, and the scorer treats all cases as "No replay available" — false rejection, no error.

**[M2-QUALITY] `state.ts:56,63` — baseline scores typed `any[]` on the hot-path read/write**
The `readBaselineScores`/`writeBaselineScores` methods handle `CaseScore[]` at every callsite; `any[]` typing makes type errors in score structure invisible to the compiler.

**[M3-TEST] `'worst'` validation strategy silently behaves as `'first-N'`**
`src/data/sampler.ts:53`
No caller sorts before `selectValidationCases`. `strategy: 'worst'` in config has zero effect on which cases are selected. No warning emitted.

**[M4-TEST] `computeWeightedScore` exists, is correct, is never called**
`src/eval/scorer.ts:31-43`
Accept/reject decisions use `countPasses()` (raw YES count). Weights in `criteria.yaml` are silently ignored. A guardrail criterion at `weight: 0.5` and a cosmetic criterion at `weight: 0.05` contribute equally.

**[M5-QUALITY] `orchestrator.ts:370-372` — section rotation diverges from `runner.ts`**
Orchestrator rotates every `MUTATION_TYPES.length` cycles (every 25); runner rotates on `consecutiveRejects >= staleness_trigger` (default 5). Two execution modes explore the mutation-section space differently. Undocumented.

**[M6-PERF] `completeBatch` throttle fires at enqueue time, not dispatch time**
`src/utils/anthropic.ts:79-82`
`if (throttleMs > 0 && i > 0) await sleep(throttleMs)` uses the map index, not actual execution slot. All concurrency-wave tasks sleep simultaneously; provides no per-request inter-arrival rate protection.

**[M7-SEC/QUALITY] LLM-generated criteria has no schema validation**
`src/eval/criteria-generator.ts:54-55`
`YAML.parse(result.content)` cast to `CriteriaConfig` with no Zod validation. Missing `criteria` array or wrong field names crash downstream at `criteria.criteria.filter(...)` with an obscure error.

**[M8-QUALITY] `shouldKeep` mixes validation-scoped and batch-scoped baseline in same function**
`src/loop/selection.ts:26-57`
Rules 1–3 filter to validation IDs; Rule 4 (total score delta) uses full batch. Mixed scoping is undocumented; a mutation can pass Rule 3 and fail Rule 4 or vice versa based on batch composition.

**[M9-DEVEX/DOCS] README "3 API calls per cycle" is wrong; actual is 12+**
`README.md:~710`
With 50 test cases and `parallel_chunks: 5`: 1 mutation + 10 replay + 1 judge = 12 minimum. Cost estimate directionally plausible but the framing misleads.

**[M10-DEPS] `p-limit` v3→v7 breaks on upgrade; `zod` v3→v4 needs migration**
`p-limit` v4+ is ESM-only — upgrading without changing `tsconfig.json → moduleResolution: "nodenext"` breaks the build. `zod` v4 changed `.default({})` semantics on nested object schemas; `src/config/schema.ts` is affected.

**[M11-DEVEX] No `.env.example`**
`ANTHROPIC_API_KEY`, `PROMPTLAB_TELEMETRY`, `PROMPTLAB_TELEMETRY_URL` — all undocumented. OSS users get an SDK `AuthenticationError` with no clear "set your API key" message.

---

### Low (one line each)

- **[L1]** `src/config/defaults.ts` — `DEFAULT_CONFIG` exported, never imported; dead file, safe to delete.
- **[L2]** `src/eval/scorer.ts:31` — `computeWeightedScore` exported, no caller anywhere in codebase; dead export.
- **[L3]** `src/subagent/batch-builder.ts:25` — `buildBaselineScoringBatches` exported, never imported; dead function.
- **[L4]** `src/data/types.ts:68` / `src/replay/types.ts:7` — `ReplayResult` defined identically in two files; `data/types.ts` copy has zero consumers.
- **[L5]** `src/loop/runner.ts:237` / `orchestrator.ts:130` — `fullPrompt.replace(sectionContent, ...)` replaces only first occurrence; fails for repeated short section content.
- **[L6]** `src/loop/runner.ts:356` — `advanceTarget(state: any, ...)` — `any` type on private helper that mutates `OptimizationState`.
- **[L7]** `src/data/sampler.ts:68` — `allCases.find(...)!` non-null assertion; stale validation IDs produce silent `undefined`, dropping validation cases.
- **[L8]** `src/tracker/mutation-tracker.ts:147` — floating-point fallback always returns last mutation (`step_back_abstraction`); deterministic bias under small weights.
- **[L9]** `src/tracker/mutation-tracker.ts:263` — `writeFileSync` without atomic rename; crash mid-write truncates `~/.promptlab/mutation_stats.json`, breaking all subsequent runs on the machine.
- **[L10]** `src/tracker/mutation-tracker.ts:43` — `https.request` timeout doesn't close socket; long-lived open handles during overnight runs prevent clean process exit.
- **[L11]** `src/loop/selection.ts:26` — `guardrailRegression` boolean polarity is inverted from natural reading; `true` means "allow regression" (dangerous default).
- **[L12]** `config/schema.ts:36-40` — all three model fields default to Sonnet; replay model could be Haiku for 5× cost reduction.
- **[L13]** `src/prompt/parser.ts` — `parsePromptString`, `getSection` exported; zero callers outside module.
- **[L14]** Telemetry endpoint `promptlab-stats.onrender.com` on Render free tier — almost certainly cold/dead; silently no-ops (fire-and-forget), so no user breakage.
- **[L15]** No `"engines": { "node": ">=18" }` in `package.json`; README says 18+ but nothing enforces it.
- **[L16]** No `CHANGELOG.md`; no `CONTRIBUTING.md` beyond a README stub.
- **[L17]** `generate-loop.sh` prerequisite (Claude Code CLI) not mentioned in README.

---

### Healthy dimensions (one line each)

- Bayesian mutation-tracker with cross-run persistence (`mutation-tracker.ts`) — genuine learning mechanism, not within-run state reset.
- `prompt-engineering-reference.ts` as load-bearing runtime artifact, not a comment — correct design.
- Zod-validated config layer with all defaults co-located in the schema.
- Multi-format prompt parser (markdown/xml/delimited/auto) is clean and correct.
- `rebuildFromSections()` in the subagent orchestrator — correct approach to state reconstruction from disk.
- `p-limit`-based concurrency in `completeBatch` — right primitive for API parallelism.
- `brutal-honesty`-compatible: `shouldKeep` rejects on guardrail regression by default — conservative correct default.
- No hardcoded secrets anywhere in source; API key flows through SDK env-var auto-detection only.
- `npm audit`: 0 vulnerabilities in current lockfile.
- 25 research-backed mutation strategies (DSPy, APE, CoVe, SoT) well-represented in the enum and reference file.

---

## Improvement Strategy

The root cause of ~40% of findings is **parallel reimplementation**: `runner.ts` and `orchestrator.ts` implement the same pipeline independently. They have already diverged (`MUTATION_DESCRIPTIONS` content, section rotation logic, `parsed` staleness, `buildMutationPrompt` output rules). Every future bug fix risks being applied to only one path.

The right fix is a **shared `core/` pipeline** with thin execution adapters:

```
src/core/
  mutate.ts          buildMutationPrompt (single source of truth)
  decide.ts          shouldKeep wrapper
  state-helpers.ts   rebuildFromSections, worstCases refresh, etc.

src/loop/runner.ts   → thin adapter: call core, manage API calls directly
src/subagent/orchestrator.ts → thin adapter: call core, emit files for external agents
```

This single structural change eliminates C2 (stale `parsed`), H1 (`MUTATION_DESCRIPTIONS` drift), M5 (section rotation divergence), and M8 (mixed scoping) by construction — the shared code runs the same logic in both modes.

Secondary priority: **cost and correctness guards** — `cache_control` on judge headers (H3), chunked baseline scoring (H4), refreshed `worstCases` (H5), and replacing raw `require()` with an allowlisted `loadContextBuilder()` (C1).

Third: **OSS hygiene** — `"prepare"` script, `"files"` array, CI workflow, `.env.example`. These are table stakes for a public repo. They unblock external contributors and prevent silent broken installs.

---

## Task Plan

### Quick wins (1–2 hours, no design required)

| # | File | Change | Finding |
|---|---|---|---|
| QW1 | `package.json` | Add `"prepare": "tsc"` to `scripts` | H9 |
| QW2 | `package.json` | Add `"files": ["dist/", "templates/", "examples/", "README.md", "LICENSE"]` | H11 |
| QW3 | `package.json` | Add `"engines": { "node": ">=18" }` | L15 |
| QW4 | repo root | Add `.env.example` with `ANTHROPIC_API_KEY=`, `PROMPTLAB_TELEMETRY=`, `PROMPTLAB_TELEMETRY_URL=` | M11 |
| QW5 | `src/config/defaults.ts` | Delete file (never imported) | L1 |
| QW6 | `src/utils/anthropic.ts` | Add startup guard: `if (!process.env.ANTHROPIC_API_KEY) { console.error('ANTHROPIC_API_KEY not set'); process.exit(1) }` in `getClient()` | M11 |
| QW7 | `src/loop/state.ts:56,63` | Replace `any[]` with `CaseScore[]` | M2 |
| QW8 | `src/loop/runner.ts:356` | Replace `state: any` with `state: OptimizationState` | L6 |
| QW9 | `src/loop/selection.ts:26` | Rename `guardrailRegression` → `allowGuardrailRegression` + invert logic | L11 |
| QW10 | `src/config/schema.ts` | Add `models.replay` default to `'claude-haiku-4-5'` comment explaining Haiku is sufficient | L12 |

---

### Milestone 0 — Correctness and security floor (target: before any OSS promotion)

**M0.1 — Fix `runner.ts` stale `parsed` (C2)**
```typescript
// src/loop/runner.ts — after writing accepted section to state
state.writeSection(sectionName, mutatedContent);
// Add:
parsed = parsePrompt(state.readCandidatePrompt() ?? raw, config.prompt.format);
```
Simpler alternative: call `rebuildFromSections(state, parsed)` (copy the subagent's existing pattern).

**M0.2 — `MUTATION_DESCRIPTIONS` single source of truth (H1)**
Move the full map to `src/prompt/types.ts` as `export const MUTATION_DESCRIPTIONS: Record<MutationType, string> = { ... }`. Delete from `runner.ts` and `orchestrator.ts`; import from types.

**M0.3 — Sandbox `context.builder` (C1)**
```typescript
// src/utils/load-context-builder.ts
export function loadContextBuilder(configDir: string, builderPath: string) {
  const resolved = path.resolve(configDir, builderPath);
  const ext = path.extname(resolved);
  if (!['.js', '.cjs'].includes(ext)) throw new Error(`context.builder must be .js or .cjs, got: ${ext}`);
  if (!resolved.startsWith(configDir)) throw new Error(`context.builder must be inside config dir`);
  if (!fs.existsSync(resolved)) throw new Error(`context.builder not found: ${resolved}`);
  return require(resolved);
}
```
Replace all three `require(config.context.builder)` call sites.

**M0.4 — Chunked baseline scoring (H4)**
`buildScoringPrompt` already supports a subset; wrap `runner.ts:168-183` baseline call in the same `completeBatch`-style loop used by `replayAll`.

**M0.5 — Prompt caching on judge header (H3)**
```typescript
// src/eval/rubric.ts — in buildScoringPrompt
{
  type: 'text',
  text: JUDGE_HEADER_BLOCK,
  cache_control: { type: 'ephemeral' }  // SDK 0.39+ supports this
}
```
Apply to both the criteria block and the instructions preamble in every judge call.

**M0.6 — Route `require()` path relative to config file (M context)**
All three call sites use `require(config.context.builder)` where `config.context.builder` is already `path.resolve(configDir, ...)` in `loader.ts`. Confirm the resolved path is passed through correctly; if not, fix at the loader level so the require call always receives an absolute path.

---

### Milestone 1 — Extract `core/` shared pipeline

**Goal:** `runner.ts` and `orchestrator.ts` both call `core/mutate.ts`, `core/decide.ts`, and `core/state-helpers.ts`. No business logic duplicated between them.

Key extractions:
- `buildMutationPrompt(config, section, content, otherContext, failures, worstCases)` → `src/core/mutate.ts`
- `shouldKeep(candidate, baseline, criteria, config)` → already in `loop/selection.ts`; just ensure both runners import from there, not inline
- `rebuildFromSections(state, originalParsed)` → `src/core/state-helpers.ts` (copy from orchestrator, remove from runner's stale-`parsed` pattern)
- `refreshWorstCases(state, testCases)` → `src/core/state-helpers.ts` (fix H5 — worstCases refresh after accept)
- Section rotation logic → single function with consistent `staleness_trigger`-based semantics (fix M5)

After this milestone: both execution modes are equivalent by construction. A test written against core functions covers both.

---

### Milestone 2 — Test coverage for the core pipeline

The tool whose value prop is catching regressions has zero automated tests. Minimum viable test suite:

| Test | Target | Covers |
|---|---|---|
| `parser.test.ts` | All 4 format variants + auto-detect | G1, G2 |
| `selection.test.ts` | `shouldKeep` — guardrail regression, per-criterion, validation-score, weighted score | M4, B5 |
| `sampler.test.ts` | `'worst'` strategy with pre-scored cases | B4/M3 |
| `state.test.ts` | Write-read roundtrip; `rebuildFromSections` after multi-accept | C2/B1 |
| `mutation-tracker.test.ts` | Bayesian selection distribution; `selectMutation` fallback | G5 |
| `judge.test.ts` | Parse fallback path (regex) field normalization | B2 |

Use `node:test` (Node 18 built-in) — zero new test-framework deps.

Add `.github/workflows/ci.yml`:
```yaml
on: [push, pull_request]
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 18 }
      - run: npm ci
      - run: npx tsc --noEmit
      - run: node --test tests/
      - run: npm audit
```

---

### Milestone 3 — OSS promotion readiness

- Upgrade `@anthropic-ai/sdk` to latest (0.104+); verify call-site compatibility at `.messages.create` and `.usage` fields (H8)
- Add `CONTRIBUTING.md` with fork/branch/PR/commit-style guide
- Add `CHANGELOG.md` (one entry: v0.1.0 — initial release)
- Fix README: "3 API calls per cycle" → actual formula; update Sonnet pricing; add Claude Code CLI prerequisite for subagent mode
- Atomic write for `mutation-tracker.ts:263`: `writeFileSync(tmpPath, data)` + `renameSync(tmpPath, statsPath)` (L9)
- Fix `https.request` timeout to call `req.destroy()` in the `'timeout'` handler (L10)
- Delete dead exports: `computeWeightedScore`, `buildBaselineScoringBatches`, `parsePromptString`, `getSection`, `SampleResult`

---

## Implementation Sketches — Top 3

### 1. Fix stale `parsed` in `runner.ts` (C2 — highest correctness risk)

```typescript
// src/loop/runner.ts — after line 309 (writeBestPrompt call)
// BEFORE (broken):
const newPrompt = assemblePrompt(replaceSection(parsed, sectionName, mutatedContent));
state.writeBestPrompt(newPrompt);

// AFTER: rebuild from all sections on disk, same as orchestrator.rebuildFromSections()
const allSections = parsed.sections.map(s => ({
  ...s,
  content: state.readSection(s.name) ?? s.content
}));
const newPrompt = assemblePrompt({ ...parsed, sections: allSections });
state.writeBestPrompt(newPrompt);
// Also refresh worst cases:
const updatedScores = state.readBaselineScores() as CaseScore[];
worstCases = updatedScores
  .sort((a, b) => a.totalScore - b.totalScore)
  .slice(0, config.optimization.worst_cases_sample ?? 5);
```

### 2. Prompt caching on judge header (H3 — highest cost impact)

```typescript
// src/eval/rubric.ts — buildScoringPrompt signature change
export function buildScoringPrompt(criteria: CriteriaConfig, transcripts: string[]): MessageParam[] {
  const systemBlock = {
    type: 'text' as const,
    text: buildJudgeSystemPrompt(criteria),  // extract static portion
    cache_control: { type: 'ephemeral' as const }
  };
  return [
    { role: 'user', content: [systemBlock, { type: 'text', text: buildTranscriptsBlock(transcripts) }] }
  ];
}
```
The static portion (criteria definitions + judge instructions) is ~1200 tokens; it's identical across all calls within a run. One `cache_control: { type: 'ephemeral' }` flag on first call caches it for 5 minutes — covers all cycles in a typical run. At Sonnet pricing this is a 60–80% reduction on judge input costs.

### 3. `loadContextBuilder` sandbox (C1 — highest security risk)

```typescript
// src/utils/load-context-builder.ts (new file)
import path from 'path';
import fs from 'fs';

const ALLOWED_EXTENSIONS = new Set(['.js', '.cjs']);

export function loadContextBuilder(
  configDir: string,
  builderRelPath: string
): (testCase: TestCase) => string {
  const resolved = path.resolve(configDir, builderRelPath);
  if (!ALLOWED_EXTENSIONS.has(path.extname(resolved))) {
    throw new Error(
      `context.builder must be a .js or .cjs file (got ${path.extname(resolved)})`
    );
  }
  const canonical = fs.realpathSync.native(configDir);
  if (!resolved.startsWith(canonical + path.sep)) {
    throw new Error(
      `context.builder path escapes config directory (path traversal rejected)`
    );
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`context.builder not found: ${resolved}`);
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require(resolved);
  if (typeof mod !== 'function' && typeof mod.default !== 'function') {
    throw new Error(`context.builder must export a function, got ${typeof mod}`);
  }
  return typeof mod === 'function' ? mod : mod.default;
}
```
Replace all three `require(config.context.builder)` call sites (`runner.ts:138`, `orchestrator.ts:51`, `cli.ts:151`) with `loadContextBuilder(configDir, config.context.builder)`.

---

## Open Questions

1. **API mode vs subagent mode — intended primary path?** The orchestrator (481 lines) is larger than the runner (362 lines), suggesting subagent mode has received more development attention. If API mode is being sunset, the correct action is to fix the subagent path fully and deprecate the runner — not to sync them. If both stay, the `core/` extraction is mandatory.

2. **`compute WeightedScore` — intentionally unused?** The weights in `criteria.yaml` are documented and schema-validated but silently ignored in every accept/reject decision. Was this a placeholder for a future feature or an oversight? If intentional, the `weight` field should be removed from the schema or documented as "informational only."

3. **Telemetry endpoint viability.** `promptlab-stats.onrender.com` on a free Render tier will have spun down. Is there intent to run a real telemetry collector? If not, the telemetry feature should be removed from the README (it reads as a live feature) or the endpoint URL should be configurable-only with a clear "bring your own collector" framing.

4. **Relationship to `autoprompt` (the domain wrapper).** The CLAUDE.md says autoprompt wraps promptlab for ORG-specific use. Are there design decisions in promptlab (test-case schema, config fields, mutation types) that are being silently constrained by autoprompt's needs? If so, OSS promptlab config surface should be validated against what autoprompt actually requires before breaking changes are shipped.

5. **`data/mutation_priors.json` committed to git.** This file is tracked (not in `.gitignore`) and will be public on GitHub. It exposes run history (which mutation strategies have been accepted/rejected, relative weights). Is this intentional? If it's meant as a "cold start" seeded prior for new users, document it explicitly. If it's personal run data, add to `.gitignore` and provide a `data/mutation_priors.example.json` with equal-weight defaults.