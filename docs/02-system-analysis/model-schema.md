# Canonical `model.yaml` Schema & Formula Dictionary

- **Schema Version**: `1.0`
- **Owner**: `zallfm`
- **Engine Layer**: `src/domain/` (Pure TypeScript, zero external dependencies)

---

## 1. Overview

Every financial workspace in `bizmodel-studio` is stored as a human-readable, Git-diffable `model.yaml` file under `models/<slug>/model.yaml`. All field names below map 1-to-1 to the canonical `BusinessModel` TypeScript interface in `src/domain/types.ts`.

---

## 2. Formal `model.yaml` Schema Reference (`schemaVersion: "1.0"`)

```yaml
schemaVersion: "1.0"

metadata:
  id: b2b-saas-plg               # Slug identifier (lowercase kebab-case)
  name: FlowPulse PLG SaaS       # Display title
  description: Self-serve + mid-market B2B SaaS financial model
  industry: B2B SaaS
  currency: USD
  stage: seed                    # idea | pre-seed | seed | series-a | series-b | growth
  createdAt: "2026-12-16T00:00:00Z"
  updatedAt: "2026-12-16T00:00:00Z"
  tags: [plg, saas, self-serve]

financials:
  horizonMonths: 36              # Standard 36-month cohort projection window
  initialCash: 750000            # Opening cash balance (USD)
  initialCustomers: 45           # Active paying customers at Month 0
  monthlyNewCustomers: 18        # Base monthly gross customer additions
  monthlyCustomerGrowthRatePct: 6.5
  monthlyLogoChurnRatePct: 2.8   # Monthly gross logo churn (%)
  monthlyExpansionRatePct: 1.8   # Monthly expansion MRR rate on retained base (%)
  monthlyContractionRatePct: 0.5 # Monthly seat/tier downgrade contraction (%)
  cac: 680                       # Customer Acquisition Cost per new logo (USD)
  cogsPctOfRevenue: 18           # COGS % of recognized revenue (Gross Margin = 100 - cogsPctOfRevenue)
  variableCostPerCustomer: 4     # Optional monthly support/infra cost per active customer
  fixedMonthlyOpex: 18000        # Non-headcount baseline OpEx (USD/mo)
  rdOpexMonthly: 4000            # Optional non-payroll R&D tooling/cloud
  smOpexMonthly: 10000           # Optional non-payroll S&M ad/event budget
  gaOpexMonthly: 4000            # Optional non-payroll G&A legal/accounting
  annualBillingSharePct: 35      # Share of new ARR collected upfront annually (%)
  annualDiscountPct: 17          # Discount applied to annual prepay contracts (%)
  taxRatePct: 0                  # Optional effective corporate tax rate (%)
  waccPct: 12                    # Weighted Average Cost of Capital / hurdle rate (%)

pricing:
  priceMultiplier: 1.0
  tiers:
    - id: starter
      name: Starter
      monthlyPrice: 49
      annualMonthlyEquivalent: 41
      customerMixPct: 55
      cogsPerUserMonthly: 3
      expansionEligible: true
      features: ["Core workspace", "3 team seats", "CSV export"]
    - id: growth
      name: Growth
      monthlyPrice: 149
      annualMonthlyEquivalent: 119
      customerMixPct: 35
      cogsPerUserMonthly: 6
      expansionEligible: true
      features: ["Unlimited models", "Monte Carlo", "API access"]
    - id: scale
      name: Scale
      monthlyPrice: 499
      annualMonthlyEquivalent: 399
      customerMixPct: 10
      cogsPerUserMonthly: 18
      expansionEligible: false
      features: ["SSO", "Dedicated support", "Custom skills"]
  vanWestendorpSurvey:
    - respondentId: r-001
      tooCheap: 29
      cheap: 79
      expensive: 179
      tooExpensive: 299

headcount:
  fullyLoadedMultiplier: 1.25    # Benefits, payroll taxes & equipment multiplier
  annualRaisePct: 4.0            # Compounded every 12 months
  roles:
    - id: eng-core
      title: Founding Engineer
      department: R&D            # R&D | S&M | G&A | COGS
      baseAnnualSalary: 155000
      startMonth: 1              # 1-indexed activation month (1..36)
      baseCount: 2
      triggerMetric: mrr         # Optional: mrr | customers
      triggerStep: 45000         # +1 hire per step threshold crossed
      maxCount: 8                # Optional ceiling

fundraising:
  - id: seed-safe
    name: Seed Post-Money SAFE
    month: 2
    amount: 1000000
    preMoneyValuation: 0
    instrument: safe_post_money    # priced | safe_post_money | safe_pre_money | equity | safe
    valuationCap: 10000000         # Optional SAFE valuation cap
    discountPct: 20                # Optional SAFE conversion discount (%)
  - id: series-a
    name: Series A
    month: 14
    amount: 4000000
    preMoneyValuation: 16000000    # Dilution = amount / (preMoneyValuation + amount)
    instrument: priced
    optionPoolRefreshPct: 12       # Optional target option pool (%) at priced round
    optionPoolBasis: pre_money     # pre_money | post_money

scenarios:
  bear:
    newCustomersMultiplier: 0.72
    churnMultiplier: 1.35
    expansionMultiplier: 0.75
    priceMultiplier: 0.90
    cacMultiplier: 1.20
    opexMultiplier: 1.10
  base:
    newCustomersMultiplier: 1.00
    churnMultiplier: 1.00
    expansionMultiplier: 1.00
    priceMultiplier: 1.00
    cacMultiplier: 1.00
    opexMultiplier: 1.00
  bull:
    newCustomersMultiplier: 1.30
    churnMultiplier: 0.80
    expansionMultiplier: 1.25
    priceMultiplier: 1.12
    cacMultiplier: 0.90
    opexMultiplier: 0.95

uncertainties:
  monthlyCustomerGrowthRatePct:
    type: triangular             # triangular | normal | lognormal
    min: 3.0
    mode: 6.5
    max: 10.5
  monthlyLogoChurnRatePct:
    type: triangular
    min: 1.5
    mode: 2.8
    max: 5.2
  cac:
    type: lognormal
    mu: 6.5
    sigma: 0.22
    min: 300
    max: 1500

businessCase:
  name: AI Copilot Tier Expansion
  horizonYears: 3
  discountRatePct: 12.0
  initialInvestment: 240000
  annualOperatingCost: 45000
  annualBenefit: 165000
  annualBenefitGrowthPct: 28
  annualCostGrowthPct: 12
  bearMultiplier: 0.75
  bullMultiplier: 1.30
  oneTimeResidualValue: 25000
  hurdleIrrPct: 18
  maxPaybackYears: 2.5

leanAccounting:
  northStarMetricName: Weekly Active Paying Teams
  northStarTarget: 1500
  valueHypothesis: Engineering & finance teams replace brittle spreadsheets with Git-native model.yaml in < 15 minutes.
  growthHypothesis: CLI/MCP open-source adoption converts 6% of active teams to Growth/Scale tiers.
  engineOfGrowth: sticky         # sticky | viral | paid
  assumptions:
    - id: lofa-1
      title: Trial-to-Paid Conversion Rate
      category: desirability     # desirability | viability | feasibility | channel | pricing
      statement: Self-serve teams convert from free trial to Growth ($149/mo) within 14 days at >= 6%.
      impact: 5                  # 1..5
      uncertainty: 4             # 1..5
      validationLevel: 2         # 1 (Idea) .. 5 (Live Cohort Proof)
      linkedDriver: monthlyCustomerGrowthRatePct
      pivotTrigger: If trial-to-paid < 3.5% after 500 signups, trigger customer-segment pivot.
      recommendedPivotType: customer-segment
  experiments:
    - id: exp-1
      assumptionId: lofa-1
      name: Interactive Onboarding Checklist
      hypothesis: Guided onboarding checklist increases 14-day trial conversion from 3.8% to 6.0%.
      metricName: trial_to_paid_pct
      baselineValue: 3.8
      targetValue: 6.0
      actualValue: 5.4
      sampleSize: 420
      status: validated          # planned | running | validated | invalidated
      learningNote: Time-to-first-linted-model dropped 42%.
      decision: persevere        # persevere | pivot | iterate

actuals:
  - month: 1
    period: "2026-01"
    newCustomers: 19
    churnedCustomers: 2
    endingCustomers: 62
    mrr: 11400
    revenue: 11200
    cogs: 2016
    opex: 38000
    endingCash: 721000
```

