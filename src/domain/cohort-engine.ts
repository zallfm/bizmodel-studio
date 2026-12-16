/**
 * 36-Month SaaS Cohort Acquisition, Decay, MRR/ARR Bridge, and Deferred Revenue Engine.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { roundCents } from './financial-math.js';
import type { CohortRetentionRow, CohortRow } from './types.js';

export interface CohortEngineInput {
  horizonMonths: number;
  initialCustomers: number;
  initialMrr?: number | undefined;
  startMonthOffset?: number | undefined;
  monthlyNewCustomers: number;
  monthlyCustomerGrowthRatePct: number;
  monthlyLogoChurnRatePct: number;
  monthlyExpansionRatePct: number;
  monthlyContractionRatePct: number;
  blendedArpa: number;
  annualBillingSharePct: number;
}

export interface CohortEngineOutput {
  cohortRows: CohortRow[];
  retentionMatrix: CohortRetentionRow[];
  totalCashCollected: number;
  totalRecognizedRevenue: number;
  endingDeferredRevenue: number;
}

interface ActiveCohort {
  cohortMonth: number;
  initialCustomers: number;
  initialMrr: number;
  customers: number;
  mrr: number;
  mrrHistory: number[];
}

interface AnnualTranche {
  remainingMonths: number;
  monthlyAmortization: number;
  remainingBalance: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Runs the monthly cohort acquisition & decay simulation, producing exact MRR/ARR bridges,
 * 13-column retention matrix (M0..M12), and Deferred Revenue reconciliation.
 */
