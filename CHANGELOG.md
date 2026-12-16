# Changelog

All notable changes to **bizmodel-studio** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-16

### Added

- **Clean Architecture Core (`src/domain/`, `src/application/`)**:
  - 36-month SaaS cohort acquisition & decay engine with exact MRR/ARR Bridge and Deferred Revenue conservation (`cumCash === cumRecognized + endingDeferred`).
  - Milestone-triggered headcount engine (`mrr` / `customers` step scaling, annual raises, fully-loaded multipliers, departmental payroll split).
  - Fundraising & equity dilution tracker with cash runway, cash-out cliff, and break-even month calculations.
  - Pricing & Van Westendorp Price Sensitivity Meter (PMC, OPP, IPP, PME, acceptable price range, CSV survey importer).
  - Seeded Mulberry32 Monte Carlo simulator (`Triangular`, `Normal`, `LogNormal`), 7-driver Tornado sensitivity, 2D Sensitivity Matrix, and bounded-bisection Goal-Seek solver.
  - Capital Budgeting Business Case evaluator (NPV, IRR via Newton-Raphson + bisection fallback, simple/discounted payback, Profitability Index, Bear/Base/Bull verdict).
  - Lean Startup Innovation Accounting engine (LOFA risk scoring, Validation Ladder 1–5, Build-Measure-Learn experiment tracker, 10 Eric Ries Pivot Types, Pivot-or-Persevere recommendation).
  - Deterministic 18-rule Financial Model Linter (`FM01`–`FM18`, 0–100 score, A–F grade, investor-readiness status).
  - Actuals vs. Plan variance engine with CSV parser.
  - Multi-format exporters (Board Memo Markdown, Standalone HTML report, 4-file CSV pack, Mermaid driver graph, SpecForge Bridge `business-case.md` + `kpi-context.yaml`).
- **Pluggable Skills & BYOK AI CFO**:
  - Built-in `SKILL.md` registry with CRUD API and prompt injection across 5 providers (`OpenAI`, `Anthropic`, `Gemini`, `Ollama`, `OpenAI-Compatible`) plus deterministic offline fallbacks.
- **Delivery Interfaces**:
  - 14-command CLI (`bizmodel`).
  - Fastify REST API (`port 4500`) with OpenAPI 3.1.0 & Swagger UI (`/docs`).
  - Native stdio MCP Server exposing 16 tools for AI agents.
  - Interactive React + Tailwind v4 + Recharts Web Studio with live Driver Rail and 7 analytical tabs.
- **Governance & Lifecycle Documentation**:
  - Full 5-in-1 lifecycle docs (`business-case.md`, `prd.md`, `model-schema.md`, `sequence-diagrams.md`, `openapi.yaml`, `c4-architecture.md`, 4 MADR ADRs), CI workflow, and templates.
