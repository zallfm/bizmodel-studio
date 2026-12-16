/**
 * Application Composition Root (Hexagonal Dependency Injection Factory).
 * Wires Infrastructure Adapters to Application Use Cases.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { resolve } from 'node:path';
import {
  AnalyzePricingUseCase,
  EvaluateBusinessCaseUseCase,
  EvaluateLeanAccountingUseCase,
  EvaluateModelUseCase,
  ManageModelsUseCase,
  ManageSkillsUseCase,
  RunAiAdvisoryUseCase,
  RunSimulationsUseCase,
} from './application/index.js';
import type { AiAdvisoryRequest, AiAdvisoryResponse } from './domain/index.js';
import { ExcelJsWorkbookExporter } from './infrastructure/export/excel-exporter.js';
import { ByokAiAdapter, type ByokAdapterConfig } from './infrastructure/llm/byok-ai-adapter.js';
import { FsSkillRepository } from './infrastructure/storage/fs-skill-repository.js';
import { YamlModelRepository } from './infrastructure/storage/yaml-model-repository.js';

export interface AppContextOptions {
  modelsDir?: string | undefined;
  skillsDir?: string | undefined;
  aiConfig?: ByokAdapterConfig | undefined;
}

export interface AppContext {
  modelsDir: string;
  skillsDir: string;
  modelRepo: YamlModelRepository;
  skillRepo: FsSkillRepository;
  manageModels: ManageModelsUseCase;
  evaluateModel: EvaluateModelUseCase;
  runSimulations: RunSimulationsUseCase;
  analyzePricing: AnalyzePricingUseCase;
  evaluateBusinessCase: EvaluateBusinessCaseUseCase;
  evaluateLeanAccounting: EvaluateLeanAccountingUseCase;
  manageSkills: ManageSkillsUseCase;
  runAiAdvisory: RunAiAdvisoryUseCase;
  runAiAdvisoryWithConfig: (
    req: AiAdvisoryRequest,
    aiConfig?: ByokAdapterConfig,
  ) => Promise<AiAdvisoryResponse>;
}

export function createAppContext(options?: AppContextOptions): AppContext {
  const modelsDir = resolve(options?.modelsDir ?? process.env.MODELS_DIR ?? './models');
  const skillsDir = resolve(options?.skillsDir ?? process.env.SKILLS_DIR ?? './skills');

  const modelRepo = new YamlModelRepository(modelsDir);
  const skillRepo = new FsSkillRepository(skillsDir);
  const defaultAiAdapter = new ByokAiAdapter(options?.aiConfig);
  const excelExporter = new ExcelJsWorkbookExporter();

  const manageModels = new ManageModelsUseCase(modelRepo);
  const evaluateModel = new EvaluateModelUseCase(modelRepo, excelExporter);
  const runSimulations = new RunSimulationsUseCase(modelRepo);
  const analyzePricing = new AnalyzePricingUseCase(modelRepo);
  const evaluateBusinessCase = new EvaluateBusinessCaseUseCase(modelRepo);
  const evaluateLeanAccounting = new EvaluateLeanAccountingUseCase(modelRepo);
  const manageSkills = new ManageSkillsUseCase(skillRepo);
  const runAiAdvisory = new RunAiAdvisoryUseCase(modelRepo, skillRepo, defaultAiAdapter);

  const runAiAdvisoryWithConfig = (
    req: AiAdvisoryRequest,
    aiConfig?: ByokAdapterConfig,
  ): Promise<AiAdvisoryResponse> => {
    if (!aiConfig) {
      return runAiAdvisory.execute(req);
    }
    const scopedAdvisor = new ByokAiAdapter(aiConfig);
    const scopedUseCase = new RunAiAdvisoryUseCase(modelRepo, skillRepo, scopedAdvisor);
    return scopedUseCase.execute(req);
  };

  return {
    modelsDir,
    skillsDir,
    modelRepo,
    skillRepo,
    manageModels,
    evaluateModel,
    runSimulations,
    analyzePricing,
    evaluateBusinessCase,
    evaluateLeanAccounting,
    manageSkills,
    runAiAdvisory,
    runAiAdvisoryWithConfig,
  };
}
