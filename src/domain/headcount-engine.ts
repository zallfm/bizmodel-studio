/**
 * Headcount & Payroll Engine with start-month gating, annual raise compounding,
 * fully-loaded multiplier, and milestone-based hiring triggers.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { roundCents } from './financial-math.js';
import type { Department, HeadcountConfig, HeadcountRole } from './types.js';

export interface HeadcountTriggerMetrics {
  mrr: number;
  customers: number;
}

export interface MonthlyPayrollResult {
  month: number;
  totalHeadcount: number;
  totalPayroll: number;
  headcountByDept: Record<Department, number>;
  payrollByDept: Record<Department, number>;
}

/**
 * Computes active headcount for a single role in a given 1-based month.
 */
export function calculateRoleHeadcount(
  role: HeadcountRole,
  month: number,
  metrics: HeadcountTriggerMetrics,
): number {
  if (month < role.startMonth) {
    return 0;
  }
  const maxCap = role.maxCount ?? Infinity;
  if (role.triggerMetric && role.triggerStep !== undefined && role.triggerStep > 0) {
    const metricVal = role.triggerMetric === 'mrr' ? metrics.mrr : metrics.customers;
    const triggered = role.baseCount + Math.floor(Math.max(0, metricVal) / role.triggerStep);
    return Math.max(0, Math.min(maxCap, triggered));
  }
  return Math.max(0, Math.min(maxCap, role.baseCount));
}

/**
 * Computes monthly department-level headcount and fully-loaded payroll.
 */
export function calculateMonthlyPayroll(
  config: HeadcountConfig,
  month: number,
  metrics: HeadcountTriggerMetrics,
): MonthlyPayrollResult {
  const headcountByDept: Record<Department, number> = {
    'R&D': 0,
    'S&M': 0,
    'G&A': 0,
    COGS: 0,
  };
  const payrollByDept: Record<Department, number> = {
    'R&D': 0,
    'S&M': 0,
    'G&A': 0,
    COGS: 0,
  };

  const yearsElapsed = Math.max(0, Math.floor((month - 1) / 12));
  const raiseFactor = Math.pow(1 + Math.max(0, config.annualRaisePct) / 100, yearsElapsed);
  const loadedMultiplier = Math.max(1, config.fullyLoadedMultiplier);

  for (const role of config.roles) {
    const count = calculateRoleHeadcount(role, month, metrics);
    if (count <= 0) continue;
    const monthlySalary = (Math.max(0, role.baseAnnualSalary) / 12) * raiseFactor;
    const roleCost = roundCents(count * monthlySalary * loadedMultiplier);
    headcountByDept[role.department] += count;
    payrollByDept[role.department] = roundCents(payrollByDept[role.department] + roleCost);
  }

  const totalHeadcount =
    headcountByDept['R&D'] +
    headcountByDept['S&M'] +
    headcountByDept['G&A'] +
    headcountByDept.COGS;
  const totalPayroll = roundCents(
    payrollByDept['R&D'] +
      payrollByDept['S&M'] +
      payrollByDept['G&A'] +
      payrollByDept.COGS,
  );

  return {
    month,
    totalHeadcount,
    totalPayroll,
    headcountByDept,
    payrollByDept,
  };
}
