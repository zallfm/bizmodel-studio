/**
 * Filesystem YAML ModelRepository Adapter.
 * Stores models at models/<slug>/model.yaml with auto-loaded/saved sibling
 * actuals.csv and pricing-survey.csv, strict slug sanitization, and path containment.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import type {
  ModelRepository,
  ModelSummary,
  ModelTemplateInfo,
} from '../../application/index.js';
import {
  type BusinessModel,
  ModelNotFoundError,
  ModelValidationError,
  type MonthlyActual,
  type VanWestendorpPoint,
  convertModelCurrency,
  parseActualsCsv,
  parseVanWestendorpCsv,
} from '../../domain/index.js';
import { getBuiltinTemplates, getTemplateModel } from '../templates/builtin-templates.js';
import {
  SLUG_PATTERN,
  assertValidSlug,
  parseModelYaml,
  stringifyModelYaml,
} from './model-schema-validator.js';

function formatActualsCsv(actuals: readonly MonthlyActual[]): string {
  const header =
    'month,period,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash';
  const lines = actuals.map((a) =>
    [
      a.month,
      a.period ?? `M${a.month}`,
      a.newCustomers,
      a.churnedCustomers,
      a.endingCustomers,
      a.mrr,
      a.revenue,
      a.cogs,
      a.opex,
      a.endingCash,
    ].join(','),
  );
  return [header, ...lines].join('\n') + '\n';
}

function formatPricingSurveyCsv(survey: readonly VanWestendorpPoint[]): string {
  const header = 'respondentId,tooCheap,cheap,expensive,tooExpensive';
  const lines = survey.map((pt, idx) =>
    [
      pt.respondentId ?? `r-${String(idx + 1).padStart(3, '0')}`,
      pt.tooCheap,
      pt.cheap,
      pt.expensive,
      pt.tooExpensive,
    ].join(','),
  );
  return [header, ...lines].join('\n') + '\n';
}

async function readOptionalFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export class YamlModelRepository implements ModelRepository {
  private readonly rootDir: string;

  constructor(modelsDir: string) {
    this.rootDir = resolve(modelsDir);
  }

  private resolveModelDir(id: string): string {
    assertValidSlug(id, 'model');
    const target = resolve(this.rootDir, id);
    if (target !== this.rootDir && !target.startsWith(`${this.rootDir}${sep}`)) {
      throw new ModelValidationError(`Path traversal detected for model ID '${id}'`);
    }
    return target;
  }

  async list(): Promise<ModelSummary[]> {
    let entries: string[];
    try {
      entries = await readdir(this.rootDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw err;
    }

    const summaries: ModelSummary[] = [];
    for (const entry of entries.sort()) {
      if (!SLUG_PATTERN.test(entry)) continue;
      const model = await this.getById(entry);
      if (!model) continue;
      summaries.push({
        id: model.metadata.id,
        name: model.metadata.name,
        description: model.metadata.description,
        industry: model.metadata.industry,
        currency: model.metadata.currency,
        stage: model.metadata.stage,
        updatedAt: model.metadata.updatedAt,
        tags: model.metadata.tags ?? [],
      });
    }

    return summaries;
  }

  async getById(id: string): Promise<BusinessModel | null> {
    const dir = this.resolveModelDir(id);
    const yamlPath = join(dir, 'model.yaml');
    let yamlContent: string;
    try {
      const info = await stat(yamlPath);
      if (!info.isFile()) return null;
      yamlContent = await readFile(yamlPath, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }

    let model = parseModelYaml(yamlContent);

    // Auto-load sibling actuals.csv if model.actuals is not populated
    if (!model.actuals || model.actuals.length === 0) {
      const actualsCsv = await readOptionalFile(join(dir, 'actuals.csv'));
      if (actualsCsv && actualsCsv.trim().length > 0) {
        model = {
          ...model,
          actuals: parseActualsCsv(actualsCsv),
        };
      }
    }

    // Auto-load sibling pricing-survey.csv if vanWestendorpSurvey is empty
    if (model.pricing.vanWestendorpSurvey.length === 0) {
      const surveyCsv = await readOptionalFile(join(dir, 'pricing-survey.csv'));
      if (surveyCsv && surveyCsv.trim().length > 0) {
        model = {
          ...model,
          pricing: {
            ...model.pricing,
            vanWestendorpSurvey: parseVanWestendorpCsv(surveyCsv),
          },
        };
      }
    }

    return model;
  }

  async getRawYaml(id: string): Promise<string | null> {
    const dir = this.resolveModelDir(id);
    return readOptionalFile(join(dir, 'model.yaml'));
  }

  async save(model: BusinessModel): Promise<BusinessModel> {
    const id = assertValidSlug(model.metadata.id, 'model');
    const dir = this.resolveModelDir(id);
    await mkdir(dir, { recursive: true });

    const yamlText = stringifyModelYaml(model);
    await writeFile(join(dir, 'model.yaml'), yamlText, 'utf8');

    if (model.actuals && model.actuals.length > 0) {
      await writeFile(join(dir, 'actuals.csv'), formatActualsCsv(model.actuals), 'utf8');
    }

    if (model.pricing.vanWestendorpSurvey.length > 0) {
      await writeFile(
        join(dir, 'pricing-survey.csv'),
        formatPricingSurveyCsv(model.pricing.vanWestendorpSurvey),
        'utf8',
      );
    }

    return model;
  }

  async saveRawYaml(id: string, yamlContent: string): Promise<BusinessModel> {
    assertValidSlug(id, 'model');
    const parsed = parseModelYaml(yamlContent);
    const normalized: BusinessModel = {
      ...parsed,
      metadata: {
        ...parsed.metadata,
        id,
        updatedAt: new Date().toISOString(),
      },
    };
    return this.save(normalized);
  }

  async delete(id: string): Promise<void> {
    const dir = this.resolveModelDir(id);
    const existing = await this.getRawYaml(id);
    if (existing === null) {
      throw new ModelNotFoundError(id);
    }
    await rm(dir, { recursive: true, force: true });
  }

  async listTemplates(): Promise<ModelTemplateInfo[]> {
    return getBuiltinTemplates();
  }

  async createFromTemplate(
    templateId: string,
    newId: string,
    name?: string,
    currency?: string,
    fxRate?: number,
  ): Promise<BusinessModel> {
    assertValidSlug(newId, 'model');
    const existing = await this.getById(newId);
    if (existing) {
      throw new ModelValidationError(`Model '${newId}' already exists`, {
        id: newId,
        conflict: true,
      });
    }

    const template = getTemplateModel(templateId);
    if (!template) {
      throw new ModelValidationError(`Unknown template '${templateId}'`, {
        templateId,
      });
    }

    const now = new Date().toISOString();
    let created: BusinessModel = {
      ...template,
      metadata: {
        ...template.metadata,
        id: newId,
        name: name && name.trim().length > 0 ? name.trim() : template.metadata.name,
        createdAt: now,
        updatedAt: now,
      },
    };

    if (currency !== undefined) {
      const normalizedCurrency = currency.trim().toUpperCase();
      if (
        !normalizedCurrency ||
        normalizedCurrency !== created.metadata.currency.trim().toUpperCase()
      ) {
        created = convertModelCurrency(created, normalizedCurrency, { fxRate });
      }
    }

    return this.save(created);
  }
}
