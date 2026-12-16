/**
 * REST Route for 5-Provider BYOK AI CFO Advisory.
 * Keys are passed transiently per request and never persisted on disk.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../../composition-root.js';
import {
  type AiAdvisoryMode,
  ModelValidationError,
  type ScenarioName,
} from '../../../domain/index.js';
import {
  ByokAiAdapter,
  type ByokProvider,
  pickPreferredChatModel,
  sanitizeSecretError,
} from '../../../infrastructure/llm/byok-ai-adapter.js';
import { assertValidSlug } from '../../../infrastructure/storage/model-schema-validator.js';

const VALID_MODES = new Set<AiAdvisoryMode>([
  'vc-red-team',
  'pricing-advisor',
  'board-memo',
  'pivot-advisor',
]);

export async function registerAiRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.post<{
    Body: {
      provider?: ByokProvider;
      apiKey?: string;
      baseUrl?: string;
    };
  }>('/api/v1/ai/models', async (request) => {
    const body = request.body ?? {};
    const provider = body.provider ?? 'openai';
    const adapter = new ByokAiAdapter({
      provider: body.provider,
      apiKey: body.apiKey,
      baseUrl: body.baseUrl,
    });

    if (!adapter.isConfigured()) {
      return {
        ok: false,
        provider,
        models: [] as string[],
        latencyMs: 0,
        error: `API key is required for provider '${provider}'`,
      };
    }

    const t0 = Date.now();
    try {
      const models = await adapter.listModels(20_000);
      return {
        ok: true,
        provider,
        models,
        latencyMs: Date.now() - t0,
      };
    } catch (err) {
      const rawErr = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider,
        models: [] as string[],
        latencyMs: Date.now() - t0,
        error: sanitizeSecretError(rawErr, body.apiKey).slice(0, 280),
      };
    }
  });

  app.post<{
    Body: {
      provider?: ByokProvider;
      apiKey?: string;
      model?: string;
      baseUrl?: string;
    };
  }>('/api/v1/ai/test', async (request) => {
    const body = request.body ?? {};
    const provider = body.provider ?? 'openai';
    const requestedModel = body.model?.trim() || undefined;
    const discoveryAdapter = new ByokAiAdapter({
      provider: body.provider,
      apiKey: body.apiKey,
      model: requestedModel,
      baseUrl: body.baseUrl,
      timeoutMs: 60_000,
    });

    if (!discoveryAdapter.isConfigured()) {
      return {
        ok: false,
        provider,
        model: requestedModel ?? '',
        models: [] as string[],
        latencyMs: 0,
        error: `API key is required for provider '${provider}'`,
      };
    }

    const t0 = Date.now();
    let discoveredModels: string[] = [];
    try {
      discoveredModels = await discoveryAdapter.listModels(20_000);
    } catch (err) {
      const rawErr = err instanceof Error ? err.message : String(err);
      const safeErr = sanitizeSecretError(rawErr, body.apiKey).slice(0, 280);
      // Only proceed straight to completion check if the provider does not expose a /models endpoint
      if (!/\bHTTP (404|405|501)\b/i.test(safeErr)) {
        return {
          ok: false,
          provider,
          model: requestedModel ?? '',
          models: [] as string[],
          latencyMs: Date.now() - t0,
          error: safeErr,
        };
      }
    }

    let effectiveModel = requestedModel;
    let autoSelectedModel = false;
    if (discoveredModels.length > 0) {
      if (requestedModel && discoveredModels.includes(requestedModel)) {
        effectiveModel = requestedModel;
      } else {
        effectiveModel = pickPreferredChatModel(discoveredModels) ?? discoveredModels[0];
        autoSelectedModel = Boolean(effectiveModel);
      }
    }

    const completionAdapter = new ByokAiAdapter({
      provider: body.provider,
      apiKey: body.apiKey,
      model: effectiveModel,
      baseUrl: body.baseUrl,
      timeoutMs: 60_000,
    });

    try {
      const out = await completionAdapter.advise(
        { modelId: '_connectivity-test', mode: 'vc-red-team' },
        'You are a connectivity test.',
        'Reply with OK.',
      );
      const latencyMs = Date.now() - t0;
      return {
        ok: true,
        provider: out.provider,
        model: out.model,
        models: discoveredModels,
        autoSelectedModel,
        latencyMs,
        preview: out.content.slice(0, 120),
        ...(out.tokensUsed !== undefined ? { tokensUsed: out.tokensUsed } : {}),
      };
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const rawErr = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider,
        model: effectiveModel ?? '',
        models: discoveredModels,
        autoSelectedModel,
        latencyMs,
        error: sanitizeSecretError(rawErr, body.apiKey).slice(0, 280),
      };
    }
  });

  app.post<{
    Params: { id: string };
    Body: {
      mode?: AiAdvisoryMode;
      question?: string;
      scenario?: ScenarioName;
      skillIds?: string[];
      offlineOnly?: boolean;
      provider?: ByokProvider;
      apiKey?: string;
      model?: string;
      baseUrl?: string;
    };
  }>('/api/v1/models/:id/ai/advise', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const body = request.body ?? {};
    const mode = body.mode;
    if (!mode || !VALID_MODES.has(mode)) {
      throw new ModelValidationError(
        `Invalid AI advisory mode '${String(mode)}'. Expected one of: vc-red-team, pricing-advisor, board-memo, pivot-advisor`,
      );
    }

    const hasPerRequestProvider = Boolean(
      body.provider || body.apiKey || body.model || body.baseUrl,
    );

    return ctx.runAiAdvisoryWithConfig(
      {
        modelId: id,
        mode,
        question: body.question,
        scenario: body.scenario,
        skillIds: body.skillIds,
        offlineOnly: body.offlineOnly,
      },
      hasPerRequestProvider
        ? {
            provider: body.provider,
            apiKey: body.apiKey,
            model: body.model,
            baseUrl: body.baseUrl,
          }
        : undefined,
    );
  });
}
