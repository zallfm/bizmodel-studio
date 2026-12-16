import { describe, expect, it } from 'vitest';
import { evaluateBusinessCase, evaluateBusinessCaseConfig } from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

describe('Business Case Engine (NPV, IRR, Payback, PI, Decision Gate)', () => {
  it('approves a strong business case across Bear, Base, and Bull', () => {
    const res = evaluateBusinessCase(createHealthySaasModel());
    expect(res.decision).toBe('APPROVE');
    expect(res.base.npv).toBeGreaterThan(0);
    expect(res.base.irrPct).not.toBeNull();
    expect(res.base.irrPct!).toBeGreaterThan(res.discountRatePct);
    expect(res.base.profitabilityIndex).toBeGreaterThan(1);
    expect(res.bull.npv).toBeGreaterThan(res.base.npv);
    expect(res.base.npv).toBeGreaterThan(res.bear.npv);
    expect(res.base.yearlyFlows).toHaveLength(3);
  });

  it('returns REJECT for negative NPV and REVIEW when bear scenario turns negative', () => {
    const rejectCase = evaluateBusinessCaseConfig({
      name: 'Money Loser',
      horizonYears: 3,
      discountRatePct: 12,
      initialInvestment: 1000000,
      annualOperatingCost: 200000,
      annualBenefit: 250000,
      annualBenefitGrowthPct: 0,
      annualCostGrowthPct: 5,
    });
    expect(rejectCase.decision).toBe('REJECT');
    expect(rejectCase.base.npv).toBeLessThan(0);

    const reviewCase = evaluateBusinessCaseConfig({
      name: 'Marginal Case',
      horizonYears: 3,
      discountRatePct: 12,
      initialInvestment: 300000,
      annualOperatingCost: 100000,
      annualBenefit: 250000,
      annualBenefitGrowthPct: 5,
      annualCostGrowthPct: 5,
      bearMultiplier: 0.5,
      maxPaybackYears: 2.5,
    });
    expect(reviewCase.decision).toBe('REVIEW');
  });
});