### 2.1 Supported `PivotType` Enum (Eric Ries 10 Pivot Types)

1. `zoom-in` — Single feature becomes the whole product
2. `zoom-out` — Whole product becomes a single feature of a broader suite
3. `customer-segment` — Product solves a real problem for a different customer persona
4. `customer-need` — Same customer base has a more urgent problem to solve
5. `platform` — Shift from point application to platform (or vice versa)
6. `business-architecture` — High-margin/low-volume (enterprise) <-> low-margin/high-volume (PLG)
7. `value-capture` — Monetization model change (seat vs. usage vs. transaction)
8. `engine-of-growth` — Viral vs. sticky vs. paid acquisition engine switch
9. `channel` — Direct sales <-> self-serve / partner channel shift
10. `technology` — Core tech replacement for better unit economics or speed

---

## 3. Financial & Innovation Accounting Formula Dictionary

### 3.1 MRR & ARR Bridge (Exact Conservation)

For each month $t \in \{1..36\}$:

$$\text{endingMrr}_t = \text{beginningMrr}_t + \text{newMrr}_t + \text{expansionMrr}_t - \text{contractionMrr}_t - \text{churnedMrr}_t$$

$$\text{endingArr}_t = 12 \times \text{endingMrr}_t$$

**Conservation invariant**:
$$|\text{endingMrr}_t - (\text{beginningMrr}_t + \text{newMrr}_t + \text{expansionMrr}_t - \text{contractionMrr}_t - \text{churnedMrr}_t)| \le \$0.01$$

