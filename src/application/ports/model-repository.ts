/**
 * Model Repository Port (Inbound/Outbound Hexagonal Boundary).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import type { BusinessModel, ModelStage } from '../../domain/index.js';

export interface ModelSummary {
  id: string;
  name: string;
  description: string;
  industry: string;
  currency: string;
  stage: ModelStage;
  updatedAt: string;
  tags: string[];
}

export interface ModelTemplateInfo {
  id: string;
  name: string;
  description: string;
  industry: string;
  stage: ModelStage;
}

export interface ModelRepository {
  list(): Promise<ModelSummary[]>;
  getById(id: string): Promise<BusinessModel | null>;
  getRawYaml(id: string): Promise<string | null>;
  save(model: BusinessModel): Promise<BusinessModel>;
  saveRawYaml(id: string, yamlContent: string): Promise<BusinessModel>;
  delete(id: string): Promise<void>;
  listTemplates(): Promise<ModelTemplateInfo[]>;
  createFromTemplate(
    templateId: string,
    newId: string,
    name?: string,
    currency?: string,
    fxRate?: number,
  ): Promise<BusinessModel>;
}
