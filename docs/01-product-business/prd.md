# Product Requirements Document (PRD): bizmodel-studio

- **Version**: `1.0.0`
- **Author**: `zallfm`
- **Status**: Approved
- **Related Documents**: [Business Case](./business-case.md) · [Model Schema](../02-system-analysis/model-schema.md) · [OpenAPI 3.1 Spec](../02-system-analysis/openapi.yaml) · [C4 Architecture](../03-architecture/c4-architecture.md)

---

## 1. Product Vision & Strategic Positioning

**`bizmodel-studio`** is the open-source, Git-native **Financial-Modeling-as-Code** workbench that unifies SaaS cohort P&L modeling, Van Westendorp pricing research, Monte Carlo risk simulation, capital-budgeting business cases, and Eric Ries Lean Startup Innovation Accounting into a single deterministic engine exposed via Web Studio, 14-command CLI, Fastify REST API, and 16-tool MCP server.

---

## 2. Target Personas & Role Boundaries

| Persona | Primary Goals | Core Pain Solved | Primary Interfaces |
| --- | --- | --- | --- |
| **Founder / CEO** | Validate runway, cash-out cliff, fundraising dilution, and investor-readiness before board meetings or fundraises. | Eliminates opaque spreadsheet tabs and catches fatal unit-economics flaws before investor diligence. | Web Studio Overview, Risk Tab, Board Memo Export, AI CFO |
| **Product Manager** | Justify roadmap investments with NPV/IRR business cases, price new tiers with Van Westendorp PSM, and manage LOFA validation ladders. | Bridges customer discovery experiments directly to revenue impact and `specforge-cli` PRDs. | Pricing Studio, Business Case, Lean Accounting, SpecForge Bridge |
| **Business Analyst** | Model multi-tier cohorts, actuals-vs-plan variance, sensitivity tornadoes, and auditable assumption formulas. | Replaces brittle copy-pasted Excel formulas with versioned `model.yaml` and reproducible CSV packs. | P&L & Cohorts Tab, Variance CSV Import, CLI `eval` / `export` |
| **RevOps / Finance Lead** | Enforce SaaS board metrics (NRR, GRR, Rule of 40, Burn Multiple, Deferred Revenue), milestone headcount triggers, and CI model linting. | Prevents formula drift via 18 deterministic lint rules (`FM01`–`FM18`) and exact accounting conservation. | Model Linter (`--fail-under`), Headcount Engine, REST API / CI |

---

## 3. Prioritized Scope: MoSCoW Matrix

*(Disciplined scope budget: **11 MUST (58%)**, **5 SHOULD (26%)**, **3 COULD (16%)** — keeping MUST requirements under 60%.)*

| ID | Capability / Module | Priority | Rationale |
| --- | --- | --- | --- |
| `REQ-01` | 36-Month Cohort Engine (MRR/ARR Bridge & Deferred Revenue) | **MUST** | Core deterministic SaaS financial truth. |
| `REQ-02` | Milestone-Triggered Headcount & Dept Payroll Engine | **MUST** | Payroll is 65–80% of SaaS OpEx; must scale with `mrr`/`customers`. |
| `REQ-03` | Multi-Tier Pricing & Van Westendorp PSM Engine | **MUST** | Quantifies willingness-to-pay (`PMC`, `OPP`, `IPP`, `PME`) and tier mix. |
| `REQ-04` | Monte Carlo, Tornado, 2D Matrix & Goal-Seek Simulations | **MUST** | Replaces false-precision point estimates with seeded risk distributions. |
| `REQ-05` | Capital Budgeting Business Case (NPV, IRR, Payback, PI) | **MUST** | Required for investment approval across Bear/Base/Bull scenarios. |
| `REQ-06` | Lean Startup Innovation Accounting (LOFA, Ladder, Pivot/Persevere) | **MUST** | Links riskiest Tornado drivers to Build-Measure-Learn experiments. |
| `REQ-07` | Deterministic 18-Rule Financial Model Linter (`FM01`–`FM18`) | **MUST** | Automated CI quality gate and investor-readiness scoring. |
| `REQ-08` | 14-Command CLI (`bizmodel`) | **MUST** | Enables terminal automation, CI gates, and `npx` execution. |
| `REQ-09` | Fastify REST API + OpenAPI 3.1.0 + Interactive Web Studio | **MUST** | Provides real-time driver sliders, charts, and Swagger contract. |
| `REQ-10` | Clean Architecture Boundary (`domain` 0 deps, `application` pure) | **MUST** | Guarantees testability and framework independence. |
| `REQ-11` | Actuals vs. Plan Variance & CSV Parsers | **SHOULD** | Closes monthly operational feedback loop. |
| `REQ-12` | SpecForge Bridge Export (`business-case.md`, `kpi-context.yaml`) | **SHOULD** | Connects financial viability directly to `zallfm/specforge-cli`. |
| `REQ-13` | Native 16-Tool Stdio MCP Server | **SHOULD** | Lets IDE/coding agents inspect, simulate, and lint models natively. |
| `REQ-14` | 5-Provider BYOK AI CFO + Pluggable `SKILL.md` Injection | **SHOULD** | Delivers role-grounded red-teaming without key lock-in. |
| `REQ-15` | Standalone HTML Report & 4-File CSV Pack Exporters | **SHOULD** | Zero-dependency executive sharing outside Git/Web Studio. |
| `REQ-16` | Mermaid Driver Dependency Graph Export | **COULD** | Visualizes driver-to-KPI causality in docs and PRs. |
| `REQ-17` | Built-in Vertical Templates (PLG SaaS, Marketplace, Usage AI) | **COULD** | Accelerates onboarding beyond blank YAML. |
| `REQ-18` | In-Browser `localStorage` BYOK Key Isolation | **COULD** | Zero-server-persistence security hygiene for Web Studio users. |

