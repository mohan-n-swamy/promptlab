# Product Requirements Document — PromptLab — Evolutionary Prompt Optimizer & Golden-Set Evaluator

An autonomous evolutionary prompt optimization CLI (TypeScript/Node) that mutates prompts against golden test cases, evaluates rubrics, blocks regressions, and tracks cost-vs-accuracy improvements.

## 1. Problem

Hand-tuning system prompts by vibe breaks three old edge cases every time you fix a new one. `promptlab` runs structured mutation-and-eval loops over golden JSON datasets with explicit criteria YAML.

## 2. Users and Jobs-to-be-Done

| Persona | Job-to-be-Done |
|---|---|
| AI-Assisted Software Engineer | Adopt `promptlab` in under five minutes using standard CLI workflows. |
| Coding Agent (Claude / Codex / Cursor) | Read `AI-README.md` and `llms.txt` to integrate or extend the tool autonomously. |

## 3. Core Capabilities

- An autonomous evolutionary prompt optimization CLI (TypeScript/Node) that mutates prompts against golden test cases, evaluates rubrics, blocks regressions, and tracks cost-vs-accuracy improvements.
- Complete human and machine documentation pack (`AI-README.md`, `llms.txt`, `AGENTS.md`, `PRD`, `PR-FAQ`, `HLD`, `LLD`, `RESEARCH-2026`).

## 4. Configurable Inputs

Adopters configure the system for their own organization without editing core application logic:

| Variable | Default / Example | Purpose |
|---|---|---|
| `LOG_LEVEL` | `info` | Optional diagnostic verbosity control |

## 5. Phasing and Stability Exit Criteria

1. **Phase 1 (Local Synthetic Run):** Clone the repository, copy `.env.example` to `.env`, and run the quickstart commands against synthetic seed data. Exit criterion: smoke checks pass with zero external credentials.
2. **Phase 2 (Read-Only Shadow Wiring):** Connect read-only credentials or webhook listeners in shadow/dry-run mode. Exit criterion: 100 consecutive events or queries reconcile cleanly against source records.
3. **Phase 3 (Production Cutover):** Enable live writes, alerts, or routing behind bounded retry and idempotency guards.

## 6. Non-Goals

- Shipping organization-specific business rules hardcoded in application source.
- Storing credentials, personal customer records, or tenant URLs inside version control.
- Replacing deterministic validation or arithmetic with unconstrained model prompts.
