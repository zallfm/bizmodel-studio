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
      model?: string;
      baseUrl?: string;
    };
  }>('/api/v1/ai/test', async (request) => {
    const body = request.body ?? {};
    const provider = body.provider ?? 'openai';
    const adapter = new ByokAiAdapter({
      provider: body.provider,
      apiKey: body.apiKey,
      model: body.model,
      baseUrl: body.baseUrl,
      timeoutMs: 60_000,
    });

    if (!adapter.isConfigured()) {
      return {
        ok: false,
        provider,
        model: body.model ?? '',
        latencyMs: 0,
        error: `API key is required for provider '${provider}'`,
      };
    }

    const t0 = Date.now();
    try {
      const out = await adapter.advise(
        { modelId: '_connectivity-test', mode: 'vc-red-team' },
        'You are a connectivity test.',
        'Reply with OK.',
      );
      const latencyMs = Date.now() - t0;
      return {
        ok: true,
        provider: out.provider,
        model: out.model,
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
        model: body.model ?? '',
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
