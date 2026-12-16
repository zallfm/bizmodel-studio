/**
 * Risk & Sensitivity Simulation Engine:
 * - Seeded Monte Carlo (Triangular / Normal / LogNormal)
 * - 7-Driver Tornado Sensitivity
 * - 2D Sensitivity Matrix
 * - Bounded Bisection Goal-Seek
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { GoalSeekConvergenceError } from './errors.js';
import { roundCents } from './financial-math.js';
import { createSeededRng, percentile, sampleDistribution } from './prng.js';
import { evaluateModel } from './projection-engine.js';
import type {
  BusinessModel,
  DriverOverrides,
  GoalSeekResult,
  GoalSeekTargetMetric,
  HistogramBin,
  MonteCarloResult,
  MonthlyMonteCarloFanPoint,
  PercentileSummary,
  ProjectionResult,
  ScenarioName,
  SensitivityMatrixResult,
  SensitivityTargetMetric,
  TornadoDriverKey,
  TornadoItem,
} from './types.js';

export interface MonteCarloOptions {
  iterations?: number | undefined;
  seed?: number | undefined;
  scenario?: ScenarioName | undefined;
}

export interface TornadoOptions {
  swingPct?: number | undefined;
  targetMetric?: SensitivityTargetMetric | undefined;
  scenario?: ScenarioName | undefined;
}

export interface SensitivityMatrixOptions {
  rowDriver: TornadoDriverKey;
  colDriver: TornadoDriverKey;
  rowValues: readonly number[];
  colValues: readonly number[];
  targetMetric?: SensitivityTargetMetric | undefined;
  scenario?: ScenarioName | undefined;
}

export interface GoalSeekOptions {
  driver: TornadoDriverKey;
  targetMetric: GoalSeekTargetMetric;
  targetValue: number;
  minBound?: number | undefined;
  maxBound?: number | undefined;
  tolerancePct?: number | undefined;
  maxIterations?: number | undefined;
  scenario?: ScenarioName | undefined;
}

const DRIVER_LABELS: Record<TornadoDriverKey, string> = {
  monthlyNewCustomers: 'New Customers / Month',
  monthlyCustomerGrowthRatePct: 'Acquisition Growth Rate (%)',
  monthlyLogoChurnRatePct: 'Monthly Logo Churn (%)',
  monthlyExpansionRatePct: 'Monthly Expansion Rate (%)',
  priceMultiplier: 'Price / ARPA Multiplier',
  cac: 'Customer Acquisition Cost (CAC)',
  cogsPctOfRevenue: 'COGS (% of Revenue)',
};

const DEFAULT_DRIVER_BOUNDS: Record<TornadoDriverKey, [number, number]> = {
  monthlyNewCustomers: [0, 100000],
  monthlyCustomerGrowthRatePct: [-20, 50],
  monthlyLogoChurnRatePct: [0.05, 50],
  monthlyExpansionRatePct: [0, 30],
  priceMultiplier: [0.05, 25],
  cac: [1, 100000],
  cogsPctOfRevenue: [0, 95],
};

function getBaseDriverValue(model: BusinessModel, driver: TornadoDriverKey): number {
  switch (driver) {
    case 'monthlyNewCustomers':
      return model.financials.monthlyNewCustomers;
    case 'monthlyCustomerGrowthRatePct':
      return model.financials.monthlyCustomerGrowthRatePct;
    case 'monthlyLogoChurnRatePct':
      return model.financials.monthlyLogoChurnRatePct;
    case 'monthlyExpansionRatePct':
      return model.financials.monthlyExpansionRatePct;
    case 'priceMultiplier':
      return model.pricing.priceMultiplier ?? 1;
    case 'cac':
      return model.financials.cac;
    case 'cogsPctOfRevenue':
      return model.financials.cogsPctOfRevenue;
  }
}

function setDriverOverride(
  overrides: DriverOverrides,
  driver: TornadoDriverKey,
  value: number,
): DriverOverrides {
  return {
    ...overrides,
    [driver]: value,
  };
}

function extractMetric(
  projection: ProjectionResult,
  metric: SensitivityTargetMetric,
): number | null {
  switch (metric) {
    case 'endingArr':
      return projection.metrics.endingArr;
    case 'endingCash':
      return projection.endingCash;
    case 'ltvToCac':
      return projection.metrics.ltvToCac;
    case 'breakEvenMonth':
      return projection.breakEvenMonth;
  }
}

function computeSummary(values: number[]): PercentileSummary {
  if (values.length === 0) {
    return {
      min: 0,
      p10: 0,
      p25: 0,
      p50: 0,
      p75: 0,
      p90: 0,
      max: 0,
      mean: 0,
      stdDev: 0,
    };
  }
  const sorted = [...values].sort((a, b) => a - b);
  let sum = 0;
  for (const v of sorted) {
    sum += v;
  }
  const mean = sum / sorted.length;
  let sqDiffSum = 0;
  for (const v of sorted) {
    const diff = v - mean;
    sqDiffSum += diff * diff;
  }
  const stdDev = Math.sqrt(sqDiffSum / sorted.length);

  return {
    min: roundCents(sorted[0] ?? 0),
    p10: roundCents(percentile(sorted, 10)),
    p25: roundCents(percentile(sorted, 25)),
    p50: roundCents(percentile(sorted, 50)),
    p75: roundCents(percentile(sorted, 75)),
    p90: roundCents(percentile(sorted, 90)),
    max: roundCents(sorted[sorted.length - 1] ?? 0),
    mean: roundCents(mean),
    stdDev: roundCents(stdDev),
  };
}

function buildHistogram(values: readonly number[], binCount = 10): HistogramBin[] {
  if (values.length === 0) {
    return [];
  }
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (const v of values) {
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  if (maxVal <= minVal) {
    return [
      {
        start: roundCents(minVal),
        end: roundCents(maxVal),
        count: values.length,
        frequencyPct: 100,
      },
    ];
  }

  const width = (maxVal - minVal) / binCount;
  const counts = new Array<number>(binCount).fill(0);
  for (const v of values) {
    const rawIdx = Math.floor((v - minVal) / width);
    const idx = Math.min(Math.max(rawIdx, 0), binCount - 1);
    counts[idx] = (counts[idx] ?? 0) + 1;
  }

  const bins: HistogramBin[] = [];
  for (let i = 0; i < binCount; i += 1) {
    const count = counts[i] ?? 0;
    bins.push({
      start: roundCents(minVal + i * width),
      end: roundCents(minVal + (i + 1) * width),
      count,
      frequencyPct: roundCents((count / values.length) * 100),
    });
  }
  return bins;
}

/**
 * Runs a deterministic seeded Monte Carlo simulation across all configured uncertainties.
 */
