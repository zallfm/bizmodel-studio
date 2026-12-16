/**
 * Risk & Sensitivity Simulation Use Cases (Monte Carlo, Tornado, Matrix, Goal-Seek).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type BusinessModel,
  type GoalSeekOptions,
  type GoalSeekResult,
  ModelNotFoundError,
  type MonteCarloOptions,
  type MonteCarloResult,
  type SensitivityMatrixOptions,
  type SensitivityMatrixResult,
  type TornadoItem,
  type TornadoOptions,
  runMonteCarlo,
  runSensitivityMatrix,
  runTornadoSensitivity,
  solveGoalSeek,
} from '../../domain/index.js';
import type { ModelRepository } from '../ports/model-repository.js';

export class RunSimulationsUseCase {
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

  async monteCarlo(
    modelOrId: string | BusinessModel,
    opts?: MonteCarloOptions,
  ): Promise<MonteCarloResult> {
    const model = await this.resolveModel(modelOrId);
    return runMonteCarlo(model, opts);
  }

  async tornado(
    modelOrId: string | BusinessModel,
    opts?: TornadoOptions,
  ): Promise<TornadoItem[]> {
    const model = await this.resolveModel(modelOrId);
    return runTornadoSensitivity(model, opts);
  }

  async matrix(
    modelOrId: string | BusinessModel,
    opts: SensitivityMatrixOptions,
  ): Promise<SensitivityMatrixResult> {
    const model = await this.resolveModel(modelOrId);
    return runSensitivityMatrix(model, opts);
  }

  async goalSeek(
    modelOrId: string | BusinessModel,
    opts: GoalSeekOptions,
  ): Promise<GoalSeekResult> {
    const model = await this.resolveModel(modelOrId);
    return solveGoalSeek(model, opts);
  }
}
