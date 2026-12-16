/**
 * Lean Startup Innovation Accounting Use Case.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type BusinessModel,
  type LeanAccountingResult,
  ModelNotFoundError,
  evaluateLeanAccounting,
} from '../../domain/index.js';
import type { ModelRepository } from '../ports/model-repository.js';

export class EvaluateLeanAccountingUseCase {
  constructor(private readonly modelRepo: ModelRepository) {}

  async execute(modelOrId: string | BusinessModel): Promise<LeanAccountingResult> {
    if (typeof modelOrId !== 'string') {
      return evaluateLeanAccounting(modelOrId);
    }
    const found = await this.modelRepo.getById(modelOrId);
    if (!found) {
      throw new ModelNotFoundError(modelOrId);
    }
    return evaluateLeanAccounting(found);
  }
}
