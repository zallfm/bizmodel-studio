# Business Case: bizmodel-studio

- **Document Owner**: Product & Strategy (`zallfm`)
- **Version**: `1.0.0`
- **Status**: Approved
- **Target Product**: `bizmodel-studio` (Git-Native Financial Modeling, Pricing & Business Case Workbench)

---

## 1. Executive Summary

Early- and growth-stage software teams routinely make multi-million-dollar pricing, hiring, and fundraising decisions inside brittle, unversioned spreadsheets (`model_v14_FINAL_CFO_edits.xlsx`). Those spreadsheets break under circular references, lack automated unit tests, hide key assumptions inside opaque cell formulas, and cost **$1,800–$6,000/year per seat** when teams migrate to proprietary FP&A SaaS tools such as Causal or Runway.

**`bizmodel-studio`** replaces opaque spreadsheet modeling with **Financial-Modeling-as-Code**: a deterministic, Git-native TypeScript workbench backed by human-readable `model.yaml` files. A single command or interactive Web Studio (`http://localhost:4500`) runs a 36-month SaaS cohort engine, Van Westendorp pricing study, seeded Monte Carlo risk simulation, NPV/IRR capital-budgeting business case, Lean Startup Innovation Accounting (LOFA & Pivot-or-Persevere), an 18-rule automated model linter, and exports directly into `zallfm/specforge-cli` via the **SpecForge Bridge**.

---

## 2. Problem Statement & AS-IS vs. TO-BE Process (BPMN)

### 2.1 Quantified AS-IS Pain Points

| Pain Dimension | AS-IS Fragile Spreadsheet Workflow | Operational & Financial Impact |
| --- | --- | --- |
| **Broken Formulas & Silent Drift** | Copy-pasted cohort rows and manual MRR/ARR formulas break without error signals. | 18–30% of board decks contain at least one reconciliation mismatch (MRR bridge vs. P&L or deferred revenue). |
| **No Version Control or Diffs** | Binary `.xlsx` / cloud sheets cannot be `git diff`ed or reviewed in Pull Requests. | **6–10 hours/month** lost reconciling "which tab changed" before investor or board updates. |
| **Single-Point Deterministic Illusions** | Static Bear/Base/Bull tabs ignore correlated uncertainty and cash-out tail risk. | Teams under-price by 20–40% or over-hire 2 quarters ahead of revenue milestones. |
| **Disconnected Product & Finance** | Finance models live separate from PRDs, pricing research, and validated learning experiments. | Features ship without quantified NPV/payback or explicit Leap-of-Faith Assumption (LOFA) tests. |
| **AI & Agent Blindness** | Spreadsheets and closed SaaS FP&A tools have no native MCP interface or structured lint gate. | AI coding/strategy agents cannot read, stress-test, or update financial assumptions safely. |

### 2.2 AS-IS vs. TO-BE Workflow Comparison

```mermaid
flowchart TB
    subgraph AS_IS["AS-IS: Fragile Spreadsheet & Siloed FP&A Workflow"]
        direction LR
        A1["Founder / PM copies last quarter .xlsx"] --> A2["Manual edits across 12 linked tabs"]
        A2 --> A3{"Formula or cell ref broken?"}
        A3 -- "Hidden silently" --> A4["Stale pricing & unmodeled headcount"]
        A3 -- "Caught in review" --> A5["4-8h manual cell audit"]
        A5 --> A2
        A4 --> A6["Ad-hoc board deck & separate PRD"]
        A6 --> A7["No Monte Carlo tail risk or LOFA link"]
    end

    subgraph TO_BE["TO-BE: Git-Native Financial-Modeling-as-Code (bizmodel-studio)"]
        direction LR
        T1["Edit model.yaml or Web Studio Driver Rail"] --> T2["Deterministic 36-Mo Cohort & Headcount Engine"]
        T2 --> T3["Seeded Monte Carlo + Tornado + Van Westendorp"]
        T3 --> T4["18-Rule Linter (FM01-FM18) Gate in CI"]
        T4 -- "Score < 70" --> T1
        T4 -- "INVESTOR_READY" --> T5["Export Board Memo, HTML, CSV & SpecForge Bridge"]
        T5 --> T6["PR Review on Git Diff + MCP Agent Advisory"]
    end
```