---

## 4. Functional Requirements & Gherkin Acceptance Criteria (12 Modules)

### Module 1: 36-Month SaaS Cohort, MRR/ARR Bridge & Deferred Revenue Engine

- **User Story**: As a **Business Analyst**, I want a 36-month cohort acquisition and retention matrix with exact MRR/ARR and Deferred Revenue bridges so that recognized revenue, cash collections, and churn reconcile to the penny.
- **Acceptance Criteria**:
  ```gherkin
  Given a valid model.yaml with monthly new customers, churn rate, expansion rate, and annual billing share
  When the projection engine evaluates 36 months
  Then for every month t, beginningMrr + newMrr + expansionMrr - contractionMrr - churnedMrr equals endingMrr within $0.01
  And cumulative cashCollected equals cumulative recognizedRevenue plus endingDeferredRevenue
  And grrPct is clamped within [0, 100] and retentionMatrix renders M0 through M12 retention percentages.
  ```

### Module 2: Milestone-Triggered Headcount & Payroll Engine

- **User Story**: As a **RevOps / Finance Lead**, I want roles gated by start month, annual raises, fully-loaded multipliers, and MRR/customer triggers so that hiring plans automatically adjust across Bear/Base/Bull scenarios.
- **Acceptance Criteria**:
  ```gherkin
  Given a HeadcountRole with triggerMetric "mrr", triggerStep 50000, baseCount 2, and maxCount 6
  When projected MRR reaches $125,000 in month 18
  Then active headcount for that role equals min(6, 2 + floor(125000 / 50000)) = 4
  And payroll cost compounds by annualRaisePct every 12 months multiplied by fullyLoadedMultiplier
  And total payroll is grouped accurately into R&D, S&M, G&A, and COGS departments.
  ```

### Module 3: Multi-Tier Pricing & Van Westendorp Price Sensitivity Meter (PSM)

- **User Story**: As a **Product Manager**, I want to model tier revenue mix and import Van Westendorp survey CSVs so that I can verify our price sits safely between PMC and PME.
- **Acceptance Criteria**:
  ```gherkin
  Given a pricing survey with tooCheap, bargain, expensive, and tooExpensive responses (from YAML or CSV)
  When analyzeVanWestendorp runs
  Then it computes cumulative distributions and piecewise-linear intersections pmc, opp, ipp, and pme
  And pmc <= opp <= pme and pmc <= ipp <= pme hold for valid survey curves
  And acceptableRange spans [pmc, pme].
  ```

### Module 4: Seeded Monte Carlo, Tornado Sensitivity, 2D Matrix & Goal-Seek

- **User Story**: As a **Founder / CEO**, I want deterministic seeded Monte Carlo percentiles, a 7-driver Tornado chart, a 2D sensitivity grid, and Goal-Seek solver so that I can quantify cash-out probability and hit break-even targets.
- **Acceptance Criteria**:
  ```gherkin
  Given model uncertainty distributions (Triangular, Normal, LogNormal) and a numeric seed
  When runMonteCarlo executes N iterations using Mulberry32 PRNG
  Then repeating the call with the same seed yields bit-identical p10, p50, p90, and cashOutProbabilityPct
  And runTornadoSensitivity ranks all 7 drivers in descending order of absSwing
  And solveGoalSeek converges within 0.5% tolerance or throws GoalSeekConvergenceError if unreachable.
  ```

