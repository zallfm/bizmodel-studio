import { describe, expect, it } from 'vitest';
import { evaluateCapTable } from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

function assertOwnershipInvariant(
  snapshots: ReturnType<typeof evaluateCapTable>['snapshots'],
): void {
  for (const snap of snapshots) {
    const sum = snap.foundersPct + snap.optionPoolPct + snap.safeHoldersPct + snap.investorsPct;
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(0.02);
    expect(snap.foundersPct).toBeGreaterThanOrEqual(0);
    expect(snap.optionPoolPct).toBeGreaterThanOrEqual(0);
    expect(snap.safeHoldersPct).toBeGreaterThanOrEqual(0);
    expect(snap.investorsPct).toBeGreaterThanOrEqual(0);
  }
}

describe('Cap Table Waterfall Engine', () => {
  it('handles Founding and simple priced round matching standard dilution', () => {
    const model = createHealthySaasModel();
    const res = evaluateCapTable(model, 10);

    expect(res.snapshots).toHaveLength(2);
    expect(res.snapshots[0]!.instrument).toBe('founding');
    expect(res.snapshots[0]!.foundersPct).toBe(90);
    expect(res.snapshots[0]!.optionPoolPct).toBe(10);

    // Seed: 1.2M / (8.8M + 1.2M) = 12%
    expect(res.snapshots[1]!.instrument).toBe('priced');
    expect(res.snapshots[1]!.investorsPct).toBeCloseTo(12.0, 2);
    expect(res.snapshots[1]!.foundersPct).toBeCloseTo(79.2, 2);
    expect(res.snapshots[1]!.optionPoolPct).toBeCloseTo(8.8, 2);
    expect(res.totalFounderDilutionPct).toBeCloseTo(12.0, 2);
    expect(res.totalRaised).toBe(1200000);
    assertOwnershipInvariant(res.snapshots);
  });

  it('converts pre-money and post-money SAFEs cleanly into priced rounds while enforcing 100% invariant', () => {
    const model = createHealthySaasModel();
    model.fundraising = [
      {
        id: 'safe-pre',
        name: 'Friends & Family Pre-Money SAFE',
        month: 2,
        amount: 500000,
        preMoneyValuation: 0,
        instrument: 'safe_pre_money',
        valuationCap: 5000000,
        discountPct: 20,
      },
      {
        id: 'safe-post',
        name: 'Seed Post-Money SAFE',
        month: 5,
        amount: 1000000,
        preMoneyValuation: 0,
        instrument: 'safe_post_money',
        valuationCap: 10000000,
      },
      {
        id: 'series-a',
        name: 'Series A',
        month: 14,
        amount: 4000000,
        preMoneyValuation: 16000000,
        instrument: 'priced',
      },
    ];

    const res = evaluateCapTable(model, 10);
    expect(res.snapshots).toHaveLength(4);
    assertOwnershipInvariant(res.snapshots);

    // Unconverted SAFE snapshots hold safeHoldersPct > 0
    expect(res.snapshots[1]!.safeHoldersPct).toBeGreaterThan(0);
    expect(res.snapshots[2]!.safeHoldersPct).toBeGreaterThan(res.snapshots[1]!.safeHoldersPct);

    // Series A converts all pending SAFEs into investorsPct
    const seriesASnap = res.snapshots[3]!;
    expect(seriesASnap.safeHoldersPct).toBe(0);
    expect(seriesASnap.investorsPct).toBeGreaterThan(20); // Lead 20% + converted SAFEs
    expect(res.totalRaised).toBe(5500000);
    expect(res.finalBreakdown.reduce((s, r) => s + r.ownershipPct, 0)).toBeCloseTo(100, 1);
  });

  it('applies pre-money vs post-money option pool refresh shuffle accurately', () => {
    const preModel = createHealthySaasModel();
    preModel.fundraising = [
      {
        id: 'series-a',
        name: 'Series A (Pre-Money Pool)',
        month: 6,
        amount: 2000000,
        preMoneyValuation: 8000000,
        instrument: 'priced',
        optionPoolRefreshPct: 15,
        optionPoolBasis: 'pre_money',
      },
    ];

    const postModel = createHealthySaasModel();
    postModel.fundraising = [
      {
        ...preModel.fundraising[0]!,
        name: 'Series A (Post-Money Pool)',
        optionPoolBasis: 'post_money',
      },
    ];

    const preRes = evaluateCapTable(preModel, 10);
    const postRes = evaluateCapTable(postModel, 10);

    assertOwnershipInvariant(preRes.snapshots);
    assertOwnershipInvariant(postRes.snapshots);

    const preSnap = preRes.snapshots[1]!;
    const postSnap = postRes.snapshots[1]!;

    expect(preSnap.optionPoolPct).toBeCloseTo(15.0, 2);
    expect(postSnap.optionPoolPct).toBeCloseTo(15.0, 2);

    // In pre-money pool shuffle, founders absorb the entire pool top-up (20% investor + 15% pool => 65% founders)
    expect(preSnap.investorsPct).toBeCloseTo(20.0, 2);
    expect(preSnap.foundersPct).toBeCloseTo(65.0, 2);

    // In post-money pool shuffle, new investor shares dilution of pool top-up so founders keep more equity
    expect(postSnap.foundersPct).toBeGreaterThan(preSnap.foundersPct);
    expect(postSnap.investorsPct).toBeLessThan(preSnap.investorsPct);
  });

  it('uses discountPct on pre-money SAFE when discounted round pre-money is lower than valuationCap', () => {
    const model = createHealthySaasModel();
    model.fundraising = [
      {
        id: 'safe-disc',
        name: 'Discount SAFE',
        month: 2,
        amount: 1000000,
        preMoneyValuation: 0,
        instrument: 'safe_pre_money',
        valuationCap: 20000000,
        discountPct: 25,
      },
      {
        id: 'series-a',
        name: 'Series A',
        month: 10,
        amount: 2000000,
        preMoneyValuation: 8000000, // 8M * (1 - 0.25) = 6M < 20M cap
        instrument: 'priced',
      },
    ];

    const res = evaluateCapTable(model, 10);
    assertOwnershipInvariant(res.snapshots);

    // Pre-money SAFE weight = 1M / 6M = 1/6 -> 1/7 = 14.2857% pre-lead, then * 0.8 = 11.43% + 20% lead = 31.43%
    const final = res.snapshots[2]!;
    expect(final.investorsPct).toBeCloseTo(31.43, 1);
  });

  it('enforces exact YC Post-Money SAFE cap math (discount triggers ONLY at priced conversion)', () => {
    const model = createHealthySaasModel();
    model.fundraising = [
      {
        id: 'safe-post-yc',
        name: 'YC Post-Money SAFE',
        month: 2,
        amount: 2000000,
        preMoneyValuation: 14000000,
        instrument: 'safe_post_money',
        valuationCap: 16000000,
        discountPct: 20,
      },
      {
        id: 'series-a-high',
        name: 'Series A High Val',
        month: 14,
        amount: 8500000,
        preMoneyValuation: 36000000, // Discounted val 36M*0.8 + 2M = 30.8M > 16M cap => Cap applies (12.50%)
        instrument: 'priced',
        optionPoolRefreshPct: 12,
        optionPoolBasis: 'pre_money',
      },
    ];

    const res = evaluateCapTable(model, 10);
    assertOwnershipInvariant(res.snapshots);

    const safeSnap = res.snapshots[1]!;
    expect(safeSnap.safeHoldersPct).toBeCloseTo(12.5, 2); // Exact $2M / $16M
    expect(safeSnap.foundersPct).toBeCloseTo(78.75, 2);
    expect(safeSnap.optionPoolPct).toBeCloseTo(8.75, 2);

    // Lower priced round where 20% discount beats the cap
    const discModel = createHealthySaasModel();
    discModel.fundraising = [
      { ...model.fundraising[0]! },
      {
        id: 'series-a-low',
        name: 'Series A Low Val',
        month: 14,
        amount: 2000000,
        preMoneyValuation: 12000000, // 12M*0.8 + 2M = 11.6M < 16M cap => Discount applies (~17.24%)
        instrument: 'priced',
      },
    ];
    const discRes = evaluateCapTable(discModel, 10);
    assertOwnershipInvariant(discRes.snapshots);
    const highLeadFrac = 8500000 / 44500000;
    const lowLeadFrac = 2000000 / 14000000;
    const highSafeDiluted = res.snapshots[2]!.investorsPct - highLeadFrac * 100;
    const lowSafeDiluted = discRes.snapshots[2]!.investorsPct - lowLeadFrac * 100;
    expect(lowSafeDiluted).toBeGreaterThan(highSafeDiluted);
  });
});
