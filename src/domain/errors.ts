/**
 * Domain Error Hierarchy for bizmodel-studio.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

export class DomainError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown> | undefined;

  constructor(
    message: string,
    code = 'DOMAIN_ERROR',
    statusCode = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ModelValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'MODEL_VALIDATION_ERROR', 400, details);
  }
}

export class ModelNotFoundError extends DomainError {
  constructor(modelId: string) {
    super(`Business model '${modelId}' was not found`, 'MODEL_NOT_FOUND', 404, { modelId });
  }
}

export class GoalSeekConvergenceError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'GOAL_SEEK_CONVERGENCE_ERROR', 422, details);
  }
}

export class InvalidCashFlowError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'INVALID_CASH_FLOW', 400, details);
  }
}

export class SkillValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'SKILL_VALIDATION_ERROR', 400, details);
  }
}
