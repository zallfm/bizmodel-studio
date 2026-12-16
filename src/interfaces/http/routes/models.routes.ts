/**
 * REST Routes for Financial Models & Built-in Vertical Templates.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../../composition-root.js';
import {
  type BusinessModel,
  ModelValidationError,
  convertModelCurrency,
} from '../../../domain/index.js';
import {
  assertValidSlug,
  validateBusinessModel,
} from '../../../infrastructure/storage/model-schema-validator.js';

export async function registerModelRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.get('/api/v1/templates', async () => {
    const templates = await ctx.manageModels.listTemplates();
    return { templates };
  });

  app.get('/api/v1/models', async () => {
    const summaries = await ctx.manageModels.list();
    const models = await Promise.all(
      summaries.map(async (summary) => {
        const projection = await ctx.evaluateModel.execute(summary.id);
        const lint = await ctx.evaluateModel.lint(summary.id, {
          projection,
          monteCarloIterations: 100,
          seed: 42,
        });
        return {
          ...summary,
          endingArr: projection.metrics.endingArr,
          lintScore: Math.round(lint.score),
          lintGrade: lint.grade,
        };
      }),
    );
    return { models };
  });

  app.post<{
    Body: {
      id?: string;
      name?: string;
      templateId?: string;
      currency?: string;
      fxRate?: number;
      model?: unknown;
    };
  }>('/api/v1/models', async (request, reply) => {
    const body = request.body ?? {};
    const id = assertValidSlug(String(body.id ?? ''), 'model');

    let created: BusinessModel;
    if (body.model !== undefined) {
      const parsed = validateBusinessModel(body.model);
      const now = new Date().toISOString();
      let candidate: BusinessModel = {
        ...parsed,
        metadata: {
          ...parsed.metadata,
          id,
          name: body.name && body.name.trim() ? body.name.trim() : parsed.metadata.name,
          createdAt: parsed.metadata.createdAt || now,
          updatedAt: now,
        },
      };
      if (body.currency !== undefined) {
        if (typeof body.currency !== 'string') {
          throw new ModelValidationError('Field "currency" must be a string');
        }
        const targetCurrency = body.currency.trim().toUpperCase();
        if (
          !targetCurrency ||
          targetCurrency !== candidate.metadata.currency.trim().toUpperCase()
        ) {
          candidate = convertModelCurrency(candidate, targetCurrency, { fxRate: body.fxRate });
        }
      }
      created = await ctx.manageModels.create(candidate);
    } else {
      const templateId =
        body.templateId && body.templateId.trim() ? body.templateId.trim() : 'b2b-saas-plg';
      created = await ctx.manageModels.createFromTemplate(
        templateId,
        id,
        body.name,
        body.currency,
        body.fxRate,
      );
    }

    return reply.status(201).send({
      id: created.metadata.id,
      model: created,
    });
  });

  app.get<{ Params: { id: string } }>('/api/v1/models/:id', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const model = await ctx.manageModels.get(id);
    return { id: model.metadata.id, model };
  });

  app.put<{ Params: { id: string }; Body: unknown }>(
    '/api/v1/models/:id',
    async (request) => {
      const id = assertValidSlug(request.params.id, 'model');
      const parsed = validateBusinessModel(request.body);
      const updated = await ctx.manageModels.update(id, parsed);
      return { id: updated.metadata.id, model: updated };
    },
  );

  app.delete<{ Params: { id: string } }>('/api/v1/models/:id', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    await ctx.manageModels.delete(id);
    return { deleted: true, id };
  });

  app.post<{
    Params: { id: string };
    Body: { newId?: string; name?: string };
  }>('/api/v1/models/:id/duplicate', async (request, reply) => {
    const id = assertValidSlug(request.params.id, 'model');
    const newId = assertValidSlug(String(request.body?.newId ?? ''), 'model');
    if (newId === id) {
      throw new ModelValidationError(`Target model ID '${newId}' already exists`, {
        id: newId,
        conflict: true,
      });
    }
    const duplicated = await ctx.manageModels.duplicate(id, newId, request.body?.name);
    return reply.status(201).send({
      id: duplicated.metadata.id,
      model: duplicated,
    });
  });

  app.post<{
    Params: { id: string };
    Body: { currency?: string; fxRate?: number; scaleValues?: boolean };
  }>('/api/v1/models/:id/currency', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const body = request.body ?? {};
    if (typeof body.currency !== 'string' || body.currency.trim().length === 0) {
      throw new ModelValidationError('Request body must include non-empty string field "currency"');
    }
    if (body.scaleValues !== undefined && typeof body.scaleValues !== 'boolean') {
      throw new ModelValidationError('Field "scaleValues" must be a boolean');
    }
    const updated = await ctx.manageModels.convertCurrency(id, body.currency, {
      fxRate: body.fxRate,
      scaleValues: body.scaleValues,
    });
    return { id: updated.metadata.id, model: updated };
  });

  app.get<{ Params: { id: string } }>('/api/v1/models/:id/yaml', async (request) => {
    const id = assertValidSlug(request.params.id, 'model');
    const yaml = await ctx.manageModels.getYaml(id);
    return { id, yaml };
  });

  app.put<{ Params: { id: string }; Body: { yaml?: string } }>(
    '/api/v1/models/:id/yaml',
    async (request) => {
      const id = assertValidSlug(request.params.id, 'model');
      const yamlContent = request.body?.yaml;
      if (typeof yamlContent !== 'string') {
        throw new ModelValidationError('Request body must include string field "yaml"');
      }
      const updated = await ctx.manageModels.updateYaml(id, yamlContent);
      return { id: updated.metadata.id, model: updated };
    },
  );
}
