/**
 * Excel Workbook Exporter Port (Clean Architecture Boundary).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type {
  BusinessCaseResult,
  BusinessModel,
  CapTableWaterfallResult,
  ProjectionResult,
  ScenarioComparison,
} from '../../domain/index.js';

export interface ExcelExportInput {
  model: BusinessModel;
  projection: ProjectionResult;
  scenarioComparison: ScenarioComparison;
  capTable: CapTableWaterfallResult;
  businessCase: BusinessCaseResult;
}

export interface ExcelWorkbookExporterPort {
  exportWorkbook(input: ExcelExportInput): Promise<Uint8Array>;
}
