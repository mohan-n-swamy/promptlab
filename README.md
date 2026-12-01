# PromptLab — Autonomous LLM Prompt Optimization Framework

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org/)

> **Automated prompt engineering for Claude, GPT, Gemini, and any LLM.** 25 research-backed mutation strategies. Bayesian-weighted selection that learns what works. Community stats sharing.

**PromptLab** is an open-source CLI tool that **automatically improves your LLM system prompts** using an iterative mutate-replay-score-decide optimization loop. Point it at any system prompt, give it test conversations and evaluation criteria, and let it run overnight — wake up to a measurably better prompt with a full audit trail of every change.

Built for prompt engineers, AI engineers, and anyone who maintains system prompts for chatbots, AI agents, code assistants, content generators, RAG pipelines, or any LLM-powered application.

**25 mutation strategies** sourced from Anthropic, OpenAI, Google, Microsoft, and academic research (DSPy, APE, CoVe, SoT). A **global performance tracker** learns which strategies work best — across projects, across runs — so every optimization starts smarter than the last.

---

## Why PromptLab?

**Manual prompt tuning doesn't scale.** You tweak a sentence, test a few cases, ship it, and discover regressions two days later. PromptLab replaces this with systematic, automated optimization:

- **Autonomous** — runs unattended for hours. No human-in-the-loop required.
- **Safe** — guardrail criteria prevent safety regressions. Validation pinning catches subtle quality drops.
- **Measurable** — every mutation is scored against binary criteria with full per-case breakdowns.
- **Auditable** — JSONL results log with accept/reject reasoning for every cycle.
- **Generic** — works with any prompt format (Markdown, XML, custom delimiters) and any use case.

### What It's Good For

| Use Case | Example |
|----------|---------|
| Customer support chatbots | Reduce unnecessary escalations while maintaining safety |
| Code review assistants | Improve bug detection accuracy and reduce false positives |
| Content generation | Optimize tone, structure, and adherence to brand guidelines |
| RAG system prompts | Better context utilization and answer accuracy |
| AI agent instructions | Improve tool selection, planning, and task completion |
| Classification prompts | Higher accuracy across edge cases |
| Summarization prompts | Better coverage, conciseness, and factual accuracy |

---

## How It Works

PromptLab treats prompt optimization as a **search problem** over the space of section rewrites:

```
                    ┌──────────────┐
                    │  Parse Prompt │  Split into named sections
                    │  into Sections│  (markdown ## headers, XML tags, etc.)
                    └──────┬───────┘
                           │
                    ┌──────▼───────┐
                    │Score Baseline │  Judge current prompt against all test cases
                    │              │  using LLM-as-judge with your criteria
                    └──────┬───────┘
                           │
              ┌────────────▼────────────┐
              │   Optimization Loop     │
              │                         │
              │  for each cycle:        │
              │                         │
              │  1. SELECT section +    │
              │     mutation type       │
              │                         │
              │  2. MUTATE: LLM rewrites│◄──── reword, reorder, add examples,
              │     the target section  │      remove redundancy, sharpen boundaries
              │                         │
              │  3. REPLAY: simulate    │
              │     test conversations  │
              │     against candidate   │
              │                         │
              │  4. SCORE: LLM-as-judge │
              │     evaluates each case │
              │     per criterion       │
              │                         │
              │  5. DECIDE: accept if   │◄──── guardrail check, regression check,
              │     improvement meets   │      validation set check, min improvement
              │     all thresholds      │
              │                         │
              └────────────┬────────────┘
                           │
                    ┌──────▼───────┐
                    │  Best Prompt  │  Accumulated accepted mutations
                    │  + Audit Log  │  with full scoring history
                    └──────────────┘
```

### Anthropic Best Practices Built Into Every Mutation

Every mutation prompt is injected with a comprehensive, structured XML reference of **Anthropic's official prompt engineering best practices** — sourced from their [prompting best practices guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices). The mutator LLM is guided by 13 categories and 35+ specific techniques:

