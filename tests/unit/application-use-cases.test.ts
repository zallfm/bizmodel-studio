import { describe, expect, it } from 'vitest';
import {
  AnalyzePricingUseCase,
  EvaluateBusinessCaseUseCase,
  EvaluateLeanAccountingUseCase,
  EvaluateModelUseCase,
  ManageModelsUseCase,
  ManageSkillsUseCase,
  RunAiAdvisoryUseCase,
  RunSimulationsUseCase,
  type AiAdvisorPort,
  type ExcelWorkbookExporterPort,
  type ModelRepository,
  type ModelSummary,
  type ModelTemplateInfo,
  type SkillRepository,
} from '../../src/application/index.js';
import {
  ModelNotFoundError,
  ModelValidationError,
  type BusinessModel,
  type SkillDefinition,
} from '../../src/domain/index.js';
import { createHealthySaasModel, createSampleSkill } from './fixtures.js';

function createInMemoryRepos() {
  const models = new Map<string, BusinessModel>();
  const skills = new Map<string, SkillDefinition>();
  const templateModel = createHealthySaasModel('b2b-saas-plg');
  models.set(templateModel.metadata.id, templateModel);
  skills.set('vc-diligence', createSampleSkill());

  const modelRepo: ModelRepository = {
    async list(): Promise<ModelSummary[]> {
      return Array.from(models.values()).map((m) => ({
        id: m.metadata.id,
        name: m.metadata.name,
        description: m.metadata.description,
        industry: m.metadata.industry,
        currency: m.metadata.currency,
        stage: m.metadata.stage,
        updatedAt: m.metadata.updatedAt,
        tags: m.metadata.tags ?? [],
      }));
    },
    async getById(id: string) {
      return models.get(id) ?? null;
    },
    async getRawYaml(id: string) {
      const found = models.get(id);
      return found ? `schemaVersion: "${found.schemaVersion}"\n` : null;
    },
    async save(model: BusinessModel) {
      models.set(model.metadata.id, model);
      return model;
    },
    async saveRawYaml(id: string) {
      const existing = models.get(id);
      if (!existing) throw new ModelNotFoundError(id);
      return existing;
    },
    async delete(id: string) {
      models.delete(id);
    },
    async listTemplates(): Promise<ModelTemplateInfo[]> {
      return [
        {
          id: 'b2b-saas-plg',
          name: templateModel.metadata.name,
          description: templateModel.metadata.description,
          industry: templateModel.metadata.industry,
          stage: templateModel.metadata.stage,
        },
      ];
    },
    async createFromTemplate(templateId: string, newId: string, name?: string) {
      const tpl = models.get(templateId) ?? templateModel;
      const cloned: BusinessModel = {
        ...tpl,
        metadata: { ...tpl.metadata, id: newId, name: name ?? `${tpl.metadata.name} Clone` },
      };
      models.set(newId, cloned);
      return cloned;
    },
  };

  const skillRepo: SkillRepository = {
    async list() {
      return Array.from(skills.values());
    },
    async getById(id: string) {
      return skills.get(id) ?? null;
    },
    async save(skill: SkillDefinition) {
      skills.set(skill.id, skill);
      return skill;
    },
    async delete(id: string) {
      skills.delete(id);
    },
  };

  return { modelRepo, skillRepo };
}

