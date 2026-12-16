/**
 * AI CFO & Advisory Use Case with SKILL.md Injection and Deterministic Offline Fallback.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type AiAdvisoryRequest,
  type AiAdvisoryResponse,
  type AiModelContext,
  ModelNotFoundError,
  type SkillDefinition,
  analyzePricing,
  buildAiAdvisoryPrompt,
  evaluateBusinessCase,
  evaluateLeanAccounting,
  evaluateModel,
  generateOfflineAdvisory,
  lintModel,
  runTornadoSensitivity,
} from '../../domain/index.js';
import type { AiAdvisorPort } from '../ports/ai-advisor.js';
import type { ModelRepository } from '../ports/model-repository.js';
import type { SkillRepository } from '../ports/skill-repository.js';

export class RunAiAdvisoryUseCase {
  constructor(
    private readonly modelRepo: ModelRepository,
    private readonly skillRepo: SkillRepository,
    private readonly aiAdvisor: AiAdvisorPort,
  ) {}

  async execute(req: AiAdvisoryRequest): Promise<AiAdvisoryResponse> {
    const model = await this.modelRepo.getById(req.modelId);
    if (!model) {
      throw new ModelNotFoundError(req.modelId);
    }

    const scenario = req.scenario ?? 'base';
    const projection = evaluateModel(model, { scenario });
    const pricing = analyzePricing(model.pricing);
    const businessCase = evaluateBusinessCase(model);
    const tornado = runTornadoSensitivity(model, { scenario });
    const leanAccounting = evaluateLeanAccounting(model, tornado, projection);
    const lint = lintModel(model, {
      projection,
      pricing,
      businessCase,
      tornado,
      leanAccounting,
    });

    const ctx: AiModelContext = {
      model,
      projection,
      lint,
      pricing,
      businessCase,
      leanAccounting,
      tornado,
    };

    const allSkills = await this.skillRepo.list();
    let selectedSkills: SkillDefinition[];
    if (req.skillIds && req.skillIds.length > 0) {
      const idSet = new Set(req.skillIds);
      selectedSkills = allSkills.filter((s) => idSet.has(s.id));
    } else {
      selectedSkills = allSkills.filter((s) => s.enabled);
    }
    const skillsApplied = selectedSkills.map((s) => s.id);

    if (req.offlineOnly || !this.aiAdvisor.isConfigured()) {
      return generateOfflineAdvisory(req, ctx, skillsApplied);
    }

    const { systemPrompt, userPrompt } = buildAiAdvisoryPrompt(req, ctx, selectedSkills);
    try {
      const completion = await this.aiAdvisor.advise(req, systemPrompt, userPrompt);
      return {
        modelId: model.metadata.id,
        mode: req.mode,
        provider: completion.provider,
        model: completion.model,
        offlineFallback: false,
        ...(completion.tokensUsed !== undefined ? { tokensUsed: completion.tokensUsed } : {}),
        skillsApplied,
        content: completion.content,
        keyHighlights: [
          `ARR: ${projection.metrics.endingArr} ${model.metadata.currency}`,
          `Lint: ${lint.score}/100 (${lint.grade})`,
          `Lean: ${leanAccounting.pivotRecommendation.decision}`,
        ],
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const safeReason = rawMessage
        .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
        .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
        .slice(0, 280);
      return {
        ...generateOfflineAdvisory(req, ctx, skillsApplied),
        fallbackReason: safeReason || 'Upstream BYOK provider request failed',
      };
    }
  }
}
