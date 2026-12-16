# bizmodel-studio

> **Git-Native Financial Modeling, Pricing & Business Case Workbench** — The open-source **Financial-Modeling-as-Code** alternative to Causal, Runway, and Squiggle.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8%20Strict-3178C6.svg)](./tsconfig.json)
[![Clean Architecture](https://img.shields.io/badge/Architecture-Clean%20Architecture-10B981.svg)](./docs/03-architecture/c4-architecture.md)
[![MCP Server](https://img.shields.io/badge/MCP%20Tools-17%20Native-8B5CF6.svg)](#mcp-server-17-native-tools)
[![Model Linter](https://img.shields.io/badge/Model%20Linter-18%20Rules%20(FM01--FM18)-F59E0B.svg)](./docs/02-system-analysis/model-schema.md#4-deterministic-18-rule-model-linter-fm01fm18)

---

**`bizmodel-studio`** replaces fragile, unversioned spreadsheets (`model_v14_FINAL.xlsx`) and $3,600+/yr proprietary FP&A SaaS lock-in with deterministic, Git-diffable `model.yaml` workspaces. From a single TypeScript Clean Architecture core, it runs a **36-month SaaS cohort & deferred-revenue engine**, **Rolling Reforecast (`blendActuals`)**, **Pre/Post-Money SAFE & Priced-Round Cap Table Waterfalls**, **milestone-triggered headcount**, **Van Westendorp pricing studies**, **seeded Monte Carlo (with 36-month fan charts) & Goal-Seek simulations**, **NPV/IRR business cases**, **Eric Ries Lean Startup Innovation Accounting**, an **18-rule CI model linter**, a **5-sheet live-formula Excel (`.xlsx`) exporter**, a **15-command CLI**, a **Fastify OpenAPI 3.1 REST API**, a **17-tool MCP server**, and an interactive **React + Recharts Web Studio**.

---

## Market Gap Comparison

| Capability | Excel / Google Sheets | Causal / Runway | Squiggle | **`bizmodel-studio`** |
| --- | --- | --- | --- | --- |
| **Git-Native `model.yaml` & PR Diffs** | Binary / Cloud | Proprietary SaaS | Partial (DSL only) | **Full `model.yaml` + CI Gate** |
| **36-Month SaaS Cohorts & MRR/Deferred Rev Bridge** | Manual formulas | Built-in | Not included | **Exact conservation invariants** |
| **Van Westendorp Price Sensitivity Meter (PSM)** | Manual CSV math | Not included | Not included | **Built-in + CSV survey import** |
| **Seeded Monte Carlo, Tornado, 2D Matrix & Goal-Seek** | Add-ins / slow | Monte Carlo only | Monte Carlo only | **All 4 (Mulberry32 deterministic)** |
| **Capital Budgeting (NPV, IRR, Payback, Bear/Base/Bull)** | Manual formulas | Partial | Not included | **Full `APPROVE / REVIEW / REJECT`** |
| **Lean Startup Innovation Accounting (LOFA & Pivots)** | Not included | Not included | Not included | **LOFA Risk + 10 Pivot Types** |
| **Automated 18-Rule Financial Model Linter** | None | None | None | **`FM01`–`FM18` (0–100 + CI gate)** |
| **Native MCP Server & BYOK AI CFO (`SKILL.md`)** | None | Closed AI | None | **17 MCP Tools + 5 BYOK Providers** |
| **License & Self-Hosting** | Closed | $$$/seat SaaS | Open Source | **MIT Open Source (`docker` / `npx`)** |

---

## Architecture at a Glance

```mermaid
flowchart LR
    subgraph Delivery["Delivery Interfaces"]
        UI["React + Tailwind v4 Web Studio\n(:4500)"]
        API["Fastify REST API + Swagger UI\n(/api/v1/* & /docs)"]
        CLI["15-Command CLI\n(bizmodel)"]
        MCP["17-Tool Stdio MCP Server\n(JSON-RPC)"]
    end

    subgraph Core["Clean Architecture Core"]
        App["Application Use Cases & Ports\n(src/application — zero infra imports)"]
        Domain["Pure TypeScript Domain Engines\n(src/domain — zero external imports)"]
    end

    subgraph Adapters["Infrastructure Adapters"]
        YAML[("models/*/model.yaml\n& skills/*/SKILL.md")]
        AI["5-Provider BYOK AI CFO\n(OpenAI, Anthropic, Gemini, Ollama, Compat)"]
        SF["SpecForge Bridge\n(zallfm/specforge-cli)"]
    end

    UI --> API
    API --> App
    CLI --> App
    MCP --> App
    App --> Domain
    App --> Adapters
```

See [`docs/03-architecture/c4-architecture.md`](./docs/03-architecture/c4-architecture.md) for C4 Levels 1–3 and [`docs/03-architecture/adr/`](./docs/03-architecture/adr/001-financial-modeling-as-code-yaml.md) for Architecture Decision Records.

---

## Quickstart

### 1. One-Command Docker Studio (Port `4500`)

```bash
docker compose up --build -d
# Web Studio: http://localhost:4500
# Swagger UI: http://localhost:4500/docs
# Healthcheck: http://localhost:4500/health
```

### 2. Zero-Install `npx` / Local CLI

```bash
# Run interactive Web Studio & REST API locally
npx bizmodel-studio ui --port 4500

# Or clone and run from source
git clone https://github.com/zallfm/bizmodel-studio.git
cd bizmodel-studio
npm ci && npm run build
node dist/interfaces/cli/index.js eval models/b2b-saas-plg/model.yaml
node dist/interfaces/cli/index.js lint models/b2b-saas-plg/model.yaml --fail-under 70
```

---

## Web Studio Visual Tour

> *Screenshots below are tracked under `./docs/assets/` for release previews.*

| Workspace View | Preview |
| --- | --- |
| **Executive Overview & Live Driver Rail** | ![Executive Overview](./docs/assets/overview.png) |
| **36-Month P&L, MRR Bridge & Cohort Retention** | ![P&L and Cohorts](./docs/assets/pnl-cohorts.png) |
| **Pricing Tiers & Van Westendorp PSM** | ![Pricing PSM](./docs/assets/pricing-psm.png) |
| **Monte Carlo Fan Chart, Tornado & Goal-Seek** | ![Risk and Monte Carlo](./docs/assets/risk-montecarlo.png) |
| **Lean Startup LOFA & Pivot-or-Persevere** | ![Lean Accounting](./docs/assets/lean-accounting.png) |

---

## 15-Command CLI Reference

| Command | Description | Example |
| --- | --- | --- |
| `init` | Scaffold a new `model.yaml` from a built-in vertical template | `bizmodel init my-saas --template b2b-saas-plg` |
| `eval` | Evaluate 36-month P&L, cohorts, and SaaS Board Metrics (`--blend-actuals`) | `bizmodel eval models/b2b-saas-plg/model.yaml --scenario bull --blend-actuals` |
| `lint` | Run the 18-rule model linter (`FM01`–`FM18`) with CI fail gate | `bizmodel lint models/b2b-saas-plg/model.yaml --fail-under 70` |
| `simulate` | Run seeded Mulberry32 Monte Carlo risk simulation (`--iterations` / `--runs`) | `bizmodel simulate models/b2b-saas-plg/model.yaml --runs 1000 --seed 42` |
| `tornado` | Run 7-driver Tornado sensitivity analysis | `bizmodel tornado models/b2b-saas-plg/model.yaml --metric endingArr` |
| `matrix` | Compute 2D sensitivity grid across two model drivers | `bizmodel matrix models/b2b-saas-plg/model.yaml` |
| `goalseek` | Solve required driver value for a target ARR, cash, or break-even | `bizmodel goalseek models/b2b-saas-plg/model.yaml --metric endingArr --target 5000000` |
| `pricing` | Analyze tier mix and Van Westendorp PSM (`--csv`) | `bizmodel pricing models/b2b-saas-plg/model.yaml --csv survey.csv` |
| `case` | Evaluate capital-budgeting NPV, IRR, Payback & verdict | `bizmodel case models/b2b-saas-plg/model.yaml` |
| `captable` | Evaluate founding, SAFE, and priced-round cap table waterfall | `bizmodel captable models/enterprise-saas-sales/model.yaml` |
| `lean` | Score LOFA risks, Validation Ladder & Pivot-or-Persevere | `bizmodel lean models/b2b-saas-plg/model.yaml` |
| `export` | Export `xlsx` (5-sheet live formulas), `memo`, `html`, `csv`, `mermaid`, or `specforge` | `bizmodel export models/b2b-saas-plg/model.yaml --format xlsx --out ./out` |
| `skills` | Manage pluggable `SKILL.md` advisory prompts (`list`, `add`, `delete`) | `bizmodel skills list` |
| `ui` | Launch Fastify REST API + Swagger + React Web Studio (`:4500`) | `bizmodel ui --port 4500` |
| `mcp` | Start the native stdio JSON-RPC MCP server | `bizmodel mcp` |

---

## MCP Server (17 Native Tools)

Connect `bizmodel mcp` to any MCP-compatible IDE or AI agent:

```json
{
  "mcpServers": {
    "bizmodel-studio": {
      "command": "npx",
      "args": ["bizmodel-studio", "mcp"]
    }
  }
}
```

| # | MCP Tool Name | Purpose |
| --- | --- | --- |
| `1` | `list_models` | List available financial models with ending ARR and lint score |
| `2` | `get_model` | Fetch full parsed `BusinessModel` schema by ID |
| `3` | `create_model_from_template` | Create a new workspace from a built-in vertical template |
| `4` | `evaluate_financial_model` | Evaluate 36-month P&L, cohorts, and Board Metrics with optional driver overrides |
| `5` | `compare_scenarios` | Compare Bear, Base, and Bull projections side by side |
| `6` | `lint_financial_model` | Execute all 18 deterministic lint rules (`FM01`–`FM18`) |
| `7` | `run_monte_carlo_simulation` | Run seeded Mulberry32 Monte Carlo simulation (`p10`/`p50`/`p90`, cash-out %) |
| `8` | `run_tornado_sensitivity` | Rank 7 drivers by absolute impact swing on target KPI |
| `9` | `run_sensitivity_matrix` | Compute 2D sensitivity grid across two drivers |
| `10` | `solve_goal_seek` | Solve driver value required to hit target ARR, cash, LTV:CAC, or break-even |
| `11` | `analyze_pricing_and_van_westendorp` | Compute blended ARPA, tier margins, and Van Westendorp PSM corridor |
| `12` | `evaluate_business_case_npv_irr` | Compute Bear/Base/Bull NPV, IRR, Payback, PI, and `APPROVE`/`REVIEW`/`REJECT` |
| `13` | `evaluate_lean_accounting` | Compute LOFA `riskScore`, Validation Ladder, and Pivot-or-Persevere verdict |
| `14` | `export_board_memo` | Export Board Memo Markdown, HTML, CSV pack, Mermaid graph, or SpecForge Bridge |
| `15` | `list_skills` | List built-in and custom `SKILL.md` advisory personas |
| `16` | `create_skill` | Create a custom `SKILL.md` persona for AI CFO prompt injection |
| `17` | `evaluate_cap_table` | Evaluate founding, SAFE, and priced-round cap table waterfall & dilution |

---

## SpecForge Bridge Workflow (`zallfm/specforge-cli`)

`bizmodel-studio` bridges quantitative viability directly into downstream PRD and architecture generation in [`zallfm/specforge-cli`](https://github.com/zallfm/specforge-cli):

```bash
# 1. Verify financial model passes investor-readiness gate
bizmodel lint models/b2b-saas-plg/model.yaml --fail-under 80

# 2. Export SpecForge Bridge artifacts (business-case.md + kpi-context.yaml)
bizmodel export models/b2b-saas-plg/model.yaml --format specforge --out ./specforge-handoff

# 3. Feed verified financial targets & LOFA constraints into specforge-cli
specforge lint ./specforge-handoff/business-case.md
```

---

## Full 5-in-1 Lifecycle Documentation

| Phase | Artifact |
| --- | --- |
| **Product & Business** | [Business Case (AS-IS/TO-BE BPMN & ROI)](./docs/01-product-business/business-case.md) · [PRD (Personas, MoSCoW, 12-Module Gherkin)](./docs/01-product-business/prd.md) |
| **System Analysis** | [Model Schema & Formula Dictionary](./docs/02-system-analysis/model-schema.md) · [Sequence Diagrams](./docs/02-system-analysis/sequence-diagrams.md) · [OpenAPI 3.1.0 Spec](./docs/02-system-analysis/openapi.yaml) |
| **Architecture** | [C4 & Clean Architecture Boundaries](./docs/03-architecture/c4-architecture.md) · [ADR-001](./docs/03-architecture/adr/001-financial-modeling-as-code-yaml.md) · [ADR-002](./docs/03-architecture/adr/002-deterministic-math-and-seeded-monte-carlo.md) · [ADR-003](./docs/03-architecture/adr/003-clean-architecture-and-mcp-boundary.md) · [ADR-004](./docs/03-architecture/adr/004-lean-startup-innovation-accounting-model.md) |
| **Governance** | [Contributing](./CONTRIBUTING.md) · [Code of Conduct](./CODE_OF_CONDUCT.md) · [Security](./SECURITY.md) · [Changelog](./CHANGELOG.md) · [MIT License](./LICENSE) |

---

## Author & License

- **Author**: `zallfm` (`zallfm <16577717+zallfm@users.noreply.github.com>`)
- **License**: [MIT](./LICENSE) — Copyright (c) 2026 zallfm
