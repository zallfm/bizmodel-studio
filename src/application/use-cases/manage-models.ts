/**
 * CRUD, Raw YAML, Duplication, and Template Instantiation Use Case for BusinessModels.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type BusinessModel,
  type ConvertModelCurrencyOptions,
  ModelNotFoundError,
  ModelValidationError,
  convertModelCurrency,
} from '../../domain/index.js';
import type {
  ModelRepository,
  ModelSummary,
  ModelTemplateInfo,
} from '../ports/model-repository.js';

export class ManageModelsUseCase {
  constructor(private readonly modelRepo: ModelRepository) {}

  list(): Promise<ModelSummary[]> {
    return this.modelRepo.list();
  }

  async get(id: string): Promise<BusinessModel> {
    const model = await this.modelRepo.getById(id);
    if (!model) {
      throw new ModelNotFoundError(id);
    }
    return model;
  }

  async getYaml(id: string): Promise<string> {
    const yaml = await this.modelRepo.getRawYaml(id);
    if (yaml === null) {
      throw new ModelNotFoundError(id);
    }
    return yaml;
  }

  async create(model: BusinessModel): Promise<BusinessModel> {
    const existing = await this.modelRepo.getById(model.metadata.id);
    if (existing) {
      throw new ModelValidationError(`Model '${model.metadata.id}' already exists`);
    }
    const now = new Date().toISOString();
    return this.modelRepo.save({
      ...model,
      metadata: {
        ...model.metadata,
        createdAt: model.metadata.createdAt || now,
        updatedAt: now,
      },
    });
  }

  async update(id: string, model: BusinessModel): Promise<BusinessModel> {
    const existing = await this.modelRepo.getById(id);
    if (!existing) {
      throw new ModelNotFoundError(id);
    }
    return this.modelRepo.save({
      ...model,
      metadata: {
        ...model.metadata,
        id,
        createdAt: existing.metadata.createdAt,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  async updateYaml(id: string, yamlContent: string): Promise<BusinessModel> {
    const existing = await this.modelRepo.getById(id);
    if (!existing) {
      throw new ModelNotFoundError(id);
    }
    return this.modelRepo.saveRawYaml(id, yamlContent);
  }

  async duplicate(
    sourceId: string,
    newId: string,
    newName?: string,
  ): Promise<BusinessModel> {
    const source = await this.get(sourceId);
    const existing = await this.modelRepo.getById(newId);
    if (existing) {
      throw new ModelValidationError(`Target model ID '${newId}' already exists`);
    }
    const now = new Date().toISOString();
    return this.modelRepo.save({
      ...source,
      metadata: {
        ...source.metadata,
        id: newId,
        name: newName ?? `${source.metadata.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  async delete(id: string): Promise<void> {
    const existing = await this.modelRepo.getById(id);
    if (!existing) {
      throw new ModelNotFoundError(id);
    }
    await this.modelRepo.delete(id);
  }

  listTemplates(): Promise<ModelTemplateInfo[]> {
    return this.modelRepo.listTemplates();
  }

  createFromTemplate(
    templateId: string,
    newId: string,
    name?: string,
    currency?: string,
    fxRate?: number,
  ): Promise<BusinessModel> {
    return this.modelRepo.createFromTemplate(templateId, newId, name, currency, fxRate);
  }

  async convertCurrency(
    id: string,
    targetCurrency: string,
    opts?: ConvertModelCurrencyOptions,
  ): Promise<BusinessModel> {
    const existing = await this.get(id);
    const normalizedTarget = targetCurrency.trim().toUpperCase();
    const converted = convertModelCurrency(existing, normalizedTarget, opts);
    return this.modelRepo.save({
      ...converted,
      metadata: {
        ...converted.metadata,
        updatedAt: new Date().toISOString(),
      },
    });
  }
}
