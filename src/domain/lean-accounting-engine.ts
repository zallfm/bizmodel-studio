/**
 * Lean Startup Innovation Accounting Engine:
 * - Leap of Faith Assumptions (LOFA) Risk Scoring (impact * uncertainty * (6 - validationLevel))
 * - Tornado Sensitivity Alignment
 * - Validation Ladder (Levels 1..5)
 * - Build-Measure-Learn Experiment Summary
 * - Pivot or Persevere Decision Engine (10 Eric Ries Pivot Types)
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { roundCents } from './financial-math.js';
import { evaluateModel } from './projection-engine.js';
import { runTornadoSensitivity } from './simulation-engine.js';
import type {
  BusinessModel,
  ExperimentSummary,
  LeanAccountingResult,
  PivotDecision,
  PivotOrPersevereRecommendation,
  PivotType,
  ProjectionResult,
  ScoredAssumption,
  TornadoItem,
  ValidationLadderDistribution,
} from './types.js';

/**
 * Computes LOFA risk score, validation ladder, experiment summary, and pivot/persevere decision.
 */
export function evaluateLeanAccounting(
  model: BusinessModel,
  precomputedTornado?: readonly TornadoItem[],
  precomputedProjection?: ProjectionResult,
): LeanAccountingResult {
  const tornado = precomputedTornado ?? runTornadoSensitivity(model);
  const projection = precomputedProjection ?? evaluateModel(model);
  const lean = model.leanAccounting;

  const tornadoRankByDriver = new Map<string, { rank: number; absSwing: number }>();
  tornado.forEach((item, idx) => {
    tornadoRankByDriver.set(item.driver, { rank: idx + 1, absSwing: item.absSwing });
  });

  const scoredAssumptions: ScoredAssumption[] = lean.assumptions
    .map((a) => {
      const impact = Math.min(5, Math.max(1, a.impact));
      const uncertainty = Math.min(5, Math.max(1, a.uncertainty));
      const validationLevel = Math.min(5, Math.max(1, a.validationLevel)) as 1 | 2 | 3 | 4 | 5;
      const riskScore = impact * uncertainty * (6 - validationLevel);
      const tornadoMatch = a.linkedDriver ? tornadoRankByDriver.get(a.linkedDriver) : undefined;
      const isHighRiskUnvalidated = riskScore >= 36 && validationLevel <= 2;

      return {
        ...a,
        impact,
        uncertainty,
        validationLevel,
        riskScore,
        isHighRiskUnvalidated,
        tornadoRank: tornadoMatch?.rank ?? null,
        tornadoAbsSwing: tornadoMatch?.absSwing ?? null,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);

  const topRisks = scoredAssumptions.slice(0, 5);

  const ladderCounts = { level1: 0, level2: 0, level3: 0, level4: 0, level5: 0 };
  let levelSum = 0;
  for (const a of scoredAssumptions) {
    levelSum += a.validationLevel;
    if (a.validationLevel === 1) ladderCounts.level1 += 1;
    if (a.validationLevel === 2) ladderCounts.level2 += 1;
    if (a.validationLevel === 3) ladderCounts.level3 += 1;
    if (a.validationLevel === 4) ladderCounts.level4 += 1;
    if (a.validationLevel === 5) ladderCounts.level5 += 1;
  }
  const validationLadder: ValidationLadderDistribution = {
    ...ladderCounts,
    averageLevel:
      scoredAssumptions.length > 0 ? roundCents(levelSum / scoredAssumptions.length) : 0,
  };

  let planned = 0;
  let running = 0;
  let validated = 0;
  let invalidated = 0;
  let attainmentSum = 0;
  let attainmentCount = 0;

  for (const exp of lean.experiments) {
    if (exp.status === 'planned') planned += 1;
    if (exp.status === 'running') running += 1;
    if (exp.status === 'validated') validated += 1;
    if (exp.status === 'invalidated') invalidated += 1;
    if (exp.actualValue !== undefined) {
      const span = exp.targetValue - exp.baselineValue;
      if (Math.abs(span) > 1e-6) {
        const progress = ((exp.actualValue - exp.baselineValue) / span) * 100;
        attainmentSum += Math.max(0, progress);
        attainmentCount += 1;
      } else if (exp.targetValue > 0) {
        attainmentSum += (exp.actualValue / exp.targetValue) * 100;
        attainmentCount += 1;
      }
    }
  }

  const completed = validated + invalidated;
  const experimentSummary: ExperimentSummary = {
    total: lean.experiments.length,
    planned,
    running,
    validated,
    invalidated,
    validatedRatePct: completed > 0 ? roundCents((validated / completed) * 100) : 0,
    averageTargetAttainmentPct:
      attainmentCount > 0 ? roundCents(attainmentSum / attainmentCount) : null,
  };

  const pivotRecommendation = evaluatePivotOrPersevere(
    model,
    projection,
    scoredAssumptions,
    experimentSummary,
  );

  return {
    northStarMetricName: lean.northStarMetricName,
    northStarTarget: lean.northStarTarget,
    engineOfGrowth: lean.engineOfGrowth,
    scoredAssumptions,
    topRisks,
    validationLadder,
    experimentSummary,
    pivotRecommendation,
  };
}

/**
 * Evaluates whether the venture should PERSEVERE, TUNE_ENGINE, or PIVOT_RECOMMENDED
 * with specific Eric Ries Pivot Type recommendations.
 */
export function evaluatePivotOrPersevere(
  model: BusinessModel,
  projection?: ProjectionResult,
  preScoredAssumptions?: readonly ScoredAssumption[],
  preExpSummary?: ExperimentSummary,
): PivotOrPersevereRecommendation {
  const proj = projection ?? evaluateModel(model);
  const lean = model.leanAccounting;

  const scored =
    preScoredAssumptions ??
    lean.assumptions.map((a) => ({
      ...a,
      riskScore: a.impact * a.uncertainty * (6 - a.validationLevel),
      isHighRiskUnvalidated:
        a.impact * a.uncertainty * (6 - a.validationLevel) >= 36 && a.validationLevel <= 2,
      tornadoRank: null,
      tornadoAbsSwing: null,
    }));

  const invalidatedExps = lean.experiments.filter((e) => e.status === 'invalidated');
  const validatedExps = lean.experiments.filter((e) => e.status === 'validated');
  const criticalUnvalidated = scored.filter((a) => a.riskScore >= 45 && a.validationLevel <= 2);

  const reasons: string[] = [];
  const nextActions: string[] = [];
  const pivotSet = new Set<PivotType>();

  // Collect pivot recommendations from invalidated assumptions
  for (const exp of invalidatedExps) {
    const linked = scored.find((a) => a.id === exp.assumptionId);
    if (linked?.recommendedPivotType) {
      pivotSet.add(linked.recommendedPivotType);
    }
    reasons.push(`Experiment '${exp.name}' invalidated hypothesis (${exp.metricName}).`);
  }

  const weakUnitEconomics =
    proj.metrics.ltvToCac < 2.0 || proj.metrics.nrrPct < 85 || proj.metrics.grossMarginPct < 40;
  const moderateUnitEconomics =
    proj.metrics.ltvToCac < 3.0 || proj.metrics.cacPaybackMonths > 18 || proj.metrics.nrrPct < 95;
  const shortRunway = proj.cashOutMonth !== null && proj.cashOutMonth <= 9;

  if (proj.metrics.ltvToCac < 3.0) {
    reasons.push(`LTV:CAC is ${proj.metrics.ltvToCac}x (below 3.0x benchmark).`);
    pivotSet.add('channel');
    pivotSet.add('value-capture');
  }
  if (proj.metrics.nrrPct < 90) {
    reasons.push(`Annualized NRR is ${proj.metrics.nrrPct}% (retention/value leakage).`);
    pivotSet.add('customer-need');
    pivotSet.add('zoom-in');
  }
  if (shortRunway) {
    reasons.push(`Projected cash-out at Month ${proj.cashOutMonth} creates urgent burn pressure.`);
    pivotSet.add('business-architecture');
  }
  if (criticalUnvalidated.length > 0) {
    reasons.push(
      `${criticalUnvalidated.length} critical Leap-of-Faith assumption(s) remain at validation level <= 2.`,
    );
  }

  let decision: PivotDecision;
  let confidenceScore = 75;

  const expCount = preExpSummary?.total ?? lean.experiments.length;
  if (
    invalidatedExps.length >= 2 ||
    (invalidatedExps.length >= 1 && (weakUnitEconomics || shortRunway)) ||
    (weakUnitEconomics && proj.metrics.ltvToCac < 1.2)
  ) {
    decision = 'PIVOT_RECOMMENDED';
    confidenceScore = Math.min(95, 70 + invalidatedExps.length * 10);
    if (pivotSet.size === 0) {
      pivotSet.add('customer-segment');
      pivotSet.add('value-capture');
    }
    nextActions.push(
      `Hold a structured Pivot-or-Persevere meeting evaluating: ${Array.from(pivotSet).join(', ')}.`,
    );
    nextActions.push('Design a 2-week smoke test / concierge MVP before committing engineering.');
  } else if (
    invalidatedExps.length === 1 ||
    criticalUnvalidated.length > 0 ||
    moderateUnitEconomics ||
    expCount === 0
  ) {
    decision = 'TUNE_ENGINE';
    confidenceScore = 68;
    if (pivotSet.size === 0 && lean.engineOfGrowth === 'paid') {
      pivotSet.add('engine-of-growth');
    }
    nextActions.push(
      `Run focused BML experiments on top unvalidated risk: ${criticalUnvalidated[0]?.title ?? 'core conversion funnel'}.`,
    );
    nextActions.push(
      `Optimize ${lean.engineOfGrowth} engine of growth metrics toward North Star (${lean.northStarMetricName}).`,
    );
  } else {
    decision = 'PERSEVERE';
    confidenceScore = Math.min(95, 75 + validatedExps.length * 5);
    reasons.push('Core assumptions validated with healthy unit economics and sufficient runway.');
    nextActions.push(
      `Scale ${lean.engineOfGrowth} acquisition engine while monitoring ${lean.northStarMetricName}.`,
    );
  }

  return {
    decision,
    confidenceScore,
    recommendedPivots: Array.from(pivotSet),
    reasons,
    nextActions,
  };
}
