import { describe, expect, it } from 'vitest';
import { calculateMonthlyPayroll, calculateRoleHeadcount } from '../../src/domain/index.js';
import type { HeadcountConfig } from '../../src/domain/index.js';

describe('Headcount & Payroll Engine', () => {
  const config: HeadcountConfig = {
    fullyLoadedMultiplier: 1.25,
    annualRaisePct: 10,
    roles: [
      {
        id: 'eng',
        title: 'Engineer',
        department: 'R&D',
        baseAnnualSalary: 120000,
        startMonth: 1,
        baseCount: 1,
        triggerMetric: 'mrr',
        triggerStep: 25000,
        maxCount: 4,
      },
      {
        id: 'ae',
        title: 'AE',
        department: 'S&M',
        baseAnnualSalary: 96000,
        startMonth: 4,
        baseCount: 1,
        triggerMetric: 'customers',
        triggerStep: 100,
        maxCount: 3,
      },
      {
        id: 'ga',
        title: 'Ops',
        department: 'G&A',
        baseAnnualSalary: 84000,
        startMonth: 1,
        baseCount: 1,
      },
      {
        id: 'cogs',
        title: 'Support',
        department: 'COGS',
        baseAnnualSalary: 60000,
        startMonth: 2,
        baseCount: 1,
      },
    ],
  };

  it('gates roles by startMonth and applies milestone triggers capped at maxCount', () => {
    const ae = config.roles[1]!;
    expect(calculateRoleHeadcount(ae, 3, { mrr: 50000, customers: 250 })).toBe(0);
    expect(calculateRoleHeadcount(ae, 4, { mrr: 50000, customers: 250 })).toBe(3); // capped at maxCount=3

    const eng = config.roles[0]!;
    expect(calculateRoleHeadcount(eng, 1, { mrr: 49999, customers: 10 })).toBe(2); // 1 + floor(49999/25000)
    expect(calculateRoleHeadcount(eng, 1, { mrr: 50000, customers: 10 })).toBe(3);
  });

  it('compounds annual raises every 12 months with fullyLoadedMultiplier by department', () => {
    const m1 = calculateMonthlyPayroll(config, 1, { mrr: 0, customers: 0 });
    expect(m1.headcountByDept).toEqual({ 'R&D': 1, 'S&M': 0, 'G&A': 1, COGS: 0 });
    // Eng: 120k/12 * 1.25 = 12,500; Ops: 84k/12 * 1.25 = 8,750
    expect(m1.payrollByDept['R&D']).toBe(12500);
    expect(m1.payrollByDept['G&A']).toBe(8750);
    expect(m1.totalPayroll).toBe(21250);

    // Month 13 => 1 annual raise of 10%
    const m13 = calculateMonthlyPayroll(config, 13, { mrr: 0, customers: 0 });
    expect(m13.payrollByDept['R&D']).toBe(13750);
    expect(m13.payrollByDept['G&A']).toBe(9625);

    // Month 25 => 2 compounded annual raises (1.1^2 = 1.21)
    const m25 = calculateMonthlyPayroll(config, 25, { mrr: 0, customers: 0 });
    expect(m25.payrollByDept['R&D']).toBe(15125);
  });
});
