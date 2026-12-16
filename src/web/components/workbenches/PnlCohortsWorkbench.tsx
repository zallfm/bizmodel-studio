/**
 * P&L, Cash Flow, Deferred Revenue, Cohort Heatmap, Headcount Triggers & Actuals Variance Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import type {
  ActualsVarianceReport,
  BusinessModel,
  CapTableWaterfallResult,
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
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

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

interface AggregatedPnlRow {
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
  const [granularity, setGranularity] = useState<PeriodGranularity>('quarterly');
  const [cohortLimit, setCohortLimit] = useState<number>(12);

  // Headcount CRUD local draft
  const [rolesDraft, setRolesDraft] = useState<HeadcountRole[]>(model.headcount.roles);
  const [fullyLoadedMult, setFullyLoadedMult] = useState<number>(model.headcount.fullyLoadedMultiplier);
  const [annualRaisePct, setAnnualRaisePct] = useState<number>(model.headcount.annualRaisePct);
  const [hcSaving, setHcSaving] = useState(false);

  // Fundraising & Cap Table CRUD local draft
  const [roundsDraft, setRoundsDraft] = useState<FundraisingRound[]>(model.fundraising);
  const [roundsSaving, setRoundsSaving] = useState(false);
  const [capTable, setCapTable] = useState<CapTableWaterfallResult | null>(null);

  // Sync local drafts if active model ID or updatedAt changes
  const [syncedModelKey, setSyncedModelKey] = useState<string>(`${model.metadata.id}:${model.metadata.updatedAt}`);
  const currentModelKey = `${model.metadata.id}:${model.metadata.updatedAt}`;
  if (syncedModelKey !== currentModelKey) {
    setSyncedModelKey(currentModelKey);
    setRolesDraft(model.headcount.roles);
    setFullyLoadedMult(model.headcount.fullyLoadedMultiplier);
    setAnnualRaisePct(model.headcount.annualRaisePct);
    setRoundsDraft(model.fundraising);
  }

  // Actuals CSV state
  const [actualsCsvText, setActualsCsvText] = useState<string>('');
  const [varianceReport, setVarianceReport] = useState<ActualsVarianceReport | null>(null);
  const [actualsError, setActualsError] = useState<string | null>(null);
  const [importingActuals, setImportingActuals] = useState(false);

  // Auto-load Budget vs. Actuals Variance when model has pre-seeded or saved actuals
  useEffect(() => {
    if (!model.actuals || model.actuals.length === 0) {
      setVarianceReport(null);
      return;
    }
    let cancelled = false;
    api
      .getActualsVariance(model.metadata.id, scenario)
      .then((report) => {
        if (!cancelled) setVarianceReport(report);
      })
      .catch(() => {
        if (!cancelled) setVarianceReport(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.metadata.updatedAt, model.actuals?.length, scenario]);

  // Auto-load Cap Table Ownership Waterfall
  useEffect(() => {
    let cancelled = false;
    api
      .getCapTable(model.metadata.id)
      .then((res) => {
        if (!cancelled) setCapTable(res);
      })
      .catch(() => {
        if (!cancelled) setCapTable(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.metadata.updatedAt]);

  const pnlRows = useMemo(
    () => aggregateRows(projection.monthlyRows, granularity),
    [projection.monthlyRows, granularity],
  );

  const visibleCohorts = useMemo(
    () => projection.retentionMatrix.slice(0, cohortLimit),
    [projection.retentionMatrix, cohortLimit],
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

  const handleUpdateRole = (index: number, patch: Partial<HeadcountRole>) => {
    setRolesDraft((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );
  };

  const handleDeleteRole = (index: number) => {
    setRolesDraft((prev) => prev.filter((_, i) => i !== index));
  };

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

  const handleUpdateRound = (index: number, patch: Partial<FundraisingRound>) => {
    setRoundsDraft((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );
  };

  const handleDeleteRound = (index: number) => {
    setRoundsDraft((prev) => prev.filter((_, i) => i !== index));
  };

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
      onModelRefreshed(refreshed);
    } catch (err) {
      setActualsError(err instanceof Error ? err.message : 'Failed to import actuals CSV');
    } finally {
      setImportingActuals(false);
    }
  };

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
      {/* 1. P&L + Cash Flow + Deferred Revenue Table */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif-editorial text-xl leading-tight">
                Income Statement, Cash Flow &amp; Deferred Revenue
              </h2>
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
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              ASC 606 recognized revenue vs. upfront annual cash collection bridge ({projection.scenario.toUpperCase()})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="editorial-table text-[11px] xl:text-xs [&_th]:px-1.5 [&_th]:py-1.5 [&_th]:text-[10px] xl:[&_th]:px-2 [&_td]:px-1.5 [&_td]:py-1.5 xl:[&_td]:px-2 [&_td]:text-[11px] xl:[&_td]:text-xs [&_td]:whitespace-nowrap">
            <thead className="sticky top-0 z-10">
              <tr>
                <th>Period</th>
                <th className="text-right">Cust</th>
                <th className="text-right">MRR</th>
                <th className="text-right">ARR</th>
                <th className="text-right">Rev</th>
                <th className="text-right">Cash In</th>
                <th className="text-right">Def Δ</th>
                <th className="text-right">Def Rev</th>
                <th className="text-right">COGS</th>
                <th className="text-right">GM %</th>
                <th className="text-right">OpEx</th>
                <th className="text-right">FTE</th>
                <th className="text-right">EBITDA</th>
                <th className="text-right">Op CF</th>
                <th className="text-right">End Cash</th>
              </tr>
            </thead>
            <tbody>
              {pnlRows.map((row) => (
                <tr key={row.label}>
                  <td className="font-mono-num font-semibold whitespace-nowrap">{row.label}</td>
                  <td className="text-right font-mono-num">{Math.round(row.customers)}</td>
                  <td className="text-right font-mono-num">{formatMoney(row.mrr, cur)}</td>
                  <td className="text-right font-mono-num font-medium">{formatMoney(row.arr, cur)}</td>
                  <td className="text-right font-mono-num">{formatMoney(row.revenue, cur)}</td>
                  <td className="text-right font-mono-num">{formatMoney(row.cashCollected, cur)}</td>
                  <td
                    className="text-right font-mono-num"
                    style={{ color: row.deferredRevenueDelta < 0 ? 'var(--amber)' : 'var(--accent)' }}
                  >
                    {formatMoney(row.deferredRevenueDelta, cur)}
                  </td>
                  <td className="text-right font-mono-num">{formatMoney(row.endingDeferredRevenue, cur)}</td>
                  <td className="text-right font-mono-num">{formatMoney(row.cogs, cur)}</td>
                  <td className="text-right font-mono-num">{formatPct(row.grossMarginPct, 1)}</td>
                  <td className="text-right font-mono-num">{formatMoney(row.totalOpex, cur)}</td>
                  <td className="text-right font-mono-num">{row.headcount}</td>
                  <td
                    className="text-right font-mono-num font-medium"
                    style={{ color: row.ebitda < 0 ? 'var(--crimson)' : 'var(--accent)' }}
                  >
                    {formatMoney(row.ebitda, cur)}
                  </td>
                  <td
                    className="text-right font-mono-num"
                    style={{ color: row.operatingCashFlow < 0 ? 'var(--crimson)' : 'var(--accent)' }}
                  >
                    {formatMoney(row.operatingCashFlow, cur)}
                  </td>
                  <td
                    className="text-right font-mono-num font-semibold"
                    style={{ color: row.endingCash <= 0 ? 'var(--crimson)' : 'var(--text-primary)' }}
                  >
                    {formatMoney(row.endingCash, cur)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Cohort Retention Heatmap */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Monthly Cohort Net MRR Retention Heatmap
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              M0 to M12 revenue retention per acquisition cohort (expansion minus churn & contraction)
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Cohorts shown:</span>
            <EditorialSelect<number>
              ariaLabel="Cohorts shown"
              value={cohortLimit}
              options={[
                { value: 12, label: 'First 12' },
                { value: 24, label: 'First 24' },
                { value: 36, label: `All (${projection.retentionMatrix.length})` },
              ]}
              onChange={setCohortLimit}
              size="sm"
              className="w-28 font-mono-num"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Cohort</th>
                <th className="text-right">New Cust</th>
                <th className="text-right">Init MRR</th>
                {Array.from({ length: 13 }, (_, idx) => (
                  <th key={idx} className="text-right font-mono-num">
                    M{idx}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleCohorts.map((c) => (
                <tr key={c.cohortMonth}>
                  <td className="font-mono-num font-semibold">M{c.cohortMonth}</td>
                  <td className="text-right font-mono-num">{c.initialCustomers.toFixed(1)}</td>
                  <td className="text-right font-mono-num">{formatMoney(c.initialMrr, cur)}</td>
                  {Array.from({ length: 13 }, (_, idx) => {
                    const val = c.retentionPcts[idx] ?? null;
                    return (
                      <td
                        key={idx}
                        className="text-right font-mono-num text-xs font-medium"
                        style={retentionCellStyle(val)}
                      >
                        {val !== null ? `${val.toFixed(0)}%` : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Headcount Role & Milestone Trigger CRUD */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Headcount Plan & Milestone Hiring Triggers
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Payroll burden multiplier, annual raise compounding, and automatic MRR/Customer milestone scaling
            </p>
          </div>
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
        </div>

        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Role Title</th>
                <th>Dept</th>
                <th className="text-right">Base Salary ({cur})</th>
                <th className="text-right">Start Mo</th>
                <th className="text-right">Base FTE</th>
                <th>Milestone Trigger</th>
                <th className="text-right">Step Threshold</th>
                <th className="text-right">Max FTE</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rolesDraft.map((role, idx) => (
                <tr key={role.id}>
                  <td>
                    <input
                      type="text"
                      value={role.title}
                      onChange={(e) => handleUpdateRole(idx, { title: e.target.value })}
                      className="editorial-input h-7 w-40 text-xs"
                    />
                  </td>
                  <td>
                    <EditorialSelect
                      ariaLabel={`Department for ${role.title}`}
                      value={role.department}
                      options={DEPARTMENT_OPTIONS}
                      onChange={(department) => handleUpdateRole(idx, { department })}
                      size="sm"
                      className="w-24"
                    />
                  </td>
                  <td className="text-right">
                    <input
                      type="number"
                      step="any"
                      value={role.baseAnnualSalary}
                      onChange={(e) => handleUpdateRole(idx, { baseAnnualSalary: Math.max(0, Number(e.target.value) || 0) })}
                      className="editorial-input font-mono-num h-7 w-24 text-right text-xs"
                    />
                  </td>
                  <td className="text-right">
                    <input
                      type="number"
                      step="1"
                      value={role.startMonth}
                      onChange={(e) => handleUpdateRole(idx, { startMonth: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                      className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                    />
                  </td>
                  <td className="text-right">
                    <input
                      type="number"
                      step="1"
                      value={role.baseCount}
                      onChange={(e) => handleUpdateRole(idx, { baseCount: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                      className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                    />
                  </td>
                  <td>
                    <EditorialSelect
                      ariaLabel={`Milestone trigger for ${role.title}`}
                      value={role.triggerMetric ?? ''}
                      options={MILESTONE_TRIGGER_OPTIONS}
                      onChange={(val) => {
                        if (val === 'mrr' || val === 'customers') {
                          handleUpdateRole(idx, {
                            triggerMetric: val,
                            triggerStep: role.triggerStep ?? (val === 'mrr' ? 25000 : 100),
                            maxCount: role.maxCount ?? 10,
                          });
                        } else {
                          handleUpdateRole(idx, {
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
                  </td>
                  <td className="text-right">
                    {role.triggerMetric ? (
                      <input
                        type="number"
                        step="any"
                        value={role.triggerStep ?? 0}
                        onChange={(e) => handleUpdateRole(idx, { triggerStep: Math.max(1, Number(e.target.value) || 1) })}
                        className="editorial-input font-mono-num h-7 w-24 text-right text-xs"
                      />
                    ) : (
                      <span style={{ color: 'var(--text-faint)' }}>—</span>
                    )}
                  </td>
                  <td className="text-right">
                    {role.triggerMetric ? (
                      <input
                        type="number"
                        step="1"
                        value={role.maxCount ?? 10}
                        onChange={(e) => handleUpdateRole(idx, { maxCount: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                        className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                      />
                    ) : (
                      <span style={{ color: 'var(--text-faint)' }}>—</span>
                    )}
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteRole(idx)}
                      className="editorial-btn h-7 px-2 text-xs"
                      style={{ color: 'var(--crimson)' }}
                      title="Delete role"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
                roundsDraft.map((round, idx) => {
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
                          onChange={(e) => handleUpdateRound(idx, { name: e.target.value })}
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
                            handleUpdateRound(idx, {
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
                            handleUpdateRound(idx, {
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
                            handleUpdateRound(idx, {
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
                            handleUpdateRound(idx, {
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
                              handleUpdateRound(idx, {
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
                              handleUpdateRound(idx, {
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
                          onClick={() => handleDeleteRound(idx)}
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

        {capTable && (
          <div className="p-4 border-t space-y-3" style={{ borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Cap Table Ownership Waterfall
              </h3>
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
            </div>

            <div className="overflow-x-auto">
              <table className="editorial-table">
                <thead>
                  <tr>
                    <th>Round</th>
                    <th className="text-right">Month</th>
                    <th>Instrument</th>
                    <th className="text-right">Raised</th>
                    <th className="text-right">Post-Money Valuation</th>
                    <th className="text-right">Founders %</th>
                    <th className="text-right">Option Pool %</th>
                    <th className="text-right">SAFE Holders %</th>
                    <th className="text-right">Investors %</th>
                  </tr>
                </thead>
                <tbody>
                  {capTable.snapshots.map((snap) => (
                    <tr key={`${snap.roundId}-${snap.month}`}>
                      <td className="font-medium">{snap.name}</td>
                      <td className="text-right font-mono-num">M{snap.month}</td>
                      <td className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {instrumentLabel(snap.instrument)}
                      </td>
                      <td className="text-right font-mono-num">
                        {snap.amount > 0 ? formatMoney(snap.amount, cur) : '—'}
                      </td>
                      <td className="text-right font-mono-num">
                        {snap.postMoneyValuation > 0 ? formatMoney(snap.postMoneyValuation, cur) : '—'}
                      </td>
                      <td className="text-right font-mono-num font-semibold" style={{ color: 'var(--accent)' }}>
                        {formatPct(snap.foundersPct, 2)}
                      </td>
                      <td className="text-right font-mono-num">{formatPct(snap.optionPoolPct, 2)}</td>
                      <td className="text-right font-mono-num" style={{ color: snap.safeHoldersPct > 0 ? 'var(--amber)' : 'var(--text-faint)' }}>
                        {formatPct(snap.safeHoldersPct, 2)}
                      </td>
                      <td className="text-right font-mono-num font-medium">{formatPct(snap.investorsPct, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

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

            <div className="overflow-x-auto">
              <table className="editorial-table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th className="text-right">Plan MRR</th>
                    <th className="text-right">Actual MRR</th>
                    <th className="text-right">MRR Var</th>
                    <th className="text-right">Rev Var</th>
                    <th className="text-right">OpEx Var</th>
                    <th className="text-right">Cash Var</th>
                  </tr>
                </thead>
                <tbody>
                  {varianceReport.rows.map((r) => (
                    <tr key={r.month}>
                      <td className="font-mono-num font-semibold">{r.period}</td>
                      <td className="text-right font-mono-num">{formatMoney(r.mrr.planned, cur)}</td>
                      <td className="text-right font-mono-num">{formatMoney(r.mrr.actual, cur)}</td>
                      <td
                        className="text-right font-mono-num font-medium"
                        style={{ color: r.mrr.favorable ? 'var(--accent)' : 'var(--crimson)' }}
                      >
                        {formatMoney(r.mrr.variance, cur)} ({formatPct(r.mrr.variancePct, 1)})
                      </td>
                      <td
                        className="text-right font-mono-num"
                        style={{ color: r.revenue.favorable ? 'var(--accent)' : 'var(--crimson)' }}
                      >
                        {formatMoney(r.revenue.variance, cur)}
                      </td>
                      <td
                        className="text-right font-mono-num"
                        style={{ color: r.opex.favorable ? 'var(--accent)' : 'var(--crimson)' }}
                      >
                        {formatMoney(r.opex.variance, cur)}
                      </td>
                      <td
                        className="text-right font-mono-num font-medium"
                        style={{ color: r.endingCash.favorable ? 'var(--accent)' : 'var(--crimson)' }}
                      >
                        {formatMoney(r.endingCash.variance, cur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
