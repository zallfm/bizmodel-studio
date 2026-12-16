import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  CURRENCY_META,
  ModelValidationError,
  analyzePricing,
  convertModelCurrency,
  evaluateBusinessCase,
  evaluateCapTable,
  evaluateModel,
  exportBoardMemoMarkdown,
  exportCsvPack,
  exportSpecForgeBridge,
  exportStandaloneHtmlReport,
  getDefaultFxRate,
  isZeroDecimalCurrency,
  lintModel,
  parseActualsCsv,
  parseVanWestendorpCsv,
  roundCents,
  runMonteCarlo,
  runTornadoSensitivity,
  solveGoalSeek,
} from '../../src/domain/index.js';
import { ExcelJsWorkbookExporter } from '../../src/infrastructure/export/excel-exporter.js';
import { getTemplateModel } from '../../src/infrastructure/templates/builtin-templates.js';
import { createHealthySaasModel } from './fixtures.js';

function expectCloseRatio(idrValue: number, usdValue: number, fx = 16_000, tolPct = 0.005): void {
  if (Math.abs(usdValue) < 1e-6) {
    expect(Math.abs(idrValue)).toBeLessThan(1e-3);
    return;
  }
  const scaled = usdValue * fx;
  const relErr = Math.abs(idrValue - scaled) / Math.abs(scaled);
  expect(relErr).toBeLessThan(tolPct);
}

