/**
 * Deterministic 22-Rule Financial Model Linter (FM01..FM22).
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { evaluateBusinessCase } from './business-case-engine.js';
import { roundCents } from './financial-math.js';
import { evaluateLeanAccounting } from './lean-accounting-engine.js';
import { analyzePricing } from './pricing-engine.js';
import { applyDriverOverrides, evaluateModel } from './projection-engine.js';
import { runMonteCarlo, runTornadoSensitivity } from './simulation-engine.js';
import type {
  BusinessCaseResult,
  BusinessModel,
  DriverOverrides,
  LeanAccountingResult,
  LintGrade,
  LintRuleResult,
  LintSeverity,
  LintStatus,
  ModelLintReport,
  MonteCarloResult,
  PricingAnalysisResult,
  ProjectionResult,
  ScenarioName,
  TornadoItem,
} from './types.js';

export interface LintModelOptions {
  scenario?: ScenarioName | undefined;
  monteCarloIterations?: number | undefined;
  seed?: number | undefined;
  overrides?: DriverOverrides | undefined;
  projection?: ProjectionResult | undefined;
  pricing?: PricingAnalysisResult | undefined;
  businessCase?: BusinessCaseResult | undefined;
  tornado?: readonly TornadoItem[] | undefined;
  leanAccounting?: LeanAccountingResult | undefined;
  monteCarlo?: MonteCarloResult | undefined;
}

function makeRule(
  ruleId: string,
  title: string,
  severity: LintSeverity,
  passed: boolean,
  message: string,
  recommendation: string,
  metricValue?: number,
  threshold?: number,
): LintRuleResult {
  return {
    ruleId,
    title,
    severity,
    passed,
    message,
    recommendation,
    metricValue,
    threshold,
  };
}

/**
 * Evaluates all 22 deterministic financial, pricing, business-case, risk, lean, and 3-statement credit rules (FM01..FM22).
 */