describe('Application Layer Ports & Use Cases', () => {
  it('ManageModelsUseCase handles CRUD, duplication, templates, and not-found errors', async () => {
    const { modelRepo } = createInMemoryRepos();
    const uc = new ManageModelsUseCase(modelRepo);

    expect((await uc.list()).length).toBe(1);
    await expect(uc.get('missing')).rejects.toThrow(ModelNotFoundError);

    const dup = await uc.duplicate('b2b-saas-plg', 'cloned-saas', 'Cloned SaaS');
    expect(dup.metadata.id).toBe('cloned-saas');
    expect(dup.metadata.name).toBe('Cloned SaaS');

    await expect(uc.create(dup)).rejects.toThrow(ModelValidationError);
    const tpl = await uc.createFromTemplate('b2b-saas-plg', 'from-tpl', 'From Template');
    expect(tpl.metadata.id).toBe('from-tpl');

    await uc.delete('cloned-saas');
    await expect(uc.get('cloned-saas')).rejects.toThrow(ModelNotFoundError);
  });

  it('EvaluateModelUseCase, RunSimulationsUseCase, AnalyzePricingUseCase, BusinessCase, and LeanAccounting work end-to-end', async () => {
    const { modelRepo } = createInMemoryRepos();
    const evalUc = new EvaluateModelUseCase(modelRepo);
    const simUc = new RunSimulationsUseCase(modelRepo);
    const pricingUc = new AnalyzePricingUseCase(modelRepo);
    const bcUc = new EvaluateBusinessCaseUseCase(modelRepo);
    const leanUc = new EvaluateLeanAccountingUseCase(modelRepo);

    const proj = await evalUc.execute('b2b-saas-plg');
    expect(proj.metrics.endingArr).toBeGreaterThan(0);

    const scenarios = await evalUc.compareScenarios('b2b-saas-plg');
    expect(scenarios.bull.metrics.endingArr).toBeGreaterThan(scenarios.bear.metrics.endingArr);

    const lint = await evalUc.lint('b2b-saas-plg', { monteCarloIterations: 100 });
    expect(lint.status).toBe('INVESTOR_READY');

    const mdExport = await evalUc.exportReport('b2b-saas-plg', 'markdown');
    expect(typeof mdExport).toBe('string');

    const mc = await simUc.monteCarlo('b2b-saas-plg', { iterations: 50, seed: 1 });
    expect(mc.iterations).toBe(50);

    const tornado = await simUc.tornado('b2b-saas-plg');
    expect(tornado).toHaveLength(7);

    const vwRes = await pricingUc.importVanWestendorpCsv(
      'b2b-saas-plg',
      'tooCheap,cheap,expensive,tooExpensive\n30,60,150,220\n40,80,180,260',
    );
    expect(vwRes.vanWestendorp?.sampleSize).toBe(2);

    const bc = await bcUc.execute('b2b-saas-plg');
    expect(bc.decision).toBe('APPROVE');

    const lean = await leanUc.execute('b2b-saas-plg');
    expect(lean.pivotRecommendation.decision).toBe('PERSEVERE');

    const variance = await evalUc.importActualsCsv(
      'b2b-saas-plg',
      'month,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash\n1,12,0,42,7500,7500,1000,30000,1475000',
    );
    expect(variance.monthsCompared).toBe(1);

    const capTable = await evalUc.evaluateCapTable('b2b-saas-plg');
    expect(capTable.totalFounderDilutionPct).toBeCloseTo(12.0, 2);
    await expect(evalUc.exportExcel('b2b-saas-plg')).rejects.toThrow(ModelValidationError);

    const mockExcelPort: ExcelWorkbookExporterPort = {
      async exportWorkbook(input) {
        expect(input.capTable.snapshots.length).toBeGreaterThanOrEqual(2);
        expect(input.projection.horizonMonths).toBe(36);
        return new Uint8Array([80, 75, 3, 4]);
      },
    };
    const evalUcWithExcel = new EvaluateModelUseCase(modelRepo, mockExcelPort);
    const xlsxBytes = await evalUcWithExcel.exportExcel('b2b-saas-plg');
    expect(xlsxBytes).toEqual(new Uint8Array([80, 75, 3, 4]));
  });

  it('ManageSkillsUseCase & RunAiAdvisoryUseCase support SKILL.md and graceful offline fallback', async () => {
    const { modelRepo, skillRepo } = createInMemoryRepos();
    const skillUc = new ManageSkillsUseCase(skillRepo);

    const created = await skillUc.createOrUpdate({
      markdown: '---\nid: pricing-pro\nname: Pricing Pro\ndescription: Elasticity expert\n---\nCheck Van Westendorp bounds.',
    });
    expect(created.id).toBe('pricing-pro');

    const offlinePort: AiAdvisorPort = {
      isConfigured: () => false,
      async advise() {
        throw new Error('Should not be called');
      },
    };
    const aiUcOffline = new RunAiAdvisoryUseCase(modelRepo, skillRepo, offlinePort);
    const offlineResp = await aiUcOffline.execute({
      modelId: 'b2b-saas-plg',
      mode: 'pricing-advisor',
    });
    expect(offlineResp.offlineFallback).toBe(true);
    expect(offlineResp.skillsApplied).toContain('vc-diligence');

    const onlinePort: AiAdvisorPort = {
      isConfigured: () => true,
      async advise(_req, sys) {
        expect(sys).toContain('Tier-1 VC Diligence');
        return { content: 'Online VC memo', provider: 'openai', model: 'gpt-4o' };
      },
    };
    const aiUcOnline = new RunAiAdvisoryUseCase(modelRepo, skillRepo, onlinePort);
    const onlineResp = await aiUcOnline.execute({
      modelId: 'b2b-saas-plg',
      mode: 'vc-red-team',
    });
    expect(onlineResp.offlineFallback).toBe(false);
    expect(onlineResp.provider).toBe('openai');
  });
});
