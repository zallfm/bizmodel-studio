/**
 * P&L, Cash Flow, Deferred Revenue, Cohort Heatmap, Headcount Triggers & Actuals Variance Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useMemo, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import type {
  ActualsVarianceReport,
  BusinessModel,
  Department,
  HeadcountRole,
  MonthlyFinancialRow,
  ProjectionResult,
  ScenarioName,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import { formatMoney, formatPct } from '../../utils/format.js';

export interface PnlCohortsWorkbenchProps {
  model: BusinessModel;
  projection: ProjectionResult;
  scenario: ScenarioName;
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

export function PnlCohortsWorkbench({
  model,
  projection,
  scenario,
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

  // Sync local headcount draft if active model ID changes
  const [syncedModelKey, setSyncedModelKey] = useState<string>(`${model.metadata.id}:${model.metadata.updatedAt}`);
  const currentModelKey = `${model.metadata.id}:${model.metadata.updatedAt}`;
  if (syncedModelKey !== currentModelKey) {
    setSyncedModelKey(currentModelKey);
    setRolesDraft(model.headcount.roles);
    setFullyLoadedMult(model.headcount.fullyLoadedMultiplier);
    setAnnualRaisePct(model.headcount.annualRaisePct);
  }

  // Actuals CSV state
  const [actualsCsvText, setActualsCsvText] = useState<string>('');
  const [varianceReport, setVarianceReport] = useState<ActualsVarianceReport | null>(null);
  const [actualsError, setActualsError] = useState<string | null>(null);
  const [importingActuals, setImportingActuals] = useState(false);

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
            <h2 className="font-serif-editorial text-xl leading-tight">
              Income Statement, Cash Flow & Deferred Revenue
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              ASC 606 recognized revenue vs. upfront annual cash collection bridge ({projection.scenario.toUpperCase()})
            </p>
          </div>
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

        <div className="overflow-x-auto max-h-[420px]">
          <table className="editorial-table text-xs [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-[10px] [&_td]:px-2 [&_td]:py-1.5 [&_td]:text-xs [&_td]:whitespace-nowrap">
            <thead className="sticky top-0 z-10">
              <tr>
                <th>Period</th>
                <th className="text-right">Cust</th>
                <th className="text-right">End MRR</th>
                <th className="text-right">End ARR</th>
                <th className="text-right">Revenue</th>
                <th className="text-right">Cash Coll.</th>
                <th className="text-right">Def Δ</th>
                <th className="text-right">End Def Rev</th>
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
            <select
              value={cohortLimit}
              onChange={(e) => setCohortLimit(Number(e.target.value))}
              className="editorial-input h-7 py-0 px-2 text-xs font-mono-num"
            >
              <option value={12}>First 12</option>
              <option value={24}>First 24</option>
              <option value={36}>All ({projection.retentionMatrix.length})</option>
            </select>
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
                className="editorial-input font-mono-num w-16 h-7 text-right text-xs"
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
                    <select
                      value={role.department}
                      onChange={(e) => handleUpdateRole(idx, { department: e.target.value as Department })}
                      className="editorial-input h-7 text-xs"
                    >
                      <option value="R&D">R&amp;D</option>
                      <option value="S&M">S&amp;M</option>
                      <option value="G&A">G&amp;A</option>
                      <option value="COGS">COGS</option>
                    </select>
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
                    <select
                      value={role.triggerMetric ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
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
                      className="editorial-input h-7 text-xs"
                    >
                      <option value="">Fixed</option>
                      <option value="mrr">Every +MRR</option>
                      <option value="customers">Every +Customers</option>
                    </select>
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

      {/* 4. Actuals CSV Import & Budget-vs-Actuals Variance */}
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
