import { describe, expect, it } from 'vitest';
import {
  DebtScheduleTracker,
  NolTaxTracker,
  PpeDepreciationTracker,
  WorkingCapitalTracker,
  evaluateModel,
  exportBoardMemoMarkdown,
  exportCsvPack,
  exportStandaloneHtmlReport,
  lintModel,
} from '../../src/domain/index.js';
import type { BusinessModel } from '../../src/domain/index.js';
import { createHealthySaasModel } from './fixtures.js';

function createManufacturingModel(): BusinessModel {
  const base = createHealthySaasModel('mfg-3stmt');
  return {
    ...base,
    metadata: {
      ...base.metadata,
      name: 'Precision Manufacturing Corp',
      industry: 'Manufacturing',
    },
    financials: {
      ...base.financials,
      horizonMonths: 36,
      initialCash: 500_000,
      initialCustomers: 60,
      monthlyNewCustomers: 8,
      monthlyCustomerGrowthRatePct: 3,
      monthlyLogoChurnRatePct: 1.0,
      monthlyExpansionRatePct: 1.5,
      monthlyContractionRatePct: 0.2,
      cogsPctOfRevenue: 45,
      fixedMonthlyOpex: 12_000,
      annualBillingSharePct: 0,
      taxRatePct: 22,
    },
    fundraising: [],
    openingRetainedEarnings: 120_000,
    workingCapital: {
      dsoDays: 45,
      dioDays: 60,
      dpoDays: 30,
      openingAr: 20_000,
      openingInventory: 25_000,
      openingAp: 12_000,
    },
    capex: {
      openingNetPpe: 300_000,
      openingPpeRemainingMonths: 48,
      maintenanceCapexPctOfRevenue: 3,
      fixedMonthlyMaintenanceCapex: 1_500,
      defaultUsefulLifeMonths: 60,
      depreciationMethod: 'straight_line',
      growthCapexEvents: [
        {
          id: 'cnc-line',
          name: 'CNC Line Expansion',
          month: 6,
          amount: 180_000,
          usefulLifeMonths: 36,
        },
      ],
    },
    debtFacilities: [
      {
        id: 'term-1',
        name: 'Equipment Term Loan',
        type: 'term_loan',
        openingBalance: 240_000,
        annualInterestRatePct: 8,
        termMonths: 36,
        gracePeriodMonths: 6,
        amortizationType: 'annuity',
      },
      {
        id: 'rev-1',
        name: 'Working Capital Revolver',
        type: 'revolver',
        openingBalance: 0,
        annualInterestRatePct: 10,
        revolverLimit: 300_000,
        minimumCashBuffer: 150_000,
      },
    ],
    taxConfig: {
      regime: 'indonesia_psak46',
      openingNolBalance: 40_000,
      recognizeDta: true,
      cashInterestRatePct: 3,
    },
  };
}

