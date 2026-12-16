/**
 * Evaluate Model, Scenario Comparison, Linter, Exports, and Actuals Variance Use Case.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type ActualsVarianceReport,
  type BusinessModel,
  type CapTableWaterfallResult,
  type EvaluateModelOptions,
  type LintModelOptions,
  type ModelLintReport,
  ModelNotFoundError,
  ModelValidationError,
  type ProjectionResult,
  type ScenarioComparison,
  analyzePricing,
  applyDriverOverrides,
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
  runTornadoSensitivity,
} from '../../domain/index.js';
import type { ExcelWorkbookExporterPort } from '../ports/excel-exporter.js';
import type { ModelRepository } from '../ports/model-repository.js';

export type ExportFormat =
  | 'markdown'
  | 'html'
  | 'csv'
  | 'specforge'
  | 'mermaid'
  | 'json';

export class EvaluateModelUseCase {
  constructor(
    private readonly modelRepo: ModelRepository,
    private readonly excelExporter?: ExcelWorkbookExporterPort,
  ) {}

  private async resolveModel(modelOrId: string | BusinessModel): Promise<BusinessModel> {
    if (typeof modelOrId !== 'string') {
      return modelOrId;
    }
    const found = await this.modelRepo.getById(modelOrId);
    if (!found) {
      throw new ModelNotFoundError(modelOrId);
    }
    return found;
  }

  async execute(
    modelOrId: string | BusinessModel,
    opts?: EvaluateModelOptions,
  ): Promise<ProjectionResult> {
    const model = await this.resolveModel(modelOrId);
    return evaluateModel(model, opts);
  }

  async compareScenarios(modelOrId: string | BusinessModel): Promise<ScenarioComparison> {
    const model = await this.resolveModel(modelOrId);
    return compareScenarios(model);
  }

  async evaluateCapTable(
    modelOrId: string | BusinessModel,
    initialOptionPoolPct = 10,
  ): Promise<CapTableWaterfallResult> {
    const model = await this.resolveModel(modelOrId);
    return evaluateCapTable(model, initialOptionPoolPct);
  }

  async exportExcel(
    modelOrId: string | BusinessModel,
    opts?: EvaluateModelOptions,
  ): Promise<Uint8Array> {
    if (!this.excelExporter) {
      throw new ModelValidationError('Excel workbook exporter adapter is not configured');
    }
    const model = await this.resolveModel(modelOrId);
    const effectiveModel = applyDriverOverrides(model, opts?.overrides);
    const projection = evaluateModel(model, opts);
    const scenarioComparison = compareScenarios(effectiveModel);
    const capTable = evaluateCapTable(effectiveModel);
    const businessCase = evaluateBusinessCase(effectiveModel);

    return this.excelExporter.exportWorkbook({
      model: effectiveModel,
      projection,
      scenarioComparison,
      capTable,
      businessCase,
    });
  }

  async lint(
    modelOrId: string | BusinessModel,
    opts?: LintModelOptions,
  ): Promise<ModelLintReport> {
    const model = await this.resolveModel(modelOrId);
    return lintModel(model, opts);
  }

  async importActualsCsv(modelId: string, csvText: string): Promise<ActualsVarianceReport> {
    const model = await this.resolveModel(modelId);
    const actuals = parseActualsCsv(csvText);
    const updated: BusinessModel = {
      ...model,
      actuals,
      metadata: {
        ...model.metadata,
        updatedAt: new Date().toISOString(),
      },
    };
    await this.modelRepo.save(updated);
    const projection = evaluateModel(updated);
    return calculateActualsVariance(projection, actuals);
  }

  async calculateVariance(modelOrId: string | BusinessModel): Promise<ActualsVarianceReport> {
    const model = await this.resolveModel(modelOrId);
    const projection = evaluateModel(model);
    return calculateActualsVariance(projection, model.actuals ?? []);
  }

  async exportReport(
    modelOrId: string | BusinessModel,
    format: ExportFormat,
    opts?: EvaluateModelOptions,
  ): Promise<unknown> {
    const model = await this.resolveModel(modelOrId);
    const projection = evaluateModel(model, opts);

    switch (format) {
      case 'markdown':
        return exportBoardMemoMarkdown(model, projection);
      case 'html':
        return exportStandaloneHtmlReport(model, projection);
      case 'csv':
        return exportCsvPack(model, projection, analyzePricing(model.pricing));
      case 'specforge':
        return exportSpecForgeBridge(
          model,
          projection,
          evaluateBusinessCase(model),
          evaluateLeanAccounting(model, undefined, projection),
        );
      case 'mermaid':
        return exportDriverMermaidGraph(model, runTornadoSensitivity(model));
      case 'json':
        return { model, projection };
    }
  }
}