---

## 3. Strategic Alternatives Evaluated

| Option | Licensing & Lock-In | Deterministic Code & Git Diff | Cohort + PSM + MC + Lean | AI / MCP Native | Verdict |
| --- | --- | --- | --- | --- | --- |
| **Spreadsheets (Excel / Sheets)** | Low cost, high error | No (opaque cells) | Manual assembly | No | **Rejected** — unmaintainable |
| **Proprietary FP&A (Causal / Runway)** | $1,800–$6,000/yr SaaS | No (cloud lock-in) | Partial (no PSM/LOFA) | No | **Rejected** — closed & costly |
| **Quant DSLs (Squiggle)** | Open-source | Partial | Simulation only (no SaaS P&L) | No | **Rejected** — missing SaaS & Lean accounting |
| **`bizmodel-studio` (Selected)** | **MIT Open Source** | **Yes (`model.yaml` + TS)** | **All-in-one 12 modules** | **Yes (16 MCP tools + BYOK)** | **Selected** |

---

## 4. Quantified ROI & Time-Saved Model

### 4.1 Baseline Team Assumptions (Series A / Growth Product Team)

- **Team involved**: 1 Founder/CEO ($140/hr loaded), 1 Product Manager ($95/hr loaded), 1 RevOps/Finance Lead ($105/hr loaded) -> Blended modeling cost **$113/hr**.
- **Frequency**: 12 monthly board/actuals cycles + 4 quarterly re-forecasts + 6 major pricing/feature business cases per year.
- **Alternative FP&A SaaS License Avoided**: **$3,600/year** (mid-tier Causal/Runway team plan).

### 4.2 Annual Time Savings & Direct Cost Avoidance

| Activity | AS-IS Effort / Year | TO-BE Effort / Year | Hours Saved / Year | Annual Value (@ $113/hr) |
| --- | --- | --- | --- | --- |
| Monthly actuals vs. plan & board memo prep | 72 hrs (6h × 12) | 18 hrs (1.5h × 12) | **54 hrs** | **$6,102** |
| Quarterly scenario, runway & hiring re-forecast | 48 hrs (12h × 4) | 12 hrs (3h × 4) | **36 hrs** | **$4,068** |
| Feature business cases & pricing sensitivity studies | 48 hrs (8h × 6) | 12 hrs (2h × 6) | **36 hrs** | **$4,068** |
| Spreadsheet error debugging & formula reconciliation | 24 hrs | 2 hrs (CI 18-rule lint) | **22 hrs** | **$2,486** |
| **FP&A SaaS subscription avoided** | $3,600/yr | $0 (MIT self-hosted) | — | **$3,600** |
| **Total Quantified Annual Benefit** | **192 hrs + $3,600** | **44 hrs + $0** | **148 hrs/yr** | **$20,324 / yr** |

### 4.3 Adoption Cost & 3-Year Capital Budgeting Summary

- **Year 0 Setup / Migration Effort**: 16 hours migrating existing drivers into `model.yaml` + CI setup = **$1,808** one-time internal cost.
- **Ongoing Maintenance**: 8 hours/year = **$904/yr**.
- **Net Annual Benefit (Years 1–3)**: `$20,324 - $904 = $19,420/yr`.
- **Simple Payback Period**: `1.1 months` (`$1,808 / $19,420 * 12`).
- **3-Year NPV (at 12% WACC)**: **$44,828**.
- **3-Year ROI**: **2,479%**.

---

## 5. Risk Mitigation & Non-Goals

| Risk | Likelihood | Mitigation Built into `bizmodel-studio` |
| --- | --- | --- |
| Silent accounting imbalance | Medium | Domain invariants assert exact MRR bridge and Deferred Revenue conservation (`cumCash === cumRecognized + endingDeferred`). |
| Unreproducible simulation results | Low | Seeded Mulberry32 PRNG guarantees bit-identical Monte Carlo percentiles across runs. |
| AI hallucinated financial numbers | Medium | LLM advisory strictly receives pre-computed deterministic metrics and never invents engine outputs; offline fallback works with zero API keys. |

**Non-Goals**: `bizmodel-studio` is a strategic financial modeling, pricing, and business-case workbench—not a general ledger bookkeeping ERP, payroll processor, or tax filing system.
