/**
 * Cap Table Waterfall Engine:
 * Models Founding equity + option pool, Pre-Money & Post-Money SAFEs (cap + discount),
 * Priced Equity Rounds, and Pre-Money vs Post-Money Option Pool Shuffles.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { roundCents } from './financial-math.js';
import type {
  BusinessModel,
  CapTableRoundSnapshot,
  CapTableStakeholderRow,
  CapTableWaterfallResult,
  FundraisingInstrument,
  FundraisingRound,
} from './types.js';

type NormalizedInstrument = 'priced' | 'safe_post_money' | 'safe_pre_money';

interface PendingSafe {
  amount: number;
  valuationCap?: number | undefined;
  discountPct?: number | undefined;
  preMoneyValuation: number;
}

function normalizeInstrument(instrument?: FundraisingInstrument): NormalizedInstrument {
  switch (instrument) {
    case 'safe':
    case 'safe_post_money':
      return 'safe_post_money';
    case 'safe_pre_money':
      return 'safe_pre_money';
    case 'equity':
    case 'priced':
    case undefined:
      return 'priced';
  }
}

function normalizePcts(
  foundersRaw: number,
  poolRaw: number,
  safeRaw: number,
  investorsRaw: number,
): {
  foundersPct: number;
  optionPoolPct: number;
  safeHoldersPct: number;
  investorsPct: number;
} {
  let foundersPct = roundCents(Math.max(0, foundersRaw * 100));
  let optionPoolPct = roundCents(Math.max(0, poolRaw * 100));
  let safeHoldersPct = roundCents(Math.max(0, safeRaw * 100));
  let investorsPct = roundCents(Math.max(0, investorsRaw * 100));

  const sum = roundCents(foundersPct + optionPoolPct + safeHoldersPct + investorsPct);
  const diff = roundCents(100 - sum);
  if (Math.abs(diff) > 0) {
    if (foundersPct >= investorsPct && foundersPct >= optionPoolPct && foundersPct >= safeHoldersPct) {
      foundersPct = roundCents(foundersPct + diff);
    } else if (investorsPct >= optionPoolPct && investorsPct >= safeHoldersPct) {
      investorsPct = roundCents(investorsPct + diff);
    } else if (optionPoolPct >= safeHoldersPct) {
      optionPoolPct = roundCents(optionPoolPct + diff);
    } else {
      safeHoldersPct = roundCents(safeHoldersPct + diff);
    }
  }

  return { foundersPct, optionPoolPct, safeHoldersPct, investorsPct };
}

function computePendingSafeShares(
  baseFounders: number,
  basePool: number,
  baseInvestors: number,
  pendingPreSafes: readonly PendingSafe[],
  pendingPostSafes: readonly PendingSafe[],
  referencePreMoney?: number,
): {
  founders: number;
  pool: number;
  investors: number;
  safeHolders: number;
} {
  let founders = baseFounders;
  let pool = basePool;
  let investors = baseInvestors;
  let safeHolders = 0;

  // 1. Pre-money SAFEs convert relative to pre-SAFE capitalization
  if (pendingPreSafes.length > 0) {
    let totalPreWeight = 0;
    const hasPricedValuation = referencePreMoney !== undefined && referencePreMoney > 0;
    for (const s of pendingPreSafes) {
      const capVal = s.valuationCap && s.valuationCap > 0 ? s.valuationCap : Infinity;
      const discFactor = 1 - Math.min(Math.max(s.discountPct ?? 0, 0), 90) / 100;
      const discVal = hasPricedValuation ? referencePreMoney * discFactor : Infinity;
      let effVal = Math.min(capVal, discVal);
      if (!Number.isFinite(effVal) || effVal <= 0) {
        effVal = s.preMoneyValuation > 0 ? s.preMoneyValuation : s.amount * 10;
      }
      totalPreWeight += s.amount / effVal;
    }
    const scale = 1 / (1 + totalPreWeight);
    founders *= scale;
    pool *= scale;
    investors *= scale;
    safeHolders += totalPreWeight * scale;
  }

  // 2. Post-money SAFEs claim a fixed post-SAFE ownership slice (amount / post-money cap; discount triggers only at priced round conversion)
  if (pendingPostSafes.length > 0) {
    let totalPostFrac = 0;
    const hasPricedValuation = referencePreMoney !== undefined && referencePreMoney > 0;
    for (const s of pendingPostSafes) {
      const capVal = s.valuationCap && s.valuationCap > 0 ? s.valuationCap : Infinity;
      const discFactor = 1 - Math.min(Math.max(s.discountPct ?? 0, 0), 90) / 100;
      const discVal = hasPricedValuation ? referencePreMoney * discFactor + s.amount : Infinity;
      let effVal = Math.min(capVal, discVal);
      if (!Number.isFinite(effVal) || effVal <= 0) {
        effVal = s.preMoneyValuation > 0 ? s.preMoneyValuation + s.amount : s.amount * 10;
      }
      totalPostFrac += s.amount / effVal;
    }
    const clampedPostFrac = Math.min(0.95, totalPostFrac);
    const scale = 1 - clampedPostFrac;
    founders *= scale;
    pool *= scale;
    investors *= scale;
    safeHolders = safeHolders * scale + clampedPostFrac;
  }

  return { founders, pool, investors, safeHolders };
}

/**
 * Evaluates a BusinessModel's fundraising rounds chronologically to produce
 * an investor-grade cap table waterfall across Founding, SAFEs, and Priced Rounds.
 */
