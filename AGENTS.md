# AGENTS.md — PromptLab — Evolutionary Prompt Optimizer & Golden-Set Evaluator

Read this file first before modifying `promptlab`.

## Purpose

An autonomous evolutionary prompt optimization CLI (TypeScript/Node) that mutates prompts against golden test cases, evaluates rubrics, blocks regressions, and tracks cost-vs-accuracy improvements.

## Commands

```bash
npm install
npm run build || npx tsc --noEmit
```

## Module Map

  - `README.md & AI-README.md`: Human quickstart and machine-readable adaptation guide
  - `docs/`: PRD, Working-Backwards PR-FAQ, HLD, LLD, and 2026 research notes

## Invariants

1. Keep all organization names, credentials, domains, and thresholds in `.env` or external config files. Never hardcode company names, host IPs, or secrets in source files.
2. Deterministic business logic belongs in code and lookup tables, not inside LLM prompts.
3. Update `docs/HLD.md`, `docs/LLD.md`, and `.env.example` in the same commit whenever an interface or environment variable changes.
4. Run the repository smoke check and secret scan before opening a pull request.
