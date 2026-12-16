import { describe, expect, it } from 'vitest';
import {
  evaluateLeanAccounting,
  evaluatePivotOrPersevere,
} from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

describe('Lean Accounting & Innovation Accounting Engine', () => {
  it('computes LOFA riskScore = impact * uncertainty * (6 - validationLevel) and Tornado alignment', () => {
    const model = createHealthySaasModel();
    const res = evaluateLeanAccounting(model);

    expect(res.scoredAssumptions.length).toBe(4);
    for (const a of res.scoredAssumptions) {
      expect(a.riskScore).toBe(a.impact * a.uncertainty * (6 - a.validationLevel));
    }
    expect(res.validationLadder.level4).toBe(3);
    expect(res.validationLadder.level3).toBe(1);
    expect(res.experimentSummary.validated).toBe(2);
    expect(res.experimentSummary.validatedRatePct).toBe(100);
    expect(res.pivotRecommendation.decision).toBe('PERSEVERE');
  });

  it('recommends TUNE_ENGINE or PIVOT_RECOMMENDED with Eric Ries PivotTypes under stress', () => {
    const model = createHealthySaasModel();
    model.leanAccounting.assumptions[0]!.validationLevel = 1;
    const tune = evaluateLeanAccounting(model);
    expect(tune.pivotRecommendation.decision).toBe('TUNE_ENGINE');

    const pivotModel = createHealthySaasModel();
    pivotModel.leanAccounting.experiments.push(
      {
        id: 'exp-fail-1',
        assumptionId: 'lofa-1',
        name: 'Paid Ads Test',
        hypothesis: 'Paid search CAC < $400',
        metricName: 'cac',
        baselineValue: 450,
        targetValue: 400,
        actualValue: 1200,
        sampleSize: 200,
        status: 'invalidated',
        decision: 'pivot',
      },
      {
        id: 'exp-fail-2',
        assumptionId: 'lofa-3',
        name: 'Pricing Uplift Test',
        hypothesis: 'Enterprise buys at $499',
        metricName: 'conversion_pct',
        baselineValue: 5,
        targetValue: 8,
        actualValue: 1.5,
        sampleSize: 100,
        status: 'invalidated',
        decision: 'pivot',
      },
    );

    const pivotRec = evaluatePivotOrPersevere(pivotModel);
    expect(pivotRec.decision).toBe('PIVOT_RECOMMENDED');
    expect(pivotRec.recommendedPivots).toContain('channel');
    expect(pivotRec.recommendedPivots).toContain('value-capture');
  });

  it('computes direction-aware target attainment for both higher-is-better and lower-is-better metrics', () => {
    const model = createHealthySaasModel();
    model.leanAccounting.experiments = [
      {
        id: 'exp-lower',
        assumptionId: 'lofa-1',
        name: 'Close Automation',
        hypothesis: 'Cuts close days from 9 to 4',
        metricName: 'close_days',
        baselineValue: 9,
        targetValue: 4,
        actualValue: 3.8, // Exceeded goal => ((3.8 - 9) / (4 - 9)) * 100 = 104%
        sampleSize: 12,
        status: 'validated',
      },
    ];
    const res = evaluateLeanAccounting(model);
    expect(res.experimentSummary.averageTargetAttainmentPct).toBeCloseTo(104.0, 2);

    model.leanAccounting.experiments[0]!.actualValue = 8; // Only 1 day reduced out of 5 => 20%
    const partialRes = evaluateLeanAccounting(model);
    expect(partialRes.experimentSummary.averageTargetAttainmentPct).toBeCloseTo(20.0, 2);
  });
});
