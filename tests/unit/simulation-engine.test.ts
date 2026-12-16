import { describe, expect, it } from 'vitest';
import {
  GoalSeekConvergenceError,
  evaluateModel,
  runMonteCarlo,
  runSensitivityMatrix,
  runTornadoSensitivity,
  solveGoalSeek,
} from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

describe('Simulation Engine (Monte Carlo, Tornado, Matrix, Goal-Seek)', () => {
  it('runMonteCarlo is reproducible by seed and orders percentiles monotonically', () => {
    const model = createHealthySaasModel();
    const mc1 = runMonteCarlo(model, { iterations: 200, seed: 42 });
    const mc2 = runMonteCarlo(model, { iterations: 200, seed: 42 });

    expect(mc1).toEqual(mc2);
    expect(mc1.endingArr.min).toBeLessThanOrEqual(mc1.endingArr.p10);
    expect(mc1.endingArr.p10).toBeLessThanOrEqual(mc1.endingArr.p25);
    expect(mc1.endingArr.p25).toBeLessThanOrEqual(mc1.endingArr.p50);
    expect(mc1.endingArr.p50).toBeLessThanOrEqual(mc1.endingArr.p75);
    expect(mc1.endingArr.p75).toBeLessThanOrEqual(mc1.endingArr.p90);
    expect(mc1.endingArr.p90).toBeLessThanOrEqual(mc1.endingArr.max);

    const binTotal = mc1.arrHistogram.reduce((acc, b) => acc + b.count, 0);
    expect(binTotal).toBe(200);

    // Bug #9: monthlyFan populates all 36 months with strict P10 <= P50 <= P90
    expect(mc1.monthlyFan).toHaveLength(36);
    for (let i = 0; i < mc1.monthlyFan.length; i += 1) {
      const pt = mc1.monthlyFan[i]!;
      expect(pt.month).toBe(i + 1);
      expect(pt.arrP10).toBeLessThanOrEqual(pt.arrP50);
      expect(pt.arrP50).toBeLessThanOrEqual(pt.arrP90);
      expect(pt.cashP10).toBeLessThanOrEqual(pt.cashP50);
      expect(pt.cashP50).toBeLessThanOrEqual(pt.cashP90);
    }
  });

  it('runTornadoSensitivity evaluates 7 drivers sorted descending by absSwing', () => {
    const tornado = runTornadoSensitivity(createHealthySaasModel(), { swingPct: 20 });
    expect(tornado).toHaveLength(7);
    for (let i = 1; i < tornado.length; i += 1) {
      expect(tornado[i - 1]!.absSwing).toBeGreaterThanOrEqual(tornado[i]!.absSwing);
    }
  });

  it('runSensitivityMatrix builds a 2D grid across two drivers', () => {
    const matrix = runSensitivityMatrix(createHealthySaasModel(), {
      rowDriver: 'priceMultiplier',
      colDriver: 'monthlyLogoChurnRatePct',
      rowValues: [0.8, 1.0, 1.2],
      colValues: [1.0, 2.0],
      targetMetric: 'endingArr',
    });

    expect(matrix.matrix).toHaveLength(3);
    expect(matrix.matrix[0]).toHaveLength(2);
    // Higher price & lower churn => highest ARR at [2][0]
    expect(matrix.matrix[2]![0]!).toBeGreaterThan(matrix.matrix[0]![1]!);
  });

  it('solveGoalSeek converges within 0.5% round-trip and throws GoalSeekConvergenceError if unreachable', () => {
    const model = createHealthySaasModel();
    const baseArr = evaluateModel(model).metrics.endingArr;
    const targetArr = Math.round(baseArr * 1.4);

    // Increasing driver: monthlyNewCustomers -> endingArr
    const gsNewCust = solveGoalSeek(model, {
      driver: 'monthlyNewCustomers',
      targetMetric: 'endingArr',
      targetValue: targetArr,
    });
    expect(gsNewCust.converged).toBe(true);
    expect(gsNewCust.errorPct).toBeLessThan(0.5);

    const verified = evaluateModel(model, {
      overrides: { monthlyNewCustomers: gsNewCust.solvedDriverValue },
    });
    const relErrPct = Math.abs(verified.metrics.endingArr - targetArr) / targetArr * 100;
    expect(relErrPct).toBeLessThan(0.5);

    // Decreasing driver: cac -> ltvToCac
    const gsCac = solveGoalSeek(model, {
      driver: 'cac',
      targetMetric: 'ltvToCac',
      targetValue: 6.0,
    });
    expect(gsCac.converged).toBe(true);
    expect(gsCac.errorPct).toBeLessThan(0.5);

    // Unreachable target throws GoalSeekConvergenceError
    expect(() =>
      solveGoalSeek(model, {
        driver: 'priceMultiplier',
        targetMetric: 'endingArr',
        targetValue: 1_000_000_000_000,
        minBound: 0.5,
        maxBound: 2.0,
      }),
    ).toThrow(GoalSeekConvergenceError);
  });
});
