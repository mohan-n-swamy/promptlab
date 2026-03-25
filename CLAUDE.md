# PromptLab — Project Conventions

## Architecture

Generic prompt optimization framework with two execution modes:
- **API mode** (`src/loop/runner.ts`): Single-process autonomous loop calling Anthropic API directly
- **Subagent mode** (`src/subagent/orchestrator.ts`): Phase-based CLI producing files for external agent processing

## Key Modules

- `src/config/` — Zod-validated YAML config loading
- `src/prompt/` — Multi-format prompt parser (markdown/xml/delimited/auto) + assembler
- `src/data/` — Test case types, loader, validation set sampling
- `src/eval/` — Criteria generation, rubric building, LLM judge, scoring aggregation
- `src/replay/` — Replay engine for testing prompts against conversations
- `src/loop/` — State management, selection logic, main optimization loop
- `src/subagent/` — Orchestrator for phase-based execution, batch file builders
- `src/utils/` — Anthropic API client with retry/throttle, logger

## Build & Run

```bash
npm install
npm run build          # tsc
npm run lint           # tsc --noEmit
npx promptlab --help   # CLI
```

## Conventions

- TypeScript strict mode
- Zod for all external data validation
- p-limit for API concurrency control
- JSONL for results logging (append-only)
- File-based state management for resume capability
- No domain-specific code — all Orange Health / Kamakshi logic stays in autoprompt
