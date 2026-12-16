import { describe, expect, it } from 'vitest';
import { runCohortEngine } from '../../src/domain/index.js';

describe('36-Month Cohort Engine & Conservation Invariants', () => {
  it('enforces exact MRR/ARR bridge conservation and Deferred Revenue conservation across 36 months', () => {
    const out = runCohortEngine({
      horizonMonths: 36,
      initialCustomers: 25,
      monthlyNewCustomers: 10,
      monthlyCustomerGrowthRatePct: 5,
      monthlyLogoChurnRatePct: 2,
      monthlyExpansionRatePct: 3,
      monthlyContractionRatePct: 0.5,
      blendedArpa: 200,
      annualBillingSharePct: 35,
    });

    expect(out.cohortRows).toHaveLength(36);
    expect(out.retentionMatrix).toHaveLength(36);

    let cumCash = 0;
    let cumRecognized = 0;

    for (let i = 0; i < out.cohortRows.length; i += 1) {
      const row = out.cohortRows[i]!;
      expect(row.month).toBe(i + 1);

      // Exact MRR conservation
      const reconstructedMrr =
        row.beginningMrr +
        row.newMrr +
        row.expansionMrr -
        row.contractionMrr -
        row.churnedMrr;
      expect(row.endingMrr).toBeCloseTo(reconstructedMrr, 2);
      expect(row.endingArr).toBeCloseTo(row.endingMrr * 12, 2);

      // Continuity with prior month
      if (i > 0) {
        expect(row.beginningMrr).toBeCloseTo(out.cohortRows[i - 1]!.endingMrr, 2);
      }

      // GRR strictly clamped 0..100, NRR > 100 since expansion (3%) > churn+contraction (2.5%)
      expect(row.grrPct).toBeGreaterThanOrEqual(0);
      expect(row.grrPct).toBeLessThanOrEqual(100);
      expect(row.nrrPct).toBeGreaterThan(100);

      // Deferred revenue conservation: cumCash === cumRecognized + endingDeferredRevenue
      cumCash += row.cashCollected;
      cumRecognized += row.recognizedRevenue;
      expect(row.endingDeferredRevenue).toBeGreaterThanOrEqual(0);
      expect(cumCash).toBeCloseTo(cumRecognized + row.endingDeferredRevenue, 1);
    }

    expect(out.totalCashCollected).toBeCloseTo(
      out.totalRecognizedRevenue + out.endingDeferredRevenue,
      1,
    );

    // 13-column retention matrix (M0..M12)
    const cohort1 = out.retentionMatrix[0]!;
    expect(cohort1.retentionPcts).toHaveLength(13);
    expect(cohort1.retentionPcts[0]).toBe(100);
    expect(cohort1.retentionPcts[12]).not.toBeNull();

    const cohort36 = out.retentionMatrix[35]!;
    expect(cohort36.retentionPcts[0]).toBe(100);
    expect(cohort36.retentionPcts[1]).toBeNull();
  });

  it('produces zero deferred revenue when annualBillingSharePct is 0', () => {
    const out = runCohortEngine({
      horizonMonths: 12,
      initialCustomers: 10,
      monthlyNewCustomers: 5,
      monthlyCustomerGrowthRatePct: 0,
      monthlyLogoChurnRatePct: 2,
      monthlyExpansionRatePct: 0,
      monthlyContractionRatePct: 0,
      blendedArpa: 100,
      annualBillingSharePct: 0,
    });

    for (const row of out.cohortRows) {
      expect(row.deferredRevenueDelta).toBe(0);
      expect(row.endingDeferredRevenue).toBe(0);
      expect(row.cashCollected).toBe(row.recognizedRevenue);
    }
  });
});
