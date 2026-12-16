/**
 * Skill Repository Port for SKILL.md Prompt Registry.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { SkillDefinition } from '../../domain/index.js';

export interface SkillRepository {
  list(): Promise<SkillDefinition[]>;
  getById(id: string): Promise<SkillDefinition | null>;
  save(skill: SkillDefinition): Promise<SkillDefinition>;
  delete(id: string): Promise<void>;
}
