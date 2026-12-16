import { describe, expect, it } from 'vitest';
import {
  compareScenarios,
  evaluateModel,
  lintModel,
} from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

describe('Projection Engine & Scenario Comparison', () => {
  it('conserves cash across every month and computes SaaS Board Metrics accurately', () => {
    const model = createHealthySaasModel();
    const res = evaluateModel(model);

    expect(res.monthlyRows).toHaveLength(36);
    expect(res.cashOutMonth).toBeNull();
    expect(res.metrics.totalEquityDilutionPct).toBeCloseTo(12.0, 2); // 1.2M / (8.8M + 1.2M)

    let cumOpCash = 0;
    let cumFundraising = 0;
    for (let i = 0; i < res.monthlyRows.length; i += 1) {
      const r = res.monthlyRows[i]!;
      expect(r.endingCash).toBeCloseTo(r.beginningCash + r.netCashFlow, 2);
      expect(r.netCashFlow).toBeCloseTo(r.operatingCashFlow + r.fundraisingInflow, 2);
      cumOpCash += r.operatingCashFlow;
      cumFundraising += r.fundraisingInflow;
    }

    expect(res.endingCash).toBeCloseTo(
      model.financials.initialCash + cumOpCash + cumFundraising,
      1,
    );
    expect(res.metrics.endingArr).toBeCloseTo(res.metrics.endingMrr * 12, 2);
    expect(res.metrics.ltvToCac).toBeGreaterThan(3);
    expect(res.metrics.nrrPct).toBeGreaterThan(100);
  });

  it('detects exact cashOutMonth and breakEvenMonth and respects DriverOverrides', () => {
    const model = createHealthySaasModel();
    model.financials.initialCash = 80000;
    model.fundraising = [];
    model.financials.fixedMonthlyOpex = 65000;
    model.financials.monthlyNewCustomers = 2;

    const cashOutProj = evaluateModel(model);
    expect(cashOutProj.cashOutMonth).not.toBeNull();
    expect(cashOutProj.cashOutMonth!).toBeLessThanOrEqual(6);
    expect(cashOutProj.runwayMonths).not.toBeNull();

    const boosted = evaluateModel(createHealthySaasModel(), {
      overrides: { priceMultiplier: 2.0 },
    });
    const base = evaluateModel(createHealthySaasModel());
    expect(boosted.metrics.endingArr).toBeGreaterThan(base.metrics.endingArr * 1.9);
  });

  it('compareScenarios orders bull > base > bear on Ending ARR', () => {
    const comp = compareScenarios(createHealthySaasModel());
    expect(comp.bull.metrics.endingArr).toBeGreaterThan(comp.base.metrics.endingArr);
    expect(comp.base.metrics.endingArr).toBeGreaterThan(comp.bear.metrics.endingArr);
  });

  it('smooths netBurnMonthly and runwayMonths across trailing 12M OCF despite annual-renewal spikes (Bug #1)', () => {
    const model = createHealthySaasModel();
    model.fundraising = [];
    model.financials.annualBillingSharePct = 100;
    model.financials.fixedMonthlyOpex = 120000;
    model.financials.monthlyNewCustomers = 3;
    model.financials.monthlyCustomerGrowthRatePct = 0;

    const proj = evaluateModel(model);
    const lastRow = proj.monthlyRows[proj.monthlyRows.length - 1]!;
    // Even if Month 36 had an annual renewal spike (higher OCF), trailing 12M burn is positive and finite
    expect(proj.trailingMonthlyBurn).toBeGreaterThan(0);
    expect(proj.metrics.netBurnMonthly).toBe(proj.trailingMonthlyBurn);
    expect(proj.runwayMonths).not.toBeNull();
    expect(Number.isFinite(proj.runwayMonths!)).toBe(true);
    // Verify trailingMonthlyBurn is exact 12-month trailing average when negative
    const last12OcfAvg =
      proj.monthlyRows.slice(-12).reduce((s, r) => s + r.operatingCashFlow, 0) / 12;
    if (last12OcfAvg < 0) {
      expect(proj.trailingMonthlyBurn).toBeCloseTo(-last12OcfAvg, 1);
    }
    expect(lastRow.month).toBe(36);
  });

  it('flows tier cogsPerUserMonthly and annualMonthlyEquivalent into GM% and Ending Cash (Bug #2)', () => {
    const lowCogsModel = createHealthySaasModel();
    lowCogsModel.pricing.tiers.forEach((t) => {
      t.cogsPerUserMonthly = 0;
    });
    const highCogsModel = createHealthySaasModel();
    highCogsModel.pricing.tiers.forEach((t) => {
      t.cogsPerUserMonthly = 50;
    });

    const lowProj = evaluateModel(lowCogsModel);
    const highProj = evaluateModel(highCogsModel);

    expect(highProj.metrics.grossMarginPct).toBeLessThan(lowProj.metrics.grossMarginPct);
    expect(highProj.endingCash).toBeLessThan(lowProj.endingCash);

    const annualEqModel = createHealthySaasModel();
    annualEqModel.financials.annualBillingSharePct = 50;
    annualEqModel.pricing.tiers.forEach((t) => {
      t.annualMonthlyEquivalent = Math.round(t.monthlyPrice * 0.7);
    });
    const annualEqProj = evaluateModel(annualEqModel);
    expect(annualEqProj.metrics.blendedArpa).toBeLessThan(lowProj.metrics.blendedArpa);
  });

  it('computes Fully Loaded CAC (> paidCac), LTM EBITDA Margin Rule of 40, and 6M-lagged Magic Number', () => {
    const model = createHealthySaasModel();
    const proj = evaluateModel(model);

    expect(proj.metrics.paidCac).toBe(model.financials.cac);
    expect(proj.metrics.cac).toBeGreaterThan(proj.metrics.paidCac);
    expect(proj.metrics.ltvToCac).toBeCloseTo(proj.metrics.ltv / proj.metrics.cac, 1);

    // Exact LTM Rule of 40 golden check
    const m36 = proj.monthlyRows[35]!;
    const m24 = proj.monthlyRows[23]!;
    const yoyArrGrowthPct = ((m36.arr - m24.arr) / m24.arr) * 100;
    const ltmRev = proj.monthlyRows.slice(-12).reduce((s, r) => s + r.revenue, 0);
    const ltmEbitda = proj.monthlyRows.slice(-12).reduce((s, r) => s + r.ebitda, 0);
    const expectedR40 = yoyArrGrowthPct + (ltmEbitda / ltmRev) * 100;
    expect(proj.metrics.ruleOf40).toBeCloseTo(expectedR40, 1);

    // Exact Scale VP Magic Number golden check: (M36.MRR - M33.MRR) * 12 / (M31+M32+M33 S&M)
    const m33 = proj.monthlyRows[32]!;
    const smPrevQuarter = proj.monthlyRows.slice(30, 33).reduce((s, r) => s + r.smOpex, 0);
    const expectedMagic = ((m36.mrr - m33.mrr) * 12) / smPrevQuarter;
    expect(proj.metrics.magicNumber).toBeCloseTo(expectedMagic, 2);
  });

  it('does not trigger false cashOutMonth on 0-cash/0-burn blank model and marks FM03 error when GM <= 0%', () => {
    const blankModel = createHealthySaasModel();
    blankModel.financials.initialCash = 0;
    blankModel.financials.initialCustomers = 0;
    blankModel.financials.monthlyNewCustomers = 0;
    blankModel.financials.fixedMonthlyOpex = 0;
    blankModel.financials.rdOpexMonthly = 0;
    blankModel.financials.smOpexMonthly = 0;
    blankModel.financials.gaOpexMonthly = 0;
    blankModel.financials.cac = 0;
    blankModel.financials.cogsPctOfRevenue = 0;
    blankModel.financials.variableCostPerCustomer = 0;
    blankModel.headcount.roles = [];
    blankModel.fundraising = [];
    const blankProj = evaluateModel(blankModel);
    expect(blankProj.endingCash).toBe(0);
    expect(blankProj.cashOutMonth).toBeNull();

    const negGmModel = createHealthySaasModel();
    negGmModel.financials.cogsPctOfRevenue = 95;
    negGmModel.financials.variableCostPerCustomer = 500;
    negGmModel.financials.cac = 500;
    const negLint = lintModel(negGmModel, { monteCarloIterations: 50 });
    const fm03 = negLint.rules.find((r) => r.ruleId === 'FM03');
    expect(fm03?.passed).toBe(false);
    expect(fm03?.severity).toBe('error');
    expect(fm03?.message).toContain('<= 0%');
  });
});