export function runMonteCarlo(
  model: BusinessModel,
  opts?: MonteCarloOptions,
): MonteCarloResult {
  const iterations = Math.max(10, Math.floor(opts?.iterations ?? 1000));
  const seed = opts?.seed ?? 42;
  const scenario: ScenarioName = opts?.scenario ?? 'base';
  const rng = createSeededRng(seed);
  const unc = model.uncertainties;

  const horizonMonths = Math.max(1, Math.floor(model.financials.horizonMonths || 36));
  const arrValues: number[] = [];
  const cashValues: number[] = [];
  const ltvToCacValues: number[] = [];
  const runwayValues: number[] = [];
  const monthlyArrSamples: number[][] = Array.from({ length: horizonMonths }, () => []);
  const monthlyCashSamples: number[][] = Array.from({ length: horizonMonths }, () => []);
  let cashOutCount = 0;
  let breakEvenCount = 0;

  for (let i = 0; i < iterations; i += 1) {
    const overrides: DriverOverrides = {};

    if (unc.monthlyNewCustomers) {
      overrides.monthlyNewCustomers = Math.max(0, sampleDistribution(rng, unc.monthlyNewCustomers));
    }
    if (unc.monthlyCustomerGrowthRatePct) {
      overrides.monthlyCustomerGrowthRatePct = sampleDistribution(
        rng,
        unc.monthlyCustomerGrowthRatePct,
      );
    }
    if (unc.monthlyLogoChurnRatePct) {
      overrides.monthlyLogoChurnRatePct = Math.max(
        0,
        sampleDistribution(rng, unc.monthlyLogoChurnRatePct),
      );
    }
    if (unc.monthlyExpansionRatePct) {
      overrides.monthlyExpansionRatePct = Math.max(
        0,
        sampleDistribution(rng, unc.monthlyExpansionRatePct),
      );
    }
    if (unc.priceMultiplier) {
      overrides.priceMultiplier = Math.max(0.05, sampleDistribution(rng, unc.priceMultiplier));
    }
    if (unc.cac) {
      overrides.cac = Math.max(0, sampleDistribution(rng, unc.cac));
    }
    if (unc.cogsPctOfRevenue) {
      overrides.cogsPctOfRevenue = Math.min(
        99,
        Math.max(0, sampleDistribution(rng, unc.cogsPctOfRevenue)),
      );
    }

    const res = evaluateModel(model, { scenario, overrides });
    arrValues.push(res.metrics.endingArr);
    cashValues.push(res.endingCash);
    ltvToCacValues.push(res.metrics.ltvToCac);
    runwayValues.push(res.runwayMonths ?? res.horizonMonths * 2);
    for (let mIdx = 0; mIdx < res.monthlyRows.length; mIdx += 1) {
      const row = res.monthlyRows[mIdx];
      if (row) {
        monthlyArrSamples[mIdx]?.push(row.arr);
        monthlyCashSamples[mIdx]?.push(row.endingCash);
      }
    }
    if (res.cashOutMonth !== null) {
      cashOutCount += 1;
    }
    if (res.breakEvenMonth !== null) {
      breakEvenCount += 1;
    }
  }

  const monthlyFan: MonthlyMonteCarloFanPoint[] = [];
  for (let mIdx = 0; mIdx < horizonMonths; mIdx += 1) {
    const arrSorted = (monthlyArrSamples[mIdx] ?? []).sort((a, b) => a - b);
    const cashSorted = (monthlyCashSamples[mIdx] ?? []).sort((a, b) => a - b);
    const arrP10 = roundCents(percentile(arrSorted, 10));
    const arrP50 = Math.max(arrP10, roundCents(percentile(arrSorted, 50)));
    const arrP90 = Math.max(arrP50, roundCents(percentile(arrSorted, 90)));
    const cashP10 = roundCents(percentile(cashSorted, 10));
    const cashP50 = Math.max(cashP10, roundCents(percentile(cashSorted, 50)));
    const cashP90 = Math.max(cashP50, roundCents(percentile(cashSorted, 90)));
    monthlyFan.push({
      month: mIdx + 1,
      arrP10,
      arrP50,
      arrP90,
      cashP10,
      cashP50,
      cashP90,
    });
  }

  return {
    iterations,
    seed,
    scenario,
    endingArr: computeSummary(arrValues),
    endingCash: computeSummary(cashValues),
    ltvToCac: computeSummary(ltvToCacValues),
    runwayMonths: computeSummary(runwayValues),
    cashOutProbabilityPct: roundCents((cashOutCount / iterations) * 100),
    breakEvenProbabilityPct: roundCents((breakEvenCount / iterations) * 100),
    arrHistogram: buildHistogram(arrValues, 10),
    cashHistogram: buildHistogram(cashValues, 10),
    monthlyFan,
  };
}

