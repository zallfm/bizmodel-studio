/**
 * Multi-Currency Metadata, FX Conversion, and Scale-Invariant Model Transformer.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { ModelValidationError } from './errors.js';
import { roundCents } from './financial-math.js';
import type { BusinessModel, DistributionSpec } from './types.js';

export type SupportedCurrency = 'USD' | 'IDR' | 'EUR' | 'GBP' | 'SGD' | 'AUD' | 'JPY';

export interface CurrencyMeta {
  code: SupportedCurrency;
  symbol: string;
  name: string;
  zeroDecimal: boolean;
  defaultRateFromUsd: number;
}

export const CURRENCY_META: Record<SupportedCurrency, CurrencyMeta> = {
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    zeroDecimal: false,
    defaultRateFromUsd: 1,
  },
  IDR: {
    code: 'IDR',
    symbol: 'Rp ',
    name: 'Indonesian Rupiah',
    zeroDecimal: true,
    defaultRateFromUsd: 16000,
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    name: 'Euro',
    zeroDecimal: false,
    defaultRateFromUsd: 0.92,
  },
  GBP: {
    code: 'GBP',
    symbol: '£',
    name: 'British Pound',
    zeroDecimal: false,
    defaultRateFromUsd: 0.79,
  },
  SGD: {
    code: 'SGD',
    symbol: 'S$',
    name: 'Singapore Dollar',
    zeroDecimal: false,
    defaultRateFromUsd: 1.34,
  },
  AUD: {
    code: 'AUD',
    symbol: 'A$',
    name: 'Australian Dollar',
    zeroDecimal: false,
    defaultRateFromUsd: 1.54,
  },
  JPY: {
    code: 'JPY',
    symbol: '¥',
    name: 'Japanese Yen',
    zeroDecimal: true,
    defaultRateFromUsd: 155,
  },
};

export interface ConvertModelCurrencyOptions {
  fxRate?: number | undefined;
  scaleValues?: boolean | undefined;
}

/**
 * Returns true if the currency uses zero minor decimal places (IDR, JPY).
 */
export function isZeroDecimalCurrency(currency: string): boolean {
  const code = currency.trim().toUpperCase();
  return code === 'IDR' || code === 'JPY';
}

/**
 * Returns the default FX multiplier from `fromCurrency` to `toCurrency` using built-in rates.
 */
export function getDefaultFxRate(fromCurrency: string, toCurrency: string): number {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();
  if (!from || !to) {
    throw new ModelValidationError('Source and target currencies must be non-empty', {
      fromCurrency,
      toCurrency,
    });
  }
  if (from === to) {
    return 1;
  }
  const fromMeta = CURRENCY_META[from as SupportedCurrency];
  const toMeta = CURRENCY_META[to as SupportedCurrency];
  if (!fromMeta || !toMeta) {
    throw new ModelValidationError(
      `No built-in default FX rate for ${from} -> ${to}; provide an explicit positive fxRate`,
      { fromCurrency: from, toCurrency: to },
    );
  }
  return toMeta.defaultRateFromUsd / fromMeta.defaultRateFromUsd;
}

function assertValidTargetCurrency(targetCurrency: string): string {
  const normalized = typeof targetCurrency === 'string' ? targetCurrency.trim() : '';
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new ModelValidationError(
      `Invalid target currency '${targetCurrency}': must be a non-empty 3-letter uppercase ISO 4217 code`,
      { targetCurrency },
    );
  }
  return normalized;
}

function scaleDistributionSpec(
  spec: DistributionSpec,
  rate: number,
  scaleVal: (value: number) => number,
): DistributionSpec {
  switch (spec.type) {
    case 'triangular':
      return {
        type: 'triangular',
        min: scaleVal(spec.min),
        mode: scaleVal(spec.mode),
        max: scaleVal(spec.max),
      };
    case 'normal':
      return {
        type: 'normal',
        mean: scaleVal(spec.mean),
        stdDev: scaleVal(spec.stdDev),
        ...(spec.min !== undefined ? { min: scaleVal(spec.min) } : {}),
        ...(spec.max !== undefined ? { max: scaleVal(spec.max) } : {}),
      };
    case 'lognormal':
      return {
        type: 'lognormal',
        mu: roundCents(spec.mu + Math.log(rate)),
        sigma: spec.sigma,
        ...(spec.min !== undefined ? { min: scaleVal(spec.min) } : {}),
        ...(spec.max !== undefined ? { max: scaleVal(spec.max) } : {}),
      };
  }
}

