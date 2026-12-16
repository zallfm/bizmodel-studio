/**
 * Capital Budgeting Business Case Workbench (NPV, IRR, Payback, PI, ROI & Bear/Base/Bull).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, HelpCircle, Save, XCircle } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BusinessCaseConfig,
  BusinessCaseResult,
  BusinessModel,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import { formatCompactMoney, formatMoney, formatPct } from '../../utils/format.js';

export interface BusinessCaseWorkbenchProps {
  model: BusinessModel;
  liveBusinessCase?: BusinessCaseResult | null | undefined;
  liveDiscountRatePct?: number | undefined;
  onSaveModel: (nextModel: BusinessModel) => Promise<void>;
}

function isBusinessCaseDirty(draft: BusinessCaseConfig, saved: BusinessCaseConfig): boolean {
  return (
    draft.name !== saved.name ||
    Math.abs(draft.initialInvestment - saved.initialInvestment) > 1e-6 ||
    Math.abs(draft.discountRatePct - saved.discountRatePct) > 1e-6 ||
    draft.horizonYears !== saved.horizonYears ||
    Math.abs((draft.oneTimeResidualValue ?? 0) - (saved.oneTimeResidualValue ?? 0)) > 1e-6 ||
    Math.abs(draft.annualBenefit - saved.annualBenefit) > 1e-6 ||
    Math.abs(draft.annualOperatingCost - saved.annualOperatingCost) > 1e-6 ||
    Math.abs(draft.annualBenefitGrowthPct - saved.annualBenefitGrowthPct) > 1e-6 ||
    Math.abs(draft.annualCostGrowthPct - saved.annualCostGrowthPct) > 1e-6 ||
    Math.abs((draft.bearMultiplier ?? 0.75) - (saved.bearMultiplier ?? 0.75)) > 1e-6 ||
    Math.abs((draft.bullMultiplier ?? 1.25) - (saved.bullMultiplier ?? 1.25)) > 1e-6
  );
}

export function BusinessCaseWorkbench({
  model,
  liveBusinessCase,
  liveDiscountRatePct,
  onSaveModel,
}: BusinessCaseWorkbenchProps) {
  const cur = model.metadata.currency;
  const [draft, setDraft] = useState<BusinessCaseConfig>(model.businessCase);
  const [fetchedResult, setFetchedResult] = useState<BusinessCaseResult | null>(null);
  const [saving, setSaving] = useState(false);

  const [syncedKey, setSyncedKey] = useState(`${model.metadata.id}:${model.metadata.updatedAt}`);
  const modelKey = `${model.metadata.id}:${model.metadata.updatedAt}`;
  if (syncedKey !== modelKey) {
    setSyncedKey(modelKey);
    setDraft(model.businessCase);
  }

  useEffect(() => {
    let cancelled = false;
    api
      .evaluateBusinessCase(model.metadata.id)
      .then((res) => {
        if (!cancelled) setFetchedResult(res);
      })
      .catch(() => {
        if (!cancelled) setFetchedResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.metadata.updatedAt]);

  const result = liveBusinessCase ?? fetchedResult;
  const isDirty = useMemo(() => isBusinessCaseDirty(draft, model.businessCase), [draft, model.businessCase]);
  const hasWaccOverride =
    liveDiscountRatePct !== undefined &&
    Math.abs(liveDiscountRatePct - model.businessCase.discountRatePct) > 1e-4;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveModel({
        ...model,
        financials: {
          ...model.financials,
          waccPct: draft.discountRatePct,
        },
        businessCase: draft,
      });
    } finally {
      setSaving(false);
    }
  };

  const patch = (next: Partial<BusinessCaseConfig>) => {
    setDraft((prev) => ({ ...prev, ...next }));
  };

  const decisionTone =
    result?.decision === 'APPROVE'
      ? { bg: 'var(--accent-soft)', fg: 'var(--accent)', Icon: CheckCircle2 }
      : result?.decision === 'REVIEW'
        ? { bg: 'var(--amber-soft)', fg: 'var(--amber)', Icon: HelpCircle }
        : { bg: 'var(--crimson-soft)', fg: 'var(--crimson)', Icon: XCircle };

  const chartData =
    result?.base.yearlyFlows.map((f) => ({
      year: `Y${f.year}`,
      benefit: f.benefit,
      cost: -f.cost,
      netFlow: f.netFlow,
      cumulativeDiscountedFlow: f.cumulativeDiscountedFlow,
    })) ?? [];

  return (
    <div className="space-y-4">
      {/* Decision Banner */}
      {result && (
        <section
          className="editorial-card p-4 border-l-4 flex flex-wrap items-start justify-between gap-4"
          style={{ borderLeftColor: decisionTone.fg }}
        >
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{ backgroundColor: decisionTone.bg, color: decisionTone.fg }}
              >
                <decisionTone.Icon className="w-3.5 h-3.5" />
                <span>INVESTMENT GATE: {result.decision}</span>
              </span>
              <span className="font-serif-editorial text-xl">{result.name}</span>
            </div>
            <ul className="text-xs space-y-0.5 list-disc pl-5" style={{ color: 'var(--text-muted)' }}>
              {result.rationale.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 shrink-0">
            <div className="p-2 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>Base NPV</div>
              <div
                className="font-mono-num text-sm font-semibold"
                style={{ color: result.base.npv >= 0 ? 'var(--accent)' : 'var(--crimson)' }}
              >
                {formatCompactMoney(result.base.npv, cur)}
              </div>
            </div>
            <div className="p-2 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>IRR</div>
              <div className="font-mono-num text-sm font-semibold">
                {result.base.irrPct !== null ? formatPct(result.base.irrPct, 1) : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>Payback</div>
              <div className="font-mono-num text-sm font-semibold">
                {result.base.simplePaybackYears !== null ? `${result.base.simplePaybackYears.toFixed(1)}y` : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>Disc. Payback</div>
              <div className="font-mono-num text-sm font-semibold">
                {result.base.discountedPaybackYears !== null ? `${result.base.discountedPaybackYears.toFixed(1)}y` : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>PI</div>
              <div className="font-mono-num text-sm font-semibold">
                {result.base.profitabilityIndex.toFixed(2)}x
              </div>
            </div>
            <div className="p-2 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>ROI</div>
              <div className="font-mono-num text-sm font-semibold">
                {formatPct(result.base.roiPct, 1)}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Inputs + Cumulative DCF Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Editable Business Case Inputs */}
        <div className="editorial-card p-4 lg:col-span-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-serif-editorial text-xl leading-tight">
                Capital Budgeting Parameters
              </h2>
              {isDirty && (
                <span
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                  style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }}
                >
                  Unsaved Changes
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save & Recompute'}</span>
            </button>
          </div>

          {hasWaccOverride && (
            <div
              className="text-xs px-3 py-1.5 rounded border"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              Live Driver Rail WACC override active: <strong>{liveDiscountRatePct.toFixed(1)}%</strong> (saved:{' '}
              {model.businessCase.discountRatePct.toFixed(1)}%). NPV &amp; DCF metrics reflect the live override.
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="col-span-2 space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Initiative Name</span>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
                className="editorial-input w-full h-8 text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Initial CapEx ({cur})</span>
              <input
                type="number"
                step="any"
                value={draft.initialInvestment}
                onChange={(e) => patch({ initialInvestment: Math.max(0, Number(e.target.value) || 0) })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>WACC / Discount %</span>
              <input
                type="number"
                step="any"
                value={draft.discountRatePct}
                onChange={(e) => patch({ discountRatePct: Number(e.target.value) || 0 })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Horizon (Years)</span>
              <input
                type="number"
                step="1"
                min={1}
                max={20}
                value={draft.horizonYears}
                onChange={(e) => patch({ horizonYears: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Residual Value ({cur})</span>
              <input
                type="number"
                step="any"
                value={draft.oneTimeResidualValue ?? 0}
                onChange={(e) => patch({ oneTimeResidualValue: Number(e.target.value) || 0 })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Annual Revenue / Savings</span>
              <input
                type="number"
                step="any"
                value={draft.annualBenefit}
                onChange={(e) => patch({ annualBenefit: Math.max(0, Number(e.target.value) || 0) })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Annual OpEx / Run Cost</span>
              <input
                type="number"
                step="any"
                value={draft.annualOperatingCost}
                onChange={(e) => patch({ annualOperatingCost: Math.max(0, Number(e.target.value) || 0) })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Benefit Growth %/yr</span>
              <input
                type="number"
                step="any"
                value={draft.annualBenefitGrowthPct}
                onChange={(e) => patch({ annualBenefitGrowthPct: Number(e.target.value) || 0 })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Cost Growth %/yr</span>
              <input
                type="number"
                step="any"
                value={draft.annualCostGrowthPct}
                onChange={(e) => patch({ annualCostGrowthPct: Number(e.target.value) || 0 })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Bear Benefit Mult</span>
              <input
                type="number"
                step="any"
                value={draft.bearMultiplier ?? 0.75}
                onChange={(e) => patch({ bearMultiplier: Math.max(0.1, Number(e.target.value) || 0.75) })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Bull Benefit Mult</span>
              <input
                type="number"
                step="any"
                value={draft.bullMultiplier ?? 1.25}
                onChange={(e) => patch({ bullMultiplier: Math.max(0.1, Number(e.target.value) || 1.25) })}
                className="editorial-input font-mono-num w-full h-8 text-right text-xs"
              />
            </label>
          </div>
        </div>

        {/* Cumulative Discounted Cash Flow Chart */}
        <div className="editorial-card p-4 lg:col-span-7 flex flex-col">
          <div className="mb-3">
            <h2 className="font-serif-editorial text-xl leading-tight">
              Cumulative Discounted Cash Flow Curve
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Annual net cash flows vs. cumulative discounted value (payback crossover at $0)
            </p>
          </div>

          <div className="h-[310px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="year" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} />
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
                  formatter={(v: number, name: string) => [formatMoney(v, cur), name]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="var(--border-strong)" strokeDasharray="4 4" />
                <Bar dataKey="netFlow" name="Annual Net Cash Flow" fill="#34D399" radius={[3, 3, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="cumulativeDiscountedFlow"
                  name="Cumul. Discounted CF"
                  stroke="#0F5132"
                  strokeWidth={2.5}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bear / Base / Bull Sensitivity Table */}
      {result && (
        <section className="editorial-card overflow-hidden">
          <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Bear / Base / Bull Capital Sensitivity
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="editorial-table">
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th className="text-right">NPV ({cur})</th>
                  <th className="text-right">IRR %</th>
                  <th className="text-right">Simple Payback</th>
                  <th className="text-right">Discounted Payback</th>
                  <th className="text-right">Profitability Index</th>
                  <th className="text-right">ROI %</th>
                  <th className="text-right">Total Net Benefit</th>
                </tr>
              </thead>
              <tbody>
                {[result.bear, result.base, result.bull].map((sc) => (
                  <tr key={sc.scenario}>
                    <td className="font-semibold uppercase">{sc.scenario}</td>
                    <td
                      className="text-right font-mono-num font-semibold"
                      style={{ color: sc.npv >= 0 ? 'var(--accent)' : 'var(--crimson)' }}
                    >
                      {formatMoney(sc.npv, cur)}
                    </td>
                    <td className="text-right font-mono-num">
                      {sc.irrPct !== null ? formatPct(sc.irrPct, 1) : 'N/A'}
                    </td>
                    <td className="text-right font-mono-num">
                      {sc.simplePaybackYears !== null ? `${sc.simplePaybackYears.toFixed(2)} yrs` : 'N/A'}
                    </td>
                    <td className="text-right font-mono-num">
                      {sc.discountedPaybackYears !== null ? `${sc.discountedPaybackYears.toFixed(2)} yrs` : 'N/A'}
                    </td>
                    <td className="text-right font-mono-num">{sc.profitabilityIndex.toFixed(2)}x</td>
                    <td className="text-right font-mono-num">{formatPct(sc.roiPct, 1)}</td>
                    <td className="text-right font-mono-num">{formatMoney(sc.totalNetBenefit, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