### Module 5: Capital Budgeting Business Case (NPV / IRR / Payback)

- **User Story**: As a **Product Manager**, I want Bear/Base/Bull NPV, IRR, simple/discounted payback, and Profitability Index computed from initial investment, horizon, WACC, and incremental margin so that investment committees receive an objective `APPROVE` / `REVIEW` / `REJECT` verdict.
- **Acceptance Criteria**:
  ```gherkin
  Given a businessCase block with initialInvestmentCents, discountRatePct, horizonYears, and cost/benefit streams
  When evaluateBusinessCase executes across Bear, Base, and Bull scenarios
  Then NPV discounts yearly net flows at WACC, IRR solves via Newton-Raphson with bounded-bisection fallback
  And decision returns APPROVE when Base NPV > 0 and IRR > WACC, REVIEW on marginal cases, or REJECT when Base NPV <= 0.
  ```

### Module 6: Lean Startup Innovation Accounting (LOFA, Validation Ladder, Pivot-or-Persevere)

- **User Story**: As a **Founder / CEO**, I want Leap-of-Faith Assumptions scored by `impact * uncertainty * (6 - validationLevel)` and correlated with Tornado sensitivity drivers and Build-Measure-Learn experiments so that I know when to persevere, tune the engine, or execute one of Eric Ries's 10 pivot types.
- **Acceptance Criteria**:
  ```gherkin
  Given leanAccounting assumptions, experiments, and Tornado sensitivity outputs
  When evaluateLeanAccounting runs
  Then each LOFA calculates riskScore = impact * uncertainty * (6 - validationLevel)
  And each assumption is cross-checked for alignment with top Tornado risk drivers
  And evaluatePivotOrPersevere returns PERSEVERE, TUNE_ENGINE, or PIVOT_RECOMMENDED with specific PivotType guidance.
  ```

### Module 7: Deterministic 18-Rule Financial Model Linter (`FM01`–`FM18`)

- **User Story**: As a **RevOps / Finance Lead**, I want an automated 18-rule linter scoring models from 0 to 100 with grades A–F and `INVESTOR_READY` / `NEEDS_REVISION` / `HIGH_RISK` status so that broken models fail CI before reaching investors.
- **Acceptance Criteria**:
  ```gherkin
  Given any BusinessModel evaluated with Pricing, Business Case, Monte Carlo, and Lean Accounting outputs
  When lintModel executes rules FM01 through FM18
  Then it flags zero churn (FM01), negative/unrealistic GM (FM02), CAC payback > 24mo (FM03), LTV:CAC < 3x (FM04), Burn Multiple > 2.5x (FM05), cash-out cliff (FM06), unmodeled hiring (FM07), Rule of 40 (FM08), negative NPV (FM09), IRR < WACC (FM10), price < PMC (FM11), price > PME (FM12), unvalidated top Tornado driver (FM13), missing pivot trigger on high-risk LOFA (FM14), MC cash-out > 25% (FM15), tier mix != 100% (FM16), experiment baseline <= 0 (FM17), and dilution > 45% (FM18)
  And CLI lint --fail-under <score> exits with code 1 when score < threshold.
  ```

### Module 8: Actuals vs. Plan Variance Engine

- **User Story**: As a **Business Analyst**, I want to upload monthly actuals CSV data (revenue, customers, churn, cash, burn) and compare against projected plan months so that forecast accuracy improves every close cycle.
- **Acceptance Criteria**:
  ```gherkin
  Given a projected MonthlyFinancialRow series and a valid actuals CSV or MonthlyActual[] array
  When calculateActualsVariance runs
  Then it computes absolute and percentage variances per overlapping month and summarizes MAPE/bias indicators.
  ```

### Module 9: SpecForge Bridge Export (`zallfm/specforge-cli`)

- **User Story**: As a **Product Manager**, I want one-click export of `business-case.md` and `kpi-context.yaml` formatted for `zallfm/specforge-cli` so that downstream engineering PRDs inherit verified financial targets and LOFA constraints.
- **Acceptance Criteria**:
  ```gherkin
  Given an evaluated BusinessModel
  When exporting format "specforge" via Web UI, CLI, HTTP API, or MCP
  Then the engine generates valid business-case.md and kpi-context.yaml containing Board Metrics, NPV/IRR verdict, pricing corridor, and top LOFA risks.
  ```

