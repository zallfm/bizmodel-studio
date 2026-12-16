/**
 * P&L, Cash Flow, Deferred Revenue, Cohort Heatmap, Headcount Triggers & Actuals Variance Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import type {
  ActualsVarianceReport,
  ActualsVarianceRow,
  BusinessModel,
  CapTableRoundSnapshot,
  CapTableWaterfallResult,
  CohortRetentionRow,
  Department,
  FundraisingInstrument,
  FundraisingRound,
  HeadcountRole,
  MonthlyFinancialRow,
  ProjectionResult,
  ScenarioName,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import { formatCompactMoney, formatMoney, formatPct } from '../../utils/format.js';
import { getCached, setCached } from '../../utils/view-cache.js';
import {
  DataTable,
  type DataTableColumn,
  type DataTableFilterGroup,
} from '../ui/DataTable.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';
import { ThreeStatementPanel } from './ThreeStatementPanel.js';

const DEPARTMENT_OPTIONS: SelectOption<Department>[] = [
  { value: 'R&D', label: 'R&D' },
  { value: 'S&M', label: 'S&M' },
  { value: 'G&A', label: 'G&A' },
  { value: 'COGS', label: 'COGS' },
];

const MILESTONE_TRIGGER_OPTIONS: SelectOption<string>[] = [
  { value: '', label: 'Fixed' },
  { value: 'mrr', label: 'Every +MRR' },
  { value: 'customers', label: 'Every +Customers' },
];

const INSTRUMENT_OPTIONS: SelectOption<'priced' | 'safe_post_money' | 'safe_pre_money'>[] = [
  { value: 'priced', label: 'Priced Equity' },
  { value: 'safe_post_money', label: 'Post-Money SAFE' },
  { value: 'safe_pre_money', label: 'Pre-Money SAFE' },
];

export interface PnlCohortsWorkbenchProps {
  model: BusinessModel;
  projection: ProjectionResult;
  scenario: ScenarioName;
  blendActuals: boolean;
  onToggleBlendActuals: (next: boolean) => void;
  onSaveModel: (nextModel: BusinessModel) => Promise<void>;
  onModelRefreshed: (nextModel: BusinessModel) => void;
}

type PeriodGranularity = 'monthly' | 'quarterly' | 'annual';
type PnlSubTab = 'pnl-cohorts' | 'three-statement';

const PNL_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [6, 12, 24, 36, 'all'];
const COHORT_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [6, 12, 24, 36, 'all'];
const HEADCOUNT_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [5, 10, 25, 'all'];
const CAP_TABLE_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [5, 10, 'all'];
const VARIANCE_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [6, 12, 'all'];

const PNL_TH_CLASS =
  '!text-[9.5px] !tracking-normal [&_.editorial-th-sort-btn]:!px-0.5 2xl:[&_.editorial-th-sort-btn]:!px-1.5 [&_.editorial-th-sort-btn]:!py-1.5 [&_.editorial-th-sort-btn]:!gap-0.5 [&_.editorial-th-sort-btn_svg]:!w-2.5 [&_.editorial-th-sort-btn_svg]:!h-2.5';
const PNL_TD_CLASS =
  '!px-0.5 2xl:!px-1.5 !py-1.5 !text-[10px] 2xl:!text-xs whitespace-nowrap font-mono-num';

const PNL_FILTER_GROUPS: readonly DataTableFilterGroup<AggregatedPnlRow>[] = [
  {
    id: 'ebitdaHealth',
    label: 'EBITDA Health',
    kind: 'pills',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All' },
      { value: 'positive', label: 'EBITDA ≥ 0' },
      { value: 'negative', label: 'EBITDA < 0' },
    ],
    predicate: (row, selected) => {
      if (selected === 'positive') return row.ebitda >= 0;
      if (selected === 'negative') return row.ebitda < 0;
      return true;
    },
  },
];

const HEADCOUNT_FILTER_GROUPS: readonly DataTableFilterGroup<HeadcountRole>[] = [
  {
    id: 'department',
    label: 'Department',
    kind: 'select',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All Departments' },
      { value: 'R&D', label: 'R&D' },
      { value: 'S&M', label: 'S&M' },
      { value: 'G&A', label: 'G&A' },
      { value: 'COGS', label: 'COGS' },
    ],
    predicate: (role, selected) => (selected === 'all' ? true : role.department === selected),
  },
];

const CAP_TABLE_FILTER_GROUPS: readonly DataTableFilterGroup<CapTableRoundSnapshot>[] = [
  {
    id: 'instrument',
    label: 'Instrument',
    kind: 'select',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All Instruments' },
      { value: 'founding', label: 'Founding' },
      { value: 'priced', label: 'Priced Equity' },
      { value: 'safe_post_money', label: 'Post-Money SAFE' },
      { value: 'safe_pre_money', label: 'Pre-Money SAFE' },
    ],
    predicate: (snap, selected) => (selected === 'all' ? true : snap.instrument === selected),
  },
];

const VARIANCE_FILTER_GROUPS: readonly DataTableFilterGroup<ActualsVarianceRow>[] = [
  {
    id: 'variance',
    label: 'Variance',
    kind: 'pills',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All' },
      { value: 'favorable', label: 'Favorable' },
      { value: 'unfavorable', label: 'Unfavorable' },
    ],
    predicate: (row, selected) => {
      if (selected === 'favorable') return row.mrr.favorable;
      if (selected === 'unfavorable') return !row.mrr.favorable;
      return true;
    },
  },
];

interface AggregatedPnlRow {
  periodIndex: number;
  label: string;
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
  headcount: number;
  ebitda: number;
  operatingCashFlow: number;
  fundraisingInflow: number;
  endingCash: number;
}

function aggregateRows(rows: readonly MonthlyFinancialRow[], granularity: PeriodGranularity): AggregatedPnlRow[] {
  if (granularity === 'monthly') {
    return rows.map((r) => ({
      periodIndex: r.month,
      label: `M${r.month}`,
      customers: r.customers,
      newCustomers: r.newCustomers,
      churnedCustomers: r.churnedCustomers,
      mrr: r.mrr,
      arr: r.arr,
      revenue: r.revenue,
      cashCollected: r.cashCollected,
      deferredRevenueDelta: r.deferredRevenueDelta,
      endingDeferredRevenue: r.endingDeferredRevenue,
      cogs: r.cogs,
      grossProfit: r.grossProfit,
      grossMarginPct: r.grossMarginPct,
      rdOpex: r.rdOpex,
      smOpex: r.smOpex,
      gaOpex: r.gaOpex,
      totalOpex: r.totalOpex,
      payrollCost: r.payrollCost,
      headcount: r.headcount,
      ebitda: r.ebitda,
      operatingCashFlow: r.operatingCashFlow,
      fundraisingInflow: r.fundraisingInflow,
      endingCash: r.endingCash,
    }));
  }

  const chunkSize = granularity === 'quarterly' ? 3 : 12;
  const prefix = granularity === 'quarterly' ? 'Q' : 'Y';
  const result: AggregatedPnlRow[] = [];

  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const last = slice[slice.length - 1];
    if (!last) continue;

    const sum = (fn: (r: MonthlyFinancialRow) => number) =>
      slice.reduce((acc, item) => acc + fn(item), 0);

    const revenue = sum((r) => r.revenue);
    const grossProfit = sum((r) => r.grossProfit);

    result.push({
      periodIndex: Math.floor(i / chunkSize) + 1,
      label: `${prefix}${Math.floor(i / chunkSize) + 1}`,
      customers: last.customers,
      newCustomers: sum((r) => r.newCustomers),
      churnedCustomers: sum((r) => r.churnedCustomers),
      mrr: last.mrr,
      arr: last.arr,
      revenue,
      cashCollected: sum((r) => r.cashCollected),
      deferredRevenueDelta: sum((r) => r.deferredRevenueDelta),
      endingDeferredRevenue: last.endingDeferredRevenue,
      cogs: sum((r) => r.cogs),
      grossProfit,
      grossMarginPct: revenue > 0 ? (grossProfit / revenue) * 100 : 0,
      rdOpex: sum((r) => r.rdOpex),
      smOpex: sum((r) => r.smOpex),
      gaOpex: sum((r) => r.gaOpex),
      totalOpex: sum((r) => r.totalOpex),
      payrollCost: sum((r) => r.payrollCost),
      headcount: last.headcount,
      ebitda: sum((r) => r.ebitda),
      operatingCashFlow: sum((r) => r.operatingCashFlow),
      fundraisingInflow: sum((r) => r.fundraisingInflow),
      endingCash: last.endingCash,
    });
  }
  return result;
}

function retentionCellStyle(pct: number | null) {
  if (pct === null) {
    return { backgroundColor: 'transparent', color: 'var(--text-faint)' };
  }
  if (pct >= 105) {
    return { backgroundColor: 'rgba(15, 81, 50, 0.28)', color: 'var(--accent)' };
  }
  if (pct >= 95) {
    return { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' };
  }
  if (pct >= 80) {
    return { backgroundColor: 'rgba(52, 211, 153, 0.10)', color: 'var(--text-primary)' };
  }
  if (pct >= 60) {
    return { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' };
  }
  return { backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)' };
}

function normalizeRoundInstrument(
  instrument?: FundraisingInstrument,
): 'priced' | 'safe_post_money' | 'safe_pre_money' {
  if (instrument === 'safe' || instrument === 'safe_post_money') return 'safe_post_money';
  if (instrument === 'safe_pre_money') return 'safe_pre_money';
  return 'priced';
}

function instrumentLabel(inst: string): string {
  if (inst === 'founding') return 'Founding';
  if (inst === 'safe_post_money' || inst === 'safe') return 'Post-Money SAFE';
  if (inst === 'safe_pre_money') return 'Pre-Money SAFE';
  return 'Priced Equity';
}

export function PnlCohortsWorkbench({
  model,
  projection,
  scenario,
  blendActuals,
  onToggleBlendActuals,
  onSaveModel,
  onModelRefreshed,
}: PnlCohortsWorkbenchProps) {
  const cur = model.metadata.currency;
  const [subTab, setSubTab] = useState<PnlSubTab>('pnl-cohorts');
  const [granularity, setGranularity] = useState<PeriodGranularity>('quarterly');
  const isBalanced = projection.corporateMetrics.isBalanced;

  const varianceCacheKey = `${model.metadata.id}:${model.metadata.updatedAt}:${scenario}:variance`;
  const capTableCacheKey = `${model.metadata.id}:${model.metadata.updatedAt}:${scenario}:capTable`;

  // Headcount CRUD local draft
  const [rolesDraft, setRolesDraft] = useState<HeadcountRole[]>(model.headcount.roles);
  const [fullyLoadedMult, setFullyLoadedMult] = useState<number>(model.headcount.fullyLoadedMultiplier);
  const [annualRaisePct, setAnnualRaisePct] = useState<number>(model.headcount.annualRaisePct);
  const [hcSaving, setHcSaving] = useState(false);

  // Fundraising & Cap Table CRUD local draft
  const [roundsDraft, setRoundsDraft] = useState<FundraisingRound[]>(model.fundraising);
  const [roundsSaving, setRoundsSaving] = useState(false);
  const [capTable, setCapTable] = useState<CapTableWaterfallResult | null>(
    () => getCached<CapTableWaterfallResult>(capTableCacheKey) ?? null,
  );

  // Actuals CSV state
  const [actualsCsvText, setActualsCsvText] = useState<string>('');
  const [varianceReport, setVarianceReport] = useState<ActualsVarianceReport | null>(() =>
    model.actuals && model.actuals.length > 0
      ? (getCached<ActualsVarianceReport>(varianceCacheKey) ?? null)
      : null,
  );
  const [actualsError, setActualsError] = useState<string | null>(null);
  const [importingActuals, setImportingActuals] = useState(false);

  // Sync local drafts if active model ID or updatedAt changes
  useEffect(() => {
    setRolesDraft(model.headcount.roles);
    setFullyLoadedMult(model.headcount.fullyLoadedMultiplier);
    setAnnualRaisePct(model.headcount.annualRaisePct);
    setRoundsDraft(model.fundraising);
  }, [model.metadata.id, model.metadata.updatedAt]);

  // Auto-load Budget vs. Actuals Variance when model has pre-seeded or saved actuals
  useEffect(() => {
    if (!model.actuals || model.actuals.length === 0) {
      setVarianceReport(null);
      return;
    }
    const cached = getCached<ActualsVarianceReport>(varianceCacheKey);
    if (cached) {
      setVarianceReport(cached);
      return;
    }
    let cancelled = false;
    api
      .getActualsVariance(model.metadata.id, scenario)
      .then((report) => {
        if (!cancelled) {
          setCached(varianceCacheKey, report);
          setVarianceReport(report);
        }
      })
      .catch(() => {
        if (!cancelled) setVarianceReport(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.actuals?.length, scenario, varianceCacheKey]);

  // Auto-load Cap Table Ownership Waterfall
  useEffect(() => {
    const cached = getCached<CapTableWaterfallResult>(capTableCacheKey);
    if (cached) {
      setCapTable(cached);
      return;
    }
    let cancelled = false;
    api
      .getCapTable(model.metadata.id)
      .then((res) => {
        if (!cancelled) {
          setCached(capTableCacheKey, res);
          setCapTable(res);
        }
      })
      .catch(() => {
        if (!cancelled) setCapTable(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, capTableCacheKey]);

  const pnlRows = useMemo(
    () => aggregateRows(projection.monthlyRows, granularity),
    [projection.monthlyRows, granularity],
  );

  const handleAddRole = () => {
    const nextIdx = rolesDraft.length + 1;
    setRolesDraft((prev) => [
      ...prev,
      {
        id: `role-${nextIdx}-${Date.now().toString(36).slice(-3)}`,
        title: 'Account Executive',
        department: 'S&M',
        baseAnnualSalary: 130000,
        startMonth: 1,
        baseCount: 1,
      },
    ]);
  };

  const handleUpdateRole = useCallback((roleId: string, patch: Partial<HeadcountRole>) => {
    setRolesDraft((prev) =>
      prev.map((r) => (r.id === roleId ? { ...r, ...patch } : r)),
    );
  }, []);

  const handleDeleteRole = useCallback((roleId: string) => {
    setRolesDraft((prev) => prev.filter((r) => r.id !== roleId));
  }, []);

  const handleSaveHeadcount = async () => {
    setHcSaving(true);
    try {
      await onSaveModel({
        ...model,
        headcount: {
          fullyLoadedMultiplier: fullyLoadedMult,
          annualRaisePct,
          roles: rolesDraft,
        },
      });
    } finally {
      setHcSaving(false);
    }
  };

  const handleAddRound = () => {
    const nextIdx = roundsDraft.length + 1;
    setRoundsDraft((prev) => [
      ...prev,
      {
        id: `round-${nextIdx}-${Date.now().toString(36).slice(-3)}`,
        name: `Seed Round ${nextIdx}`,
        month: 6,
        amount: 1_500_000,
        preMoneyValuation: 8_000_000,
        instrument: 'safe_post_money',
        valuationCap: 8_000_000,
        discountPct: 20,
      },
    ]);
  };

  const handleUpdateRound = useCallback((roundId: string, patch: Partial<FundraisingRound>) => {
    setRoundsDraft((prev) =>
      prev.map((r) => (r.id === roundId ? { ...r, ...patch } : r)),
    );
  }, []);

  const handleDeleteRound = useCallback((roundId: string) => {
    setRoundsDraft((prev) => prev.filter((r) => r.id !== roundId));
  }, []);

  const handleSaveRounds = async () => {
    setRoundsSaving(true);
    try {
      await onSaveModel({
        ...model,
        fundraising: roundsDraft,
      });
    } finally {
      setRoundsSaving(false);
    }
  };

  const handleLoadSampleActuals = () => {
    const header =
      'month,period,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash';
    const sampleRows = projection.monthlyRows.slice(0, 3).map((r) => {
      const mrr = Math.round(r.mrr * 1.04);
      const revenue = Math.round(r.revenue * 1.03);
      const cogs = Math.round(r.cogs * 0.98);
      const opex = Math.round(r.totalOpex * 1.02);
      const cash = Math.round(r.endingCash + (revenue - r.revenue));
      return `${r.month},M${r.month},${Math.round(r.newCustomers)},${Math.round(r.churnedCustomers)},${Math.round(r.customers)},${mrr},${revenue},${cogs},${opex},${cash}`;
    });
    setActualsCsvText([header, ...sampleRows].join('\n'));
    setActualsError(null);
  };

  const handleImportActuals = async () => {
    if (!actualsCsvText.trim()) {
      setActualsError('Paste or upload an actuals CSV before importing.');
      return;
    }
    setImportingActuals(true);
    setActualsError(null);
    try {
      const report = await api.importActualsCsv(model.metadata.id, actualsCsvText, true, scenario);
      setVarianceReport(report);
      const refreshed = await api.getModel(model.metadata.id);
      setCached(
        `${refreshed.metadata.id}:${refreshed.metadata.updatedAt}:${scenario}:variance`,
        report,
      );
      onModelRefreshed(refreshed);
    } catch (err) {
      setActualsError(err instanceof Error ? err.message : 'Failed to import actuals CSV');
    } finally {
      setImportingActuals(false);
    }
  };

  const pnlColumns = useMemo<DataTableColumn<AggregatedPnlRow>[]>(
    () => [
      {
        id: 'label',
        header: 'Period',
        sortable: true,
        sortValue: (r) => r.periodIndex,
        searchValue: (r) => r.label,
        headerClassName: PNL_TH_CLASS,
        cellClassName: `${PNL_TD_CLASS} font-semibold`,
        render: (r) => r.label,
      },
      {
        id: 'customers',
        header: 'Cust',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.customers,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => Math.round(r.customers),
      },
      {
        id: 'mrr',
        header: 'MRR',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.mrr,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatMoney(r.mrr, cur),
      },
      {
        id: 'arr',
        header: 'ARR',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.arr,
        headerClassName: PNL_TH_CLASS,
        cellClassName: `${PNL_TD_CLASS} font-medium`,
        render: (r) => formatMoney(r.arr, cur),
      },
      {
        id: 'revenue',
        header: 'Rev',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.revenue,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatMoney(r.revenue, cur),
      },
      {
        id: 'cashCollected',
        header: 'Cash In',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.cashCollected,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatMoney(r.cashCollected, cur),
      },
      {
        id: 'deferredRevenueDelta',
        header: 'Def Δ',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.deferredRevenueDelta,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => (
          <span style={{ color: r.deferredRevenueDelta < 0 ? 'var(--amber)' : 'var(--accent)' }}>
            {formatMoney(r.deferredRevenueDelta, cur)}
          </span>
        ),
      },
      {
        id: 'endingDeferredRevenue',
        header: 'Def Rev',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.endingDeferredRevenue,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatMoney(r.endingDeferredRevenue, cur),
      },
      {
        id: 'cogs',
        header: 'COGS',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.cogs,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatMoney(r.cogs, cur),
      },
      {
        id: 'grossMarginPct',
        header: 'GM %',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.grossMarginPct,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatPct(r.grossMarginPct, 1),
      },
      {
        id: 'totalOpex',
        header: 'OpEx',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.totalOpex,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => formatMoney(r.totalOpex, cur),
      },
      {
        id: 'headcount',
        header: 'FTE',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.headcount,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => r.headcount,
      },
      {
        id: 'ebitda',
        header: 'EBITDA',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.ebitda,
        headerClassName: PNL_TH_CLASS,
        cellClassName: `${PNL_TD_CLASS} font-medium`,
        render: (r) => (
          <span style={{ color: r.ebitda < 0 ? 'var(--crimson)' : 'var(--accent)' }}>
            {formatMoney(r.ebitda, cur)}
          </span>
        ),
      },
      {
        id: 'operatingCashFlow',
        header: 'Op CF',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.operatingCashFlow,
        headerClassName: PNL_TH_CLASS,
        cellClassName: PNL_TD_CLASS,
        render: (r) => (
          <span style={{ color: r.operatingCashFlow < 0 ? 'var(--crimson)' : 'var(--accent)' }}>
            {formatMoney(r.operatingCashFlow, cur)}
          </span>
        ),
      },
      {
        id: 'endingCash',
        header: 'End Cash',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.endingCash,
        headerClassName: PNL_TH_CLASS,
        cellClassName: `${PNL_TD_CLASS} font-semibold`,
        render: (r) => (
          <span style={{ color: r.endingCash <= 0 ? 'var(--crimson)' : 'var(--text-primary)' }}>
            {formatMoney(r.endingCash, cur)}
          </span>
        ),
      },
    ],
    [cur],
  );

  const cohortColumns = useMemo<DataTableColumn<CohortRetentionRow>[]>(() => {
    const baseCols: DataTableColumn<CohortRetentionRow>[] = [
      {
        id: 'cohortMonth',
        header: 'Cohort',
        sortable: true,
        sortValue: (c) => c.cohortMonth,
        searchValue: (c) => `M${c.cohortMonth}`,
        cellClassName: 'font-mono-num font-semibold whitespace-nowrap',
        render: (c) => `M${c.cohortMonth}`,
      },
      {
        id: 'initialCustomers',
        header: 'New Cust',
        align: 'right',
        sortable: true,
        sortValue: (c) => c.initialCustomers,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (c) => c.initialCustomers.toFixed(1),
      },
      {
        id: 'initialMrr',
        header: 'Init MRR',
        align: 'right',
        sortable: true,
        sortValue: (c) => c.initialMrr,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (c) => formatMoney(c.initialMrr, cur),
      },
    ];

    const monthCols: DataTableColumn<CohortRetentionRow>[] = Array.from({ length: 13 }, (_, idx) => ({
      id: `M${idx}`,
      header: `M${idx}`,
      align: 'right',
      sortable: idx === 1 || idx === 6 || idx === 12,
      sortValue: (c) => c.retentionPcts[idx],
      headerClassName: 'font-mono-num',
      cellClassName: '!px-1 !py-1 font-mono-num text-xs font-medium whitespace-nowrap',
      render: (c) => {
        const val = c.retentionPcts[idx] ?? null;
        return (
          <span
            className="block rounded px-1.5 py-0.5 text-right"
            style={retentionCellStyle(val)}
          >
            {val !== null ? `${val.toFixed(0)}%` : '—'}
          </span>
        );
      },
    }));

    return [...baseCols, ...monthCols];
  }, [cur]);

  const headcountColumns = useMemo<DataTableColumn<HeadcountRole>[]>(
    () => [
      {
        id: 'title',
        header: 'Role Title',
        sortable: true,
        sortValue: (role) => role.title,
        searchValue: (role) => role.title,
        render: (role) => (
          <input
            type="text"
            value={role.title}
            onChange={(e) => handleUpdateRole(role.id, { title: e.target.value })}
            className="editorial-input h-7 w-40 text-xs"
          />
        ),
      },
      {
        id: 'department',
        header: 'Dept',
        sortable: true,
        sortValue: (role) => role.department,
        searchValue: (role) => role.department,
        render: (role) => (
          <EditorialSelect
            ariaLabel={`Department for ${role.title}`}
            value={role.department}
            options={DEPARTMENT_OPTIONS}
            onChange={(department) => handleUpdateRole(role.id, { department })}
            size="sm"
            className="w-24"
          />
        ),
      },
      {
        id: 'baseAnnualSalary',
        header: `Base Salary (${cur})`,
        align: 'right',
        sortable: true,
        sortValue: (role) => role.baseAnnualSalary,
        render: (role) => (
          <input
            type="number"
            step="any"
            value={role.baseAnnualSalary}
            onChange={(e) =>
              handleUpdateRole(role.id, {
                baseAnnualSalary: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="editorial-input font-mono-num h-7 w-24 text-right text-xs"
          />
        ),
      },
      {
        id: 'startMonth',
        header: 'Start Mo',
        align: 'right',
        sortable: true,
        sortValue: (role) => role.startMonth,
        render: (role) => (
          <input
            type="number"
            step="1"
            value={role.startMonth}
            onChange={(e) =>
              handleUpdateRole(role.id, {
                startMonth: Math.max(1, Math.round(Number(e.target.value) || 1)),
              })
            }
            className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'baseCount',
        header: 'Base FTE',
        align: 'right',
        sortable: true,
        sortValue: (role) => role.baseCount,
        render: (role) => (
          <input
            type="number"
            step="1"
            value={role.baseCount}
            onChange={(e) =>
              handleUpdateRole(role.id, {
                baseCount: Math.max(0, Math.round(Number(e.target.value) || 0)),
              })
            }
            className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'triggerMetric',
        header: 'Milestone Trigger',
        sortable: false,
        searchValue: (role) =>
          role.triggerMetric === 'mrr'
            ? 'Every +MRR mrr'
            : role.triggerMetric === 'customers'
              ? 'Every +Customers customers'
              : 'Fixed',
        render: (role) => (
          <EditorialSelect
            ariaLabel={`Milestone trigger for ${role.title}`}
            value={role.triggerMetric ?? ''}
            options={MILESTONE_TRIGGER_OPTIONS}
            onChange={(val) => {
              if (val === 'mrr' || val === 'customers') {
                handleUpdateRole(role.id, {
                  triggerMetric: val,
                  triggerStep: role.triggerStep ?? (val === 'mrr' ? 25000 : 100),
                  maxCount: role.maxCount ?? 10,
                });
              } else {
                handleUpdateRole(role.id, {
                  triggerMetric: undefined,
                  triggerStep: undefined,
                  maxCount: undefined,
                });
              }
            }}
            size="sm"
            className="w-40"
            menuWidth={180}
          />
        ),
      },
      {
        id: 'triggerStep',
        header: 'Step Threshold',
        align: 'right',
        sortable: false,
        render: (role) =>
          role.triggerMetric ? (
            <input
              type="number"
              step="any"
              value={role.triggerStep ?? 0}
              onChange={(e) =>
                handleUpdateRole(role.id, {
                  triggerStep: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="editorial-input font-mono-num h-7 w-24 text-right text-xs"
            />
          ) : (
            <span style={{ color: 'var(--text-faint)' }}>—</span>
          ),
      },
      {
        id: 'maxCount',
        header: 'Max FTE',
        align: 'right',
        sortable: false,
        render: (role) =>
          role.triggerMetric ? (
            <input
              type="number"
              step="1"
              value={role.maxCount ?? 10}
              onChange={(e) =>
                handleUpdateRole(role.id, {
                  maxCount: Math.max(1, Math.round(Number(e.target.value) || 1)),
                })
              }
              className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
            />
          ) : (
            <span style={{ color: 'var(--text-faint)' }}>—</span>
          ),
      },
      {
        id: 'actions',
        header: 'Action',
        align: 'right',
        sortable: false,
        render: (role) => (
          <button
            type="button"
            onClick={() => handleDeleteRole(role.id)}
            className="editorial-btn h-7 px-2 text-xs"
            style={{ color: 'var(--crimson)' }}
            title="Delete role"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        ),
      },
    ],
    [cur, handleDeleteRole, handleUpdateRole],
  );

  const capTableColumns = useMemo<DataTableColumn<CapTableRoundSnapshot>[]>(
    () => [
      {
        id: 'name',
        header: 'Round',
        sortable: false,
        searchValue: (snap) => snap.name,
        cellClassName: 'font-medium whitespace-nowrap',
        render: (snap) => snap.name,
      },
      {
        id: 'month',
        header: 'Month',
        align: 'right',
        sortable: true,
        sortValue: (snap) => snap.month,
        searchValue: (snap) => `M${snap.month}`,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (snap) => `M${snap.month}`,
      },
      {
        id: 'instrument',
        header: 'Instrument',
        sortable: false,
        searchValue: (snap) => `${snap.instrument} ${instrumentLabel(snap.instrument)}`,
        cellClassName: 'text-xs whitespace-nowrap',
        render: (snap) => (
          <span style={{ color: 'var(--text-muted)' }}>{instrumentLabel(snap.instrument)}</span>
        ),
      },
      {
        id: 'amount',
        header: 'Raised',
        align: 'right',
        sortable: true,
        sortValue: (snap) => snap.amount,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (snap) => (snap.amount > 0 ? formatMoney(snap.amount, cur) : '—'),
      },
      {
        id: 'postMoneyValuation',
        header: 'Post-Money Valuation',
        align: 'right',
        sortable: true,
        sortValue: (snap) => snap.postMoneyValuation,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (snap) =>
          snap.postMoneyValuation > 0 ? formatMoney(snap.postMoneyValuation, cur) : '—',
      },
      {
        id: 'foundersPct',
        header: 'Founders %',
        align: 'right',
        sortable: true,
        sortValue: (snap) => snap.foundersPct,
        cellClassName: 'font-mono-num font-semibold whitespace-nowrap',
        render: (snap) => (
          <span style={{ color: 'var(--accent)' }}>{formatPct(snap.foundersPct, 2)}</span>
        ),
      },
      {
        id: 'optionPoolPct',
        header: 'Option Pool %',
        align: 'right',
        sortable: false,
        sortValue: (snap) => snap.optionPoolPct,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (snap) => formatPct(snap.optionPoolPct, 2),
      },
      {
        id: 'safeHoldersPct',
        header: 'SAFE Holders %',
        align: 'right',
        sortable: false,
        sortValue: (snap) => snap.safeHoldersPct,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (snap) => (
          <span style={{ color: snap.safeHoldersPct > 0 ? 'var(--amber)' : 'var(--text-faint)' }}>
            {formatPct(snap.safeHoldersPct, 2)}
          </span>
        ),
      },
      {
        id: 'investorsPct',
        header: 'Investors %',
        align: 'right',
        sortable: true,
        sortValue: (snap) => snap.investorsPct,
        cellClassName: 'font-mono-num font-medium whitespace-nowrap',
        render: (snap) => formatPct(snap.investorsPct, 2),
      },
    ],
    [cur],
  );

  const varianceColumns = useMemo<DataTableColumn<ActualsVarianceRow>[]>(
    () => [
      {
        id: 'month',
        header: 'Period',
        sortable: true,
        sortValue: (r) => r.month,
        searchValue: (r) => `${r.period} M${r.month}`,
        cellClassName: 'font-mono-num font-semibold whitespace-nowrap',
        render: (r) => r.period,
      },
      {
        id: 'mrr.planned',
        header: 'Plan MRR',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.mrr.planned,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (r) => formatMoney(r.mrr.planned, cur),
      },
      {
        id: 'mrr.actual',
        header: 'Actual MRR',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.mrr.actual,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (r) => formatMoney(r.mrr.actual, cur),
      },
      {
        id: 'mrr.variance',
        header: 'MRR Var',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.mrr.variance,
        cellClassName: 'font-mono-num font-medium whitespace-nowrap',
        render: (r) => (
          <span style={{ color: r.mrr.favorable ? 'var(--accent)' : 'var(--crimson)' }}>
            {formatMoney(r.mrr.variance, cur)} ({formatPct(r.mrr.variancePct, 1)})
          </span>
        ),
      },
      {
        id: 'revenue.variance',
        header: 'Rev Var',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.revenue.variance,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (r) => (
          <span style={{ color: r.revenue.favorable ? 'var(--accent)' : 'var(--crimson)' }}>
            {formatMoney(r.revenue.variance, cur)}
          </span>
        ),
      },
      {
        id: 'opex.variance',
        header: 'OpEx Var',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.opex.variance,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (r) => (
          <span style={{ color: r.opex.favorable ? 'var(--accent)' : 'var(--crimson)' }}>
            {formatMoney(r.opex.variance, cur)}
          </span>
        ),
      },
      {
        id: 'endingCash.variance',
        header: 'Cash Var',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.endingCash.variance,
        cellClassName: 'font-mono-num font-medium whitespace-nowrap',
        render: (r) => (
          <span style={{ color: r.endingCash.favorable ? 'var(--accent)' : 'var(--crimson)' }}>
            {formatMoney(r.endingCash.variance, cur)}
          </span>
        ),
      },
    ],
    [cur],
  );

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setActualsCsvText(reader.result);
        setActualsError(null);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      {/* Sleek Segmented Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Financial Statements & Cohorts Views"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={() => setSubTab('pnl-cohorts')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: subTab === 'pnl-cohorts' ? 'var(--bg-surface)' : 'transparent',
              color: subTab === 'pnl-cohorts' ? 'var(--accent)' : 'var(--text-muted)',
              boxShadow: subTab === 'pnl-cohorts' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <span>P&amp;L, Cohorts &amp; Cap Table</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('three-statement')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: subTab === 'three-statement' ? 'var(--bg-surface)' : 'transparent',
              color: subTab === 'three-statement' ? 'var(--accent)' : 'var(--text-muted)',
              boxShadow: subTab === 'three-statement' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <span>3-Statement &amp; Balance Sheet</span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap"
              style={
                isBalanced
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)' }
              }
            >
              {isBalanced ? 'BS OK' : 'BS ERR'}
            </span>
          </button>
        </nav>
      </div>

      {subTab === 'three-statement' ? (
        <ThreeStatementPanel
          model={model}
          projection={projection}
          scenario={scenario}
          onSaveModel={onSaveModel}
        />
      ) : (
        <>
      {/* 1. P&L + Cash Flow + Deferred Revenue Table */}
      <DataTable
        rows={pnlRows}
        columns={pnlColumns}
        getRowId={(r) => r.label}
        title="Income Statement, Cash Flow & Deferred Revenue"
        subtitle={`ASC 606 recognized revenue vs. upfront annual cash collection bridge (${projection.scenario.toUpperCase()})`}
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            {projection.actualsBlendedMonths > 0 && (
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-full font-mono-num"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                Blended M1–M{projection.actualsBlendedMonths} Actuals
                {projection.actualsBlendedMonths < projection.horizonMonths
                  ? ` + M${projection.actualsBlendedMonths + 1}–M${projection.horizonMonths} Forecast`
                  : ''}
              </span>
            )}
            {model.actuals && model.actuals.length > 0 && (
              <label
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border text-xs cursor-pointer select-none"
                style={{
                  backgroundColor: blendActuals ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  borderColor: blendActuals ? 'var(--accent)' : 'var(--border)',
                  color: blendActuals ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <input
                  type="checkbox"
                  checked={blendActuals}
                  onChange={(e) => onToggleBlendActuals(e.target.checked)}
                  className="cursor-pointer"
                />
                <span className="font-medium">Blend Actuals into Forecast (Rolling Reforecast)</span>
              </label>
            )}
            <div
              role="group"
              aria-label="Statement Granularity"
              className="inline-flex rounded-md p-0.5 border text-xs"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
            >
              {(['monthly', 'quarterly', 'annual'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className="px-2.5 py-1 rounded text-xs font-medium capitalize cursor-pointer"
                  style={{
                    backgroundColor: granularity === g ? 'var(--accent)' : 'transparent',
                    color: granularity === g ? 'var(--accent-contrast)' : 'var(--text-muted)',
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        }
        compact={true}
        searchable
        searchPlaceholder="Search periods (e.g. M12, Q2, Y1)..."
        filterGroups={PNL_FILTER_GROUPS}
        pageSizeOptions={PNL_PAGE_SIZE_OPTIONS}
        defaultPageSize={12}
        exportCsvFilename={`${model.metadata.id}-pnl-${granularity}.csv`}
      />

      {/* 2. Cohort Retention Heatmap */}
      <DataTable
        rows={projection.retentionMatrix}
        columns={cohortColumns}
        getRowId={(r) => String(r.cohortMonth)}
        title="Monthly Cohort Net MRR Retention Heatmap"
        subtitle="M0 to M12 revenue retention per acquisition cohort (expansion minus churn & contraction)"
        compact={true}
        searchable
        searchPlaceholder="Search cohort (e.g. M1, M12)..."
        pageSizeOptions={COHORT_PAGE_SIZE_OPTIONS}
        defaultPageSize={12}
        exportCsvFilename={`${model.metadata.id}-cohorts.csv`}
      />

      {/* 3. Headcount Role & Milestone Trigger CRUD */}
      <DataTable
        rows={rolesDraft}
        columns={headcountColumns}
        getRowId={(r) => r.id}
        title="Headcount Plan & Milestone Hiring Triggers"
        subtitle="Payroll burden multiplier, annual raise compounding, and automatic MRR/Customer milestone scaling"
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              Burden
              <input
                type="number"
                step="any"
                value={fullyLoadedMult}
                onChange={(e) => setFullyLoadedMult(Math.max(1, Number(e.target.value) || 1))}
                className="editorial-input font-mono-num w-20 h-7 text-right text-xs"
              />
              x
            </label>
            <label className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              Raise %
              <input
                type="number"
                step="any"
                value={annualRaisePct}
                onChange={(e) => setAnnualRaisePct(Math.max(0, Number(e.target.value) || 0))}
                className="editorial-input font-mono-num w-16 h-7 text-right text-xs"
              />
            </label>
            <button type="button" onClick={handleAddRole} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Role</span>
            </button>
            <button
              type="button"
              onClick={handleSaveHeadcount}
              disabled={hcSaving}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{hcSaving ? 'Saving...' : 'Save Headcount'}</span>
            </button>
          </div>
        }
        searchable
        searchPlaceholder="Search roles or departments..."
        filterGroups={HEADCOUNT_FILTER_GROUPS}
        pageSizeOptions={HEADCOUNT_PAGE_SIZE_OPTIONS}
        defaultPageSize={10}
      />

      {/* 4. Fundraising, Post-Money SAFE & Cap Table Ownership Waterfall */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Fundraising, Post-Money SAFE &amp; Cap Table Waterfall
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Model priced equity rounds, Post-Money &amp; Pre-Money SAFEs, option pool shuffles, and live founder dilution
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleAddRound} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Round</span>
            </button>
            <button
              type="button"
              onClick={handleSaveRounds}
              disabled={roundsSaving}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{roundsSaving ? 'Saving...' : 'Save Rounds'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="text-right">Month</th>
                <th>Instrument</th>
                <th className="text-right">Amount ({cur})</th>
                <th className="text-right">Pre-Money / Cap ({cur})</th>
                <th className="text-right">Discount %</th>
                <th className="text-right">Pool Refresh %</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {roundsDraft.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center text-xs py-4" style={{ color: 'var(--text-muted)' }}>
                    No fundraising rounds configured (bootstrapped). Click &ldquo;Add Round&rdquo; to model equity or SAFE financing.
                  </td>
                </tr>
              ) : (
              roundsDraft.map((round) => {
                  const inst = normalizeRoundInstrument(round.instrument);
                  const isSafe = inst === 'safe_post_money' || inst === 'safe_pre_money';
                  const valuationValue = isSafe
                    ? (round.valuationCap ?? round.preMoneyValuation)
                    : round.preMoneyValuation;
                  return (
                    <tr key={round.id}>
                      <td>
                        <input
                          type="text"
                          value={round.name}
                          onChange={(e) => handleUpdateRound(round.id, { name: e.target.value })}
                          className="editorial-input h-7 w-36 text-xs"
                        />
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="1"
                          min={1}
                          value={round.month}
                          onChange={(e) =>
                            handleUpdateRound(round.id, {
                              month: Math.max(1, Math.round(Number(e.target.value) || 1)),
                            })
                          }
                          className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                        />
                      </td>
                      <td>
                        <EditorialSelect
                          ariaLabel={`Instrument for ${round.name}`}
                          value={inst}
                          options={INSTRUMENT_OPTIONS}
                          onChange={(nextInst) => {
                            const nextIsSafe = nextInst !== 'priced';
                            handleUpdateRound(round.id, {
                              instrument: nextInst,
                              ...(nextIsSafe
                                ? {
                                    valuationCap: round.valuationCap ?? round.preMoneyValuation,
                                    discountPct: round.discountPct ?? 20,
                                  }
                                : {
                                    preMoneyValuation: round.preMoneyValuation || round.valuationCap || 10_000_000,
                                    optionPoolRefreshPct: round.optionPoolRefreshPct ?? 10,
                                  }),
                            });
                          }}
                          size="sm"
                          className="w-40"
                          menuWidth={190}
                        />
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={round.amount}
                          onChange={(e) =>
                            handleUpdateRound(round.id, {
                              amount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="editorial-input font-mono-num h-7 w-28 text-right text-xs"
                        />
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={valuationValue}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            handleUpdateRound(round.id, {
                              preMoneyValuation: val,
                              ...(isSafe ? { valuationCap: val } : {}),
                            });
                          }}
                          className="editorial-input font-mono-num h-7 w-32 text-right text-xs"
                        />
                      </td>
                      <td className="text-right">
                        {isSafe ? (
                          <input
                            type="number"
                            step="any"
                            min={0}
                            max={90}
                            value={round.discountPct ?? 0}
                            onChange={(e) =>
                              handleUpdateRound(round.id, {
                                discountPct: Math.min(90, Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                          />
                        ) : (
                          <span style={{ color: 'var(--text-faint)' }}>—</span>
                        )}
                      </td>
                      <td className="text-right">
                        {!isSafe ? (
                          <input
                            type="number"
                            step="any"
                            min={0}
                            max={50}
                            value={round.optionPoolRefreshPct ?? 0}
                            onChange={(e) =>
                              handleUpdateRound(round.id, {
                                optionPoolRefreshPct: Math.min(50, Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                          />
                        ) : (
                          <span style={{ color: 'var(--text-faint)' }}>—</span>
                        )}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRound(round.id)}
                          className="editorial-btn h-7 px-2 text-xs"
                          style={{ color: 'var(--crimson)' }}
                          title="Delete round"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {capTable && (
        <DataTable
          rows={capTable.snapshots}
          columns={capTableColumns}
          getRowId={(s) => `${s.roundId}-${s.month}`}
          title="Cap Table Ownership Waterfall"
          subtitle="Pro-forma founder, option pool, SAFE holder, and investor ownership across financing milestones"
          headerRight={
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
              <span className="px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                Total Raised: <strong>{formatCompactMoney(capTable.totalRaised, cur)}</strong>
              </span>
              <span
                className="px-2 py-0.5 rounded"
                style={{
                  backgroundColor: capTable.totalFounderDilutionPct > 45 ? 'var(--amber-soft)' : 'var(--accent-soft)',
                  color: capTable.totalFounderDilutionPct > 45 ? 'var(--amber)' : 'var(--accent)',
                }}
              >
                Founder Dilution: <strong>{formatPct(capTable.totalFounderDilutionPct, 1)}</strong>
              </span>
            </div>
          }
          compact={true}
          searchable
          searchPlaceholder="Search rounds or instruments..."
          filterGroups={CAP_TABLE_FILTER_GROUPS}
          pageSizeOptions={CAP_TABLE_PAGE_SIZE_OPTIONS}
          defaultPageSize={10}
        />
      )}

      {/* 5. Actuals CSV Import & Budget-vs-Actuals Variance */}
      <section className="editorial-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Budget-vs-Actuals Variance & CSV Ingestion
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Required columns: <code className="font-mono-num">month,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash</code>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleLoadSampleActuals} className="editorial-btn h-7 text-xs">
              Load 3-Mo Sample
            </button>
            <label className="editorial-btn h-7 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </label>
            <button
              type="button"
              onClick={handleImportActuals}
              disabled={importingActuals}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              {importingActuals ? 'Computing...' : 'Import & Compute Variance'}
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={actualsCsvText}
          onChange={(e) => setActualsCsvText(e.target.value)}
          placeholder="month,period,newCustomers,churnedCustomers,endingCustomers,mrr,revenue,cogs,opex,endingCash"
          className="editorial-input font-mono-num w-full text-xs p-2.5"
        />

        {actualsError && (
          <div
            className="text-xs px-3 py-2 rounded border"
            style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
          >
            {actualsError}
          </div>
        )}

        {varianceReport && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-2.5 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>Months Compared</div>
                <div className="font-mono-num text-lg font-semibold">{varianceReport.monthsCompared}</div>
              </div>
              <div className="p-2.5 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>Total Rev Variance</div>
                <div
                  className="font-mono-num text-lg font-semibold"
                  style={{ color: varianceReport.totalRevenueVariance >= 0 ? 'var(--accent)' : 'var(--crimson)' }}
                >
                  {formatMoney(varianceReport.totalRevenueVariance, cur)} ({formatPct(varianceReport.totalRevenueVariancePct, 1)})
                </div>
              </div>
              <div className="p-2.5 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>Latest MRR Var %</div>
                <div
                  className="font-mono-num text-lg font-semibold"
                  style={{ color: varianceReport.latestMrrVariancePct >= 0 ? 'var(--accent)' : 'var(--crimson)' }}
                >
                  {formatPct(varianceReport.latestMrrVariancePct, 1)}
                </div>
              </div>
              <div className="p-2.5 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>Latest Cash Variance</div>
                <div
                  className="font-mono-num text-lg font-semibold"
                  style={{ color: varianceReport.latestCashVariance >= 0 ? 'var(--accent)' : 'var(--crimson)' }}
                >
                  {formatMoney(varianceReport.latestCashVariance, cur)}
                </div>
              </div>
            </div>

            <DataTable
              rows={varianceReport.rows}
              columns={varianceColumns}
              getRowId={(r) => String(r.month)}
              title="Monthly Variance Breakdown"
              subtitle="Planned vs. actual MRR, revenue, OpEx, and ending cash"
              searchable
              searchPlaceholder="Search period (e.g. M1, M2)..."
              filterGroups={VARIANCE_FILTER_GROUPS}
              pageSizeOptions={VARIANCE_PAGE_SIZE_OPTIONS}
              defaultPageSize={12}
              exportCsvFilename={`${model.metadata.id}-actuals-variance.csv`}
            />
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
