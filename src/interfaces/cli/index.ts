#!/usr/bin/env node
/**
 * bizmodel-studio CLI (15 Commands):
 * init, list, eval, scenarios, lint, simulate, tornado, matrix, goalseek,
 * pricing, case, captable, lean, export, actuals, skills, ai, mcp, ui.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { type AppContext, createAppContext } from '../../composition-root.js';
import {
  type AiAdvisoryMode,
  type BusinessModel,
  type GoalSeekTargetMetric,
  ModelNotFoundError,
  ModelValidationError,
  type ScenarioName,
  type SensitivityTargetMetric,
  type TornadoDriverKey,
  analyzePricing,
  calculateActualsVariance,
  compareScenarios,
  evaluateBusinessCase,
  evaluateCapTable,
  evaluateLeanAccounting,
  evaluateModel,
  exportBoardMemoMarkdown,
  exportCsvPack,
  exportDriverMermaidGraph,
  exportSpecForgeBridge,
  exportStandaloneHtmlReport,
  lintModel,
  parseActualsCsv,
  parseSkillMarkdown,
  parseVanWestendorpCsv,
  roundCents,
  runMonteCarlo,
  runSensitivityMatrix,
  runTornadoSensitivity,
  solveGoalSeek,
} from '../../domain/index.js';
import type { ByokProvider } from '../../infrastructure/llm/byok-ai-adapter.js';
import { parseModelYaml } from '../../infrastructure/storage/model-schema-validator.js';
import { startHttpServer } from '../http/server.js';
import { startMcpServer } from '../mcp/server.js';

function buildDriverRange(
  model: BusinessModel,
  driver: TornadoDriverKey,
  steps: number,
): number[] {
  const count = Math.min(9, Math.max(3, Math.floor(steps)));
  let base: number;
  switch (driver) {
    case 'monthlyNewCustomers':
      base = model.financials.monthlyNewCustomers;
      break;
    case 'monthlyCustomerGrowthRatePct':
      base = model.financials.monthlyCustomerGrowthRatePct;
      break;
    case 'monthlyLogoChurnRatePct':
      base = model.financials.monthlyLogoChurnRatePct;
      break;
    case 'monthlyExpansionRatePct':
      base = model.financials.monthlyExpansionRatePct;
      break;
    case 'priceMultiplier':
      base = model.pricing.priceMultiplier ?? 1;
      break;
    case 'cac':
      base = model.financials.cac;
      break;
    case 'cogsPctOfRevenue':
      base = model.financials.cogsPctOfRevenue;
      break;
  }
  const values: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const ratio = -0.4 + (0.8 * i) / (count - 1);
    let val = Math.abs(base) < 1e-6 ? ratio * 5 : base * (1 + ratio);
    if (driver !== 'monthlyCustomerGrowthRatePct') val = Math.max(0, val);
    if (driver === 'priceMultiplier') val = Math.max(0.1, val);
    if (driver === 'cogsPctOfRevenue') val = Math.min(95, val);
    values.push(roundCents(val));
  }
  return values;
}

async function resolveModelTarget(
  ctx: AppContext,
  target: string,
): Promise<{ model: BusinessModel; isFilePath: boolean; filePath?: string }> {
  const candidatePath = resolve(target);
  if (
    target.endsWith('.yaml') ||
    target.endsWith('.yml') ||
    target.includes('/') ||
    target.includes('\\') ||
    existsSync(candidatePath)
  ) {
    if (!existsSync(candidatePath)) {
      throw new ModelNotFoundError(target);
    }
    const raw = await readFile(candidatePath, 'utf8');
    let model = parseModelYaml(raw);
    const dir = dirname(candidatePath);

    const actualsPath = join(dir, 'actuals.csv');
    if ((!model.actuals || model.actuals.length === 0) && existsSync(actualsPath)) {
      const csv = await readFile(actualsPath, 'utf8');
      if (csv.trim().length > 0) {
        model = { ...model, actuals: parseActualsCsv(csv) };
      }
    }

    const surveyPath = join(dir, 'pricing-survey.csv');
    if (model.pricing.vanWestendorpSurvey.length === 0 && existsSync(surveyPath)) {
      const csv = await readFile(surveyPath, 'utf8');
      if (csv.trim().length > 0) {
        model = {
          ...model,
          pricing: {
            ...model.pricing,
            vanWestendorpSurvey: parseVanWestendorpCsv(csv),
          },
        };
      }
    }

    return { model, isFilePath: true, filePath: candidatePath };
  }

  const model = await ctx.manageModels.get(target);
  return { model, isFilePath: false };
}

function getCtxFromCommand(cmd: Command): AppContext {
  const opts = cmd.optsWithGlobals() as {
    modelsDir?: string;
    skillsDir?: string;
  };
  return createAppContext({
    modelsDir: opts.modelsDir,
    skillsDir: opts.skillsDir,
  });
}

function printJson(data: unknown): void {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

export function createCliProgram(): Command {
  const program = new Command();

  program
    .name('bizmodel')
    .description(
      'Git-native Financial Modeling, Pricing, Monte Carlo & Lean Startup CLI',
    )
    .version('1.0.0')
    .option('--models-dir <dir>', 'Models directory (default: ./models)')
    .option('--skills-dir <dir>', 'Skills directory (default: ./skills)');

  // 1. init
  program
    .command('init <id>')
    .description('Scaffold a new model.yaml from a built-in vertical template')
    .option('-t, --template <templateId>', 'Template ID', 'b2b-saas-plg')
    .option('-n, --name <name>', 'Display name for the new model')
    .option('-c, --currency <code>', 'Target ISO currency code (e.g. USD, IDR, EUR, GBP, SGD, AUD, JPY)')
    .option('--fx-rate <num>', 'Custom FX rate from template currency to target currency')
    .option('--json', 'Output JSON')
    .action(
      async (
        id: string,
        opts: { template: string; name?: string; currency?: string; fxRate?: string; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const fxRate = opts.fxRate !== undefined ? Number(opts.fxRate) : undefined;
        const created = await ctx.manageModels.createFromTemplate(
          opts.template,
          id,
          opts.name,
          opts.currency,
          fxRate,
        );
        if (opts.json) {
          printJson(created);
          return;
        }
        process.stdout.write(
          `Created model '${created.metadata.id}' (${created.metadata.name}) [${created.metadata.currency}] from template '${opts.template}' at ${join(ctx.modelsDir, created.metadata.id, 'model.yaml')}\n`,
        );
      },
    );

  // currency
  program
    .command('currency <id>')
    .description('Convert a model to another currency (scaling monetary fields or relabeling)')
    .requiredOption('--to <code>', 'Target 3-letter ISO currency code (e.g. IDR, USD, EUR)')
    .option('--fx-rate <num>', 'Custom FX rate from current currency to target currency')
    .option('--label-only', 'Update metadata.currency only without scaling monetary values')
    .option('--json', 'Output JSON')
    .action(
      async (
        id: string,
        opts: { to: string; fxRate?: string; labelOnly?: boolean; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const fxRate = opts.fxRate !== undefined ? Number(opts.fxRate) : undefined;
        const scaleValues = opts.labelOnly ? false : true;
        const updated = await ctx.manageModels.convertCurrency(id, opts.to, {
          fxRate,
          scaleValues,
        });
        if (opts.json) {
          printJson(updated);
          return;
        }
        process.stdout.write(
          `Converted model '${updated.metadata.id}' to ${updated.metadata.currency}${opts.labelOnly ? ' (label-only)' : ''}\n`,
        );
      },
    );

  // list
  program
    .command('list')
    .description('List available financial models')
    .option('--json', 'Output JSON')
    .action(async (opts: { json?: boolean }, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      const models = await ctx.manageModels.list();
      if (opts.json) {
        printJson({ models });
        return;
      }
      for (const m of models) {
        process.stdout.write(`${m.id}\t${m.name}\t[${m.stage}]\t${m.industry}\n`);
      }
    });

  // 2. eval
  program
    .command('eval <model>')
    .description('Evaluate 36-month P&L, cohorts, and SaaS Board Metrics')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--blend-actuals', 'Blend recorded monthly actuals into forecast (Rolling Reforecast)')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: { scenario: ScenarioName; blendActuals?: boolean; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const projection = evaluateModel(model, {
          scenario: opts.scenario,
          overrides: opts.blendActuals ? { blendActuals: true } : undefined,
        });
        if (opts.json) {
          printJson(projection);
          return;
        }
        const m = projection.metrics;
        const lines = [
          `Model: ${model.metadata.name} (${model.metadata.id}) [${projection.scenario.toUpperCase()}]`,
          `Ending ARR (M${projection.horizonMonths}): ${m.endingArr} ${model.metadata.currency}`,
          `Ending MRR: ${m.endingMrr} | Customers: ${m.endingCustomers} | ARPA: ${m.blendedArpa}`,
          `Gross Margin: ${m.grossMarginPct}% | LTV:CAC: ${m.ltvToCac}x | Payback: ${m.cacPaybackMonths} mo`,
          `NRR: ${m.nrrPct}% | GRR: ${m.grrPct}% | Rule of 40: ${m.ruleOf40}% | Burn Multiple: ${m.burnMultiple}x`,
          `Ending Cash: ${projection.endingCash} | Break-Even Month: ${projection.breakEvenMonth ?? 'N/A'} | Cash-Out Month: ${projection.cashOutMonth ?? 'None'}`,
        ];
        if (projection.actualsBlendedMonths > 0) {
          lines.push(`Rolling Reforecast: Blended M1-M${projection.actualsBlendedMonths} Actuals`);
        }
        process.stdout.write(lines.join('\n') + '\n');
      },
    );

  // scenarios
  program
    .command('scenarios <model>')
    .description('Compare Bear, Base, and Bull scenarios side by side')
    .option('--json', 'Output JSON')
    .action(async (target: string, opts: { json?: boolean }, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      const { model } = await resolveModelTarget(ctx, target);
      const comp = compareScenarios(model);
      if (opts.json) {
        printJson(comp);
        return;
      }
      for (const s of ['bear', 'base', 'bull'] as const) {
        const p = comp[s];
        process.stdout.write(
          `${s.toUpperCase()}\tARR=${p.metrics.endingArr}\tCash=${p.endingCash}\tLTV:CAC=${p.metrics.ltvToCac}x\tRuleOf40=${p.metrics.ruleOf40}%\n`,
        );
      }
    });

  // statements
  program
    .command('statements <model>')
    .description('Display integrated 3-statement summary, Balance Sheet check, and Credit Ratios')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--blend-actuals', 'Blend recorded monthly actuals into forecast (Rolling Reforecast)')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: { scenario: ScenarioName; blendActuals?: boolean; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const projection = evaluateModel(model, {
          scenario: opts.scenario,
          overrides: opts.blendActuals ? { blendActuals: true } : undefined,
        });
        if (opts.json) {
          printJson({
            modelId: model.metadata.id,
            scenario: projection.scenario,
            currency: model.metadata.currency,
            horizonMonths: projection.horizonMonths,
            corporateMetrics: projection.corporateMetrics,
            monthlyRows: projection.monthlyRows,
          });
          return;
        }
        const cm = projection.corporateMetrics;
        const lastRow = projection.monthlyRows[projection.monthlyRows.length - 1];
        const bs = lastRow?.balanceSheet;
        const cur = model.metadata.currency;
        const lines = [
          `3-Statement & Credit Summary: ${model.metadata.name} (${model.metadata.id}) [${projection.scenario.toUpperCase()}, ${cur}]`,
          `Balance Check: ${cm.isBalanced ? 'BALANCED' : 'UNBALANCED'} (max variance: ${cm.maxBalanceSheetVariance})`,
          `DSCR: ${cm.dscr !== null ? `${cm.dscr}x` : 'N/A'} | Interest Coverage: ${cm.interestCoverage !== null ? `${cm.interestCoverage}x` : 'N/A'} | Current Ratio: ${cm.currentRatio !== null ? `${cm.currentRatio}x` : 'N/A'}`,
          `Net Debt / EBITDA: ${cm.netDebtToEbitda !== null ? `${cm.netDebtToEbitda}x` : 'N/A'} | Gross Debt / EBITDA: ${cm.grossDebtToEbitda !== null ? `${cm.grossDebtToEbitda}x` : 'N/A'}`,
          `ROIC: ${cm.roicPct !== null ? `${cm.roicPct}%` : 'N/A'} | ROE: ${cm.roePct !== null ? `${cm.roePct}%` : 'N/A'} | CCC: ${cm.cashConversionCycleDays} days`,
          `Ending Net PP&E: ${cm.endingNetPpe} | Ending Total Debt: ${cm.endingTotalDebt} | Ending NOL: ${cm.endingNolBalance} (DTA: ${cm.endingDta})`,
          `Cumulative CapEx: ${cm.totalCapex} | D&A: ${cm.totalDepreciation} | FCFF: ${cm.totalFcff} | FCFE: ${cm.totalFcfe}`,
        ];
        if (bs) {
          lines.push(
            `Ending Balance Sheet (M${projection.horizonMonths}): Assets=${bs.totalAssets} | Liabilities=${bs.totalLiabilities} | Equity=${bs.totalEquity}`,
          );
        }
        process.stdout.write(lines.join('\n') + '\n');
      },
    );

  // 3. lint
  program
    .command('lint <model>')
    .description('Run 22-rule financial model linter (FM01-FM22) with CI fail gate')
    .option('--fail-under <score>', 'Minimum required lint score (0-100)')
    .option('--iterations <n>', 'Monte Carlo iterations for FM15', '250')
    .option('--seed <n>', 'PRNG seed', '42')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: { failUnder?: string; iterations: string; seed: string; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const report = lintModel(model, {
          monteCarloIterations: Number(opts.iterations),
          seed: Number(opts.seed),
        });
        if (opts.json) {
          printJson(report);
        } else {
          process.stdout.write(`${report.summary}\n`);
          for (const f of report.findings) {
            process.stdout.write(
              `  [${f.ruleId}] (${f.severity.toUpperCase()}) ${f.title}: ${f.message}\n`,
            );
          }
        }
        if (opts.failUnder !== undefined) {
          const threshold = Number(opts.failUnder);
          if (Number.isFinite(threshold) && report.score < threshold) {
            process.exitCode = 1;
          }
        }
      },
    );

  // 4. simulate (supports --mode mc|tornado|matrix|goalseek)
  program
    .command('simulate <model>')
    .description('Run Monte Carlo, Tornado, 2D Matrix, or Goal-Seek simulation')
    .option('--mode <mode>', 'Simulation mode: mc | tornado | matrix | goalseek', 'mc')
    .option('-n, --iterations <n>', 'Monte Carlo iterations', '1000')
    .option('--runs <n>', 'Alias for --iterations')
    .option('--seed <n>', 'PRNG seed', '42')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--swing <pct>', 'Tornado +/- swing percentage', '20')
    .option('--metric <metric>', 'Target metric: endingArr|endingCash|ltvToCac|breakEvenMonth', 'endingArr')
    .option('--row <driver>', 'Matrix row driver', 'monthlyNewCustomers')
    .option('--col <driver>', 'Matrix column driver', 'monthlyLogoChurnRatePct')
    .option('--steps <n>', 'Matrix steps', '5')
    .option('--driver <driver>', 'Goal-Seek driver', 'priceMultiplier')
    .option('--target <value>', 'Goal-Seek target value')
    .option('--min <n>', 'Goal-Seek min bound')
    .option('--max <n>', 'Goal-Seek max bound')
    .option('--json', 'Output JSON')
    .action(async (target: string, opts: Record<string, string | boolean | undefined>, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      const { model } = await resolveModelTarget(ctx, target);
      const mode = String(opts.mode ?? 'mc');
      const scenario = (opts.scenario as ScenarioName | undefined) ?? 'base';
      const metric = (opts.metric as SensitivityTargetMetric | undefined) ?? 'endingArr';

      if (mode === 'tornado') {
        const items = runTornadoSensitivity(model, {
          swingPct: Number(opts.swing ?? 20),
          targetMetric: metric,
          scenario,
        });
        if (opts.json) printJson({ targetMetric: metric, items });
        else {
          for (const item of items) {
            process.stdout.write(`${item.driver}\tSwing=${item.absSwing}\t[${item.lowOutput} .. ${item.highOutput}]\n`);
          }
        }
        return;
      }

      if (mode === 'matrix') {
        const rowDriver = (opts.row as TornadoDriverKey | undefined) ?? 'monthlyNewCustomers';
        const colDriver = (opts.col as TornadoDriverKey | undefined) ?? 'monthlyLogoChurnRatePct';
        const steps = Number(opts.steps ?? 5);
        const res = runSensitivityMatrix(model, {
          rowDriver,
          colDriver,
          rowValues: buildDriverRange(model, rowDriver, steps),
          colValues: buildDriverRange(model, colDriver, steps),
          targetMetric: metric,
          scenario,
        });
        printJson(res);
        return;
      }

      if (mode === 'goalseek') {
        if (opts.target === undefined) {
          throw new ModelValidationError('--target <value> is required for goalseek mode');
        }
        const res = solveGoalSeek(model, {
          driver: (opts.driver as TornadoDriverKey | undefined) ?? 'priceMultiplier',
          targetMetric: metric as GoalSeekTargetMetric,
          targetValue: Number(opts.target),
          minBound: opts.min !== undefined ? Number(opts.min) : undefined,
          maxBound: opts.max !== undefined ? Number(opts.max) : undefined,
          scenario,
        });
        printJson(res);
        return;
      }

      const mc = runMonteCarlo(model, {
        iterations: Number(opts.runs ?? opts.iterations ?? 1000),
        seed: Number(opts.seed ?? 42),
        scenario,
      });
      if (opts.json) {
        printJson(mc);
        return;
      }
      process.stdout.write(
        [
          `Monte Carlo (${mc.iterations} runs, seed=${mc.seed}, ${mc.scenario.toUpperCase()})`,
          `Ending ARR: P10=${mc.endingArr.p10} | P50=${mc.endingArr.p50} | P90=${mc.endingArr.p90}`,
          `Ending Cash: P10=${mc.endingCash.p10} | P50=${mc.endingCash.p50} | P90=${mc.endingCash.p90}`,
          `Cash-Out Prob: ${mc.cashOutProbabilityPct}% | Break-Even Prob: ${mc.breakEvenProbabilityPct}%`,
        ].join('\n') + '\n',
      );
    });

  // 5. tornado
  program
    .command('tornado <model>')
    .description('Run 7-driver Tornado sensitivity analysis')
    .option('--swing <pct>', 'Swing percentage', '20')
    .option('--metric <metric>', 'Target metric', 'endingArr')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: { swing: string; metric: SensitivityTargetMetric; scenario: ScenarioName; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const items = runTornadoSensitivity(model, {
          swingPct: Number(opts.swing),
          targetMetric: opts.metric,
          scenario: opts.scenario,
        });
        if (opts.json) {
          printJson({ targetMetric: opts.metric, items });
          return;
        }
        for (const item of items) {
          process.stdout.write(
            `${item.driver}\t${item.label}\tSwing=${item.absSwing}\t[${item.lowOutput}..${item.highOutput}]\n`,
          );
        }
      },
    );

  // 6. matrix
  program
    .command('matrix <model>')
    .description('Run 2D sensitivity matrix across two drivers')
    .option('--row <driver>', 'Row driver', 'monthlyNewCustomers')
    .option('--col <driver>', 'Column driver', 'monthlyLogoChurnRatePct')
    .option('--steps <n>', 'Grid steps (3-9)', '5')
    .option('--metric <metric>', 'Target metric', 'endingArr')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: {
          row: TornadoDriverKey;
          col: TornadoDriverKey;
          steps: string;
          metric: SensitivityTargetMetric;
          scenario: ScenarioName;
          json?: boolean;
        },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const steps = Number(opts.steps);
        const res = runSensitivityMatrix(model, {
          rowDriver: opts.row,
          colDriver: opts.col,
          rowValues: buildDriverRange(model, opts.row, steps),
          colValues: buildDriverRange(model, opts.col, steps),
          targetMetric: opts.metric,
          scenario: opts.scenario,
        });
        printJson(res);
      },
    );

  // 7. goalseek
  program
    .command('goalseek <model>')
    .description('Solve for driver value required to hit a target KPI')
    .requiredOption('--driver <driver>', 'Driver key to solve')
    .requiredOption('--target <value>', 'Target KPI value')
    .option('--metric <metric>', 'Target metric', 'endingArr')
    .option('--min <n>', 'Minimum driver bound')
    .option('--max <n>', 'Maximum driver bound')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: {
          driver: TornadoDriverKey;
          target: string;
          metric: GoalSeekTargetMetric;
          min?: string;
          max?: string;
          scenario: ScenarioName;
          json?: boolean;
        },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const res = solveGoalSeek(model, {
          driver: opts.driver,
          targetMetric: opts.metric,
          targetValue: Number(opts.target),
          minBound: opts.min !== undefined ? Number(opts.min) : undefined,
          maxBound: opts.max !== undefined ? Number(opts.max) : undefined,
          scenario: opts.scenario,
        });
        if (opts.json) {
          printJson(res);
          return;
        }
        process.stdout.write(
          `Goal-Seek ${res.driver} -> ${res.solvedDriverValue} (achieved ${res.targetMetric}=${res.achievedValue}, error=${res.errorPct}%, iterations=${res.iterations})\n`,
        );
      },
    );

  // 8. pricing
  program
    .command('pricing <model>')
    .description('Analyze tier pricing mix and Van Westendorp PSM willingness-to-pay')
    .option('--csv <file>', 'Optional Van Westendorp survey CSV file')
    .option('--multiplier <n>', 'Price multiplier override')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: { csv?: string; multiplier?: string; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        let pricingConfig = model.pricing;
        if (opts.csv) {
          const csvText = await readFile(resolve(opts.csv), 'utf8');
          pricingConfig = {
            ...pricingConfig,
            vanWestendorpSurvey: parseVanWestendorpCsv(csvText),
          };
        }
        const mult = opts.multiplier !== undefined ? Number(opts.multiplier) : undefined;
        const result = analyzePricing(pricingConfig, mult);
        if (opts.json) {
          printJson(result);
          return;
        }
        process.stdout.write(
          [
            `Blended ARPA: ${result.blendedArpa} (Mix total: ${result.tierMixTotalPct}%, valid=${result.isMixValid})`,
            `Price Status: ${result.pricePositionStatus} | Recommended: ${result.recommendedMonthlyPrice ?? 'N/A'}`,
            result.vanWestendorp
              ? `Van Westendorp (n=${result.vanWestendorp.sampleSize}): PMC=${result.vanWestendorp.pmc}, OPP=${result.vanWestendorp.opp}, IPP=${result.vanWestendorp.ipp}, PME=${result.vanWestendorp.pme}`
              : 'No Van Westendorp survey loaded.',
          ].join('\n') + '\n',
        );
      },
    );

  // 9. case
  program
    .command('case <model>')
    .description('Evaluate capital-budgeting business case (NPV, IRR, Payback, Decision)')
    .option('--json', 'Output JSON')
    .action(async (target: string, opts: { json?: boolean }, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      const { model } = await resolveModelTarget(ctx, target);
      const res = evaluateBusinessCase(model);
      if (opts.json) {
        printJson(res);
        return;
      }
      process.stdout.write(
        [
          `Business Case: ${res.name} -> Decision: ${res.decision}`,
          `Base NPV=${res.base.npv} | IRR=${res.base.irrPct ?? 'N/A'}% | PI=${res.base.profitabilityIndex} | Payback=${res.base.simplePaybackYears ?? 'N/A'} yrs`,
          `Bear NPV=${res.bear.npv} | Bull NPV=${res.bull.npv}`,
        ].join('\n') + '\n',
      );
    });

  // captable
  program
    .command('captable <model>')
    .description('Evaluate founding, SAFE, and priced-round cap table ownership waterfall')
    .option('--pool <pct>', 'Initial founding option pool percentage', '10')
    .option('--json', 'Output JSON')
    .action(
      async (target: string, opts: { pool: string; json?: boolean }, cmd: Command) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const poolPct = Number(opts.pool);
        const result = evaluateCapTable(model, poolPct);
        if (opts.json) {
          printJson(result);
          return;
        }
        const lines = [
          `Cap Table Waterfall: ${model.metadata.name} (${model.metadata.id})`,
          `Total Raised: ${result.totalRaised} ${model.metadata.currency} | Total Founder Dilution: ${result.totalFounderDilutionPct}%`,
          ...result.snapshots.map(
            (s) =>
              `  M${s.month}\t${s.name} [${s.instrument}]\tFounders=${s.foundersPct}%\tPool=${s.optionPoolPct}%\tSAFE=${s.safeHoldersPct}%\tInvestors=${s.investorsPct}%\tPostMoney=${s.postMoneyValuation}`,
          ),
        ];
        process.stdout.write(lines.join('\n') + '\n');
      },
    );

  // 10. lean
  program
    .command('lean <model>')
    .description('Evaluate Lean Startup LOFA risks, Validation Ladder, and Pivot-or-Persevere')
    .option('--json', 'Output JSON')
    .action(async (target: string, opts: { json?: boolean }, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      const { model } = await resolveModelTarget(ctx, target);
      const res = evaluateLeanAccounting(model);
      if (opts.json) {
        printJson(res);
        return;
      }
      process.stdout.write(
        [
          `North Star: ${res.northStarMetricName} (Target: ${res.northStarTarget}) | Engine: ${res.engineOfGrowth}`,
          `Verdict: ${res.pivotRecommendation.decision} (Confidence ${res.pivotRecommendation.confidenceScore}%)`,
          `Avg Validation Level: ${res.validationLadder.averageLevel}/5 | Experiments Validated: ${res.experimentSummary.validated}/${res.experimentSummary.total}`,
        ].join('\n') + '\n',
      );
    });

  // 11. export
  program
    .command('export <model>')
    .description('Export xlsx, memo, html, csv, specforge, mermaid, or json artifacts')
    .requiredOption('-f, --format <format>', 'Format: xlsx | memo | markdown | html | csv | specforge | mermaid | json')
    .option('-o, --out <dir>', 'Output directory (or .xlsx file path) to write exported files')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--blend-actuals', 'Blend recorded monthly actuals into forecast (Rolling Reforecast)')
    .action(
      async (
        target: string,
        opts: { format: string; out?: string; scenario: ScenarioName; blendActuals?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const overrides = opts.blendActuals ? { blendActuals: true } : undefined;
        const fmt = opts.format.toLowerCase();

        if (fmt === 'xlsx') {
          const bytes = await ctx.evaluateModel.exportExcel(model, {
            scenario: opts.scenario,
            overrides,
          });
          const defaultFilename = `${model.metadata.id}-${opts.scenario}.xlsx`;
          let dest: string;
          if (opts.out) {
            const resolvedOut = resolve(opts.out);
            dest = resolvedOut.toLowerCase().endsWith('.xlsx')
              ? resolvedOut
              : join(resolvedOut, defaultFilename);
          } else {
            dest = resolve(defaultFilename);
          }
          await mkdir(dirname(dest), { recursive: true });
          await writeFile(dest, Buffer.from(bytes));
          process.stdout.write(`Exported Excel workbook (${bytes.byteLength} bytes) to:\n  - ${dest}\n`);
          return;
        }

        const projection = evaluateModel(model, { scenario: opts.scenario, overrides });
        const files: Record<string, string> = {};
        switch (fmt) {
          case 'memo':
          case 'markdown':
            files['BOARD_MEMO.md'] = exportBoardMemoMarkdown(model, projection);
            break;
          case 'html':
            files['report.html'] = exportStandaloneHtmlReport(model, projection);
            break;
          case 'csv': {
            const pack = exportCsvPack(model, projection, analyzePricing(model.pricing));
            files['pnl.csv'] = pack.pnlCsv;
            files['cohorts.csv'] = pack.cohortsCsv;
            files['pricing.csv'] = pack.pricingCsv;
            files['summary.csv'] = pack.summaryCsv;
            files['balance-sheet.csv'] = pack.balanceSheetCsv;
            files['cash-flow.csv'] = pack.cashFlowCsv;
            break;
          }
          case 'specforge': {
            const bc = evaluateBusinessCase(model);
            const lean = evaluateLeanAccounting(model, undefined, projection);
            const sf = exportSpecForgeBridge(model, projection, bc, lean);
            files['business-case.md'] = sf.businessCaseMd;
            files['kpi-context.yaml'] = sf.kpiContextYaml;
            break;
          }
          case 'mermaid':
            files['drivers.mmd'] = exportDriverMermaidGraph(
              model,
              runTornadoSensitivity(model, { scenario: opts.scenario }),
            );
            break;
          case 'json':
            files['model-export.json'] = JSON.stringify({ model, projection }, null, 2);
            break;
          default:
            throw new ModelValidationError(
              `Unsupported export format '${fmt}'. Expected: xlsx, memo, html, csv, specforge, mermaid, json`,
            );
        }

        if (opts.out) {
          const outDir = resolve(opts.out);
          await mkdir(outDir, { recursive: true });
          const written: string[] = [];
          for (const [name, content] of Object.entries(files)) {
            const dest = join(outDir, name);
            await writeFile(dest, content, 'utf8');
            written.push(dest);
          }
          process.stdout.write(`Exported ${written.length} file(s) to ${outDir}:\n${written.map((w) => `  - ${w}`).join('\n')}\n`);
          return;
        }

        const entries = Object.entries(files);
        if (entries.length === 1 && entries[0]) {
          process.stdout.write(`${entries[0][1]}\n`);
        } else {
          printJson({ format: fmt, files });
        }
      },
    );

  // actuals
  program
    .command('actuals <model>')
    .description('Ingest monthly actuals CSV and report plan-vs-actual variance')
    .requiredOption('--csv <file>', 'Path to monthly actuals CSV file')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: { csv: string; scenario: ScenarioName; json?: boolean },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model, isFilePath } = await resolveModelTarget(ctx, target);
        const csvText = await readFile(resolve(opts.csv), 'utf8');
        let report;
        if (!isFilePath) {
          report = await ctx.evaluateModel.importActualsCsv(model.metadata.id, csvText);
        } else {
          const actuals = parseActualsCsv(csvText);
          const proj = evaluateModel(model, { scenario: opts.scenario });
          report = calculateActualsVariance(proj, actuals);
        }
        if (opts.json) {
          printJson(report);
          return;
        }
        process.stdout.write(
          `Actuals Variance (${report.monthsCompared} mo): Total Revenue Variance=${report.totalRevenueVariance} (${report.totalRevenueVariancePct}%), Latest MRR Variance=${report.latestMrrVariancePct}%\n`,
        );
      },
    );

  // 12. skills list | add | delete
  const skillsCmd = program
    .command('skills')
    .description('Manage pluggable SKILL.md advisory prompts');

  skillsCmd
    .command('list')
    .description('List all built-in and custom skills')
    .option('--json', 'Output JSON')
    .action(async (opts: { json?: boolean }, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      const skills = await ctx.manageSkills.list();
      if (opts.json) {
        printJson({ skills });
        return;
      }
      for (const s of skills) {
        process.stdout.write(`${s.id}\t[${s.role}]\tpriority=${s.priority}\tenabled=${s.enabled}\t${s.name}\n`);
      }
    });

  skillsCmd
    .command('add <source>')
    .description('Add a custom skill from a SKILL.md file path or slug with flags')
    .option('-n, --name <name>', 'Skill name')
    .option('-d, --description <desc>', 'Skill description')
    .option('-r, --role <role>', 'Advisor role', 'financial-advisor')
    .option('-i, --instructions <text>', 'Skill instructions')
    .option('-p, --priority <n>', 'Priority (1-100)', '60')
    .option('--tags <csv>', 'Comma-separated tags', '')
    .option('--json', 'Output JSON')
    .action(
      async (
        source: string,
        opts: {
          name?: string;
          description?: string;
          role: string;
          instructions?: string;
          priority: string;
          tags: string;
          json?: boolean;
        },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const filePath = resolve(source);
        let saved;
        if (existsSync(filePath)) {
          const markdown = await readFile(filePath, 'utf8');
          const parsed = parseSkillMarkdown(markdown);
          saved = await ctx.manageSkills.createOrUpdate(parsed);
        } else {
          saved = await ctx.manageSkills.createOrUpdate({
            id: source,
            name: opts.name ?? source,
            description: opts.description ?? `Custom advisory skill: ${source}`,
            role: opts.role,
            version: '1.0.0',
            author: 'zallfm',
            tags: opts.tags
              ? opts.tags
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean)
              : [],
            enabled: true,
            priority: Number(opts.priority),
            instructions:
              opts.instructions ??
              'Provide disciplined quantitative financial analysis grounded in model metrics.',
          });
        }
        if (opts.json) {
          printJson(saved);
          return;
        }
        process.stdout.write(`Saved skill '${saved.id}' (${saved.name})\n`);
      },
    );

  skillsCmd
    .command('delete <id>')
    .description('Delete a custom SKILL.md by ID (built-in skills are protected)')
    .option('--json', 'Output JSON')
    .action(async (id: string, opts: { json?: boolean }, cmd: Command) => {
      const ctx = getCtxFromCommand(cmd);
      await ctx.manageSkills.delete(id);
      if (opts.json) {
        printJson({ deleted: true, id });
        return;
      }
      process.stdout.write(`Deleted skill '${id}'\n`);
    });

  // ai
  program
    .command('ai <model>')
    .description('Run BYOK AI CFO advisory or deterministic offline fallback')
    .option('--mode <mode>', 'Mode: vc-red-team | pricing-advisor | board-memo | pivot-advisor', 'vc-red-team')
    .option('-q, --question <question>', 'Optional specific question')
    .option('-s, --scenario <scenario>', 'Scenario: bear | base | bull', 'base')
    .option('--skills <ids>', 'Comma-separated skill IDs')
    .option('--offline', 'Force offline deterministic advisory')
    .option('--provider <provider>', 'BYOK provider (openai|anthropic|gemini|ollama|openai-compatible)')
    .option('--model <modelName>', 'LLM model name')
    .option('--base-url <url>', 'Custom base URL')
    .option('--json', 'Output JSON')
    .action(
      async (
        target: string,
        opts: {
          mode: AiAdvisoryMode;
          question?: string;
          scenario: ScenarioName;
          skills?: string;
          offline?: boolean;
          provider?: ByokProvider;
          model?: string;
          baseUrl?: string;
          json?: boolean;
        },
        cmd: Command,
      ) => {
        const ctx = getCtxFromCommand(cmd);
        const { model } = await resolveModelTarget(ctx, target);
        const skillIds = opts.skills
          ? opts.skills
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
        const hasConfig = Boolean(opts.provider || opts.model || opts.baseUrl);
        const resp = await ctx.runAiAdvisoryWithConfig(
          {
            modelId: model.metadata.id,
            mode: opts.mode,
            question: opts.question,
            scenario: opts.scenario,
            skillIds,
            offlineOnly: opts.offline,
          },
          hasConfig
            ? {
                provider: opts.provider,
                model: opts.model,
                baseUrl: opts.baseUrl,
              }
            : undefined,
        );
        if (opts.json) {
          printJson(resp);
          return;
        }
        process.stdout.write(`${resp.content}\n`);
      },
    );

  // 13. mcp
  program
    .command('mcp')
    .description('Start the native stdio JSON-RPC 2.0 MCP server (17 tools)')
    .action(async (_opts: unknown, cmd: Command) => {
      const globals = cmd.optsWithGlobals() as {
        modelsDir?: string;
        skillsDir?: string;
      };
      await startMcpServer({
        modelsDir: globals.modelsDir,
        skillsDir: globals.skillsDir,
      });
    });

  // 14. ui
  program
    .command('ui')
    .description('Launch Fastify REST API, Swagger UI (/docs), and React Web Studio')
    .option('-p, --port <port>', 'HTTP port', process.env.PORT ?? '4500')
    .option('-H, --host <host>', 'HTTP host', process.env.HOST ?? '127.0.0.1')
    .action(async (opts: { port: string; host: string }, cmd: Command) => {
      const globals = cmd.optsWithGlobals() as {
        modelsDir?: string;
        skillsDir?: string;
      };
      const { address } = await startHttpServer({
        port: Number(opts.port),
        host: opts.host,
        modelsDir: globals.modelsDir,
        skillsDir: globals.skillsDir,
      });
      process.stdout.write(
        `bizmodel-studio listening at ${address} (Swagger: ${address}/docs)\n`,
      );
    });

  return program;
}

function checkIsEntrypoint(): boolean {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
  }
}

if (checkIsEntrypoint()) {
  const program = createCliProgram();
  program.parseAsync(process.argv).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\n`);
    process.exit(1);
  });
}
