/**
 * Overview Workbench: 6 KPI Cards, Stacked ARR Bridge, Cash & Runway Trajectory, and 18-Rule Linter.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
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
  BusinessModel,
  LintRuleResult,
  ModelLintReport,
  ProjectionResult,
} from '../../../domain/types.js';
import {
  formatCompactMoney,
  formatMoney,
  formatMultiple,
  formatPct,
} from '../../utils/format.js';

export interface OverviewWorkbenchProps {
  model: BusinessModel;
  projection: ProjectionResult;
  lint: ModelLintReport;
}

type LintFilter = 'all' | 'failed' | 'passed';

function badgeStyle(tone: 'emerald' | 'amber' | 'crimson' | 'neutral') {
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

export function OverviewWorkbench({ model, projection, lint }: OverviewWorkbenchProps) {
  const [linterExpanded, setLinterExpanded] = useState(true);
  const [lintFilter, setLintFilter] = useState<LintFilter>('all');

  const cur = model.metadata.currency;
  const m = projection.metrics;

  const arrBridgeData = useMemo(
    () =>
      projection.cohortRows.map((c) => ({
        monthLabel: `M${c.month}`,
        newArr: Math.round(c.newMrr * 12),
        expansionArr: Math.round(c.expansionMrr * 12),
        churnContractionArr: -Math.round((c.churnedMrr + c.contractionMrr) * 12),
        endingArr: Math.round(c.endingArr),
      })),
    [projection.cohortRows],
  );

  const cashTrajectoryData = useMemo(
    () =>
      projection.monthlyRows.map((r) => ({
        month: r.month,
        monthLabel: `M${r.month}`,
        endingCash: Math.round(r.endingCash),
        deferredRevenue: Math.round(r.endingDeferredRevenue),
        operatingCashFlow: Math.round(r.operatingCashFlow),
      })),
    [projection.monthlyRows],
  );

  const filteredRules = useMemo<LintRuleResult[]>(() => {
    if (lintFilter === 'failed') return lint.rules.filter((r) => !r.passed);
    if (lintFilter === 'passed') return lint.rules.filter((r) => r.passed);
    return lint.rules;
  }, [lint.rules, lintFilter]);

  const ltvTone = m.ltvToCac >= 3 ? 'emerald' : m.ltvToCac >= 2 ? 'amber' : 'crimson';
  const runwayTone =
    projection.cashOutMonth !== null
      ? 'crimson'
      : projection.breakEvenMonth !== null
        ? 'emerald'
        : 'amber';
  const r40Tone = m.ruleOf40 >= 40 ? 'emerald' : m.ruleOf40 >= 20 ? 'amber' : 'crimson';
  const lintTone =
    lint.status === 'INVESTOR_READY'
      ? 'emerald'
      : lint.status === 'NEEDS_REVISION'
        ? 'amber'
        : 'crimson';

  return (
    <div className="space-y-4">
      {/* 6 KPI Cards */}
      <section aria-label="Board KPI Summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* 1. Ending ARR */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Ending ARR (M{projection.horizonMonths})
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded uppercase whitespace-nowrap shrink-0" style={badgeStyle('emerald')}>
              {projection.scenario}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatCompactMoney(m.endingArr, cur)}
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3 font-mono-num" style={{ color: 'var(--text-muted)' }}>
            <span>MRR {formatCompactMoney(m.endingMrr, cur)}</span>
            <span>{Math.round(m.endingCustomers)} cust</span>
          </div>
        </div>

        {/* 2. Cash Runway / Cash-Out */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {projection.cashOutMonth !== null ? 'Cash-Out Cliff' : 'Cash Runway'}
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap shrink-0" style={badgeStyle(runwayTone)}>
              {projection.cashOutMonth !== null
                ? `M${projection.cashOutMonth}`
                : projection.runwayMonths !== null
                  ? `${projection.runwayMonths} mo`
                  : 'Self-Sustaining'}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatCompactMoney(projection.endingCash, cur)}
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3 font-mono-num" style={{ color: 'var(--text-muted)' }}>
            <span>
              BEP: {projection.breakEvenMonth !== null ? `M${projection.breakEvenMonth}` : 'Beyond'}
            </span>
            <span>Burn {formatCompactMoney(m.netBurnMonthly, cur)}/mo</span>
          </div>
        </div>

        {/* 3. LTV:CAC & CAC Payback */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              LTV : CAC
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0" style={badgeStyle(ltvTone)}>
              {m.cacPaybackMonths.toFixed(1)} mo payback
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatMultiple(m.ltvToCac, 'x', 2)}
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3 font-mono-num" style={{ color: 'var(--text-muted)' }}>
            <span>LTV {formatCompactMoney(m.ltv, cur)}</span>
            <span>CAC {formatCompactMoney(m.cac, cur)}</span>
          </div>
        </div>

        {/* 4. NRR & GRR */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              NRR / GRR
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(m.nrrPct >= 100 ? 'emerald' : 'amber')}
            >
              GM {formatPct(m.grossMarginPct, 1)}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatPct(m.nrrPct, 1)}
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3 font-mono-num" style={{ color: 'var(--text-muted)' }}>
            <span>GRR {formatPct(m.grrPct, 1)}</span>
            <span>ARPA {formatMoney(m.blendedArpa, cur)}</span>
          </div>
        </div>

        {/* 5. Rule of 40 & Burn Multiple */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Rule of 40
            </span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0"
              style={badgeStyle(r40Tone)}
            >
              Burn {formatMultiple(m.burnMultiple, 'x', 2)}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatPct(m.ruleOf40, 1)}
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3 font-mono-num" style={{ color: 'var(--text-muted)' }}>
            <span>Magic {m.magicNumber.toFixed(2)}</span>
            <span>Dilution {formatPct(m.totalEquityDilutionPct, 1)}</span>
          </div>
        </div>

        {/* 6. Linter Score */}
        <div className="editorial-card p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Model Linter
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded font-mono-num whitespace-nowrap shrink-0" style={badgeStyle(lintTone)}>
              Grade {lint.grade}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {lint.score}/100
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3" style={{ color: 'var(--text-muted)' }}>
            <span className="font-medium whitespace-nowrap">
              {lint.status === 'INVESTOR_READY'
                ? 'Investor Ready'
                : lint.status === 'NEEDS_REVISION'
                  ? 'Needs Revision'
                  : 'High Risk'}
            </span>
            <span className="font-mono-num shrink-0 whitespace-nowrap">
              {lint.passedCount}/{lint.rules.length} ok
            </span>
          </div>
        </div>
      </section>

      {/* Two Primary Trajectory Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Stacked ARR Bridge */}
        <div className="editorial-card p-4">
          <div className="flex items-start justify-between gap-2 min-h-[44px] mb-3">
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                Monthly ARR Bridge & Momentum
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                New ARR, expansion, and churn/contraction flows vs. ending ARR
              </p>
            </div>
            <span className="font-mono-num text-xs whitespace-nowrap shrink-0" style={{ color: 'var(--text-muted)' }}>
              {projection.horizonMonths} Months
            </span>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={arrBridgeData} stackOffset="sign" maxBarSize={8} margin={{ top: 18, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="monthLabel"
                  padding={{ left: 6, right: 8 }}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  interval={Math.max(0, Math.floor(arrBridgeData.length / 7) - 1)}
                />
                <YAxis
                  yAxisId="flow"
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  tickFormatter={(v: number) => formatCompactMoney(v, cur)}
                  width={64}
                />
                <YAxis
                  yAxisId="arr"
                  orientation="right"
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  tickFormatter={(v: number) => formatCompactMoney(v, cur)}
                  width={70}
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
                <ReferenceLine yAxisId="flow" y={0} stroke="var(--border-strong)" />
                <Bar yAxisId="flow" dataKey="newArr" name="New ARR" stackId="a" maxBarSize={8} fill="#0F5132" radius={[2, 2, 0, 0]} />
                <Bar yAxisId="flow" dataKey="expansionArr" name="Expansion ARR" stackId="a" maxBarSize={8} fill="#34D399" radius={[2, 2, 0, 0]} />
                <Bar yAxisId="flow" dataKey="churnContractionArr" name="Churn & Contraction" stackId="a" maxBarSize={8} fill="#B91C1C" />
                <Line
                  yAxisId="arr"
                  type="monotone"
                  dataKey="endingArr"
                  name="Ending ARR"
                  stroke="#B45309"
                  strokeWidth={2.2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Cash & Runway Trajectory */}
        <div className="editorial-card p-4">
          <div className="flex items-start justify-between gap-2 min-h-[44px] mb-3">
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                Cash Balance & Deferred Revenue Trajectory
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Ending cash balance with fundraising round milestones & zero-cash cliff
              </p>
            </div>
            <span className="font-mono-num text-xs whitespace-nowrap shrink-0" style={{ color: 'var(--text-muted)' }}>
              Raised {formatCompactMoney(projection.totalFundraising, cur)}
            </span>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cashTrajectoryData} margin={{ top: 28, right: 20, left: 8, bottom: 4 }}>
                <defs>
                  <linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F5132" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#0F5132" stopOpacity={0.03} />
                  </linearGradient>
                  <linearGradient id="defFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#B45309" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#B45309" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  interval={Math.max(0, Math.floor(cashTrajectoryData.length / 7) - 1)}
                />
                <YAxis
                  domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.18)]}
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
                <ReferenceLine
                  y={0}
                  stroke="#B91C1C"
                  strokeDasharray="4 4"
                  label={{
                    value: '$0 Cliff',
                    fill: '#B91C1C',
                    fontSize: 10,
                    position: 'insideBottomRight',
                    dy: -6,
                    dx: -4,
                  }}
                />
                {model.fundraising.map((round) => (
                  <ReferenceLine
                    key={round.id}
                    x={`M${round.month}`}
                    stroke="#0F5132"
                    strokeDasharray="3 3"
                    label={{
                      value: `${round.name} (${formatCompactMoney(round.amount, cur)})`,
                      content: (props) => {
                        const vb = (props as { viewBox?: { x?: number; y?: number } }).viewBox;
                        const vx = vb?.x ?? 0;
                        const vy = vb?.y ?? 0;
                        const anchorLeft = round.month <= 8;
                        return (
                          <text
                            x={anchorLeft ? vx + 6 : vx}
                            y={vy - 8}
                            textAnchor={anchorLeft ? 'start' : 'middle'}
                            fill="var(--accent)"
                            fontSize={10}
                            fontWeight={600}
                          >
                            {`${round.name} (${formatCompactMoney(round.amount, cur)})`}
                          </text>
                        );
                      },
                    }}
                  />
                ))}
                <Area
                  type="monotone"
                  dataKey="endingCash"
                  name="Ending Cash"
                  stroke="#0F5132"
                  strokeWidth={2.2}
                  fill="url(#cashFill)"
                />
                <Area
                  type="monotone"
                  dataKey="deferredRevenue"
                  name="Deferred Revenue"
                  stroke="#B45309"
                  strokeWidth={1.8}
                  fill="url(#defFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Expandable 18-Rule Model Linter Scorecard */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <div>
              <h2 className="font-serif-editorial text-xl leading-none">
                18-Rule Institutional Model Linter
              </h2>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                {lint.summary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="inline-flex rounded-md p-0.5 border text-xs"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
            >
              {(['all', 'failed', 'passed'] as const).map((f) => {
                const active = lintFilter === f;
                const count =
                  f === 'all'
                    ? lint.rules.length
                    : f === 'failed'
                      ? lint.failedCount
                      : lint.passedCount;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setLintFilter(f)}
                    className="px-2.5 py-1 rounded text-xs font-medium capitalize cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {f} ({count})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setLinterExpanded((prev) => !prev)}
              className="editorial-btn h-7 px-2.5 text-xs"
            >
              {linterExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Collapse</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Expand</span>
                </>
              )}
            </button>
          </div>
        </div>

        {linterExpanded && (
          <div className="overflow-x-auto">
            <table className="editorial-table">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Status</th>
                  <th>Severity</th>
                  <th>Check & Diagnostics</th>
                  <th className="text-right">Observed</th>
                  <th className="text-right">Threshold</th>
                </tr>
              </thead>
              <tbody>
                {filteredRules.map((rule) => (
                  <tr key={rule.ruleId}>
                    <td className="font-mono-num font-semibold whitespace-nowrap">{rule.ruleId}</td>
                    <td className="whitespace-nowrap">
                      {rule.passed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full" style={badgeStyle('emerald')}>
                          <CheckCircle2 className="w-3 h-3" />
                          Pass
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full"
                          style={badgeStyle(rule.severity === 'error' ? 'crimson' : 'amber')}
                        >
                          {rule.severity === 'error' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          Fail
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      <span
                        className="inline-flex items-center gap-1 text-[11px] uppercase font-semibold"
                        style={{
                          color:
                            rule.severity === 'error'
                              ? 'var(--crimson)'
                              : rule.severity === 'warning'
                                ? 'var(--amber)'
                                : 'var(--text-muted)',
                        }}
                      >
                        {rule.severity === 'info' && <Info className="w-3 h-3" />}
                        {rule.severity}
                      </span>
                    </td>
                    <td>
                      <div className="font-medium">{rule.title}</div>
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {rule.message}
                      </div>
                      {!rule.passed && (
                        <div className="text-xs mt-0.5" style={{ color: 'var(--accent)' }}>
                          Action: {rule.recommendation}
                        </div>
                      )}
                    </td>
                    <td className="text-right font-mono-num whitespace-nowrap">
                      {rule.metricValue !== undefined ? rule.metricValue.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}
                    </td>
                    <td className="text-right font-mono-num whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                      {rule.threshold !== undefined ? rule.threshold.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
