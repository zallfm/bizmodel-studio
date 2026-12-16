import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppContext } from '../../src/composition-root.js';
import {
  MCP_TOOLS,
  createMcpRequestHandler,
} from '../../src/interfaces/mcp/server.js';

const PROJECT_ROOT = resolve(import.meta.dirname, '../..');
const CLI_ENTRY = join(PROJECT_ROOT, 'src/interfaces/cli/index.ts');

describe('MCP Server Integration Tests (17 Tools)', () => {
  let workDir: string;
  let modelsDir: string;
  let skillsDir: string;

  beforeAll(() => {
    workDir = mkdtempSync(join(tmpdir(), 'bizmodel-mcp-test-'));
    modelsDir = join(workDir, 'models');
    skillsDir = join(workDir, 'skills');
    cpSync(join(PROJECT_ROOT, 'models'), modelsDir, { recursive: true });
    cpSync(join(PROJECT_ROOT, 'skills'), skillsDir, { recursive: true });
  });

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('implements initialize, notifications/initialized, tools/list, and all 17 tools/call handlers', async () => {
    const ctx = createAppContext({ modelsDir, skillsDir });
    const handle = createMcpRequestHandler(ctx);

    const initResp = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(initResp?.result).toMatchObject({
      protocolVersion: '2024-11-05',
      serverInfo: { name: 'bizmodel-studio', version: '1.0.0' },
    });

    const notifResp = await handle({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    expect(notifResp).toBeNull();

    const listResp = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listResp?.result as { tools: typeof MCP_TOOLS }).tools;
    expect(tools).toHaveLength(17);
    expect(tools.map((t) => t.name)).toEqual([
      'list_models',
      'get_model',
      'create_model_from_template',
      'evaluate_financial_model',
      'compare_scenarios',
      'lint_financial_model',
      'run_monte_carlo_simulation',
      'run_tornado_sensitivity',
      'run_sensitivity_matrix',
      'solve_goal_seek',
      'analyze_pricing_and_van_westendorp',
      'evaluate_business_case_npv_irr',
      'evaluate_lean_accounting',
      'export_board_memo',
      'list_skills',
      'create_skill',
      'evaluate_cap_table',
    ]);

    const callTool = async (name: string, args: Record<string, unknown>, id: number) => {
      const res = await handle({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      });
      const result = res?.result as {
        content: Array<{ type: string; text: string }>;
        isError?: boolean;
      };
      expect(result.isError, `Tool ${name} failed: ${result.content[0]?.text}`).not.toBe(true);
      return JSON.parse(result.content[0]?.text ?? '{}');
    };

    const modelsList = await callTool('list_models', {}, 10);
    expect(modelsList.models).toHaveLength(4);

    const gotModel = await callTool('get_model', { modelId: 'b2b-saas-plg' }, 11);
    expect(gotModel.metadata.id).toBe('b2b-saas-plg');

    const created = await callTool(
      'create_model_from_template',
      { templateId: 'ai-usage-hybrid', newId: 'mcp-ai-model', name: 'MCP AI', currency: 'IDR' },
      12,
    );
    expect(created.metadata.id).toBe('mcp-ai-model');
    expect(created.metadata.currency).toBe('IDR');
    expect(created.financials.cac).toBe(520 * 16_000);

    const evalRes = await callTool(
      'evaluate_financial_model',
      { modelId: 'b2b-saas-plg', scenario: 'base', blendActuals: true },
      13,
    );
    expect(evalRes.metrics.endingArr).toBeGreaterThan(0);
    expect(evalRes.actualsBlendedMonths).toBe(6);

    const scenRes = await callTool('compare_scenarios', { modelId: 'b2b-saas-plg' }, 14);
    expect(scenRes.bull.metrics.endingArr).toBeGreaterThan(scenRes.bear.metrics.endingArr);

    const lintRes = await callTool('lint_financial_model', { modelId: 'b2b-saas-plg' }, 15);
    expect(lintRes.score).toBeGreaterThanOrEqual(80);

    const mcRes = await callTool(
      'run_monte_carlo_simulation',
      { modelId: 'b2b-saas-plg', iterations: 50, seed: 42 },
      16,
    );
    expect(mcRes.iterations).toBe(50);

    const tornadoRes = await callTool(
      'run_tornado_sensitivity',
      { modelId: 'b2b-saas-plg' },
      17,
    );
    expect(tornadoRes).toHaveLength(7);

    const matrixRes = await callTool(
      'run_sensitivity_matrix',
      {
        modelId: 'b2b-saas-plg',
        rowDriver: 'monthlyNewCustomers',
        colDriver: 'monthlyLogoChurnRatePct',
        steps: 3,
      },
      18,
    );
    expect(matrixRes.matrix).toHaveLength(3);

    const goalRes = await callTool(
      'solve_goal_seek',
      {
        modelId: 'b2b-saas-plg',
        driver: 'priceMultiplier',
        targetMetric: 'endingArr',
        targetValue: 4000000,
      },
      19,
    );
    expect(goalRes.converged).toBe(true);

    const pricingRes = await callTool(
      'analyze_pricing_and_van_westendorp',
      { modelId: 'b2b-saas-plg' },
      20,
    );
    expect(pricingRes.vanWestendorp.sampleSize).toBe(25);

    const bcRes = await callTool(
      'evaluate_business_case_npv_irr',
      { modelId: 'corporate-roi-case' },
      21,
    );
    expect(bcRes.decision).toBe('APPROVE');

    const leanRes = await callTool(
      'evaluate_lean_accounting',
      { modelId: 'b2b-saas-plg' },
      22,
    );
    expect(leanRes.pivotRecommendation.decision).toBe('PERSEVERE');

    const memoRes = await callTool(
      'export_board_memo',
      { modelId: 'b2b-saas-plg', format: 'memo' },
      23,
    );
    expect(memoRes.content).toContain('# Board Financial Memo');

    const skillsRes = await callTool('list_skills', {}, 24);
    expect(skillsRes.skills).toHaveLength(6);

    const createdSkill = await callTool(
      'create_skill',
      {
        id: 'mcp-skill',
        name: 'MCP Test Skill',
        description: 'Audits AI inference margins.',
        instructions: 'Always verify gross margin >= 65%.',
      },
      25,
    );
    expect(createdSkill.id).toBe('mcp-skill');

    const capRes = await callTool(
      'evaluate_cap_table',
      { modelId: 'enterprise-saas-sales', initialOptionPoolPct: 10 },
      26,
    );
    expect(capRes.snapshots).toHaveLength(3);
    expect(capRes.totalFounderDilutionPct).toBeLessThanOrEqual(45);
  });

  it('communicates over real stdio line-delimited JSON-RPC subprocess', async () => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', CLI_ENTRY, '--models-dir', modelsDir, '--skills-dir', skillsDir, 'mcp'],
      { cwd: PROJECT_ROOT, stdio: ['pipe', 'pipe', 'pipe'] },
    );

    const rl = createInterface({ input: child.stdout });
    const responses: Array<Record<string, unknown>> = [];

    const waitForCount = (count: number) =>
      new Promise<void>((resolveWait, rejectWait) => {
        const timer = setTimeout(() => rejectWait(new Error('MCP stdio timeout')), 10_000);
        const onLine = (line: string) => {
          if (!line.trim()) return;
          responses.push(JSON.parse(line) as Record<string, unknown>);
          if (responses.length >= count) {
            clearTimeout(timer);
            rl.off('line', onLine);
            resolveWait();
          }
        };
        rl.on('line', onLine);
      });

    const done = waitForCount(3);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'lint_financial_model', arguments: { modelId: 'b2b-saas-plg' } },
      }) + '\n',
    );
    child.stdin.end();

    await done;
    child.kill();

    expect(responses[0]?.id).toBe(1);
    expect(responses[1]?.id).toBe(2);
    expect((responses[1]?.result as { tools: unknown[] }).tools).toHaveLength(17);
    expect(responses[2]?.id).toBe(3);
  });
});