/**
 * Runs one-at-a-time +/- swingPct sensitivity across 7 core drivers, sorted descending by absSwing.
 */
export function runTornadoSensitivity(
  model: BusinessModel,
  opts?: TornadoOptions,
): TornadoItem[] {
  const swingPct = Math.max(1, opts?.swingPct ?? 20);
  const targetMetric: SensitivityTargetMetric = opts?.targetMetric ?? 'endingArr';
  const scenario: ScenarioName = opts?.scenario ?? 'base';

  const baseProj = evaluateModel(model, { scenario });
  const baseOutput =
    extractMetric(baseProj, targetMetric) ?? baseProj.horizonMonths + 1;

  const drivers: TornadoDriverKey[] = [
    'monthlyNewCustomers',
    'monthlyCustomerGrowthRatePct',
    'monthlyLogoChurnRatePct',
    'monthlyExpansionRatePct',
    'priceMultiplier',
    'cac',
    'cogsPctOfRevenue',
  ];

  const items: TornadoItem[] = [];
  for (const driver of drivers) {
    const baseVal = getBaseDriverValue(model, driver);
    let lowVal: number;
    let highVal: number;

    if (Math.abs(baseVal) < 1e-6) {
      // Additive fallback when base driver is 0 (e.g., 0% growth/expansion)
      const delta = swingPct / 10;
      lowVal = driver === 'monthlyCustomerGrowthRatePct' ? -delta : 0;
      highVal = delta;
    } else {
      lowVal = baseVal * (1 - swingPct / 100);
      highVal = baseVal * (1 + swingPct / 100);
      if (driver !== 'monthlyCustomerGrowthRatePct') {
        lowVal = Math.max(0, lowVal);
      }
      if (driver === 'priceMultiplier') {
        lowVal = Math.max(0.05, lowVal);
      }
      if (driver === 'cogsPctOfRevenue') {
        highVal = Math.min(99, highVal);
      }
    }

    const lowProj = evaluateModel(model, {
      scenario,
      overrides: setDriverOverride({}, driver, lowVal),
    });
    const highProj = evaluateModel(model, {
      scenario,
      overrides: setDriverOverride({}, driver, highVal),
    });

    const lowOutput = roundCents(
      extractMetric(lowProj, targetMetric) ?? lowProj.horizonMonths + 1,
    );
    const highOutput = roundCents(
      extractMetric(highProj, targetMetric) ?? highProj.horizonMonths + 1,
    );
    const absSwing = roundCents(Math.abs(highOutput - lowOutput));

    items.push({
      driver,
      label: DRIVER_LABELS[driver],
      baseDriverValue: roundCents(baseVal),
      lowDriverValue: roundCents(lowVal),
      highDriverValue: roundCents(highVal),
      baseOutput: roundCents(baseOutput),
      lowOutput,
      highOutput,
      absSwing,
    });
  }

  return items.sort((a, b) => b.absSwing - a.absSwing);
}

