/**
 * Investment Business Case Use Case (NPV, IRR, Payback, PI, Decision).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type BusinessCaseResult,
  type BusinessModel,
  ModelNotFoundError,
  evaluateBusinessCase,
} from '../../domain/index.js';
import type { ModelRepository } from '../ports/model-repository.js';

export class EvaluateBusinessCaseUseCase {
  constructor(private readonly modelRepo: ModelRepository) {}

  async execute(modelOrId: string | BusinessModel): Promise<BusinessCaseResult> {
    if (typeof modelOrId !== 'string') {
      return evaluateBusinessCase(modelOrId);
    }
    const found = await this.modelRepo.getById(modelOrId);
    if (!found) {
      throw new ModelNotFoundError(modelOrId);
    }
    return evaluateBusinessCase(found);
  }
}