export function evaluateCapTable(
  model: BusinessModel,
  initialOptionPoolPct = 10,
): CapTableWaterfallResult {
  const poolPctClamped = Math.min(Math.max(initialOptionPoolPct, 0), 99);
  let baseFounders = (100 - poolPctClamped) / 100;
  let basePool = poolPctClamped / 100;
  let baseInvestors = 0;

  const initialFoundersPct = roundCents(100 - poolPctClamped);
  let prevFoundersPct = initialFoundersPct;
  let totalRaised = 0;

  const snapshots: CapTableRoundSnapshot[] = [
    {
      roundId: 'founding',
      name: 'Founding',
      month: 0,
      instrument: 'founding',
      amount: 0,
      effectiveValuation: 0,
      postMoneyValuation: 0,
      foundersPct: initialFoundersPct,
      optionPoolPct: roundCents(poolPctClamped),
      safeHoldersPct: 0,
      investorsPct: 0,
      roundDilutionPct: 0,
      cumulativeFounderDilutionPct: 0,
    },
  ];

  const sortedRounds: FundraisingRound[] = [...model.fundraising]
    .filter((r) => r.amount > 0)
    .sort((a, b) => a.month - b.month);

  let pendingPreSafes: PendingSafe[] = [];
  let pendingPostSafes: PendingSafe[] = [];

  for (const round of sortedRounds) {
    const inst = normalizeInstrument(round.instrument);
    totalRaised = roundCents(totalRaised + round.amount);

    if (inst === 'safe_pre_money' || inst === 'safe_post_money') {
      const safeEntry: PendingSafe = {
        amount: round.amount,
        valuationCap: round.valuationCap,
        discountPct: round.discountPct,
        preMoneyValuation: round.preMoneyValuation,
      };
      if (inst === 'safe_pre_money') {
        pendingPreSafes.push(safeEntry);
      } else {
        pendingPostSafes.push(safeEntry);
      }

      const state = computePendingSafeShares(
        baseFounders,
        basePool,
        baseInvestors,
        pendingPreSafes,
        pendingPostSafes,
      );
      const pcts = normalizePcts(state.founders, state.pool, state.safeHolders, state.investors);
      const effVal =
        round.valuationCap && round.valuationCap > 0
          ? round.valuationCap
          : round.preMoneyValuation > 0
            ? round.preMoneyValuation + (inst === 'safe_post_money' ? round.amount : 0)
            : 0;
      const postVal =
        inst === 'safe_post_money'
          ? effVal
          : effVal > 0
            ? effVal + round.amount
            : 0;

      const roundDilutionPct =
        prevFoundersPct > 0
          ? roundCents(Math.max(0, ((prevFoundersPct - pcts.foundersPct) / prevFoundersPct) * 100))
          : 0;
      const cumulativeFounderDilutionPct =
        initialFoundersPct > 0
          ? roundCents(
              Math.max(0, ((initialFoundersPct - pcts.foundersPct) / initialFoundersPct) * 100),
            )
          : 0;

      snapshots.push({
        roundId: round.id,
        name: round.name,
        month: round.month,
        instrument: inst,
        amount: roundCents(round.amount),
        effectiveValuation: roundCents(effVal),
        postMoneyValuation: roundCents(postVal),
        ...pcts,
        roundDilutionPct,
        cumulativeFounderDilutionPct,
      });
      prevFoundersPct = pcts.foundersPct;
      continue;
    }

    // Priced equity round: convert all pending SAFEs, apply option pool shuffle, issue lead shares
    const preMoney = Math.max(0, round.preMoneyValuation);
    const postMoney = preMoney + round.amount;
    const leadFrac = postMoney > 0 ? Math.min(0.99, round.amount / postMoney) : 0;

    const converted = computePendingSafeShares(
      baseFounders,
      basePool,
      baseInvestors,
      pendingPreSafes,
      pendingPostSafes,
      preMoney,
    );
    pendingPreSafes = [];
    pendingPostSafes = [];

    let founders = converted.founders;
    let pool = converted.pool;
    let investors = converted.investors + converted.safeHolders;

    const targetPoolFrac =
      round.optionPoolRefreshPct !== undefined
        ? Math.min(0.5, Math.max(0, round.optionPoolRefreshPct / 100))
        : null;
    const poolBasis = round.optionPoolBasis ?? 'pre_money';

    if (targetPoolFrac !== null && poolBasis === 'pre_money') {
      const neededPreLeadPool = 1 - leadFrac > 0 ? Math.min(0.95, targetPoolFrac / (1 - leadFrac)) : targetPoolFrac;
      if (neededPreLeadPool > pool) {
        const nonPool = founders + investors;
        const remainingNonPool = Math.max(0, 1 - neededPreLeadPool);
        if (nonPool > 0) {
          const scale = remainingNonPool / nonPool;
          founders *= scale;
          investors *= scale;
        }
        pool = neededPreLeadPool;
      }
      founders *= 1 - leadFrac;
      pool *= 1 - leadFrac;
      investors = investors * (1 - leadFrac) + leadFrac;
    } else if (targetPoolFrac !== null && poolBasis === 'post_money') {
      founders *= 1 - leadFrac;
      pool *= 1 - leadFrac;
      investors = investors * (1 - leadFrac) + leadFrac;

      if (pool < targetPoolFrac) {
        const nonPool = founders + investors;
        const remainingNonPool = Math.max(0, 1 - targetPoolFrac);
        if (nonPool > 0) {
          const scale = remainingNonPool / nonPool;
          founders *= scale;
          investors *= scale;
        }
        pool = targetPoolFrac;
      }
    } else {
      founders *= 1 - leadFrac;
      pool *= 1 - leadFrac;
      investors = investors * (1 - leadFrac) + leadFrac;
    }

    baseFounders = founders;
    basePool = pool;
    baseInvestors = investors;

    const pcts = normalizePcts(founders, pool, 0, investors);
    const roundDilutionPct =
      prevFoundersPct > 0
        ? roundCents(Math.max(0, ((prevFoundersPct - pcts.foundersPct) / prevFoundersPct) * 100))
        : 0;
    const cumulativeFounderDilutionPct =
      initialFoundersPct > 0
        ? roundCents(
            Math.max(0, ((initialFoundersPct - pcts.foundersPct) / initialFoundersPct) * 100),
          )
        : 0;

    snapshots.push({
      roundId: round.id,
      name: round.name,
      month: round.month,
      instrument: 'priced',
      amount: roundCents(round.amount),
      effectiveValuation: roundCents(preMoney),
      postMoneyValuation: roundCents(postMoney),
      ...pcts,
      roundDilutionPct,
      cumulativeFounderDilutionPct,
    });
    prevFoundersPct = pcts.foundersPct;
  }

  const latest = snapshots[snapshots.length - 1]!;
  const latestValuation = latest.postMoneyValuation;
  const finalBreakdown: CapTableStakeholderRow[] = [
    {
      stakeholder: 'Founders',
      category: 'founders',
      ownershipPct: latest.foundersPct,
      impliedValue: roundCents((latest.foundersPct / 100) * latestValuation),
    },
    {
      stakeholder: 'Option Pool',
      category: 'option_pool',
      ownershipPct: latest.optionPoolPct,
      impliedValue: roundCents((latest.optionPoolPct / 100) * latestValuation),
    },
  ];

  if (latest.safeHoldersPct > 0) {
    finalBreakdown.push({
      stakeholder: 'SAFE Holders',
      category: 'safe_holders',
      ownershipPct: latest.safeHoldersPct,
      impliedValue: roundCents((latest.safeHoldersPct / 100) * latestValuation),
    });
  }
  if (latest.investorsPct > 0) {
    finalBreakdown.push({
      stakeholder: 'Preferred Investors',
      category: 'investors',
      ownershipPct: latest.investorsPct,
      impliedValue: roundCents((latest.investorsPct / 100) * latestValuation),
    });
  }

  return {
    modelId: model.metadata.id,
    initialOptionPoolPct: roundCents(poolPctClamped),
    snapshots,
    finalBreakdown,
    totalFounderDilutionPct: latest.cumulativeFounderDilutionPct,
    totalRaised,
  };
}
