# 2026 Ecosystem Research & Design Notes — PromptLab — Evolutionary Prompt Optimizer & Golden-Set Evaluator

An autonomous evolutionary prompt optimization CLI (TypeScript/Node) that mutates prompts against golden test cases, evaluates rubrics, blocks regressions, and tracks cost-vs-accuracy improvements.

## 1. Landscape Comparison

Teams evaluating open-source options in this domain typically choose between heavyweight multi-tenant SaaS platforms, brittle no-code glue scripts, or unmaintained prototypes that hardcode single-company schemas. `promptlab` occupies the self-hosted production middle ground: narrow adapter interfaces, deterministic state invariants, and zero vendor lock-in.

## 2. Standards and Agent Interoperability Applied

1. **Dual Human + Machine Discovery (`AGENTS.md`, `AI-README.md`, `llms.txt`):** Structured so AI coding assistants (Claude Code, Codex, Cursor, Windsurf, Antigravity) can inspect capabilities, required `.env` inputs, and adapter hooks without scanning thousands of lines of source code.
2. **Environment-First Configuration (12-Factor + Adapter Pattern):** Every tenant name, endpoint, threshold, and credential enters via `.env` or declarative config files.
3. **Deterministic Guardrails Before Model Calls:** Routing, validation, deduplication, and state transitions execute in deterministic code; model calls handle only unstructured synthesis or classification with schema validation.

