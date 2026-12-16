import { describe, expect, it } from 'vitest';
import { applyDriverOverrides, lintModel } from '../../src/domain/index.js';
import type { BusinessModel } from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

function failedIds(model: BusinessModel): Set<string> {
  return new Set(lintModel(model, { monteCarloIterations: 100 }).findings.map((f) => f.ruleId));
}

describe('18-Rule Model Linter (FM01..FM18)', () => {
  it('passes healthy model with Grade A and INVESTOR_READY status', () => {
    const model = createHealthySaasModel();
    const report = lintModel(model, { monteCarloIterations: 150 });
    expect(report.rules).toHaveLength(18);
    expect(report.score).toBeGreaterThanOrEqual(90);
    expect(report.grade).toBe('A');
    expect(report.status).toBe('INVESTOR_READY');
  });

  it('triggers every single lint rule FM01..FM18 deterministically', () => {
    // FM01: Zero churn
    const m01 = createHealthySaasModel();
    m01.financials.monthlyLogoChurnRatePct = 0;
    expect(failedIds(m01).has('FM01')).toBe(true);

    // FM02: Negative or >95% gross margin
    const m02 = createHealthySaasModel();
    m02.financials.cogsPctOfRevenue = 110;
    expect(failedIds(m02).has('FM02')).toBe(true);

    // FM03 & FM04: CAC payback > 24mo and LTV:CAC < 3x
    const m03 = createHealthySaasModel();
    m03.financials.cac = 15000;
    const f03 = failedIds(m03);
    expect(f03.has('FM03')).toBe(true);
    expect(f03.has('FM04')).toBe(true);

    // FM05: Burn Multiple > 2.5x
    const m05 = createHealthySaasModel();
    m05.financials.fixedMonthlyOpex = 400000;
    expect(failedIds(m05).has('FM05')).toBe(true);

    // FM06: Cash-out cliff
    const m06 = createHealthySaasModel();
    m06.financials.initialCash = 20000;
    m06.fundraising = [];
    m06.financials.fixedMonthlyOpex = 60000;
    expect(failedIds(m06).has('FM06')).toBe(true);

    // FM07: Unmodeled hiring
    const m07 = createHealthySaasModel();
    m07.headcount.roles = [];
    expect(failedIds(m07).has('FM07')).toBe(true);

    // FM08: Rule of 40 < 40
    const m08 = createHealthySaasModel();
    m08.financials.monthlyCustomerGrowthRatePct = 0;
    m08.financials.monthlyExpansionRatePct = 0;
    m08.financials.fixedMonthlyOpex = 120000;
    expect(failedIds(m08).has('FM08')).toBe(true);

    // FM09 & FM10: Negative NPV & IRR < WACC
    const m09 = createHealthySaasModel();
    m09.businessCase.annualBenefit = 50000;
    const f09 = failedIds(m09);
    expect(f09.has('FM09')).toBe(true);
    expect(f09.has('FM10')).toBe(true);

    // FM11: Price < PMC
    const m11 = createHealthySaasModel();
    m11.pricing.priceMultiplier = 0.05;
    expect(failedIds(m11).has('FM11')).toBe(true);

    // FM12: Price > PME
    const m12 = createHealthySaasModel();
    m12.pricing.priceMultiplier = 5.0;
    expect(failedIds(m12).has('FM12')).toBe(true);

    // FM13: Unvalidated top Tornado driver
    const m13 = createHealthySaasModel();
    m13.leanAccounting.assumptions.forEach((a) => {
      a.validationLevel = 1;
    });
    expect(failedIds(m13).has('FM13')).toBe(true);

    // FM14: Missing pivot trigger on high-risk LOFA (risk >= 40)
    const m14 = createHealthySaasModel();
    m14.leanAccounting.assumptions[0]!.impact = 5;
    m14.leanAccounting.assumptions[0]!.uncertainty = 5;
    m14.leanAccounting.assumptions[0]!.validationLevel = 1;
    m14.leanAccounting.assumptions[0]!.pivotTrigger = '';
    expect(failedIds(m14).has('FM14')).toBe(true);

    // FM15: Monte Carlo cash-out > 25%
    const m15 = createHealthySaasModel();
    m15.financials.initialCash = 30000;
    m15.fundraising = [];
    m15.financials.fixedMonthlyOpex = 60000;
    expect(failedIds(m15).has('FM15')).toBe(true);

    // FM16: Tier mix != 100%
    const m16 = createHealthySaasModel();
    m16.pricing.tiers[0]!.customerMixPct = 10;
    expect(failedIds(m16).has('FM16')).toBe(true);

    // FM17: Experiment baseline <= 0
    const m17 = createHealthySaasModel();
    m17.leanAccounting.experiments[0]!.baselineValue = 0;
    expect(failedIds(m17).has('FM17')).toBe(true);

    // FM18: Equity dilution > 45%
    const m18 = createHealthySaasModel();
    m18.fundraising = [
      { id: 'r1', name: 'Heavy Seed', month: 2, amount: 5000000, preMoneyValuation: 4000000 },
    ];
    expect(failedIds(m18).has('FM18')).toBe(true);
  });

  it('assigns HIGH_RISK status when score drops below 55 or >= 3 errors occur', () => {
    const broken = createHealthySaasModel();
    broken.financials.cogsPctOfRevenue = 120; // FM02 error
    broken.financials.initialCash = 5000;
    broken.fundraising = [];
    broken.financials.fixedMonthlyOpex = 90000; // FM06 error
    broken.businessCase.annualBenefit = 1000; // FM09 error
    broken.pricing.tiers[0]!.customerMixPct = 10; // FM16 error

    const report = lintModel(broken, { monteCarloIterations: 100 });
    expect(report.status).toBe('HIGH_RISK');
    expect(['D', 'F']).toContain(report.grade);
  });

  it('reflects live initialCash, discountRatePct, and priceMultiplier overrides via applyDriverOverrides (Bug #3)', () => {
    const base = createHealthySaasModel();

    const healthyReport = lintModel(base, { monteCarloIterations: 100 });
    expect(healthyReport.findings.some((f) => f.ruleId === 'FM06')).toBe(false);

    const lowCashModel = applyDriverOverrides(base, {
      initialCash: 10000,
      fixedMonthlyOpex: 60000,
    });
    const lowCashReport = lintModel(lowCashModel, { monteCarloIterations: 100 });
    const lowCashFailed = new Set(lowCashReport.findings.map((f) => f.ruleId));
    expect(lowCashFailed.has('FM06')).toBe(true);
    expect(lowCashFailed.has('FM15')).toBe(true);

    const highDiscountModel = applyDriverOverrides(base, { discountRatePct: 250 });
    const highDiscountReport = lintModel(highDiscountModel, { monteCarloIterations: 100 });
    const highDiscountFailed = new Set(highDiscountReport.findings.map((f) => f.ruleId));
    expect(highDiscountFailed.has('FM09')).toBe(true);
    expect(highDiscountFailed.has('FM10')).toBe(true);

    const lowPriceModel = applyDriverOverrides(base, { priceMultiplier: 0.05 });
    const lowPriceReport = lintModel(lowPriceModel, { monteCarloIterations: 100 });
    expect(lowPriceReport.findings.some((f) => f.ruleId === 'FM11')).toBe(true);
  });
});