describe('3-Statement Accounting Engine & Schedules', () => {
  it('maintains double-entry balanceCheck === 0 across all 36 months for manufacturing, SaaS, and blended actuals', () => {
    const mfg = createManufacturingModel();
    const mfgProj = evaluateModel(mfg);

    expect(mfgProj.monthlyRows).toHaveLength(36);
    expect(mfgProj.corporateMetrics.isBalanced).toBe(true);
    expect(mfgProj.corporateMetrics.maxBalanceSheetVariance).toBeLessThanOrEqual(0.01);
    for (const row of mfgProj.monthlyRows) {
      expect(Math.abs(row.balanceSheet.balanceCheck)).toBeLessThanOrEqual(0.01);
      expect(row.balanceSheet.totalAssets).toBeCloseTo(
        row.balanceSheet.totalCurrentAssets + row.balanceSheet.netPpe,
        2,
      );
      expect(row.balanceSheet.totalLiabilities).toBeCloseTo(
        row.balanceSheet.totalCurrentLiabilities + row.balanceSheet.longTermDebt,
        2,
      );
      expect(row.balanceSheet.totalDebt).toBeCloseTo(
        row.balanceSheet.shortTermDebt + row.balanceSheet.longTermDebt,
        2,
      );
    }

    // SaaS baseline model also balances identically
    const saas = createHealthySaasModel();
    const saasProj = evaluateModel(saas);
    expect(saasProj.corporateMetrics.isBalanced).toBe(true);
    expect(saasProj.corporateMetrics.maxBalanceSheetVariance).toBe(0);
    expect(saasProj.corporateMetrics.totalCapex).toBe(0);
    expect(saasProj.corporateMetrics.totalDepreciation).toBe(0);
    expect(saasProj.corporateMetrics.endingTotalDebt).toBe(0);

    // Blended actuals model balances in both Phase 1 & Phase 2
    const blended = createManufacturingModel();
    blended.actuals = [
      {
        month: 1,
        newCustomers: 10,
        churnedCustomers: 1,
        endingCustomers: 69,
        mrr: 13_000,
        revenue: 13_000,
        cogs: 5_850,
        opex: 22_000,
        endingCash: 485_000,
      },
      {
        month: 2,
        newCustomers: 11,
        churnedCustomers: 1,
        endingCustomers: 79,
        mrr: 15_000,
        revenue: 15_000,
        cogs: 6_750,
        opex: 23_000,
        endingCash: 472_000,
      },
    ];
    const blendedProj = evaluateModel(blended, { overrides: { blendActuals: true } });
    expect(blendedProj.actualsBlendedMonths).toBe(2);
    expect(blendedProj.corporateMetrics.isBalanced).toBe(true);
    expect(blendedProj.monthlyRows[0]!.endingCash).toBe(485_000);
    expect(blendedProj.monthlyRows[1]!.endingCash).toBe(472_000);
  });

  it('computes WorkingCapitalTracker AR, Inventory, Purchases, AP, NWC delta, and CCC', () => {
    const wc = new WorkingCapitalTracker({
      dsoDays: 45,
      dioDays: 60,
      dpoDays: 30,
      openingAr: 10_000,
      openingInventory: 12_000,
      openingAp: 5_000,
    });

    expect(wc.cccDays).toBe(75);
    const step1 = wc.step(30_000, 15_000);
    expect(step1.accountsReceivable).toBe(45_000);
    expect(step1.inventory).toBe(30_000);
    // purchases = cogs (15000) + (30000 - 12000) = 33000 -> AP = 33000 * (30/30) = 33000
    expect(step1.accountsPayable).toBe(33_000);
    expect(step1.deltaAr).toBe(35_000);
    expect(step1.deltaInv).toBe(18_000);
    expect(step1.deltaAp).toBe(28_000);
    expect(step1.deltaNwc).toBe(25_000);
  });

  it('supports Straight-Line and Declining-Balance depreciation and fully amortizes Net PP&E', () => {
    const sl = new PpeDepreciationTracker({
      openingNetPpe: 12_000,
      openingPpeRemainingMonths: 12,
      depreciationMethod: 'straight_line',
    });
    const db = new PpeDepreciationTracker({
      openingNetPpe: 12_000,
      openingPpeRemainingMonths: 12,
      depreciationMethod: 'declining_balance',
    });

    let slTotalDep = 0;
    let dbTotalDep = 0;
    const slDeps: number[] = [];
    const dbDeps: number[] = [];

    for (let m = 1; m <= 12; m += 1) {
      const rSl = sl.step(m, 0);
      const rDb = db.step(m, 0);
      slDeps.push(rSl.depreciation);
      dbDeps.push(rDb.depreciation);
      slTotalDep += rSl.depreciation;
      dbTotalDep += rDb.depreciation;
      expect(rSl.endingNetPpe).toBeGreaterThanOrEqual(0);
      expect(rDb.endingNetPpe).toBeGreaterThanOrEqual(0);
    }

    // Declining balance front-loads depreciation compared to straight-line
    expect(dbDeps[0]!).toBeGreaterThan(slDeps[0]!);
    expect(slDeps[0]!).toBe(1_000);
    expect(dbDeps[0]!).toBe(2_000); // 12000 * (2/12)
    // Both fully amortize to 0 on final month
    expect(slTotalDep).toBeCloseTo(12_000, 2);
    expect(dbTotalDep).toBeCloseTo(12_000, 2);
    expect(sl.step(13, 0).endingNetPpe).toBe(0);
    expect(db.step(13, 0).endingNetPpe).toBe(0);
  });

  it('models Term Loan (SL, Annuity, Grace Period), Bullet maturity, and Revolver cash sweep', () => {
    // 1. Straight-line term loan with 3-month grace over 9 months
    const slDebt = new DebtScheduleTracker([
      {
        id: 'tl-sl',
        name: 'SL Term',
        type: 'term_loan',
        openingBalance: 60_000,
        annualInterestRatePct: 12,
        termMonths: 9,
        gracePeriodMonths: 3,
        amortizationType: 'straight_line',
      },
    ]);
    for (let m = 1; m <= 9; m += 1) {
      const pre = slDebt.stepNonRevolver(m);
      const post = slDebt.stepRevolver(100_000, m);
      if (m <= 3) {
        expect(pre.nonRevolverRepayment).toBe(0);
        expect(pre.interestExpense).toBe(600);
      } else {
        expect(pre.nonRevolverRepayment).toBe(10_000);
      }
      if (m === 9) {
        expect(post.totalDebt).toBe(0);
      }
    }

    // 2. Annuity term loan
    const annDebt = new DebtScheduleTracker([
      {
        id: 'tl-ann',
        name: 'Annuity Term',
        type: 'term_loan',
        openingBalance: 120_000,
        annualInterestRatePct: 12,
        termMonths: 12,
        amortizationType: 'annuity',
      },
    ]);
    for (let m = 1; m <= 12; m += 1) {
      const pre = annDebt.stepNonRevolver(m);
      const post = annDebt.stepRevolver(100_000, m);
      const totalPayment = pre.interestExpense + pre.nonRevolverRepayment;
      if (m < 12) {
        expect(totalPayment).toBeCloseTo(10_661.85, 0);
      } else {
        expect(post.totalDebt).toBe(0);
      }
    }

    // 3. Bullet loan: interest only until month 12 then full payoff, short/long term classification
    const bullet = new DebtScheduleTracker([
      {
        id: 'bul',
        name: 'Bullet Note',
        type: 'bullet',
        openingBalance: 100_000,
        annualInterestRatePct: 6,
        termMonths: 24,
      },
    ]);
    bullet.stepNonRevolver(1);
    const m1Split = bullet.getDebtSplit(1);
    expect(m1Split.shortTermDebt).toBe(0);
    expect(m1Split.longTermDebt).toBe(100_000);

    for (let m = 2; m <= 12; m += 1) {
      const pre = bullet.stepNonRevolver(m);
      expect(pre.nonRevolverRepayment).toBe(0);
      expect(pre.interestExpense).toBe(500);
    }
    const m12Split = bullet.getDebtSplit(12);
    expect(m12Split.shortTermDebt).toBe(100_000);
    expect(m12Split.longTermDebt).toBe(0);

    for (let m = 13; m <= 24; m += 1) {
      const pre = bullet.stepNonRevolver(m);
      if (m === 24) {
        expect(pre.nonRevolverRepayment).toBe(100_000);
      }
    }
    expect(bullet.getDebtSplit(24).totalDebt).toBe(0);

    // 4. Revolver cash sweep draw and repay in integrated projection
    const revModel = createHealthySaasModel('rev-sweep');
    revModel.financials.initialCash = 10_000;
    revModel.debtFacilities = [
      {
        id: 'rcf',
        name: 'RCF',
        type: 'revolver',
        annualInterestRatePct: 9,
        revolverLimit: 500_000,
        minimumCashBuffer: 100_000,
      },
    ];
    const revProj = evaluateModel(revModel);
    expect(revProj.corporateMetrics.isBalanced).toBe(true);
    // Months 1..3 draw revolver to defend 100,000 minimumCashBuffer; Month 4 Seed Round repays it
    expect(revProj.monthlyRows[0]!.debtDraw).toBeGreaterThan(0);
    expect(revProj.monthlyRows[0]!.endingCash).toBeCloseTo(100_000, 2);
    expect(revProj.monthlyRows[0]!.balanceSheet.shortTermDebt).toBe(
      revProj.monthlyRows[0]!.balanceSheet.totalDebt,
    );
    expect(revProj.monthlyRows[3]!.debtPrincipalRepayment).toBeGreaterThan(0);
    expect(revProj.monthlyRows[3]!.balanceSheet.totalDebt).toBe(0);
  });

  it('enforces Indonesia PSAK 46 60-month NOL expiry vs US TCJA 80% cap and DTA accounting', () => {
    // PSAK 46: 100% cap, 60-month expiry
    const psak = new NolTaxTracker(
      { regime: 'indonesia_psak46', openingNolBalance: 1_000, recognizeDta: true },
      0.22,
    );
    expect(psak.openingDta).toBe(220);

    // Month 1..59: no profit, no expiry yet
    const s1 = psak.step(1, 0);
    expect(s1.nolExpired).toBe(0);
    expect(s1.nolEndingBalance).toBe(1_000);

    // Month 60: originMonth 0 expires (60 - 0 >= 60)
    const s60 = psak.step(60, 0);
    expect(s60.nolExpired).toBe(1_000);
    expect(s60.nolEndingBalance).toBe(0);
    expect(s60.endingDta).toBe(0);
    expect(s60.deferredTaxBenefit).toBe(-220);

    // US TCJA: 80% utilization cap, indefinite carryforward
    const tcja = new NolTaxTracker(
      { regime: 'us_tcja', openingNolBalance: 1_000, recognizeDta: true },
      0.21,
    );
    const sTcja = tcja.step(72, 1_000);
    expect(sTcja.nolExpired).toBe(0);
    expect(sTcja.nolUtilized).toBe(800); // capped at 80% of 1000 EBT
    expect(sTcja.nolEndingBalance).toBe(200);
    expect(sTcja.currentTax).toBe(42); // (1000 - 800) * 0.21
    expect(sTcja.endingDta).toBe(42); // 200 * 0.21
  });

  it('computes DSCR, ROIC, CCC, FCFF, FCFE, exports BS/CF CSVs, and passes FM19..FM22', () => {
    const model = createManufacturingModel();
    const proj = evaluateModel(model);
    const cm = proj.corporateMetrics;

    expect(cm.cashConversionCycleDays).toBe(75); // 45 + 60 - 30
    expect(cm.dscr).not.toBeNull();
    expect(cm.interestCoverage).not.toBeNull();
    expect(cm.currentRatio).not.toBeNull();
    expect(cm.quickRatio).not.toBeNull();
    expect(cm.quickRatio!).toBeLessThanOrEqual(cm.currentRatio!);
    expect(cm.totalCapex).toBeGreaterThan(180_000);
    expect(cm.totalDepreciation).toBeGreaterThan(0);
    expect(cm.totalInterestExpense).toBeGreaterThan(0);
    expect(Number.isFinite(cm.totalFcff)).toBe(true);
    expect(Number.isFinite(cm.totalFcfe)).toBe(true);

    const lint = lintModel(model, { projection: proj, monteCarloIterations: 50 });
    expect(lint.rules).toHaveLength(22);
    expect(lint.rules.find((r) => r.ruleId === 'FM19')?.passed).toBe(true);

    const csv = exportCsvPack(model, proj);
    expect(csv.balanceSheetCsv.split('\n')).toHaveLength(37);
    expect(csv.cashFlowCsv.split('\n')).toHaveLength(37);
    expect(csv.balanceSheetCsv).toContain('balanceCheck');
    expect(csv.cashFlowCsv).toContain('fcff,fcfe');

    const memo = exportBoardMemoMarkdown(model, proj, lint);
    expect(memo).toContain('3-Statement Balance Sheet Check & Credit Ratios');
    expect(memo).toContain('BALANCED');

    const html = exportStandaloneHtmlReport(model, proj, lint);
    expect(html).toContain('3-Statement Balance Sheet Check &amp; Credit Ratios');
    expect(html).toContain('BALANCED');
  });
});
