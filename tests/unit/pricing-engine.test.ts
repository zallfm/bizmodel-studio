import { describe, expect, it } from 'vitest';
import {
  analyzePricing,
  analyzeTierPricing,
  analyzeVanWestendorp,
} from '../../src/domain/index.js';
import { createHealthySaasModel, createSampleSurvey } from './fixtures.js';

describe('Pricing Engine & Van Westendorp PSM', () => {
  it('analyzeTierPricing computes blended ARPA, price multiplier, and mix validation', () => {
    const model = createHealthySaasModel();
    const res = analyzeTierPricing(model.pricing.tiers, 1.0);
    // 99*0.5 + 199*0.4 + 499*0.1 = 49.5 + 79.6 + 49.9 = 179.0
    expect(res.blendedArpa).toBeCloseTo(179, 2);
    // 10*0.5 + 18*0.4 + 40*0.1 = 5 + 7.2 + 4 = 16.2
    expect(res.blendedCogsPerCustomer).toBeCloseTo(16.2, 2);
    // fallback 0.85 * monthlyPrice => 179 * 0.85 = 152.15
    expect(res.blendedAnnualMonthlyEquivArpa).toBeCloseTo(152.15, 2);
    expect(res.tierMixTotalPct).toBe(100);
    expect(res.isMixValid).toBe(true);

    const doubled = analyzeTierPricing(model.pricing.tiers, 2.0);
    expect(doubled.blendedArpa).toBeCloseTo(358, 2);

    const invalidMix = analyzeTierPricing(
      [
        { id: 'a', name: 'A', monthlyPrice: 100, customerMixPct: 40 },
        { id: 'b', name: 'B', monthlyPrice: 200, customerMixPct: 40 },
      ],
      1,
    );
    expect(invalidMix.isMixValid).toBe(false);
    expect(invalidMix.tierMixTotalPct).toBe(80);
  });

  it('analyzeVanWestendorp respects PMC <= OPP <= PME and PMC <= IPP <= PME invariants', () => {
    const survey = createSampleSurvey();
    const vw = analyzeVanWestendorp(survey);
    expect(vw).not.toBeNull();
    expect(vw!.sampleSize).toBe(survey.length);
    expect(vw!.pmc).toBeLessThanOrEqual(vw!.opp);
    expect(vw!.opp).toBeLessThanOrEqual(vw!.pme);
    expect(vw!.pmc).toBeLessThanOrEqual(vw!.ipp);
    expect(vw!.ipp).toBeLessThanOrEqual(vw!.pme);
    expect(vw!.acceptableRange).toEqual([vw!.pmc, vw!.pme]);
    expect(vw!.curvePoints.length).toBeGreaterThan(5);

    expect(analyzeVanWestendorp([])).toBeNull();
  });

  it('analyzePricing classifies underpriced, optimal, and overpriced positions', () => {
    const model = createHealthySaasModel();
    expect(analyzePricing(model.pricing, 1.0).pricePositionStatus).toBe('optimal');
    expect(analyzePricing(model.pricing, 0.1).pricePositionStatus).toBe('underpriced');
    expect(analyzePricing(model.pricing, 3.0).pricePositionStatus).toBe('overpriced');
  });

  it('computes geometric midpoint on Van Westendorp zero-resistance plateaus', () => {
    const plateauSurvey = [
      { respondentId: 'p1', tooCheap: 40, cheap: 70, expensive: 160, tooExpensive: 210 },
      { respondentId: 'p2', tooCheap: 50, cheap: 80, expensive: 170, tooExpensive: 220 },
      { respondentId: 'p3', tooCheap: 120, cheap: 130, expensive: 190, tooExpensive: 240 },
    ];
    const vw = analyzeVanWestendorp(plateauSurvey)!;
    // Plateau where tooCheapPct == 0 and tooExpensivePct == 0 spans [120, 190] -> midpoint 155
    expect(vw.opp).toBeCloseTo(155, 2);
    expect(vw.pmc).toBeLessThanOrEqual(vw.opp);
    expect(vw.opp).toBeLessThanOrEqual(vw.pme);
  });
});
