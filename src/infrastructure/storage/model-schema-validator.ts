/**
 * Zod Schema Validation & YAML Parse/Stringify Helpers for BusinessModel.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';
import {
  type BusinessModel,
  type DriverOverrides,
  ModelValidationError,
} from '../../domain/index.js';

export const SLUG_PATTERN = /^[a-z0-9-]+$/;

export function assertValidSlug(slug: string, kind = 'model'): string {
  if (!slug || !SLUG_PATTERN.test(slug)) {
    throw new ModelValidationError(
      `Invalid ${kind} ID '${slug}': must match ^[a-z0-9-]+$ (lowercase alphanumeric and hyphens only)`,
      { slug, kind },
    );
  }
  return slug;
}

const DepartmentSchema = z.enum(['R&D', 'S&M', 'G&A', 'COGS']);

const PivotTypeSchema = z.enum([
  'zoom-in',
  'zoom-out',
  'customer-segment',
  'customer-need',
  'platform',
  'business-architecture',
  'value-capture',
  'engine-of-growth',
  'channel',
  'technology',
]);

const ModelStageSchema = z.enum([
  'idea',
  'pre-seed',
  'seed',
  'series-a',
  'series-b',
  'growth',
]);

const ScenarioMultipliersSchema = z.object({
  newCustomersMultiplier: z.number().finite().min(0),
  churnMultiplier: z.number().finite().min(0),
  expansionMultiplier: z.number().finite().min(0),
  priceMultiplier: z.number().finite().positive(),
  cacMultiplier: z.number().finite().min(0),
  opexMultiplier: z.number().finite().min(0),
});

const DistributionSpecSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('triangular'),
    min: z.number().finite(),
    mode: z.number().finite(),
    max: z.number().finite(),
  }),
  z.object({
    type: z.literal('normal'),
    mean: z.number().finite(),
    stdDev: z.number().finite().min(0),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
  }),
  z.object({
    type: z.literal('lognormal'),
    mu: z.number().finite(),
    sigma: z.number().finite().min(0),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
  }),
]);

const PricingTierSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  monthlyPrice: z.number().finite().min(0),
  annualMonthlyEquivalent: z.number().finite().min(0).optional(),
  customerMixPct: z.number().finite().min(0).max(100),
  cogsPerUserMonthly: z.number().finite().min(0).optional(),
  expansionEligible: z.boolean().optional(),
  features: z.array(z.string()).optional(),
});

const VanWestendorpPointSchema = z.object({
  respondentId: z.string().min(1).optional(),
  tooCheap: z.number().finite().min(0),
  cheap: z.number().finite().min(0),
  expensive: z.number().finite().min(0),
  tooExpensive: z.number().finite().min(0),
});

const HeadcountRoleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  department: DepartmentSchema,
  baseAnnualSalary: z.number().finite().min(0),
  startMonth: z.number().int().min(1),
  baseCount: z.number().int().min(0),
  triggerMetric: z.enum(['mrr', 'customers']).optional(),
  triggerStep: z.number().finite().positive().optional(),
  maxCount: z.number().int().min(0).optional(),
});

const FundraisingRoundSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  month: z.number().int().min(1),
  amount: z.number().finite().min(0),
  preMoneyValuation: z.number().finite().min(0),
  instrument: z
    .enum(['priced', 'safe_post_money', 'safe_pre_money', 'equity', 'safe'])
    .optional(),
  valuationCap: z.number().finite().min(0).optional(),
  discountPct: z.number().finite().min(0).max(90).optional(),
  optionPoolRefreshPct: z.number().finite().min(0).max(50).optional(),
  optionPoolBasis: z.enum(['pre_money', 'post_money']).optional(),
});

const LeapOfFaithAssumptionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.enum(['desirability', 'viability', 'feasibility', 'channel', 'pricing']),
  statement: z.string().min(1),
  impact: z.number().finite().min(1).max(5),
  uncertainty: z.number().finite().min(1).max(5),
  validationLevel: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
  ]),
  linkedDriver: z.string().min(1).optional(),
  pivotTrigger: z.string().optional(),
  recommendedPivotType: PivotTypeSchema.optional(),
});

const ExperimentRecordSchema = z.object({
  id: z.string().min(1),
  assumptionId: z.string().min(1),
  name: z.string().min(1),
  hypothesis: z.string().min(1),
  metricName: z.string().min(1),
  baselineValue: z.number().finite(),
  targetValue: z.number().finite(),
  actualValue: z.number().finite().optional(),
  sampleSize: z.number().int().min(0),
  status: z.enum(['planned', 'running', 'validated', 'invalidated']),
  learningNote: z.string().optional(),
  decision: z.enum(['persevere', 'pivot', 'iterate']).optional(),
});

const MonthlyActualSchema = z.object({
  month: z.number().int().min(1),
  period: z.string().optional(),
  newCustomers: z.number().finite().min(0),
  churnedCustomers: z.number().finite().min(0),
  endingCustomers: z.number().finite().min(0),
  mrr: z.number().finite().min(0),
  revenue: z.number().finite().min(0),
  cogs: z.number().finite().min(0),
  opex: z.number().finite().min(0),
  endingCash: z.number().finite(),
});

const WorkingCapitalConfigSchema = z.object({
  dsoDays: z.number().finite().min(0),
  dioDays: z.number().finite().min(0),
  dpoDays: z.number().finite().min(0),
  openingAr: z.number().finite().min(0).optional(),
  openingInventory: z.number().finite().min(0).optional(),
  openingAp: z.number().finite().min(0).optional(),
});

const GrowthCapexEventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  month: z.number().int().min(1),
  amount: z.number().finite().min(0),
  usefulLifeMonths: z.number().int().min(1),
});

const CapexConfigSchema = z.object({
  openingNetPpe: z.number().finite().min(0).optional(),
  openingPpeRemainingMonths: z.number().int().min(1).optional(),
  maintenanceCapexPctOfRevenue: z.number().finite().min(0).max(100).optional(),
  fixedMonthlyMaintenanceCapex: z.number().finite().min(0).optional(),
  defaultUsefulLifeMonths: z.number().int().min(1).optional(),
  depreciationMethod: z.enum(['straight_line', 'declining_balance']).optional(),
  growthCapexEvents: z.array(GrowthCapexEventSchema).optional(),
});

const DebtFacilitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['term_loan', 'bullet', 'revolver']),
  openingBalance: z.number().finite().min(0).optional(),
  drawMonth: z.number().int().min(0).optional(),
  principalAmount: z.number().finite().min(0).optional(),
  annualInterestRatePct: z.number().finite().min(0).max(100),
  termMonths: z.number().int().min(1).optional(),
  gracePeriodMonths: z.number().int().min(0).optional(),
  amortizationType: z.enum(['straight_line', 'annuity']).optional(),
  revolverLimit: z.number().finite().min(0).optional(),
  minimumCashBuffer: z.number().finite().min(0).optional(),
});

const TaxNolConfigSchema = z.object({
  regime: z.enum(['indonesia_psak46', 'us_tcja', 'custom']).optional(),
  openingNolBalance: z.number().finite().min(0).optional(),
  nolUtilizationCapPct: z.number().finite().min(0).max(100).optional(),
  nolExpiryMonths: z.number().int().min(1).nullable().optional(),
  recognizeDta: z.boolean().optional(),
  cashInterestRatePct: z.number().finite().min(0).max(100).optional(),
});

export const BusinessModelSchema: z.ZodType<BusinessModel, z.ZodTypeDef, unknown> = z.object({
  schemaVersion: z.literal('1.0'),
  metadata: z.object({
    id: z.string().regex(SLUG_PATTERN, 'metadata.id must match ^[a-z0-9-]+$'),
    name: z.string().min(1),
    description: z.string().default(''),
    industry: z.string().min(1),
    currency: z.string().min(1).default('USD'),
    stage: ModelStageSchema,
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
    tags: z.array(z.string()).optional(),
  }),
  financials: z.object({
    horizonMonths: z.number().int().min(1).max(120),
    initialCash: z.number().finite(),
    initialCustomers: z.number().finite().min(0),
    monthlyNewCustomers: z.number().finite().min(0),
    monthlyCustomerGrowthRatePct: z.number().finite(),
    monthlyLogoChurnRatePct: z.number().finite().min(0).max(100),
    monthlyExpansionRatePct: z.number().finite().min(0),
    monthlyContractionRatePct: z.number().finite().min(0).max(100),
    cac: z.number().finite().min(0),
    cogsPctOfRevenue: z.number().finite().min(0).max(100),
    variableCostPerCustomer: z.number().finite().min(0).optional(),
    fixedMonthlyOpex: z.number().finite().min(0),
    rdOpexMonthly: z.number().finite().min(0).optional(),
    smOpexMonthly: z.number().finite().min(0).optional(),
    gaOpexMonthly: z.number().finite().min(0).optional(),
    annualBillingSharePct: z.number().finite().min(0).max(100),
    annualDiscountPct: z.number().finite().min(0).max(90).optional(),
    taxRatePct: z.number().finite().min(0).max(100).optional(),
    waccPct: z.number().finite().min(0).max(100),
  }),
  pricing: z.object({
    tiers: z.array(PricingTierSchema).min(1),
    priceMultiplier: z.number().finite().positive().optional(),
    vanWestendorpSurvey: z.array(VanWestendorpPointSchema).default([]),
  }),
  headcount: z.object({
    fullyLoadedMultiplier: z.number().finite().positive(),
    annualRaisePct: z.number().finite().min(0).max(100),
    roles: z.array(HeadcountRoleSchema),
  }),
  fundraising: z.array(FundraisingRoundSchema),
  scenarios: z.object({
    bear: ScenarioMultipliersSchema,
    base: ScenarioMultipliersSchema,
    bull: ScenarioMultipliersSchema,
  }),
  uncertainties: z.object({
    monthlyNewCustomers: DistributionSpecSchema.optional(),
    monthlyCustomerGrowthRatePct: DistributionSpecSchema.optional(),
    monthlyLogoChurnRatePct: DistributionSpecSchema.optional(),
    monthlyExpansionRatePct: DistributionSpecSchema.optional(),
    priceMultiplier: DistributionSpecSchema.optional(),
    cac: DistributionSpecSchema.optional(),
    cogsPctOfRevenue: DistributionSpecSchema.optional(),
  }),
  businessCase: z.object({
    name: z.string().min(1),
    horizonYears: z.number().int().min(1).max(20),
    discountRatePct: z.number().finite().min(0).max(100),
    initialInvestment: z.number().finite().min(0),
    annualOperatingCost: z.number().finite().min(0),
    annualBenefit: z.number().finite().min(0),
    annualBenefitGrowthPct: z.number().finite(),
    annualCostGrowthPct: z.number().finite(),
    bearMultiplier: z.number().finite().positive().optional(),
    bullMultiplier: z.number().finite().positive().optional(),
    oneTimeResidualValue: z.number().finite().min(0).optional(),
    hurdleIrrPct: z.number().finite().optional(),
    maxPaybackYears: z.number().finite().positive().optional(),
  }),
  leanAccounting: z.object({
    northStarMetricName: z.string().min(1),
    northStarTarget: z.number().finite(),
    valueHypothesis: z.string().min(1),
    growthHypothesis: z.string().min(1),
    engineOfGrowth: z.enum(['sticky', 'viral', 'paid']),
    assumptions: z.array(LeapOfFaithAssumptionSchema),
    experiments: z.array(ExperimentRecordSchema),
  }),
  actuals: z.array(MonthlyActualSchema).optional(),
  workingCapital: WorkingCapitalConfigSchema.optional(),
  capex: CapexConfigSchema.optional(),
  debtFacilities: z.array(DebtFacilitySchema).optional(),
  taxConfig: TaxNolConfigSchema.optional(),
  openingRetainedEarnings: z.number().finite().optional(),
});

export const DriverOverridesSchema: z.ZodType<DriverOverrides, z.ZodTypeDef, unknown> =
  z
    .object({
      monthlyNewCustomers: z.number().finite().min(0).optional(),
      monthlyCustomerGrowthRatePct: z.number().finite().min(-95).max(500).optional(),
      monthlyLogoChurnRatePct: z.number().finite().min(0).max(100).optional(),
      monthlyExpansionRatePct: z.number().finite().min(0).max(500).optional(),
      monthlyContractionRatePct: z.number().finite().min(0).max(100).optional(),
      priceMultiplier: z.number().finite().gt(0).max(1000).optional(),
      cac: z.number().finite().min(0).optional(),
      cogsPctOfRevenue: z.number().finite().min(0).max(100).optional(),
      fixedMonthlyOpex: z.number().finite().min(0).optional(),
      annualBillingSharePct: z.number().finite().min(0).max(100).optional(),
      initialCash: z.number().finite().optional(),
      discountRatePct: z.number().finite().min(0).max(100).optional(),
      blendActuals: z.boolean().optional(),
    })
    .strict();

export function validateDriverOverrides(raw: unknown): DriverOverrides | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  const result = DriverOverridesSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    const summary = issues
      .slice(0, 5)
      .map((i) => (i.path ? `${i.path}: ${i.message}` : i.message))
      .join('; ');
    throw new ModelValidationError(`Invalid driver overrides: ${summary}`, { issues });
  }
  return result.data;
}

/**
 * Validates an untrusted object against BusinessModelSchema and returns the typed BusinessModel.
 */
export function validateBusinessModel(raw: unknown): BusinessModel {
  const result = BusinessModelSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    const summary = issues
      .slice(0, 5)
      .map((i) => (i.path ? `${i.path}: ${i.message}` : i.message))
      .join('; ');
    throw new ModelValidationError(`Invalid BusinessModel schema: ${summary}`, {
      issues,
    });
  }
  return result.data;
}

/**
 * Parses YAML string into a validated BusinessModel, throwing ModelValidationError on error.
 */
export function parseModelYaml(yamlContent: string): BusinessModel {
  if (!yamlContent || yamlContent.trim().length === 0) {
    throw new ModelValidationError('YAML content cannot be empty');
  }
  let parsed: unknown;
  try {
    parsed = parseYaml(yamlContent);
  } catch (err) {
    throw new ModelValidationError(
      `YAML syntax error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return validateBusinessModel(parsed);
}

/**
 * Validates and serializes a BusinessModel to canonical YAML string.
 */
export function stringifyModelYaml(model: BusinessModel): string {
  const validated = validateBusinessModel(model);
  return stringifyYaml(validated, {
    indent: 2,
    lineWidth: 100,
  });
}
