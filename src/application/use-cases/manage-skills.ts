/**
 * SKILL.md Prompt Registry Management Use Case.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type SkillDefinition,
  SkillValidationError,
  parseSkillMarkdown,
  validateSkillDefinition,
} from '../../domain/index.js';
import type { SkillRepository } from '../ports/skill-repository.js';

export class ManageSkillsUseCase {
  constructor(private readonly skillRepo: SkillRepository) {}

  list(): Promise<SkillDefinition[]> {
    return this.skillRepo.list();
  }

  async get(id: string): Promise<SkillDefinition> {
    const skill = await this.skillRepo.getById(id);
    if (!skill) {
      throw new SkillValidationError(`Skill '${id}' not found`);
    }
    return skill;
  }

  async createOrUpdate(input: SkillDefinition | { id?: string; markdown: string }): Promise<SkillDefinition> {
    const skill: SkillDefinition =
      'markdown' in input
        ? parseSkillMarkdown(input.markdown, input.id)
        : input;

    const validation = validateSkillDefinition(skill);
    if (!validation.valid) {
      throw new SkillValidationError(`Invalid skill: ${validation.errors.join('; ')}`, {
        errors: validation.errors,
      });
    }
    return this.skillRepo.save(skill);
  }

  async delete(id: string): Promise<void> {
    await this.skillRepo.delete(id);
  }
}
