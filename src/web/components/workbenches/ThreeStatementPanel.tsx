/**
 * Institutional 3-Statement & Balance Sheet Panel:
 * - 8 Corporate & Credit KPI Cards
 * - Monthly / Quarterly / Annual Granularity Switcher (end-of-period stocks, period-sum flows)
 * - 2 Recharts Charts (Balance Sheet Composition & Indirect Cash Flow)
 * - 3 DataTables (Full Income Statement, Full Balance Sheet, Indirect Cash Flow & Credit Flow)
 * - 4 Interactive Schedule Editors (Working Capital, CapEx & PP&E, Debt Facilities, Tax & NOL)
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BusinessModel,
  CapexConfig,
  DebtAmortizationType,
  DebtFacility,
  DebtFacilityType,
  DepreciationMethod,
  GrowthCapexEvent,
  MonthlyFinancialRow,
  ProjectionResult,
  ScenarioName,
  TaxNolConfig,
  TaxRegime,
  WorkingCapitalConfig,
} from '../../../domain/types.js';
import {
  formatCompactMoney,
  formatMoney,
  formatMultiple,
  formatPct,
} from '../../utils/format.js';
import {
  DataTable,
  type DataTableColumn,
  type DataTableFilterGroup,
} from '../ui/DataTable.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

export interface ThreeStatementPanelProps {
  model: BusinessModel;
  projection: ProjectionResult;
  scenario: ScenarioName;
  onSaveModel: (nextModel: BusinessModel) => Promise<void>;
}

type PeriodGranularity = 'monthly' | 'quarterly' | 'annual';
type BadgeTone = 'emerald' | 'amber' | 'crimson' | 'neutral';

interface AggregatedThreeStatementRow {
  periodIndex: number;
  label: string;
  // Income Statement (period sums)
  revenue: number;
  cogs: number;
  grossProfit: number;
  ebitda: number;
  depreciation: number;
  ebit: number;
  interestExpense: number;
  ebt: number;
  nolUtilized: number;
  currentTax: number;
  netIncome: number;
  // Balance Sheet (period-end stocks)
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
  absBalanceCheck: number;
  // Indirect Cash Flow & Credit Flow (period sums)
  operatingCashFlow: number;
  capex: number;
  investingCashFlow: number;
  debtDraw: number;
  debtPrincipalRepayment: number;
  financingCashFlow: number;
  netCashFlow: number;
  fcff: number;
  fcfe: number;
}

interface CapexDraftState {
  openingNetPpe: number;
  openingPpeRemainingMonths: number;
  maintenanceCapexPctOfRevenue: number;
  fixedMonthlyMaintenanceCapex: number;
  defaultUsefulLifeMonths: number;
  depreciationMethod: DepreciationMethod;
  growthCapexEvents: GrowthCapexEvent[];
}

interface NormalizedTaxDraft {
  regime: TaxRegime;
  openingNolBalance: number;
  nolUtilizationCapPct: number;
  nolExpiryMonths: number | null;
  recognizeDta: boolean;
  cashInterestRatePct: number;
}

interface DebtFacilityDraft {
  id: string;
  name: string;
  type: DebtFacilityType;
  openingBalance: number;
  drawMonth: number;
  principalAmount: number;
  annualInterestRatePct: number;
  termMonths: number;
  gracePeriodMonths: number;
  amortizationType: DebtAmortizationType;
  revolverLimit: number;
  minimumCashBuffer: number;
}

const DEPRECIATION_METHOD_OPTIONS: SelectOption<DepreciationMethod>[] = [
  { value: 'straight_line', label: 'Straight-Line' },
  { value: 'declining_balance', label: 'Declining Balance (2x)' },
];

const DEBT_TYPE_OPTIONS: SelectOption<DebtFacilityType>[] = [
  { value: 'term_loan', label: 'Term Loan' },
  { value: 'bullet', label: 'Bullet Facility' },
  { value: 'revolver', label: 'Revolver' },
];

const DEBT_AMORTIZATION_OPTIONS: SelectOption<DebtAmortizationType>[] = [
  { value: 'straight_line', label: 'Straight-Line' },
  { value: 'annuity', label: 'Annuity (P&I)' },
];

const TAX_REGIME_OPTIONS: SelectOption<TaxRegime>[] = [
  { value: 'indonesia_psak46', label: 'Indonesia PSAK 46' },
  { value: 'us_tcja', label: 'US TCJA' },
  { value: 'custom', label: 'Custom' },
];

const STMT_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [6, 12, 24, 36, 'all'];

const STMT_TH_CLASS =
  '!text-[9.5px] !tracking-normal [&_.editorial-th-sort-btn]:!px-1 [&_.editorial-th-sort-btn]:!py-1.5 [&_.editorial-th-sort-btn]:!gap-0.5 [&_.editorial-th-sort-btn_svg]:!w-2.5 [&_.editorial-th-sort-btn_svg]:!h-2.5';
const STMT_TD_CLASS = '!px-1 !py-1.5 !text-[10.5px] whitespace-nowrap font-mono-num';

const INCOME_FILTER_GROUPS: readonly DataTableFilterGroup<AggregatedThreeStatementRow>[] = [
  {
    id: 'netIncome',
    label: 'Net Income',
    kind: 'pills',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All' },
      { value: 'positive', label: 'Profitable' },
      { value: 'negative', label: 'Net Loss' },
    ],
    predicate: (row, selected) => {
      if (selected === 'positive') return row.netIncome >= 0;
      if (selected === 'negative') return row.netIncome < 0;
      return true;
    },
  },
];

const BS_FILTER_GROUPS: readonly DataTableFilterGroup<AggregatedThreeStatementRow>[] = [
  {
    id: 'balanceCheck',
    label: 'Tie-Out',
    kind: 'pills',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All' },
      { value: 'balanced', label: 'Balanced' },
      { value: 'variance', label: 'Variance' },
    ],
    predicate: (row, selected) => {
      if (selected === 'balanced') return row.absBalanceCheck < 0.01;
      if (selected === 'variance') return row.absBalanceCheck >= 0.01;
      return true;
    },
  },
];

const CF_FILTER_GROUPS: readonly DataTableFilterGroup<AggregatedThreeStatementRow>[] = [
  {
    id: 'netCashFlow',
    label: 'Net CF',
    kind: 'pills',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All' },
      { value: 'positive', label: 'Cash Positive' },
      { value: 'negative', label: 'Cash Burn' },
    ],
    predicate: (row, selected) => {
      if (selected === 'positive') return row.netCashFlow >= 0;
      if (selected === 'negative') return row.netCashFlow < 0;
      return true;
    },
  },
];

function badgeStyle(tone: BadgeTone) {
  if (tone === 'emerald') {
    return { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' };
  }
  if (tone === 'amber') {
    return { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' };
  }
  if (tone === 'crimson') {
    return { backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)' };
  }
  return { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' };
}

function aggregateThreeStatementRows(
  rows: readonly MonthlyFinancialRow[],
  granularity: PeriodGranularity,
): AggregatedThreeStatementRow[] {
  if (granularity === 'monthly') {
    return rows.map((r) => ({
      periodIndex: r.month,
      label: `M${r.month}`,
      revenue: r.revenue,
      cogs: r.cogs,
      grossProfit: r.grossProfit,
      ebitda: r.ebitda,
      depreciation: r.depreciation,
      ebit: r.ebit,
      interestExpense: r.interestExpense,
      ebt: r.ebt,
      nolUtilized: r.nolUtilized,
      currentTax: r.currentTax,
      netIncome: r.netIncome,
      cash: r.balanceSheet.cash,
      accountsReceivable: r.balanceSheet.accountsReceivable,
      inventory: r.balanceSheet.inventory,
      deferredTaxAsset: r.balanceSheet.deferredTaxAsset,
      totalCurrentAssets: r.balanceSheet.totalCurrentAssets,
      netPpe: r.balanceSheet.netPpe,
      totalAssets: r.balanceSheet.totalAssets,
      accountsPayable: r.balanceSheet.accountsPayable,
      deferredRevenue: r.balanceSheet.deferredRevenue,
      shortTermDebt: r.balanceSheet.shortTermDebt,
      totalCurrentLiabilities: r.balanceSheet.totalCurrentLiabilities,
      longTermDebt: r.balanceSheet.longTermDebt,
      totalDebt: r.balanceSheet.totalDebt,
      totalLiabilities: r.balanceSheet.totalLiabilities,
      paidInCapital: r.balanceSheet.paidInCapital,
      retainedEarnings: r.balanceSheet.retainedEarnings,
      totalEquity: r.balanceSheet.totalEquity,
      totalLiabilitiesAndEquity: r.balanceSheet.totalLiabilitiesAndEquity,
      balanceCheck: r.balanceSheet.balanceCheck,
      absBalanceCheck: Math.abs(r.balanceSheet.balanceCheck),
      operatingCashFlow: r.operatingCashFlow,
      capex: r.capex,
      investingCashFlow: r.investingCashFlow,
      debtDraw: r.debtDraw,
      debtPrincipalRepayment: r.debtPrincipalRepayment,
      financingCashFlow: r.financingCashFlow,
      netCashFlow: r.netCashFlow,
      fcff: r.fcff,
      fcfe: r.fcfe,
    }));
  }

  const chunkSize = granularity === 'quarterly' ? 3 : 12;
  const prefix = granularity === 'quarterly' ? 'Q' : 'Y';
  const result: AggregatedThreeStatementRow[] = [];

  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const last = slice[slice.length - 1];
    if (!last) continue;

    const sum = (fn: (r: MonthlyFinancialRow) => number) =>
      slice.reduce((acc, item) => acc + fn(item), 0);
    const endBs = last.balanceSheet;

    result.push({
      periodIndex: Math.floor(i / chunkSize) + 1,
      label: `${prefix}${Math.floor(i / chunkSize) + 1}`,
      // P&L sums
      revenue: sum((r) => r.revenue),
      cogs: sum((r) => r.cogs),
      grossProfit: sum((r) => r.grossProfit),
      ebitda: sum((r) => r.ebitda),
      depreciation: sum((r) => r.depreciation),
      ebit: sum((r) => r.ebit),
      interestExpense: sum((r) => r.interestExpense),
      ebt: sum((r) => r.ebt),
      nolUtilized: sum((r) => r.nolUtilized),
      currentTax: sum((r) => r.currentTax),
      netIncome: sum((r) => r.netIncome),
      // Balance Sheet period-end stocks
      cash: endBs.cash,
      accountsReceivable: endBs.accountsReceivable,
      inventory: endBs.inventory,
      deferredTaxAsset: endBs.deferredTaxAsset,
      totalCurrentAssets: endBs.totalCurrentAssets,
      netPpe: endBs.netPpe,
      totalAssets: endBs.totalAssets,
      accountsPayable: endBs.accountsPayable,
      deferredRevenue: endBs.deferredRevenue,
      shortTermDebt: endBs.shortTermDebt,
      totalCurrentLiabilities: endBs.totalCurrentLiabilities,
      longTermDebt: endBs.longTermDebt,
      totalDebt: endBs.totalDebt,
      totalLiabilities: endBs.totalLiabilities,
      paidInCapital: endBs.paidInCapital,
      retainedEarnings: endBs.retainedEarnings,
      totalEquity: endBs.totalEquity,
      totalLiabilitiesAndEquity: endBs.totalLiabilitiesAndEquity,
      balanceCheck: endBs.balanceCheck,
      absBalanceCheck: Math.abs(endBs.balanceCheck),
      // Cash Flow sums
      operatingCashFlow: sum((r) => r.operatingCashFlow),
      capex: sum((r) => r.capex),
      investingCashFlow: sum((r) => r.investingCashFlow),
      debtDraw: sum((r) => r.debtDraw),
      debtPrincipalRepayment: sum((r) => r.debtPrincipalRepayment),
      financingCashFlow: sum((r) => r.financingCashFlow),
      netCashFlow: sum((r) => r.netCashFlow),
      fcff: sum((r) => r.fcff),
      fcfe: sum((r) => r.fcfe),
    });
  }

  return result;
}

function normalizeWorkingCapital(wc?: WorkingCapitalConfig): WorkingCapitalConfig {
  return {
    dsoDays: wc?.dsoDays ?? 0,
    dioDays: wc?.dioDays ?? 0,
    dpoDays: wc?.dpoDays ?? 0,
    openingAr: wc?.openingAr ?? 0,
    openingInventory: wc?.openingInventory ?? 0,
    openingAp: wc?.openingAp ?? 0,
  };
}

function normalizeCapex(capex?: CapexConfig): CapexDraftState {
  return {
    openingNetPpe: capex?.openingNetPpe ?? 0,
    openingPpeRemainingMonths: capex?.openingPpeRemainingMonths ?? 60,
    maintenanceCapexPctOfRevenue: capex?.maintenanceCapexPctOfRevenue ?? 0,
    fixedMonthlyMaintenanceCapex: capex?.fixedMonthlyMaintenanceCapex ?? 0,
    defaultUsefulLifeMonths: capex?.defaultUsefulLifeMonths ?? 60,
    depreciationMethod: capex?.depreciationMethod ?? 'straight_line',
    growthCapexEvents: (capex?.growthCapexEvents ?? []).map((ev) => ({ ...ev })),
  };
}

function normalizeFacility(fac: DebtFacility): DebtFacilityDraft {
  return {
    id: fac.id,
    name: fac.name,
    type: fac.type,
    openingBalance: fac.openingBalance ?? 0,
    drawMonth: fac.drawMonth ?? 1,
    principalAmount: fac.principalAmount ?? 0,
    annualInterestRatePct: fac.annualInterestRatePct,
    termMonths: fac.termMonths ?? 36,
    gracePeriodMonths: fac.gracePeriodMonths ?? 0,
    amortizationType: fac.amortizationType ?? 'straight_line',
    revolverLimit: fac.revolverLimit ?? 0,
    minimumCashBuffer: fac.minimumCashBuffer ?? 0,
  };
}

function normalizeDebtFacilities(facilities?: readonly DebtFacility[]): DebtFacilityDraft[] {
  return (facilities ?? []).map(normalizeFacility);
}

function normalizeTaxConfig(tax?: TaxNolConfig): NormalizedTaxDraft {
  const regime: TaxRegime = tax?.regime ?? 'custom';
  const defaultCap = regime === 'us_tcja' ? 80 : 100;
  const defaultExpiry = regime === 'indonesia_psak46' ? 60 : null;
  return {
    regime,
    openingNolBalance: tax?.openingNolBalance ?? 0,
    nolUtilizationCapPct: tax?.nolUtilizationCapPct ?? defaultCap,
    nolExpiryMonths: tax?.nolExpiryMonths !== undefined ? tax.nolExpiryMonths : defaultExpiry,
    recognizeDta: Boolean(tax?.recognizeDta),
    cashInterestRatePct: tax?.cashInterestRatePct ?? 0,
  };
}

export function ThreeStatementPanel({
  model,
  projection,
  scenario,
  onSaveModel,
}: ThreeStatementPanelProps) {
  const cur = model.metadata.currency;
  const m = projection.corporateMetrics;
  const [granularity, setGranularity] = useState<PeriodGranularity>('quarterly');

  // Schedule editor local drafts
  const [wcDraft, setWcDraft] = useState<WorkingCapitalConfig>(() =>
    normalizeWorkingCapital(model.workingCapital),
  );
  const [capexDraft, setCapexDraft] = useState<CapexDraftState>(() => normalizeCapex(model.capex));
  const [debtDraft, setDebtDraft] = useState<DebtFacilityDraft[]>(() =>
    normalizeDebtFacilities(model.debtFacilities),
  );
  const [taxDraft, setTaxDraft] = useState<NormalizedTaxDraft>(() =>
    normalizeTaxConfig(model.taxConfig),
  );
  const [openingReDraft, setOpeningReDraft] = useState<number>(
    () => model.openingRetainedEarnings ?? 0,
  );
  const [savingSchedules, setSavingSchedules] = useState(false);

  // Sync drafts when model ID or updatedAt changes
  useEffect(() => {
    setWcDraft(normalizeWorkingCapital(model.workingCapital));
    setCapexDraft(normalizeCapex(model.capex));
    setDebtDraft(normalizeDebtFacilities(model.debtFacilities));
    setTaxDraft(normalizeTaxConfig(model.taxConfig));
    setOpeningReDraft(model.openingRetainedEarnings ?? 0);
  }, [
    model.metadata.id,
    model.metadata.updatedAt,
    model.workingCapital,
    model.capex,
    model.debtFacilities,
    model.taxConfig,
    model.openingRetainedEarnings,
  ]);

  const savedSnapshot = useMemo(
    () =>
      JSON.stringify({
        wc: normalizeWorkingCapital(model.workingCapital),
        capex: normalizeCapex(model.capex),
        debt: normalizeDebtFacilities(model.debtFacilities),
        tax: normalizeTaxConfig(model.taxConfig),
        re: model.openingRetainedEarnings ?? 0,
      }),
    [
      model.workingCapital,
      model.capex,
      model.debtFacilities,
      model.taxConfig,
      model.openingRetainedEarnings,
    ],
  );

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        wc: wcDraft,
        capex: capexDraft,
        debt: debtDraft,
        tax: taxDraft,
        re: openingReDraft,
      }),
    [wcDraft, capexDraft, debtDraft, taxDraft, openingReDraft],
  );

  const isDirty = currentSnapshot !== savedSnapshot;

  const handleResetSchedules = () => {
    setWcDraft(normalizeWorkingCapital(model.workingCapital));
    setCapexDraft(normalizeCapex(model.capex));
    setDebtDraft(normalizeDebtFacilities(model.debtFacilities));
    setTaxDraft(normalizeTaxConfig(model.taxConfig));
    setOpeningReDraft(model.openingRetainedEarnings ?? 0);
  };

  const handleSaveSchedules = async () => {
    setSavingSchedules(true);
    try {
      await onSaveModel({
        ...model,
        workingCapital: wcDraft,
        capex: capexDraft,
        debtFacilities: debtDraft,
        taxConfig: taxDraft,
        openingRetainedEarnings: openingReDraft,
      });
    } finally {
      setSavingSchedules(false);
    }
  };

  // Growth CapEx CRUD handlers
  const handleAddGrowthCapex = () => {
    const idx = capexDraft.growthCapexEvents.length + 1;
    setCapexDraft((prev) => ({
      ...prev,
      growthCapexEvents: [
        ...prev.growthCapexEvents,
        {
          id: `capex-${idx}-${Date.now().toString(36).slice(-3)}`,
          name: `Expansion CapEx ${idx}`,
          month: 12,
          amount: cur === 'IDR' ? 1_000_000_000 : 250_000,
          usefulLifeMonths: prev.defaultUsefulLifeMonths,
        },
      ],
    }));
  };

  const handleUpdateGrowthCapex = useCallback(
    (eventId: string, patch: Partial<GrowthCapexEvent>) => {
      setCapexDraft((prev) => ({
        ...prev,
        growthCapexEvents: prev.growthCapexEvents.map((ev) =>
          ev.id === eventId ? { ...ev, ...patch } : ev,
        ),
      }));
    },
    [],
  );

  const handleDeleteGrowthCapex = useCallback((eventId: string) => {
    setCapexDraft((prev) => ({
      ...prev,
      growthCapexEvents: prev.growthCapexEvents.filter((ev) => ev.id !== eventId),
    }));
  }, []);

  // Debt Facilities CRUD handlers
  const handleAddDebtFacility = () => {
    const idx = debtDraft.length + 1;
    setDebtDraft((prev) => [
      ...prev,
      {
        id: `debt-${idx}-${Date.now().toString(36).slice(-3)}`,
        name: `Term Facility ${idx}`,
        type: 'term_loan',
        openingBalance: 0,
        drawMonth: 1,
        principalAmount: cur === 'IDR' ? 2_500_000_000 : 500_000,
        annualInterestRatePct: 10,
        termMonths: 48,
        gracePeriodMonths: 0,
        amortizationType: 'straight_line',
        revolverLimit: 0,
        minimumCashBuffer: 0,
      },
    ]);
  };

  const handleUpdateDebtFacility = useCallback(
    (facilityId: string, patch: Partial<DebtFacilityDraft>) => {
      setDebtDraft((prev) =>
        prev.map((fac) => (fac.id === facilityId ? { ...fac, ...patch } : fac)),
      );
    },
    [],
  );

  const handleDeleteDebtFacility = useCallback((facilityId: string) => {
    setDebtDraft((prev) => prev.filter((fac) => fac.id !== facilityId));
  }, []);

  const aggregatedRows = useMemo(
    () => aggregateThreeStatementRows(projection.monthlyRows, granularity),
    [projection.monthlyRows, granularity],
  );

  const monthCount = projection.monthlyRows.length;
  const quarterCount = Math.ceil(monthCount / 3);
  const yearCount = Math.ceil(monthCount / 12);

  // KPI status tones
  const bsTone: BadgeTone = m.isBalanced ? 'emerald' : 'crimson';
  const dscrTone: BadgeTone =
    m.dscr === null ? 'neutral' : m.dscr >= 1.25 ? 'emerald' : m.dscr >= 1.0 ? 'amber' : 'crimson';
  const intCovTone: BadgeTone =
    m.interestCoverage === null
      ? 'neutral'
      : m.interestCoverage >= 2.0
        ? 'emerald'
        : m.interestCoverage >= 1.0
          ? 'amber'
          : 'crimson';
  const netDebtTone: BadgeTone =
    m.netDebtToEbitda === null
      ? 'neutral'
      : m.netDebtToEbitda <= 2.5
        ? 'emerald'
        : m.netDebtToEbitda <= 4.5
          ? 'amber'
          : 'crimson';
  const liquidityTone: BadgeTone =
    m.currentRatio === null
      ? 'neutral'
      : m.currentRatio >= 1.5
        ? 'emerald'
        : m.currentRatio >= 1.0
          ? 'amber'
          : 'crimson';
  const roicTone: BadgeTone =
    m.roicPct === null
      ? 'neutral'
      : m.roicPct >= model.financials.waccPct
        ? 'emerald'
        : m.roicPct > 0
          ? 'amber'
          : 'crimson';

  // Table 1: Full Income Statement columns
  const incomeColumns = useMemo<DataTableColumn<AggregatedThreeStatementRow>[]>(
    () => [
      {
        id: 'label',
        header: 'Period',
        sortable: true,
        sortValue: (r) => r.periodIndex,
        searchValue: (r) => r.label,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => r.label,
      },
      {
        id: 'revenue',
        header: 'Revenue',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.revenue,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-medium`,
        render: (r) => formatMoney(r.revenue, cur),
      },
      {
        id: 'cogs',
        header: 'COGS',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.cogs,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.cogs, cur),
      },
      {
        id: 'grossProfit',
        header: 'Gross Profit',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.grossProfit,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.grossProfit, cur),
      },
      {
        id: 'ebitda',
        header: 'EBITDA',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.ebitda,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-medium`,
        render: (r) => (
          <span style={{ color: r.ebitda < 0 ? 'var(--crimson)' : 'var(--accent)' }}>
            {formatMoney(r.ebitda, cur)}
          </span>
        ),
      },
      {
        id: 'depreciation',
        header: 'D&A',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.depreciation,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.depreciation, cur),
      },
      {
        id: 'ebit',
        header: 'EBIT',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.ebit,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.ebit, cur),
      },
      {
        id: 'interestExpense',
        header: 'Interest',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.interestExpense,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.interestExpense, cur),
      },
      {
        id: 'ebt',
        header: 'EBT',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.ebt,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.ebt, cur),
      },
      {
        id: 'nolUtilized',
        header: 'NOL Utilized',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.nolUtilized,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.nolUtilized, cur),
      },
      {
        id: 'currentTax',
        header: 'Current Tax',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.currentTax,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.currentTax, cur),
      },
      {
        id: 'netIncome',
        header: 'Net Income',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.netIncome,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => (
          <span style={{ color: r.netIncome < 0 ? 'var(--crimson)' : 'var(--accent)' }}>
            {formatMoney(r.netIncome, cur)}
          </span>
        ),
      },
    ],
    [cur],
  );

  // Table 2: Full Balance Sheet columns
  const balanceSheetColumns = useMemo<DataTableColumn<AggregatedThreeStatementRow>[]>(
    () => [
      {
        id: 'label',
        header: 'Period',
        sortable: true,
        sortValue: (r) => r.periodIndex,
        searchValue: (r) => r.label,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => r.label,
      },
      {
        id: 'cash',
        header: 'Cash',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.cash,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.cash, cur),
      },
      {
        id: 'accountsReceivable',
        header: 'AR',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.accountsReceivable,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.accountsReceivable, cur),
      },
      {
        id: 'inventory',
        header: 'Inventory',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.inventory,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.inventory, cur),
      },
      {
        id: 'deferredTaxAsset',
        header: 'DTA',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.deferredTaxAsset,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.deferredTaxAsset, cur),
      },
      {
        id: 'netPpe',
        header: 'Net PP&E',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.netPpe,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.netPpe, cur),
      },
      {
        id: 'totalAssets',
        header: 'Total Assets',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.totalAssets,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => formatMoney(r.totalAssets, cur),
      },
      {
        id: 'accountsPayable',
        header: 'AP',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.accountsPayable,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.accountsPayable, cur),
      },
      {
        id: 'deferredRevenue',
        header: 'Deferred Rev',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.deferredRevenue,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.deferredRevenue, cur),
      },
      {
        id: 'totalDebt',
        header: 'Total Debt',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.totalDebt,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.totalDebt, cur),
      },
      {
        id: 'totalLiabilities',
        header: 'Total Liab',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.totalLiabilities,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-medium`,
        render: (r) => formatMoney(r.totalLiabilities, cur),
      },
      {
        id: 'paidInCapital',
        header: 'Paid-In Cap',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.paidInCapital,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.paidInCapital, cur),
      },
      {
        id: 'retainedEarnings',
        header: 'Retained Earn',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.retainedEarnings,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.retainedEarnings, cur),
      },
      {
        id: 'totalEquity',
        header: 'Total Equity',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.totalEquity,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => formatMoney(r.totalEquity, cur),
      },
      {
        id: 'absBalanceCheck',
        header: 'Check |A-(L+E)|',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.absBalanceCheck,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded"
            style={badgeStyle(r.absBalanceCheck < 0.01 ? 'emerald' : 'crimson')}
          >
            {formatMoney(r.absBalanceCheck, cur)}
          </span>
        ),
      },
    ],
    [cur],
  );

  // Table 3: Indirect Cash Flow & Credit Flow columns
  const cashFlowColumns = useMemo<DataTableColumn<AggregatedThreeStatementRow>[]>(
    () => [
      {
        id: 'label',
        header: 'Period',
        sortable: true,
        sortValue: (r) => r.periodIndex,
        searchValue: (r) => r.label,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => r.label,
      },
      {
        id: 'operatingCashFlow',
        header: 'CFO',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.operatingCashFlow,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-medium`,
        render: (r) => (
          <span style={{ color: r.operatingCashFlow < 0 ? 'var(--crimson)' : 'var(--accent)' }}>
            {formatMoney(r.operatingCashFlow, cur)}
          </span>
        ),
      },
      {
        id: 'capex',
        header: 'CapEx',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.capex,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.capex, cur),
      },
      {
        id: 'investingCashFlow',
        header: 'CFI',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.investingCashFlow,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.investingCashFlow, cur),
      },
      {
        id: 'debtDraw',
        header: 'Debt Draw',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.debtDraw,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.debtDraw, cur),
      },
      {
        id: 'debtPrincipalRepayment',
        header: 'Debt Repay',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.debtPrincipalRepayment,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.debtPrincipalRepayment, cur),
      },
      {
        id: 'financingCashFlow',
        header: 'CFF',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.financingCashFlow,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.financingCashFlow, cur),
      },
      {
        id: 'netCashFlow',
        header: 'Net Cash Flow',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.netCashFlow,
        headerClassName: STMT_TH_CLASS,
        cellClassName: `${STMT_TD_CLASS} font-semibold`,
        render: (r) => (
          <span style={{ color: r.netCashFlow < 0 ? 'var(--crimson)' : 'var(--accent)' }}>
            {formatMoney(r.netCashFlow, cur)}
          </span>
        ),
      },
      {
        id: 'fcff',
        header: 'FCFF',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.fcff,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.fcff, cur),
      },
      {
        id: 'fcfe',
        header: 'FCFE',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.fcfe,
        headerClassName: STMT_TH_CLASS,
        cellClassName: STMT_TD_CLASS,
        render: (r) => formatMoney(r.fcfe, cur),
      },
    ],
    [cur],
  );

  return (
    <div className="space-y-4">
      {/* 1. Top 8 Credit & Corporate KPI Cards (2 rows x 4 cols on lg) */}
      <section
        aria-label="Corporate and Credit KPIs"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {/* KPI 1: Balance Sheet Check */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Balance Sheet Check
            </span>
            <span
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(bsTone)}
            >
              {m.isBalanced ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              <span>
                {m.isBalanced ? 'OK' : 'ERR'} • {formatMoney(m.maxBalanceSheetVariance, cur)}
              </span>
            </span>
          </div>
          <div
            className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight"
            style={{ color: m.isBalanced ? 'var(--accent)' : 'var(--crimson)' }}
          >
            {m.isBalanced ? 'BALANCED' : 'UNBALANCED'}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>M1–M{projection.horizonMonths} Tie-Out</span>
            <span className="uppercase">{scenario}</span>
          </div>
        </div>

        {/* KPI 2: DSCR */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              DSCR (Debt Service)
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(dscrTone)}
            >
              min 1.25x
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatMultiple(m.dscr, 'x', 2)}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>LTM CFADS / Debt Svc</span>
            <span>{m.dscr === null ? 'No Debt Svc' : m.dscr >= 1.25 ? 'Covenant OK' : 'Watch'}</span>
          </div>
        </div>

        {/* KPI 3: Interest Coverage */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Interest Coverage
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(intCovTone)}
            >
              EBIT / Int
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatMultiple(m.interestCoverage, 'x', 2)}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Total Int {formatCompactMoney(m.totalInterestExpense, cur)}</span>
            <span>D&amp;A {formatCompactMoney(m.totalDepreciation, cur)}</span>
          </div>
        </div>

        {/* KPI 4: Net Debt / EBITDA */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Net Debt / EBITDA
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(netDebtTone)}
            >
              Gross {formatMultiple(m.grossDebtToEbitda, 'x', 2)}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatMultiple(m.netDebtToEbitda, 'x', 2)}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Gross Debt {formatCompactMoney(m.endingTotalDebt, cur)}</span>
            <span>Cash {formatCompactMoney(projection.endingCash, cur)}</span>
          </div>
        </div>

        {/* KPI 5: Liquidity (Current / Quick) */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Liquidity (Current / Quick)
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(liquidityTone)}
            >
              M{projection.horizonMonths} End
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatMultiple(m.currentRatio, 'x', 2)} / {formatMultiple(m.quickRatio, 'x', 2)}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Current Assets / Liab</span>
            <span>{m.currentRatio === null ? 'No ST Liab' : 'Covered'}</span>
          </div>
        </div>

        {/* KPI 6: Cash Conversion Cycle */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Cash Conversion Cycle
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle('neutral')}
            >
              DSO + DIO - DPO
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {m.cashConversionCycleDays} days
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>
              DSO {model.workingCapital?.dsoDays ?? 0}d • DIO {model.workingCapital?.dioDays ?? 0}d
            </span>
            <span>DPO {model.workingCapital?.dpoDays ?? 0}d</span>
          </div>
        </div>

        {/* KPI 7: ROIC / ROE */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              ROIC / ROE
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(roicTone)}
            >
              WACC {formatPct(model.financials.waccPct, 1)}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatPct(m.roicPct, 1)} / {formatPct(m.roePct, 1)}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>FCFF {formatCompactMoney(m.totalFcff, cur)}</span>
            <span>FCFE {formatCompactMoney(m.totalFcfe, cur)}</span>
          </div>
        </div>

        {/* KPI 8: Ending NOL & DTA */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Ending NOL &amp; DTA
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(m.endingDta > 0 ? 'emerald' : 'neutral')}
            >
              DTA {formatCompactMoney(m.endingDta, cur)}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            NOL {formatCompactMoney(m.endingNolBalance, cur)}
          </div>
          <div
            className="text-[11px] mt-1.5 flex items-center justify-between gap-2 font-mono-num"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>End PP&amp;E {formatCompactMoney(m.endingNetPpe, cur)}</span>
            <span>CapEx {formatCompactMoney(m.totalCapex, cur)}</span>
          </div>
        </div>
      </section>

      {/* 2. Granularity Pill Switcher Bar */}
      <div className="editorial-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-semibold">Statement &amp; Chart Aggregation</span>
          <span className="text-xs ml-2" style={{ color: 'var(--text-muted)' }}>
            Balance Sheet items use period-end stocks; Income &amp; Cash Flow items use period sums.
          </span>
        </div>
        <div
          role="group"
          aria-label="3-Statement Granularity"
          className="inline-flex rounded-md p-0.5 border text-xs"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
        >
          {(
            [
              ['monthly', `Monthly (${monthCount})`],
              ['quarterly', `Quarterly (${quarterCount})`],
              ['annual', `Annual (${yearCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setGranularity(key)}
              className="px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: granularity === key ? 'var(--accent)' : 'transparent',
                color: granularity === key ? 'var(--accent-contrast)' : 'var(--text-muted)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Two Recharts Charts (2-col grid on xl) */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Chart 1: Balance Sheet Composition */}
        <div className="editorial-card p-4">
          <div className="flex items-start justify-between gap-2 min-h-[40px] mb-3">
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                Balance Sheet Composition
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Period-end Total Assets, Total Liabilities, and Total Equity ({scenario.toUpperCase()})
              </p>
            </div>
            <span
              className="font-mono-num text-xs whitespace-nowrap shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {aggregatedRows.length} Periods
            </span>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={aggregatedRows}
                margin={{ top: 12, right: 14, left: 6, bottom: 4 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  interval={
                    granularity === 'monthly'
                      ? Math.max(0, Math.floor(aggregatedRows.length / 8) - 1)
                      : 0
                  }
                />
                <YAxis
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  tickFormatter={(v: number) => formatCompactMoney(v, cur)}
                  width={72}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  formatter={(value: number, name: string) => [formatMoney(value, cur), name]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="var(--border-strong)" />
                <Bar
                  dataKey="totalAssets"
                  name="Total Assets"
                  fill="#0F5132"
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="totalLiabilities"
                  name="Total Liabilities"
                  fill="#B45309"
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="totalEquity"
                  name="Total Equity"
                  fill="#34D399"
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Indirect Cash Flow */}
        <div className="editorial-card p-4">
          <div className="flex items-start justify-between gap-2 min-h-[40px] mb-3">
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                Indirect Cash Flow Bridge
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Operating (CFO), Investing (CFI), and Financing (CFF) cash flows by period
              </p>
            </div>
            <span
              className="font-mono-num text-xs whitespace-nowrap shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              FCFF {formatCompactMoney(m.totalFcff, cur)}
            </span>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={aggregatedRows}
                margin={{ top: 12, right: 14, left: 6, bottom: 4 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  interval={
                    granularity === 'monthly'
                      ? Math.max(0, Math.floor(aggregatedRows.length / 8) - 1)
                      : 0
                  }
                />
                <YAxis
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  tickFormatter={(v: number) => formatCompactMoney(v, cur)}
                  width={72}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  formatter={(value: number, name: string) => [formatMoney(value, cur), name]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="var(--border-strong)" />
                <Bar
                  dataKey="operatingCashFlow"
                  name="CFO Operating"
                  fill="#0F5132"
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="investingCashFlow"
                  name="CFI Investing"
                  fill="#B91C1C"
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="financingCashFlow"
                  name="CFF Financing"
                  fill="#B45309"
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* 4. Three Advanced DataTables */}
      <DataTable
        rows={aggregatedRows}
        columns={incomeColumns}
        getRowId={(r) => r.label}
        title="Full Income Statement (P&L to Corporate Net Income)"
        subtitle={`Revenue, EBITDA, D&A, EBIT, Interest, EBT, NOL utilization, and statutory tax (${granularity})`}
        compact={true}
        searchable
        searchPlaceholder="Search period (e.g. M12, Q2, Y1)..."
        filterGroups={INCOME_FILTER_GROUPS}
        pageSizeOptions={STMT_PAGE_SIZE_OPTIONS}
        defaultPageSize={12}
        exportCsvFilename={`${model.metadata.id}-income-statement-${granularity}.csv`}
      />

      <DataTable
        rows={aggregatedRows}
        columns={balanceSheetColumns}
        getRowId={(r) => r.label}
        title="Full Balance Sheet (Assets = Liabilities + Equity)"
        subtitle={`Period-end Cash, AR, Inventory, DTA, Net PP&E, Debt, Deferred Revenue, Paid-In Capital & Retained Earnings (${granularity})`}
        compact={true}
        searchable
        searchPlaceholder="Search period (e.g. M12, Q2, Y1)..."
        filterGroups={BS_FILTER_GROUPS}
        pageSizeOptions={STMT_PAGE_SIZE_OPTIONS}
        defaultPageSize={12}
        exportCsvFilename={`${model.metadata.id}-balance-sheet-${granularity}.csv`}
      />

      <DataTable
        rows={aggregatedRows}
        columns={cashFlowColumns}
        getRowId={(r) => r.label}
        title="Indirect Cash Flow & Credit Flow (FCFF / FCFE)"
        subtitle={`CFO, CapEx, CFI, Debt Draw/Repayment, CFF, Net Cash Flow, and Free Cash Flows (${granularity})`}
        compact={true}
        searchable
        searchPlaceholder="Search period (e.g. M12, Q2, Y1)..."
        filterGroups={CF_FILTER_GROUPS}
        pageSizeOptions={STMT_PAGE_SIZE_OPTIONS}
        defaultPageSize={12}
        exportCsvFilename={`${model.metadata.id}-cash-flow-${granularity}.csv`}
      />

      {/* 5. Four Interactive Schedule Editors + Save Toolbar */}
      <section className="editorial-card p-4 space-y-4">
        <div
          className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-serif-editorial text-xl leading-tight">
                3-Statement Schedule Editors
              </h2>
              {isDirty && (
                <span
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider"
                  style={badgeStyle('amber')}
                >
                  Unsaved Changes
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Configure Working Capital (DSO/DIO/DPO), CapEx &amp; PP&amp;E, Debt Facilities, and Tax / NOL rules
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetSchedules}
              disabled={!isDirty || savingSchedules}
              className="editorial-btn h-8 text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={handleSaveSchedules}
              disabled={savingSchedules}
              className="editorial-btn editorial-btn-primary h-8 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {savingSchedules ? 'Saving...' : 'Save 3-Statement Schedules to YAML'}
              </span>
            </button>
          </div>
        </div>

        {/* Editor 1 & Editor 4 side-by-side on lg */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Editor 1: Working Capital Editor */}
          <div
            className="p-3.5 rounded-lg border space-y-3"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Working Capital Schedule</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  30-day convention • CCC = {(wcDraft.dsoDays + wcDraft.dioDays - wcDraft.dpoDays).toFixed(0)} days
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  DSO Days
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={wcDraft.dsoDays}
                  onChange={(e) =>
                    setWcDraft((p) => ({ ...p, dsoDays: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  DIO Days
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={wcDraft.dioDays}
                  onChange={(e) =>
                    setWcDraft((p) => ({ ...p, dioDays: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  DPO Days
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={wcDraft.dpoDays}
                  onChange={(e) =>
                    setWcDraft((p) => ({ ...p, dpoDays: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Opening AR ({cur})
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={wcDraft.openingAr ?? 0}
                  onChange={(e) =>
                    setWcDraft((p) => ({ ...p, openingAr: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Opening Inventory ({cur})
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={wcDraft.openingInventory ?? 0}
                  onChange={(e) =>
                    setWcDraft((p) => ({
                      ...p,
                      openingInventory: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Opening AP ({cur})
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={wcDraft.openingAp ?? 0}
                  onChange={(e) =>
                    setWcDraft((p) => ({ ...p, openingAp: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
            </div>
          </div>

          {/* Editor 4: Tax & NOL Carryforward Editor */}
          <div
            className="p-3.5 rounded-lg border space-y-3"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Tax, NOL Carryforward &amp; Equity Opening</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  FIFO NOL vintages, DTA recognition, and t=0 opening retained earnings
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={taxDraft.recognizeDta}
                  onChange={(e) =>
                    setTaxDraft((p) => ({ ...p, recognizeDta: e.target.checked }))
                  }
                  className="cursor-pointer"
                />
                <span className="font-medium">Recognize DTA</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Tax Regime
                </span>
                <EditorialSelect
                  ariaLabel="Tax Regime"
                  value={taxDraft.regime}
                  options={TAX_REGIME_OPTIONS}
                  onChange={(nextRegime) =>
                    setTaxDraft((p) => ({
                      ...p,
                      regime: nextRegime,
                      nolUtilizationCapPct:
                        nextRegime === 'us_tcja'
                          ? 80
                          : nextRegime === 'indonesia_psak46'
                            ? 100
                            : p.nolUtilizationCapPct,
                      nolExpiryMonths:
                        nextRegime === 'indonesia_psak46'
                          ? 60
                          : nextRegime === 'us_tcja'
                            ? null
                            : p.nolExpiryMonths,
                    }))
                  }
                  size="sm"
                  className="w-full"
                  menuWidth={200}
                />
              </div>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Opening NOL ({cur})
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={taxDraft.openingNolBalance}
                  onChange={(e) =>
                    setTaxDraft((p) => ({
                      ...p,
                      openingNolBalance: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Utilization Cap %
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={taxDraft.nolUtilizationCapPct}
                  onChange={(e) =>
                    setTaxDraft((p) => ({
                      ...p,
                      nolUtilizationCapPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Expiry Months
                </span>
                <input
                  type="number"
                  step="1"
                  min={1}
                  placeholder="Indefinite"
                  value={taxDraft.nolExpiryMonths ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    setTaxDraft((p) => ({
                      ...p,
                      nolExpiryMonths: raw === '' ? null : Math.max(1, Math.round(Number(raw) || 1)),
                    }));
                  }}
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Cash Interest Rate %
                </span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={taxDraft.cashInterestRatePct}
                  onChange={(e) =>
                    setTaxDraft((p) => ({
                      ...p,
                      cashInterestRatePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Opening Ret. Earn ({cur})
                </span>
                <input
                  type="number"
                  step="any"
                  value={openingReDraft}
                  onChange={(e) => setOpeningReDraft(Number(e.target.value) || 0)}
                  className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Editor 2: CapEx & PP&E Editor */}
        <div
          className="p-3.5 rounded-lg border space-y-3"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">CapEx &amp; Fixed Asset PP&amp;E Schedule</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Opening PP&amp;E depreciation, maintenance CapEx, and discrete growth CapEx tranches
              </p>
            </div>
            <button type="button" onClick={handleAddGrowthCapex} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Growth CapEx Event</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Opening Net PP&amp;E ({cur})
              </span>
              <input
                type="number"
                step="any"
                min={0}
                value={capexDraft.openingNetPpe}
                onChange={(e) =>
                  setCapexDraft((p) => ({
                    ...p,
                    openingNetPpe: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="editorial-input font-mono-num w-full h-7 text-right text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Remaining Life (mo)
              </span>
              <input
                type="number"
                step="1"
                min={1}
                value={capexDraft.openingPpeRemainingMonths}
                onChange={(e) =>
                  setCapexDraft((p) => ({
                    ...p,
                    openingPpeRemainingMonths: Math.max(1, Math.round(Number(e.target.value) || 1)),
                  }))
                }
                className="editorial-input font-mono-num w-full h-7 text-right text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Maint CapEx (% Rev)
              </span>
              <input
                type="number"
                step="any"
                min={0}
                max={100}
                value={capexDraft.maintenanceCapexPctOfRevenue}
                onChange={(e) =>
                  setCapexDraft((p) => ({
                    ...p,
                    maintenanceCapexPctOfRevenue: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="editorial-input font-mono-num w-full h-7 text-right text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Fixed Maint / Mo ({cur})
              </span>
              <input
                type="number"
                step="any"
                min={0}
                value={capexDraft.fixedMonthlyMaintenanceCapex}
                onChange={(e) =>
                  setCapexDraft((p) => ({
                    ...p,
                    fixedMonthlyMaintenanceCapex: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="editorial-input font-mono-num w-full h-7 text-right text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Default Asset Life (mo)
              </span>
              <input
                type="number"
                step="1"
                min={1}
                value={capexDraft.defaultUsefulLifeMonths}
                onChange={(e) =>
                  setCapexDraft((p) => ({
                    ...p,
                    defaultUsefulLifeMonths: Math.max(1, Math.round(Number(e.target.value) || 1)),
                  }))
                }
                className="editorial-input font-mono-num w-full h-7 text-right text-xs"
              />
            </label>
            <div className="space-y-1 text-xs">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Depreciation Method
              </span>
              <EditorialSelect
                ariaLabel="Depreciation Method"
                value={capexDraft.depreciationMethod}
                options={DEPRECIATION_METHOD_OPTIONS}
                onChange={(depreciationMethod) =>
                  setCapexDraft((p) => ({ ...p, depreciationMethod }))
                }
                size="sm"
                className="w-full"
                menuWidth={190}
              />
            </div>
          </div>

          {/* Growth CapEx Events table */}
          <div className="overflow-x-auto rounded border" style={{ borderColor: 'var(--border)' }}>
            <table className="editorial-table editorial-table-compact">
              <thead>
                <tr>
                  <th>Growth CapEx Event Name</th>
                  <th className="text-right">Month</th>
                  <th className="text-right">Amount ({cur})</th>
                  <th className="text-right">Useful Life (mo)</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {capexDraft.growthCapexEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-xs py-3" style={{ color: 'var(--text-muted)' }}>
                      No discrete growth CapEx events. Click &ldquo;Add Growth CapEx Event&rdquo; to schedule facility or equipment purchases.
                    </td>
                  </tr>
                ) : (
                  capexDraft.growthCapexEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <input
                          type="text"
                          value={ev.name}
                          onChange={(e) => handleUpdateGrowthCapex(ev.id, { name: e.target.value })}
                          className="editorial-input h-7 w-full min-w-[180px] text-xs"
                        />
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="1"
                          min={1}
                          value={ev.month}
                          onChange={(e) =>
                            handleUpdateGrowthCapex(ev.id, {
                              month: Math.max(1, Math.round(Number(e.target.value) || 1)),
                            })
                          }
                          className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
                        />
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={ev.amount}
                          onChange={(e) =>
                            handleUpdateGrowthCapex(ev.id, {
                              amount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="editorial-input font-mono-num h-7 w-36 text-right text-xs"
                        />
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="1"
                          min={1}
                          value={ev.usefulLifeMonths}
                          onChange={(e) =>
                            handleUpdateGrowthCapex(ev.id, {
                              usefulLifeMonths: Math.max(1, Math.round(Number(e.target.value) || 1)),
                            })
                          }
                          className="editorial-input font-mono-num h-7 w-24 text-right text-xs"
                        />
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteGrowthCapex(ev.id)}
                          className="editorial-btn h-7 px-2 text-xs"
                          style={{ color: 'var(--crimson)' }}
                          title="Delete growth CapEx event"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Editor 3: Debt Facilities Editor */}
        <div
          className="p-3.5 rounded-lg border space-y-3"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Debt Facilities Schedule</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Term Loans (straight-line / annuity + grace period), Bullet maturities, and non-circular Cash-Sweep Revolvers
              </p>
            </div>
            <button type="button" onClick={handleAddDebtFacility} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Debt Facility</span>
            </button>
          </div>

          {debtDraft.length === 0 ? (
            <div
              className="text-center text-xs py-4 rounded border"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
            >
              No debt facilities configured (debt-free balance sheet). Click &ldquo;Add Debt Facility&rdquo; to model term loans, bullets, or credit revolvers.
            </div>
          ) : (
            <div className="space-y-2.5">
              {debtDraft.map((fac) => (
                <div
                  key={fac.id}
                  className="p-3 rounded-lg border space-y-2.5"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                      <input
                        type="text"
                        aria-label="Facility Name"
                        value={fac.name}
                        onChange={(e) => handleUpdateDebtFacility(fac.id, { name: e.target.value })}
                        className="editorial-input h-7 w-56 text-xs font-medium"
                      />
                      <EditorialSelect
                        ariaLabel={`Facility type for ${fac.name}`}
                        value={fac.type}
                        options={DEBT_TYPE_OPTIONS}
                        onChange={(type) => handleUpdateDebtFacility(fac.id, { type })}
                        size="sm"
                        className="w-36"
                        menuWidth={170}
                      />
                      {fac.type === 'term_loan' && (
                        <EditorialSelect
                          ariaLabel={`Amortization for ${fac.name}`}
                          value={fac.amortizationType}
                          options={DEBT_AMORTIZATION_OPTIONS}
                          onChange={(amortizationType) =>
                            handleUpdateDebtFacility(fac.id, { amortizationType })
                          }
                          size="sm"
                          className="w-36"
                          menuWidth={170}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDebtFacility(fac.id)}
                      className="editorial-btn h-7 px-2 text-xs"
                      style={{ color: 'var(--crimson)' }}
                      title="Delete facility"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Opening Bal ({cur})
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={fac.openingBalance}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            openingBalance: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Draw Month
                      </span>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        value={fac.drawMonth}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            drawMonth: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Principal ({cur})
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={fac.principalAmount}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            principalAmount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Annual Rate %
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        max={100}
                        value={fac.annualInterestRatePct}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            annualInterestRatePct: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Term (mo)
                      </span>
                      <input
                        type="number"
                        step="1"
                        min={1}
                        value={fac.termMonths}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            termMonths: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Grace (mo)
                      </span>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        value={fac.gracePeriodMonths}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            gracePeriodMonths: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Revolver Limit
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={fac.revolverLimit}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            revolverLimit: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                        Min Cash Buffer
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={fac.minimumCashBuffer}
                        onChange={(e) =>
                          handleUpdateDebtFacility(fac.id, {
                            minimumCashBuffer: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="editorial-input font-mono-num w-full h-7 text-right text-xs"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
