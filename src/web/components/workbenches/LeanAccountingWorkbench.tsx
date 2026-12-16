/**
 * Lean Startup Innovation Accounting Workbench:
 * Pivot-or-Persevere Verdict, LOFA Impact x Uncertainty Quadrant, Validation Ladder, & BML Experiments.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useState } from 'react';
import { Compass, FlaskConical, Plus, Save, Trash2 } from 'lucide-react';
import type {
  AssumptionCategory,
  BusinessModel,
  EngineOfGrowth,
  ExperimentRecord,
  ExperimentStatus,
  LeanAccountingConfig,
  LeanAccountingResult,
  LeapOfFaithAssumption,
  PivotType,
  ValidationLevel,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

export interface LeanAccountingWorkbenchProps {
  model: BusinessModel;
  onSaveModel: (nextModel: BusinessModel) => Promise<void>;
}

const ENGINE_OPTIONS: SelectOption<EngineOfGrowth>[] = [
  { value: 'sticky', label: 'Sticky' },
  { value: 'viral', label: 'Viral' },
  { value: 'paid', label: 'Paid' },
];

const CATEGORY_LABELS: Record<AssumptionCategory, string> = {
  desirability: 'Desirability',
  viability: 'Viability',
  feasibility: 'Feasibility',
  channel: 'Channel',
  pricing: 'Pricing',
};

const CATEGORY_OPTIONS: SelectOption<AssumptionCategory>[] = (
  Object.keys(CATEGORY_LABELS) as AssumptionCategory[]
).map((key) => ({
  value: key,
  label: CATEGORY_LABELS[key],
}));

const PIVOT_TYPE_OPTIONS: SelectOption<string>[] = [
  { value: '', label: 'No Pivot Type' },
  { value: 'zoom-in', label: 'Zoom-In' },
  { value: 'zoom-out', label: 'Zoom-Out' },
  { value: 'customer-segment', label: 'Customer Segment' },
  { value: 'customer-need', label: 'Customer Need' },
  { value: 'platform', label: 'Platform' },
  { value: 'business-architecture', label: 'Business Architecture' },
  { value: 'value-capture', label: 'Value Capture' },
  { value: 'engine-of-growth', label: 'Engine of Growth' },
  { value: 'channel', label: 'Channel' },
  { value: 'technology', label: 'Technology' },
];

const TORNADO_DRIVER_OPTIONS: SelectOption<string>[] = [
  { value: '', label: 'No Tornado Driver' },
  { value: 'monthlyNewCustomers', label: 'New Customers / Mo' },
  { value: 'monthlyCustomerGrowthRatePct', label: 'Acquisition Growth (%)' },
  { value: 'monthlyLogoChurnRatePct', label: 'Monthly Logo Churn (%)' },
  { value: 'monthlyExpansionRatePct', label: 'Monthly Expansion (%)' },
  { value: 'priceMultiplier', label: 'Price Multiplier (x)' },
  { value: 'cac', label: 'Customer Acquisition Cost' },
  { value: 'cogsPctOfRevenue', label: 'COGS (% of Revenue)' },
];

const EXPERIMENT_STATUS_OPTIONS: SelectOption<ExperimentStatus>[] = [
  { value: 'planned', label: 'Planned', dotColor: 'var(--text-muted)' },
  { value: 'running', label: 'Running', dotColor: 'var(--amber)' },
  { value: 'validated', label: 'Validated', dotColor: 'var(--accent)' },
  { value: 'invalidated', label: 'Invalidated', dotColor: 'var(--crimson)' },
];

export function LeanAccountingWorkbench({ model, onSaveModel }: LeanAccountingWorkbenchProps) {
  const [draft, setDraft] = useState<LeanAccountingConfig>(model.leanAccounting);
  const [report, setReport] = useState<LeanAccountingResult | null>(null);
  const [saving, setSaving] = useState(false);

  const [syncedKey, setSyncedKey] = useState(`${model.metadata.id}:${model.metadata.updatedAt}`);
  const modelKey = `${model.metadata.id}:${model.metadata.updatedAt}`;
  if (syncedKey !== modelKey) {
    setSyncedKey(modelKey);
    setDraft(model.leanAccounting);
  }

  useEffect(() => {
    let cancelled = false;
    api
      .evaluateLeanAccounting(model.metadata.id)
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch(() => {
        if (!cancelled) setReport(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.metadata.updatedAt]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveModel({
        ...model,
        leanAccounting: draft,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAssumption = () => {
    const id = `lofa-${Date.now().toString(36).slice(-4)}`;
    const next: LeapOfFaithAssumption = {
      id,
      title: 'New Leap-of-Faith Assumption',
      category: 'viability',
      statement: 'Target buyers will convert at expected CAC and retain past Month 6.',
      impact: 4,
      uncertainty: 4,
      validationLevel: 2,
      linkedDriver: 'monthlyLogoChurnRatePct',
      pivotTrigger: 'Churn > 5% for 2 consecutive cohorts',
      recommendedPivotType: 'customer-segment',
    };
    setDraft((prev) => ({ ...prev, assumptions: [...prev.assumptions, next] }));
  };

  const handleUpdateAssumption = (idx: number, patch: Partial<LeapOfFaithAssumption>) => {
    setDraft((prev) => ({
      ...prev,
      assumptions: prev.assumptions.map((a, i) => (i === idx ? { ...a, ...patch } : a)),
    }));
  };

  const handleDeleteAssumption = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      assumptions: prev.assumptions.filter((_, i) => i !== idx),
    }));
  };

  const handleAddExperiment = () => {
    const defaultAssumptionId = draft.assumptions[0]?.id ?? 'lofa-1';
    const next: ExperimentRecord = {
      id: `exp-${Date.now().toString(36).slice(-4)}`,
      assumptionId: defaultAssumptionId,
      name: 'Concierge MVP Cohort Test',
      hypothesis: '[Concierge MVP] 15 design partners complete activation within 14 days',
      metricName: 'Activation Rate %',
      baselineValue: 20,
      targetValue: 45,
      sampleSize: 30,
      status: 'planned',
    };
    setDraft((prev) => ({ ...prev, experiments: [...prev.experiments, next] }));
  };

  const handleUpdateExperiment = (idx: number, patch: Partial<ExperimentRecord>) => {
    setDraft((prev) => ({
      ...prev,
      experiments: prev.experiments.map((ex, i) => (i === idx ? { ...ex, ...patch } : ex)),
    }));
  };

  const handleDeleteExperiment = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      experiments: prev.experiments.filter((_, i) => i !== idx),
    }));
  };

  const scoredById = new Map(report?.scoredAssumptions.map((s) => [s.id, s]) ?? []);

  const pivotRec = report?.pivotRecommendation;
  const verdictTone =
    pivotRec?.decision === 'PERSEVERE'
      ? { bg: 'var(--accent-soft)', fg: 'var(--accent)' }
      : pivotRec?.decision === 'TUNE_ENGINE'
        ? { bg: 'var(--amber-soft)', fg: 'var(--amber)' }
        : { bg: 'var(--crimson-soft)', fg: 'var(--crimson)' };

  return (
    <div className="space-y-4">
      {/* 1. Pivot-or-Persevere Verdict Banner */}
      {pivotRec && (
        <section
          className="editorial-card p-4 border-l-4 flex flex-wrap items-start justify-between gap-4"
          style={{ borderLeftColor: verdictTone.fg }}
        >
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{ backgroundColor: verdictTone.bg, color: verdictTone.fg }}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>{pivotRec.decision.replace('_', ' ')}</span>
              </span>
              <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                Confidence {pivotRec.confidenceScore}%
              </span>
              {pivotRec.recommendedPivots.map((p) => (
                <span
                  key={p}
                  className="text-[11px] font-medium px-2 py-0.5 rounded border"
                  style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-subtle)' }}
                >
                  Pivot: {p}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Diagnostic Signals</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {pivotRec.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Next Actions</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {pivotRec.nextActions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* North Star & Engine of Growth quick editor */}
          <div className="p-3 rounded-lg border space-y-2 w-full sm:w-72 shrink-0" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
                Engine &amp; North Star
              </span>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="editorial-btn editorial-btn-primary h-6 px-2 text-[11px]"
              >
                <Save className="w-3 h-3" />
                <span>{saving ? '...' : 'Save'}</span>
              </button>
            </div>
            <input
              type="text"
              value={draft.northStarMetricName}
              onChange={(e) => setDraft((p) => ({ ...p, northStarMetricName: e.target.value }))}
              placeholder="North Star Metric"
              className="editorial-input w-full h-7 text-xs"
            />
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="any"
                value={draft.northStarTarget}
                onChange={(e) => setDraft((p) => ({ ...p, northStarTarget: Number(e.target.value) || 0 }))}
                className="editorial-input font-mono-num w-1/2 h-7 text-right text-xs"
                title="North Star Target"
              />
              <div className="w-1/2">
                <EditorialSelect
                  ariaLabel="Engine of Growth"
                  value={draft.engineOfGrowth}
                  options={ENGINE_OPTIONS}
                  onChange={(engineOfGrowth) => setDraft((p) => ({ ...p, engineOfGrowth }))}
                  size="sm"
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. Impact x Uncertainty LOFA Quadrant + Ladder Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="editorial-card p-4 lg:col-span-8 space-y-3">
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Impact &times; Uncertainty LOFA Quadrant
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              High-impact, high-uncertainty assumptions (top-right) demand immediate Build-Measure-Learn validation
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { title: 'High Impact / Low Uncertainty (Monitor)', filter: (a: LeapOfFaithAssumption) => a.impact >= 3 && a.uncertainty < 3, tone: 'var(--bg-subtle)' },
              { title: 'High Impact / High Uncertainty (Validate First!)', filter: (a: LeapOfFaithAssumption) => a.impact >= 3 && a.uncertainty >= 3, tone: 'var(--crimson-soft)' },
              { title: 'Low Impact / Low Uncertainty (Defer)', filter: (a: LeapOfFaithAssumption) => a.impact < 3 && a.uncertainty < 3, tone: 'var(--bg-subtle)' },
              { title: 'Low Impact / High Uncertainty (Watch)', filter: (a: LeapOfFaithAssumption) => a.impact < 3 && a.uncertainty >= 3, tone: 'var(--amber-soft)' },
            ].map((quad) => {
              const items = draft.assumptions.filter(quad.filter);
              return (
                <div
                  key={quad.title}
                  className="p-3 rounded-lg border min-h-[120px] space-y-1.5"
                  style={{ borderColor: 'var(--border)', backgroundColor: quad.tone }}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-primary)' }}>
                    {quad.title}
                  </div>
                  {items.length === 0 ? (
                    <div className="text-xs italic" style={{ color: 'var(--text-faint)' }}>None</div>
                  ) : (
                    items.map((a) => {
                      const scored = scoredById.get(a.id);
                      return (
                        <div
                          key={a.id}
                          className="p-1.5 rounded border text-xs flex items-center justify-between gap-2"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                        >
                          <span className="font-medium truncate">{a.title}</span>
                          <span className="font-mono-num text-[10px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                            L{a.validationLevel}/5 • Risk {scored?.riskScore ?? a.impact * a.uncertainty * (6 - a.validationLevel)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="editorial-card p-4 lg:col-span-4 space-y-3">
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Validation Ladder &amp; BML Pulse
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Evidence depth (1 = Gut, 5 = Paid Cohorts)
            </p>
          </div>

          {report && (
            <div className="space-y-2 text-xs">
              {(
                [
                  ['Level 1 (Hypothesis / Opinion)', report.validationLadder.level1],
                  ['Level 2 (Customer Discovery)', report.validationLadder.level2],
                  ['Level 3 (Smoke / Prototype)', report.validationLadder.level3],
                  ['Level 4 (Concierge / Paid Pilot)', report.validationLadder.level4],
                  ['Level 5 (Scaled Retention)', report.validationLadder.level5],
                ] as const
              ).map(([label, count]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                  <span className="font-mono-num font-semibold px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                    {count}
                  </span>
                </div>
              ))}
              <div className="pt-2 border-t flex items-center justify-between font-semibold" style={{ borderColor: 'var(--border)' }}>
                <span>Average Evidence Level</span>
                <span className="font-mono-num" style={{ color: 'var(--accent)' }}>
                  {report.validationLadder.averageLevel.toFixed(2)} / 5
                </span>
              </div>
              <div className="pt-2 border-t flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Experiments Validated Rate</span>
                <span className="font-mono-num font-semibold">
                  {report.experimentSummary.validatedRatePct.toFixed(0)}% ({report.experimentSummary.validated}/{report.experimentSummary.total})
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Leap-of-Faith Assumptions Full CRUD */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Leap-of-Faith Assumptions (LOFA) Register
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Score impact &amp; uncertainty (1–5), assign Validation Ladder evidence (L1–L5), and link Tornado drivers
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleAddAssumption} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Assumption</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Lean Plan'}</span>
            </button>
          </div>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {draft.assumptions.map((a, idx) => {
            const scored = scoredById.get(a.id);
            return (
              <div key={a.id} className="p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                    <input
                      type="text"
                      value={a.title}
                      onChange={(e) => handleUpdateAssumption(idx, { title: e.target.value })}
                      className="editorial-input h-7 text-xs font-semibold flex-1 min-w-[180px]"
                    />
                    <EditorialSelect
                      ariaLabel={`Category for ${a.title}`}
                      value={a.category}
                      options={CATEGORY_OPTIONS}
                      onChange={(category) => handleUpdateAssumption(idx, { category })}
                      size="sm"
                      className="w-36"
                    />
                    {scored?.tornadoRank && (
                      <span
                        className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }}
                      >
                        Tornado #{scored.tornadoRank}
                      </span>
                    )}
                    <span
                      className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: (scored?.riskScore ?? 0) >= 36 ? 'var(--crimson-soft)' : 'var(--accent-soft)',
                        color: (scored?.riskScore ?? 0) >= 36 ? 'var(--crimson)' : 'var(--accent)',
                      }}
                    >
                      Risk {scored?.riskScore ?? a.impact * a.uncertainty * (6 - a.validationLevel)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteAssumption(idx)}
                    className="editorial-btn h-7 px-2 text-xs"
                    style={{ color: 'var(--crimson)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={a.statement}
                  onChange={(e) => handleUpdateAssumption(idx, { statement: e.target.value })}
                  placeholder="Assumption statement"
                  className="editorial-input w-full h-7 text-xs"
                />

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    Impact
                    <input
                      type="number"
                      step="1"
                      min={1}
                      max={5}
                      value={a.impact}
                      onChange={(e) => handleUpdateAssumption(idx, { impact: Math.min(5, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
                      className="editorial-input font-mono-num w-12 h-7 text-center text-xs"
                    />
                  </label>

                  <label className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    Uncertainty
                    <input
                      type="number"
                      step="1"
                      min={1}
                      max={5}
                      value={a.uncertainty}
                      onChange={(e) => handleUpdateAssumption(idx, { uncertainty: Math.min(5, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
                      className="editorial-input font-mono-num w-12 h-7 text-center text-xs"
                    />
                  </label>

                  {/* Validation Ladder Level 1-5 Buttons */}
                  <div className="flex items-center gap-1">
                    <span style={{ color: 'var(--text-muted)' }}>Validation:</span>
                    {([1, 2, 3, 4, 5] as ValidationLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => handleUpdateAssumption(idx, { validationLevel: lvl })}
                        className="h-6 w-6 rounded text-xs font-mono-num font-semibold border cursor-pointer"
                        style={{
                          backgroundColor: a.validationLevel === lvl ? 'var(--accent)' : 'var(--bg-subtle)',
                          color: a.validationLevel === lvl ? 'var(--accent-contrast)' : 'var(--text-muted)',
                          borderColor: a.validationLevel === lvl ? 'var(--accent)' : 'var(--border)',
                        }}
                      >
                        L{lvl}
                      </button>
                    ))}
                  </div>

                  <EditorialSelect
                    ariaLabel={`Linked Tornado Driver for ${a.title}`}
                    value={a.linkedDriver ?? ''}
                    options={TORNADO_DRIVER_OPTIONS}
                    onChange={(val) =>
                      handleUpdateAssumption(idx, {
                        linkedDriver: val || undefined,
                      })
                    }
                    size="sm"
                    className="w-48"
                    menuWidth={240}
                  />

                  <EditorialSelect
                    ariaLabel={`Recommended Pivot Type for ${a.title}`}
                    value={a.recommendedPivotType ?? ''}
                    options={PIVOT_TYPE_OPTIONS}
                    onChange={(val) =>
                      handleUpdateAssumption(idx, {
                        recommendedPivotType: (val as PivotType) || undefined,
                      })
                    }
                    size="sm"
                    className="w-44"
                    menuWidth={210}
                  />
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium shrink-0" style={{ color: 'var(--text-muted)' }}>
                    Pivot Trigger:
                  </span>
                  <input
                    type="text"
                    value={a.pivotTrigger ?? ''}
                    onChange={(e) => handleUpdateAssumption(idx, { pivotTrigger: e.target.value })}
                    placeholder="Pivot trigger threshold..."
                    className="editorial-input h-8 text-xs flex-1"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Build-Measure-Learn Experiments Full CRUD */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <div>
              <h2 className="font-serif-editorial text-xl leading-tight">
                Build-Measure-Learn Experiment Log
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Track MVP type &amp; hypothesis, baseline, target, observed outcomes, and validated learning
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleAddExperiment} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Experiment</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Experiments</span>
            </button>
          </div>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {draft.experiments.length === 0 ? (
            <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No experiments logged yet. Click &ldquo;Add Experiment&rdquo; to design a Build-Measure-Learn test.
            </div>
          ) : (
            draft.experiments.map((exp, idx) => (
              <div key={exp.id} className="p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    aria-label="Experiment Name"
                    value={exp.name}
                    onChange={(e) => handleUpdateExperiment(idx, { name: e.target.value })}
                    placeholder="Experiment name..."
                    className="editorial-input flex-1 min-w-[200px] h-8 text-xs font-semibold"
                  />
                  <EditorialSelect
                    ariaLabel="Linked LOFA"
                    value={exp.assumptionId}
                    options={draft.assumptions.map((a) => ({
                      value: a.id,
                      label: a.title,
                      badge: CATEGORY_LABELS[a.category],
                      badgeTone: 'neutral',
                    }))}
                    onChange={(assumptionId) => handleUpdateExperiment(idx, { assumptionId })}
                    placeholder="Link LOFA..."
                    size="md"
                    className="w-64"
                    menuWidth={300}
                    searchable
                  />
                  <EditorialSelect
                    ariaLabel="Experiment Status"
                    value={exp.status}
                    options={EXPERIMENT_STATUS_OPTIONS}
                    onChange={(status) => handleUpdateExperiment(idx, { status })}
                    size="md"
                    className="w-32"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteExperiment(idx)}
                    className="editorial-btn h-8 px-2 text-xs shrink-0"
                    style={{ color: 'var(--crimson)' }}
                    title="Delete experiment"
                    aria-label="Delete experiment"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  aria-label="MVP Hypothesis"
                  value={exp.hypothesis}
                  onChange={(e) => handleUpdateExperiment(idx, { hypothesis: e.target.value })}
                  placeholder="[MVP Type] Falsifiable hypothesis..."
                  className="editorial-input w-full h-8 text-xs"
                />

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1.5 flex-1 min-w-[180px]" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-medium shrink-0">Metric</span>
                    <input
                      type="text"
                      value={exp.metricName}
                      onChange={(e) => handleUpdateExperiment(idx, { metricName: e.target.value })}
                      className="editorial-input font-mono-num flex-1 min-w-[150px] h-8 text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-medium">Baseline</span>
                    <input
                      type="number"
                      step="any"
                      value={exp.baselineValue}
                      onChange={(e) => handleUpdateExperiment(idx, { baselineValue: Number(e.target.value) || 0 })}
                      className="editorial-input font-mono-num w-20 h-8 text-right text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-medium">Target</span>
                    <input
                      type="number"
                      step="any"
                      value={exp.targetValue}
                      onChange={(e) => handleUpdateExperiment(idx, { targetValue: Number(e.target.value) || 0 })}
                      className="editorial-input font-mono-num w-20 h-8 text-right text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-medium">Observed</span>
                    <input
                      type="number"
                      step="any"
                      value={exp.actualValue ?? ''}
                      placeholder="—"
                      onChange={(e) =>
                        handleUpdateExperiment(idx, {
                          actualValue: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="editorial-input font-mono-num w-20 h-8 text-right text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-medium">Sample N</span>
                    <input
                      type="number"
                      step="1"
                      value={exp.sampleSize}
                      onChange={(e) => handleUpdateExperiment(idx, { sampleSize: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                      className="editorial-input font-mono-num w-20 h-8 text-right text-xs"
                    />
                  </label>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
