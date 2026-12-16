# ADR-001: Financial-Modeling-as-Code with Git-Native `model.yaml`

- **Status**: Accepted
- **Date**: 2026-12-16
- **Author**: `zallfm`

## Context and Problem Statement

Financial models in startups and product organizations are typically maintained in binary `.xlsx` workbooks or proprietary cloud FP&A tools (Causal, Runway). Neither supports line-by-line Git pull request reviews, automated schema validation, deterministic CI gates, or seamless inspection by local AI coding agents. We need a canonical persistence format that serves humans, CI pipelines, and AI agents equally well.

## Decision Drivers

- Human readability and clean `git diff` history across assumption edits.
- Strict runtime schema validation without sacrificing commentability or easy editing.
- Zero database server requirement so models live alongside product specs and code in Git.
- Bidirectional compatibility between terminal CLI edits, Web Studio sliders, and MCP tools.

## Considered Options

1. **Git-Native `model.yaml` (`schemaVersion: "1.0"`)** stored per workspace under `models/<slug>/model.yaml`.
2. **SQLite / PostgreSQL relational store** with JSON export.
3. **Custom TypeScript DSL files** (`model.ts`) evaluated dynamically.

## Decision Outcome

Chosen option: **Git-Native `model.yaml` (`schemaVersion: "1.0"`)**.

YAML gives founders and analysts a declarative, diffable source of truth without requiring arbitrary code execution (`eval`) when loading untrusted community models. Zod validation in the HTTP/CLI boundary combined with pure TypeScript domain defaults ensures invalid inputs fail fast with structured `ModelValidationError` diagnostics.

### Consequences

- **Positive**: Every pricing tier, headcount trigger, LOFA assumption, and scenario multiplier is reviewable in a standard Git PR and lintable in CI (`bizmodel lint --fail-under 70`).
- **Positive**: Zero database operational overhead in local CLI or Docker deployments.
- **Negative / Trade-off**: Large historical actuals series or multi-hundred-row Van Westendorp surveys increase YAML line counts; mitigated via dedicated CSV import endpoints (`actuals-csv`, `pricing/survey-csv`) that normalize rows cleanly.
