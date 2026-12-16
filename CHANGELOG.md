# Changelog

All notable changes to **bizmodel-studio** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.1] - 2026-12-16

### Fixed

- **Institutional Financial & Pricing Formula Precision Audit**:
  - **YC Post-Money SAFE Exact Math (`cap-table-engine.ts`)**: Discount rate (`discountPct`) now triggers exclusively upon priced-round conversion (`referencePreMoney > 0`), so unconverted Post-Money SAFEs hold exact `investment / valuationCap` ownership (e.g., `$2M / $16M = 12.50%`).
  - **Van Westendorp Plateau Midpoint & Exact 4 Plotted Curves (`pricing-engine.ts`, `PricingWorkbench.tsx`)**: Computes geometric midpoint across flat zero-resistance plateaus (`OPP` centered between `$120` and `$205` -> `$162.50` / `$163`) and plots the exact intersection curves (`Too Cheap`, `Not Cheap`, `Not Expensive`, `Too Expensive`) with `PMC`, `OPP`, `IPP`, `PME`, and `ARPA` markers (`0` SVG overlaps).
  - **Fully Loaded CAC, LTM Rule of 40 & 6M-Lagged Magic Number (`projection-engine.ts`, `types.ts`)**: Computes trailing 3-month Fully Loaded CAC (`Total S&M / New Customers`, preserving `paidCac` alongside `cac`) for institutional `LTV:CAC` and `CAC Payback`, aligns Rule of 40 EBITDA margin to trailing 12-month LTM revenue, and applies a complete 6-month lagged prior-quarter S&M denominator on Scale VP Magic Number.
  - **Direction-Aware BML Target Attainment (`lean-accounting-engine.ts`)**: Computes `((actual - baseline) / (target - baseline)) * 100` so both higher-is-better and lower-is-better experiment metrics (e.g., `close_days: 9 -> 4`) score accurately.
  - **Live Summary Unit-Economics Formulas (`excel-exporter.ts`)**: Upgrades `Summary` sheet `Blended ARPA`, `LTV : CAC Ratio`, `CAC Payback`, `Annualized NRR %`, and `Annualized GRR %` to live cross-sheet Excel formulas (`IF`, `COHORTS` power formulas).

## [1.2.0] - 2026-12-16

### Added

- **Unified Advanced `<DataTable />` Across All 7 Workbenches (`src/web/components/ui/DataTable.tsx`)**:
  - Instant search with clear button, pill & `<EditorialSelect />` filter groups, 3-state click-to-sort (`ASC → DESC → None`) with numeric-first comparison, pagination footer (`First / Prev / Page X of Y / Next / Last`), dynamic rows-per-page limit selector, empty-state `"Reset Filters"`, and 1-click CSV export across:
    - `Overview`: 18-Rule Institutional Model Linter.
    - `P&L & Cohorts`: Income Statement (`compact`, `0px` horizontal overflow at `1280×800`), Cohort Retention Heatmap, Headcount Plan CRUD, Cap Table Ownership Waterfall, and Budget-vs-Actuals Variance.
    - `Pricing & PSM`: Pricing Tiers CRUD and Van Westendorp Respondents (`25`+ rows paginated cleanly).
    - `Risk & Goal-Seek`: 7-Driver Tornado Sensitivity `<DataTable />`.
    - `Business Case`: Switchable `Scenario Sensitivity | Yearly Cash Flows` `<DataTable />`.
    - `Lean Accounting`: Search, category/status `<EditorialSelect />` filters, sorting, and pagination on both LOFA Register and Build-Measure-Learn Experiment Log.
    - `YAML & Exports`: Bear vs. Base vs. Bull Scenario Matrix `<DataTable />` with category pills and numeric sort.
- **Zero-Glitch Tab View Cache (`src/web/utils/view-cache.ts`)**:
  - Instant `0ms` tab switching without blank flashes or layout jumps, automatically invalidated via `clearModelCache()` on saves, CSV imports, YAML edits, or deletions.

### Fixed

- **Recharts Zero-Flicker & `EditorialSelect` Layout-Measured Flip**: Disabled series animations on live sliders (`isAnimationActive={false}` + `minWidth={0}`) and added `useLayoutEffect` measured-height repositioning in `EditorialSelect.tsx` so bottom-edge triggers (`y >= 850px`) reliably flip upward inside the viewport.

