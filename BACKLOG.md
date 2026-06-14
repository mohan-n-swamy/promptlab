# PromptLab — Backlog

Judge / optimizer upgrades sourced from 2025-2026 net-new technique sweep (2026-06-07).
Each item names the lever and whether it's a read-and-build or a research run.

## Judge / optimizer upgrades

- [ ] **GEPA — reflective prompt evolution.** Replace/augment the current mutation
  loop. Feed the judge's TEXTUAL trace-feedback (errors, failed parses, tool
  output) into the optimizer — not just the scalar score. Pareto-frontier
  sampling + ancestry-tracked mutations. ~6-19pp over GRPO at up to 35× fewer
  rollouts — fits our expensive-rollout, data-scarce regime exactly.
  Source: arXiv 2507.19457 · DSPy `GEPA` optimizer + standalone `gepa` package.
  Mode: read + implement (NOT a research run).
  Lever: the optimizer reads *why* a prompt failed, not just *that* it did.

- [ ] **SAGE — self-generated rubrics for the judge.** Before scoring, have the
  judge generate its own task-specific rubric, then score against it (vs the
  current fixed rubric / ad-hoc preference). −16% inconsistency, −11%
  transitivity-violation; beats more-judges and more-reasoning-tokens per dollar.
  Single-call upgrade to `src/eval/rubric.ts`.
  Source: arXiv 2512.16041.
  Mode: skim + graft. Note: keep the fixed-rubric guardrail path — SAGE augments
  discrimination, it does NOT replace the regression-safe guardrail gate.

- [ ] **RULER-style relative tie-break (close call).** Only inside
  `shouldKeep()`'s min-improvement band, when candidate ≈ baseline on aggregate
  pass-count. Fire ONE relative-rank judge call: "candidate-output vs
  baseline-output — which better achieves the goal?" Relative ranking beats
  count-noise when the two are close. ~30 lines, additive, does NOT touch the
  rubric or guardrails (`src/loop/runner.ts:288-300`).
  Source: OpenPipe/ART (RULER). Verdict from 2026-06-07 review: the full
  absolute→relative swap would BREAK the guardrail-regression gate; tie-break is
  the only safe slice.
