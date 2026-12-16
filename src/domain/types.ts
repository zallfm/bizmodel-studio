/**
 * Canonical Domain Types & DTOs for bizmodel-studio.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

export type ScenarioName = 'bear' | 'base' | 'bull';

export type Department = 'R&D' | 'S&M' | 'G&A' | 'COGS';

export type PivotType =
  | 'zoom-in'
  | 'zoom-out'
  | 'customer-segment'
  | 'customer-need'
  | 'platform'
  | 'business-architecture'
  | 'value-capture'
  | 'engine-of-growth'
  | 'channel'
  | 'technology';

export type EngineOfGrowth = 'sticky' | 'viral' | 'paid';

export type ModelStage = 'idea' | 'pre-seed' | 'seed' | 'series-a' | 'series-b' | 'growth';

export interface ModelMetadata {
  id: string;
  name: string;
  description: string;
  industry: string;
  currency: string;
  stage: ModelStage;
  createdAt: string;
  updatedAt: string;
  tags?: string[] | undefined;
}

export interface FinancialsConfig {
  horizonMonths: number;
  initialCash: number;
  initialCustomers: number;
  monthlyNewCustomers: number;
  monthlyCustomerGrowthRatePct: number;
  monthlyLogoChurnRatePct: number;
  monthlyExpansionRatePct: number;
  monthlyContractionRatePct: number;
  cac: number;
  cogsPctOfRevenue: number;
  variableCostPerCustomer?: number | undefined;
  fixedMonthlyOpex: number;
  rdOpexMonthly?: number | undefined;
  smOpexMonthly?: number | undefined;
  gaOpexMonthly?: number | undefined;
  annualBillingSharePct: number;
  annualDiscountPct?: number | undefined;
  taxRatePct?: number | undefined;
  waccPct: number;
}

export interface PricingTier {
  id: string;
  name: string;
  monthlyPrice: number;
  annualMonthlyEquivalent?: number | undefined;
  customerMixPct: number;
  cogsPerUserMonthly?: number | undefined;
  expansionEligible?: boolean | undefined;
  features?: string[] | undefined;
}

export interface VanWestendorpPoint {
  respondentId?: string | undefined;
  tooCheap: number;
  cheap: number;
  expensive: number;
  tooExpensive: number;
}

export interface PricingConfig {
  tiers: PricingTier[];
  priceMultiplier?: number | undefined;
  vanWestendorpSurvey: VanWestendorpPoint[];
}

export interface HeadcountRole {
  id: string;
  title: string;
  department: Department;
  baseAnnualSalary: number;
  startMonth: number;
  baseCount: number;
  triggerMetric?: 'mrr' | 'customers' | undefined;
  triggerStep?: number | undefined;
  maxCount?: number | undefined;
}

export interface HeadcountConfig {
  fullyLoadedMultiplier: number;
  annualRaisePct: number;
  roles: HeadcountRole[];
}

export type FundraisingInstrument =
  | 'priced'
  | 'safe_post_money'
  | 'safe_pre_money'
  | 'equity'
  | 'safe';

export type OptionPoolBasis = 'pre_money' | 'post_money';

export interface FundraisingRound {
  id: string;
  name: string;
  month: number;
  amount: number;
  preMoneyValuation: number;
  instrument?: FundraisingInstrument | undefined;
  valuationCap?: number | undefined;
  discountPct?: number | undefined;
  optionPoolRefreshPct?: number | undefined;
  optionPoolBasis?: OptionPoolBasis | undefined;
}

export interface CapTableStakeholderRow {
  stakeholder: string;
  category: 'founders' | 'option_pool' | 'safe_holders' | 'investors';
  ownershipPct: number;
  impliedValue: number;
}

export interface CapTableRoundSnapshot {
  roundId: string;
  name: string;
  month: number;
  instrument: 'founding' | 'priced' | 'safe_post_money' | 'safe_pre_money';
  amount: number;
  effectiveValuation: number;
  postMoneyValuation: number;
  foundersPct: number;
  optionPoolPct: number;
  safeHoldersPct: number;
  investorsPct: number;
  roundDilutionPct: number;
  cumulativeFounderDilutionPct: number;
}

export interface CapTableWaterfallResult {
  modelId: string;
  initialOptionPoolPct: number;
  snapshots: CapTableRoundSnapshot[];
  finalBreakdown: CapTableStakeholderRow[];
  totalFounderDilutionPct: number;
  totalRaised: number;
}

export interface ScenarioMultipliers {
  newCustomersMultiplier: number;
  churnMultiplier: number;
  expansionMultiplier: number;
  priceMultiplier: number;
  cacMultiplier: number;
  opexMultiplier: number;
}

export type DistributionSpec =
  | {
      type: 'triangular';
      min: number;
      mode: number;
      max: number;
    }
  | {
      type: 'normal';
      mean: number;
      stdDev: number;
      min?: number | undefined;
      max?: number | undefined;
    }
  | {
      type: 'lognormal';
      mu: number;
      sigma: number;
      min?: number | undefined;
      max?: number | undefined;
    };

export interface UncertaintyConfig {
  monthlyNewCustomers?: DistributionSpec | undefined;
  monthlyCustomerGrowthRatePct?: DistributionSpec | undefined;
  monthlyLogoChurnRatePct?: DistributionSpec | undefined;
  monthlyExpansionRatePct?: DistributionSpec | undefined;
  priceMultiplier?: DistributionSpec | undefined;
  cac?: DistributionSpec | undefined;
  cogsPctOfRevenue?: DistributionSpec | undefined;
}

export interface BusinessCaseConfig {
  name: string;
  horizonYears: number;
  discountRatePct: number;
  initialInvestment: number;
  annualOperatingCost: number;
  annualBenefit: number;
  annualBenefitGrowthPct: number;
  annualCostGrowthPct: number;
  bearMultiplier?: number | undefined;
  bullMultiplier?: number | undefined;
  oneTimeResidualValue?: number | undefined;
  hurdleIrrPct?: number | undefined;
  maxPaybackYears?: number | undefined;
}

export type AssumptionCategory =
  | 'desirability'
  | 'viability'
  | 'feasibility'
  | 'channel'
  | 'pricing';

export type ValidationLevel = 1 | 2 | 3 | 4 | 5;

export interface LeapOfFaithAssumption {
  id: string;
  title: string;
  category: AssumptionCategory;
  statement: string;
  impact: number;
  uncertainty: number;
  validationLevel: ValidationLevel;
  linkedDriver?: string | undefined;
  pivotTrigger?: string | undefined;
  recommendedPivotType?: PivotType | undefined;
}

export type ExperimentStatus = 'planned' | 'running' | 'validated' | 'invalidated';

export interface ExperimentRecord {
  id: string;
  assumptionId: string;
  name: string;
  hypothesis: string;
  metricName: string;
  baselineValue: number;
  targetValue: number;
  actualValue?: number | undefined;
  sampleSize: number;
  status: ExperimentStatus;
  learningNote?: string | undefined;
  decision?: 'persevere' | 'pivot' | 'iterate' | undefined;
}

export interface LeanAccountingConfig {
  northStarMetricName: string;
  northStarTarget: number;
  valueHypothesis: string;
  growthHypothesis: string;
  engineOfGrowth: EngineOfGrowth;
  assumptions: LeapOfFaithAssumption[];
  experiments: ExperimentRecord[];
}

export interface MonthlyActual {
  month: number;
  period?: string | undefined;
  newCustomers: number;
  churnedCustomers: number;
  endingCustomers: number;
  mrr: number;
  revenue: number;
  cogs: number;
  opex: number;
  endingCash: number;
}

export interface WorkingCapitalConfig {
  dsoDays: number;
  dioDays: number;
  dpoDays: number;
  openingAr?: number | undefined;
  openingInventory?: number | undefined;
  openingAp?: number | undefined;
}

export type DepreciationMethod = 'straight_line' | 'declining_balance';

export interface GrowthCapexEvent {
  id: string;
  name: string;
  month: number;
  amount: number;
  usefulLifeMonths: number;
}

export interface CapexConfig {
  openingNetPpe?: number | undefined;
  openingPpeRemainingMonths?: number | undefined;
  maintenanceCapexPctOfRevenue?: number | undefined;
  fixedMonthlyMaintenanceCapex?: number | undefined;
  defaultUsefulLifeMonths?: number | undefined;
  depreciationMethod?: DepreciationMethod | undefined;
  growthCapexEvents?: GrowthCapexEvent[] | undefined;
}

export type DebtFacilityType = 'term_loan' | 'bullet' | 'revolver';

export type DebtAmortizationType = 'straight_line' | 'annuity';

export interface DebtFacility {
  id: string;
  name: string;
  type: DebtFacilityType;
  openingBalance?: number | undefined;
  drawMonth?: number | undefined;
  principalAmount?: number | undefined;
  annualInterestRatePct: number;
  termMonths?: number | undefined;
  gracePeriodMonths?: number | undefined;
  amortizationType?: DebtAmortizationType | undefined;
  revolverLimit?: number | undefined;
  minimumCashBuffer?: number | undefined;
}

export type TaxRegime = 'indonesia_psak46' | 'us_tcja' | 'custom';

export interface TaxNolConfig {
  regime?: TaxRegime | undefined;
  openingNolBalance?: number | undefined;
  nolUtilizationCapPct?: number | undefined;
  nolExpiryMonths?: number | null | undefined;
  recognizeDta?: boolean | undefined;
  cashInterestRatePct?: number | undefined;
}

export interface BusinessModel {
  schemaVersion: '1.0';
  metadata: ModelMetadata;
  financials: FinancialsConfig;
  pricing: PricingConfig;
  headcount: HeadcountConfig;
  fundraising: FundraisingRound[];
  scenarios: Record<ScenarioName, ScenarioMultipliers>;
  uncertainties: UncertaintyConfig;
  businessCase: BusinessCaseConfig;
  leanAccounting: LeanAccountingConfig;
  actuals?: MonthlyActual[] | undefined;
  workingCapital?: WorkingCapitalConfig | undefined;
  capex?: CapexConfig | undefined;
  debtFacilities?: DebtFacility[] | undefined;
  taxConfig?: TaxNolConfig | undefined;
  openingRetainedEarnings?: number | undefined;
}

export interface DriverOverrides {
  monthlyNewCustomers?: number | undefined;
  monthlyCustomerGrowthRatePct?: number | undefined;
  monthlyLogoChurnRatePct?: number | undefined;
  monthlyExpansionRatePct?: number | undefined;
  monthlyContractionRatePct?: number | undefined;
  priceMultiplier?: number | undefined;
  cac?: number | undefined;
  cogsPctOfRevenue?: number | undefined;
  fixedMonthlyOpex?: number | undefined;
  annualBillingSharePct?: number | undefined;
  initialCash?: number | undefined;
  discountRatePct?: number | undefined;
  blendActuals?: boolean | undefined;
}

export interface CohortRetentionRow {
  cohortMonth: number;
  initialCustomers: number;
  initialMrr: number;
  retentionPcts: (number | null)[];
}

export interface CohortRow {
  month: number;
  beginningCustomers: number;
  newCustomers: number;
  churnedCustomers: number;
  endingCustomers: number;
  beginningMrr: number;
  newMrr: number;
  expansionMrr: number;
  contractionMrr: number;
  churnedMrr: number;
  endingMrr: number;
  endingArr: number;
  grrPct: number;
  nrrPct: number;
  annualizedGrrPct: number;
  annualizedNrrPct: number;
  cashCollected: number;
  recognizedRevenue: number;
  deferredRevenueDelta: number;
  endingDeferredRevenue: number;
}

export interface MonthlyBalanceSheetRow {
  cash: number;
  accountsReceivable: number;
  inventory: number;
  deferredTaxAsset: number;
  totalCurrentAssets: number;
  netPpe: number;
  totalAssets: number;
  accountsPayable: number;
  deferredRevenue: number;
  shortTermDebt: number;
  totalCurrentLiabilities: number;
  longTermDebt: number;
  totalDebt: number;
  totalLiabilities: number;
  paidInCapital: number;
  retainedEarnings: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  balanceCheck: number;
}

export interface CorporateCreditMetrics {
  dscr: number | null;
  interestCoverage: number | null;
  grossDebtToEbitda: number | null;
  netDebtToEbitda: number | null;
  currentRatio: number | null;
  quickRatio: number | null;
  cashConversionCycleDays: number;
  roicPct: number | null;
  roePct: number | null;
  totalCapex: number;
  totalDepreciation: number;
  totalInterestExpense: number;
  totalFcff: number;
  totalFcfe: number;
  endingNetPpe: number;
  endingTotalDebt: number;
  endingNolBalance: number;
  endingDta: number;
  maxBalanceSheetVariance: number;
  isBalanced: boolean;
}

export interface MonthlyFinancialRow {
  month: number;
  customers: number;
  newCustomers: number;
  churnedCustomers: number;
  mrr: number;
  arr: number;
  revenue: number;
  cashCollected: number;
  deferredRevenueDelta: number;
  endingDeferredRevenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  rdOpex: number;
  smOpex: number;
  gaOpex: number;
  totalOpex: number;
  payrollCost: number;
  payrollByDept: Record<Department, number>;
  headcount: number;
  headcountByDept: Record<Department, number>;
  ebitda: number;
  depreciation: number;
  ebit: number;
  interestExpense: number;
  interestIncome: number;
  ebitdaMarginPct?: number | undefined;
  ebt: number;
  currentTax: number;
  deferredTaxBenefit: number;
  nolGenerated: number;
  nolUtilized: number;
  nolExpired: number;
  nolEndingBalance: number;
  taxes: number;
  netIncome: number;
  capex: number;
  maintenanceCapex: number;
  growthCapex: number;
  workingCapitalDelta: number;
  operatingCashFlow: number;
  investingCashFlow: number;
  fundraisingInflow: number;
  debtDraw: number;
  debtPrincipalRepayment: number;
  financingCashFlow: number;
  beginningCash: number;
  netCashFlow: number;
  endingCash: number;
  fcff: number;
  fcfe: number;
  balanceSheet: MonthlyBalanceSheetRow;
}

export interface SaasBoardMetrics {
  endingArr: number;
  endingMrr: number;
  endingCustomers: number;
  blendedArpa: number;
  grossMarginPct: number;
  ltv: number;
  cac: number;
  paidCac: number;
  ltvToCac: number;
  cacPaybackMonths: number;
  nrrPct: number;
  grrPct: number;
  ruleOf40: number;
  burnMultiple: number;
  magicNumber: number;
  totalEquityDilutionPct: number;
  netBurnMonthly: number;
}

export interface ProjectionResult {
  modelId: string;
  scenario: ScenarioName;
  horizonMonths: number;
  monthlyRows: MonthlyFinancialRow[];
  cohortRows: CohortRow[];
  retentionMatrix: CohortRetentionRow[];
  metrics: SaasBoardMetrics;
  cashOutMonth: number | null;
  runwayMonths: number | null;
  breakEvenMonth: number | null;
  totalRevenue: number;
  totalCashCollected: number;
  totalFundraising: number;
  peakHeadcount: number;
  endingCash: number;
  endingDeferredRevenue: number;
  actualsBlendedMonths: number;
  trailingMonthlyBurn: number;
  corporateMetrics: CorporateCreditMetrics;
}

export interface ScenarioComparison {
  bear: ProjectionResult;
  base: ProjectionResult;
  bull: ProjectionResult;
}

export interface TierPricingBreakdown {
  id: string;
  name: string;
  baseMonthlyPrice: number;
  effectiveMonthlyPrice: number;
  annualMonthlyEquivalent: number;
  cogsPerUserMonthly: number;
  customerMixPct: number;
  weightedArpaContribution: number;
  estimatedGrossMarginPct: number;
}

export interface VanWestendorpCurvePoint {
  price: number;
  tooCheapPct: number;
  cheapPct: number;
  notCheapPct: number;
  expensivePct: number;
  notExpensivePct: number;
  tooExpensivePct: number;
}

export interface VanWestendorpResult {
  sampleSize: number;
  pmc: number;
  opp: number;
  ipp: number;
  pme: number;
  acceptableRange: [number, number];
  curvePoints: VanWestendorpCurvePoint[];
}

export interface PricingAnalysisResult {
  priceMultiplier: number;
  blendedArpa: number;
  blendedCogsPerCustomer: number;
  blendedAnnualMonthlyEquivArpa: number;
  tierMixTotalPct: number;
  isMixValid: boolean;
  tierBreakdown: TierPricingBreakdown[];
  vanWestendorp: VanWestendorpResult | null;
  pricePositionStatus: 'underpriced' | 'optimal' | 'overpriced' | 'no-survey';
  recommendedMonthlyPrice: number | null;
}

export interface PercentileSummary {
  min: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  max: number;
  mean: number;
  stdDev: number;
}

export interface HistogramBin {
  start: number;
  end: number;
  count: number;
  frequencyPct: number;
}

export interface MonthlyMonteCarloFanPoint {
  month: number;
  arrP10: number;
  arrP50: number;
  arrP90: number;
  cashP10: number;
  cashP50: number;
  cashP90: number;
}

export interface MonteCarloResult {
  iterations: number;
  seed: number;
  scenario: ScenarioName;
  endingArr: PercentileSummary;
  endingCash: PercentileSummary;
  ltvToCac: PercentileSummary;
  runwayMonths: PercentileSummary;
  cashOutProbabilityPct: number;
  breakEvenProbabilityPct: number;
  arrHistogram: HistogramBin[];
  cashHistogram: HistogramBin[];
  monthlyFan: MonthlyMonteCarloFanPoint[];
}

export type TornadoDriverKey =
  | 'monthlyNewCustomers'
  | 'monthlyCustomerGrowthRatePct'
  | 'monthlyLogoChurnRatePct'
  | 'monthlyExpansionRatePct'
  | 'priceMultiplier'
  | 'cac'
  | 'cogsPctOfRevenue';

export type SensitivityTargetMetric = 'endingArr' | 'endingCash' | 'ltvToCac' | 'breakEvenMonth';

export interface TornadoItem {
  driver: TornadoDriverKey;
  label: string;
  baseDriverValue: number;
  lowDriverValue: number;
  highDriverValue: number;
  baseOutput: number;
  lowOutput: number;
  highOutput: number;
  absSwing: number;
}

export interface SensitivityMatrixResult {
  rowDriver: TornadoDriverKey;
  colDriver: TornadoDriverKey;
  targetMetric: SensitivityTargetMetric;
  rowValues: number[];
  colValues: number[];
  matrix: (number | null)[][];
}

export type GoalSeekTargetMetric = 'endingArr' | 'endingCash' | 'ltvToCac' | 'breakEvenMonth';

export interface GoalSeekResult {
  driver: TornadoDriverKey;
  targetMetric: GoalSeekTargetMetric;
  targetValue: number;
  solvedDriverValue: number;
  achievedValue: number;
  errorPct: number;
  iterations: number;
  converged: boolean;
}

export interface BusinessCaseYearlyFlow {
  year: number;
  benefit: number;
  cost: number;
  netFlow: number;
  cumulativeFlow: number;
  discountedFlow: number;
  cumulativeDiscountedFlow: number;
}

export interface BusinessCaseScenarioSummary {
  scenario: ScenarioName;
  npv: number;
  irrPct: number | null;
  simplePaybackYears: number | null;
  discountedPaybackYears: number | null;
  profitabilityIndex: number;
  roiPct: number;
  totalNetBenefit: number;
  yearlyFlows: BusinessCaseYearlyFlow[];
}

export type BusinessCaseDecision = 'APPROVE' | 'REVIEW' | 'REJECT';

export interface BusinessCaseResult {
  name: string;
  horizonYears: number;
  discountRatePct: number;
  initialInvestment: number;
  bear: BusinessCaseScenarioSummary;
  base: BusinessCaseScenarioSummary;
  bull: BusinessCaseScenarioSummary;
  decision: BusinessCaseDecision;
  rationale: string[];
}

export interface ScoredAssumption extends LeapOfFaithAssumption {
  riskScore: number;
  isHighRiskUnvalidated: boolean;
  tornadoRank: number | null;
  tornadoAbsSwing: number | null;
}

export interface ValidationLadderDistribution {
  level1: number;
  level2: number;
  level3: number;
  level4: number;
  level5: number;
  averageLevel: number;
}

export interface ExperimentSummary {
  total: number;
  planned: number;
  running: number;
  validated: number;
  invalidated: number;
  validatedRatePct: number;
  averageTargetAttainmentPct: number | null;
}

export type PivotDecision = 'PERSEVERE' | 'TUNE_ENGINE' | 'PIVOT_RECOMMENDED';

export interface PivotOrPersevereRecommendation {
  decision: PivotDecision;
  confidenceScore: number;
  recommendedPivots: PivotType[];
  reasons: string[];
  nextActions: string[];
}

export interface LeanAccountingResult {
  northStarMetricName: string;
  northStarTarget: number;
  engineOfGrowth: EngineOfGrowth;
  scoredAssumptions: ScoredAssumption[];
  topRisks: ScoredAssumption[];
  validationLadder: ValidationLadderDistribution;
  experimentSummary: ExperimentSummary;
  pivotRecommendation: PivotOrPersevereRecommendation;
}

export type LintSeverity = 'error' | 'warning' | 'info';

export type LintGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export type LintStatus = 'INVESTOR_READY' | 'NEEDS_REVISION' | 'HIGH_RISK';

export interface LintRuleResult {
  ruleId: string;
  title: string;
  severity: LintSeverity;
  passed: boolean;
  message: string;
  recommendation: string;
  metricValue?: number | undefined;
  threshold?: number | undefined;
}

export interface ModelLintReport {
  modelId: string;
  score: number;
  grade: LintGrade;
  status: LintStatus;
  passedCount: number;
  failedCount: number;
  findings: LintRuleResult[];
  rules: LintRuleResult[];
  summary: string;
}

export interface ActualsVarianceMetric {
  planned: number;
  actual: number;
  variance: number;
  variancePct: number;
  favorable: boolean;
}

export interface ActualsVarianceRow {
  month: number;
  period: string;
  mrr: ActualsVarianceMetric;
  revenue: ActualsVarianceMetric;
  endingCustomers: ActualsVarianceMetric;
  cogs: ActualsVarianceMetric;
  opex: ActualsVarianceMetric;
  endingCash: ActualsVarianceMetric;
}

export interface ActualsVarianceReport {
  modelId: string;
  monthsCompared: number;
  totalPlannedRevenue: number;
  totalActualRevenue: number;
  totalRevenueVariance: number;
  totalRevenueVariancePct: number;
  latestMrrVariancePct: number;
  latestCashVariance: number;
  rows: ActualsVarianceRow[];
}

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  role: string;
  version: string;
  author: string;
  tags: string[];
  enabled: boolean;
  priority: number;
  instructions: string;
}

export type AiAdvisoryMode = 'vc-red-team' | 'pricing-advisor' | 'board-memo' | 'pivot-advisor';

export interface AiAdvisoryRequest {
  modelId: string;
  mode: AiAdvisoryMode;
  question?: string | undefined;
  scenario?: ScenarioName | undefined;
  skillIds?: string[] | undefined;
  offlineOnly?: boolean | undefined;
}

export interface AiAdvisoryResponse {
  modelId: string;
  mode: AiAdvisoryMode;
  provider: string;
  model: string;
  offlineFallback: boolean;
  fallbackReason?: string | undefined;
  tokensUsed?: number | undefined;
  skillsApplied: string[];
  content: string;
  keyHighlights: string[];
  generatedAt: string;
}
