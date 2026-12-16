# ADR-004: Integrating Lean Startup Innovation Accounting with Financial Modeling

- **Status**: Accepted
- **Date**: 2026-12-16
- **Author**: `zallfm`

## Context and Problem Statement

Traditional financial models treat revenue growth, churn, and pricing as static assumptions without tracking whether those assumptions are proven by customer evidence. Meanwhile, Lean Startup teams track qualitative hypotheses and Build-Measure-Learn experiments without connecting them to Tornado sensitivity, cash runway, or NPV impact.

## Decision Drivers

- Surface the highest-leverage financial risks (`Tornado` top drivers) alongside validation maturity (`Validation Level 1–5`).
- Enforce explicit decision triggers (`pivotTrigger`) before high-uncertainty assumptions drain cash runway.
- Support Eric Ries's 10 canonical Pivot Types (`zoom-in`, `customer-segment`, `value-capture`, etc.) with structured `PERSEVERE` / `TUNE_ENGINE` / `PIVOT_RECOMMENDED` verdicts.
- Bridge validated financial models directly into product specification workflows (`zallfm/specforge-cli`).

## Considered Options

1. **First-class `leanAccounting` domain module & cross-coupled linter rules (`FM13`, `FM14`, `FM17`)**.
2. **External Markdown notes** kept separately from `model.yaml` without engine integration.

## Decision Outcome

Chosen option: **First-class `leanAccounting` domain module with cross-coupled Tornado & Linter rules**.

Each Leap-of-Faith Assumption (LOFA) in `model.yaml` computes `riskScore = impact * uncertainty * (6 - validationLevel)` and links to a financial driver (`linkedDriver`). The engine correlates each LOFA against Tornado sensitivity rankings, evaluates the Validation Ladder (Levels 1–5) and BML experiments, and triggers `FM13`/`FM14`/`FM17` lint diagnostics whenever critical financial drivers remain unvalidated or lack pivot triggers. The SpecForge Bridge exporter emits `business-case.md` and `kpi-context.yaml` so downstream PRDs inherit verified financial constraints.

### Consequences

- **Positive**: Eliminates the gap between "CFO spreadsheet" and "Product Discovery board"; teams focus experiments on the assumptions that mathematically move ARR and cash-out risk most.
- **Negative / Trade-off**: Requires authors to populate `leanAccounting` blocks in `model.yaml` to achieve top (`90+`) model lint scores; mitigated by starter vertical templates (`b2b-saas-plg`, `marketplace`, `usage-ai`).
