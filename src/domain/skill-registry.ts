/**
 * Pure TypeScript SKILL.md YAML Frontmatter Parser, Serializer, Validator,
 * and Token-Budgeted Prompt Composer.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { SkillValidationError } from './errors.js';
import type { SkillDefinition } from './types.js';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function unquoteYamlString(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((item) => unquoteYamlString(item))
    .filter((item) => item.length > 0);
}

/**
 * Validates a partial or complete SkillDefinition.
 */
export function validateSkillDefinition(skill: Partial<SkillDefinition>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!skill.name || skill.name.trim().length === 0) {
    errors.push('Skill name is required');
  }
  if (!skill.description || skill.description.trim().length === 0) {
    errors.push('Skill description is required');
  }
  if (!skill.instructions || skill.instructions.trim().length === 0) {
    errors.push('Skill instructions body cannot be empty');
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Parses a SKILL.md string with YAML frontmatter (`--- ... ---`) into a SkillDefinition.
 */
export function parseSkillMarkdown(markdown: string, idFallback?: string): SkillDefinition {
  const normalized = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const match = normalized.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!match) {
    throw new SkillValidationError('SKILL.md must begin with YAML frontmatter delimited by ---');
  }

  const frontmatterRaw = match[1] ?? '';
  const body = (match[2] ?? '').trim();

  const meta: Record<string, string | string[]> = {};
  let currentListKey: string | null = null;

  for (const line of frontmatterRaw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('- ') && currentListKey) {
      const existing = meta[currentListKey];
      const item = unquoteYamlString(trimmed.slice(2));
      if (Array.isArray(existing)) {
        existing.push(item);
      } else {
        meta[currentListKey] = [item];
      }
      continue;
    }

    currentListKey = null;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();

    if (rawVal === '') {
      meta[key] = [];
      currentListKey = key;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      meta[key] = parseInlineArray(rawVal);
    } else {
      meta[key] = unquoteYamlString(rawVal);
    }
  }

  const name = typeof meta.name === 'string' ? meta.name : '';
  const description = typeof meta.description === 'string' ? meta.description : '';
  const id =
    (typeof meta.id === 'string' && meta.id.trim()) ||
    idFallback ||
    slugify(name) ||
    'custom-skill';
  const role = typeof meta.role === 'string' && meta.role ? meta.role : 'financial-advisor';
  const version = typeof meta.version === 'string' && meta.version ? meta.version : '1.0.0';
  const author = typeof meta.author === 'string' && meta.author ? meta.author : 'zallfm';
  const tags = Array.isArray(meta.tags)
    ? meta.tags
    : typeof meta.tags === 'string' && meta.tags
      ? meta.tags.split(',').map((t) => t.trim()).filter(Boolean)
      : [];
  const enabledStr = typeof meta.enabled === 'string' ? meta.enabled.toLowerCase() : 'true';
  const enabled = enabledStr !== 'false';
  const priorityNum = typeof meta.priority === 'string' ? Number(meta.priority) : 50;
  const priority = Number.isFinite(priorityNum) ? priorityNum : 50;

  const skill: SkillDefinition = {
    id,
    name,
    description,
    role,
    version,
    author,
    tags,
    enabled,
    priority,
    instructions: body,
  };

  const validation = validateSkillDefinition(skill);
  if (!validation.valid) {
    throw new SkillValidationError(`Invalid SKILL.md: ${validation.errors.join('; ')}`, {
      errors: validation.errors,
    });
  }

  return skill;
}

/**
 * Serializes a SkillDefinition back into canonical SKILL.md format.
 */
export function serializeSkillMarkdown(skill: SkillDefinition): string {
  const validation = validateSkillDefinition(skill);
  if (!validation.valid) {
    throw new SkillValidationError(`Cannot serialize invalid skill: ${validation.errors.join('; ')}`);
  }

  const tagsFormatted = skill.tags.map((t) => `"${t}"`).join(', ');
  return [
    '---',
    `id: "${skill.id}"`,
    `name: "${skill.name}"`,
    `description: "${skill.description.replace(/"/g, '\\"')}"`,
    `role: "${skill.role}"`,
    `version: "${skill.version}"`,
    `author: "${skill.author}"`,
    `enabled: ${skill.enabled}`,
    `priority: ${skill.priority}`,
    `tags: [${tagsFormatted}]`,
    '---',
    '',
    skill.instructions.trim(),
    '',
  ].join('\n');
}

/**
 * Composes enabled skills (ordered by priority descending) into a bounded prompt block.
 */
export function composeSkillsPromptBlock(
  skills: readonly SkillDefinition[],
  maxChars = 6000,
): string {
  const active = skills
    .filter((s) => s.enabled)
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));

  if (active.length === 0 || maxChars <= 0) {
    return '';
  }

  const header = '## Active Advisory Skills\n';
  let buffer = header;

  for (const skill of active) {
    const section = `\n### ${skill.name} (${skill.role})\n${skill.description}\n${skill.instructions.trim()}\n`;
    if (buffer.length + section.length <= maxChars) {
      buffer += section;
    } else {
      const remaining = maxChars - buffer.length;
      if (remaining > 80) {
        buffer += section.slice(0, remaining - 4) + '...\n';
      }
      break;
    }
  }

  return buffer.trim();
}
