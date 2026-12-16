# ADR-002: Deterministic Financial Math & Seeded Mulberry32 Monte Carlo

- **Status**: Accepted
- **Date**: 2026-12-16
- **Author**: `zallfm`

## Context and Problem Statement

Financial projections, sensitivity tables, and Monte Carlo simulations lose credibility if repeated runs return slightly different P10/P50/P90 percentiles, if IRR solvers crash on non-monotonic cash flows, or if MRR/Deferred Revenue bridges silently leak pennies across 36-month horizons.

## Decision Drivers

- Bit-identical reproducibility for Monte Carlo simulations across CI, CLI, Web Studio, and MCP calls.
- Exact accounting conservation laws: MRR bridge balance and ASC 606 Deferred Revenue conservation (`cumCash === cumRecognized + endingDeferred`).
- Numerical stability for IRR and Goal-Seek even when cash flows change sign or hit boundary cliffs.
- Zero external math/PRNG dependencies inside `src/domain/`.

## Considered Options

1. **Pure TypeScript Deterministic Math + Seeded Mulberry32 PRNG** with Newton-Raphson + Bounded Bisection IRR fallback.
2. **Non-seeded `Math.random()` Monte Carlo** with third-party `simple-statistics` / `mathjs` libraries.

## Decision Outcome

Chosen option: **Pure TypeScript Deterministic Math + Seeded Mulberry32 PRNG**.

We implement `createSeededRng(seed)` using Mulberry32 alongside inverse-transform/Box-Muller sampling for `Triangular`, `Normal`, and `LogNormal` distributions in `src/domain/prng.ts`. All monetary rounding uses explicit `roundCents` helpers, MRR and Deferred Revenue bridges enforce conservation invariants tested in CI, `calculateIrr` pairs Newton-Raphson with bounded bisection (returning `null` instead of `NaN` when unsolvable), and `solveGoalSeek` throws typed `GoalSeekConvergenceError` when a target is unreachable.

### Consequences

- **Positive**: Unit tests, board memos, and CI regression gates are 100% reproducible given the same `seed`.
- **Positive**: `src/domain/` remains dependency-free and executes 1,000 Monte Carlo iterations in well under 250 ms.
- **Negative / Trade-off**: Custom statistical primitives (`percentile`, `sampleNormal`) must be maintained and unit-tested directly inside `src/domain/` rather than delegated to npm math packages.
