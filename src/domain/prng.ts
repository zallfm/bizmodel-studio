/**
 * Deterministic Seeded PRNG & Probability Distribution Samplers.
 * Uses Mulberry32 for reproducible Monte Carlo simulations.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { DistributionSpec } from './types.js';

/**
 * Creates a deterministic pseudo-random number generator in [0, 1) using Mulberry32.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Samples from a triangular distribution Triangular(min, mode, max) via inverse CDF.
 */
export function sampleTriangular(
  rng: () => number,
  min: number,
  mode: number,
  max: number,
): number {
  if (max <= min) {
    return min;
  }
  const clampedMode = Math.min(Math.max(mode, min), max);
  const u = rng();
  const fc = (clampedMode - min) / (max - min);
  if (u < fc) {
    return min + Math.sqrt(u * (max - min) * (clampedMode - min));
  }
  return max - Math.sqrt((1 - u) * (max - min) * (max - clampedMode));
}

function clampOptional(value: number, min?: number, max?: number): number {
  let out = value;
  if (min !== undefined && out < min) {
    out = min;
  }
  if (max !== undefined && out > max) {
    out = max;
  }
  return out;
}

/**
 * Samples from a Normal(mean, stdDev) distribution using Box-Muller transform.
 */
export function sampleNormal(
  rng: () => number,
  mean: number,
  stdDev: number,
  min?: number,
  max?: number,
): number {
  if (stdDev <= 0) {
    return clampOptional(mean, min, max);
  }
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return clampOptional(mean + z0 * stdDev, min, max);
}

/**
 * Samples from a LogNormal(mu, sigma) distribution where ln(X) ~ Normal(mu, sigma).
 */
export function sampleLogNormal(
  rng: () => number,
  mu: number,
  sigma: number,
  min?: number,
  max?: number,
): number {
  const normalDraw = sampleNormal(rng, mu, Math.max(0, sigma));
  return clampOptional(Math.exp(normalDraw), min, max);
}

/**
 * Samples from a typed DistributionSpec union.
 */
export function sampleDistribution(rng: () => number, spec: DistributionSpec): number {
  switch (spec.type) {
    case 'triangular':
      return sampleTriangular(rng, spec.min, spec.mode, spec.max);
    case 'normal':
      return sampleNormal(rng, spec.mean, spec.stdDev, spec.min, spec.max);
    case 'lognormal':
      return sampleLogNormal(rng, spec.mu, spec.sigma, spec.min, spec.max);
  }
}

/**
 * Computes linear-interpolated percentile (p in 0..100) from a pre-sorted ascending array.
 */
export function percentile(sortedValues: readonly number[], p: number): number {
  if (sortedValues.length === 0) {
    return 0;
  }
  if (sortedValues.length === 1) {
    return sortedValues[0] ?? 0;
  }
  const clampedP = Math.min(Math.max(p, 0), 100);
  const rank = (clampedP / 100) * (sortedValues.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const loVal = sortedValues[lo] ?? 0;
  const hiVal = sortedValues[hi] ?? loVal;
  if (lo === hi) {
    return loVal;
  }
  const frac = rank - lo;
  return loVal + frac * (hiVal - loVal);
}
