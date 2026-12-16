/**
 * Integrated 36-Month Financial Projection Engine.
 * Combines Pricing, Cohorts, Headcount, Fundraising/CapTable, OpEx, Cash Flow, and SaaS Board Metrics.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { evaluateCapTable } from './cap-table-engine.js';
import { runCohortEngine } from './cohort-engine.js';
import { roundCents } from './financial-math.js';
import { calculateMonthlyPayroll } from './headcount-engine.js';
import { analyzeTierPricing } from './pricing-engine.js';
import {
  DebtScheduleTracker,
  NolTaxTracker,
  PpeDepreciationTracker,
  WorkingCapitalTracker,
} from './three-statement-schedules.js';
import type {
  BusinessModel,
  CohortRetentionRow,
  CohortRow,
  CorporateCreditMetrics,
  DriverOverrides,
  MonthlyActual,
  MonthlyBalanceSheetRow,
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
 * Returns a pure clone of `model` with any live `DriverOverrides` applied across
 * financials, pricing, and business case parameters.
 */
export function applyDriverOverrides(
  model: BusinessModel,
  overrides?: DriverOverrides,
): BusinessModel {
  if (!overrides) {
    return model;
  }
  return {
    ...model,
    financials: {
      ...model.financials,
      initialCash: overrides.initialCash ?? model.financials.initialCash,
      monthlyNewCustomers: overrides.monthlyNewCustomers ?? model.financials.monthlyNewCustomers,
      monthlyCustomerGrowthRatePct:
        overrides.monthlyCustomerGrowthRatePct ?? model.financials.monthlyCustomerGrowthRatePct,
      monthlyLogoChurnRatePct:
        overrides.monthlyLogoChurnRatePct ?? model.financials.monthlyLogoChurnRatePct,
      monthlyExpansionRatePct:
        overrides.monthlyExpansionRatePct ?? model.financials.monthlyExpansionRatePct,
      monthlyContractionRatePct:
        overrides.monthlyContractionRatePct ?? model.financials.monthlyContractionRatePct,
      cac: overrides.cac ?? model.financials.cac,
      cogsPctOfRevenue: overrides.cogsPctOfRevenue ?? model.financials.cogsPctOfRevenue,
      fixedMonthlyOpex: overrides.fixedMonthlyOpex ?? model.financials.fixedMonthlyOpex,
      annualBillingSharePct:
        overrides.annualBillingSharePct ?? model.financials.annualBillingSharePct,
      waccPct: overrides.discountRatePct ?? model.financials.waccPct,
    },
    pricing: {
      ...model.pricing,
      priceMultiplier: overrides.priceMultiplier ?? model.pricing.priceMultiplier,
    },
    businessCase: {
      ...model.businessCase,
      discountRatePct: overrides.discountRatePct ?? model.businessCase.discountRatePct,
    },
  };
}

function allocateActualOpex(
  totalOpex: number,
  plannedRd: number,
  plannedSm: number,
  plannedGa: number,
): { rdOpex: number; smOpex: number; gaOpex: number } {
  const plannedSum = plannedRd + plannedSm + plannedGa;
  if (plannedSum <= 0) {
    return { rdOpex: 0, smOpex: 0, gaOpex: roundCents(totalOpex) };
  }
  const rdOpex = roundCents(totalOpex * (plannedRd / plannedSum));
  const smOpex = roundCents(totalOpex * (plannedSm / plannedSum));
  const gaOpex = roundCents(totalOpex - rdOpex - smOpex);
  return { rdOpex, smOpex, gaOpex };
}

/**
 * Evaluates a BusinessModel over its configured horizon (default 36 months)
 * for a given scenario and optional live driver overrides.
 */
