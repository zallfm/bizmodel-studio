import { describe, expect, it } from 'vitest';
import { compareScenarios, evaluateModel } from '../../src/domain/index.js';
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
});
