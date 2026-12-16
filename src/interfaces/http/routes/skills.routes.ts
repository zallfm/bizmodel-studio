/**
 * REST Routes for Pluggable SKILL.md Prompt Registry.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../../composition-root.js';
import {
  DomainError,
  type SkillDefinition,
  SkillValidationError,
  parseSkillMarkdown,
} from '../../../domain/index.js';
import { SLUG_PATTERN } from '../../../infrastructure/storage/model-schema-validator.js';

interface SkillDraftBody {
  id?: string;
  name?: string;
  role?: string;
  description?: string;
  version?: string;
  author?: string;
  tags?: string[];
  enabled?: boolean;
  priority?: number;
  instructions?: string;
  rawMarkdown?: string;
  markdown?: string;
}

function slugifyId(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function draftToSkill(body: SkillDraftBody, forcedId?: string): SkillDefinition {
  const rawMd = body.rawMarkdown ?? body.markdown;
  if (typeof rawMd === 'string' && rawMd.trim().length > 0) {
    const parsed = parseSkillMarkdown(rawMd, forcedId ?? body.id);
    if (forcedId) {
      return { ...parsed, id: forcedId };
    }
    return parsed;
  }

  const name = body.name?.trim() ?? '';
  const id = forcedId ?? (body.id?.trim() || slugifyId(name));
  if (!id || !SLUG_PATTERN.test(id)) {
    throw new SkillValidationError(`Invalid skill ID '${id}': must match ^[a-z0-9-]+$`);
  }

  return {
    id,
    name,
    description: body.description?.trim() ?? '',
    role: body.role?.trim() || 'financial-advisor',
    version: body.version?.trim() || '1.0.0',
    author: body.author?.trim() || 'zallfm',
    tags: Array.isArray(body.tags) ? body.tags : [],
    enabled: body.enabled ?? true,
    priority: typeof body.priority === 'number' ? body.priority : 50,
    instructions: body.instructions ?? '',
  };
}

export async function registerSkillRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.get('/api/v1/skills', async () => {
    const skills = await ctx.manageSkills.list();
    return { skills };
  });

  app.post<{ Body: SkillDraftBody }>('/api/v1/skills', async (request, reply) => {
    const skill = draftToSkill(request.body ?? {});
    const existing = await ctx.skillRepo.getById(skill.id);
    if (existing) {
      return reply.status(409).send({
        error: {
          code: 'SKILL_CONFLICT',
          message: `Skill '${skill.id}' already exists`,
          details: { id: skill.id },
        },
      });
    }
    const created = await ctx.manageSkills.createOrUpdate(skill);
    return reply.status(201).send(created);
  });

  app.put<{ Params: { id: string }; Body: SkillDraftBody }>(
    '/api/v1/skills/:id',
    async (request) => {
      const id = request.params.id;
      if (!SLUG_PATTERN.test(id)) {
        throw new SkillValidationError(`Invalid skill ID '${id}': must match ^[a-z0-9-]+$`);
      }
      const existing = await ctx.skillRepo.getById(id);
      if (!existing) {
        throw new DomainError(`Skill '${id}' was not found`, 'SKILL_NOT_FOUND', 404, { id });
      }
      const body = request.body ?? {};
      const merged: SkillDefinition =
        typeof (body.rawMarkdown ?? body.markdown) === 'string'
          ? draftToSkill(body, id)
          : {
              ...existing,
              id,
              name: body.name !== undefined ? body.name.trim() : existing.name,
              description:
                body.description !== undefined ? body.description.trim() : existing.description,
              role: body.role !== undefined ? body.role.trim() : existing.role,
              version: body.version !== undefined ? body.version.trim() : existing.version,
              author: body.author !== undefined ? body.author.trim() : existing.author,
              tags: body.tags !== undefined ? body.tags : existing.tags,
              enabled: body.enabled !== undefined ? body.enabled : existing.enabled,
              priority: body.priority !== undefined ? body.priority : existing.priority,
              instructions:
                body.instructions !== undefined ? body.instructions : existing.instructions,
            };

      return ctx.manageSkills.createOrUpdate(merged);
    },
  );

  app.delete<{ Params: { id: string } }>('/api/v1/skills/:id', async (request) => {
    const id = request.params.id;
    if (!SLUG_PATTERN.test(id)) {
      throw new SkillValidationError(`Invalid skill ID '${id}': must match ^[a-z0-9-]+$`);
    }
    await ctx.manageSkills.delete(id);
    return { deleted: true, id };
  });
}