export function evaluateModel(
  model: BusinessModel,
  options?: EvaluateModelOptions,
): ProjectionResult {
  const effectiveModel = applyDriverOverrides(model, options?.overrides);
  const scenario: ScenarioName = options?.scenario ?? 'base';
  const mult = effectiveModel.scenarios[scenario];
  const fin = effectiveModel.financials;
  const horizonMonths = Math.max(1, Math.floor(fin.horizonMonths || 36));

  const baseGrowthRate = fin.monthlyCustomerGrowthRatePct;
  const baseContractionRate = fin.monthlyContractionRatePct;
  const basePriceMult = effectiveModel.pricing.priceMultiplier ?? 1;
  const baseCogsPct = fin.cogsPctOfRevenue;
  const baseFixedOpex = fin.fixedMonthlyOpex;
  const annualBillingSharePct = fin.annualBillingSharePct;

  const effectiveNewCustomers = Math.max(0, fin.monthlyNewCustomers * mult.newCustomersMultiplier);
  const effectiveChurnRate = Math.max(0, fin.monthlyLogoChurnRatePct * mult.churnMultiplier);
  const effectiveExpansionRate = Math.max(0, fin.monthlyExpansionRatePct * mult.expansionMultiplier);
  const effectivePriceMult = Math.max(0.01, basePriceMult * mult.priceMultiplier);
  const effectiveCac = Math.max(0, fin.cac * mult.cacMultiplier);

  const tierPricing = analyzeTierPricing(effectiveModel.pricing.tiers, effectivePriceMult);
  const annualShare = Math.min(Math.max(annualBillingSharePct / 100, 0), 1);
  const annualDiscount = Math.min(Math.max((fin.annualDiscountPct ?? 0) / 100, 0), 0.9);
  const hasExplicitAnnualEq = effectiveModel.pricing.tiers.some(
    (t) => t.annualMonthlyEquivalent !== undefined,
  );
  const effectiveArpa =
    tierPricing.tierBreakdown.length > 0 && hasExplicitAnnualEq
      ? roundCents(
          tierPricing.blendedArpa * (1 - annualShare) +
            tierPricing.blendedAnnualMonthlyEquivArpa * annualShare,
        )
      : roundCents(tierPricing.blendedArpa * (1 - annualShare * annualDiscount));

  const fundraisingByMonth = new Map<number, number>();
  let totalFundraising = 0;

  for (const round of effectiveModel.fundraising) {
    if (round.month >= 1 && round.month <= horizonMonths && round.amount > 0) {
      fundraisingByMonth.set(
        round.month,
        roundCents((fundraisingByMonth.get(round.month) ?? 0) + round.amount),
      );
      totalFundraising = roundCents(totalFundraising + round.amount);
    }
  }

  const capTable = evaluateCapTable(effectiveModel);
  const totalEquityDilutionPct = capTable.totalFounderDilutionPct;

  // Rolling Reforecast: identify contiguous actuals 1..K when blendActuals === true
  const actualByMonth = new Map<number, MonthlyActual>();
  if (
    options?.overrides?.blendActuals === true &&
    effectiveModel.actuals &&
    effectiveModel.actuals.length > 0
  ) {
    const sortedActuals = [...effectiveModel.actuals].sort((a, b) => a.month - b.month);
    for (const act of sortedActuals) {
      if (!actualByMonth.has(act.month)) {
        actualByMonth.set(act.month, act);
      }
    }
  }
  let actualsBlendedMonths = 0;
  while (actualsBlendedMonths < horizonMonths && actualByMonth.has(actualsBlendedMonths + 1)) {
    actualsBlendedMonths += 1;
  }

  const monthlyRows: MonthlyFinancialRow[] = [];
  const cohortRows: CohortRow[] = [];
  let prevEndingCash = roundCents(fin.initialCash);
  let prevCustomers = Math.max(0, fin.initialCustomers);
  let prevMrr = roundCents(prevCustomers * effectiveArpa);
  let cashOutMonth: number | null = null;
  let cashOutRunwayExact: number | null = null;
  let breakEvenMonth: number | null = null;
  let peakHeadcount = 0;
  let totalRevenue = 0;
  let totalCashCollected = 0;
  let endingDeferredRevenue = 0;

  const taxRate = Math.min(Math.max((fin.taxRatePct ?? 0) / 100, 0), 1);
  const opexMult = mult.opexMultiplier;

  const wcTracker = new WorkingCapitalTracker(effectiveModel.workingCapital);
  const ppeTracker = new PpeDepreciationTracker(effectiveModel.capex);
  const debtTracker = new DebtScheduleTracker(effectiveModel.debtFacilities);
  const hasTaxConfig = effectiveModel.taxConfig !== undefined;
  const nolTracker = hasTaxConfig ? new NolTaxTracker(effectiveModel.taxConfig, taxRate) : null;
  const cashInterestRatePct = Math.max(0, effectiveModel.taxConfig?.cashInterestRatePct ?? 0);

  // Opening Balance Sheet (t = 0)
  const openingDta = nolTracker ? nolTracker.openingDta : 0;
  const openingAssets = roundCents(
    prevEndingCash +
      wcTracker.openingAr +
      wcTracker.openingInventory +
      openingDta +
      ppeTracker.openingNetPpe,
  );
  const openingLiabilities = roundCents(wcTracker.openingAp + debtTracker.openingTotalDebt);
  let retainedEarnings = roundCents(effectiveModel.openingRetainedEarnings ?? 0);
  let paidInCapital = roundCents(openingAssets - openingLiabilities - retainedEarnings);
  const openingTotalEquity = roundCents(paidInCapital + retainedEarnings);
  const openingInvestedCapital = roundCents(
    debtTracker.openingTotalDebt + openingTotalEquity - prevEndingCash,
  );

  // Phase 1: Actuals Months 1..K (if blendActuals === true and contiguous actuals exist)
  for (let m = 1; m <= actualsBlendedMonths; m += 1) {
    const act = actualByMonth.get(m)!;
    const customers = roundCents(act.endingCustomers);
    const newCustomers = roundCents(act.newCustomers);
    const churnedCustomers = roundCents(act.churnedCustomers);
    const mrr = roundCents(act.mrr);
    const arr = roundCents(mrr * 12);
    const revenue = roundCents(act.revenue);
    const cogs = roundCents(act.cogs);
    const grossProfit = roundCents(revenue - cogs);
    const grossMarginPct = revenue > 0 ? roundCents((grossProfit / revenue) * 100) : 0;
    const totalOpex = roundCents(act.opex);

    const payroll = calculateMonthlyPayroll(effectiveModel.headcount, m, { mrr, customers });
    if (payroll.totalHeadcount > peakHeadcount) {
      peakHeadcount = payroll.totalHeadcount;
    }

    const plannedRd = payroll.payrollByDept['R&D'] + (fin.rdOpexMonthly ?? 0) * opexMult;
    const plannedSm =
      payroll.payrollByDept['S&M'] +
      newCustomers * effectiveCac +
      (fin.smOpexMonthly ?? 0) * opexMult;
    const plannedGa =
      payroll.payrollByDept['G&A'] +
      (fin.gaOpexMonthly ?? 0) * opexMult +
      baseFixedOpex * opexMult;
    const { rdOpex, smOpex, gaOpex } = allocateActualOpex(
      totalOpex,
      plannedRd,
      plannedSm,
      plannedGa,
    );

    const wc = wcTracker.step(revenue, cogs);
    const ppe = ppeTracker.step(m, revenue);
    const debtPre = debtTracker.stepNonRevolver(m);
    const debtSplit = debtTracker.getDebtSplit(m);

    const ebitda = roundCents(grossProfit - totalOpex);
    const ebitdaMarginPct = revenue > 0 ? roundCents((ebitda / revenue) * 100) : 0;
    const depreciation = ppe.depreciation;
    const ebit = roundCents(ebitda - depreciation);
    const interestExpense = debtPre.interestExpense;
    const beginningCash = prevEndingCash;
    const interestIncome =
      cashInterestRatePct > 0 && beginningCash > 0
        ? roundCents(beginningCash * (cashInterestRatePct / 100 / 12))
        : 0;
    const ebt = roundCents(ebit - interestExpense + interestIncome);

    let currentTax = 0;
    let deferredTaxBenefit = 0;
    let nolGenerated = 0;
    let nolUtilized = 0;
    let nolExpired = 0;
    let nolEndingBalance = 0;
    let endingDta = 0;

    if (nolTracker) {
      const taxStep = nolTracker.step(m, ebt);
      currentTax = taxStep.currentTax;
      deferredTaxBenefit = taxStep.deferredTaxBenefit;
      nolGenerated = taxStep.nolGenerated;
      nolUtilized = taxStep.nolUtilized;
      nolExpired = taxStep.nolExpired;
      nolEndingBalance = taxStep.nolEndingBalance;
      endingDta = taxStep.endingDta;
    } else {
      currentTax = ebt > 0 ? roundCents(ebt * taxRate) : 0;
    }

    const taxes = roundCents(currentTax - deferredTaxBenefit);
    const netIncome = roundCents(ebt - currentTax + deferredTaxBenefit);

    const fundraisingInflow = fundraisingByMonth.get(m) ?? 0;
    const debtDraw = debtPre.nonRevolverDraw;
    const debtPrincipalRepayment = debtPre.nonRevolverRepayment;
    const investingCashFlow = roundCents(-ppe.capex);
    const financingCashFlow = roundCents(fundraisingInflow + debtDraw - debtPrincipalRepayment);
    const endingCash = roundCents(act.endingCash);
    const netCashFlow = roundCents(endingCash - beginningCash);
    const operatingCashFlow = roundCents(netCashFlow - investingCashFlow - financingCashFlow);

    paidInCapital = roundCents(paidInCapital + fundraisingInflow);
    const totalCurrentAssets = roundCents(
      endingCash + wc.accountsReceivable + wc.inventory + endingDta,
    );
    const totalAssets = roundCents(totalCurrentAssets + ppe.endingNetPpe);
    const totalCurrentLiabilities = roundCents(wc.accountsPayable + debtSplit.shortTermDebt);
    const totalLiabilities = roundCents(totalCurrentLiabilities + debtSplit.longTermDebt);
    // In blended actuals months, endingCash is authoritative; reconcile Retained Earnings to implied book equity
    retainedEarnings = roundCents(totalAssets - totalLiabilities - paidInCapital);
    const totalEquity = roundCents(paidInCapital + retainedEarnings);
    const totalLiabilitiesAndEquity = roundCents(totalLiabilities + totalEquity);
    const balanceCheck = roundCents(totalAssets - totalLiabilitiesAndEquity);

    const balanceSheet: MonthlyBalanceSheetRow = {
      cash: endingCash,
      accountsReceivable: wc.accountsReceivable,
      inventory: wc.inventory,
      deferredTaxAsset: endingDta,
      totalCurrentAssets,
      netPpe: ppe.endingNetPpe,
      totalAssets,
      accountsPayable: wc.accountsPayable,
      deferredRevenue: 0,
      shortTermDebt: debtSplit.shortTermDebt,
      totalCurrentLiabilities,
      longTermDebt: debtSplit.longTermDebt,
      totalDebt: debtSplit.totalDebt,
      totalLiabilities,
      paidInCapital,
      retainedEarnings,
      totalEquity,
      totalLiabilitiesAndEquity,
      balanceCheck,
    };

    const fcff = roundCents(
      ebit - Math.max(0, ebit) * taxRate + depreciation - ppe.capex - wc.deltaNwc,
    );
    const fcfe = roundCents(
      operatingCashFlow + investingCashFlow + debtDraw - debtPrincipalRepayment,
    );

    if (cashOutMonth === null && (endingCash < 0 || (endingCash === 0 && (beginningCash > 0 || operatingCashFlow < 0)))) {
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

    const beginningCustomers = prevCustomers;
    const beginningMrr = prevMrr;
    const newMrr = roundCents(newCustomers * effectiveArpa);
    const netDeltaMrr = roundCents(mrr - beginningMrr - newMrr);
    const expansionMrr = netDeltaMrr > 0 ? netDeltaMrr : 0;
    const churnedMrr = netDeltaMrr < 0 ? roundCents(-netDeltaMrr) : 0;
    const grrPct =
      beginningMrr > 0
        ? roundCents(Math.min(100, Math.max(0, ((beginningMrr - churnedMrr) / beginningMrr) * 100)))
        : 100;
    const nrrPct =
      beginningMrr > 0
        ? roundCents(Math.max(0, ((beginningMrr + expansionMrr - churnedMrr) / beginningMrr) * 100))
        : 100;

    cohortRows.push({
      month: m,
      beginningCustomers,
      newCustomers,
      churnedCustomers,
      endingCustomers: customers,
      beginningMrr,
      newMrr,
      expansionMrr,
      contractionMrr: 0,
      churnedMrr,
      endingMrr: mrr,
      endingArr: arr,
      grrPct,
      nrrPct,
      annualizedGrrPct: roundCents(Math.min(100, Math.max(0, Math.pow(grrPct / 100, 12) * 100))),
      annualizedNrrPct: roundCents(Math.pow(Math.max(0, nrrPct / 100), 12) * 100),
      cashCollected: revenue,
      recognizedRevenue: revenue,
      deferredRevenueDelta: 0,
      endingDeferredRevenue: 0,
    });

    monthlyRows.push({
      month: m,
      customers,
      newCustomers,
      churnedCustomers,
      mrr,
      arr,
      revenue,
      cashCollected: revenue,
      deferredRevenueDelta: 0,
      endingDeferredRevenue: 0,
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
      depreciation,
      ebit,
      interestExpense,
      interestIncome,
      ebitdaMarginPct,
      ebt,
      currentTax,
      deferredTaxBenefit,
      nolGenerated,
      nolUtilized,
      nolExpired,
      nolEndingBalance,
      taxes,
      netIncome,
      capex: ppe.capex,
      maintenanceCapex: ppe.maintenanceCapex,
      growthCapex: ppe.growthCapex,
      workingCapitalDelta: wc.deltaNwc,
      operatingCashFlow,
      investingCashFlow,
      fundraisingInflow,
      debtDraw,
      debtPrincipalRepayment,
      financingCashFlow,
      beginningCash,
      netCashFlow,
      endingCash,
      fcff,
      fcfe,
      balanceSheet,
    });

    totalRevenue = roundCents(totalRevenue + revenue);
    totalCashCollected = roundCents(totalCashCollected + revenue);
    prevEndingCash = endingCash;
    prevCustomers = customers;
    prevMrr = mrr;
  }

  // Phase 2: Projected Months K+1..horizonMonths
  let retentionMatrix: CohortRetentionRow[] = [];
  const remainingMonths = horizonMonths - actualsBlendedMonths;

  if (remainingMonths > 0) {
    const kActual =
      actualsBlendedMonths > 0 ? actualByMonth.get(actualsBlendedMonths) : undefined;
    const cohortOutput = runCohortEngine({
      horizonMonths: remainingMonths,
      initialCustomers: kActual ? kActual.endingCustomers : fin.initialCustomers,
      initialMrr: kActual ? kActual.mrr : undefined,
      startMonthOffset: actualsBlendedMonths,
      monthlyNewCustomers: effectiveNewCustomers,
      monthlyCustomerGrowthRatePct: baseGrowthRate,
      monthlyLogoChurnRatePct: effectiveChurnRate,
      monthlyExpansionRatePct: effectiveExpansionRate,
      monthlyContractionRatePct: baseContractionRate,
      blendedArpa: effectiveArpa,
      annualBillingSharePct,
    });

    retentionMatrix = cohortOutput.retentionMatrix;
    totalRevenue = roundCents(totalRevenue + cohortOutput.totalRecognizedRevenue);
    totalCashCollected = roundCents(totalCashCollected + cohortOutput.totalCashCollected);
    endingDeferredRevenue = cohortOutput.endingDeferredRevenue;

    for (const cohort of cohortOutput.cohortRows) {
      cohortRows.push(cohort);
      const m = cohort.month;
      const payroll = calculateMonthlyPayroll(effectiveModel.headcount, m, {
        mrr: cohort.endingMrr,
        customers: cohort.endingCustomers,
      });
      if (payroll.totalHeadcount > peakHeadcount) {
        peakHeadcount = payroll.totalHeadcount;
      }

      const revenue = cohort.recognizedRevenue;
      const variableCogs =
        revenue * (Math.max(0, baseCogsPct) / 100) +
        cohort.endingCustomers *
          (Math.max(0, fin.variableCostPerCustomer ?? 0) + tierPricing.blendedCogsPerCustomer);
      const cogs = roundCents(variableCogs + payroll.payrollByDept.COGS);
      const grossProfit = roundCents(revenue - cogs);
      const grossMarginPct = revenue > 0 ? roundCents((grossProfit / revenue) * 100) : 0;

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

      const wc = wcTracker.step(revenue, cogs);
      const ppe = ppeTracker.step(m, revenue);
      const debtPre = debtTracker.stepNonRevolver(m);

      const ebitda = roundCents(grossProfit - totalOpex);
      const ebitdaMarginPct = revenue > 0 ? roundCents((ebitda / revenue) * 100) : 0;
      const depreciation = ppe.depreciation;
      const ebit = roundCents(ebitda - depreciation);
      const interestExpense = debtPre.interestExpense;
      const beginningCash = prevEndingCash;
      const interestIncome =
        cashInterestRatePct > 0 && beginningCash > 0
          ? roundCents(beginningCash * (cashInterestRatePct / 100 / 12))
          : 0;
      const ebt = roundCents(ebit - interestExpense + interestIncome);

      let currentTax = 0;
      let deferredTaxBenefit = 0;
      let nolGenerated = 0;
      let nolUtilized = 0;
      let nolExpired = 0;
      let nolEndingBalance = 0;
      let endingDta = 0;
      let deltaDta = 0;

      if (nolTracker) {
        const taxStep = nolTracker.step(m, ebt);
        currentTax = taxStep.currentTax;
        deferredTaxBenefit = taxStep.deferredTaxBenefit;
        nolGenerated = taxStep.nolGenerated;
        nolUtilized = taxStep.nolUtilized;
        nolExpired = taxStep.nolExpired;
        nolEndingBalance = taxStep.nolEndingBalance;
        endingDta = taxStep.endingDta;
        deltaDta = taxStep.deltaDta;
      } else {
        currentTax = ebt > 0 ? roundCents(ebt * taxRate) : 0;
      }

      const taxes = roundCents(currentTax - deferredTaxBenefit);
      const netIncome = roundCents(ebt - currentTax + deferredTaxBenefit);

      const operatingCashFlow = roundCents(
        netIncome +
          depreciation +
          cohort.deferredRevenueDelta -
          wc.deltaAr -
          wc.deltaInv -
          deltaDta +
          wc.deltaAp,
      );
      const investingCashFlow = roundCents(-ppe.capex);
      const fundraisingInflow = fundraisingByMonth.get(m) ?? 0;
      const preRevolverEndingCash = roundCents(
        beginningCash +
          operatingCashFlow +
          investingCashFlow +
          fundraisingInflow +
          debtPre.nonRevolverDraw -
          debtPre.nonRevolverRepayment,
      );
      const revStep = debtTracker.stepRevolver(preRevolverEndingCash, m);

      const debtDraw = roundCents(debtPre.nonRevolverDraw + revStep.revolverDraw);
      const debtPrincipalRepayment = roundCents(
        debtPre.nonRevolverRepayment + revStep.revolverRepayment,
      );
      const financingCashFlow = roundCents(fundraisingInflow + debtDraw - debtPrincipalRepayment);
      const netCashFlow = roundCents(operatingCashFlow + investingCashFlow + financingCashFlow);
      const endingCash = roundCents(beginningCash + netCashFlow);

      paidInCapital = roundCents(paidInCapital + fundraisingInflow);
      retainedEarnings = roundCents(retainedEarnings + netIncome);

      const totalCurrentAssets = roundCents(
        endingCash + wc.accountsReceivable + wc.inventory + endingDta,
      );
      const totalAssets = roundCents(totalCurrentAssets + ppe.endingNetPpe);
      const totalCurrentLiabilities = roundCents(
        wc.accountsPayable + cohort.endingDeferredRevenue + revStep.shortTermDebt,
      );
      const totalLiabilities = roundCents(totalCurrentLiabilities + revStep.longTermDebt);
      const totalEquity = roundCents(paidInCapital + retainedEarnings);
      const totalLiabilitiesAndEquity = roundCents(totalLiabilities + totalEquity);
      const balanceCheck = roundCents(totalAssets - totalLiabilitiesAndEquity);

      const balanceSheet: MonthlyBalanceSheetRow = {
        cash: endingCash,
        accountsReceivable: wc.accountsReceivable,
        inventory: wc.inventory,
        deferredTaxAsset: endingDta,
        totalCurrentAssets,
        netPpe: ppe.endingNetPpe,
        totalAssets,
        accountsPayable: wc.accountsPayable,
        deferredRevenue: cohort.endingDeferredRevenue,
        shortTermDebt: revStep.shortTermDebt,
        totalCurrentLiabilities,
        longTermDebt: revStep.longTermDebt,
        totalDebt: revStep.totalDebt,
        totalLiabilities,
        paidInCapital,
        retainedEarnings,
        totalEquity,
        totalLiabilitiesAndEquity,
        balanceCheck,
      };

      const fcff = roundCents(
        ebit -
          Math.max(0, ebit) * taxRate +
          depreciation -
          ppe.capex -
          wc.deltaNwc +
          cohort.deferredRevenueDelta,
      );
      const fcfe = roundCents(
        netIncome +
          depreciation -
          ppe.capex -
          wc.deltaNwc +
          cohort.deferredRevenueDelta -
          deltaDta +
          debtDraw -
          debtPrincipalRepayment,
      );

      if (cashOutMonth === null && (endingCash < 0 || (endingCash === 0 && (beginningCash > 0 || operatingCashFlow < 0)))) {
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
        depreciation,
        ebit,
        interestExpense,
        interestIncome,
        ebitdaMarginPct,
        ebt,
        currentTax,
        deferredTaxBenefit,
        nolGenerated,
        nolUtilized,
        nolExpired,
        nolEndingBalance,
        taxes,
        netIncome,
        capex: ppe.capex,
        maintenanceCapex: ppe.maintenanceCapex,
        growthCapex: ppe.growthCapex,
        workingCapitalDelta: wc.deltaNwc,
        operatingCashFlow,
        investingCashFlow,
        fundraisingInflow,
        debtDraw,
        debtPrincipalRepayment,
        financingCashFlow,
        beginningCash,
        netCashFlow,
        endingCash,
        fcff,
        fcfe,
        balanceSheet,
      });

      prevEndingCash = endingCash;
    }
  }

  const lastRow = monthlyRows[monthlyRows.length - 1];
  const lastCohort = cohortRows[cohortRows.length - 1];

  const endingMrr = lastRow?.mrr ?? 0;
  const endingArr = roundCents(endingMrr * 12);
  const endingCustomers = lastRow?.customers ?? 0;
  const blendedArpa = endingCustomers > 0 ? roundCents(endingMrr / endingCustomers) : effectiveArpa;
  const grossMarginPct = lastRow?.grossMarginPct ?? 0;
  const gmRatio = Math.max(0, grossMarginPct / 100);
  const monthlyChurnRatio = effectiveChurnRate / 100;

  // Trailing 3-month Fully Loaded CAC (S&M payroll + marketing opex + paid acquisition spend) / New Customers
  const cacWindow = Math.min(3, monthlyRows.length);
  let trailingSmSpend = 0;
  let trailingNewCust = 0;
  for (let i = monthlyRows.length - cacWindow; i < monthlyRows.length; i += 1) {
    trailingSmSpend += monthlyRows[i]?.smOpex ?? 0;
    trailingNewCust += monthlyRows[i]?.newCustomers ?? 0;
  }
  const fullyLoadedCac =
    trailingNewCust > 0
      ? roundCents(trailingSmSpend / trailingNewCust)
      : roundCents(effectiveCac);

  // Cap LTV at 120 months when churn == 0 to avoid non-finite JSON values
  const ltv =
    monthlyChurnRatio > 0
      ? roundCents((blendedArpa * gmRatio) / monthlyChurnRatio)
      : roundCents(blendedArpa * gmRatio * 120);
  const ltvToCac = fullyLoadedCac > 0 ? roundCents(ltv / fullyLoadedCac) : 0;
  const monthlyGrossProfitPerCustomer = blendedArpa * gmRatio;
  const cacPaybackMonths =
    monthlyGrossProfitPerCustomer > 0
      ? roundCents(fullyLoadedCac / monthlyGrossProfitPerCustomer)
      : 0;

  // YoY ARR Growth + Trailing 12-Month (LTM) EBITDA Margin => Rule of 40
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

  // Trailing 12-month Operating Cash Flow, LTM EBITDA Margin & Burn Multiple
  const trailingWindowLen = Math.min(12, monthlyRows.length);
  const trailingStartIdx = Math.max(0, monthlyRows.length - trailingWindowLen);
  let trailingOpCashFlow = 0;
  let trailingLtmRevenue = 0;
  let trailingLtmEbitda = 0;
  for (let i = trailingStartIdx; i < monthlyRows.length; i += 1) {
    const row = monthlyRows[i];
    if (!row) continue;
    trailingOpCashFlow += row.operatingCashFlow;
    trailingLtmRevenue += row.revenue;
    trailingLtmEbitda += row.ebitda;
  }
  const ltmEbitdaMarginPct =
    trailingLtmRevenue > 0 ? (trailingLtmEbitda / trailingLtmRevenue) * 100 : 0;
  const ruleOf40 = roundCents(yoyArrGrowthPct + ltmEbitdaMarginPct);

  const trailingNetBurn = Math.max(0, -trailingOpCashFlow);
  const baseArrIdx = Math.max(0, trailingStartIdx - 1);
  const startArrForPeriod =
    trailingStartIdx === 0
      ? roundCents(fin.initialCustomers * effectiveArpa * 12)
      : (monthlyRows[baseArrIdx]?.arr ?? 0);
  const netNewArr = endingArr - startArrForPeriod;
  const burnMultiple =
    trailingNetBurn <= 0 ? 0 : netNewArr > 0 ? roundCents(trailingNetBurn / netNewArr) : 99;

  // Scale VP Magic Number = (Ending MRR - MRR 3 months ago) * 12 / full prior quarter S&M spend (M[n-5]..M[n-3])
  let magicNumber = 0;
  if (monthlyRows.length >= 6) {
    const qEndIdx = monthlyRows.length - 1;
    const qPrevIdx = monthlyRows.length - 4;
    const qDeltaMrr = (monthlyRows[qEndIdx]?.mrr ?? 0) - (monthlyRows[qPrevIdx]?.mrr ?? 0);
    const smSpendStart = qPrevIdx - 2;
    let smSpend = 0;
    for (let i = smSpendStart; i <= qPrevIdx; i += 1) {
      smSpend += monthlyRows[i]?.smOpex ?? 0;
    }
    if (smSpend > 0) {
      magicNumber = roundCents((qDeltaMrr * 12) / smSpend);
    }
  } else if (monthlyRows.length >= 4) {
    const qEndIdx = monthlyRows.length - 1;
    const qPrevIdx = monthlyRows.length - 4;
    const qDeltaMrr = (monthlyRows[qEndIdx]?.mrr ?? 0) - (monthlyRows[qPrevIdx]?.mrr ?? 0);
    const monthsCovered = qPrevIdx + 1;
    let smSpend = 0;
    for (let i = 0; i <= qPrevIdx; i += 1) {
      smSpend += monthlyRows[i]?.smOpex ?? 0;
    }
    const annualizedSmFactor = 3 / monthsCovered;
    if (smSpend > 0) {
      magicNumber = roundCents((qDeltaMrr * 12) / (smSpend * annualizedSmFactor));
    }
  }

  // Bug #1 Fix: Smooth netBurnMonthly across trailing 12M operating cash flows to eliminate annual-renewal spikes
  const avgTrailingOcf = trailingWindowLen > 0 ? trailingOpCashFlow / trailingWindowLen : 0;
  const trailingMonthlyBurn = avgTrailingOcf < 0 ? roundCents(-avgTrailingOcf) : 0;
  const netBurnMonthly = trailingMonthlyBurn;

  let runwayMonths: number | null = null;
  if (cashOutRunwayExact !== null) {
    runwayMonths = cashOutRunwayExact;
  } else if (trailingMonthlyBurn > 0) {
    runwayMonths = roundCents(horizonMonths + Math.max(0, prevEndingCash) / trailingMonthlyBurn);
  }

  const metrics: SaasBoardMetrics = {
    endingArr,
    endingMrr,
    endingCustomers,
    blendedArpa,
    grossMarginPct,
    ltv,
    cac: fullyLoadedCac,
    paidCac: roundCents(effectiveCac),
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

  // Corporate 3-Statement & Credit Metrics (LTM window, annualized if horizon < 12M)
  const ltmStartIdx = trailingStartIdx;
  const annualFactor = trailingWindowLen > 0 ? 12 / trailingWindowLen : 1;
  let ltmCfads = 0;
  let ltmDebtService = 0;
  let ltmEbit = 0;
  let ltmInterest = 0;
  let ltmNopat = 0;
  let ltmNetIncome = 0;

  for (let i = ltmStartIdx; i < monthlyRows.length; i += 1) {
    const r = monthlyRows[i];
    if (!r) continue;
    ltmCfads +=
      r.ebitda - r.maintenanceCapex - r.workingCapitalDelta + r.deferredRevenueDelta - r.currentTax;
    ltmDebtService += r.interestExpense + r.debtPrincipalRepayment;
    ltmEbit += r.ebit;
    ltmInterest += r.interestExpense;
    ltmNopat += r.ebit - Math.max(0, r.ebit) * taxRate;
    ltmNetIncome += r.netIncome;
  }

  let totalCapex = 0;
  let totalDepreciation = 0;
  let totalInterestExpense = 0;
  let totalFcff = 0;
  let totalFcfe = 0;
  let maxBalanceSheetVariance = 0;
  for (const r of monthlyRows) {
    totalCapex = roundCents(totalCapex + r.capex);
    totalDepreciation = roundCents(totalDepreciation + r.depreciation);
    totalInterestExpense = roundCents(totalInterestExpense + r.interestExpense);
    totalFcff = roundCents(totalFcff + r.fcff);
    totalFcfe = roundCents(totalFcfe + r.fcfe);
    const variance = Math.abs(r.balanceSheet.balanceCheck);
    if (variance > maxBalanceSheetVariance) {
      maxBalanceSheetVariance = roundCents(variance);
    }
  }

  const endingBs = lastRow?.balanceSheet;
  const endingTotalDebt = endingBs?.totalDebt ?? 0;
  const annualizedLtmEbitda = trailingLtmEbitda * annualFactor;
  const netDebt = roundCents(endingTotalDebt - (endingBs?.cash ?? prevEndingCash));

  const startBsForLtm = ltmStartIdx > 0 ? monthlyRows[ltmStartIdx - 1]?.balanceSheet : undefined;
  const startInvestedCapital = startBsForLtm
    ? startBsForLtm.totalDebt + startBsForLtm.totalEquity - startBsForLtm.cash
    : openingInvestedCapital;
  const endInvestedCapital = endingBs
    ? endingBs.totalDebt + endingBs.totalEquity - endingBs.cash
    : 0;
  const avgInvestedCapital = (startInvestedCapital + endInvestedCapital) / 2;
  const icDenominator =
    avgInvestedCapital > 0
      ? avgInvestedCapital
      : endInvestedCapital > 0
        ? endInvestedCapital
        : 0;

  const startEquityForLtm = startBsForLtm ? startBsForLtm.totalEquity : openingTotalEquity;
  const endEquityForLtm = endingBs?.totalEquity ?? 0;
  const avgEquity = (startEquityForLtm + endEquityForLtm) / 2;

  const corporateMetrics: CorporateCreditMetrics = {
    dscr: ltmDebtService > 0 ? roundCents(ltmCfads / ltmDebtService) : null,
    interestCoverage: ltmInterest > 0 ? roundCents(ltmEbit / ltmInterest) : null,
    grossDebtToEbitda:
      annualizedLtmEbitda > 0 ? roundCents(endingTotalDebt / annualizedLtmEbitda) : null,
    netDebtToEbitda: annualizedLtmEbitda > 0 ? roundCents(netDebt / annualizedLtmEbitda) : null,
    currentRatio:
      endingBs && endingBs.totalCurrentLiabilities > 0
        ? roundCents(endingBs.totalCurrentAssets / endingBs.totalCurrentLiabilities)
        : null,
    quickRatio:
      endingBs && endingBs.totalCurrentLiabilities > 0
        ? roundCents(
            (endingBs.cash + endingBs.accountsReceivable) / endingBs.totalCurrentLiabilities,
          )
        : null,
    cashConversionCycleDays: wcTracker.cccDays,
    roicPct:
      icDenominator > 0 ? roundCents(((ltmNopat * annualFactor) / icDenominator) * 100) : null,
    roePct: avgEquity > 0 ? roundCents(((ltmNetIncome * annualFactor) / avgEquity) * 100) : null,
    totalCapex,
    totalDepreciation,
    totalInterestExpense,
    totalFcff,
    totalFcfe,
    endingNetPpe: endingBs?.netPpe ?? 0,
    endingTotalDebt,
    endingNolBalance: lastRow?.nolEndingBalance ?? 0,
    endingDta: endingBs?.deferredTaxAsset ?? 0,
    maxBalanceSheetVariance,
    isBalanced: maxBalanceSheetVariance <= 0.01,
  };

  return {
    modelId: effectiveModel.metadata.id,
    scenario,
    horizonMonths,
    monthlyRows,
    cohortRows,
    retentionMatrix,
    metrics,
    cashOutMonth,
    runwayMonths,
    breakEvenMonth,
    totalRevenue,
    totalCashCollected,
    totalFundraising,
    peakHeadcount,
    endingCash: prevEndingCash,
    endingDeferredRevenue,
    actualsBlendedMonths,
    trailingMonthlyBurn,
    corporateMetrics,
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