/**
 * Purely converts a BusinessModel to `targetCurrency`.
 * When `scaleValues` is true (default), scales all monetary inputs by `fxRate`
 * (or built-in default FX rate) while leaving percentages, counts, multipliers,
 * horizonMonths, and leanAccounting untouched.
 */
export function convertModelCurrency(
  model: BusinessModel,
  targetCurrency: string,
  opts?: ConvertModelCurrencyOptions,
): BusinessModel {
  const target = assertValidTargetCurrency(targetCurrency);

  if (opts?.fxRate !== undefined) {
    if (typeof opts.fxRate !== 'number' || !Number.isFinite(opts.fxRate) || opts.fxRate <= 0) {
      throw new ModelValidationError(
        `Invalid FX rate '${String(opts.fxRate)}': must be a positive finite number`,
        { fxRate: opts.fxRate },
      );
    }
  }

  if (opts?.scaleValues === false) {
    return {
      ...model,
      metadata: {
        ...model.metadata,
        currency: target,
      },
    };
  }

  const fromCode = model.metadata.currency.trim().toUpperCase() || 'USD';
  const rate = opts?.fxRate !== undefined ? opts.fxRate : getDefaultFxRate(fromCode, target);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new ModelValidationError(`Invalid resolved FX rate '${rate}'`, { rate });
  }

  const scaleVal = isZeroDecimalCurrency(target)
    ? (value: number): number => {
        const rounded = Math.round(value * rate);
        return Object.is(rounded, -0) ? 0 : rounded;
      }
    : (value: number): number => roundCents(value * rate);

  const fin = model.financials;
  const scaledFinancials = {
    ...fin,
    initialCash: scaleVal(fin.initialCash),
    cac: scaleVal(fin.cac),
    ...(fin.variableCostPerCustomer !== undefined
      ? { variableCostPerCustomer: scaleVal(fin.variableCostPerCustomer) }
      : {}),
    fixedMonthlyOpex: scaleVal(fin.fixedMonthlyOpex),
    ...(fin.rdOpexMonthly !== undefined ? { rdOpexMonthly: scaleVal(fin.rdOpexMonthly) } : {}),
    ...(fin.smOpexMonthly !== undefined ? { smOpexMonthly: scaleVal(fin.smOpexMonthly) } : {}),
    ...(fin.gaOpexMonthly !== undefined ? { gaOpexMonthly: scaleVal(fin.gaOpexMonthly) } : {}),
  };

  const scaledTiers = model.pricing.tiers.map((tier) => ({
    ...tier,
    monthlyPrice: scaleVal(tier.monthlyPrice),
    ...(tier.annualMonthlyEquivalent !== undefined
      ? { annualMonthlyEquivalent: scaleVal(tier.annualMonthlyEquivalent) }
      : {}),
    ...(tier.cogsPerUserMonthly !== undefined
      ? { cogsPerUserMonthly: scaleVal(tier.cogsPerUserMonthly) }
      : {}),
  }));

  const scaledSurvey = model.pricing.vanWestendorpSurvey.map((pt) => ({
    ...pt,
    tooCheap: scaleVal(pt.tooCheap),
    cheap: scaleVal(pt.cheap),
    expensive: scaleVal(pt.expensive),
    tooExpensive: scaleVal(pt.tooExpensive),
  }));

  const scaledRoles = model.headcount.roles.map((role) => ({
    ...role,
    baseAnnualSalary: scaleVal(role.baseAnnualSalary),
    ...(role.triggerMetric === 'mrr' && role.triggerStep !== undefined
      ? { triggerStep: scaleVal(role.triggerStep) }
      : {}),
  }));

  const scaledFundraising = model.fundraising.map((round) => ({
    ...round,
    amount: scaleVal(round.amount),
    preMoneyValuation: scaleVal(round.preMoneyValuation),
    ...(round.valuationCap !== undefined
      ? { valuationCap: scaleVal(round.valuationCap) }
      : {}),
  }));

  const scaledUncertainties = {
    ...model.uncertainties,
    ...(model.uncertainties.cac !== undefined
      ? { cac: scaleDistributionSpec(model.uncertainties.cac, rate, scaleVal) }
      : {}),
  };

  const bc = model.businessCase;
  const scaledBusinessCase = {
    ...bc,
    initialInvestment: scaleVal(bc.initialInvestment),
    annualOperatingCost: scaleVal(bc.annualOperatingCost),
    annualBenefit: scaleVal(bc.annualBenefit),
    ...(bc.oneTimeResidualValue !== undefined
      ? { oneTimeResidualValue: scaleVal(bc.oneTimeResidualValue) }
      : {}),
  };

  const scaledActuals = model.actuals
    ? model.actuals.map((act) => ({
        ...act,
        mrr: scaleVal(act.mrr),
        revenue: scaleVal(act.revenue),
        cogs: scaleVal(act.cogs),
        opex: scaleVal(act.opex),
        endingCash: scaleVal(act.endingCash),
      }))
    : undefined;

  const scaledWorkingCapital = model.workingCapital
    ? {
        ...model.workingCapital,
        ...(model.workingCapital.openingAr !== undefined
          ? { openingAr: scaleVal(model.workingCapital.openingAr) }
          : {}),
        ...(model.workingCapital.openingInventory !== undefined
          ? { openingInventory: scaleVal(model.workingCapital.openingInventory) }
          : {}),
        ...(model.workingCapital.openingAp !== undefined
          ? { openingAp: scaleVal(model.workingCapital.openingAp) }
          : {}),
      }
    : undefined;

  const scaledCapex = model.capex
    ? {
        ...model.capex,
        ...(model.capex.openingNetPpe !== undefined
          ? { openingNetPpe: scaleVal(model.capex.openingNetPpe) }
          : {}),
        ...(model.capex.fixedMonthlyMaintenanceCapex !== undefined
          ? { fixedMonthlyMaintenanceCapex: scaleVal(model.capex.fixedMonthlyMaintenanceCapex) }
          : {}),
        ...(model.capex.growthCapexEvents !== undefined
          ? {
              growthCapexEvents: model.capex.growthCapexEvents.map((ev) => ({
                ...ev,
                amount: scaleVal(ev.amount),
              })),
            }
          : {}),
      }
    : undefined;

  const scaledDebtFacilities = model.debtFacilities
    ? model.debtFacilities.map((fac) => ({
        ...fac,
        ...(fac.openingBalance !== undefined
          ? { openingBalance: scaleVal(fac.openingBalance) }
          : {}),
        ...(fac.principalAmount !== undefined
          ? { principalAmount: scaleVal(fac.principalAmount) }
          : {}),
        ...(fac.revolverLimit !== undefined
          ? { revolverLimit: scaleVal(fac.revolverLimit) }
          : {}),
        ...(fac.minimumCashBuffer !== undefined
          ? { minimumCashBuffer: scaleVal(fac.minimumCashBuffer) }
          : {}),
      }))
    : undefined;

  const scaledTaxConfig = model.taxConfig
    ? {
        ...model.taxConfig,
        ...(model.taxConfig.openingNolBalance !== undefined
          ? { openingNolBalance: scaleVal(model.taxConfig.openingNolBalance) }
          : {}),
      }
    : undefined;

  return {
    ...model,
    metadata: {
      ...model.metadata,
      currency: target,
    },
    financials: scaledFinancials,
    pricing: {
      ...model.pricing,
      tiers: scaledTiers,
      vanWestendorpSurvey: scaledSurvey,
    },
    headcount: {
      ...model.headcount,
      roles: scaledRoles,
    },
    fundraising: scaledFundraising,
    uncertainties: scaledUncertainties,
    businessCase: scaledBusinessCase,
    ...(scaledActuals !== undefined ? { actuals: scaledActuals } : {}),
    ...(scaledWorkingCapital !== undefined ? { workingCapital: scaledWorkingCapital } : {}),
    ...(scaledCapex !== undefined ? { capex: scaledCapex } : {}),
    ...(scaledDebtFacilities !== undefined ? { debtFacilities: scaledDebtFacilities } : {}),
    ...(scaledTaxConfig !== undefined ? { taxConfig: scaledTaxConfig } : {}),
    ...(model.openingRetainedEarnings !== undefined
      ? { openingRetainedEarnings: scaleVal(model.openingRetainedEarnings) }
      : {}),
  };
}