### Module 10: 14-Command CLI (`bizmodel`)

- **User Story**: As an **Engineering / Finance Operator**, I want a complete CLI covering initialization, evaluation, scenarios, linting, simulations, pricing, business case, lean accounting, exports, actuals, skills, AI advisory, HTTP/Web UI, and MCP stdio server so every workflow is scriptable.
- **Acceptance Criteria**:
  ```gherkin
  Given the compiled CLI binary dist/interfaces/cli/index.js
  When running any of the 14 commands (init, list, eval, scenarios, lint, simulate, pricing, case, lean, export, actuals, skills, ai, ui, mcp)
  Then structured JSON or formatted terminal output is returned with exit code 0 on success and non-zero on validation/lint-gate failure.
  ```

### Module 11: Native 16-Tool MCP Server

- **User Story**: As an **AI Coding / Strategy Agent**, I want a native stdio MCP server exposing 16 deterministic tools so I can read models, override drivers, run Monte Carlo/Goal-Seek, lint models, import actuals, manage skills, and export SpecForge artifacts without parsing HTML.
- **Acceptance Criteria**:
  ```gherkin
  Given an MCP client connected to bizmodel mcp via stdio JSON-RPC
  When tools/list is called
  Then all 16 tools are advertised with strict JSON Schema input definitions and execute cleanly against Use Cases.
  ```

### Module 12: 5-Provider BYOK AI CFO & Pluggable `SKILL.md` Injection

- **User Story**: As a **Founder / CEO**, I want to run structured AI reviews (`vc-red-team`, `pricing-advisor`, `board-memo`, `pivot-advisor`) with custom domain `SKILL.md` prompts across OpenAI, Anthropic, Gemini, Ollama, or OpenAI-Compatible endpoints—plus an offline deterministic fallback—without ever persisting keys on disk.
- **Acceptance Criteria**:
  ```gherkin
  Given an advisory task and optional skillIds
  When POST /api/v1/models/:id/ai/advise is invoked with provider config or offline mode
  Then active skills are composed up to 6000 chars into the system prompt alongside deterministic model metrics
  And if no external API key is supplied, a rich deterministic offline advisory response is returned.
  ```

---

## 5. Non-Functional Requirements (NFRs)

| Category | Requirement | Verification |
| --- | --- | --- |
| **Determinism** | Zero non-seeded randomness in simulations; identical inputs produce identical P&L, lint score, and MC percentiles. | Unit & snapshot tests |
| **Performance** | Single 36-month evaluation + lint `< 25 ms`; 1,000-iteration Monte Carlo `< 250 ms` on Node 22. | Benchmark & API response timings |
| **Architecture Purity** | `src/domain/**` imports zero npm/`node:*` modules; `src/application/**` imports only `domain/` and `application/`. | Automated `architecture.test.ts` in CI |
| **Security & Privacy** | Browser BYOK keys stay in `localStorage` only; path-traversal protection on `MODELS_DIR` / `SKILLS_DIR`. | Code review & negative path tests |
| **Type Safety** | `tsc --noEmit` passes under `strict: true`, `exactOptionalPropertyTypes: true`, `noUncheckedIndexedAccess: true`. | CI `npm run typecheck` |

---

## 6. North Star Metric & Innovation Accounting KPIs

| Metric Category | Metric Name | Definition | Target |
| --- | --- | --- | --- |
| **North Star Metric** | **Validated Decisions Shipped / Quarter** | Count of Git-committed `model.yaml` PRs passing `lint >= 70` with >= 1 linked LOFA experiment or business case merged. | >= 12 / quarter per org |
| **Activation** | **Time-to-First-Linted-Model** | Minutes from `npx bizmodel-studio` or `docker compose up` to first `eval` + `lint` pass. | < 5 minutes |
| **Forecast Rigor** | **Model Lint Pass Rate** | % of models in repository scoring >= 70 (`INVESTOR_READY` or high `NEEDS_REVISION`). | >= 90% |
| **Forecast Accuracy** | **MRR 3-Month MAPE** | Mean Absolute Percentage Error between projected MRR and uploaded `actuals.csv`. | <= 10% |
| **Validated Learning** | **High-Risk LOFA Burn-Down Rate** | % of top-Tornado LOFA assumptions advancing from Validation Level 1–2 to Level 4–5 within 6 weeks. | >= 75% |
