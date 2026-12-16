/**
 * Pricing Tier Analysis & Van Westendorp Price Sensitivity Meter (PSM).
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { roundCents } from './financial-math.js';
import type {
  PricingAnalysisResult,
  PricingConfig,
  PricingTier,
  TierPricingBreakdown,
  VanWestendorpCurvePoint,
  VanWestendorpPoint,
  VanWestendorpResult,
} from './types.js';

/**
 * Analyzes SaaS pricing tiers with an optional price multiplier, returning blended ARPA
 * and tier mix validation.
 */
export function analyzeTierPricing(
  tiers: readonly PricingTier[],
  priceMultiplier = 1,
): Omit<PricingAnalysisResult, 'vanWestendorp' | 'pricePositionStatus' | 'recommendedMonthlyPrice'> {
  const safeMult = Math.max(0, priceMultiplier);
  let tierMixTotalPct = 0;
  for (const tier of tiers) {
    tierMixTotalPct += tier.customerMixPct;
  }
  tierMixTotalPct = roundCents(tierMixTotalPct);
  const divisor = tierMixTotalPct > 0 ? tierMixTotalPct : 100;

  let blendedArpaRaw = 0;
  let blendedCogsRaw = 0;
  let blendedAnnualMonthlyEquivRaw = 0;
  const tierBreakdown: TierPricingBreakdown[] = [];

  for (const tier of tiers) {
    const effectiveMonthlyPrice = roundCents(tier.monthlyPrice * safeMult);
    const annualMonthlyEquivalent = roundCents(
      Math.max(0, tier.annualMonthlyEquivalent ?? tier.monthlyPrice * 0.85) * safeMult,
    );
    const weight = tier.customerMixPct / divisor;
    const weightedArpaContribution = roundCents(effectiveMonthlyPrice * weight);
    blendedArpaRaw += effectiveMonthlyPrice * weight;
    const cogsPerUser = Math.max(0, tier.cogsPerUserMonthly ?? 0);
    blendedCogsRaw += cogsPerUser * weight;
    blendedAnnualMonthlyEquivRaw += annualMonthlyEquivalent * weight;
    const estimatedGrossMarginPct =
      effectiveMonthlyPrice > 0
        ? roundCents(((effectiveMonthlyPrice - cogsPerUser) / effectiveMonthlyPrice) * 100)
        : 0;

    tierBreakdown.push({
      id: tier.id,
      name: tier.name,
      baseMonthlyPrice: roundCents(tier.monthlyPrice),
      effectiveMonthlyPrice,
      annualMonthlyEquivalent,
      cogsPerUserMonthly: roundCents(cogsPerUser),
      customerMixPct: roundCents(tier.customerMixPct),
      weightedArpaContribution,
      estimatedGrossMarginPct,
    });
  }

  return {
    priceMultiplier: roundCents(safeMult),
    blendedArpa: roundCents(blendedArpaRaw),
    blendedCogsPerCustomer: roundCents(blendedCogsRaw),
    blendedAnnualMonthlyEquivArpa: roundCents(blendedAnnualMonthlyEquivRaw),
    tierMixTotalPct,
    isMixValid: Math.abs(tierMixTotalPct - 100) <= 0.05,
    tierBreakdown,
  };
}

function findPiecewiseIntersection(
  points: readonly VanWestendorpCurvePoint[],
  getDecreasing: (pt: VanWestendorpCurvePoint) => number,
  getIncreasing: (pt: VanWestendorpCurvePoint) => number,
): number {
  for (let i = 0; i < points.length - 1; i += 1) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (!p1 || !p2) continue;

    const dec1 = getDecreasing(p1);
    const inc1 = getIncreasing(p1);
    const dec2 = getDecreasing(p2);
    const inc2 = getIncreasing(p2);

    const d1 = dec1 - inc1;
    const d2 = dec2 - inc2;

    if (d1 === 0) {
      let plateauEnd = i;
      while (plateauEnd + 1 < points.length) {
        const nextPt = points[plateauEnd + 1];
        if (!nextPt || getDecreasing(nextPt) - getIncreasing(nextPt) !== 0) {
          break;
        }
        plateauEnd += 1;
      }
      const endPt = points[plateauEnd] ?? p1;
      return roundCents((p1.price + endPt.price) / 2);
    }
    if (d1 > 0 && d2 === 0) {
      let plateauEnd = i + 1;
      while (plateauEnd + 1 < points.length) {
        const nextPt = points[plateauEnd + 1];
        if (!nextPt || getDecreasing(nextPt) - getIncreasing(nextPt) !== 0) {
          break;
        }
        plateauEnd += 1;
      }
      const endPt = points[plateauEnd] ?? p2;
      return roundCents((p2.price + endPt.price) / 2);
    }
    if (d1 > 0 && d2 < 0) {
      const denom = d1 - d2;
      if (denom === 0) {
        return roundCents(p1.price);
      }
      const t = d1 / denom;
      return roundCents(p1.price + t * (p2.price - p1.price));
    }
  }
  const last = points[points.length - 1];
  return last ? roundCents(last.price) : 0;
}

