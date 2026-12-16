import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ByokAiAdapter,
  normalizeAnthropicModelsUrl,
  normalizeAnthropicUrl,
  normalizeOpenAiCompatUrl,
  normalizeOpenAiModelsUrl,
  pickPreferredChatModel,
} from '../../src/infrastructure/llm/byok-ai-adapter.js';
import { createHttpServer } from '../../src/interfaces/http/server.js';

const PROJECT_ROOT = resolve(import.meta.dirname, '../..');

describe('HTTP REST API Integration Tests', () => {
  let workDir: string;
  let modelsDir: string;
  let skillsDir: string;
  let app: Awaited<ReturnType<typeof createHttpServer>>['app'];

  beforeAll(async () => {
    workDir = mkdtempSync(join(tmpdir(), 'bizmodel-api-test-'));
    modelsDir = join(workDir, 'models');
    skillsDir = join(workDir, 'skills');
    cpSync(join(PROJECT_ROOT, 'models'), modelsDir, { recursive: true });
    cpSync(join(PROJECT_ROOT, 'skills'), skillsDir, { recursive: true });

    const server = await createHttpServer({ modelsDir, skillsDir });
    app = server.app;
  });

  afterAll(async () => {
    await app.close();
    rmSync(workDir, { recursive: true, force: true });
  });

  it('serves /health, /docs, /docs/json, and /api/v1/templates', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({
      status: 'ok',
      version: '1.0.0',
      service: 'bizmodel-studio',
    });

    const docs = await app.inject({ method: 'GET', url: '/docs' });
    expect(docs.statusCode).toBe(200);

    const docsJson = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(docsJson.statusCode).toBe(200);
    expect(Object.keys(docsJson.json().paths)).toHaveLength(29);

    const tpl = await app.inject({ method: 'GET', url: '/api/v1/templates' });
    expect(tpl.statusCode).toBe(200);
    expect(tpl.json().templates).toHaveLength(6);

    // Instantiate Blank Zero-Start Model in IDR and verify all KPIs start at 0 with no false Cash-Out Cliff
    const blankCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: {
        id: 'blank-idr-smoke',
        name: 'Blank IDR Smoke',
        templateId: 'blank-zero-start',
        currency: 'IDR',
      },
    });
    expect(blankCreate.statusCode).toBe(201);
    const blankEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/blank-idr-smoke/evaluate',
      payload: { scenario: 'base' },
    });
    expect(blankEval.statusCode).toBe(200);
    const bj = blankEval.json();
    expect(bj.projection.metrics.endingArr).toBe(0);
    expect(bj.projection.metrics.endingMrr).toBe(0);
    expect(bj.projection.metrics.endingCustomers).toBe(0);
    expect(bj.projection.endingCash).toBe(0);
    expect(bj.projection.metrics.netBurnMonthly).toBe(0);
    expect(bj.projection.cashOutMonth).toBeNull();
    expect(bj.projection.metrics.totalEquityDilutionPct).toBe(0);

    const blankDel = await app.inject({
      method: 'DELETE',
      url: '/api/v1/models/blank-idr-smoke',
    });
    expect(blankDel.statusCode).toBe(200);
  });

  it('lists starter models and supports full CRUD, YAML editing, duplication, and slug guards', async () => {
    const listRes = await app.inject({ method: 'GET', url: '/api/v1/models' });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json() as { models: Array<{ id: string; lintScore: number }> };
    expect(listBody.models).toHaveLength(4);
    const plg = listBody.models.find((m) => m.id === 'b2b-saas-plg');
    expect(plg?.lintScore).toBeGreaterThanOrEqual(80);

    // Reject path traversal / invalid slug
    const badCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: { id: '../escape', templateId: 'b2b-saas-plg' },
    });
    expect(badCreate.statusCode).toBe(400);

    // Create from template
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: { id: 'acme-test', name: 'Acme Test SaaS', templateId: 'b2b-saas-plg' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().id).toBe('acme-test');

    // Duplicate slug conflict -> 409
    const conflict = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: { id: 'acme-test', templateId: 'b2b-saas-plg' },
    });
    expect(conflict.statusCode).toBe(409);

    // Get + Update JSON
    const fetched = await app.inject({ method: 'GET', url: '/api/v1/models/acme-test' });
    expect(fetched.statusCode).toBe(200);
    const modelObj = fetched.json().model;
    modelObj.financials.monthlyNewCustomers = 20;
    const updated = await app.inject({
      method: 'PUT',
      url: '/api/v1/models/acme-test',
      payload: modelObj,
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().model.financials.monthlyNewCustomers).toBe(20);

    // Raw YAML GET & PUT
    const yamlRes = await app.inject({ method: 'GET', url: '/api/v1/models/acme-test/yaml' });
    expect(yamlRes.statusCode).toBe(200);
    expect(yamlRes.json().yaml).toContain('schemaVersion');

    const badYaml = await app.inject({
      method: 'PUT',
      url: '/api/v1/models/acme-test/yaml',
      payload: { yaml: 'not: valid: model: [unclosed' },
    });
    expect(badYaml.statusCode).toBe(400);

    const goodYamlPut = await app.inject({
      method: 'PUT',
      url: '/api/v1/models/acme-test/yaml',
      payload: { yaml: yamlRes.json().yaml },
    });
    expect(goodYamlPut.statusCode).toBe(200);

    // Duplicate endpoint
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/acme-test/duplicate',
      payload: { newId: 'acme-copy', name: 'Acme Copy' },
    });
    expect(dupRes.statusCode).toBe(201);
    expect(dupRes.json().model.metadata.name).toBe('Acme Copy');

    // Delete both
    const del1 = await app.inject({ method: 'DELETE', url: '/api/v1/models/acme-test' });
    expect(del1.statusCode).toBe(200);
    const del2 = await app.inject({ method: 'DELETE', url: '/api/v1/models/acme-copy' });
    expect(del2.statusCode).toBe(200);
    const missing = await app.inject({ method: 'GET', url: '/api/v1/models/acme-test' });
    expect(missing.statusCode).toBe(404);
  });

  it('supports multi-currency template creation and POST /api/v1/models/:id/currency USD <-> IDR', async () => {
    const createdIdr = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: {
        id: 'acme-idr',
        name: 'Acme IDR SaaS',
        templateId: 'b2b-saas-plg',
        currency: 'IDR',
      },
    });
    expect(createdIdr.statusCode).toBe(201);
    expect(createdIdr.json().model.metadata.currency).toBe('IDR');
    expect(createdIdr.json().model.financials.cac).toBe(480 * 16_000);
    expect(createdIdr.json().model.pricing.tiers[0].monthlyPrice).toBe(69 * 16_000);

    // Convert IDR -> USD
    const toUsd = await app.inject({
      method: 'POST',
      url: '/api/v1/models/acme-idr/currency',
      payload: { currency: 'USD' },
    });
    expect(toUsd.statusCode).toBe(200);
    expect(toUsd.json().id).toBe('acme-idr');
    expect(toUsd.json().model.metadata.currency).toBe('USD');
    expect(toUsd.json().model.financials.cac).toBe(480);
    expect(toUsd.json().model.pricing.tiers[0].monthlyPrice).toBe(69);

    // Convert USD -> IDR
    const toIdr = await app.inject({
      method: 'POST',
      url: '/api/v1/models/acme-idr/currency',
      payload: { currency: 'IDR' },
    });
    expect(toIdr.statusCode).toBe(200);
    expect(toIdr.json().model.metadata.currency).toBe('IDR');
    expect(toIdr.json().model.financials.cac).toBe(480 * 16_000);

    // Label-only currency change
    const labelOnly = await app.inject({
      method: 'POST',
      url: '/api/v1/models/acme-idr/currency',
      payload: { currency: 'SGD', scaleValues: false },
    });
    expect(labelOnly.statusCode).toBe(200);
    expect(labelOnly.json().model.metadata.currency).toBe('SGD');
    expect(labelOnly.json().model.financials.cac).toBe(480 * 16_000);

    // Invalid currency -> 400
    const badCurrency = await app.inject({
      method: 'POST',
      url: '/api/v1/models/acme-idr/currency',
      payload: { currency: 'INVALID' },
    });
    expect(badCurrency.statusCode).toBe(400);

    const del = await app.inject({ method: 'DELETE', url: '/api/v1/models/acme-idr' });
    expect(del.statusCode).toBe(200);
  });

  it('evaluates projections, scenarios, linter, simulations, pricing, business case, lean, actuals, and exports', async () => {
    const evalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/evaluate',
      payload: { scenario: 'base', overrides: { priceMultiplier: 1.1 } },
    });
    expect(evalRes.statusCode).toBe(200);
    expect(evalRes.json().projection.metrics.endingArr).toBeGreaterThan(3500000);
    expect(evalRes.json().lint.score).toBeGreaterThanOrEqual(80);

    // Reject illegal / out-of-range Driver Rail overrides with HTTP 400
    for (const badOverride of [
      { cac: -50 },
      { monthlyLogoChurnRatePct: 150 },
      { priceMultiplier: 0 },
      { discountRatePct: 120 },
    ]) {
      const badEval = await app.inject({
        method: 'POST',
        url: '/api/v1/models/b2b-saas-plg/evaluate',
        payload: { scenario: 'base', overrides: badOverride },
      });
      expect(badEval.statusCode).toBe(400);
      expect(badEval.json().error.code).toBe('MODEL_VALIDATION_ERROR');
    }

    // All 8 Driver Rail overrides apply live to projection, businessCase, and scenario-aware lint
    const allDriversEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/evaluate',
      payload: {
        scenario: 'bear',
        overrides: {
          monthlyNewCustomers: 22,
          monthlyCustomerGrowthRatePct: -5,
          monthlyLogoChurnRatePct: 2.4,
          monthlyExpansionRatePct: 3.4,
          priceMultiplier: 1.15,
          cac: 520,
          initialCash: 1800000,
          discountRatePct: 13,
        },
      },
    });
    expect(allDriversEval.statusCode).toBe(200);
    expect(allDriversEval.json().projection.scenario).toBe('bear');
    expect(allDriversEval.json().businessCase.discountRatePct).toBe(13);

    const bullEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/evaluate',
      payload: { scenario: 'bull', overrides: { initialCash: 250000 } },
    });
    const bearEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/evaluate',
      payload: { scenario: 'bear', overrides: { initialCash: 250000 } },
    });
    expect(bullEval.statusCode).toBe(200);
    expect(bearEval.statusCode).toBe(200);
    const fm15Bull = bullEval
      .json()
      .lint.rules.find((r: { ruleId: string; metricValue?: number }) => r.ruleId === 'FM15');
    const fm15Bear = bearEval
      .json()
      .lint.rules.find((r: { ruleId: string; metricValue?: number }) => r.ruleId === 'FM15');
    expect(fm15Bear.metricValue).toBeGreaterThanOrEqual(fm15Bull.metricValue);

    const scenRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/b2b-saas-plg/scenarios',
    });
    expect(scenRes.statusCode).toBe(200);
    expect(scenRes.json().bull.metrics.endingArr).toBeGreaterThan(
      scenRes.json().bear.metrics.endingArr,
    );

    const lintRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/b2b-saas-plg/lint',
    });
    expect(lintRes.statusCode).toBe(200);
    expect(lintRes.json().rules).toHaveLength(22);
    expect(lintRes.json().score).toBeGreaterThanOrEqual(80);

    const mcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/simulate/monte-carlo',
      payload: { iterations: 100, seed: 42 },
    });
    expect(mcRes.statusCode).toBe(200);
    expect(mcRes.json().iterations).toBe(100);

    const tornadoRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/simulate/tornado',
      payload: { swingPct: 20, targetMetric: 'endingArr' },
    });
    expect(tornadoRes.statusCode).toBe(200);
    expect(tornadoRes.json().items).toHaveLength(7);

    const matrixRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/simulate/matrix',
      payload: {
        rowDriver: 'monthlyNewCustomers',
        colDriver: 'monthlyLogoChurnRatePct',
        steps: 5,
      },
    });
    expect(matrixRes.statusCode).toBe(200);
    expect(matrixRes.json().matrix).toHaveLength(5);

    const goalSeekOk = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/simulate/goal-seek',
      payload: {
        driver: 'priceMultiplier',
        targetMetric: 'endingArr',
        targetValue: 4000000,
      },
    });
    expect(goalSeekOk.statusCode).toBe(200);
    expect(goalSeekOk.json().converged).toBe(true);

    const goalSeekFail = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/simulate/goal-seek',
      payload: {
        driver: 'priceMultiplier',
        targetMetric: 'endingArr',
        targetValue: 999999999999,
      },
    });
    expect(goalSeekFail.statusCode).toBe(422);

    const pricingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/pricing/analyze',
      payload: { priceMultiplier: 1.0 },
    });
    expect(pricingRes.statusCode).toBe(200);
    expect(pricingRes.json().vanWestendorp.sampleSize).toBe(25);

    const surveyCsvRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/pricing/survey-csv',
      payload: {
        persist: false,
        csv: 'tooCheap,cheap,expensive,tooExpensive\n40,80,180,260\n50,90,200,290',
      },
    });
    expect(surveyCsvRes.statusCode).toBe(200);
    expect(surveyCsvRes.json().vanWestendorp.sampleSize).toBe(2);

    const bcRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/corporate-roi-case/business-case',
    });
    expect(bcRes.statusCode).toBe(200);
    expect(bcRes.json().decision).toBe('APPROVE');

    const leanRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/b2b-saas-plg/lean-accounting',
    });
    expect(leanRes.statusCode).toBe(200);
    expect(leanRes.json().pivotRecommendation.decision).toBe('PERSEVERE');

    const actualsRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/actuals-csv',
      payload: {
        persist: false,
        csv: 'month,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash\n1,16,1,60,9000,9000,1450,54000,1488000',
      },
    });
    expect(actualsRes.statusCode).toBe(200);
    expect(actualsRes.json().monthsCompared).toBe(1);

    for (const fmt of ['memo', 'html', 'csv', 'specforge', 'mermaid']) {
      const exp = await app.inject({
        method: 'GET',
        url: `/api/v1/models/b2b-saas-plg/export/${fmt}`,
      });
      expect(exp.statusCode).toBe(200);
      expect(Object.keys(exp.json().files).length).toBeGreaterThanOrEqual(1);
      if (fmt === 'csv') {
        expect(Object.keys(exp.json().files).sort()).toEqual([
          'balance-sheet.csv',
          'cash-flow.csv',
          'cohorts.csv',
          'pnl.csv',
          'pricing.csv',
          'summary.csv',
        ]);
      }
    }

    // Create, evaluate, lint, and fetch 3-statements for manufacturing-plant-idr template
    const mfgCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: {
        id: 'nusantara-mfg-test',
        templateId: 'manufacturing-plant-idr',
      },
    });
    expect(mfgCreate.statusCode).toBe(201);
    expect(mfgCreate.json().model.metadata.currency).toBe('IDR');

    const mfgEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/nusantara-mfg-test/evaluate',
      payload: { scenario: 'base' },
    });
    expect(mfgEval.statusCode).toBe(200);
    const mfgEvalBody = mfgEval.json();
    expect(mfgEvalBody.projection.corporateMetrics.isBalanced).toBe(true);
    expect(mfgEvalBody.projection.corporateMetrics.maxBalanceSheetVariance).toBe(0);
    expect(mfgEvalBody.projection.corporateMetrics.dscr).toBeGreaterThanOrEqual(1.25);
    expect(mfgEvalBody.projection.corporateMetrics.cashConversionCycleDays).toBe(70);
    expect(mfgEvalBody.lint.score).toBeGreaterThanOrEqual(85);
    expect(['A', 'B']).toContain(mfgEvalBody.lint.grade);
    expect(
      mfgEvalBody.lint.findings.filter((f: { severity: string }) => f.severity === 'error'),
    ).toHaveLength(0);

    const stmtRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/nusantara-mfg-test/statements?scenario=base',
    });
    expect(stmtRes.statusCode).toBe(200);
    const stmtBody = stmtRes.json();
    expect(stmtBody.modelId).toBe('nusantara-mfg-test');
    expect(stmtBody.currency).toBe('IDR');
    expect(stmtBody.horizonMonths).toBe(36);
    expect(stmtBody.corporateMetrics.isBalanced).toBe(true);
    expect(stmtBody.monthlyRows).toHaveLength(36);
    expect(stmtBody.monthlyRows[35].balanceSheet.netPpe).toBeGreaterThan(0);
    expect(stmtBody.monthlyRows[35].balanceSheet.balanceCheck).toBe(0);

    const mfgDel = await app.inject({
      method: 'DELETE',
      url: '/api/v1/models/nusantara-mfg-test',
    });
    expect(mfgDel.statusCode).toBe(200);
  });

  it('manages skills CRUD, protects built-in skills, and handles AI advisory + Ollama URL normalization', async () => {
    const listSkills = await app.inject({ method: 'GET', url: '/api/v1/skills' });
    expect(listSkills.statusCode).toBe(200);
    expect(listSkills.json().skills).toHaveLength(6);

    // Built-in skill deletion blocked
    const delBuiltin = await app.inject({
      method: 'DELETE',
      url: '/api/v1/skills/vc-red-teamer',
    });
    expect(delBuiltin.statusCode).toBe(400);

    // Create custom skill
    const createSkill = await app.inject({
      method: 'POST',
      url: '/api/v1/skills',
      payload: {
        id: 'custom-board-critic',
        name: 'Custom Board Critic',
        description: 'Focuses on deferred revenue and rule of 40.',
        role: 'board-observer',
        priority: 70,
        tags: ['custom'],
        instructions: 'Check Rule of 40 and Deferred Revenue bridge.',
      },
    });
    expect(createSkill.statusCode).toBe(201);

    // Conflict on duplicate skill
    const dupSkill = await app.inject({
      method: 'POST',
      url: '/api/v1/skills',
      payload: {
        id: 'custom-board-critic',
        name: 'Custom Board Critic',
        description: 'Dup',
        instructions: 'Dup',
      },
    });
    expect(dupSkill.statusCode).toBe(409);

    // Update & delete custom skill
    const updSkill = await app.inject({
      method: 'PUT',
      url: '/api/v1/skills/custom-board-critic',
      payload: { priority: 88 },
    });
    expect(updSkill.statusCode).toBe(200);
    expect(updSkill.json().priority).toBe(88);

    const delCustom = await app.inject({
      method: 'DELETE',
      url: '/api/v1/skills/custom-board-critic',
    });
    expect(delCustom.statusCode).toBe(200);

    // AI advisory offline fallback
    const aiRes = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/ai/advise',
      payload: {
        mode: 'vc-red-team',
        offlineOnly: true,
        question: 'What is the biggest sensitivity risk?',
      },
    });
    expect(aiRes.statusCode).toBe(200);
    expect(aiRes.json().offlineFallback).toBe(true);
    expect(aiRes.json().skillsApplied).toContain('vc-red-teamer');

    // Verify ByokAiAdapter strips /v1 for Ollama /api/generate
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ response: 'Ollama insight', eval_count: 42 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    try {
      const adapter = new ByokAiAdapter({
        provider: 'ollama',
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'llama3.1',
      });
      expect(adapter.isConfigured()).toBe(true);
      const out = await adapter.advise(
        { modelId: 'b2b-saas-plg', mode: 'vc-red-team' },
        'sys',
        'usr',
      );
      expect(out.content).toBe('Ollama insight');
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://127.0.0.1:11434/api/generate',
        expect.objectContaining({ method: 'POST' }),
      );
    } finally {
      fetchSpy.mockRestore();
    }

    // Verify URL normalization + OpenAI-compat reasoning_content + model discovery & auto-selection
    expect(normalizeOpenAiCompatUrl('https://api.example.com/v1/')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
    expect(normalizeOpenAiCompatUrl('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
    expect(normalizeOpenAiModelsUrl('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/v1/models',
    );
    expect(normalizeAnthropicUrl('https://api.anthropic.com')).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(normalizeAnthropicUrl('https://api.anthropic.com/v1')).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(normalizeAnthropicModelsUrl('https://api.anthropic.com')).toBe(
      'https://api.anthropic.com/v1/models',
    );
    expect(pickPreferredChatModel(['text-embedding-3-small', 'deepseek-v4.1-flash'])).toBe(
      'deepseek-v4.1-flash',
    );

    const compatSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  reasoning_content: 'Mocked reasoning CFO memo',
                },
              },
            ],
            usage: { total_tokens: 128 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Live VC bullet 1' } }],
            usage: { total_tokens: 95 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response('Unauthorized Bearer secret-mock-token', {
          status: 401,
          headers: { 'Content-Type': 'text/plain' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ id: 'text-embedding-3-small' }, { id: 'deepseek-v4.1-flash' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'OK' } }],
            usage: { total_tokens: 12 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ id: 'gpt-6-luna:flex' }, { id: 'deepseek-v4.1-flash' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [{ name: 'llama3.1' }, { name: 'qwen2.5:14b' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response('Unauthorized Bearer bad-secret-mock', {
          status: 401,
          headers: { 'Content-Type': 'text/plain' },
        }),
      );
    try {
      const compatAdapter = new ByokAiAdapter({
        provider: 'openai-compatible',
        baseUrl: 'https://mock.compat.local/v1/chat/completions',
        model: 'mock-reasoner',
        apiKey: 'mock-key-1',
      });
      const compatOut = await compatAdapter.advise(
        { modelId: 'b2b-saas-plg', mode: 'vc-red-team' },
        'sys',
        'usr',
      );
      expect(compatOut.content).toBe('Mocked reasoning CFO memo');
      expect(compatOut.tokensUsed).toBe(128);

      const liveRes = await app.inject({
        method: 'POST',
        url: '/api/v1/models/b2b-saas-plg/ai/advise',
        payload: {
          mode: 'vc-red-team',
          offlineOnly: false,
          provider: 'openai-compatible',
          baseUrl: 'https://mock.compat.local/v1',
          model: 'mock-model',
          apiKey: 'mock-key-2',
        },
      });
      expect(liveRes.statusCode).toBe(200);
      expect(liveRes.json().offlineFallback).toBe(false);
      expect(liveRes.json().tokensUsed).toBe(95);
      expect(liveRes.json().content).toBe('Live VC bullet 1');

      const fallbackRes = await app.inject({
        method: 'POST',
        url: '/api/v1/models/b2b-saas-plg/ai/advise',
        payload: {
          mode: 'vc-red-team',
          offlineOnly: false,
          provider: 'openai-compatible',
          baseUrl: 'https://mock.compat.local/v1',
          model: 'mock-model',
          apiKey: 'mock-key-3',
        },
      });
      expect(fallbackRes.statusCode).toBe(200);
      expect(fallbackRes.json().offlineFallback).toBe(true);
      expect(fallbackRes.json().fallbackReason).toContain('HTTP 401');
      expect(fallbackRes.json().fallbackReason).not.toContain('secret-mock-token');

      // /api/v1/ai/test discovers /models first and auto-selects chat model over invalid default
      const testConnRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/test',
        payload: {
          provider: 'openai-compatible',
          baseUrl: 'https://mock.compat.local/v1',
          model: 'openai/gpt-4o-mini',
          apiKey: 'mock-key-4',
        },
      });
      expect(testConnRes.statusCode).toBe(200);
      expect(testConnRes.json().ok).toBe(true);
      expect(testConnRes.json().autoSelectedModel).toBe(true);
      expect(testConnRes.json().model).toBe('deepseek-v4.1-flash');
      expect(testConnRes.json().models).toEqual(['text-embedding-3-small', 'deepseek-v4.1-flash']);
      expect(testConnRes.json().preview).toBe('OK');

      // /api/v1/ai/models returns discovered model list for openai-compatible & ollama
      const modelsCompatRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/models',
        payload: {
          provider: 'openai-compatible',
          baseUrl: 'https://mock.compat.local/v1',
          apiKey: 'mock-key-5',
        },
      });
      expect(modelsCompatRes.statusCode).toBe(200);
      expect(modelsCompatRes.json().ok).toBe(true);
      expect(modelsCompatRes.json().models).toEqual(['gpt-6-luna:flex', 'deepseek-v4.1-flash']);

      const modelsOllamaRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/models',
        payload: {
          provider: 'ollama',
          baseUrl: 'http://127.0.0.1:11434/v1',
        },
      });
      expect(modelsOllamaRes.statusCode).toBe(200);
      expect(modelsOllamaRes.json().ok).toBe(true);
      expect(modelsOllamaRes.json().models).toEqual(['llama3.1', 'qwen2.5:14b']);

      // /api/v1/ai/test short-circuits immediately when /models returns HTTP 401
      const callCountBefore401 = compatSpy.mock.calls.length;
      const authFailTest = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/test',
        payload: {
          provider: 'openai-compatible',
          baseUrl: 'https://mock.compat.local/v1',
          model: 'openai/gpt-4o-mini',
          apiKey: 'bad-secret-mock',
        },
      });
      expect(authFailTest.statusCode).toBe(200);
      expect(authFailTest.json().ok).toBe(false);
      expect(authFailTest.json().error).toContain('HTTP 401');
      expect(authFailTest.json().error).not.toContain('bad-secret-mock');
      expect(compatSpy.mock.calls.length - callCountBefore401).toBe(1);

      const missingKeyTest = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/test',
        payload: { provider: 'openai-compatible', baseUrl: 'https://mock.compat.local/v1' },
      });
      expect(missingKeyTest.statusCode).toBe(200);
      expect(missingKeyTest.json().ok).toBe(false);
    } finally {
      compatSpy.mockRestore();
    }
  });
});