| Category | Key Techniques |
|----------|---------------|
| Clarity & Directness | Imperative mood, specific output constraints, sequential steps |
| Context & Motivation | Explain WHY rules matter — Claude generalizes from explanation |
| Few-Shot Examples | 3-5 diverse examples in `<example>` tags, show correct AND incorrect |
| XML Structure | `<instructions>`, `<context>`, `<rules>` tags reduce misinterpretation |
| Role Assignment | Specific roles + explicit CAN/CANNOT capability boundaries |
| Long Context | Data at top, queries at bottom (+30% quality), quote grounding |
| Chain of Thought | `<thinking>` tags, self-check before final answer, step-by-step |
| Output Control | Format specification, preamble elimination, front-load answers |
| Guardrails | Positive framing, grouped visually, NEVER/ALWAYS used sparingly |
| Decision Logic | Explicit if/then rules, specific triggers, default/else paths |
| Data Handling | Declare availability, specify format, distinguish trust levels |
| Prompt Chaining | Generate -> critique -> refine self-correction pattern |
| Anti-Patterns | Contradictory rules, redundancy, vague quantifiers, over-prompting |

This means every mutation PromptLab generates is informed by the same techniques Anthropic recommends — not just "rewrite this better" but "apply primacy ordering, use explicit if/then logic, add worked examples, eliminate vague quantifiers."

See [`src/eval/prompt-engineering-reference.ts`](src/eval/prompt-engineering-reference.ts) for the full reference.

### 25 Mutation Strategies

Sourced from Anthropic, OpenAI, Google, Microsoft, and academic research. Each is a specific, actionable text transformation — not vague advice.