/**
 * Computes Van Westendorp Price Sensitivity Meter curves and intersections:
 * PMC (Too Cheap vs Not Cheap), OPP (Too Cheap vs Too Expensive),
 * IPP (Not Expensive vs Not Cheap), PME (Not Expensive vs Too Expensive).
 * Guarantees PMC <= OPP <= PME and PMC <= IPP <= PME for valid monotonic respondent data.
 */
export function analyzeVanWestendorp(
  survey: readonly VanWestendorpPoint[],
): VanWestendorpResult | null {
  if (survey.length === 0) {
    return null;
  }

  const priceSet = new Set<number>();
  let minObserved = Infinity;
  let maxObserved = 0;

  for (const row of survey) {
    priceSet.add(row.tooCheap);
    priceSet.add(row.cheap);
    priceSet.add(row.expensive);
    priceSet.add(row.tooExpensive);
    minObserved = Math.min(minObserved, row.tooCheap, row.cheap, row.expensive, row.tooExpensive);
    maxObserved = Math.max(maxObserved, row.tooCheap, row.cheap, row.expensive, row.tooExpensive);
  }

  // Add boundary anchor below minObserved so decreasing curves start at 100% and increasing at 0%
  const lowAnchor = Math.max(0, Math.floor(minObserved * 0.8));
  if (lowAnchor < minObserved) {
    priceSet.add(lowAnchor);
  } else if (minObserved > 0) {
    priceSet.add(0);
  }
  priceSet.add(roundCents(maxObserved * 1.05));

  const sortedPrices = Array.from(priceSet).sort((a, b) => a - b);
  const n = survey.length;

  const curvePoints: VanWestendorpCurvePoint[] = sortedPrices.map((price) => {
    let tooCheapCount = 0;
    let cheapCount = 0;
    let expensiveCount = 0;
    let tooExpensiveCount = 0;

    for (const r of survey) {
      if (r.tooCheap > price) tooCheapCount += 1;
      if (r.cheap > price) cheapCount += 1;
      if (r.expensive <= price) expensiveCount += 1;
      if (r.tooExpensive <= price) tooExpensiveCount += 1;
    }

    const tooCheapPct = roundCents((tooCheapCount / n) * 100);
    const cheapPct = roundCents((cheapCount / n) * 100);
    const notCheapPct = roundCents(100 - cheapPct);
    const expensivePct = roundCents((expensiveCount / n) * 100);
    const notExpensivePct = roundCents(100 - expensivePct);
    const tooExpensivePct = roundCents((tooExpensiveCount / n) * 100);

    return {
      price: roundCents(price),
      tooCheapPct,
      cheapPct,
      notCheapPct,
      expensivePct,
      notExpensivePct,
      tooExpensivePct,
    };
  });

  const pmc = findPiecewiseIntersection(
    curvePoints,
    (pt) => pt.tooCheapPct,
    (pt) => pt.notCheapPct,
  );
  const opp = findPiecewiseIntersection(
    curvePoints,
    (pt) => pt.tooCheapPct,
    (pt) => pt.tooExpensivePct,
  );
  const ipp = findPiecewiseIntersection(
    curvePoints,
    (pt) => pt.notExpensivePct,
    (pt) => pt.notCheapPct,
  );
  const pme = findPiecewiseIntersection(
    curvePoints,
    (pt) => pt.notExpensivePct,
    (pt) => pt.tooExpensivePct,
  );

  const lowerBound = Math.min(pmc, pme);
  const upperBound = Math.max(pmc, pme);

  return {
    sampleSize: n,
    pmc: lowerBound,
    opp: Math.min(Math.max(opp, lowerBound), upperBound),
    ipp: Math.min(Math.max(ipp, lowerBound), upperBound),
    pme: upperBound,
    acceptableRange: [lowerBound, upperBound],
    curvePoints,
  };
}

/**
 * Full pricing analysis combining tier-weighted ARPA and Van Westendorp PSM positioning.
 */
export function analyzePricing(
  pricing: PricingConfig,
  overrideMultiplier?: number,
): PricingAnalysisResult {
  const effectiveMultiplier = overrideMultiplier ?? pricing.priceMultiplier ?? 1;
  const tierResult = analyzeTierPricing(pricing.tiers, effectiveMultiplier);
  const vanWestendorp = analyzeVanWestendorp(pricing.vanWestendorpSurvey);

  let pricePositionStatus: PricingAnalysisResult['pricePositionStatus'] = 'no-survey';
  let recommendedMonthlyPrice: number | null = null;

  if (vanWestendorp) {
    recommendedMonthlyPrice = vanWestendorp.opp;
    if (tierResult.blendedArpa < vanWestendorp.pmc) {
      pricePositionStatus = 'underpriced';
    } else if (tierResult.blendedArpa > vanWestendorp.pme) {
      pricePositionStatus = 'overpriced';
    } else {
      pricePositionStatus = 'optimal';
    }
  }

  return {
    ...tierResult,
    vanWestendorp,
    pricePositionStatus,
    recommendedMonthlyPrice,
  };
}
