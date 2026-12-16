/**
 * Overview Workbench: 6 KPI Cards, Stacked ARR Bridge, Cash & Runway Trajectory, and 18-Rule Linter.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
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
import {
  DataTable,
  type DataTableColumn,
  type DataTableFilterGroup,
} from '../ui/DataTable.js';

export interface OverviewWorkbenchProps {
  model: BusinessModel;
  projection: ProjectionResult;
  lint: ModelLintReport;
}

const LINTER_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [5, 10, 18, 'all'];

const SEVERITY_SORT_RANK: Record<LintRuleResult['severity'], number> = {
  error: 0,
  warning: 1,
  info: 2,
};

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

  const linterColumns = useMemo<DataTableColumn<LintRuleResult>[]>(
    () => [
      {
        id: 'ruleId',
        header: 'Rule',
        sortable: true,
        sortValue: (rule) => rule.ruleId,
        searchValue: (rule) => rule.ruleId,
        cellClassName: 'font-mono-num font-semibold whitespace-nowrap',
        render: (rule) => rule.ruleId,
      },
      {
        id: 'passed',
        header: 'Status',
        sortable: true,
        sortValue: (rule) => (rule.passed ? 1 : 0),
        searchValue: (rule) => (rule.passed ? 'pass passed' : 'fail failed'),
        cellClassName: 'whitespace-nowrap',
        render: (rule) =>
          rule.passed ? (
            <span
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full"
              style={badgeStyle('emerald')}
            >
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
          ),
      },
      {
        id: 'severity',
        header: 'Severity',
        sortable: true,
        sortValue: (rule) => SEVERITY_SORT_RANK[rule.severity],
        searchValue: (rule) => rule.severity,
        cellClassName: 'whitespace-nowrap',
        render: (rule) => (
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
        ),
      },
      {
        id: 'diagnostics',
        header: 'Check & Diagnostics',
        sortable: false,
        searchValue: (rule) => `${rule.title} ${rule.message} ${rule.recommendation}`,
        render: (rule) => (
          <div>
            <div className="font-medium">{rule.title}</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {rule.message}
            </div>
            {!rule.passed && (
              <div className="text-xs mt-0.5" style={{ color: 'var(--accent)' }}>
                Action: {rule.recommendation}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'metricValue',
        header: 'Observed',
        align: 'right',
        sortable: true,
        sortValue: (rule) => rule.metricValue,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (rule) =>
          rule.metricValue !== undefined
            ? rule.metricValue.toLocaleString('en-US', { maximumFractionDigits: 2 })
            : '—',
      },
      {
        id: 'threshold',
        header: 'Threshold',
        align: 'right',
        sortable: true,
        sortValue: (rule) => rule.threshold,
        cellClassName: 'font-mono-num whitespace-nowrap',
        render: (rule) => (
          <span style={{ color: 'var(--text-muted)' }}>
            {rule.threshold !== undefined
              ? rule.threshold.toLocaleString('en-US', { maximumFractionDigits: 2 })
              : '—'}
          </span>
        ),
      },
    ],
    [],
  );

  const linterFilterGroups = useMemo<DataTableFilterGroup<LintRuleResult>[]>(
    () => [
      {
        id: 'status',
        label: 'Status',
        kind: 'pills',
        defaultValue: 'all',
        options: [
          { value: 'all', label: `All (${lint.rules.length})` },
          { value: 'failed', label: `Failed (${lint.failedCount})` },
          { value: 'passed', label: `Passed (${lint.passedCount})` },
        ],
        predicate: (rule, selected) => {
          if (selected === 'failed') return !rule.passed;
          if (selected === 'passed') return rule.passed;
          return true;
        },
      },
      {
        id: 'severity',
        label: 'Severity',
        kind: 'select',
        defaultValue: 'all',
        options: [
          { value: 'all', label: 'All Severities' },
          { value: 'error', label: 'Error' },
          { value: 'warning', label: 'Warning' },
          { value: 'info', label: 'Info' },
        ],
        predicate: (rule, selected) => (selected === 'all' ? true : rule.severity === selected),
      },
    ],
    [lint.failedCount, lint.passedCount, lint.rules.length],
  );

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
              {m.cac > 0 && m.grossMarginPct <= 0
                ? 'N/A payback'
                : m.endingArr === 0 && m.cac === 0
                  ? '— payback'
                  : `${m.cacPaybackMonths.toFixed(1)} mo payback`}
            </span>
          </div>
          <div className="font-mono-num text-2xl font-semibold mt-1.5 tracking-tight">
            {formatMultiple(m.ltvToCac, 'x', 2)}
          </div>
          <div className="text-[11px] mt-1.5 flex items-center justify-between gap-3 font-mono-num" style={{ color: 'var(--text-muted)' }}>
            <span>LTV {formatCompactMoney(m.ltv, cur)}</span>
            <span title={`Paid CAC: ${formatMoney(m.paidCac, cur)}`}>
              Loaded CAC {formatCompactMoney(m.cac, cur)}
            </span>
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
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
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
                <Bar yAxisId="flow" dataKey="newArr" name="New ARR" stackId="a" maxBarSize={8} fill="#0F5132" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                <Bar yAxisId="flow" dataKey="expansionArr" name="Expansion ARR" stackId="a" maxBarSize={8} fill="#34D399" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                <Bar yAxisId="flow" dataKey="churnContractionArr" name="Churn & Contraction" stackId="a" maxBarSize={8} fill="#B91C1C" isAnimationActive={false} />
                <Line
                  yAxisId="arr"
                  type="monotone"
                  dataKey="endingArr"
                  name="Ending ARR"
                  stroke="#B45309"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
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
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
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
                    value: `${formatMoney(0, cur)} Cliff`,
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
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="deferredRevenue"
                  name="Deferred Revenue"
                  stroke="#B45309"
                  strokeWidth={1.8}
                  fill="url(#defFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Expandable 18-Rule Model Linter Scorecard */}
      <DataTable
        rows={lint.rules}
        columns={linterColumns}
        getRowId={(r) => r.ruleId}
        title="18-Rule Institutional Model Linter"
        subtitle={lint.summary}
        headerRight={
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded font-mono-num whitespace-nowrap"
            style={badgeStyle(lintTone)}
          >
            Grade {lint.grade} · {lint.score}/100
          </span>
        }
        searchable
        searchPlaceholder="Search rules, diagnostics, or recommendations..."
        filterGroups={linterFilterGroups}
        pageSizeOptions={LINTER_PAGE_SIZE_OPTIONS}
        defaultPageSize={10}
        collapsible
        defaultExpanded={true}
        exportCsvFilename={`${model.metadata.id}-linter.csv`}
      />
    </div>
  );
}
