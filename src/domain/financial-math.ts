/**
 * Pure Financial Mathematics Primitives (NPV, IRR, Payback, PI, CAGR).
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { InvalidCashFlowError } from './errors.js';

/**
 * Rounds a number to 2 decimal places (cents), normalizing -0 to 0.
 */
export function roundCents(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function validateCashFlows(cashFlows: readonly number[]): void {
  if (cashFlows.length === 0) {
    throw new InvalidCashFlowError('Cash flow series cannot be empty');
  }
  for (let i = 0; i < cashFlows.length; i += 1) {
    const val = cashFlows[i];
    if (val === undefined || !Number.isFinite(val)) {
      throw new InvalidCashFlowError(`Cash flow at period ${i} must be a finite number`);
    }
  }
}

/**
 * Computes Net Present Value for periodic cash flows starting at t=0.
 * @param discountRate Periodic discount rate as decimal (e.g. 0.12 for 12%).
 * @param cashFlows Cash flow series [CF0, CF1, ..., CFn].
 */
export function calculateNpv(discountRate: number, cashFlows: readonly number[]): number {
  validateCashFlows(cashFlows);
  if (!Number.isFinite(discountRate) || discountRate <= -1) {
    throw new InvalidCashFlowError('Discount rate must be finite and greater than -1');
  }
  let npv = 0;
  for (let t = 0; t < cashFlows.length; t += 1) {
    const cf = cashFlows[t] ?? 0;
    npv += cf / Math.pow(1 + discountRate, t);
  }
  return roundCents(npv);
}

function rawNpv(rate: number, cashFlows: readonly number[]): number {
  let npv = 0;
  for (let t = 0; t < cashFlows.length; t += 1) {
    const cf = cashFlows[t] ?? 0;
    npv += cf / Math.pow(1 + rate, t);
  }
  return npv;
}

function rawNpvDerivative(rate: number, cashFlows: readonly number[]): number {
  let deriv = 0;
  for (let t = 1; t < cashFlows.length; t += 1) {
    const cf = cashFlows[t] ?? 0;
    deriv -= (t * cf) / Math.pow(1 + rate, t + 1);
  }
  return deriv;
}

/**
 * Computes Internal Rate of Return (as a decimal, e.g. 0.25 = 25%) using
 * Newton-Raphson with a bounded Bisection fallback. Returns null if no root exists.
 */
export function calculateIrr(
  cashFlows: readonly number[],
  options?: { maxIterations?: number | undefined; tolerance?: number | undefined },
): number | null {
  validateCashFlows(cashFlows);
  let hasPositive = false;
  let hasNegative = false;
  for (const cf of cashFlows) {
    if (cf > 0) hasPositive = true;
    if (cf < 0) hasNegative = true;
  }
  if (!hasPositive || !hasNegative) {
    return null;
  }

  const maxIterations = options?.maxIterations ?? 100;
  const tolerance = options?.tolerance ?? 1e-7;
  const minRate = -0.99;
  const maxRate = 10.0;

  // Phase 1: Newton-Raphson from multiple standard initial guesses
  const initialGuesses = [0.1, 0.25, 0.0, -0.2, 0.5];
  for (const guess of initialGuesses) {
    let rate = guess;
    for (let iter = 0; iter < maxIterations; iter += 1) {
      const f = rawNpv(rate, cashFlows);
      if (Math.abs(f) <= tolerance) {
        return rate;
      }
      const df = rawNpvDerivative(rate, cashFlows);
      if (!Number.isFinite(df) || Math.abs(df) < 1e-12) {
        break;
      }
      const next = rate - f / df;
      if (!Number.isFinite(next) || next <= minRate || next > maxRate) {
        break;
      }
      if (Math.abs(next - rate) <= tolerance && Math.abs(rawNpv(next, cashFlows)) <= 1e-4) {
        return next;
      }
      rate = next;
    }
  }

  // Phase 2: Scan for sign-change bracket + bounded Bisection fallback
  const steps = 200;
  let prevRate = -0.95;
  let prevVal = rawNpv(prevRate, cashFlows);
  if (Math.abs(prevVal) <= tolerance) {
    return prevRate;
  }

  let loBracket: number | null = null;
  let hiBracket: number | null = null;
  let loVal = 0;

  for (let i = 1; i <= steps; i += 1) {
    const r = -0.95 + ((maxRate - -0.95) * i) / steps;
    const val = rawNpv(r, cashFlows);
    if (Math.abs(val) <= tolerance) {
      return r;
    }
    if ((prevVal < 0 && val > 0) || (prevVal > 0 && val < 0)) {
      loBracket = prevRate;
      hiBracket = r;
      loVal = prevVal;
      break;
    }
    prevRate = r;
    prevVal = val;
  }

  if (loBracket === null || hiBracket === null) {
    return null;
  }

  let lo = loBracket;
  let hi = hiBracket;
  for (let iter = 0; iter < maxIterations; iter += 1) {
    const mid = (lo + hi) / 2;
    const midVal = rawNpv(mid, cashFlows);
    if (Math.abs(midVal) <= tolerance || Math.abs(hi - lo) <= tolerance) {
      return mid;
    }
    if ((loVal < 0 && midVal < 0) || (loVal > 0 && midVal > 0)) {
      lo = mid;
      loVal = midVal;
    } else {
      hi = mid;
    }
  }

  return (lo + hi) / 2;
}

/**
 * Computes simple payback period in months (with fractional interpolation).
 * If initialInvestment is provided (> 0), monthlyNetFlows[0] represents Month 1.
 * Otherwise monthlyNetFlows[0] is treated as Period 0.
 */
export function calculatePaybackMonths(
  monthlyNetFlows: readonly number[],
  initialInvestment?: number,
): number | null {
  if (monthlyNetFlows.length === 0) {
    return null;
  }

  if (initialInvestment !== undefined) {
    if (initialInvestment <= 0) {
      return 0;
    }
    let cumulative = -initialInvestment;
    for (let i = 0; i < monthlyNetFlows.length; i += 1) {
      const flow = monthlyNetFlows[i] ?? 0;
      const prev = cumulative;
      cumulative += flow;
      if (cumulative >= 0) {
        if (flow <= 0) {
          return i + 1;
        }
        return roundCents(i + -prev / flow);
      }
    }
    return null;
  }

  let cumulative = monthlyNetFlows[0] ?? 0;
  let sawDeficit = cumulative < 0;
  if (!sawDeficit && cumulative >= 0) {
    return 0;
  }
  for (let i = 1; i < monthlyNetFlows.length; i += 1) {
    const flow = monthlyNetFlows[i] ?? 0;
    const prev = cumulative;
    cumulative += flow;
    if (cumulative < 0) {
      sawDeficit = true;
    }
    if (sawDeficit && prev < 0 && cumulative >= 0) {
      if (flow <= 0) {
        return i;
      }
      return roundCents(i - 1 + -prev / flow);
    }
  }
  return null;
}

/**
 * Computes discounted payback period in years for annual cash flows [CF0, CF1, ...].
 */
export function calculateDiscountedPaybackYears(
  discountRate: number,
  cashFlows: readonly number[],
): number | null {
  validateCashFlows(cashFlows);
  if (!Number.isFinite(discountRate) || discountRate <= -1) {
    throw new InvalidCashFlowError('Discount rate must be finite and greater than -1');
  }
  let cumPv = cashFlows[0] ?? 0;
  if (cumPv >= 0) {
    return 0;
  }
  for (let t = 1; t < cashFlows.length; t += 1) {
    const cf = cashFlows[t] ?? 0;
    const pv = cf / Math.pow(1 + discountRate, t);
    const prev = cumPv;
    cumPv += pv;
    if (prev < 0 && cumPv >= 0) {
      if (pv <= 0) {
        return t;
      }
      return roundCents(t - 1 + -prev / pv);
    }
  }
  return null;
}

/**
 * Computes Profitability Index = PV(future flows t>=1) / |CF0|.
 */
export function calculateProfitabilityIndex(
  discountRate: number,
  cashFlows: readonly number[],
): number {
  validateCashFlows(cashFlows);
  if (!Number.isFinite(discountRate) || discountRate <= -1) {
    throw new InvalidCashFlowError('Discount rate must be finite and greater than -1');
  }
  const cf0 = cashFlows[0] ?? 0;
  if (cf0 >= 0) {
    throw new InvalidCashFlowError('Profitability Index requires a negative initial cash flow (CF0 < 0)');
  }
  let pvFuture = 0;
  for (let t = 1; t < cashFlows.length; t += 1) {
    const cf = cashFlows[t] ?? 0;
    pvFuture += cf / Math.pow(1 + discountRate, t);
  }
  return roundCents(pvFuture / Math.abs(cf0));
}

/**
 * Computes Compound Annual Growth Rate (CAGR) as a decimal.
 */
export function calculateCagr(
  beginValue: number,
  endValue: number,
  periods: number,
): number | null {
  if (
    !Number.isFinite(beginValue) ||
    !Number.isFinite(endValue) ||
    !Number.isFinite(periods) ||
    beginValue <= 0 ||
    endValue < 0 ||
    periods <= 0
  ) {
    return null;
  }
  return Math.pow(endValue / beginValue, 1 / periods) - 1;
}