/**
 * Evaluates a 2D grid across rowValues and colValues for two selected drivers.
 */
export function runSensitivityMatrix(
  model: BusinessModel,
  opts: SensitivityMatrixOptions,
): SensitivityMatrixResult {
  const targetMetric: SensitivityTargetMetric = opts.targetMetric ?? 'endingArr';
  const scenario: ScenarioName = opts.scenario ?? 'base';

  const matrix: (number | null)[][] = [];
  for (const rVal of opts.rowValues) {
    const row: (number | null)[] = [];
    for (const cVal of opts.colValues) {
      let overrides = setDriverOverride({}, opts.rowDriver, rVal);
      overrides = setDriverOverride(overrides, opts.colDriver, cVal);
      const proj = evaluateModel(model, { scenario, overrides });
      const val = extractMetric(proj, targetMetric);
      row.push(val !== null ? roundCents(val) : null);
    }
    matrix.push(row);
  }

  return {
    rowDriver: opts.rowDriver,
    colDriver: opts.colDriver,
    targetMetric,
    rowValues: [...opts.rowValues],
    colValues: [...opts.colValues],
    matrix,
  };
}

/**
 * Solves for the driver value needed to hit targetMetric == targetValue using bounded bisection.
 * Throws GoalSeekConvergenceError if targetValue is unreachable within bounds.
 */