## [1.1.2] - 2026-12-16

### Changed

- **Custom Portal `<EditorialSelect />` Dropdown System (`src/web/components/ui/EditorialSelect.tsx`)**:
  - Replaced all 19 native OS `<select>` elements across `HeaderBar`, `PnlCohortsWorkbench`, `RiskSimulationWorkbench`, `LeanAccountingWorkbench`, `SkillsStudioModal`, and `AiCfoDrawer` (`0` native `<select>` elements remaining).
  - Portal rendering (`createPortal` at `z-[120]`) with smart viewport auto-flip, horizontal clamping, inline search filtering (`Active Financial Model` switcher & `Linked LOFA`), semantic status color dots (`Planned`, `Running`, `Validated`, `Invalidated`), full keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), and synchronized `Paper` / `Pine Dark` styling.
  - Mapped raw internal camelCase/kebab-case keys in `Lean Accounting` (`monthlyCustomerGrowthRatePct`, `zoom-in`, `value-capture`) to human-readable business labels.

## [1.1.1] - 2026-12-16

### Fixed

- **Zero-Overlap SVG & Responsive Layout Polish (`src/web/`)**:
  - Hid native `<input type="number">` spin buttons and fixed `<select>` line-height/clipping globally in `theme.css` (`1.22`, `10.1`, `340`, and `Linked LOFA` selects now display cleanly with zero truncation or vertical bleed).
  - Converted Overview Board KPI grid to a spacious `3×2` layout (`lg:grid-cols-3`), equalized chart header heights across viewports, separated `Seed Round` and `$0 Cliff` labels from axis ticks, and prevented `Monthly ARR Bridge` bars from touching the right Y-axis.
  - Compacted P&L table columns to eliminate `1280×800` horizontal overflow (`0px` overflow across all 6 P&L/Cohort tables), padded Van Westendorp PSM curves (`0` SVG text collisions/clipping), prevented Monte Carlo Fan tooltip clipping on upper points, used concise single-line Tornado Y-axis labels, and converted `Lean Accounting` Experiment Log & LOFA Pivot Trigger rows into clean multi-row cards.
  - Widened `NewModelModal` (`max-w-3xl`) so industry pills and template descriptions render cleanly without 3-line wrapping.

## [1.1.0] - 2026-12-16

### Added

- **Styled 5-Sheet Live-Formula Excel Exporter (`ExcelJsWorkbookExporter`)**:
  - Exports `Summary`, `36Mo_PnL`, `Cohorts`, `Cap_Table`, and `Business_Case` tabs with live Excel formulas (`='36Mo_PnL'!D37`, `=SUM(...)`, `=B2+C2+D2-E2-F2`, `=NPV(...)`, `=IRR(...)`) via `GET /api/v1/models/:id/export/xlsx` and `bizmodel export --format xlsx`.
- **Pre/Post-Money SAFE & Priced-Round Cap Table Waterfall (`evaluateCapTable`)**:
  - Models `priced`, `safe_post_money`, and `safe_pre_money` instruments with `valuationCap`, `discountPct`, and `pre_money` vs. `post_money` `optionPoolRefreshPct` shuffles.
  - Exposed via `GET /api/v1/models/:id/cap-table`, `bizmodel captable`, and MCP Tool #17 `evaluate_cap_table`.
- **Rolling Reforecast (`blendActuals`) & Live Actuals Variance**:
  - Blends contiguous monthly actuals (`M1..MK`) into projected cohorts and cash flow (`actualsBlendedMonths`), exposed across HTTP (`POST /evaluate`, `GET /actuals-variance`), CLI (`eval --blend-actuals`, `export --blend-actuals`), and MCP (`evaluate_financial_model`).
- **True 36-Month Monte Carlo Fan Chart (`monthlyFan`)**:
  - Captures monthly `P10 / P50 / P90` ARR and cash percentiles across simulation runs.
- **CLI & API Enhancements**:
  - Added `--runs` alias on `bizmodel simulate`, `assertValidSlug` guard on `GET /api/v1/models/:id`, authoritative server-side `initialCash` / `discountRatePct` overrides in `POST /evaluate` (returning `businessCase` + `FM06` lint updates), and tuned all 4 starter models to Grade A (`100/100`, `INVESTOR_READY`).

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