export function lintModel(model: BusinessModel, opts?: LintModelOptions): ModelLintReport {
  const effectiveModel = opts?.overrides ? applyDriverOverrides(model, opts.overrides) : model;
  const scenario: ScenarioName = opts?.scenario ?? opts?.projection?.scenario ?? 'base';
  const projection = opts?.projection ?? evaluateModel(effectiveModel, { scenario });
  const pricing = opts?.pricing ?? analyzePricing(effectiveModel.pricing);
  const businessCase = opts?.businessCase ?? evaluateBusinessCase(effectiveModel);
  const tornado = opts?.tornado ?? runTornadoSensitivity(effectiveModel, { scenario });
  const lean = opts?.leanAccounting ?? evaluateLeanAccounting(effectiveModel, tornado, projection);
  const monteCarlo =
    opts?.monteCarlo ??
    runMonteCarlo(effectiveModel, {
      scenario,
      iterations: opts?.monteCarloIterations ?? 250,
      seed: opts?.seed ?? 42,
    });

  const m = projection.metrics;
  const rules: LintRuleResult[] = [];

  // FM01: Zero churn
  const fm01Pass = effectiveModel.financials.monthlyLogoChurnRatePct > 0;
  rules.push(
    makeRule(
      'FM01',
      'Non-Zero Logo Churn',
      'warning',
      fm01Pass,
      fm01Pass
        ? `Monthly logo churn is ${effectiveModel.financials.monthlyLogoChurnRatePct}%.`
        : 'Monthly logo churn is 0%, creating unrealistic infinite LTV projections.',
      'Set a realistic monthly logo churn rate (> 0.5%) grounded in cohort benchmarks.',
      effectiveModel.financials.monthlyLogoChurnRatePct,
      0,
    ),
  );

  // FM02: Negative or unrealistic gross margin
  const fm02Pass = m.grossMarginPct >= 0 && m.grossMarginPct <= 95;
  rules.push(
    makeRule(
      'FM02',
      'Realistic Gross Margin',
      m.grossMarginPct < 0 ? 'error' : 'warning',
      fm02Pass,
      fm02Pass
        ? `Gross margin is ${m.grossMarginPct}% (within 0%..95%).`
        : `Gross margin (${m.grossMarginPct}%) is ${m.grossMarginPct < 0 ? 'negative' : 'unrealistically high (>95%)'}.`,
      'Ensure COGS includes hosting, third-party APIs, and support labor.',
      m.grossMarginPct,
      95,
    ),
  );

  // FM03: CAC payback > 24 months (or unachievable when gross margin <= 0%)
  const unachievablePayback = m.cac > 0 && m.grossMarginPct <= 0;
  const fm03Pass = !unachievablePayback && m.cacPaybackMonths <= 24;
  rules.push(
    makeRule(
      'FM03',
      'CAC Payback Within 24 Months',
      unachievablePayback || m.cacPaybackMonths > 36 ? 'error' : 'warning',
      fm03Pass,
      fm03Pass
        ? `CAC payback period is ${m.cacPaybackMonths} months.`
        : unachievablePayback
          ? 'CAC payback is unachievable because gross margin is <= 0%.'
          : `CAC payback is ${m.cacPaybackMonths} months (exceeds 24-month threshold).`,
      'Reduce CAC, improve gross margin, or increase blended ARPA / annual upfront mix.',
      m.cacPaybackMonths,
      24,
    ),
  );

  // FM04: LTV:CAC < 3x
  const fm04Pass = m.ltvToCac >= 3;
  rules.push(
    makeRule(
      'FM04',
      'LTV:CAC Ratio >= 3.0x',
      m.ltvToCac < 1.5 ? 'error' : 'warning',
      fm04Pass,
      fm04Pass
        ? `LTV:CAC ratio is ${m.ltvToCac}x.`
        : `LTV:CAC ratio is ${m.ltvToCac}x (below 3.0x SaaS benchmark).`,
      'Improve retention, expand ARPA, or optimize acquisition channel efficiency.',
      m.ltvToCac,
      3,
    ),
  );

  // FM05: Burn Multiple > 2.5x
  const fm05Pass = m.burnMultiple <= 2.5;
  rules.push(
    makeRule(
      'FM05',
      'Capital Efficiency (Burn Multiple <= 2.5x)',
      m.burnMultiple > 4 ? 'error' : 'warning',
      fm05Pass,
      fm05Pass
        ? `Trailing Burn Multiple is ${m.burnMultiple}x.`
        : `Trailing Burn Multiple is ${m.burnMultiple}x (exceeds 2.5x threshold).`,
      'Align headcount pacing with Net New ARR velocity to keep Burn Multiple <= 2.5x.',
      m.burnMultiple,
      2.5,
    ),
  );

  // FM06: Cash-out cliff
  const fm06Pass = projection.cashOutMonth === null;
  rules.push(
    makeRule(
      'FM06',
      'No Cash-Out Cliff in Horizon',
      projection.cashOutMonth !== null && projection.cashOutMonth <= 12 ? 'error' : 'warning',
      fm06Pass,
      fm06Pass
        ? `Cash balance remains positive across all ${projection.horizonMonths} months.`
        : `Projected cash-out cliff occurs at Month ${projection.cashOutMonth}.`,
      'Add a fundraising round, trim fixed OpEx/hiring pace, or accelerate revenue collection.',
      projection.cashOutMonth ?? projection.horizonMonths,
      projection.horizonMonths,
    ),
  );

  // FM07: Unmodeled hiring
  const fm07Pass = effectiveModel.headcount.roles.length > 0 && projection.peakHeadcount > 0;
  rules.push(
    makeRule(
      'FM07',
      'Modeled Headcount & Hiring Plan',
      'warning',
      fm07Pass,
      fm07Pass
        ? `Hiring plan models ${effectiveModel.headcount.roles.length} role(s) peaking at ${projection.peakHeadcount} FTE.`
        : 'No active headcount roles are modeled across the projection horizon.',
      'Add departmental headcount roles with start months and MRR/customer scaling triggers.',
      projection.peakHeadcount,
      1,
    ),
  );

  // FM08: Rule of 40
  const fm08Pass = m.ruleOf40 >= 40;
  rules.push(
    makeRule(
      'FM08',
      'Rule of 40 Benchmark',
      'warning',
      fm08Pass,
      fm08Pass
        ? `Ending Rule of 40 score is ${m.ruleOf40}%.`
        : `Ending Rule of 40 score is ${m.ruleOf40}% (below 40% benchmark).`,
      'Balance ARR growth rate and EBITDA margin to clear the 40% Rule of 40 threshold.',
      m.ruleOf40,
      40,
    ),
  );

  // FM09: Negative NPV
  const fm09Pass = businessCase.base.npv >= 0;
  rules.push(
    makeRule(
      'FM09',
      'Positive Business Case NPV',
      'error',
      fm09Pass,
      fm09Pass
        ? `Base business case NPV is ${businessCase.base.npv}.`
        : `Base business case NPV is negative (${businessCase.base.npv}).`,
      'Re-scope initial investment, increase realized annual benefits, or cut operating costs.',
      businessCase.base.npv,
      0,
    ),
  );

  // FM10: IRR < WACC
  const baseIrr = businessCase.base.irrPct;
  const fm10Pass = baseIrr !== null && baseIrr >= effectiveModel.businessCase.discountRatePct;
  rules.push(
    makeRule(
      'FM10',
      'Business Case IRR Exceeds WACC',
      'warning',
      fm10Pass,
      fm10Pass
        ? `Base IRR (${baseIrr}%) meets/exceeds WACC (${effectiveModel.businessCase.discountRatePct}%).`
        : `Base IRR (${baseIrr ?? 'N/A'}%) is below WACC (${effectiveModel.businessCase.discountRatePct}%).`,
      'Ensure project IRR clears the weighted average cost of capital hurdle rate.',
      baseIrr ?? 0,
      effectiveModel.businessCase.discountRatePct,
    ),
  );

  // FM11: Price < PMC
  const vw = pricing.vanWestendorp;
  const fm11Pass = vw === null || pricing.blendedArpa >= vw.pmc;
  rules.push(
    makeRule(
      'FM11',
      'Price Above Van Westendorp PMC Floor',
      'warning',
      fm11Pass,
      fm11Pass
        ? vw
          ? `Blended ARPA (${pricing.blendedArpa}) is at/above PMC (${vw.pmc}).`
          : 'No Van Westendorp survey attached (PMC floor check skipped).'
        : `Blended ARPA (${pricing.blendedArpa}) is below Van Westendorp PMC (${vw.pmc}) — leaving money on the table / signaling low quality.`,
      'Raise tier pricing or shift customer mix toward higher tiers inside [PMC, PME].',
      pricing.blendedArpa,
      vw?.pmc ?? 0,
    ),
  );

  // FM12: Price > PME
  const fm12Pass = vw === null || pricing.blendedArpa <= vw.pme;
  rules.push(
    makeRule(
      'FM12',
      'Price Below Van Westendorp PME Ceiling',
      'warning',
      fm12Pass,
      fm12Pass
        ? vw
          ? `Blended ARPA (${pricing.blendedArpa}) is within PME ceiling (${vw.pme}).`
          : 'No Van Westendorp survey attached (PME ceiling check skipped).'
        : `Blended ARPA (${pricing.blendedArpa}) exceeds Van Westendorp PME (${vw.pme}) — high price rejection risk.`,
      'Adjust pricing closer to OPP or add value packaging to justify higher willingness-to-pay.',
      pricing.blendedArpa,
      vw?.pme ?? 0,
    ),
  );

  // FM13: Unvalidated top Tornado driver
  const topDriver = tornado[0];
  const linkedTopAssumption = topDriver
    ? lean.scoredAssumptions.find((a) => a.linkedDriver === topDriver.driver)
    : undefined;
  const fm13Pass =
    !topDriver ||
    (linkedTopAssumption !== undefined && linkedTopAssumption.validationLevel >= 3);
  rules.push(
    makeRule(
      'FM13',
      'Top Sensitivity Driver Validated',
      'warning',
      fm13Pass,
      fm13Pass
        ? `Top Tornado driver (${topDriver?.label ?? 'N/A'}) is backed by validation level ${linkedTopAssumption?.validationLevel ?? 'N/A'}.`
        : `Top Tornado driver '${topDriver?.label}' (${topDriver?.driver}) lacks a linked LOFA at validation level >= 3.`,
      'Link a Leap-of-Faith assumption to the #1 Tornado driver and run a level >= 3 validation experiment.',
      linkedTopAssumption?.validationLevel ?? 0,
      3,
    ),
  );

  // FM14: Missing pivot trigger on high-risk LOFA
  const highRiskWithoutTrigger = lean.scoredAssumptions.filter(
    (a) => a.riskScore >= 40 && (!a.pivotTrigger || a.pivotTrigger.trim().length === 0),
  );
  const fm14Pass = highRiskWithoutTrigger.length === 0;
  rules.push(
    makeRule(
      'FM14',
      'Pivot Triggers Defined for High-Risk Assumptions',
      'warning',
      fm14Pass,
      fm14Pass
        ? 'All high-risk LOFA assumptions (risk >= 40) define an explicit pivot trigger.'
        : `${highRiskWithoutTrigger.length} high-risk assumption(s) (risk >= 40) are missing a pivotTrigger.`,
      'Define quantitative falsification thresholds (pivotTrigger) for every high-risk LOFA.',
      highRiskWithoutTrigger.length,
      0,
    ),
  );

  // FM15: Monte Carlo cash-out > 25%
  const fm15Pass = monteCarlo.cashOutProbabilityPct <= 25;
  rules.push(
    makeRule(
      'FM15',
      'Monte Carlo Cash-Out Risk <= 25%',
      monteCarlo.cashOutProbabilityPct > 50 ? 'error' : 'warning',
      fm15Pass,
      fm15Pass
        ? `Monte Carlo cash-out probability is ${monteCarlo.cashOutProbabilityPct}%.`
        : `Monte Carlo cash-out probability is ${monteCarlo.cashOutProbabilityPct}% (exceeds 25% risk threshold).`,
      'Increase cash buffer or tighten downside burn levers so cash-out probability stays <= 25%.',
      monteCarlo.cashOutProbabilityPct,
      25,
    ),
  );

  // FM16: Tier mix != 100%
  const fm16Pass = pricing.isMixValid;
  rules.push(
    makeRule(
      'FM16',
      'Pricing Tier Mix Totals 100%',
      'error',
      fm16Pass,
      fm16Pass
        ? `Pricing tier customer mix sums to ${pricing.tierMixTotalPct}%.`
        : `Pricing tier customer mix sums to ${pricing.tierMixTotalPct}% instead of 100%.`,
      'Adjust customerMixPct across pricing tiers so the total equals exactly 100%.',
      pricing.tierMixTotalPct,
      100,
    ),
  );

  // FM17: Experiment baseline <= 0
  const invalidBaselineExps = effectiveModel.leanAccounting.experiments.filter(
    (e) => e.baselineValue <= 0,
  );
  const fm17Pass = invalidBaselineExps.length === 0;
  rules.push(
    makeRule(
      'FM17',
      'Experiments Have Positive Baselines',
      'warning',
      fm17Pass,
      fm17Pass
        ? 'All innovation accounting experiments specify a positive baselineValue (> 0).'
        : `${invalidBaselineExps.length} experiment(s) have baselineValue <= 0, making lift ratios ambiguous.`,
      'Record measurable pre-experiment baseline metrics (> 0) before running BML tests.',
      invalidBaselineExps.length,
      0,
    ),
  );

  // FM18: Equity dilution > 45%
  const fm18Pass = m.totalEquityDilutionPct <= 45;
  rules.push(
    makeRule(
      'FM18',
      'Cumulative Equity Dilution <= 45%',
      'warning',
      fm18Pass,
      fm18Pass
        ? `Cumulative fundraising equity dilution is ${m.totalEquityDilutionPct}%.`
        : `Cumulative fundraising equity dilution is ${m.totalEquityDilutionPct}% (exceeds 45%).`,
      'Improve capital efficiency or raise at higher pre-money milestones to limit dilution.',
      m.totalEquityDilutionPct,
      45,
    ),
  );

  const cm = projection.corporateMetrics;

  // FM19: Balance Sheet Integrity (max variance <= 0.01)
  const fm19Pass = cm.maxBalanceSheetVariance <= 0.01;
  rules.push(
    makeRule(
      'FM19',
      'Balance Sheet Integrity (Assets = Liabilities + Equity)',
      'error',
      fm19Pass,
      fm19Pass
        ? `All ${projection.horizonMonths} monthly balance sheets balance within 0.01 (max variance: ${cm.maxBalanceSheetVariance}).`
        : `Balance sheet out of balance by max variance ${cm.maxBalanceSheetVariance} (exceeds 0.01 tolerance).`,
      'Ensure double-entry Cash Flow, Working Capital, PP&E, Debt, and DTA roll-forwards reconcile cleanly.',
      cm.maxBalanceSheetVariance,
      0.01,
    ),
  );

  // FM20: Debt Service Coverage Ratio >= 1.25x (passes if dscr === null)
  const fm20Pass = cm.dscr === null || cm.dscr >= 1.25;
  rules.push(
    makeRule(
      'FM20',
      'Debt Service Coverage Ratio (DSCR >= 1.25x)',
      'warning',
      fm20Pass,
      cm.dscr === null
        ? 'No scheduled LTM debt service (DSCR check passed).'
        : fm20Pass
          ? `LTM DSCR is ${cm.dscr}x (>= 1.25x covenant threshold).`
          : `LTM DSCR is ${cm.dscr}x (below 1.25x lender covenant threshold).`,
      'Increase operating EBITDA, lengthen debt amortization tenor, or reduce leverage.',
      cm.dscr ?? undefined,
      1.25,
    ),
  );

  // FM21: Interest Coverage Ratio >= 2.0x (passes if interestCoverage === null)
  const fm21Pass = cm.interestCoverage === null || cm.interestCoverage >= 2.0;
  rules.push(
    makeRule(
      'FM21',
      'Interest Coverage Ratio (EBIT / Interest >= 2.0x)',
      'warning',
      fm21Pass,
      cm.interestCoverage === null
        ? 'No LTM interest expense (Interest Coverage check passed).'
        : fm21Pass
          ? `LTM Interest Coverage is ${cm.interestCoverage}x (>= 2.0x benchmark).`
          : `LTM Interest Coverage is ${cm.interestCoverage}x (below 2.0x benchmark).`,
      'Improve operating EBIT margin or refinance high-coupon debt facilities.',
      cm.interestCoverage ?? undefined,
      2.0,
    ),
  );

  // FM22: Current Ratio >= 1.0x (passes if currentRatio === null)
  const fm22Pass = cm.currentRatio === null || cm.currentRatio >= 1.0;
  rules.push(
    makeRule(
      'FM22',
      'Current Ratio (Current Assets / Current Liabilities >= 1.0x)',
      'warning',
      fm22Pass,
      cm.currentRatio === null
        ? 'Zero ending current liabilities (Current Ratio check passed).'
        : fm22Pass
          ? `Ending Current Ratio is ${cm.currentRatio}x (>= 1.0x liquidity floor).`
          : `Ending Current Ratio is ${cm.currentRatio}x (below 1.0x working capital liquidity floor).`,
      'Increase cash buffer, reduce short-term debt reliance, or optimize working capital terms.',
      cm.currentRatio ?? undefined,
      1.0,
    ),
  );

  let score = 100;
  let errorCount = 0;
  const findings: LintRuleResult[] = [];

  for (const r of rules) {
    if (!r.passed) {
      findings.push(r);
      if (r.severity === 'error') {
        score -= 12;
        errorCount += 1;
      } else if (r.severity === 'warning') {
        score -= 5;
      } else {
        score -= 2;
      }
    }
  }
  score = roundCents(Math.max(0, Math.min(100, score)));

  let grade: LintGrade;
  if (score >= 90) grade = 'A';
  else if (score >= 80) grade = 'B';
  else if (score >= 70) grade = 'C';
  else if (score >= 55) grade = 'D';
  else grade = 'F';

  let status: LintStatus;
  if (score >= 80 && errorCount === 0) {
    status = 'INVESTOR_READY';
  } else if (score < 55 || errorCount >= 3) {
    status = 'HIGH_RISK';
  } else {
    status = 'NEEDS_REVISION';
  }

  const passedCount = rules.length - findings.length;
  const summary = `Model '${effectiveModel.metadata.id}' scored ${score}/100 (Grade ${grade}, ${status}): ${passedCount}/${rules.length} rules passed, ${findings.length} finding(s) (${errorCount} error(s)).`;

  return {
    modelId: effectiveModel.metadata.id,
    score,
    grade,
    status,
    passedCount,
    failedCount: findings.length,
    findings,
    rules,
    summary,
  };
}