export function solveGoalSeek(model: BusinessModel, opts: GoalSeekOptions): GoalSeekResult {
  const scenario: ScenarioName = opts.scenario ?? 'base';
  const tolerancePct = opts.tolerancePct ?? 0.1;
  const maxIterations = opts.maxIterations ?? 60;
  const [staticMin, staticMax] = DEFAULT_DRIVER_BOUNDS[opts.driver];
  let defaultMin = staticMin;
  let defaultMax = staticMax;
  if (opts.driver === 'cac') {
    const baseCac = model.financials.cac;
    defaultMin = Math.min(1, Math.max(0.01, baseCac * 0.05));
    defaultMax = Math.max(100_000, baseCac * 20);
  }
  const minBound = opts.minBound ?? defaultMin;
  const maxBound = opts.maxBound ?? defaultMax;

  if (maxBound <= minBound) {
    throw new GoalSeekConvergenceError('maxBound must be greater than minBound', {
      driver: opts.driver,
      minBound,
      maxBound,
    });
  }

  const evalAt = (driverVal: number): number => {
    const proj = evaluateModel(model, {
      scenario,
      overrides: setDriverOverride({}, opts.driver, driverVal),
    });
    const raw = extractMetric(proj, opts.targetMetric);
    if (raw === null) {
      // Only breakEvenMonth can be null (meaning never broke even within horizon)
      return proj.horizonMonths + 1;
    }
    return raw;
  };

  let lo = minBound;
  let hi = maxBound;
  let fLo = evalAt(lo);
  let fHi = evalAt(hi);

  const errLo = fLo - opts.targetValue;
  const errHi = fHi - opts.targetValue;

  const scale = Math.max(1, Math.abs(opts.targetValue));
  if (Math.abs(errLo) / scale <= tolerancePct / 100) {
    return {
      driver: opts.driver,
      targetMetric: opts.targetMetric,
      targetValue: opts.targetValue,
      solvedDriverValue: roundCents(lo),
      achievedValue: roundCents(fLo),
      errorPct: roundCents((Math.abs(errLo) / scale) * 100),
      iterations: 0,
      converged: true,
    };
  }
  if (Math.abs(errHi) / scale <= tolerancePct / 100) {
    return {
      driver: opts.driver,
      targetMetric: opts.targetMetric,
      targetValue: opts.targetValue,
      solvedDriverValue: roundCents(hi),
      achievedValue: roundCents(fHi),
      errorPct: roundCents((Math.abs(errHi) / scale) * 100),
      iterations: 0,
      converged: true,
    };
  }

  if (errLo * errHi > 0) {
    throw new GoalSeekConvergenceError(
      `Target ${opts.targetMetric}=${opts.targetValue} is outside achievable range [${roundCents(Math.min(fLo, fHi))}, ${roundCents(Math.max(fLo, fHi))}] for ${opts.driver} in [${minBound}, ${maxBound}]`,
      {
        driver: opts.driver,
        targetMetric: opts.targetMetric,
        targetValue: opts.targetValue,
        minAchievable: roundCents(Math.min(fLo, fHi)),
        maxAchievable: roundCents(Math.max(fLo, fHi)),
      },
    );
  }

  let bestX = (lo + hi) / 2;
  let bestF = evalAt(bestX);
  let iterationsUsed = 0;

  for (let iter = 1; iter <= maxIterations; iter += 1) {
    iterationsUsed = iter;
    const mid = (lo + hi) / 2;
    const fMid = evalAt(mid);
    const errMid = fMid - opts.targetValue;

    if (Math.abs(errMid) < Math.abs(bestF - opts.targetValue)) {
      bestX = mid;
      bestF = fMid;
    }

    const relErrPct = (Math.abs(errMid) / scale) * 100;
    if (relErrPct <= tolerancePct || Math.abs(hi - lo) <= 1e-7) {
      return {
        driver: opts.driver,
        targetMetric: opts.targetMetric,
        targetValue: opts.targetValue,
        solvedDriverValue: roundCents(mid),
        achievedValue: roundCents(fMid),
        errorPct: roundCents(relErrPct),
        iterations: iter,
        converged: true,
      };
    }

    if ((fLo - opts.targetValue) * errMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }

  const finalErrorPct = (Math.abs(bestF - opts.targetValue) / scale) * 100;
  if (finalErrorPct > Math.max(tolerancePct * 5, 1.0)) {
    throw new GoalSeekConvergenceError(
      `Goal seek failed to converge within ${maxIterations} iterations (error ${roundCents(finalErrorPct)}%)`,
      {
        driver: opts.driver,
        targetMetric: opts.targetMetric,
        targetValue: opts.targetValue,
        achievedValue: roundCents(bestF),
      },
    );
  }

  return {
    driver: opts.driver,
    targetMetric: opts.targetMetric,
    targetValue: opts.targetValue,
    solvedDriverValue: roundCents(bestX),
    achievedValue: roundCents(bestF),
    errorPct: roundCents(finalErrorPct),
    iterations: iterationsUsed,
    converged: true,
  };
}
