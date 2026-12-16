/**
 * Pricing Tier & Van Westendorp Survey Analysis Use Case.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type BusinessModel,
  ModelNotFoundError,
  type PricingAnalysisResult,
  analyzePricing,
  parseVanWestendorpCsv,
} from '../../domain/index.js';
import type { ModelRepository } from '../ports/model-repository.js';

export class AnalyzePricingUseCase {
  constructor(private readonly modelRepo: ModelRepository) {}

  private async resolveModel(modelOrId: string | BusinessModel): Promise<BusinessModel> {
    if (typeof modelOrId !== 'string') {
      return modelOrId;
    }
    const found = await this.modelRepo.getById(modelOrId);
    if (!found) {
      throw new ModelNotFoundError(modelOrId);
    }
    return found;
  }

  async analyze(
    modelOrId: string | BusinessModel,
    priceMultiplier?: number,
  ): Promise<PricingAnalysisResult> {
    const model = await this.resolveModel(modelOrId);
    return analyzePricing(model.pricing, priceMultiplier);
  }

  async importVanWestendorpCsv(
    modelId: string,
    csvText: string,
  ): Promise<PricingAnalysisResult> {
    const model = await this.resolveModel(modelId);
    const survey = parseVanWestendorpCsv(csvText);
    const updated: BusinessModel = {
      ...model,
      pricing: {
        ...model.pricing,
        vanWestendorpSurvey: survey,
      },
      metadata: {
        ...model.metadata,
        updatedAt: new Date().toISOString(),
      },
    };
    await this.modelRepo.save(updated);
    return analyzePricing(updated.pricing);
  }
}