describe('Multi-Currency Engine, Scale Invariance & Formatting', () => {
  it('exposes CURRENCY_META, zero-decimal detection, and default FX rates', () => {
    expect(CURRENCY_META.USD.defaultRateFromUsd).toBe(1);
    expect(CURRENCY_META.IDR.defaultRateFromUsd).toBe(16_000);
    expect(CURRENCY_META.EUR.defaultRateFromUsd).toBe(0.92);
    expect(CURRENCY_META.GBP.defaultRateFromUsd).toBe(0.79);
    expect(CURRENCY_META.SGD.defaultRateFromUsd).toBe(1.34);
    expect(CURRENCY_META.AUD.defaultRateFromUsd).toBe(1.54);
    expect(CURRENCY_META.JPY.defaultRateFromUsd).toBe(155);

    expect(isZeroDecimalCurrency('IDR')).toBe(true);
    expect(isZeroDecimalCurrency('jpy')).toBe(true);
    expect(isZeroDecimalCurrency('USD')).toBe(false);
    expect(isZeroDecimalCurrency('EUR')).toBe(false);

    expect(getDefaultFxRate('USD', 'IDR')).toBe(16_000);
    expect(getDefaultFxRate('IDR', 'USD')).toBeCloseTo(1 / 16_000, 10);
    expect(getDefaultFxRate('EUR', 'IDR')).toBeCloseTo(16_000 / 0.92, 6);
    expect(getDefaultFxRate('USD', 'USD')).toBe(1);

    expect(() => getDefaultFxRate('XYZ', 'IDR')).toThrow(ModelValidationError);
    expect(() => getDefaultFxRate('', 'USD')).toThrow(ModelValidationError);
  });

  it('validates targetCurrency and fxRate, and supports scaleValues: false', () => {
    const usd = createHealthySaasModel();
    expect(() => convertModelCurrency(usd, '')).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, '  ')).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, 'idr')).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, 'US')).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, '123')).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, 'IDR', { fxRate: 0 })).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, 'IDR', { fxRate: -5 })).toThrow(ModelValidationError);
    expect(() => convertModelCurrency(usd, 'IDR', { fxRate: Number.NaN })).toThrow(
      ModelValidationError,
    );
    expect(() => convertModelCurrency(usd, 'IDR', { fxRate: Number.POSITIVE_INFINITY })).toThrow(
      ModelValidationError,
    );

    const relabeled = convertModelCurrency(usd, 'IDR', { scaleValues: false });
    expect(relabeled.metadata.currency).toBe('IDR');
    expect(relabeled.financials.cac).toBe(usd.financials.cac);
    expect(relabeled.financials.initialCash).toBe(usd.financials.initialCash);
    expect(relabeled.pricing.tiers[0]!.monthlyPrice).toBe(usd.pricing.tiers[0]!.monthlyPrice);
  });

  it('scales triggerMetric mrr vs customers, lognormal mu, fundraising, actuals, and leaves leanAccounting untouched', () => {
    const base = createHealthySaasModel();
    const enriched = {
      ...base,
      pricing: {
        ...base.pricing,
        tiers: base.pricing.tiers.map((t) => ({
          ...t,
          annualMonthlyEquivalent: Math.round(t.monthlyPrice * 0.85),
        })),
      },
      fundraising: [
        {
          ...base.fundraising[0]!,
          valuationCap: 10_000_000,
        },
      ],
      uncertainties: {
        ...base.uncertainties,
        cac: { type: 'lognormal' as const, mu: Math.log(450), sigma: 0.1, min: 300, max: 700 },
      },
      businessCase: {
        ...base.businessCase,
        oneTimeResidualValue: 50_000,
      },
      actuals: [
        {
          month: 1,
          period: '2026-01',
          newCustomers: 12,
          churnedCustomers: 1,
          endingCustomers: 41,
          mrr: 7_500,
          revenue: 7_500,
          cogs: 1_100,
          opex: 32_000,
          endingCash: 1_475_000,
        },
      ],
    };

    const idr = convertModelCurrency(enriched, 'IDR');
    expect(idr.metadata.currency).toBe('IDR');
    expect(idr.financials.horizonMonths).toBe(enriched.financials.horizonMonths);
    expect(idr.financials.initialCustomers).toBe(enriched.financials.initialCustomers);
    expect(idr.financials.monthlyLogoChurnRatePct).toBe(enriched.financials.monthlyLogoChurnRatePct);
    expect(idr.financials.variableCostPerCustomer).toBe(3 * 16_000);
    expect(idr.financials.rdOpexMonthly).toBe(2_000 * 16_000);
    expect(idr.financials.smOpexMonthly).toBe(1_500 * 16_000);
    expect(idr.financials.gaOpexMonthly).toBe(1_500 * 16_000);

    // Headcount: triggerMetric === 'mrr' scales triggerStep, triggerMetric === 'customers' does NOT
    const mrrRole = idr.headcount.roles.find((r) => r.triggerMetric === 'mrr')!;
    const custRole = idr.headcount.roles.find((r) => r.triggerMetric === 'customers')!;
    expect(mrrRole.baseAnnualSalary).toBe(140_000 * 16_000);
    expect(mrrRole.triggerStep).toBe(60_000 * 16_000);
    expect(custRole.baseAnnualSalary).toBe(110_000 * 16_000);
    expect(custRole.triggerStep).toBe(150);

    // Fundraising valuationCap
    expect(idr.fundraising[0]!.valuationCap).toBe(10_000_000 * 16_000);

    // Pricing annualMonthlyEquivalent & cogsPerUserMonthly
    expect(idr.pricing.tiers[0]!.annualMonthlyEquivalent).toBe(
      enriched.pricing.tiers[0]!.annualMonthlyEquivalent! * 16_000,
    );
    expect(idr.pricing.tiers[0]!.cogsPerUserMonthly).toBe(10 * 16_000);
    expect(idr.pricing.priceMultiplier).toBe(1.0);

    // LogNormal mu shifted by ln(16000), sigma unchanged, min/max scaled
    expect(idr.uncertainties.cac?.type).toBe('lognormal');
    if (idr.uncertainties.cac?.type === 'lognormal' && enriched.uncertainties.cac.type === 'lognormal') {
      expect(idr.uncertainties.cac.mu).toBe(roundCents(enriched.uncertainties.cac.mu + Math.log(16_000)));
      expect(idr.uncertainties.cac.sigma).toBe(0.1);
      expect(idr.uncertainties.cac.min).toBe(300 * 16_000);
      expect(idr.uncertainties.cac.max).toBe(700 * 16_000);
    }

    // Business case residual value
    expect(idr.businessCase.oneTimeResidualValue).toBe(50_000 * 16_000);

    // Actuals: monetary scaled, counts/month untouched
    expect(idr.actuals?.[0]!.month).toBe(1);
    expect(idr.actuals?.[0]!.newCustomers).toBe(12);
    expect(idr.actuals?.[0]!.churnedCustomers).toBe(1);
    expect(idr.actuals?.[0]!.endingCustomers).toBe(41);
    expect(idr.actuals?.[0]!.mrr).toBe(7_500 * 16_000);
    expect(idr.actuals?.[0]!.revenue).toBe(7_500 * 16_000);
    expect(idr.actuals?.[0]!.cogs).toBe(1_100 * 16_000);
    expect(idr.actuals?.[0]!.opex).toBe(32_000 * 16_000);
    expect(idr.actuals?.[0]!.endingCash).toBe(1_475_000 * 16_000);

    // LeanAccounting untouched
    expect(idr.leanAccounting).toEqual(enriched.leanAccounting);

    // Triangular & normal CAC distributions
    const triModel = convertModelCurrency(
      { ...base, uncertainties: { cac: { type: 'triangular', min: 300, mode: 450, max: 700 } } },
      'IDR',
    );
    expect(triModel.uncertainties.cac).toEqual({
      type: 'triangular',
      min: 300 * 16_000,
      mode: 450 * 16_000,
      max: 700 * 16_000,
    });
    const normModel = convertModelCurrency(
      { ...base, uncertainties: { cac: { type: 'normal', mean: 450, stdDev: 50, min: 250, max: 650 } } },
      'IDR',
    );
    expect(normModel.uncertainties.cac).toEqual({
      type: 'normal',
      mean: 450 * 16_000,
      stdDev: 50 * 16_000,
      min: 250 * 16_000,
      max: 650 * 16_000,
    });
  });

  it('maintains exact scale invariance USD -> IDR (16,000x) across all engines and invariant ratios/scores', () => {
    const usd = createHealthySaasModel();
    const idr = convertModelCurrency(usd, 'IDR');
    const FX = 16_000;

    const usdProj = evaluateModel(usd);
    const idrProj = evaluateModel(idr);

    // Monetary outputs scale by 16,000x
    expectCloseRatio(idrProj.metrics.endingArr, usdProj.metrics.endingArr, FX);
    expectCloseRatio(idrProj.metrics.endingMrr, usdProj.metrics.endingMrr, FX);
    expectCloseRatio(idrProj.endingCash, usdProj.endingCash, FX);
    expectCloseRatio(idrProj.metrics.ltv, usdProj.metrics.ltv, FX);
    expectCloseRatio(idrProj.metrics.cac, usdProj.metrics.cac, FX);
    expectCloseRatio(idrProj.metrics.paidCac, usdProj.metrics.paidCac, FX);
    expectCloseRatio(idrProj.metrics.blendedArpa, usdProj.metrics.blendedArpa, FX);

    // Ratios, percentages, months stay invariant
    expect(idrProj.metrics.endingCustomers).toBe(usdProj.metrics.endingCustomers);
    expect(idrProj.metrics.ltvToCac).toBeCloseTo(usdProj.metrics.ltvToCac, 1);
    expect(idrProj.metrics.cacPaybackMonths).toBeCloseTo(usdProj.metrics.cacPaybackMonths, 1);
    expect(idrProj.metrics.grossMarginPct).toBeCloseTo(usdProj.metrics.grossMarginPct, 2);
    expect(idrProj.metrics.nrrPct).toBeCloseTo(usdProj.metrics.nrrPct, 2);
    expect(idrProj.metrics.grrPct).toBeCloseTo(usdProj.metrics.grrPct, 2);
    expect(idrProj.metrics.ruleOf40).toBeCloseTo(usdProj.metrics.ruleOf40, 2);
    expect(idrProj.metrics.burnMultiple).toBeCloseTo(usdProj.metrics.burnMultiple, 2);
    expect(idrProj.breakEvenMonth).toBe(usdProj.breakEvenMonth);
    expect(idrProj.runwayMonths).toBe(usdProj.runwayMonths);
    expect(idrProj.metrics.totalEquityDilutionPct).toBeCloseTo(
      usdProj.metrics.totalEquityDilutionPct,
      2,
    );

    // Business Case: NPV scales 16,000x; IRR%, PI, ROI% invariant
    const usdBc = evaluateBusinessCase(usd);
    const idrBc = evaluateBusinessCase(idr);
    expectCloseRatio(idrBc.base.npv, usdBc.base.npv, FX);
    expect(idrBc.base.irrPct).toBeCloseTo(usdBc.base.irrPct!, 1);
    expect(idrBc.base.profitabilityIndex).toBeCloseTo(usdBc.base.profitabilityIndex, 2);
    expect(idrBc.base.roiPct).toBeCloseTo(usdBc.base.roiPct, 1);
    expect(idrBc.decision).toBe(usdBc.decision);

    // Cap Table: monetary values scale 16,000x; dilution % invariant
    const usdCap = evaluateCapTable(usd);
    const idrCap = evaluateCapTable(idr);
    expectCloseRatio(idrCap.totalRaised, usdCap.totalRaised, FX);
    expectCloseRatio(
      idrCap.snapshots[1]!.postMoneyValuation,
      usdCap.snapshots[1]!.postMoneyValuation,
      FX,
    );
    expectCloseRatio(idrCap.finalBreakdown[0]!.impliedValue, usdCap.finalBreakdown[0]!.impliedValue, FX);
    expect(idrCap.totalFounderDilutionPct).toBeCloseTo(usdCap.totalFounderDilutionPct, 2);

    // Van Westendorp: PMC, OPP, IPP, PME scale 16,000x
    const usdPricing = analyzePricing(usd.pricing);
    const idrPricing = analyzePricing(idr.pricing);
    expectCloseRatio(idrPricing.vanWestendorp!.pmc, usdPricing.vanWestendorp!.pmc, FX);
    expectCloseRatio(idrPricing.vanWestendorp!.opp, usdPricing.vanWestendorp!.opp, FX);
    expectCloseRatio(idrPricing.vanWestendorp!.ipp, usdPricing.vanWestendorp!.ipp, FX);
    expectCloseRatio(idrPricing.vanWestendorp!.pme, usdPricing.vanWestendorp!.pme, FX);
    expect(idrPricing.pricePositionStatus).toBe(usdPricing.pricePositionStatus);

    // Monte Carlo P50: ARR and Cash P50 scale 16,000x (allow tiny lognormal mu 2-decimal rounding for cash)
    const usdMc = runMonteCarlo(usd, { iterations: 120, seed: 42 });
    const idrMc = runMonteCarlo(idr, { iterations: 120, seed: 42 });
    expectCloseRatio(idrMc.endingArr.p50, usdMc.endingArr.p50, FX);
    expectCloseRatio(idrMc.endingCash.p50, usdMc.endingCash.p50, FX);

    // Tornado: absSwing scales 16,000x
    const usdTornado = runTornadoSensitivity(usd, { targetMetric: 'endingArr' });
    const idrTornado = runTornadoSensitivity(idr, { targetMetric: 'endingArr' });
    expect(idrTornado[0]!.driver).toBe(usdTornado[0]!.driver);
    expectCloseRatio(idrTornado[0]!.absSwing, usdTornado[0]!.absSwing, FX);

    // Lint Score remains 100
    const usdLint = lintModel(usd, { monteCarloIterations: 100, seed: 42 });
    const idrLint = lintModel(idr, { monteCarloIterations: 100, seed: 42 });
    expect(usdLint.score).toBe(100);
    expect(idrLint.score).toBe(100);
  });

  it('converges Goal-Seek on driver=cac in IDR scale (~7,680,000) without custom bounds', () => {
    const tplUsd = getTemplateModel('b2b-saas-plg')!;
    const tplIdr = convertModelCurrency(tplUsd, 'IDR');
    expect(tplIdr.financials.cac).toBe(7_680_000);

    const res = solveGoalSeek(tplIdr, {
      driver: 'cac',
      targetMetric: 'ltvToCac',
      targetValue: 5.0,
    });
    expect(res.converged).toBe(true);
    expect(res.achievedValue).toBeCloseTo(5.0, 1);
    expect(res.solvedDriverValue).toBeGreaterThan(100_000);
  });

  it('parses US and Indonesian thousand-dot Rp/currency CSV formats cleanly', () => {
    const csv = [
      'month,period,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash',
      '1,2026-01,15,1,44,"Rp 1,500,000",Rp 1.500.000,IDR 500.000,Rp1.200.000,"IDR 25,000,000"',
      '2,2026-02,18,1,61,€1.200.000,£950000,S$ 100000,A$ 200000,¥24000000',
    ].join('\n');

    const actuals = parseActualsCsv(csv);
    expect(actuals).toHaveLength(2);
    expect(actuals[0]!.mrr).toBe(1_500_000);
    expect(actuals[0]!.revenue).toBe(1_500_000);
    expect(actuals[0]!.cogs).toBe(500_000);
    expect(actuals[0]!.opex).toBe(1_200_000);
    expect(actuals[0]!.endingCash).toBe(25_000_000);
    expect(actuals[1]!.mrr).toBe(1_200_000);
    expect(actuals[1]!.revenue).toBe(950_000);
    expect(actuals[1]!.cogs).toBe(100_000);
    expect(actuals[1]!.opex).toBe(200_000);
    expect(actuals[1]!.endingCash).toBe(24_000_000);

    const vwCsv = [
      'tooCheap,cheap,expensive,tooExpensive',
      'Rp 500.000,"Rp 1,000,000",IDR 2.000.000,IDR 3.000.000',
    ].join('\n');
    const vw = parseVanWestendorpCsv(vwCsv);
    expect(vw[0]!.tooCheap).toBe(500_000);
    expect(vw[0]!.cheap).toBe(1_000_000);
    expect(vw[0]!.expensive).toBe(2_000_000);
    expect(vw[0]!.tooExpensive).toBe(3_000_000);
  });

  it('formats zero-decimal IDR/JPY in exporters and applies IDR Excel format across all sheets', async () => {
    const idr = convertModelCurrency(createHealthySaasModel(), 'IDR');
    const proj = evaluateModel(idr);
    const lint = lintModel(idr, { projection: proj, monteCarloIterations: 50 });
    const pricing = analyzePricing(idr.pricing);
    const bc = evaluateBusinessCase(idr);
    const capTable = evaluateCapTable(idr);
    const scenarioComparison = {
      bear: evaluateModel(idr, { scenario: 'bear' }),
      base: proj,
      bull: evaluateModel(idr, { scenario: 'bull' }),
    };

    const memo = exportBoardMemoMarkdown(idr, proj, lint);
    expect(memo).toContain('Rp ');
    expect(memo).toContain('**Currency**: IDR');

    const html = exportStandaloneHtmlReport(idr, proj, lint);
    expect(html).toContain('Currency: IDR');
    expect(html).toContain('Rp ');

    const csvPack = exportCsvPack(idr, proj, pricing);
    expect(csvPack.summaryCsv).toContain('currency,IDR');

    const sf = exportSpecForgeBridge(idr, proj, bc);
    expect(sf.businessCaseMd).toContain('IDR');
    expect(sf.kpiContextYaml).toContain('currency: "IDR"');

    const exporter = new ExcelJsWorkbookExporter();
    const bytes = await exporter.exportWorkbook({
      model: idr,
      projection: proj,
      scenarioComparison,
      capTable,
      businessCase: bc,
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer as ArrayBuffer);

    const expectedFmt = '"Rp "#,##0;("Rp "#,##0);"-"';
    const summary = wb.getWorksheet('Summary')!;
    const pnl = wb.getWorksheet('36Mo_PnL')!;
    const cohorts = wb.getWorksheet('Cohorts')!;
    const cap = wb.getWorksheet('Cap_Table')!;
    const bcSheet = wb.getWorksheet('Business_Case')!;

    expect(summary.getCell('B5').numFmt).toBe(expectedFmt); // Ending ARR
    expect(summary.getCell('B14').numFmt).toBe(expectedFmt); // Ending Cash
    expect(summary.getCell('B23').numFmt).toBe(expectedFmt); // Unit Economics Blended ARPA
    expect(summary.getCell('B26').numFmt).toBe(expectedFmt); // Unit Economics LTV
    expect(pnl.getCell('C2').numFmt).toBe(expectedFmt); // MRR
    expect(pnl.getCell('T2').numFmt).toBe(expectedFmt); // Ending Cash
    expect(cohorts.getCell('B2').numFmt).toBe(expectedFmt); // Beginning MRR
    expect(cap.getCell('I2').numFmt).toBe(expectedFmt); // Amount Raised
    expect(bcSheet.getCell('B2').numFmt).toBe(expectedFmt); // CapEx
  });

  it('scales 3-statement monetary inputs and maintains ratio invariance USD <-> IDR', () => {
    const usd = createHealthySaasModel('three-stmt-fx');
    usd.openingRetainedEarnings = 75_000;
    usd.workingCapital = {
      dsoDays: 30,
      dioDays: 45,
      dpoDays: 30,
      openingAr: 15_000,
      openingInventory: 10_000,
      openingAp: 8_000,
    };
    usd.capex = {
      openingNetPpe: 200_000,
      openingPpeRemainingMonths: 40,
      maintenanceCapexPctOfRevenue: 2,
      fixedMonthlyMaintenanceCapex: 1_000,
      defaultUsefulLifeMonths: 48,
      depreciationMethod: 'straight_line',
      growthCapexEvents: [
        { id: 'g1', name: 'Line 2', month: 6, amount: 120_000, usefulLifeMonths: 36 },
      ],
    };
    usd.debtFacilities = [
      {
        id: 'tl1',
        name: 'Term',
        type: 'term_loan',
        openingBalance: 150_000,
        annualInterestRatePct: 8,
        termMonths: 36,
        amortizationType: 'straight_line',
      },
      {
        id: 'rcf1',
        name: 'Revolver',
        type: 'revolver',
        annualInterestRatePct: 10,
        revolverLimit: 250_000,
        minimumCashBuffer: 100_000,
      },
    ];
    usd.taxConfig = {
      regime: 'indonesia_psak46',
      openingNolBalance: 30_000,
      recognizeDta: true,
      cashInterestRatePct: 3,
    };

    const FX = 16_000;
    const idr = convertModelCurrency(usd, 'IDR');
    expect(idr.openingRetainedEarnings).toBe(75_000 * FX);
    expect(idr.workingCapital?.dsoDays).toBe(30);
    expect(idr.workingCapital?.openingAr).toBe(15_000 * FX);
    expect(idr.workingCapital?.openingInventory).toBe(10_000 * FX);
    expect(idr.workingCapital?.openingAp).toBe(8_000 * FX);
    expect(idr.capex?.openingNetPpe).toBe(200_000 * FX);
    expect(idr.capex?.fixedMonthlyMaintenanceCapex).toBe(1_000 * FX);
    expect(idr.capex?.growthCapexEvents?.[0]?.amount).toBe(120_000 * FX);
    expect(idr.debtFacilities?.[0]?.openingBalance).toBe(150_000 * FX);
    expect(idr.debtFacilities?.[1]?.revolverLimit).toBe(250_000 * FX);
    expect(idr.debtFacilities?.[1]?.minimumCashBuffer).toBe(100_000 * FX);
    expect(idr.taxConfig?.openingNolBalance).toBe(30_000 * FX);

    const usdProj = evaluateModel(usd);
    const idrProj = evaluateModel(idr);

    expect(idrProj.corporateMetrics.isBalanced).toBe(true);
    expect(idrProj.corporateMetrics.cashConversionCycleDays).toBe(
      usdProj.corporateMetrics.cashConversionCycleDays,
    );
    expectCloseRatio(
      idrProj.corporateMetrics.totalCapex,
      usdProj.corporateMetrics.totalCapex,
      FX,
    );
    expectCloseRatio(
      idrProj.corporateMetrics.totalDepreciation,
      usdProj.corporateMetrics.totalDepreciation,
      FX,
    );
    expectCloseRatio(
      idrProj.corporateMetrics.endingNetPpe,
      usdProj.corporateMetrics.endingNetPpe,
      FX,
    );
    expectCloseRatio(
      idrProj.corporateMetrics.endingTotalDebt,
      usdProj.corporateMetrics.endingTotalDebt,
      FX,
    );
    expectCloseRatio(
      idrProj.corporateMetrics.totalFcff,
      usdProj.corporateMetrics.totalFcff,
      FX,
    );

    if (usdProj.corporateMetrics.dscr !== null && idrProj.corporateMetrics.dscr !== null) {
      expect(idrProj.corporateMetrics.dscr).toBeCloseTo(usdProj.corporateMetrics.dscr, 1);
    }
    if (
      usdProj.corporateMetrics.interestCoverage !== null &&
      idrProj.corporateMetrics.interestCoverage !== null
    ) {
      expect(idrProj.corporateMetrics.interestCoverage).toBeCloseTo(
        usdProj.corporateMetrics.interestCoverage,
        1,
      );
    }
    if (
      usdProj.corporateMetrics.currentRatio !== null &&
      idrProj.corporateMetrics.currentRatio !== null
    ) {
      expect(idrProj.corporateMetrics.currentRatio).toBeCloseTo(
        usdProj.corporateMetrics.currentRatio,
        1,
      );
    }
  });
});
