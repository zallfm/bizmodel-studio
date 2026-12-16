/**
 * Native Line-Delimited JSON-RPC 2.0 Stdio MCP Server (17 Tools).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { createInterface } from 'node:readline';
import { type AppContext, createAppContext } from '../../composition-root.js';
import {
  type BusinessModel,
  type DriverOverrides,
  type GoalSeekTargetMetric,
  type ScenarioName,
  type SensitivityTargetMetric,
  type SkillDefinition,
  type TornadoDriverKey,
  analyzePricing,
  evaluateModel,
  exportBoardMemoMarkdown,
  exportCsvPack,
  exportDriverMermaidGraph,
  exportSpecForgeBridge,
  exportStandaloneHtmlReport,
  roundCents,
} from '../../domain/index.js';

export interface JsonRpcRequest {
  jsonrpc: string;
  id?: string | number | null | undefined;
  method: string;
  params?: Record<string, unknown> | undefined;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const DRIVER_ENUM = [
  'monthlyNewCustomers',
  'monthlyCustomerGrowthRatePct',
  'monthlyLogoChurnRatePct',
  'monthlyExpansionRatePct',
  'priceMultiplier',
  'cac',
  'cogsPctOfRevenue',
];

const METRIC_ENUM = ['endingArr', 'endingCash', 'ltvToCac', 'breakEvenMonth'];
const SCENARIO_ENUM = ['bear', 'base', 'bull'];

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'list_models',
    description: 'List all financial models in the workspace with ending ARR and lint score.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'get_model',
    description: 'Get full parsed BusinessModel specification by model ID.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string', description: 'Model slug ID (e.g., b2b-saas-plg)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_model_from_template',
    description: 'Create a new model workspace from a built-in vertical template.',
    inputSchema: {
      type: 'object',
      required: ['templateId', 'newId'],
      properties: {
        templateId: {
          type: 'string',
          enum: ['b2b-saas-plg', 'enterprise-saas-sales', 'ai-usage-hybrid', 'corporate-roi-case'],
        },
        newId: { type: 'string', pattern: '^[a-z0-9-]+$' },
        name: { type: 'string' },
        currency: {
          type: 'string',
          description: 'Optional target ISO currency code (e.g., USD, IDR, EUR, GBP, SGD, AUD, JPY)',
        },
        fxRate: {
          type: 'number',
          description: 'Optional positive FX rate from template currency to target currency',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'evaluate_financial_model',
    description: 'Evaluate 36-month SaaS cohorts, P&L, cash flow, deferred revenue, and board metrics.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        scenario: { type: 'string', enum: SCENARIO_ENUM, default: 'base' },
        blendActuals: {
          type: 'boolean',
          description: 'Blend recorded monthly actuals into the forecast (Rolling Reforecast)',
        },
        overrides: {
          type: 'object',
          properties: {
            monthlyNewCustomers: { type: 'number' },
            monthlyCustomerGrowthRatePct: { type: 'number' },
            monthlyLogoChurnRatePct: { type: 'number' },
            monthlyExpansionRatePct: { type: 'number' },
            monthlyContractionRatePct: { type: 'number' },
            priceMultiplier: { type: 'number' },
            cac: { type: 'number' },
            cogsPctOfRevenue: { type: 'number' },
            fixedMonthlyOpex: { type: 'number' },
            annualBillingSharePct: { type: 'number' },
            initialCash: { type: 'number' },
            discountRatePct: { type: 'number' },
            blendActuals: { type: 'boolean' },
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'compare_scenarios',
    description: 'Compare Bear, Base, and Bull 36-month projections side by side.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lint_financial_model',
    description: 'Run the deterministic 18-rule financial model linter (FM01-FM18).',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        monteCarloIterations: { type: 'integer', minimum: 50, maximum: 5000, default: 250 },
        seed: { type: 'integer', default: 42 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'run_monte_carlo_simulation',
    description: 'Run seeded Mulberry32 Monte Carlo risk simulation across configured uncertainties.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        iterations: { type: 'integer', minimum: 50, maximum: 10000, default: 1000 },
        seed: { type: 'integer', default: 42 },
        scenario: { type: 'string', enum: SCENARIO_ENUM, default: 'base' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'run_tornado_sensitivity',
    description: 'Run 7-driver Tornado sensitivity analysis sorted descending by absSwing.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        swingPct: { type: 'number', default: 20 },
        targetMetric: { type: 'string', enum: METRIC_ENUM, default: 'endingArr' },
        scenario: { type: 'string', enum: SCENARIO_ENUM, default: 'base' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'run_sensitivity_matrix',
    description: 'Compute a 2D sensitivity matrix across two selected drivers.',
    inputSchema: {
      type: 'object',
      required: ['modelId', 'rowDriver', 'colDriver'],
      properties: {
        modelId: { type: 'string' },
        rowDriver: { type: 'string', enum: DRIVER_ENUM },
        colDriver: { type: 'string', enum: DRIVER_ENUM },
        rowValues: { type: 'array', items: { type: 'number' } },
        colValues: { type: 'array', items: { type: 'number' } },
        steps: { type: 'integer', minimum: 3, maximum: 9, default: 5 },
        targetMetric: { type: 'string', enum: METRIC_ENUM, default: 'endingArr' },
        scenario: { type: 'string', enum: SCENARIO_ENUM, default: 'base' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'solve_goal_seek',
    description: 'Solve for driver value required to achieve target KPI via bounded bisection.',
    inputSchema: {
      type: 'object',
      required: ['modelId', 'driver', 'targetMetric', 'targetValue'],
      properties: {
        modelId: { type: 'string' },
        driver: { type: 'string', enum: DRIVER_ENUM },
        targetMetric: { type: 'string', enum: METRIC_ENUM },
        targetValue: { type: 'number' },
        minBound: { type: 'number' },
        maxBound: { type: 'number' },
        scenario: { type: 'string', enum: SCENARIO_ENUM, default: 'base' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'analyze_pricing_and_van_westendorp',
    description: 'Analyze pricing tiers, blended ARPA, and Van Westendorp PSM corridor (PMC/OPP/IPP/PME).',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        priceMultiplier: { type: 'number' },
        surveyCsv: { type: 'string', description: 'Optional Van Westendorp CSV to import and persist' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'evaluate_business_case_npv_irr',
    description: 'Evaluate capital budgeting business case (NPV, IRR, Payback, PI, APPROVE/REVIEW/REJECT).',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'evaluate_lean_accounting',
    description: 'Evaluate Lean Startup LOFA risks, Validation Ladder, and Pivot-or-Persevere verdict.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'export_board_memo',
    description: 'Export Board Memo Markdown (or html, csv, specforge, mermaid) for a financial model.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        format: {
          type: 'string',
          enum: ['memo', 'html', 'csv', 'specforge', 'mermaid'],
          default: 'memo',
        },
        scenario: { type: 'string', enum: SCENARIO_ENUM, default: 'base' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_skills',
    description: 'List all built-in and custom SKILL.md advisory personas.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'create_skill',
    description: 'Create or update a custom SKILL.md advisory persona from structured fields or raw markdown.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', pattern: '^[a-z0-9-]+$' },
        name: { type: 'string' },
        description: { type: 'string' },
        role: { type: 'string' },
        instructions: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        enabled: { type: 'boolean', default: true },
        priority: { type: 'integer', default: 50 },
        markdown: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'evaluate_cap_table',
    description: 'Evaluate founding, pre/post-money SAFE, and priced-round cap table ownership waterfall and dilution.',
    inputSchema: {
      type: 'object',
      required: ['modelId'],
      properties: {
        modelId: { type: 'string' },
        initialOptionPoolPct: { type: 'number', minimum: 0, maximum: 99, default: 10 },
      },
      additionalProperties: false,
    },
  },
];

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
    let val = Math.abs(base) < 1e-6 ? ratio * 5 : base * (1 + ratio);
    if (driver !== 'monthlyCustomerGrowthRatePct') val = Math.max(0, val);
    if (driver === 'priceMultiplier') val = Math.max(0.1, val);
    if (driver === 'cogsPctOfRevenue') val = Math.min(95, val);
    values.push(roundCents(val));
  }
  return values;
}

async function executeTool(
  ctx: AppContext,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  switch (name) {
    case 'list_models': {
      const summaries = await ctx.manageModels.list();
      const models = await Promise.all(
        summaries.map(async (s) => {
          const proj = await ctx.evaluateModel.execute(s.id);
          const lint = await ctx.evaluateModel.lint(s.id, {
            projection: proj,
            monteCarloIterations: 100,
            seed: 42,
          });
          return {
            ...s,
            endingArr: proj.metrics.endingArr,
            lintScore: Math.round(lint.score),
            lintGrade: lint.grade,
          };
        }),
      );
      return { models };
    }
    case 'get_model': {
      return ctx.manageModels.get(String(args.modelId ?? ''));
    }
    case 'create_model_from_template': {
      return ctx.manageModels.createFromTemplate(
        String(args.templateId ?? ''),
        String(args.newId ?? ''),
        typeof args.name === 'string' ? args.name : undefined,
        typeof args.currency === 'string' ? args.currency : undefined,
        typeof args.fxRate === 'number' ? args.fxRate : undefined,
      );
    }
    case 'evaluate_financial_model': {
      const rawOverrides = (args.overrides as DriverOverrides | undefined) ?? {};
      const overrides: DriverOverrides | undefined =
        typeof args.blendActuals === 'boolean'
          ? { ...rawOverrides, blendActuals: args.blendActuals }
          : Object.keys(rawOverrides).length > 0
            ? rawOverrides
            : undefined;
      return ctx.evaluateModel.execute(String(args.modelId ?? ''), {
        scenario: args.scenario as ScenarioName | undefined,
        overrides,
      });
    }
    case 'compare_scenarios': {
      return ctx.evaluateModel.compareScenarios(String(args.modelId ?? ''));
    }
    case 'lint_financial_model': {
      return ctx.evaluateModel.lint(String(args.modelId ?? ''), {
        monteCarloIterations:
          typeof args.monteCarloIterations === 'number'
            ? args.monteCarloIterations
            : undefined,
        seed: typeof args.seed === 'number' ? args.seed : undefined,
      });
    }
    case 'run_monte_carlo_simulation': {
      return ctx.runSimulations.monteCarlo(String(args.modelId ?? ''), {
        iterations: typeof args.iterations === 'number' ? args.iterations : undefined,
        seed: typeof args.seed === 'number' ? args.seed : undefined,
        scenario: args.scenario as ScenarioName | undefined,
      });
    }
    case 'run_tornado_sensitivity': {
      return ctx.runSimulations.tornado(String(args.modelId ?? ''), {
        swingPct: typeof args.swingPct === 'number' ? args.swingPct : undefined,
        targetMetric: args.targetMetric as SensitivityTargetMetric | undefined,
        scenario: args.scenario as ScenarioName | undefined,
      });
    }
    case 'run_sensitivity_matrix': {
      const model = await ctx.manageModels.get(String(args.modelId ?? ''));
      const rowDriver = args.rowDriver as TornadoDriverKey;
      const colDriver = args.colDriver as TornadoDriverKey;
      const steps = typeof args.steps === 'number' ? args.steps : 5;
      const rowValues = Array.isArray(args.rowValues)
        ? (args.rowValues as number[])
        : buildDriverRange(model, rowDriver, steps);
      const colValues = Array.isArray(args.colValues)
        ? (args.colValues as number[])
        : buildDriverRange(model, colDriver, steps);
      return ctx.runSimulations.matrix(model, {
        rowDriver,
        colDriver,
        rowValues,
        colValues,
        targetMetric: args.targetMetric as SensitivityTargetMetric | undefined,
        scenario: args.scenario as ScenarioName | undefined,
      });
    }
    case 'solve_goal_seek': {
      return ctx.runSimulations.goalSeek(String(args.modelId ?? ''), {
        driver: args.driver as TornadoDriverKey,
        targetMetric: args.targetMetric as GoalSeekTargetMetric,
        targetValue: Number(args.targetValue),
        minBound: typeof args.minBound === 'number' ? args.minBound : undefined,
        maxBound: typeof args.maxBound === 'number' ? args.maxBound : undefined,
        scenario: args.scenario as ScenarioName | undefined,
      });
    }
    case 'analyze_pricing_and_van_westendorp': {
      const modelId = String(args.modelId ?? '');
      if (typeof args.surveyCsv === 'string' && args.surveyCsv.trim().length > 0) {
        return ctx.analyzePricing.importVanWestendorpCsv(modelId, args.surveyCsv);
      }
      return ctx.analyzePricing.analyze(
        modelId,
        typeof args.priceMultiplier === 'number' ? args.priceMultiplier : undefined,
      );
    }
    case 'evaluate_business_case_npv_irr': {
      return ctx.evaluateBusinessCase.execute(String(args.modelId ?? ''));
    }
    case 'evaluate_lean_accounting': {
      return ctx.evaluateLeanAccounting.execute(String(args.modelId ?? ''));
    }
    case 'export_board_memo': {
      const modelId = String(args.modelId ?? '');
      const format = typeof args.format === 'string' ? args.format : 'memo';
      const scenario = (args.scenario as ScenarioName | undefined) ?? 'base';
      const model = await ctx.manageModels.get(modelId);
      const projection = evaluateModel(model, { scenario });
      switch (format) {
        case 'memo':
          return { format: 'memo', content: exportBoardMemoMarkdown(model, projection) };
        case 'html':
          return { format: 'html', content: exportStandaloneHtmlReport(model, projection) };
        case 'csv':
          return {
            format: 'csv',
            files: exportCsvPack(model, projection, analyzePricing(model.pricing)),
          };
        case 'specforge': {
          const bc = await ctx.evaluateBusinessCase.execute(model);
          const lean = await ctx.evaluateLeanAccounting.execute(model);
          return {
            format: 'specforge',
            files: exportSpecForgeBridge(model, projection, bc, lean),
          };
        }
        case 'mermaid': {
          const tornado = await ctx.runSimulations.tornado(model, { scenario });
          return {
            format: 'mermaid',
            content: exportDriverMermaidGraph(model, tornado),
          };
        }
        default:
          throw new Error(`Unsupported export format '${format}'`);
      }
    }
    case 'list_skills': {
      const skills = await ctx.manageSkills.list();
      return { skills };
    }
    case 'create_skill': {
      if (typeof args.markdown === 'string' && args.markdown.trim().length > 0) {
        return ctx.manageSkills.createOrUpdate({
          ...(typeof args.id === 'string' ? { id: args.id } : {}),
          markdown: args.markdown,
        });
      }
      const nameVal = String(args.name ?? '');
      const idVal =
        typeof args.id === 'string' && args.id.trim()
          ? args.id.trim()
          : nameVal
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '');
      const skill: SkillDefinition = {
        id: idVal,
        name: nameVal,
        description: String(args.description ?? ''),
        role: typeof args.role === 'string' && args.role ? args.role : 'financial-advisor',
        version: '1.0.0',
        author: 'zallfm',
        tags: Array.isArray(args.tags) ? (args.tags as string[]) : [],
        enabled: typeof args.enabled === 'boolean' ? args.enabled : true,
        priority: typeof args.priority === 'number' ? args.priority : 50,
        instructions: String(args.instructions ?? ''),
      };
      return ctx.manageSkills.createOrUpdate(skill);
    }
    case 'evaluate_cap_table': {
      const poolPct =
        typeof args.initialOptionPoolPct === 'number' ? args.initialOptionPoolPct : 10;
      return ctx.evaluateModel.evaluateCapTable(String(args.modelId ?? ''), poolPct);
    }
    default:
      throw new Error(`Unknown MCP tool '${name}'`);
  }
}

export function createMcpRequestHandler(ctx: AppContext) {
  return async (request: JsonRpcRequest): Promise<JsonRpcResponse | null> => {
    const id = request.id;

    // Notifications (no id) never return a JSON-RPC response
    if (id === undefined || request.method === 'notifications/initialized') {
      return null;
    }

    if (request.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: 'bizmodel-studio',
            version: '1.0.0',
          },
        },
      };
    }

    if (request.method === 'ping') {
      return {
        jsonrpc: '2.0',
        id,
        result: {},
      };
    }

    if (request.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }

    if (request.method === 'tools/call') {
      const params = request.params ?? {};
      const toolName = typeof params.name === 'string' ? params.name : '';
      const toolArgs =
        params.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};

      const toolExists = MCP_TOOLS.some((t) => t.name === toolName);
      if (!toolExists) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Unknown tool: ${toolName}` }],
            isError: true,
          },
        };
      }

      try {
        const output = await executeTool(ctx, toolName, toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(output, null, 2),
              },
            ],
          },
        };
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: err instanceof Error ? err.message : String(err),
              },
            ],
            isError: true,
          },
        };
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method not found: ${request.method}`,
      },
    };
  };
}

export async function startMcpServer(options?: {
  modelsDir?: string | undefined;
  skillsDir?: string | undefined;
}): Promise<void> {
  const ctx = createAppContext({
    modelsDir: options?.modelsDir,
    skillsDir: options?.skillsDir,
  });
  const handleRequest = createMcpRequestHandler(ctx);

  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      const errResp: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      };
      process.stdout.write(`${JSON.stringify(errResp)}\n`);
      continue;
    }

    const response = await handleRequest(parsed);
    if (response !== null) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  }
}