### 3.2 Net Revenue Retention (NRR) & Gross Revenue Retention (GRR)

$$\text{GRR}_t (\%) = \operatorname{clamp}_{[0, 100]}\!\left(\frac{\text{beginningMrr}_t - \text{contractionMrr}_t - \text{churnedMrr}_t}{\text{beginningMrr}_t} \times 100\right)$$

$$\text{NRR}_t (\%) = \frac{\text{beginningMrr}_t + \text{expansionMrr}_t - \text{contractionMrr}_t - \text{churnedMrr}_t}{\text{beginningMrr}_t} \times 100$$

### 3.3 Deferred Revenue Bridge (ASC 606 Cash-to-GAAP Conservation)

When customers prepay annual plans (`annualBillingSharePct`), cash collected up front enters Deferred Revenue and is recognized ratably ($1/12$ per month):

$$\Delta \text{DeferredRevenue}_t = \text{cashCollected}_t - \text{recognizedRevenue}_t$$

$$\text{endingDeferredRevenue}_t = \text{endingDeferredRevenue}_{t-1} + \Delta \text{DeferredRevenue}_t$$

**Conservation invariant**:
$$\sum_{i=1}^{t} \text{cashCollected}_i \equiv \sum_{i=1}^{t} \text{recognizedRevenue}_i + \text{endingDeferredRevenue}_t$$

### 3.4 Unit Economics, Rule of 40 & Burn Multiple