export function runCohortEngine(input: CohortEngineInput): CohortEngineOutput {
  const horizonMonths = Math.max(1, Math.floor(input.horizonMonths));
  const startMonthOffset = Math.max(0, Math.floor(input.startMonthOffset ?? 0));
  const churnRate = clamp(input.monthlyLogoChurnRatePct / 100, 0, 1);
  const expansionRate = Math.max(0, input.monthlyExpansionRatePct / 100);
  const contractionRate = clamp(input.monthlyContractionRatePct / 100, 0, 1);
  const growthRate = Math.max(-0.95, input.monthlyCustomerGrowthRatePct / 100);
  const arpa = Math.max(0, input.blendedArpa);
  const annualShare = clamp(input.annualBillingSharePct / 100, 0, 1);
  const monthlyShare = 1 - annualShare;

  const activeCohorts: ActiveCohort[] = [];
  const tranches: AnnualTranche[] = [];

  let prevEndingCustomers = Math.max(0, input.initialCustomers);
  let prevEndingMrr =
    input.initialMrr !== undefined
      ? roundCents(Math.max(0, input.initialMrr))
      : roundCents(prevEndingCustomers * arpa);
  let prevDeferredRevenue = 0;

  if (prevEndingCustomers > 0 || prevEndingMrr > 0) {
    activeCohorts.push({
      cohortMonth: startMonthOffset,
      initialCustomers: prevEndingCustomers,
      initialMrr: prevEndingMrr,
      customers: prevEndingCustomers,
      mrr: prevEndingMrr,
      mrrHistory: [prevEndingMrr],
    });
  }

  const cohortRows: CohortRow[] = [];
  let totalCashCollected = 0;
  let totalRecognizedRevenue = 0;

  for (let step = 1; step <= horizonMonths; step += 1) {
    const m = startMonthOffset + step;
    const beginningCustomers = prevEndingCustomers;
    const beginningMrr = prevEndingMrr;

    let rawChurnedCustomers = 0;
    let rawChurnedMrr = 0;
    let rawExpansionMrr = 0;
    let rawContractionMrr = 0;
    let annualRenewalsUpfront = 0;

    for (const cohort of activeCohorts) {
      const custChurn = cohort.customers * churnRate;
      const mrrChurn = cohort.mrr * churnRate;
      const retainedCust = Math.max(0, cohort.customers - custChurn);
      const retainedMrr = Math.max(0, cohort.mrr - mrrChurn);

      const expMrr = retainedMrr * expansionRate;
      const conMrr = retainedMrr * contractionRate;
      const endMrr = Math.max(0, retainedMrr + expMrr - conMrr);

      rawChurnedCustomers += custChurn;
      rawChurnedMrr += mrrChurn;
      rawExpansionMrr += expMrr;
      rawContractionMrr += conMrr;

      cohort.customers = retainedCust;
      cohort.mrr = endMrr;
      cohort.mrrHistory.push(endMrr);

      // Annual contract renewals every 12 months for surviving cohorts
      if (annualShare > 0 && cohort.mrr > 0) {
        const age = m - cohort.cohortMonth;
        if ((cohort.cohortMonth === 0 && m === 1) || (age > 0 && age % 12 === 0)) {
          annualRenewalsUpfront += cohort.mrr * annualShare * 12;
        }
      }
    }

    const rawNewCustomers = Math.max(
      0,
      input.monthlyNewCustomers * Math.pow(1 + growthRate, m - 1),
    );
    const newCustomers = roundCents(rawNewCustomers);
    const churnedCustomers = roundCents(rawChurnedCustomers);
    const endingCustomers = roundCents(Math.max(0, beginningCustomers + newCustomers - churnedCustomers));

    const newMrr = roundCents(newCustomers * arpa);
    const expansionMrr = roundCents(rawExpansionMrr);
    const contractionMrr = roundCents(rawContractionMrr);
    const churnedMrr = roundCents(rawChurnedMrr);

    // Exact MRR conservation identity
    const endingMrr = roundCents(
      Math.max(0, beginningMrr + newMrr + expansionMrr - contractionMrr - churnedMrr),
    );
    const endingArr = roundCents(endingMrr * 12);

    if (newCustomers > 0 || newMrr > 0) {
      activeCohorts.push({
        cohortMonth: m,
        initialCustomers: newCustomers,
        initialMrr: newMrr,
        customers: newCustomers,
        mrr: newMrr,
        mrrHistory: [newMrr],
      });
    }

    // GRR (clamped 0..100) and NRR
    let grrPct = 100;
    let nrrPct = 100;
    if (beginningMrr > 0) {
      const retainedBase = Math.max(0, beginningMrr - contractionMrr - churnedMrr);
      grrPct = roundCents(clamp((retainedBase / beginningMrr) * 100, 0, 100));
      const netRetained = Math.max(0, beginningMrr + expansionMrr - contractionMrr - churnedMrr);
      nrrPct = roundCents((netRetained / beginningMrr) * 100);
    }

    const annualizedGrrPct = roundCents(clamp(Math.pow(grrPct / 100, 12) * 100, 0, 100));
    const annualizedNrrPct = roundCents(Math.pow(Math.max(0, nrrPct / 100), 12) * 100);

    // Deferred Revenue Bridge with exact conservation:
    // cumCash === cumRecognized + endingDeferredRevenue
    const newAnnualUpfront = roundCents(newMrr * annualShare * 12 + annualRenewalsUpfront);
    if (newAnnualUpfront > 0) {
      tranches.push({
        remainingMonths: 12,
        monthlyAmortization: roundCents(newAnnualUpfront / 12),
        remainingBalance: newAnnualUpfront,
      });
    }

    let amortizedAnnual = 0;
    for (let i = tranches.length - 1; i >= 0; i -= 1) {
      const tranche = tranches[i];
      if (!tranche) continue;
      const step =
        tranche.remainingMonths <= 1
          ? tranche.remainingBalance
          : Math.min(tranche.remainingBalance, tranche.monthlyAmortization);
      amortizedAnnual = roundCents(amortizedAnnual + step);
      tranche.remainingBalance = roundCents(tranche.remainingBalance - step);
      tranche.remainingMonths -= 1;
      if (tranche.remainingMonths <= 0 || tranche.remainingBalance <= 0) {
        tranches.splice(i, 1);
      }
    }

    const monthlyPortion = roundCents(endingMrr * monthlyShare);
    const cashCollected = roundCents(monthlyPortion + newAnnualUpfront);
    const recognizedRevenue = roundCents(monthlyPortion + amortizedAnnual);
    const deferredRevenueDelta = roundCents(cashCollected - recognizedRevenue);
    const endingDeferredRevenue = roundCents(prevDeferredRevenue + deferredRevenueDelta);

    totalCashCollected = roundCents(totalCashCollected + cashCollected);
    totalRecognizedRevenue = roundCents(totalRecognizedRevenue + recognizedRevenue);

    cohortRows.push({
      month: m,
      beginningCustomers,
      newCustomers,
      churnedCustomers,
      endingCustomers,
      beginningMrr,
      newMrr,
      expansionMrr,
      contractionMrr,
      churnedMrr,
      endingMrr,
      endingArr,
      grrPct,
      nrrPct,
      annualizedGrrPct,
      annualizedNrrPct,
      cashCollected,
      recognizedRevenue,
      deferredRevenueDelta,
      endingDeferredRevenue,
    });

    prevEndingCustomers = endingCustomers;
    prevEndingMrr = endingMrr;
    prevDeferredRevenue = endingDeferredRevenue;
  }

  // 13-column Retention Matrix (M0..M12) for acquired cohorts (cohortMonth > startMonthOffset)
  const retentionMatrix: CohortRetentionRow[] = [];
  for (const cohort of activeCohorts) {
    if (cohort.cohortMonth === startMonthOffset) continue;
    const retentionPcts: (number | null)[] = [];
    for (let age = 0; age <= 12; age += 1) {
      const histVal = cohort.mrrHistory[age];
      if (histVal === undefined || cohort.initialMrr <= 0) {
        retentionPcts.push(null);
      } else {
        retentionPcts.push(roundCents((histVal / cohort.initialMrr) * 100));
      }
    }
    retentionMatrix.push({
      cohortMonth: cohort.cohortMonth,
      initialCustomers: cohort.initialCustomers,
      initialMrr: cohort.initialMrr,
      retentionPcts,
    });
  }

  return {
    cohortRows,
    retentionMatrix,
    totalCashCollected,
    totalRecognizedRevenue,
    endingDeferredRevenue: prevDeferredRevenue,
  };
}
