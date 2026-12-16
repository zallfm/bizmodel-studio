/**
 * Investment Business Case Engine (NPV, IRR, Payback, PI, ROI across Bear/Base/Bull).
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  calculateDiscountedPaybackYears,
  calculateIrr,
  calculateNpv,
  calculateProfitabilityIndex,
  roundCents,
} from './financial-math.js';
import type {
  BusinessCaseConfig,
  BusinessCaseDecision,
  BusinessCaseResult,
  BusinessCaseScenarioSummary,
  BusinessCaseYearlyFlow,
  BusinessModel,
  ScenarioName,
} from './types.js';

function evaluateBusinessCaseScenario(
  config: BusinessCaseConfig,
  scenario: ScenarioName,
  benefitMultiplier: number,
): BusinessCaseScenarioSummary {
  const horizonYears = Math.max(1, Math.floor(config.horizonYears));
  const discountRate = Math.max(-0.95, config.discountRatePct / 100);
  const initialInv = Math.max(0, config.initialInvestment);

  const cashFlows: number[] = [-initialInv];
  const yearlyFlows: BusinessCaseYearlyFlow[] = [];

  let cumulativeFlow = -initialInv;
  let cumulativeDiscountedFlow = -initialInv;
  let simplePaybackYears: number | null = initialInv === 0 ? 0 : null;

  for (let y = 1; y <= horizonYears; y += 1) {
    const benefit = roundCents(
      config.annualBenefit *
        benefitMultiplier *
        Math.pow(1 + config.annualBenefitGrowthPct / 100, y - 1),
    );
    const cost = roundCents(
      config.annualOperatingCost * Math.pow(1 + config.annualCostGrowthPct / 100, y - 1),
    );
    const residual = y === horizonYears ? (config.oneTimeResidualValue ?? 0) : 0;
    const netFlow = roundCents(benefit - cost + residual);

    const prevCum = cumulativeFlow;
    cumulativeFlow = roundCents(cumulativeFlow + netFlow);
    if (simplePaybackYears === null && prevCum < 0 && cumulativeFlow >= 0 && netFlow > 0) {
      simplePaybackYears = roundCents(y - 1 + -prevCum / netFlow);
    }

    const discountedFlow = roundCents(netFlow / Math.pow(1 + discountRate, y));
    cumulativeDiscountedFlow = roundCents(cumulativeDiscountedFlow + discountedFlow);

    cashFlows.push(netFlow);
    yearlyFlows.push({
      year: y,
      benefit,
      cost,
      netFlow,
      cumulativeFlow,
      discountedFlow,
      cumulativeDiscountedFlow,
    });
  }

  const npv = calculateNpv(discountRate, cashFlows);
  const irrDecimal = calculateIrr(cashFlows);
  const irrPct = irrDecimal !== null ? roundCents(irrDecimal * 100) : null;
  const discountedPaybackYears = calculateDiscountedPaybackYears(discountRate, cashFlows);
  const profitabilityIndex =
    initialInv > 0 ? calculateProfitabilityIndex(discountRate, cashFlows) : 0;
  const totalNetBenefit = cumulativeFlow;
  const roiPct = initialInv > 0 ? roundCents((totalNetBenefit / initialInv) * 100) : 0;

  return {
    scenario,
    npv,
    irrPct,
    simplePaybackYears,
    discountedPaybackYears,
    profitabilityIndex,
    roiPct,
    totalNetBenefit,
    yearlyFlows,
  };
}

/**
 * Evaluates a BusinessCaseConfig across Bear, Base, and Bull scenarios with an investment gate decision.
 */
export function evaluateBusinessCaseConfig(config: BusinessCaseConfig): BusinessCaseResult {
  const bearMult = config.bearMultiplier ?? 0.75;
  const bullMult = config.bullMultiplier ?? 1.25;

  const bear = evaluateBusinessCaseScenario(config, 'bear', bearMult);
  const base = evaluateBusinessCaseScenario(config, 'base', 1.0);
  const bull = evaluateBusinessCaseScenario(config, 'bull', bullMult);

  const hurdleIrr = config.hurdleIrrPct ?? config.discountRatePct;
  const maxPayback = config.maxPaybackYears ?? config.horizonYears;
  const rationale: string[] = [];

  const baseIrrOk = base.irrPct !== null && base.irrPct >= hurdleIrr;
  const basePaybackOk =
    base.simplePaybackYears !== null && base.simplePaybackYears <= maxPayback;
  const bearResilient = bear.npv >= 0 || bear.profitabilityIndex >= 0.9;

  let decision: BusinessCaseDecision;
  if (
    base.npv < 0 ||
    base.profitabilityIndex < 1 ||
    (base.irrPct !== null && base.irrPct < hurdleIrr * 0.5)
  ) {
    decision = 'REJECT';
  } else if (base.npv > 0 && baseIrrOk && basePaybackOk && bearResilient) {
    decision = 'APPROVE';
  } else {
    decision = 'REVIEW';
  }

  rationale.push(
    `Base NPV is ${base.npv >= 0 ? 'positive' : 'negative'} (${base.npv}) at ${config.discountRatePct}% WACC.`,
  );
  if (base.irrPct !== null) {
    rationale.push(
      `Base IRR is ${base.irrPct}% vs ${hurdleIrr}% hurdle rate (${baseIrrOk ? 'meets hurdle' : 'below hurdle'}).`,
    );
  } else {
    rationale.push('Base IRR could not be determined (no sign-change cash flow recovery).');
  }
  rationale.push(
    `Base simple payback: ${base.simplePaybackYears !== null ? `${base.simplePaybackYears} yrs` : 'not recovered'} (target <= ${maxPayback} yrs).`,
  );
  rationale.push(
    `Bear downside resilience: NPV=${bear.npv}, PI=${bear.profitabilityIndex} (${bearResilient ? 'resilient' : 'vulnerable'}).`,
  );

  return {
    name: config.name,
    horizonYears: config.horizonYears,
    discountRatePct: config.discountRatePct,
    initialInvestment: config.initialInvestment,
    bear,
    base,
    bull,
    decision,
    rationale,
  };
}

/**
 * Evaluates model.businessCase across Bear, Base, and Bull scenarios.
 */
export function evaluateBusinessCase(model: BusinessModel): BusinessCaseResult {
  return evaluateBusinessCaseConfig(model.businessCase);
}
