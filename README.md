# PromptLab

Autonomous LLM prompt optimization framework. Runs a mutate-replay-score-decide loop to improve any system prompt overnight, with no human intervention.

## How It Works

PromptLab parses your system prompt into sections, then iteratively:

1. **Mutates** a section (reword, reorder, add examples, remove redundancy, sharpen boundaries)
2. **Replays** test conversations against the candidate prompt
3. **Scores** using LLM-as-judge with your custom criteria
4. **Decides** whether to accept based on guardrails and improvement thresholds

Accepted mutations accumulate. After N cycles, you get an optimized prompt with full audit trail.

## Quick Start

```bash
# Install
npm install

# Set up your project
cp templates/promptlab.yaml ./promptlab.yaml
# Edit promptlab.yaml — set prompt path, test cases path, use case description

# Generate evaluation criteria from your use case
npx promptlab init --criteria-only
# Edit criteria.yaml — adjust weights, rubrics, guardrails

# Validate everything
npx promptlab validate

# Score your current prompt (baseline)
npx promptlab baseline

# Run optimization (API mode — fully autonomous)
npx promptlab optimize --cycles 20

# See results
npx promptlab report

# Apply the best prompt
npx promptlab export --apply
```

## Two Modes

### API Mode (default)
Single process, fully autonomous. Calls the Anthropic API directly for mutation, replay, and scoring.

```bash
npx promptlab optimize --cycles 30
```

### Subagent Mode
Phase-based CLI for use with Claude Code or other agent systems. Each phase reads/writes files that agents process externally.

```bash
# Generate overnight script
npx promptlab generate-loop
# Run it
bash run-loop.sh
```

## Configuration

See `templates/promptlab.yaml` for all options. Key settings:

| Setting | Description |
|---------|-------------|
| `prompt.path` | Path to your system prompt file |
| `prompt.format` | `auto`, `markdown`, `xml`, or `delimited` |
| `prompt.frozen_sections` | Sections that should never be modified |
| `test_cases.path` | JSON file with test conversations |
| `criteria.path` | YAML file with evaluation criteria |
| `thresholds.min_improvement` | Minimum score gain to accept a mutation |
| `execution.max_cycles` | How many optimization cycles to run |

## Prompt Formats

PromptLab auto-detects these formats:

- **Markdown**: `## Section Name` headers
- **XML**: `<section name="...">...</section>` tags
- **Delimited**: Custom start/end patterns
- **Single**: Treated as one section (limited optimization)

## Test Case Format

```json
[
  {
    "id": "unique-id",
    "messages": [
      { "role": "user", "content": "..." },
      { "role": "assistant", "content": "..." }
    ],
    "context": { "key": "value" },
    "tags": ["tag1", "tag2"]
  }
]
```

## Criteria

Auto-generated from your use case description, or hand-crafted. Each criterion:

- **Binary scoring** (YES/NO) for reproducibility
- **Weight** for relative importance
- **Guardrail flag** — guardrail criteria can never regress
- **Rubric** with concrete YES/NO examples

## Examples

- `examples/chatbot/` — Customer support chatbot optimization
- `examples/code-reviewer/` — Code review prompt optimization

## Requirements

- Node.js 18+
- `ANTHROPIC_API_KEY` environment variable

## License

MIT
