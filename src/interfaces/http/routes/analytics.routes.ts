/**
 * REST Routes for Evaluation, Scenarios, Linter, Simulations, Pricing,
 * Business Case, Lean Accounting, Actuals CSV, and Multi-Format Exports.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../../composition-root.js';
import {
  type BusinessModel,
  type DriverOverrides,
  ModelValidationError,
  type ScenarioName,
  type SensitivityTargetMetric,
  type TornadoDriverKey,
  analyzePricing,
  applyDriverOverrides,
  calculateActualsVariance,
  evaluateBusinessCase,
  evaluateModel,
  exportBoardMemoMarkdown,
  exportCsvPack,
  exportDriverMermaidGraph,
  exportSpecForgeBridge,
  exportStandaloneHtmlReport,
  lintModel,
  parseActualsCsv,
  parseVanWestendorpCsv,
  roundCents,
} from '../../../domain/index.js';
import {
  assertValidSlug,
  validateDriverOverrides,
} from '../../../infrastructure/storage/model-schema-validator.js';

function parseScenarioParam(raw?: string): ScenarioName {
  if (raw === undefined || raw === '') return 'base';
  if (raw === 'bear' || raw === 'base' || raw === 'bull') return raw;
  throw new ModelValidationError(`Invalid scenario '${raw}'. Expected one of: bear, base, bull`);
}

function parseBooleanParam(raw?: string | boolean): boolean {
  return raw === true || raw === 'true';
}

function getDriverBaseValue(model: BusinessModel, driver: TornadoDriverKey): number {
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

function buildDriverRange(
  model: BusinessModel,
  driver: TornadoDriverKey,
  steps: number,
): number[] {
  const count = Math.min(9, Math.max(3, Math.floor(steps)));
  const base = getDriverBaseValue(model, driver);
  const values: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const ratio = -0.4 + (0.8 * i) / (count - 1);
    let val =
      Math.abs(base) < 1e-6
        ? ratio * 5
        : base * (1 + ratio);
    if (driver !== 'monthlyCustomerGrowthRatePct') {
      val = Math.max(0, val);
    }
    if (driver === 'priceMultiplier') {
      val = Math.max(0.1, val);
    }
    if (driver === 'cogsPctOfRevenue') {
      val = Math.min(95, val);
    }
    values.push(roundCents(val));
  }
  return values;
}

export async function registerAnalyticsRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.post<{
    Params: { id: string };
    Body: { scenario?: ScenarioName; overrides?: DriverOverrides } | undefined;
  }>('/api/v1/models/:id/evaluate', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const model = await ctx.manageModels.get(id);
    const scenario = parseScenarioParam(request.body?.scenario);
    const overrides = validateDriverOverrides(request.body?.overrides);
    const effectiveModel = applyDriverOverrides(model, overrides);
    const projection = await ctx.evaluateModel.execute(model, { scenario, overrides });
    const businessCase = evaluateBusinessCase(effectiveModel);
    const lint = lintModel(effectiveModel, {
      scenario,
      projection,
      businessCase,
      monteCarloIterations: 150,
      seed: 42,
    });
    return { projection, lint, businessCase };
  });

  app.get<{ Params: { id: string } }>(
    '/api/v1/models/:id/scenarios',
    async (request) => {
      const id = assertValidSlug(request.params.id, 'model');
      return ctx.evaluateModel.compareScenarios(id);
    },
  );

  app.get<{
    Params: { id: string };
    Querystring: { scenario?: ScenarioName; blendActuals?: string | boolean };
  }>('/api/v1/models/:id/statements', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const scenario = parseScenarioParam(request.query?.scenario);
    const blendActuals = parseBooleanParam(request.query?.blendActuals);
    const model = await ctx.manageModels.get(id);
    const projection = evaluateModel(model, {
      scenario,
      overrides: blendActuals ? { blendActuals: true } : undefined,
    });
    return {
      modelId: model.metadata.id,
      scenario: projection.scenario,
      currency: model.metadata.currency,
      horizonMonths: projection.horizonMonths,
      corporateMetrics: projection.corporateMetrics,
      monthlyRows: projection.monthlyRows,
    };
  });

  app.get<{ Params: { id: string } }>('/api/v1/models/:id/lint', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    return ctx.evaluateModel.lint(id);
  });

  app.post<{
    Params: { id: string };
    Body: { iterations?: number; seed?: number; scenario?: ScenarioName } | undefined;
  }>('/api/v1/models/:id/simulate/monte-carlo', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    return ctx.runSimulations.monteCarlo(id, {
      iterations: request.body?.iterations,
      seed: request.body?.seed,
      scenario: request.body?.scenario,
    });
  });

  app.post<{
    Params: { id: string };
    Body:
      | {
          swingPct?: number;
          targetMetric?: SensitivityTargetMetric;
          scenario?: ScenarioName;
        }
      | undefined;
  }>('/api/v1/models/:id/simulate/tornado', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const targetMetric: SensitivityTargetMetric =
      request.body?.targetMetric ?? 'endingArr';
    const items = await ctx.runSimulations.tornado(id, {
      swingPct: request.body?.swingPct,
      targetMetric,
      scenario: request.body?.scenario,
    });
    return { targetMetric, items };
  });

  app.post<{
    Params: { id: string };
    Body:
      | {
          rowDriver?: TornadoDriverKey;
          colDriver?: TornadoDriverKey;
          rowValues?: number[];
          colValues?: number[];
          steps?: number;
          targetMetric?: SensitivityTargetMetric;
          scenario?: ScenarioName;
        }
      | undefined;
  }>('/api/v1/models/:id/simulate/matrix', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const model = await ctx.manageModels.get(id);
    const rowDriver = request.body?.rowDriver ?? 'monthlyNewCustomers';
    const colDriver = request.body?.colDriver ?? 'monthlyLogoChurnRatePct';
    const steps = request.body?.steps ?? 5;
    const rowValues =
      request.body?.rowValues && request.body.rowValues.length > 0
        ? request.body.rowValues
        : buildDriverRange(model, rowDriver, steps);
    const colValues =
      request.body?.colValues && request.body.colValues.length > 0
        ? request.body.colValues
        : buildDriverRange(model, colDriver, steps);

    return ctx.runSimulations.matrix(model, {
      rowDriver,
      colDriver,
      rowValues,
      colValues,
      targetMetric: request.body?.targetMetric,
      scenario: request.body?.scenario,
    });
  });

  app.post<{
    Params: { id: string };
    Body: {
      driver: TornadoDriverKey;
      targetMetric: SensitivityTargetMetric;
      targetValue: number;
      minBound?: number;
      maxBound?: number;
      scenario?: ScenarioName;
    };
  }>('/api/v1/models/:id/simulate/goal-seek', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const body = request.body;
    if (!body || !body.driver || !body.targetMetric || typeof body.targetValue !== 'number') {
      throw new ModelValidationError(
        'goal-seek requires driver, targetMetric, and numeric targetValue',
      );
    }
    return ctx.runSimulations.goalSeek(id, {
      driver: body.driver,
      targetMetric: body.targetMetric,
      targetValue: body.targetValue,
      minBound: body.minBound,
      maxBound: body.maxBound,
      scenario: body.scenario,
    });
  });

  app.post<{
    Params: { id: string };
    Body: { priceMultiplier?: number } | undefined;
  }>('/api/v1/models/:id/pricing/analyze', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    return ctx.analyzePricing.analyze(id, request.body?.priceMultiplier);
  });

  app.post<{
    Params: { id: string };
    Body: { csv?: string; persist?: boolean };
  }>('/api/v1/models/:id/pricing/survey-csv', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const csv = request.body?.csv;
    if (typeof csv !== 'string') {
      throw new ModelValidationError('Request body must include string field "csv"');
    }
    if (request.body?.persist === false) {
      const model = await ctx.manageModels.get(id);
      const survey = parseVanWestendorpCsv(csv);
      return analyzePricing({ ...model.pricing, vanWestendorpSurvey: survey });
    }
    return ctx.analyzePricing.importVanWestendorpCsv(id, csv);
  });

  app.get<{ Params: { id: string } }>(
    '/api/v1/models/:id/business-case',
    async (request) => {
      const id = assertValidSlug(request.params.id, 'model');
      return ctx.evaluateBusinessCase.execute(id);
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/models/:id/lean-accounting',
    async (request) => {
      const id = assertValidSlug(request.params.id, 'model');
      return ctx.evaluateLeanAccounting.execute(id);
    },
  );

  app.post<{
    Params: { id: string };
    Body: { csv?: string; persist?: boolean; scenario?: ScenarioName };
  }>('/api/v1/models/:id/actuals-csv', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const csv = request.body?.csv;
    if (typeof csv !== 'string') {
      throw new ModelValidationError('Request body must include string field "csv"');
    }
    const scenario = request.body?.scenario ?? 'base';
    if (request.body?.persist === false) {
      const model = await ctx.manageModels.get(id);
      const actuals = parseActualsCsv(csv);
      const projection = evaluateModel(model, { scenario });
      return calculateActualsVariance(projection, actuals);
    }
    const report = await ctx.evaluateModel.importActualsCsv(id, csv);
    if (scenario !== 'base') {
      const model = await ctx.manageModels.get(id);
      const projection = evaluateModel(model, { scenario });
      return calculateActualsVariance(projection, model.actuals ?? []);
    }
    return report;
  });

  app.get<{
    Params: { id: string };
    Querystring: { scenario?: ScenarioName; blendActuals?: string | boolean };
  }>('/api/v1/models/:id/actuals-variance', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const scenario = parseScenarioParam(request.query?.scenario);
    const blendActuals = parseBooleanParam(request.query?.blendActuals);
    const model = await ctx.manageModels.get(id);
    const projection = evaluateModel(model, {
      scenario,
      overrides: blendActuals ? { blendActuals: true } : undefined,
    });
    return calculateActualsVariance(projection, model.actuals ?? []);
  });

  app.get<{
    Params: { id: string };
    Querystring: { initialOptionPoolPct?: string | number };
  }>('/api/v1/models/:id/cap-table', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const rawPool = request.query?.initialOptionPoolPct;
    const initialOptionPoolPct = rawPool !== undefined ? Number(rawPool) : 10;
    if (!Number.isFinite(initialOptionPoolPct) || initialOptionPoolPct < 0 || initialOptionPoolPct > 99) {
      throw new ModelValidationError('initialOptionPoolPct must be a finite number between 0 and 99');
    }
    return ctx.evaluateModel.evaluateCapTable(id, initialOptionPoolPct);
  });

  app.get<{
    Params: { id: string };
    Querystring: { scenario?: ScenarioName; blendActuals?: string | boolean };
  }>('/api/v1/models/:id/export/xlsx', async (request, reply) => {
    const id = assertValidSlug(request.params.id, 'model');
    const scenario = parseScenarioParam(request.query?.scenario);
    const blendActuals = parseBooleanParam(request.query?.blendActuals);
    const bytes = await ctx.evaluateModel.exportExcel(id, {
      scenario,
      overrides: blendActuals ? { blendActuals: true } : undefined,
    });
    return reply
      .header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      .header('Content-Disposition', `attachment; filename="${id}-${scenario}.xlsx"`)
      .send(Buffer.from(bytes));
  });

  app.get<{
    Params: { id: string; format: string };
    Querystring: { scenario?: ScenarioName; blendActuals?: string | boolean };
  }>('/api/v1/models/:id/export/:format', async (request, reply) => {
    const id = assertValidSlug(request.params.id, 'model');
    const format = request.params.format.toLowerCase();
    const scenario = parseScenarioParam(request.query?.scenario);
    const blendActuals = parseBooleanParam(request.query?.blendActuals);
    if (format === 'xlsx') {
      const bytes = await ctx.evaluateModel.exportExcel(id, {
        scenario,
        overrides: blendActuals ? { blendActuals: true } : undefined,
      });
      return reply
        .header(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        .header('Content-Disposition', `attachment; filename="${id}-${scenario}.xlsx"`)
        .send(Buffer.from(bytes));
    }
    const model = await ctx.manageModels.get(id);
    const projection = evaluateModel(model, {
      scenario,
      overrides: blendActuals ? { blendActuals: true } : undefined,
    });

    switch (format) {
      case 'memo': {
        const content = exportBoardMemoMarkdown(model, projection);
        return { format: 'memo', files: { 'BOARD_MEMO.md': content } };
      }
      case 'html': {
        const content = exportStandaloneHtmlReport(model, projection);
        return { format: 'html', files: { 'report.html': content } };
      }
      case 'csv': {
        const pack = exportCsvPack(model, projection, analyzePricing(model.pricing));
        return {
          format: 'csv',
          files: {
            'pnl.csv': pack.pnlCsv,
            'cohorts.csv': pack.cohortsCsv,
            'pricing.csv': pack.pricingCsv,
            'summary.csv': pack.summaryCsv,
            'balance-sheet.csv': pack.balanceSheetCsv,
            'cash-flow.csv': pack.cashFlowCsv,
          },
        };
      }
      case 'specforge': {
        const bc = await ctx.evaluateBusinessCase.execute(model);
        const lean = await ctx.evaluateLeanAccounting.execute(model);
        const sf = exportSpecForgeBridge(model, projection, bc, lean);
        return {
          format: 'specforge',
          files: {
            'business-case.md': sf.businessCaseMd,
            'kpi-context.yaml': sf.kpiContextYaml,
          },
        };
      }
      case 'mermaid': {
        const tornado = await ctx.runSimulations.tornado(model, { scenario });
        const content = exportDriverMermaidGraph(model, tornado);
        return { format: 'mermaid', files: { 'drivers.mmd': content } };
      }
      default:
        throw new ModelValidationError(
          `Unsupported export format '${format}'. Expected one of: memo, html, csv, specforge, mermaid`,
        );
    }
  });
}
