import { describe, expect, it } from 'vitest';
import {
  createSeededRng,
  percentile,
  sampleDistribution,
  sampleLogNormal,
  sampleNormal,
  sampleTriangular,
} from '../../src/domain/index.js';

describe('PRNG & Probability Distributions', () => {
  it('createSeededRng is deterministic for the same seed and diverges for different seeds', () => {
    const rngA = createSeededRng(42);
    const rngB = createSeededRng(42);
    const rngC = createSeededRng(99);

    const seqA = Array.from({ length: 10 }, () => rngA());
    const seqB = Array.from({ length: 10 }, () => rngB());
    const seqC = Array.from({ length: 10 }, () => rngC());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('sampleTriangular stays bounded within [min, max] and centers near mode', () => {
    const rng = createSeededRng(123);
    const samples = Array.from({ length: 500 }, () => sampleTriangular(rng, 10, 20, 40));
    for (const s of samples) {
      expect(s).toBeGreaterThanOrEqual(10);
      expect(s).toBeLessThanOrEqual(40);
    }
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    // Expected mean of Triangular(10, 20, 40) = (10+20+40)/3 = 23.33
    expect(mean).toBeGreaterThan(21);
    expect(mean).toBeLessThan(26);
    expect(sampleTriangular(rng, 5, 5, 5)).toBe(5);
  });

  it('sampleNormal and sampleLogNormal respect clamps and sampleDistribution dispatches all types', () => {
    const rng = createSeededRng(7);
    const norm = Array.from({ length: 300 }, () => sampleNormal(rng, 100, 15, 60, 140));
    expect(norm.every((v) => v >= 60 && v <= 140)).toBe(true);

    const logn = Array.from({ length: 300 }, () => sampleLogNormal(rng, Math.log(50), 0.2, 10, 200));
    expect(logn.every((v) => v >= 10 && v <= 200)).toBe(true);

    expect(sampleDistribution(rng, { type: 'triangular', min: 1, mode: 2, max: 3 })).toBeGreaterThanOrEqual(1);
    expect(sampleDistribution(rng, { type: 'normal', mean: 50, stdDev: 0 })).toBe(50);
    expect(sampleDistribution(rng, { type: 'lognormal', mu: 0, sigma: 0 })).toBeCloseTo(1, 6);
  });

  it('percentile interpolates sorted arrays accurately', () => {
    const sorted = [10, 20, 30, 40, 50];
    expect(percentile(sorted, 0)).toBe(10);
    expect(percentile(sorted, 50)).toBe(30);
    expect(percentile(sorted, 25)).toBe(20);
    expect(percentile(sorted, 100)).toBe(50);
    expect(percentile([], 50)).toBe(0);
    expect(percentile([42], 75)).toBe(42);
  });
});
