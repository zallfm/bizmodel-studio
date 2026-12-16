import { describe, expect, it } from 'vitest';
import {
  InvalidCashFlowError,
  calculateCagr,
  calculateDiscountedPaybackYears,
  calculateIrr,
  calculateNpv,
  calculatePaybackMonths,
  calculateProfitabilityIndex,
  roundCents,
} from '../../src/domain/index.js';

describe('Financial Mathematics Primitives', () => {
  it('roundCents rounds cleanly and normalizes negative zero', () => {
    expect(roundCents(12.345)).toBe(12.35);
    expect(roundCents(-0.0001)).toBe(0);
    expect(Object.is(roundCents(-0.0001), -0)).toBe(false);
    expect(roundCents(Number.NaN)).toBe(0);
  });

  it('calculateNpv computes exact discounted cash flow value', () => {
    const npv = calculateNpv(0.1, [-1000, 400, 400, 400, 400]);
    // PV = -1000 + 400/1.1 + 400/1.21 + 400/1.331 + 400/1.4641 = 267.95
    expect(npv).toBeCloseTo(267.95, 2);
    expect(() => calculateNpv(0.1, [])).toThrow(InvalidCashFlowError);
    expect(() => calculateNpv(-1, [-100, 200])).toThrow(InvalidCashFlowError);
  });

  it('calculateIrr solves IRR via Newton-Raphson & Bisection and returns null when no sign change', () => {
    const irr = calculateIrr([-1000, 400, 400, 400, 400]);
    expect(irr).not.toBeNull();
    expect(irr!).toBeCloseTo(0.2186, 3);
    expect(calculateNpv(irr!, [-1000, 400, 400, 400, 400])).toBeCloseTo(0, 1);

    // Non-monotonic / steep negative-to-positive test
    const irrBisect = calculateIrr([-5000, -1000, 2000, 3500, 4500]);
    expect(irrBisect).not.toBeNull();
    expect(calculateNpv(irrBisect!, [-5000, -1000, 2000, 3500, 4500])).toBeCloseTo(0, 1);

    // All positive or all negative => null
    expect(calculateIrr([100, 200, 300])).toBeNull();
    expect(calculateIrr([-100, -200])).toBeNull();
  });

  it('calculatePaybackMonths, DiscountedPaybackYears, PI, and CAGR work accurately', () => {
    expect(calculatePaybackMonths([250, 250, 500, 500], 1000)).toBe(3);
    expect(calculatePaybackMonths([100, 100], 1000)).toBeNull();
    expect(calculatePaybackMonths([-100, 50, 100])).toBe(1.5);

    const discPayback = calculateDiscountedPaybackYears(0.1, [-1000, 600, 600, 600]);
    expect(discPayback).not.toBeNull();
    expect(discPayback!).toBeGreaterThan(1);
    expect(discPayback!).toBeLessThan(2);

    const pi = calculateProfitabilityIndex(0.1, [-1000, 400, 400, 400, 400]);
    expect(pi).toBeCloseTo(1.27, 2);

    const cagr = calculateCagr(100, 200, 3);
    expect(cagr).not.toBeNull();
    expect(cagr!).toBeCloseTo(0.2599, 3);
    expect(calculateCagr(0, 200, 3)).toBeNull();
  });
});
