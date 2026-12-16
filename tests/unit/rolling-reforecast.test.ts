import { describe, expect, it } from 'vitest';
import { evaluateModel } from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

describe('Rolling Reforecast (blendActuals)', () => {
  it('defaults to actualsBlendedMonths=0 when blendActuals is false or omitted', () => {
    const model = createHealthySaasModel();
    model.actuals = [
      {
        month: 1,
        newCustomers: 20,
        churnedCustomers: 1,
        endingCustomers: 49,
        mrr: 12000,
        revenue: 12000,
        cogs: 2000,
        opex: 25000,
        endingCash: 1490000,
      },
    ];

    const unblended = evaluateModel(model);
    expect(unblended.actualsBlendedMonths).toBe(0);
    expect(unblended.monthlyRows[0]!.mrr).not.toBe(12000);
  });

  it('substitutes contiguous M1..MK actuals and re-baselines MK+1..M36 when blendActuals=true', () => {
    const model = createHealthySaasModel();
    model.fundraising = [];
    model.actuals = [
      {
        month: 2,
        newCustomers: 22,
        churnedCustomers: 2,
        endingCustomers: 68,
        mrr: 18500,
        revenue: 18200,
        cogs: 3100,
        opex: 28000,
        endingCash: 1465000,
      },
      {
        month: 1,
        newCustomers: 20,
        churnedCustomers: 2,
        endingCustomers: 48,
        mrr: 13000,
        revenue: 12800,
        cogs: 2100,
        opex: 26000,
        endingCash: 1480000,
      },
      {
        month: 3,
        newCustomers: 25,
        churnedCustomers: 3,
        endingCustomers: 90,
        mrr: 25000,
        revenue: 24500,
        cogs: 4000,
        opex: 30000,
        endingCash: 1455000,
      },
    ];

    const reforecast = evaluateModel(model, { overrides: { blendActuals: true } });
    expect(reforecast.actualsBlendedMonths).toBe(3);
    expect(reforecast.monthlyRows).toHaveLength(36);

    // M1..M3 match actuals directly
    const m1 = reforecast.monthlyRows[0]!;
    expect(m1.customers).toBe(48);
    expect(m1.newCustomers).toBe(20);
    expect(m1.churnedCustomers).toBe(2);
    expect(m1.mrr).toBe(13000);
    expect(m1.arr).toBe(156000);
    expect(m1.revenue).toBe(12800);
    expect(m1.cogs).toBe(2100);
    expect(m1.grossProfit).toBe(10700);
    expect(m1.totalOpex).toBe(26000);
    expect(m1.ebitda).toBe(-15300);
    expect(m1.endingCash).toBe(1480000);

    const m3 = reforecast.monthlyRows[2]!;
    expect(m3.customers).toBe(90);
    expect(m3.mrr).toBe(25000);
    expect(m3.endingCash).toBe(1455000);

    // M4 begins seamlessly from M3 actual endingCash (1,455,000) and M3 actual MRR (25,000)
    const m4 = reforecast.monthlyRows[3]!;
    expect(m4.month).toBe(4);
    expect(m4.beginningCash).toBe(1455000);
    expect(m4.endingCash).toBeCloseTo(m4.beginningCash + m4.netCashFlow, 2);
    expect(m4.mrr).toBeGreaterThan(25000);
  });

  it('stops contiguous blending at gaps and handles missing M1 cleanly', () => {
    const gapped = createHealthySaasModel();
    gapped.actuals = [
      {
        month: 1,
        newCustomers: 15,
        churnedCustomers: 1,
        endingCustomers: 44,
        mrr: 9000,
        revenue: 9000,
        cogs: 1500,
        opex: 20000,
        endingCash: 1485000,
      },
      {
        month: 3, // gap at month 2
        newCustomers: 20,
        churnedCustomers: 1,
        endingCustomers: 63,
        mrr: 14000,
        revenue: 14000,
        cogs: 2000,
        opex: 22000,
        endingCash: 1475000,
      },
    ];
    const resGap = evaluateModel(gapped, { overrides: { blendActuals: true } });
    expect(resGap.actualsBlendedMonths).toBe(1);

    const missingM1 = createHealthySaasModel();
    missingM1.actuals = [gapped.actuals[1]!];
    const resNoM1 = evaluateModel(missingM1, { overrides: { blendActuals: true } });
    expect(resNoM1.actualsBlendedMonths).toBe(0);
  });
});