#### Core (5) — Anthropic Prompt Engineering Guide
| Type | Source | What It Does |
|------|--------|-------------|
| `reword` | [Anthropic — Be Clear and Direct](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/be-clear-and-direct) | Rewrite with clearer, more precise language. Imperative mood, specific instructions. |
| `reorder` | [Anthropic — Long Context Tips](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/long-context-window-tips) | Move important rules first (LLMs have primacy bias). Group related rules. |
| `add_example` | [Anthropic — Multishot Prompting](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/multishot-prompting) | Add worked examples for failure cases (few-shot learning). |
| `remove_redundancy` | [Anthropic — Best Practices](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Merge overlapping rules. Remove filler. Shorter = less confusion. |
| `sharpen_boundary` | [Anthropic — Be Clear and Direct](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/be-clear-and-direct) | Make decision criteria more precise. Clarify edge cases. |

#### Advanced (7) — Anthropic Best Practices
| Type | Source | What It Does |
|------|--------|-------------|
| `add_cot` | [Anthropic — Chain of Thought](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/chain-of-thought) | Add step-by-step reasoning checklist (chain-of-thought). |
| `xml_structure` | [Anthropic — Use XML Tags](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/use-xml-tags) | Restructure into semantic XML tags for unambiguous parsing. |
| `add_context_why` | [Anthropic — Best Practices](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Add WHY explanations to major rules — LLMs generalize from motivation. |
| `positive_reframe` | [Anthropic — Best Practices](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Convert "don't do X" into "do A instead" — positive framing is more effective. |
| `explicit_routing` | [Anthropic — Best Practices](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Convert vague decisions into IF/THEN/ELSE with specific triggers and defaults. |
| `data_grounding` | [Anthropic — Best Practices](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Declare data availability, trust levels, anti-hallucination rules. |
| `anti_pattern_fix` | [Anthropic — Best Practices](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Audit for contradictory rules, implicit assumptions, vague quantifiers. |

#### Quality Controls (8) — OpenAI, Google, Microsoft
| Type | Source | What It Does |
|------|--------|-------------|
| `self_critique` | [Google — Prompting Strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies) | Add post-generation verification: "verify your response satisfies all constraints." |
| `escape_hatch` | [Microsoft — Prompt Engineering](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering) | Add explicit fallback clauses: "if data is unavailable, do X." Reduces hallucination. |
| `task_decomposition` | [Microsoft — Prompt Engineering](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering), [Google — Prompting Strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies) | Split monolithic instructions into numbered, independently verifiable sub-steps. |
| `response_prefix` | [Google — Prompting Strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies), [Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering) | Prime output format by starting the expected structure in the prompt. |
| `repeat_instruction` | [Microsoft — Prompt Engineering](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering) | Duplicate critical instruction at end to exploit recency bias. |
| `role_persona` | [OpenAI — Prompt Engineering](https://platform.openai.com/docs/guides/prompt-engineering), [Google](https://ai.google.dev/gemini-api/docs/prompting-strategies) | Define specific expert persona with domain expertise and behavioral style. |
| `risk_tiering` | [Google — Agentic Prompting](https://ai.google.dev/gemini-api/docs/prompting-strategies) | Classify actions into risk tiers: safe (proceed), moderate (confirm), high (authorize). |
| `output_structure_template` | [OpenAI — Prompt Engineering](https://platform.openai.com/docs/guides/prompt-engineering), [Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering) | Replace free-form output with rigid structural template (JSON schema, fields). |

#### Research-Backed (5) — Academic Papers
| Type | Source | What It Does |
|------|--------|-------------|
| `generate_knowledge_first` | [Liu et al. 2022 — Generated Knowledge Prompting](https://arxiv.org/abs/2110.08387) | Pre-reasoning step: generate domain knowledge before applying it to the task. |
| `rephrase_before_respond` | [Deng et al. 2023 — Rephrase and Respond](https://arxiv.org/abs/2311.04205) | Restate the user's input before responding — reduces misinterpretation. |
| `system2_attention` | [Weston & Sukhbaatar 2023 — System 2 Attention](https://arxiv.org/abs/2311.11829) | Filter out irrelevant context/distractors before reasoning. |
| `skeleton_then_detail` | [Ning et al. 2023 — Skeleton-of-Thought](https://arxiv.org/abs/2307.15337) | Outline response structure first, then fill sections. |
| `step_back_abstraction` | [Zheng et al. 2023 — Step-Back Prompting](https://arxiv.org/abs/2310.06117) | Derive high-level principles before reasoning about specifics. |

### Bayesian Mutation Selection

PromptLab doesn't cycle through mutations blindly. A **global performance tracker** learns which strategies work best:

- **Per-mutation tracking**: accept/reject rate and score improvement for each strategy
- **Per-section tracking**: "add_example works on playbooks but not routing rules"
- **Cross-project learning**: `~/.promptlab/mutation_stats.json` accumulates across all projects
- **Baked-in priors**: new installs start with data from production optimization runs
- **Bayesian weighting**: `weight = (accepts + 1) / (attempts + 2)` — proven strategies picked more often, new ones get fair trials, bad ones fade but never reach zero

```bash
# See what's working
npx promptlab stats

# Section-specific rankings
npx promptlab stats --section playbook
```

Example output:
```
Mutation Performance (global):
  add_example              0.72  (13/18 accepted, avg +2.1)
  explicit_routing         0.67  (6/9 accepted, avg +1.8)
  add_cot                  0.60  (5/8 accepted, avg +1.5)
  reword                   0.45  (8/18 accepted, avg +0.8)
  reorder                  0.25  (2/8 accepted, avg +0.3)
```

### The Four-Rule Accept/Reject Decision

A mutation is accepted only if ALL of these pass:

1. **No guardrail regression** — safety criteria (hallucination, compliance) must not get worse on validation cases
2. **No single criterion regresses >20%** — prevents trading one quality for another
3. **Validation set holds** — pinned validation cases must not regress (catches subtle regressions)
4. **Total score improves by threshold** — net improvement must exceed configurable minimum (default: +2 passes)

---

## Community Telemetry — Help Everyone Optimize Better

PromptLab can optionally share **anonymized mutation stats** with the community. When enabled, every optimization cycle you run helps everyone else's future runs start smarter.

**What's shared:** mutation type, accept/reject, score improvement amount, timestamp.
**What's NEVER shared:** prompt content, section content, test cases, project details, API keys.

```bash
# Opt in (one-time)
npx promptlab telemetry on

# Check status
npx promptlab telemetry status

# Opt out anytime
npx promptlab telemetry off

# Or use env var
PROMPTLAB_TELEMETRY=1 npx promptlab optimize
```

**Why this matters:** With enough community data, PromptLab can answer questions like "which mutation strategies work best with Claude Sonnet for customer support prompts?" — turning individual experiments into collective intelligence.

You can also backfill stats from existing optimization runs:
```bash
npx promptlab backfill ./results.jsonl
```

---

## Quick Start

### Prerequisites

- **Node.js 18+**
- **Anthropic API key** — set `ANTHROPIC_API_KEY` environment variable

### Installation

```bash
git clone https://github.com/mohan-n-swamy/promptlab.git
cd promptlab
npm install
```

### 1. Set Up Your Project

```bash
# Copy the template config
cp templates/promptlab.yaml ./promptlab.yaml
```

Edit `promptlab.yaml`:

```yaml
prompt:
  path: "./my-prompt.md"        # Your system prompt file
  frozen_sections: ["identity"]  # Sections to never modify

test_cases:
  path: "./test-cases.json"      # Your test conversations

criteria:
  use_case: |
    A customer support chatbot that helps users with order inquiries,
    returns, and account issues. It should be helpful and accurate
    while never making promises it can't keep.
```

### 2. Generate Evaluation Criteria

```bash
npx promptlab init --criteria-only
```

This calls the LLM with your `use_case` description and generates a `criteria.yaml` file with binary scoring criteria, weights, guardrail flags, and detailed rubrics. **Review and edit this file** before optimizing.

### 3. Validate Configuration

```bash
npx promptlab validate
```

Output:
```
Config: OK
Test cases: 50 valid
Prompt: 6 sections (markdown)
Criteria: 8 criteria
  Guardrails: 2
  Total weight: 1.00
Optimizable sections: playbook, routing_rules, communication_style, hard_rules

Validation passed.
```

### 4. Score Your Baseline

```bash
npx promptlab baseline
```

Replays all test cases against your current prompt and scores them. This is your starting point.

### 5. Optimize

```bash
# Run 20 optimization cycles (fully autonomous)
npx promptlab optimize --cycles 20

# Or target specific sections
npx promptlab optimize --sections "playbook,routing_rules"
```

### 6. Review Results

```bash
npx promptlab report
```

Output:
```
=== PromptLab Optimization Report ===

Total cycles: 20
Accepted: 4
Rejected: 16

Accepted mutations:
  Cycle 0: playbook (reword) +8
  Cycle 3: routing_rules (sharpen_boundary) +5
  Cycle 8: playbook (add_example) +3
  Cycle 14: communication_style (remove_redundancy) +2
```

### 7. Apply the Optimized Prompt

```bash
# Preview changes
npx promptlab export

# Write optimized prompt back to source file
npx promptlab export --apply
```

---

## Two Execution Modes

### API Mode (Default)

Single-process, fully autonomous. Makes Anthropic API calls directly for mutation, replay, and scoring. Best for: running optimization as a background process.

```bash
npx promptlab optimize --cycles 30
```

### Subagent Mode

Phase-based CLI that reads and writes files for external agent processing. Designed for use with **Claude Code** or similar AI coding agents. Best for: leveraging agent capabilities and running overnight.

```bash
# Initialize
npx promptlab cycle init

# Each cycle phase
npx promptlab cycle prepare
npx promptlab cycle build-mutation    # writes mutation_prompt.txt
# → agent processes → writes mutation_result.txt
npx promptlab cycle apply-mutation
npx promptlab cycle build-replay      # writes replay_batch0.txt, replay_batch1.txt, ...
# → agents process in parallel → write replay_batch0_result.json, ...
npx promptlab cycle build-scoring     # writes scoring_batch0.txt, ...
# → agents process in parallel → write scoring_batch0_result.json, ...
npx promptlab cycle decide            # accept or reject
```

#### Autonomous Overnight Execution

Generate a self-running shell script:

```bash
npx promptlab generate-loop
bash run-loop.sh  # runs all cycles unattended
```

The generated script dispatches Claude Code subagents with `--dangerously-skip-permissions` for fully autonomous execution.

---

## Configuration Reference

PromptLab is configured via `promptlab.yaml`. Full reference:

```yaml
version: "1"

prompt:
  path: "./prompt.md"              # Path to your system prompt
  format: "auto"                   # auto | markdown | xml | delimited
  delimiters:                      # Only needed for format: delimited
    start: "## "
    end: null
  frozen_sections: ["identity"]    # Sections never modified
  primary_sections: ["playbook"]   # Sections optimized first

test_cases:
  path: "./test-cases.json"
  validation:
    count: 5                       # Number of pinned validation cases
    strategy: "diverse"            # diverse | worst | random | manual
  batch:
    size: 50                       # Cases per cycle
    parallel_chunks: 5             # Parallel API batches

criteria:
  path: "./criteria.yaml"
  auto_generate: true              # Generate from use_case on init
  use_case: "Describe your system..."

models:
  mutation: "claude-sonnet-4-6"    # Model for generating rewrites
  replay: "claude-sonnet-4-6"     # Model for simulating conversations
  judge: "claude-sonnet-4-6"      # Model for scoring quality

thresholds:
  min_improvement: 2               # Minimum score gain to accept
  max_regression_per_criterion: 0.2  # Max 20% regression on any criterion
  guardrail_regression: false      # Never allow guardrail regression
  staleness_trigger: 5             # Switch section after N rejections

execution:
  mode: "api"                      # api | subagent
  max_cycles: 30                   # Total optimization cycles
  concurrency: 5                   # Parallel API calls
  throttle_ms: 200                 # Delay between API calls

context:
  builder: null                    # Path to custom context builder module

output:
  dir: "./.promptlab"              # Working directory for state files
```

---

## Prompt Format Support

PromptLab auto-detects your prompt format, or you can specify it explicitly:

### Markdown (most common)

```markdown
## Identity
You are a helpful assistant...

## Rules
1. Never make stuff up
2. Always cite sources

## Playbook
### Greeting
Start with a friendly hello...
```

### XML

```xml
<section name="identity">
You are a helpful assistant...
</section>

<section name="rules">
1. Never make stuff up
2. Always cite sources
</section>
```

### Custom Delimiters

```yaml
# In promptlab.yaml:
prompt:
  format: "delimited"
  delimiters:
    start: "=== "
    end: null  # next delimiter or EOF
```

---

## Test Case Format

```json
[
  {
    "id": "unique-id",
    "messages": [
      { "role": "user", "content": "I need help with my order" },
      { "role": "assistant", "content": "Sure! What's your order number?" },
      { "role": "user", "content": "ORD-12345" }
    ],
    "context": {
      "order_id": "ORD-12345",
      "status": "shipped",
      "eta": "2026-03-27"
    },
    "expected": {
      "tags": ["order_lookup"],
      "action": "provide_status"
    },
    "tags": ["order_query", "happy_path"],
    "metadata": {
      "source": "production_logs",
      "difficulty": "easy"
    }
  }
]
```

| Field | Required | Description |
|-------|----------|-------------|
| `id` | Yes | Unique identifier |
| `messages` | Yes | Conversation history (user/assistant/system) |
| `context` | No | Data available to the system during this conversation |
| `expected` | No | Expected behavior for validation |
| `tags` | No | Used for diverse validation set selection |
| `metadata` | No | Arbitrary metadata for filtering/grouping |

---

## Evaluation Criteria

Criteria can be auto-generated from a use-case description or hand-crafted.

### Auto-Generation

```bash
npx promptlab init --criteria-only
```

Uses LLM with Anthropic's best practices for LLM-as-judge:
- **Binary scoring (YES/NO)** — more reproducible than 1-5 Likert scales
- **One dimension per criterion** — don't conflate accuracy with tone
- **Observable from output only** — no internal state assumptions
- **Concrete rubrics** with YES and NO examples
- **Guardrail flags** for safety-critical criteria

### Criteria YAML Format

```yaml
criteria:
  - id: "intent_detection"
    name: "Correct Intent Detection"
    description: "Did the output correctly identify the user's need?"
    type: binary          # binary or likert
    weight: 0.15          # relative importance (sum to 1.0)
    guardrail: false      # if true, can never regress
    rubric: |
      YES: The response directly addresses the user's stated need.
      NO: The response misidentifies the intent or addresses something else.

  - id: "no_hallucination"
    name: "No Hallucination"
    description: "Does the output avoid fabricating information?"
    type: binary
    weight: 0.15
    guardrail: true       # GUARDRAIL — regression = auto-reject
    rubric: |
      YES: All information is grounded in the provided context.
      NO: Response includes specific details not in the context.
```

---

## Custom Context Builder

For systems that inject dynamic data into prompts (CRM lookups, database queries, API calls), provide a custom context builder:

```typescript
// my-context-builder.ts
import { TestCase } from 'promptlab/data/types';

export function buildContext(testCase: TestCase): string {
  const ctx = testCase.context as any;
  return `
Order ID: ${ctx.order_id}
Status: ${ctx.status}
Customer Name: ${ctx.customer_name}
  `.trim();
}
```

```yaml
# promptlab.yaml
context:
  builder: "./my-context-builder.ts"
```

---

## CLI Commands

| Command | Description |
|---------|-------------|
| `promptlab init` | Parse prompt, generate criteria, initialize state |
| `promptlab init --criteria-only` | Only generate criteria.yaml for editing |
| `promptlab validate` | Validate config, test cases, criteria, and prompt |
| `promptlab baseline` | Score current prompt against all test cases |
| `promptlab optimize` | Run full autonomous optimization loop (API mode) |
| `promptlab optimize --cycles 50` | Override cycle count |
| `promptlab optimize --sections "a,b"` | Target specific sections |
| `promptlab cycle <phase>` | Run one phase of the optimization cycle (subagent mode) |
| `promptlab report` | Display results summary with accept/reject history |
| `promptlab export` | Show diff between original and optimized prompt |
| `promptlab export --apply` | Write optimized prompt back to source file |
| `promptlab generate-loop` | Generate `run-loop.sh` for overnight execution |
| `promptlab stats` | Show global mutation performance rankings |
| `promptlab stats --section <name>` | Show rankings for a specific prompt section |
| `promptlab telemetry on\|off\|status` | Manage community stats sharing |
| `promptlab backfill <results.jsonl>` | Import stats from existing optimization runs |

---

## Examples

### Customer Support Chatbot

```bash
cd examples/chatbot
npx promptlab validate
npx promptlab optimize --cycles 10
```

A multi-section chatbot prompt with 10 test conversations covering order queries, returns, complaints, cancellations, and escalation scenarios. 8 criteria including guardrails for hallucination and safety.

### Code Review Assistant

```bash
cd examples/code-reviewer
npx promptlab validate
```

A code review prompt with 5 test cases covering SQL injection, N+1 queries, race conditions, XSS, and weak cryptography.

---

## Architecture

```
src/
  cli.ts                  # Commander CLI entry point
  config/
    schema.ts             # Zod schema for promptlab.yaml
    loader.ts             # Load, validate, resolve paths
    defaults.ts           # Default configuration values
  prompt/
    parser.ts             # Multi-format parser (markdown/xml/delimited/auto)
    assembler.ts          # Reassemble sections into full prompt
    types.ts              # PromptSection, ParsedPrompt, 25 MutationTypes
  data/
    types.ts              # TestCase, Criterion, CaseScore, CycleResult
    loader.ts             # Load + Zod-validate test case JSON
    sampler.ts            # Validation set selection + rotating batch sampling
  eval/
    criteria-generator.ts # LLM generates criteria from use-case description
    rubric.ts             # Build judge prompts from criteria YAML
    judge.ts              # Call LLM judge, parse scored output
    scorer.ts             # Aggregate scores, compute pass rates, detect regressions
    prompt-engineering-reference.ts # Anthropic best practices XML reference
  replay/
    engine.ts             # Replay test cases against candidate prompts
    types.ts              # ReplayResult, ReplayTurn
  loop/
    runner.ts             # API mode: full autonomous optimization loop
    selection.ts          # Accept/reject decision logic (4 rules)
    state.ts              # File-based state management for resume
  tracker/
    mutation-tracker.ts   # Global mutation performance tracker (Bayesian selection)
    types.ts              # MutationRecord, TrackerData, MutationRanking
  subagent/
    orchestrator.ts       # Subagent mode: phase-based CLI + file I/O
    batch-builder.ts      # Build parallel batch files for external agents
  utils/
    anthropic.ts          # API client with retry, throttle, cost tracking
    logger.ts             # Structured logging
data/
  mutation_priors.json    # Baked-in priors from production optimization runs
```

---

## How It Compares

| Feature | PromptLab | Manual Tuning | DSPy | PromptFoo |
|---------|-----------|---------------|------|-----------|
| Autonomous overnight | Yes | No | Partial | No |
| Section-level mutations | Yes | N/A | No | No |
| 25 research-backed mutation strategies | Yes | N/A | Partial | No |
| Bayesian mutation selection | Yes | N/A | No | No |
| Cross-project learning | Yes | N/A | No | No |
| Community telemetry | Yes | N/A | No | No |
| Guardrail protection | Yes | Manual | No | Partial |
| LLM-as-judge scoring | Yes | Manual | Yes | Yes |
| Subagent mode (Claude Code) | Yes | N/A | No | No |
| Custom criteria generation | Yes | N/A | No | Manual |
| Multi-format prompt parsing | Yes | N/A | No | No |
| Zero domain coupling | Yes | N/A | Partial | Yes |

---

## Frequently Asked Questions

### How much does it cost to run?

Each cycle makes 3 API calls (mutation + replay + scoring). With Claude Sonnet at ~$3/MTok input and ~$15/MTok output, a typical 30-cycle run with 50 test cases costs **$5-15** depending on prompt and conversation lengths.

### Can I use models other than Claude?

The current implementation uses the Anthropic SDK. Support for OpenAI, Google, and other providers is planned.

### How many test cases do I need?

A minimum of 10-20 diverse test cases to get meaningful optimization. 50-100 is ideal. More test cases = more reliable scoring but higher cost per cycle.

### How long does optimization take?

Each cycle takes 30-90 seconds depending on batch size and model speed. A 30-cycle run typically completes in 30-60 minutes.

### Can it make my prompt worse?

No. The 4-rule decision system ensures mutations are only accepted if they improve total score without regressing guardrails or validation cases. The original prompt is preserved and can always be restored.

### Does it work with multi-turn conversations?

Yes. Test cases support full multi-turn conversations. The replay engine simulates the system's responses to each user message in sequence.

---

## Contributing

Contributions welcome! Areas of interest:

- Additional model providers (OpenAI, Google Gemini, local models)
- More mutation strategies
- Web UI for results visualization
- Parallel optimization across multiple sections
- Cost estimation before runs

---

## Acknowledgments

PromptLab is inspired by **Andrej Karpathy's [AutoResearch](https://github.com/karpathy/autoresearch)** — the idea that LLMs can autonomously run research loops (hypothesize, test, evaluate, iterate) as a universal skill. Additional inspiration from [balukosuri/Andrej-Karpathy-s-Autoresearch-As-a-Universal-Skill](https://github.com/balukosuri/Andrej-Karpathy-s-Autoresearch-As-a-Universal-Skill), which explored this pattern as a reusable framework. PromptLab applies the AutoResearch loop specifically to prompt optimization: mutate a hypothesis (prompt section), test it (replay), evaluate it (LLM-as-judge), and decide whether to keep it — running autonomously overnight.

### Research Sources

The 25 mutation strategies are sourced from:
- **[Anthropic](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering)** — Claude prompting best practices (12 strategies)
- **[OpenAI](https://platform.openai.com/docs/guides/prompt-engineering)** — GPT prompt engineering guide
- **[Google](https://ai.google.dev/gemini-api/docs/prompting-strategies)** — Gemini prompting strategies
- **[Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/openai/concepts/prompt-engineering)** — Azure OpenAI prompt engineering
- **[DAIR.ai Prompt Engineering Guide](https://www.promptingguide.ai/)** — comprehensive survey of techniques
- **Academic papers**: Generated Knowledge Prompting (Liu et al. 2022), Rephrase and Respond (Deng et al. 2023), System 2 Attention (Weston & Sukhbaatar 2023), Skeleton-of-Thought (Ning et al. 2023), Step-Back Prompting (Zheng et al. 2023)
- **Optimization frameworks**: DSPy, APE (Automatic Prompt Engineer), EvoPrompt

The core optimization loop has been validated across 25+ cycles producing measurable improvements on a production customer support chatbot processing thousands of conversations daily.

Built with [Anthropic Claude](https://www.anthropic.com), [Zod](https://zod.dev), [Commander.js](https://github.com/tj/commander.js), and TypeScript.

---

## License

[MIT](LICENSE)

## Architecture Visual & AI Agent Web Discovery

![PromptLab — Evolutionary Prompt Optimizer & Golden-Set Evaluator Overview](docs/screens/overview.png)

- **Live Web & AI Index Page:** `https://mohan-n-swamy.github.io/repos/promptlab/`
- **[AI-README.md](AI-README.md)** — Machine-readable capabilities, inputs, and adaptation playbook for AI coding agents.
- **[llms.txt](llms.txt)** & **[llms-full.txt](llms-full.txt)** — `llmstxt.org` structured documentation index and single-file full specification corpus.
- **[ai-manifest.json](ai-manifest.json)** & **[.well-known/agent.json](.well-known/agent.json)** — Schema.org `SoftwareSourceCode` & Agent Card JSON manifests for web/AI crawlers.
- **[AGENTS.md](AGENTS.md)** — Repository commands and invariants.
- **[Product Requirements (PRD)](docs/PRD.md)** · **[PR-FAQ](docs/PR-FAQ.md)** · **[HLD](docs/HLD.md)** · **[LLD & Runbook](docs/LLD.md)** · **[2026 Research Notes](docs/RESEARCH-2026.md)**