| Metric | Formula | Healthy Benchmark |
| --- | --- | --- |
| **Blended ARPA** | $\text{endingMrr} / \text{endingCustomers}$ | Increasing w/ tier mix |
| **Gross Margin (%)** | $100 - \text{cogsPctOfRevenue}$ (adjusted for per-user costs) | $\ge 70\%$ for SaaS |
| **LTV** | $\dfrac{\text{ARPA} \times (\text{grossMarginPct} / 100)}{\max(\text{monthlyLogoChurnRatePct} / 100, \varepsilon)}$ | $\ge 3 \times \text{CAC}$ |
| **CAC Payback (Months)** | $\dfrac{\text{CAC}}{\text{ARPA} \times (\text{grossMarginPct} / 100)}$ | $\le 18\text{–}24\text{ mo}$ |
| **Rule of 40** | $\text{YoY ARR Growth (\%)} + \text{EBITDA Margin (\%)}$ | $\ge 40\%$ |
| **Burn Multiple** | $\dfrac{\text{Net Burn}}{\text{Net New ARR}}$ | $\le 1.5\times\text{–}2.5\times$ |
| **Magic Number** | $\dfrac{\text{Net New ARR}_q}{\text{S\&M Spend}_{q-1}}$ | $\ge 0.75\times$ |
| **Equity Dilution (%)** | $\left(1 - \prod_k \left(1 - \dfrac{\text{amount}_k}{\text{preMoneyValuation}_k + \text{amount}_k}\right)\right) \times 100$ | $\le 45\%$ |

### 3.5 Milestone Headcount Scaling

For each `HeadcountRole` active when $t \ge \text{startMonth}$:

$$\text{activeCount}_t = \min\!\left(\text{maxCount} ?? \infty,\; \text{baseCount} + \left\lfloor \frac{\text{metricValue}_t}{\text{triggerStep}} \right\rfloor\right)$$

$$\text{monthlyPayroll}_t = \text{activeCount}_t \times \frac{\text{baseAnnualSalary}}{12} \times \left(1 + \frac{\text{annualRaisePct}}{100}\right)^{\lfloor (t-1)/12 \rfloor} \times \text{fullyLoadedMultiplier}$$

### 3.6 Capital Budgeting: NPV, IRR & Payback

Let $CF_0 = -\text{initialInvestment}$ and $CF_y = \text{benefit}_y - \text{cost}_y$ for year $y \in \{1..H\}$, with discount rate $r = \text{discountRatePct} / 100$:

$$\text{NPV} = \sum_{y=0}^{H} \frac{CF_y}{(1 + r)^y}$$

$$\text{IRR}: \quad \sum_{y=0}^{H} \frac{CF_y}{(1 + \text{IRR})^y} = 0$$

Solved via **Newton-Raphson** with a **bounded Bisection fallback**; returns `null` when all cash flows share the same sign.

$$\text{Profitability Index (PI)} = \frac{\text{PV of Future Net Flows}}{\text{Initial Investment}} = 1 + \frac{\text{NPV}}{\text{Initial Investment}}$$

### 3.7 Van Westendorp Price Sensitivity Meter (PSM)

Given survey points (`tooCheap`, `cheap`, `expensive`, `tooExpensive`):

- $F_{\text{tooCheap}}(p)$: cumulative % considering price *too cheap*
- $F_{\text{notCheap}}(p) = 1 - F_{\text{cheap}}(p)$: cumulative % not considering it cheap/bargain
- $F_{\text{expensive}}(p)$: cumulative % considering price *expensive*
- $F_{\text{tooExpensive}}(p)$: cumulative % considering price *too expensive*

Piecewise-linear intersections yield:

| Point | Intersection | Interpretation |
| --- | --- | --- |
| **PMC** (Point of Marginal Cheapness) | $F_{\text{tooCheap}}(p) = F_{\text{expensive}}(p)$ | Lower floor of acceptable corridor |
| **OPP** (Optimal Price Point) | $F_{\text{tooCheap}}(p) = F_{\text{tooExpensive}}(p)$ | Minimum price-resistance point |
| **IPP** (Indifference Price Point) | $F_{\text{cheap}}(p) = F_{\text{expensive}}(p)$ | Market median anchor price |
| **PME** (Point of Marginal Expensiveness) | $F_{\text{notCheap}}(p) = F_{\text{tooExpensive}}(p)$ | Upper ceiling of acceptable corridor |

Valid surveys satisfy $\text{PMC} \le \text{OPP} \le \text{PME}$ and $\text{PMC} \le \text{IPP} \le \text{PME}$, defining $\text{acceptableRange} = [\text{PMC}, \text{PME}]$.

