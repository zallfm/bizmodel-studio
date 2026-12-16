/**
 * Risk & Sensitivity Workbench: Seeded Monte Carlo, Tornado Sensitivity, 2D 5x5 Matrix, & Goal-Seek Solver.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import { Check, Play, Target } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BusinessModel,
  GoalSeekResult,
  GoalSeekTargetMetric,
  MonteCarloResult,
  ProjectionResult,
  ScenarioName,
  SensitivityMatrixResult,
  SensitivityTargetMetric,
  TornadoDriverKey,
  TornadoItem,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import { formatCompactMoney, formatMoney, formatPct } from '../../utils/format.js';

export interface RiskSimulationWorkbenchProps {
  model: BusinessModel;
  projection: ProjectionResult;
  scenario: ScenarioName;
  onApplyGoalSeekDriver: (driver: TornadoDriverKey, value: number) => void;
}

const DRIVER_OPTIONS: { key: TornadoDriverKey; label: string; shortLabel: string }[] = [
  { key: 'monthlyNewCustomers', label: 'New Customers / Mo', shortLabel: 'New Cust / Mo' },
  { key: 'monthlyCustomerGrowthRatePct', label: 'Acquisition Growth (%)', shortLabel: 'Acq. Growth %' },
  { key: 'monthlyLogoChurnRatePct', label: 'Monthly Logo Churn (%)', shortLabel: 'Logo Churn %' },
  { key: 'monthlyExpansionRatePct', label: 'Monthly Expansion (%)', shortLabel: 'Expansion %' },
  { key: 'priceMultiplier', label: 'Price Multiplier (x)', shortLabel: 'Price Mult (x)' },
  { key: 'cac', label: 'Customer Acquisition Cost', shortLabel: 'CAC' },
  { key: 'cogsPctOfRevenue', label: 'COGS (% of Revenue)', shortLabel: 'COGS %' },
];

const CONCISE_DRIVER_LABELS: Record<TornadoDriverKey, string> = {
  monthlyNewCustomers: 'New Cust / Mo',
  monthlyCustomerGrowthRatePct: 'Acq. Growth %',
  monthlyLogoChurnRatePct: 'Logo Churn %',
  monthlyExpansionRatePct: 'Expansion %',
  priceMultiplier: 'Price Mult (x)',
  cac: 'CAC',
  cogsPctOfRevenue: 'COGS %',
};

const METRIC_OPTIONS: { key: SensitivityTargetMetric; label: string }[] = [
  { key: 'endingArr', label: 'Ending ARR' },
  { key: 'endingCash', label: 'Ending Cash' },
  { key: 'ltvToCac', label: 'LTV : CAC' },
  { key: 'breakEvenMonth', label: 'Break-Even Month' },
];

function formatMetricCell(value: number | null, metric: SensitivityTargetMetric, cur: string): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  if (metric === 'endingArr' || metric === 'endingCash') {
    return formatCompactMoney(value, cur);
  }
  if (metric === 'ltvToCac') {
    return `${value.toFixed(2)}x`;
  }
  return `M${Math.round(value)}`;
}

function formatDriverValue(value: number, driver: TornadoDriverKey, cur: string): string {
  if (driver === 'priceMultiplier') return `${value.toFixed(2)}x`;
  if (driver === 'cac') return formatMoney(value, cur);
  if (driver === 'monthlyNewCustomers') return value.toFixed(1);
  return `${value.toFixed(2)}%`;
}

function computeDefaultGoalSeekTarget(
  metric: GoalSeekTargetMetric,
  projection: ProjectionResult,
): number {
  switch (metric) {
    case 'endingArr':
      return Math.round(Math.max(100_000, projection.metrics.endingArr * 1.25));
    case 'endingCash':
      return Math.round(Math.max(500_000, projection.endingCash * 1.25));
    case 'ltvToCac':
      return 5;
    case 'breakEvenMonth':
      return 18;
  }
}

export function RiskSimulationWorkbench({
  model,
  projection,
  scenario,
  onApplyGoalSeekDriver,
}: RiskSimulationWorkbenchProps) {
  const cur = model.metadata.currency;

  // Monte Carlo state
  const [mcRuns, setMcRuns] = useState(1000);
  const [mcSeed, setMcSeed] = useState(42);
  const [mcResult, setMcResult] = useState<MonteCarloResult | null>(null);
  const [mcLoading, setMcLoading] = useState(false);
  const [fanMode, setFanMode] = useState<'arr' | 'cash'>('arr');

  // Tornado state
  const [tornadoMetric, setTornadoMetric] = useState<SensitivityTargetMetric>('endingArr');
  const [tornadoSwingPct, setTornadoSwingPct] = useState(20);
  const [tornadoItems, setTornadoItems] = useState<TornadoItem[]>([]);
  const [tornadoLoading, setTornadoLoading] = useState(false);

  // 2D Matrix state
  const [rowDriver, setRowDriver] = useState<TornadoDriverKey>('monthlyLogoChurnRatePct');
  const [colDriver, setColDriver] = useState<TornadoDriverKey>('priceMultiplier');
  const [matrixMetric, setMatrixMetric] = useState<SensitivityTargetMetric>('endingArr');
  const [matrixResult, setMatrixResult] = useState<SensitivityMatrixResult | null>(null);
  const [matrixLoading, setMatrixLoading] = useState(false);

  // Goal-Seek state
  const [gsDriver, setGsDriver] = useState<TornadoDriverKey>('priceMultiplier');
  const [gsMetric, setGsMetric] = useState<GoalSeekTargetMetric>('endingArr');
  const [gsTargetValue, setGsTargetValue] = useState<number>(() =>
    computeDefaultGoalSeekTarget('endingArr', projection),
  );
  const [gsResult, setGsResult] = useState<GoalSeekResult | null>(null);
  const [gsError, setGsError] = useState<string | null>(null);
  const [gsLoading, setGsLoading] = useState(false);
  const [gsApplied, setGsApplied] = useState(false);

  // Smart Goal-Seek Target Sync on model or metric change (never clobbers manual typing)
  const [syncedGoalKey, setSyncedGoalKey] = useState<string>(
    projection.modelId === model.metadata.id ? `${model.metadata.id}:endingArr` : '',
  );
  const targetGoalKey =
    projection.modelId === model.metadata.id ? `${model.metadata.id}:${gsMetric}` : '';
  if (targetGoalKey && syncedGoalKey !== targetGoalKey) {
    setSyncedGoalKey(targetGoalKey);
    setGsTargetValue(computeDefaultGoalSeekTarget(gsMetric, projection));
    setGsResult(null);
    setGsError(null);
    setGsApplied(false);
  }

  const runMc = async () => {
    setMcLoading(true);
    try {
      const res = await api.simulateMonteCarlo(model.metadata.id, {
        iterations: mcRuns,
        seed: mcSeed,
        scenario,
      });
      setMcResult(res);
    } finally {
      setMcLoading(false);
    }
  };

  const runTornado = async () => {
    setTornadoLoading(true);
    try {
      const res = await api.simulateTornado(model.metadata.id, {
        swingPct: tornadoSwingPct,
        targetMetric: tornadoMetric,
        scenario,
      });
      setTornadoItems(res.items);
    } finally {
      setTornadoLoading(false);
    }
  };

  const runMatrix = async () => {
    setMatrixLoading(true);
    try {
      const res = await api.simulateMatrix(model.metadata.id, {
        rowDriver,
        colDriver,
        targetMetric: matrixMetric,
        steps: 5,
        scenario,
      });
      setMatrixResult(res);
    } finally {
      setMatrixLoading(false);
    }
  };

  // Auto-run Monte Carlo on model or scenario change
  useEffect(() => {
    let cancelled = false;
    setMcLoading(true);
    api
      .simulateMonteCarlo(model.metadata.id, { iterations: mcRuns, seed: mcSeed, scenario })
      .then((mc) => {
        if (!cancelled) setMcResult(mc);
      })
      .finally(() => {
        if (!cancelled) setMcLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.metadata.id, model.metadata.updatedAt, scenario]);

  // Auto-rerun Tornado whenever model, scenario, or target metric changes
  useEffect(() => {
    let cancelled = false;
    setTornadoLoading(true);
    api
      .simulateTornado(model.metadata.id, {
        swingPct: tornadoSwingPct,
        targetMetric: tornadoMetric,
        scenario,
      })
      .then((tor) => {
        if (!cancelled) setTornadoItems(tor.items);
      })
      .finally(() => {
        if (!cancelled) setTornadoLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.metadata.id, model.metadata.updatedAt, scenario, tornadoMetric]);

  // Auto-rerun 2D Matrix whenever model, scenario, drivers, or target metric changes
  useEffect(() => {
    let cancelled = false;
    setMatrixLoading(true);
    api
      .simulateMatrix(model.metadata.id, {
        rowDriver,
        colDriver,
        targetMetric: matrixMetric,
        steps: 5,
        scenario,
      })
      .then((mat) => {
        if (!cancelled) setMatrixResult(mat);
      })
      .finally(() => {
        if (!cancelled) setMatrixLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.metadata.updatedAt, scenario, rowDriver, colDriver, matrixMetric]);

  const handleGoalSeek = async () => {
    setGsLoading(true);
    setGsError(null);
    setGsApplied(false);
    try {
      const res = await api.simulateGoalSeek(model.metadata.id, {
        driver: gsDriver,
        targetMetric: gsMetric,
        targetValue: gsTargetValue,
        scenario,
      });
      setGsResult(res);
    } catch (err) {
      setGsResult(null);
      setGsError(err instanceof Error ? err.message : 'Goal-Seek could not converge within bounds');
    } finally {
      setGsLoading(false);
    }
  };

  // True 36-Month Monte Carlo Time-Series Fan Data (M1..M36)
  const monthlyFanData = useMemo(() => {
    if (!mcResult?.monthlyFan || mcResult.monthlyFan.length === 0) return [];
    return mcResult.monthlyFan.map((pt) => ({
      monthLabel: `M${pt.month}`,
      p10: fanMode === 'arr' ? pt.arrP10 : pt.cashP10,
      p50: fanMode === 'arr' ? pt.arrP50 : pt.cashP50,
      p90: fanMode === 'arr' ? pt.arrP90 : pt.cashP90,
    }));
  }, [mcResult, fanMode]);

  const tornadoChartData = useMemo(
    () =>
      tornadoItems.map((item) => ({
        label: CONCISE_DRIVER_LABELS[item.driver] ?? item.label,
        fullLabel: item.label,
        lowDelta: Number((item.lowOutput - item.baseOutput).toFixed(2)),
        highDelta: Number((item.highOutput - item.baseOutput).toFixed(2)),
        lowOutput: item.lowOutput,
        highOutput: item.highOutput,
        baseOutput: item.baseOutput,
      })),
    [tornadoItems],
  );

  const matrixBounds = useMemo(() => {
    if (!matrixResult) return { min: 0, max: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const row of matrixResult.matrix) {
      for (const cell of row) {
        if (cell !== null && Number.isFinite(cell)) {
          if (cell < min) min = cell;
          if (cell > max) max = cell;
        }
      }
    }
    return { min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 1 };
  }, [matrixResult]);

  const matrixCellStyle = (val: number | null) => {
    if (val === null) return { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-faint)' };
    const span = Math.max(1e-6, matrixBounds.max - matrixBounds.min);
    let ratio = (val - matrixBounds.min) / span;
    if (matrixMetric === 'breakEvenMonth') {
      ratio = 1 - ratio;
    }
    if (ratio >= 0.66) return { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' };
    if (ratio >= 0.33) return { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' };
    return { backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)' };
  };

  return (
    <div className="space-y-4">
      {/* 1. Monte Carlo Simulation */}
      <section className="editorial-card p-4 space-y-4 overflow-visible">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Seeded Mulberry32 Monte Carlo Simulation
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Stochastic sampling across configured Triangular / Normal / LogNormal driver distributions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              Runs
              <input
                type="number"
                step="1"
                min={50}
                max={10000}
                value={mcRuns}
                onChange={(e) => setMcRuns(Math.min(10000, Math.max(50, Math.round(Number(e.target.value) || 50))))}
                className="editorial-input font-mono-num w-20 h-7 text-right text-xs"
              />
            </label>
            <label className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              Seed
              <input
                type="number"
                step="1"
                value={mcSeed}
                onChange={(e) => setMcSeed(Math.round(Number(e.target.value) || 1))}
                className="editorial-input font-mono-num w-16 h-7 text-right text-xs"
              />
            </label>
            <button
              type="button"
              onClick={runMc}
              disabled={mcLoading}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{mcLoading ? 'Running...' : 'Run Simulation'}</span>
            </button>
          </div>
        </div>

        {mcResult && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Cash-Out Probability
                </div>
                <div
                  className="font-mono-num text-2xl font-semibold mt-1"
                  style={{ color: mcResult.cashOutProbabilityPct > 25 ? 'var(--crimson)' : 'var(--accent)' }}
                >
                  {formatPct(mcResult.cashOutProbabilityPct, 1)}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  {mcResult.iterations} seeded runs (seed {mcResult.seed})
                </div>
              </div>

              <div className="p-3 rounded-lg border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Break-Even Probability
                </div>
                <div
                  className="font-mono-num text-2xl font-semibold mt-1"
                  style={{ color: mcResult.breakEvenProbabilityPct >= 50 ? 'var(--accent)' : 'var(--amber)' }}
                >
                  {formatPct(mcResult.breakEvenProbabilityPct, 1)}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  Achieves EBITDA &ge; 0 in horizon
                </div>
              </div>

              <div className="p-3 rounded-lg border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>
                  P50 Ending ARR
                </div>
                <div className="font-mono-num text-2xl font-semibold mt-1">
                  {formatCompactMoney(mcResult.endingArr.p50 ?? 0, cur)}
                </div>
                <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  P10 {formatCompactMoney(mcResult.endingArr.p10 ?? 0, cur)} – P90 {formatCompactMoney(mcResult.endingArr.p90 ?? 0, cur)}
                </div>
              </div>

              <div className="p-3 rounded-lg border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <div className="text-[11px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>
                  P50 Ending Cash
                </div>
                <div className="font-mono-num text-2xl font-semibold mt-1">
                  {formatCompactMoney(mcResult.endingCash.p50 ?? 0, cur)}
                </div>
                <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  P10 {formatCompactMoney(mcResult.endingCash.p10 ?? 0, cur)} – P90 {formatCompactMoney(mcResult.endingCash.p90 ?? 0, cur)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 overflow-visible">
              {/* 36-Month P10/P50/P90 Time-Series Fan Chart */}
              <div className="overflow-visible">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    {mcResult.monthlyFan?.length ?? 36}-Month P10–P90 Time-Series Fan ({fanMode === 'arr' ? 'ARR' : 'Cash'})
                  </h3>
                  <div
                    role="group"
                    aria-label="Monte Carlo Fan Metric"
                    className="inline-flex rounded-md p-0.5 border text-[11px]"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
                  >
                    {([
                      ['arr', 'ARR Fan'],
                      ['cash', 'Cash Fan'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFanMode(key)}
                        className="px-2 py-0.5 rounded font-medium cursor-pointer"
                        style={{
                          backgroundColor: fanMode === key ? 'var(--accent)' : 'transparent',
                          color: fanMode === key ? 'var(--accent-contrast)' : 'var(--text-muted)',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-[240px] overflow-visible">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={monthlyFanData} margin={{ top: 22, right: 16, left: 4, bottom: 4 }}>
                      <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="monthLabel"
                        tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                        interval={Math.max(0, Math.floor(monthlyFanData.length / 7) - 1)}
                      />
                      <YAxis
                        tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                        tickFormatter={(v: number) => formatCompactMoney(v, cur)}
                        width={68}
                      />
                      <Tooltip
                        wrapperStyle={{ zIndex: 40 }}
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
                      {fanMode === 'cash' && <ReferenceLine y={0} stroke="#B91C1C" strokeDasharray="3 3" />}
                      <Area
                        type="monotone"
                        dataKey="p90"
                        name={fanMode === 'arr' ? 'ARR P90 (Upside)' : 'Cash P90 (Upside)'}
                        stroke="#34D399"
                        fill="#34D399"
                        fillOpacity={0.16}
                        strokeWidth={1.8}
                        strokeDasharray="3 3"
                      />
                      <Area
                        type="monotone"
                        dataKey="p50"
                        name={fanMode === 'arr' ? 'ARR P50 (Median)' : 'Cash P50 (Median)'}
                        stroke="#0F5132"
                        fill="#0F5132"
                        fillOpacity={0.22}
                        strokeWidth={2.4}
                      />
                      <Area
                        type="monotone"
                        dataKey="p10"
                        name={fanMode === 'arr' ? 'ARR P10 (Downside)' : 'Cash P10 (Downside)'}
                        stroke="#B91C1C"
                        fill="#B91C1C"
                        fillOpacity={0.08}
                        strokeWidth={1.8}
                        strokeDasharray="3 3"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* ARR Frequency Histogram */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)' }}>
                  Ending ARR Frequency Distribution
                </h3>
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(mcResult.arrHistogram ?? []).map((b) => ({
                        bucket: `${formatCompactMoney(b.start, cur)}`,
                        frequencyPct: b.frequencyPct,
                        count: b.count,
                      }))}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="bucket"
                        minTickGap={18}
                        interval="preserveStartEnd"
                        tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                      />
                      <YAxis tickFormatter={(v: number) => `${v}%`} tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} width={42} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                          borderRadius: 8,
                          fontSize: 12,
                          fontFamily: 'JetBrains Mono, monospace',
                        }}
                        formatter={(v: number) => [`${v.toFixed(1)}%`, 'Probability']}
                      />
                      <Bar dataKey="frequencyPct" name="Frequency %" fill="#0F5132" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* 2. Tornado Sensitivity & 2D 5x5 Sensitivity Matrix */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Tornado */}
        <div className="editorial-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                7-Driver Tornado Sensitivity
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Downside vs. upside swing sorted by absolute impact
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={tornadoMetric}
                onChange={(e) => setTornadoMetric(e.target.value as SensitivityTargetMetric)}
                className="editorial-input h-7 text-xs"
              >
                {METRIC_OPTIONS.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                min={1}
                max={80}
                value={tornadoSwingPct}
                onChange={(e) => setTornadoSwingPct(Math.max(1, Number(e.target.value) || 20))}
                className="editorial-input font-mono-num w-14 h-7 text-right text-xs"
                title="Swing %"
              />
              <button type="button" onClick={runTornado} disabled={tornadoLoading} className="editorial-btn h-7 text-xs">
                {tornadoLoading ? '...' : 'Update'}
              </button>
            </div>
          </div>

          <div className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tornadoChartData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  minTickGap={24}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  tickFormatter={(v: number) =>
                    tornadoMetric === 'endingArr' || tornadoMetric === 'endingCash'
                      ? formatCompactMoney(v, cur)
                      : v.toFixed(1)
                  }
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={116}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  labelFormatter={(label, payload) =>
                    String((payload?.[0]?.payload as { fullLabel?: string } | undefined)?.fullLabel ?? label)
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine x={0} stroke="var(--border-strong)" />
                <Bar dataKey="lowDelta" name={`-${tornadoSwingPct}% Driver`}>
                  {tornadoChartData.map((_, i) => (
                    <Cell key={`low-${i}`} fill="#B91C1C" />
                  ))}
                </Bar>
                <Bar dataKey="highDelta" name={`+${tornadoSwingPct}% Driver`}>
                  {tornadoChartData.map((_, i) => (
                    <Cell key={`high-${i}`} fill="#0F5132" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2D Sensitivity Matrix 5x5 */}
        <div className="editorial-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                2D Sensitivity Matrix (5&times;5)
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Cross-driver outcome heatmap
              </p>
            </div>
            <button type="button" onClick={runMatrix} disabled={matrixLoading} className="editorial-btn h-7 text-xs">
              {matrixLoading ? 'Computing...' : 'Run 5x5 Grid'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-[11px] space-y-1 min-w-0">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Row Driver</span>
              <select
                aria-label="Row Driver"
                value={rowDriver}
                onChange={(e) => setRowDriver(e.target.value as TornadoDriverKey)}
                className="editorial-input w-full h-8 text-xs truncate"
              >
                {DRIVER_OPTIONS.map((d) => (
                  <option key={d.key} value={d.key}>{d.shortLabel}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] space-y-1 min-w-0">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Col Driver</span>
              <select
                aria-label="Column Driver"
                value={colDriver}
                onChange={(e) => setColDriver(e.target.value as TornadoDriverKey)}
                className="editorial-input w-full h-8 text-xs truncate"
              >
                {DRIVER_OPTIONS.map((d) => (
                  <option key={d.key} value={d.key}>{d.shortLabel}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] space-y-1 min-w-0">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Target Metric</span>
              <select
                aria-label="Matrix Target Metric"
                value={matrixMetric}
                onChange={(e) => setMatrixMetric(e.target.value as SensitivityTargetMetric)}
                className="editorial-input w-full h-8 text-xs truncate"
              >
                {METRIC_OPTIONS.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
            </label>
          </div>

          {matrixResult && (
            <div className="overflow-x-auto">
              <table className="editorial-table">
                <thead>
                  <tr>
                    <th className="text-xs">Row \ Col</th>
                    {matrixResult.colValues.map((cv, idx) => (
                      <th key={idx} className="text-right font-mono-num">
                        {formatDriverValue(cv, matrixResult.colDriver, cur)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrixResult.rowValues.map((rv, rIdx) => (
                    <tr key={rIdx}>
                      <td className="font-mono-num font-semibold whitespace-nowrap">
                        {formatDriverValue(rv, matrixResult.rowDriver, cur)}
                      </td>
                      {(matrixResult.matrix[rIdx] ?? []).map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="text-right font-mono-num font-medium"
                          style={matrixCellStyle(cell)}
                        >
                          {formatMetricCell(cell, matrixResult.targetMetric, cur)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 3. Goal-Seek Interactive Solver */}
      <section className="editorial-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Goal-Seek Interactive Solver (Bounded Bisection)
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Solve for the exact driver level needed to hit a target financial KPI and apply it to your live model
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <label className="text-xs space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Driver to Solve</span>
            <select
              value={gsDriver}
              onChange={(e) => setGsDriver(e.target.value as TornadoDriverKey)}
              className="editorial-input w-full h-8 text-xs"
            >
              {DRIVER_OPTIONS.map((d) => (
                <option key={d.key} value={d.key}>{d.label}</option>
              ))}
            </select>
          </label>

          <label className="text-xs space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Target KPI</span>
            <select
              value={gsMetric}
              onChange={(e) => setGsMetric(e.target.value as GoalSeekTargetMetric)}
              className="editorial-input w-full h-8 text-xs"
            >
              {METRIC_OPTIONS.map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </label>

          <label className="text-xs space-y-1">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Target Value</span>
            <input
              type="number"
              step="any"
              value={gsTargetValue}
              onChange={(e) => setGsTargetValue(Number(e.target.value) || 0)}
              className="editorial-input font-mono-num w-full h-8 text-right text-xs"
            />
          </label>

          <button
            type="button"
            onClick={handleGoalSeek}
            disabled={gsLoading}
            className="editorial-btn editorial-btn-primary h-8 text-xs"
          >
            <Target className="w-3.5 h-3.5" />
            <span>{gsLoading ? 'Solving...' : 'Solve Goal-Seek'}</span>
          </button>
        </div>

        {gsError && (
          <div
            className="text-xs px-3 py-2 rounded border"
            style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
          >
            {gsError}
          </div>
        )}

        {gsResult && (
          <div
            className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }}
          >
            <div className="space-y-0.5 text-xs">
              <div className="font-semibold" style={{ color: 'var(--accent)' }}>
                {gsResult.converged ? 'Converged Solution Found' : 'Best Approximation (Bounds Reached)'} in {gsResult.iterations} iterations
              </div>
              <div className="font-mono-num">
                Required <strong>{DRIVER_OPTIONS.find((d) => d.key === gsResult.driver)?.label}</strong>:{' '}
                <strong className="text-sm">{formatDriverValue(gsResult.solvedDriverValue, gsResult.driver, cur)}</strong>{' '}
                (achieves {formatMetricCell(gsResult.achievedValue, gsResult.targetMetric, cur)}, error {gsResult.errorPct.toFixed(2)}%)
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onApplyGoalSeekDriver(gsResult.driver, gsResult.solvedDriverValue);
                setGsApplied(true);
              }}
              className="editorial-btn editorial-btn-primary h-8 text-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{gsApplied ? 'Applied to Live Drivers' : 'Apply to Model'}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
