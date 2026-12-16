/**
 * Typed REST API Client matching all 22 OpenAPI paths in docs/02-system-analysis/openapi.yaml.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type {
  ActualsVarianceReport,
  AiAdvisoryMode,
  AiAdvisoryResponse,
  BusinessCaseResult,
  BusinessModel,
  CapTableWaterfallResult,
  CorporateCreditMetrics,
  DriverOverrides,
  GoalSeekResult,
  GoalSeekTargetMetric,
  LeanAccountingResult,
  ModelLintReport,
  ModelStage,
  MonteCarloResult,
  MonthlyFinancialRow,
  PricingAnalysisResult,
  ProjectionResult,
  ScenarioComparison,
  ScenarioName,
  SensitivityMatrixResult,
  SensitivityTargetMetric,
  SkillDefinition,
  TornadoDriverKey,
  TornadoItem,
} from '../domain/types.js';

export type ByokProvider = 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'openai-compatible';

export interface HealthResponse {
  status: string;
  version: string;
  service: string;
}

export interface ModelTemplateSummary {
  id: string;
  name: string;
  industry: string;
  description: string;
  stage?: ModelStage | undefined;
}

export interface ModelSummaryDto {
  id: string;
  name: string;
  industry: string;
  currency: string;
  endingArr?: number | undefined;
  lintScore?: number | undefined;
  lintGrade?: string | undefined;
  stage?: ModelStage | undefined;
  description?: string | undefined;
  updatedAt?: string | undefined;
  tags?: string[] | undefined;
}

export interface BusinessModelEnvelope {
  id: string;
  model: BusinessModel;
}

export interface CreateModelRequest {
  id: string;
  name?: string | undefined;
  templateId?: string | undefined;
  currency?: string | undefined;
  fxRate?: number | undefined;
  model?: BusinessModel | undefined;
}

export interface ConvertCurrencyRequest {
  currency: string;
  fxRate?: number | undefined;
  scaleValues?: boolean | undefined;
}

export interface EvaluationResponse {
  projection: ProjectionResult;
  lint: ModelLintReport;
  businessCase?: BusinessCaseResult | undefined;
}

export interface TornadoResponse {
  targetMetric: SensitivityTargetMetric;
  items: TornadoItem[];
}

export interface ExportResponse {
  format: string;
  files: Record<string, string>;
}

export interface ThreeStatementsResponse {
  modelId: string;
  scenario: ScenarioName;
  currency: string;
  horizonMonths: number;
  corporateMetrics: CorporateCreditMetrics;
  monthlyRows: MonthlyFinancialRow[];
}

export interface SkillDraft {
  id?: string | undefined;
  name?: string | undefined;
  role?: string | undefined;
  description?: string | undefined;
  tags?: string[] | undefined;
  enabled?: boolean | undefined;
  priority?: number | undefined;
  instructions?: string | undefined;
  rawMarkdown?: string | undefined;
}

export interface AiAdvisePayload {
  mode: AiAdvisoryMode;
  question?: string | undefined;
  scenario?: ScenarioName | undefined;
  skillIds?: string[] | undefined;
  offlineOnly?: boolean | undefined;
  provider?: ByokProvider | undefined;
  apiKey?: string | undefined;
  model?: string | undefined;
  baseUrl?: string | undefined;
}

export interface AiConnectionTestPayload {
  provider?: ByokProvider | undefined;
  apiKey?: string | undefined;
  model?: string | undefined;
  baseUrl?: string | undefined;
}

export interface AiConnectionTestResponse {
  ok: boolean;
  provider: string;
  model: string;
  models?: string[] | undefined;
  autoSelectedModel?: boolean | undefined;
  latencyMs: number;
  preview?: string | undefined;
  tokensUsed?: number | undefined;
  error?: string | undefined;
}

export interface AiListModelsPayload {
  provider?: ByokProvider | undefined;
  apiKey?: string | undefined;
  baseUrl?: string | undefined;
}

export interface AiListModelsResponse {
  ok: boolean;
  provider: string;
  models: string[];
  latencyMs: number;
  error?: string | undefined;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text.trim().length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      if (!res.ok) {
        throw new ApiError(res.status, 'HTTP_ERROR', text || res.statusText);
      }
    }
  }

  if (!res.ok) {
    const errObj =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }).error
        : undefined;
    throw new ApiError(
      res.status,
      errObj?.code ?? 'HTTP_ERROR',
      errObj?.message ?? res.statusText,
      errObj?.details,
    );
  }

  return parsed as T;
}

function unwrapModelEnvelope(res: BusinessModelEnvelope | BusinessModel): BusinessModel {
  if (res && typeof res === 'object' && 'model' in res) {
    return res.model;
  }
  return res;
}

export const api = {
  // 1. GET /health
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/health');
  },

  // 2. GET /api/v1/templates
  async listTemplates(): Promise<ModelTemplateSummary[]> {
    const res = await requestJson<{ templates: ModelTemplateSummary[] }>('/api/v1/templates');
    return res.templates;
  },

  // 3. GET /api/v1/models
  async listModels(): Promise<ModelSummaryDto[]> {
    const res = await requestJson<{ models: ModelSummaryDto[] }>('/api/v1/models');
    return res.models;
  },

  // 4. POST /api/v1/models
  async createModel(body: CreateModelRequest): Promise<BusinessModel> {
    const res = await requestJson<BusinessModelEnvelope | BusinessModel>('/api/v1/models', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return unwrapModelEnvelope(res);
  },

  // 5. GET /api/v1/models/{id}
  async getModel(id: string): Promise<BusinessModel> {
    const res = await requestJson<BusinessModelEnvelope | BusinessModel>(
      `/api/v1/models/${encodeURIComponent(id)}`,
    );
    return unwrapModelEnvelope(res);
  },

  // 6. PUT /api/v1/models/{id}
  async updateModel(id: string, model: BusinessModel): Promise<BusinessModel> {
    const res = await requestJson<BusinessModelEnvelope | BusinessModel>(
      `/api/v1/models/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(model),
      },
    );
    return unwrapModelEnvelope(res);
  },

  // 7. DELETE /api/v1/models/{id}
  deleteModel(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/models/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // 8. POST /api/v1/models/{id}/duplicate
  async duplicateModel(id: string, newId: string, name?: string): Promise<BusinessModel> {
    const res = await requestJson<BusinessModelEnvelope | BusinessModel>(
      `/api/v1/models/${encodeURIComponent(id)}/duplicate`,
      {
        method: 'POST',
        body: JSON.stringify({ newId, ...(name ? { name } : {}) }),
      },
    );
    return unwrapModelEnvelope(res);
  },

  // 8b. POST /api/v1/models/{id}/currency
  async convertModelCurrency(
    id: string,
    body: ConvertCurrencyRequest,
  ): Promise<BusinessModel> {
    const res = await requestJson<BusinessModelEnvelope | BusinessModel>(
      `/api/v1/models/${encodeURIComponent(id)}/currency`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return unwrapModelEnvelope(res);
  },

  // 9. GET /api/v1/models/{id}/yaml
  getModelYaml(id: string): Promise<{ id: string; yaml: string }> {
    return requestJson<{ id: string; yaml: string }>(
      `/api/v1/models/${encodeURIComponent(id)}/yaml`,
    );
  },

  // 10. PUT /api/v1/models/{id}/yaml
  async updateModelYaml(id: string, yaml: string): Promise<BusinessModel> {
    const res = await requestJson<BusinessModelEnvelope | BusinessModel>(
      `/api/v1/models/${encodeURIComponent(id)}/yaml`,
      {
        method: 'PUT',
        body: JSON.stringify({ yaml }),
      },
    );
    return unwrapModelEnvelope(res);
  },

  // 11. POST /api/v1/models/{id}/evaluate
  evaluateModel(
    id: string,
    body?: { scenario?: ScenarioName | undefined; overrides?: DriverOverrides | undefined },
    signal?: AbortSignal | undefined,
  ): Promise<EvaluationResponse> {
    return requestJson<EvaluationResponse>(
      `/api/v1/models/${encodeURIComponent(id)}/evaluate`,
      {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
        ...(signal ? { signal } : {}),
      },
    );
  },

  // 12. GET /api/v1/models/{id}/scenarios
  compareScenarios(id: string): Promise<ScenarioComparison> {
    return requestJson<ScenarioComparison>(
      `/api/v1/models/${encodeURIComponent(id)}/scenarios`,
    );
  },

  // 13. GET /api/v1/models/{id}/lint
  lintModel(id: string): Promise<ModelLintReport> {
    return requestJson<ModelLintReport>(`/api/v1/models/${encodeURIComponent(id)}/lint`);
  },

  // 14. POST /api/v1/models/{id}/simulate/monte-carlo
  simulateMonteCarlo(
    id: string,
    body?: { iterations?: number | undefined; seed?: number | undefined; scenario?: ScenarioName | undefined },
  ): Promise<MonteCarloResult> {
    return requestJson<MonteCarloResult>(
      `/api/v1/models/${encodeURIComponent(id)}/simulate/monte-carlo`,
      {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      },
    );
  },

  // 15. POST /api/v1/models/{id}/simulate/tornado
  simulateTornado(
    id: string,
    body?: {
      swingPct?: number | undefined;
      targetMetric?: SensitivityTargetMetric | undefined;
      scenario?: ScenarioName | undefined;
    },
  ): Promise<TornadoResponse> {
    return requestJson<TornadoResponse>(
      `/api/v1/models/${encodeURIComponent(id)}/simulate/tornado`,
      {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      },
    );
  },

  // 16. POST /api/v1/models/{id}/simulate/matrix
  simulateMatrix(
    id: string,
    body?: {
      rowDriver?: TornadoDriverKey | undefined;
      colDriver?: TornadoDriverKey | undefined;
      targetMetric?: SensitivityTargetMetric | undefined;
      steps?: number | undefined;
      scenario?: ScenarioName | undefined;
    },
  ): Promise<SensitivityMatrixResult> {
    return requestJson<SensitivityMatrixResult>(
      `/api/v1/models/${encodeURIComponent(id)}/simulate/matrix`,
      {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      },
    );
  },

  // 17. POST /api/v1/models/{id}/simulate/goal-seek
  simulateGoalSeek(
    id: string,
    body: {
      driver: TornadoDriverKey;
      targetMetric: GoalSeekTargetMetric;
      targetValue: number;
      minBound?: number | undefined;
      maxBound?: number | undefined;
      scenario?: ScenarioName | undefined;
    },
  ): Promise<GoalSeekResult> {
    return requestJson<GoalSeekResult>(
      `/api/v1/models/${encodeURIComponent(id)}/simulate/goal-seek`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  // 18. POST /api/v1/models/{id}/pricing/analyze
  analyzePricing(id: string, priceMultiplier?: number): Promise<PricingAnalysisResult> {
    return requestJson<PricingAnalysisResult>(
      `/api/v1/models/${encodeURIComponent(id)}/pricing/analyze`,
      {
        method: 'POST',
        body: JSON.stringify(
          priceMultiplier !== undefined ? { priceMultiplier } : {},
        ),
      },
    );
  },

  // 19. POST /api/v1/models/{id}/pricing/survey-csv
  importPricingSurveyCsv(
    id: string,
    csv: string,
    persist = true,
  ): Promise<PricingAnalysisResult> {
    return requestJson<PricingAnalysisResult>(
      `/api/v1/models/${encodeURIComponent(id)}/pricing/survey-csv`,
      {
        method: 'POST',
        body: JSON.stringify({ csv, persist }),
      },
    );
  },

  // 20. GET /api/v1/models/{id}/business-case
  evaluateBusinessCase(id: string): Promise<BusinessCaseResult> {
    return requestJson<BusinessCaseResult>(
      `/api/v1/models/${encodeURIComponent(id)}/business-case`,
    );
  },

  // 21. GET /api/v1/models/{id}/lean-accounting
  evaluateLeanAccounting(id: string): Promise<LeanAccountingResult> {
    return requestJson<LeanAccountingResult>(
      `/api/v1/models/${encodeURIComponent(id)}/lean-accounting`,
    );
  },

  // 22. POST /api/v1/models/{id}/actuals-csv
  importActualsCsv(
    id: string,
    csv: string,
    persist = true,
    scenario?: ScenarioName,
  ): Promise<ActualsVarianceReport> {
    return requestJson<ActualsVarianceReport>(
      `/api/v1/models/${encodeURIComponent(id)}/actuals-csv`,
      {
        method: 'POST',
        body: JSON.stringify({ csv, persist, ...(scenario ? { scenario } : {}) }),
      },
    );
  },

  // 22b. GET /api/v1/models/{id}/actuals-variance
  getActualsVariance(
    id: string,
    scenario?: ScenarioName,
    blendActuals?: boolean,
  ): Promise<ActualsVarianceReport> {
    const params = new URLSearchParams();
    if (scenario) params.set('scenario', scenario);
    if (blendActuals) params.set('blendActuals', 'true');
    const qs = params.toString();
    return requestJson<ActualsVarianceReport>(
      `/api/v1/models/${encodeURIComponent(id)}/actuals-variance${qs ? `?${qs}` : ''}`,
    );
  },

  // 22c. GET /api/v1/models/{id}/cap-table
  getCapTable(id: string): Promise<CapTableWaterfallResult> {
    return requestJson<CapTableWaterfallResult>(
      `/api/v1/models/${encodeURIComponent(id)}/cap-table`,
    );
  },

  // 22d. GET /api/v1/models/{id}/statements
  getThreeStatements(
    id: string,
    scenario?: ScenarioName,
    blendActuals?: boolean,
  ): Promise<ThreeStatementsResponse> {
    const params = new URLSearchParams();
    if (scenario) params.set('scenario', scenario);
    if (blendActuals) params.set('blendActuals', 'true');
    const qs = params.toString();
    return requestJson<ThreeStatementsResponse>(
      `/api/v1/models/${encodeURIComponent(id)}/statements${qs ? `?${qs}` : ''}`,
    );
  },

  // 23. GET /api/v1/models/{id}/export/{format}
  exportModel(
    id: string,
    format: 'memo' | 'html' | 'csv' | 'specforge' | 'mermaid',
    scenario?: ScenarioName,
  ): Promise<ExportResponse> {
    const params = new URLSearchParams();
    if (scenario) params.set('scenario', scenario);
    const qs = params.toString();
    return requestJson<ExportResponse>(
      `/api/v1/models/${encodeURIComponent(id)}/export/${encodeURIComponent(format)}${qs ? `?${qs}` : ''}`,
    );
  },

  // 23b. GET /api/v1/models/{id}/export/xlsx
  async downloadExcelWorkbook(
    id: string,
    scenario: ScenarioName = 'base',
    blendActuals?: boolean,
  ): Promise<Blob> {
    const params = new URLSearchParams({ scenario });
    if (blendActuals) params.set('blendActuals', 'true');
    const res = await fetch(
      `/api/v1/models/${encodeURIComponent(id)}/export/xlsx?${params.toString()}`,
    );
    if (!res.ok) {
      const text = await res.text();
      let errMsg = res.statusText;
      let errCode = 'HTTP_ERROR';
      if (text.trim().length > 0) {
        try {
          const parsed = JSON.parse(text) as { error?: { code?: string; message?: string } };
          errCode = parsed.error?.code ?? errCode;
          errMsg = parsed.error?.message ?? text;
        } catch {
          errMsg = text;
        }
      }
      throw new ApiError(res.status, errCode, errMsg);
    }
    return res.blob();
  },

  // 24. GET /api/v1/skills
  async listSkills(): Promise<SkillDefinition[]> {
    const res = await requestJson<{ skills: SkillDefinition[] }>('/api/v1/skills');
    return res.skills;
  },

  // 25. POST /api/v1/skills
  createSkill(draft: SkillDraft): Promise<SkillDefinition> {
    return requestJson<SkillDefinition>('/api/v1/skills', {
      method: 'POST',
      body: JSON.stringify(draft),
    });
  },

  // 26. PUT /api/v1/skills/{id}
  updateSkill(id: string, draft: SkillDraft): Promise<SkillDefinition> {
    return requestJson<SkillDefinition>(`/api/v1/skills/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(draft),
    });
  },

  // 27. DELETE /api/v1/skills/{id}
  deleteSkill(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/v1/skills/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // 28. POST /api/v1/ai/models
  listAiModels(payload: AiListModelsPayload): Promise<AiListModelsResponse> {
    return requestJson<AiListModelsResponse>('/api/v1/ai/models', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // 29. POST /api/v1/ai/test
  testAiConnection(payload: AiConnectionTestPayload): Promise<AiConnectionTestResponse> {
    return requestJson<AiConnectionTestResponse>('/api/v1/ai/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // 30. POST /api/v1/models/{id}/ai/advise
  runAiAdvisory(id: string, payload: AiAdvisePayload): Promise<AiAdvisoryResponse> {
    return requestJson<AiAdvisoryResponse>(
      `/api/v1/models/${encodeURIComponent(id)}/ai/advise`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },
};
