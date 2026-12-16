/**
 * Integrated 36-Month Financial Projection Engine.
 * Combines Pricing, Cohorts, Headcount, Fundraising, OpEx, Cash Flow, and SaaS Board Metrics.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { runCohortEngine } from './cohort-engine.js';
import { roundCents } from './financial-math.js';
import { calculateMonthlyPayroll } from './headcount-engine.js';
import { analyzeTierPricing } from './pricing-engine.js';
import type {
  BusinessModel,
  DriverOverrides,
  MonthlyFinancialRow,
  ProjectionResult,
  SaasBoardMetrics,
  ScenarioComparison,
  ScenarioName,
} from './types.js';

export interface EvaluateModelOptions {
  scenario?: ScenarioName | undefined;
  overrides?: DriverOverrides | undefined;
}

/**
 * Evaluates a BusinessModel over its configured horizon (default 36 months)
 * for a given scenario and optional live driver overrides.
 */
export function evaluateModel(
  model: BusinessModel,
  options?: EvaluateModelOptions,
): ProjectionResult {
  const scenario: ScenarioName = options?.scenario ?? 'base';
  const overrides = options?.overrides;
  const mult = model.scenarios[scenario];
  const fin = model.financials;
  const horizonMonths = Math.max(1, Math.floor(fin.horizonMonths || 36));

  const baseNewCustomers = overrides?.monthlyNewCustomers ?? fin.monthlyNewCustomers;
  const baseGrowthRate = overrides?.monthlyCustomerGrowthRatePct ?? fin.monthlyCustomerGrowthRatePct;
  const baseChurnRate = overrides?.monthlyLogoChurnRatePct ?? fin.monthlyLogoChurnRatePct;
  const baseExpansionRate = overrides?.monthlyExpansionRatePct ?? fin.monthlyExpansionRatePct;
  const baseContractionRate =
    overrides?.monthlyContractionRatePct ?? fin.monthlyContractionRatePct;
  const basePriceMult = overrides?.priceMultiplier ?? model.pricing.priceMultiplier ?? 1;
  const baseCac = overrides?.cac ?? fin.cac;
  const baseCogsPct = overrides?.cogsPctOfRevenue ?? fin.cogsPctOfRevenue;
  const baseFixedOpex = overrides?.fixedMonthlyOpex ?? fin.fixedMonthlyOpex;
  const annualBillingSharePct =
    overrides?.annualBillingSharePct ?? fin.annualBillingSharePct;

  const effectiveNewCustomers = Math.max(0, baseNewCustomers * mult.newCustomersMultiplier);
  const effectiveChurnRate = Math.max(0, baseChurnRate * mult.churnMultiplier);
  const effectiveExpansionRate = Math.max(0, baseExpansionRate * mult.expansionMultiplier);
  const effectivePriceMult = Math.max(0.01, basePriceMult * mult.priceMultiplier);
  const effectiveCac = Math.max(0, baseCac * mult.cacMultiplier);

  const tierPricing = analyzeTierPricing(model.pricing.tiers, effectivePriceMult);
  const annualShare = Math.min(Math.max(annualBillingSharePct / 100, 0), 1);
  const annualDiscount = Math.min(Math.max((fin.annualDiscountPct ?? 0) / 100, 0), 0.9);
  const effectiveArpa = roundCents(tierPricing.blendedArpa * (1 - annualShare * annualDiscount));

  const cohortOutput = runCohortEngine({
    horizonMonths,
    initialCustomers: fin.initialCustomers,
    monthlyNewCustomers: effectiveNewCustomers,
    monthlyCustomerGrowthRatePct: baseGrowthRate,
    monthlyLogoChurnRatePct: effectiveChurnRate,
    monthlyExpansionRatePct: effectiveExpansionRate,
    monthlyContractionRatePct: baseContractionRate,
    blendedArpa: effectiveArpa,
    annualBillingSharePct,
  });

  const fundraisingByMonth = new Map<number, number>();
  let founderOwnership = 1;
  let totalFundraising = 0;

  for (const round of model.fundraising) {
    if (round.month >= 1 && round.month <= horizonMonths && round.amount > 0) {
      fundraisingByMonth.set(
        round.month,
        roundCents((fundraisingByMonth.get(round.month) ?? 0) + round.amount),
      );
      totalFundraising = roundCents(totalFundraising + round.amount);
      const postMoney = round.preMoneyValuation + round.amount;
      if (postMoney > 0) {
        const dilution = round.amount / postMoney;
        founderOwnership *= Math.max(0, 1 - dilution);
      }
    }
  }
  const totalEquityDilutionPct = roundCents((1 - founderOwnership) * 100);

  const monthlyRows: MonthlyFinancialRow[] = [];
  let prevEndingCash = roundCents(fin.initialCash);
  let cashOutMonth: number | null = null;
  let cashOutRunwayExact: number | null = null;
  let breakEvenMonth: number | null = null;
  let peakHeadcount = 0;

  for (const cohort of cohortOutput.cohortRows) {
    const m = cohort.month;
    const payroll = calculateMonthlyPayroll(model.headcount, m, {
      mrr: cohort.endingMrr,
      customers: cohort.endingCustomers,
    });
    if (payroll.totalHeadcount > peakHeadcount) {
      peakHeadcount = payroll.totalHeadcount;
    }

    const revenue = cohort.recognizedRevenue;
    const variableCogs =
      revenue * (Math.max(0, baseCogsPct) / 100) +
      cohort.endingCustomers * Math.max(0, fin.variableCostPerCustomer ?? 0);
    const cogs = roundCents(variableCogs + payroll.payrollByDept.COGS);
    const grossProfit = roundCents(revenue - cogs);
    const grossMarginPct = revenue > 0 ? roundCents((grossProfit / revenue) * 100) : 0;

    const opexMult = mult.opexMultiplier;
    const rdOpex = roundCents(payroll.payrollByDept['R&D'] + (fin.rdOpexMonthly ?? 0) * opexMult);
    const smVariable = roundCents(cohort.newCustomers * effectiveCac);
    const smOpex = roundCents(
      payroll.payrollByDept['S&M'] + smVariable + (fin.smOpexMonthly ?? 0) * opexMult,
    );
    const gaOpex = roundCents(
      payroll.payrollByDept['G&A'] +
        (fin.gaOpexMonthly ?? 0) * opexMult +
        baseFixedOpex * opexMult,
    );
    const totalOpex = roundCents(rdOpex + smOpex + gaOpex);

    const ebitda = roundCents(grossProfit - totalOpex);
    const taxRate = Math.min(Math.max((fin.taxRatePct ?? 0) / 100, 0), 1);
    const taxes = ebitda > 0 ? roundCents(ebitda * taxRate) : 0;
    const netIncome = roundCents(ebitda - taxes);

    // Cash collected = recognizedRevenue + deferredRevenueDelta
    const operatingCashFlow = roundCents(netIncome + cohort.deferredRevenueDelta);
    const fundraisingInflow = fundraisingByMonth.get(m) ?? 0;
    const beginningCash = prevEndingCash;
    const netCashFlow = roundCents(operatingCashFlow + fundraisingInflow);
    const endingCash = roundCents(beginningCash + netCashFlow);

    if (cashOutMonth === null && endingCash <= 0) {
      cashOutMonth = m;
      const burn = beginningCash - endingCash;
      if (beginningCash > 0 && burn > 0) {
        cashOutRunwayExact = roundCents(m - 1 + beginningCash / burn);
      } else {
        cashOutRunwayExact = m - 1;
      }
    }

    if (breakEvenMonth === null && ebitda >= 0 && revenue > 0) {
      breakEvenMonth = m;
    }

    monthlyRows.push({
      month: m,
      customers: cohort.endingCustomers,
      newCustomers: cohort.newCustomers,
      churnedCustomers: cohort.churnedCustomers,
      mrr: cohort.endingMrr,
      arr: cohort.endingArr,
      revenue,
      cashCollected: cohort.cashCollected,
      deferredRevenueDelta: cohort.deferredRevenueDelta,
      endingDeferredRevenue: cohort.endingDeferredRevenue,
      cogs,
      grossProfit,
      grossMarginPct,
      rdOpex,
      smOpex,
      gaOpex,
      totalOpex,
      payrollCost: payroll.totalPayroll,
      payrollByDept: payroll.payrollByDept,
      headcount: payroll.totalHeadcount,
      headcountByDept: payroll.headcountByDept,
      ebitda,
      taxes,
      netIncome,
      operatingCashFlow,
      fundraisingInflow,
      beginningCash,
      netCashFlow,
      endingCash,
    });

    prevEndingCash = endingCash;
  }

  const lastRow = monthlyRows[monthlyRows.length - 1];
  const lastCohort = cohortOutput.cohortRows[cohortOutput.cohortRows.length - 1];

  const endingMrr = lastRow?.mrr ?? 0;
  const endingArr = roundCents(endingMrr * 12);
  const endingCustomers = lastRow?.customers ?? 0;
  const blendedArpa = endingCustomers > 0 ? roundCents(endingMrr / endingCustomers) : effectiveArpa;
  const grossMarginPct = lastRow?.grossMarginPct ?? 0;
  const gmRatio = Math.max(0, grossMarginPct / 100);
  const monthlyChurnRatio = effectiveChurnRate / 100;

  // Cap LTV at 120 months when churn == 0 to avoid non-finite JSON values
  const ltv =
    monthlyChurnRatio > 0
      ? roundCents((blendedArpa * gmRatio) / monthlyChurnRatio)
      : roundCents(blendedArpa * gmRatio * 120);
  const ltvToCac = effectiveCac > 0 ? roundCents(ltv / effectiveCac) : 0;
  const monthlyGrossProfitPerCustomer = blendedArpa * gmRatio;
  const cacPaybackMonths =
    monthlyGrossProfitPerCustomer > 0
      ? roundCents(effectiveCac / monthlyGrossProfitPerCustomer)
      : 0;

  // YoY ARR Growth + Ending EBITDA Margin => Rule of 40
  let yoyArrGrowthPct = 0;
  if (monthlyRows.length > 12) {
    const yearAgoRow = monthlyRows[monthlyRows.length - 13];
    if (yearAgoRow && yearAgoRow.arr > 0) {
      yoyArrGrowthPct = ((endingArr - yearAgoRow.arr) / yearAgoRow.arr) * 100;
    }
  } else if (monthlyRows.length > 1) {
    const firstRow = monthlyRows[0];
    if (firstRow && firstRow.arr > 0) {
      yoyArrGrowthPct =
        (Math.pow(endingArr / firstRow.arr, 12 / (monthlyRows.length - 1)) - 1) * 100;
    }
  }
  const endingEbitdaMarginPct =
    lastRow && lastRow.revenue > 0 ? (lastRow.ebitda / lastRow.revenue) * 100 : 0;
  const ruleOf40 = roundCents(yoyArrGrowthPct + endingEbitdaMarginPct);

  // Trailing 12-month Burn Multiple = Net Burn / Net New ARR
  const trailingStartIdx = Math.max(0, monthlyRows.length - 12);
  let trailingOpCashFlow = 0;
  for (let i = trailingStartIdx; i < monthlyRows.length; i += 1) {
    trailingOpCashFlow += monthlyRows[i]?.operatingCashFlow ?? 0;
  }
  const trailingNetBurn = Math.max(0, -trailingOpCashFlow);
  const baseArrIdx = Math.max(0, trailingStartIdx - 1);
  const startArrForPeriod =
    trailingStartIdx === 0
      ? roundCents(fin.initialCustomers * effectiveArpa * 12)
      : (monthlyRows[baseArrIdx]?.arr ?? 0);
  const netNewArr = endingArr - startArrForPeriod;
  const burnMultiple =
    trailingNetBurn <= 0 ? 0 : netNewArr > 0 ? roundCents(trailingNetBurn / netNewArr) : 99;

  // Magic Number = (Ending MRR - MRR 3 months ago) * 12 / trailing 3M S&M spend
  let magicNumber = 0;
  if (monthlyRows.length >= 4) {
    const qEndIdx = monthlyRows.length - 1;
    const qPrevIdx = monthlyRows.length - 4;
    const qDeltaMrr = (monthlyRows[qEndIdx]?.mrr ?? 0) - (monthlyRows[qPrevIdx]?.mrr ?? 0);
    const smSpendStart = Math.max(0, qPrevIdx - 2);
    let smSpend = 0;
    for (let i = smSpendStart; i <= qPrevIdx; i += 1) {
      smSpend += monthlyRows[i]?.smOpex ?? 0;
    }
    if (smSpend > 0) {
      magicNumber = roundCents((qDeltaMrr * 12) / smSpend);
    }
  }

  const netBurnMonthly =
    lastRow && lastRow.operatingCashFlow < 0 ? roundCents(-lastRow.operatingCashFlow) : 0;

  let runwayMonths: number | null = null;
  if (cashOutRunwayExact !== null) {
    runwayMonths = cashOutRunwayExact;
  } else if (netBurnMonthly > 0) {
    runwayMonths = roundCents(horizonMonths + prevEndingCash / netBurnMonthly);
  }

  const metrics: SaasBoardMetrics = {
    endingArr,
    endingMrr,
    endingCustomers,
    blendedArpa,
    grossMarginPct,
    ltv,
    cac: roundCents(effectiveCac),
    ltvToCac,
    cacPaybackMonths,
    nrrPct: lastCohort?.annualizedNrrPct ?? 100,
    grrPct: lastCohort?.annualizedGrrPct ?? 100,
    ruleOf40,
    burnMultiple,
    magicNumber,
    totalEquityDilutionPct,
    netBurnMonthly,
  };

  return {
    modelId: model.metadata.id,
    scenario,
    horizonMonths,
    monthlyRows,
    cohortRows: cohortOutput.cohortRows,
    retentionMatrix: cohortOutput.retentionMatrix,
    metrics,
    cashOutMonth,
    runwayMonths,
    breakEvenMonth,
    totalRevenue: cohortOutput.totalRecognizedRevenue,
    totalCashCollected: cohortOutput.totalCashCollected,
    totalFundraising,
    peakHeadcount,
    endingCash: prevEndingCash,
    endingDeferredRevenue: cohortOutput.endingDeferredRevenue,
  };
}

/**
 * Evaluates Bear, Base, and Bull scenarios side by side.
 */
export function compareScenarios(model: BusinessModel): ScenarioComparison {
  return {
    bear: evaluateModel(model, { scenario: 'bear' }),
    base: evaluateModel(model, { scenario: 'base' }),
    bull: evaluateModel(model, { scenario: 'bull' }),
  };
}
