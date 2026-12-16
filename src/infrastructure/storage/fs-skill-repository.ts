/**
 * Filesystem SkillRepository Adapter over skills/<slug>/SKILL.md.
 * Protects built-in skills from deletion while supporting custom skill CRUD and cloning.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import type { SkillRepository } from '../../application/index.js';
import {
  DomainError,
  type SkillDefinition,
  SkillValidationError,
  parseSkillMarkdown,
  serializeSkillMarkdown,
  validateSkillDefinition,
} from '../../domain/index.js';
import { SLUG_PATTERN } from './model-schema-validator.js';

export const BUILTIN_SKILL_IDS = new Set<string>([
  'vc-red-teamer',
  'saas-cfo',
  'pricing-strategist',
  'lean-startup-coach',
  'business-case-analyst',
  'revops-architect',
]);

export class FsSkillRepository implements SkillRepository {
  private readonly rootDir: string;

  constructor(skillsDir: string) {
    this.rootDir = resolve(skillsDir);
  }

  private resolveSkillDir(id: string): string {
    if (!id || !SLUG_PATTERN.test(id)) {
      throw new SkillValidationError(
        `Invalid skill ID '${id}': must match ^[a-z0-9-]+$`,
        { id },
      );
    }
    const target = resolve(this.rootDir, id);
    if (target !== this.rootDir && !target.startsWith(`${this.rootDir}${sep}`)) {
      throw new SkillValidationError(`Path traversal detected for skill ID '${id}'`);
    }
    return target;
  }

  async list(): Promise<SkillDefinition[]> {
    let entries: string[];
    try {
      entries = await readdir(this.rootDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw err;
    }

    const skills: SkillDefinition[] = [];
    for (const entry of entries.sort()) {
      if (!SLUG_PATTERN.test(entry)) continue;
      const skill = await this.getById(entry);
      if (skill) {
        skills.push(skill);
      }
    }

    return skills.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  }

  async getById(id: string): Promise<SkillDefinition | null> {
    const dir = this.resolveSkillDir(id);
    const filePath = join(dir, 'SKILL.md');
    try {
      const info = await stat(filePath);
      if (!info.isFile()) return null;
      const content = await readFile(filePath, 'utf8');
      return parseSkillMarkdown(content, id);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  async save(skill: SkillDefinition): Promise<SkillDefinition> {
    const dir = this.resolveSkillDir(skill.id);
    const validation = validateSkillDefinition(skill);
    if (!validation.valid) {
      throw new SkillValidationError(`Invalid skill: ${validation.errors.join('; ')}`, {
        errors: validation.errors,
      });
    }

    const normalized: SkillDefinition = {
      ...skill,
      author: skill.author || 'zallfm',
      version: skill.version || '1.0.0',
    };

    const markdown = serializeSkillMarkdown(normalized);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'SKILL.md'), markdown, 'utf8');
    return normalized;
  }

  async delete(id: string): Promise<void> {
    const dir = this.resolveSkillDir(id);
    if (BUILTIN_SKILL_IDS.has(id)) {
      throw new SkillValidationError(`Built-in skill '${id}' cannot be deleted`, { id });
    }
    const existing = await this.getById(id);
    if (!existing) {
      throw new DomainError(`Skill '${id}' was not found`, 'SKILL_NOT_FOUND', 404, { id });
    }
    await rm(dir, { recursive: true, force: true });
  }
}