### 3.8 Lean Startup LOFA Risk & Pivot-or-Persevere

$$\text{riskScore} = \text{impact}_{1..5} \times \text{uncertainty}_{1..5} \times (6 - \text{validationLevel}_{1..5})$$

Range: `1` to `125`. `evaluatePivotOrPersevere()` cross-checks invalidated experiments, high-risk unvalidated LOFAs aligned with top Tornado drivers, and financial sustainability to recommend `PERSEVERE`, `TUNE_ENGINE`, or `PIVOT_RECOMMENDED`.

### 3.9 Cap Table Waterfall, Option Pool Shuffle & Rolling Reforecast (`v1.1.0`)

- **SAFE Conversion**: Pre-money SAFEs (`safe_pre_money`) convert relative to pre-SAFE capitalization (`effVal = min(valuationCap, preMoney * (1 - discountPct/100))`), whereas post-money SAFEs (`safe_post_money` / `safe`) lock in a fixed post-SAFE ownership slice (`amount / effVal`). Pending SAFEs convert into `Investors` at the next `priced` (or `equity`) round.
- **Option Pool Shuffle**: When `optionPoolRefreshPct` is set on a priced round, `pre_money` basis dilutes founders and prior investors before the lead check (`neededPrePool = targetPool / (1 - leadFrac)`), whereas `post_money` basis tops up the pool after lead shares are issued.
- **Rolling Reforecast (`DriverOverrides.blendActuals`)**: When `blendActuals: true` is passed (alongside optional `initialCash` and `discountRatePct` overrides), contiguous actuals `M1..MK` replace projected rows while seeding `initialCustomers`, `initialMrr`, and `endingCash` into the remaining projected horizon `MK+1..MH`.
- **Smoothed Burn & Runway**: `trailingMonthlyBurn` averages operating cash flows over the trailing 12 months (`min(12, horizonMonths)`) so annual prepay renewal spikes at M36 do not distort burn multiple or runway calculations.

| Rule | Check Condition | Focus |
| --- | --- | --- |
| `FM01` | Zero or near-zero monthly logo churn (`<= 0%`) | Unrealistic retention |
| `FM02` | Negative or unrealistic Gross Margin | COGS omission |
| `FM03` | CAC Payback `> 24` months | Capital-inefficient GTM |
| `FM04` | LTV : CAC ratio `< 3.0x` | Broken unit economics |
| `FM05` | Burn Multiple `> 2.5x` | Excessive cash burn per ARR |
| `FM06` | Cash-out cliff within 36-month horizon (`cashOutMonth != null`) | Solvency risk |
| `FM07` | Zero headcount roles modeled over growth horizon | Unmodeled hiring |
| `FM08` | Rule of 40 `< 40%` at horizon end | Efficiency lag |
| `FM09` | Base Business Case NPV `<= 0` | Value-destructive investment |
| `FM10` | Base Business Case IRR `< WACC` | Below hurdle rate |
| `FM11` | Blended price `< Van Westendorp PMC` | Quality-doubt underpricing |
| `FM12` | Blended price `> Van Westendorp PME` | Excessive price resistance |
| `FM13` | Top Tornado driver lacks a linked LOFA assumption | Blind strategic sensitivity |
| `FM14` | High-risk LOFA missing explicit `pivotTrigger` | Missing decision discipline |
| `FM15` | Monte Carlo cash-out probability `> 25%` | Fragile survival odds |
| `FM16` | Pricing tier `customerMixPct` sum `!= 100%` | Invalid weighted ARPA |
| `FM17` | Experiment record with `baselineValue <= 0` | Invalid BML baseline |
| `FM18` | Cumulative fundraising equity dilution `> 45%` | Over-dilution |

**Scoring**: Starts at `100`, deducts deterministic rule penalties, maps to Grade `A` (`90–100`), `B` (`80–89`), `C` (`70–79`), `D` (`60–69`), `F` (`< 60`), and status `INVESTOR_READY`, `NEEDS_REVISION`, or `HIGH_RISK`.
