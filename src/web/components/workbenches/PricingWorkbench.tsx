/**
 * Pricing Tiers, Gross Margin, Blended ARPA, and Van Westendorp 4-Curve PSM Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BusinessModel,
  PricingAnalysisResult,
  PricingTier,
  VanWestendorpPoint,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import { formatMoney, formatPct } from '../../utils/format.js';

export interface PricingWorkbenchProps {
  model: BusinessModel;
  activePriceMultiplier: number;
  onSaveModel: (nextModel: BusinessModel) => Promise<void>;
  onModelRefreshed: (nextModel: BusinessModel) => void;
}

const SAMPLE_VW_CSV = [
  'respondentId,tooCheap,cheap,expensive,tooExpensive',
  'R1,19,39,89,139',
  'R2,25,49,99,149',
  'R3,29,49,109,159',
  'R4,15,35,79,119',
  'R5,35,59,119,179',
  'R6,29,45,95,139',
  'R7,22,42,89,129',
  'R8,39,65,129,189',
].join('\n');

export function PricingWorkbench({
  model,
  activePriceMultiplier,
  onSaveModel,
  onModelRefreshed,
}: PricingWorkbenchProps) {
  const cur = model.metadata.currency;
  const [tiersDraft, setTiersDraft] = useState<PricingTier[]>(model.pricing.tiers);
  const [surveyDraft, setSurveyDraft] = useState<VanWestendorpPoint[]>(model.pricing.vanWestendorpSurvey);
  const [analysis, setAnalysis] = useState<PricingAnalysisResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [surveyCsv, setSurveyCsv] = useState('');
  const [surveyError, setSurveyError] = useState<string | null>(null);
  const [importingSurvey, setImportingSurvey] = useState(false);

  const [syncedKey, setSyncedKey] = useState(`${model.metadata.id}:${model.metadata.updatedAt}`);
  const modelKey = `${model.metadata.id}:${model.metadata.updatedAt}`;
  if (syncedKey !== modelKey) {
    setSyncedKey(modelKey);
    setTiersDraft(model.pricing.tiers);
    setSurveyDraft(model.pricing.vanWestendorpSurvey);
  }

  useEffect(() => {
    let cancelled = false;
    api
      .analyzePricing(model.metadata.id, activePriceMultiplier)
      .then((res) => {
        if (!cancelled) setAnalysis(res);
      })
      .catch(() => {
        if (!cancelled) setAnalysis(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, model.metadata.updatedAt, activePriceMultiplier]);

  const draftStats = useMemo(() => {
    const mixTotal = tiersDraft.reduce((acc, t) => acc + (Number.isFinite(t.customerMixPct) ? t.customerMixPct : 0), 0);
    const divisor = mixTotal > 0 ? mixTotal : 100;
    let blendedArpa = 0;
    const rows = tiersDraft.map((t) => {
      const effectivePrice = t.monthlyPrice * activePriceMultiplier;
      const weight = t.customerMixPct / divisor;
      blendedArpa += effectivePrice * weight;
      const cogs = t.cogsPerUserMonthly ?? 0;
      const gmPct = effectivePrice > 0 ? ((effectivePrice - cogs) / effectivePrice) * 100 : 0;
      return {
        id: t.id,
        effectivePrice,
        gmPct,
        weightedContribution: effectivePrice * weight,
      };
    });
    return {
      mixTotal,
      isMixValid: Math.abs(mixTotal - 100) <= 0.05,
      blendedArpa,
      rows,
    };
  }, [tiersDraft, activePriceMultiplier]);

  const handleAddTier = () => {
    const idx = tiersDraft.length + 1;
    setTiersDraft((prev) => [
      ...prev,
      {
        id: `tier-${idx}-${Date.now().toString(36).slice(-3)}`,
        name: `Tier ${idx}`,
        monthlyPrice: 99,
        annualMonthlyEquivalent: 79,
        customerMixPct: 0,
        cogsPerUserMonthly: 10,
        expansionEligible: true,
        features: ['Core workspace'],
      },
    ]);
  };

  const handleUpdateTier = (index: number, patch: Partial<PricingTier>) => {
    setTiersDraft((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const handleDeleteTier = (index: number) => {
    setTiersDraft((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddRespondent = () => {
    const nextIdx = surveyDraft.length + 1;
    setSurveyDraft((prev) => [
      ...prev,
      {
        respondentId: `R${nextIdx}`,
        tooCheap: 20,
        cheap: 40,
        expensive: 90,
        tooExpensive: 140,
      },
    ]);
  };

  const handleUpdateRespondent = (index: number, patch: Partial<VanWestendorpPoint>) => {
    setSurveyDraft((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const handleDeleteRespondent = (index: number) => {
    setSurveyDraft((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSavePricing = async () => {
    setSaving(true);
    setSurveyError(null);
    try {
      await onSaveModel({
        ...model,
        pricing: {
          ...model.pricing,
          priceMultiplier: activePriceMultiplier,
          tiers: tiersDraft,
          vanWestendorpSurvey: surveyDraft,
        },
      });
    } catch (err) {
      setSurveyError(err instanceof Error ? err.message : 'Failed to save pricing configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleImportSurveyCsv = async () => {
    if (!surveyCsv.trim()) {
      setSurveyError('Paste or upload a Van Westendorp CSV first.');
      return;
    }
    setImportingSurvey(true);
    setSurveyError(null);
    try {
      const res = await api.importPricingSurveyCsv(model.metadata.id, surveyCsv, true);
      setAnalysis(res);
      const refreshed = await api.getModel(model.metadata.id);
      setSurveyDraft(refreshed.pricing.vanWestendorpSurvey);
      onModelRefreshed(refreshed);
    } catch (err) {
      setSurveyError(err instanceof Error ? err.message : 'Failed to parse Van Westendorp CSV');
    } finally {
      setImportingSurvey(false);
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSurveyCsv(reader.result);
        setSurveyError(null);
      }
    };
    reader.readAsText(file);
  };

  const vw = analysis?.vanWestendorp ?? null;
  const posStatus = analysis?.pricePositionStatus ?? 'no-survey';

  return (
    <div className="space-y-4">
      {/* 1. Hybrid Tier & Usage Pricing CRUD */}
      <section className="editorial-card overflow-hidden">
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Pricing Packaging, Tier Mix & Unit Margin
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Active multiplier <span className="font-mono-num font-semibold">{activePriceMultiplier.toFixed(2)}x</span> | Blended ARPA:{' '}
              <span className="font-mono-num font-semibold">{formatMoney(draftStats.blendedArpa, cur, 2)}/mo</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-xs font-mono-num font-semibold px-2.5 py-1 rounded-full"
              style={
                draftStats.isMixValid
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)' }
              }
            >
              Mix Total: {draftStats.mixTotal.toFixed(1)}% {draftStats.isMixValid ? '(Valid)' : '(Must = 100%)'}
            </span>
            <button type="button" onClick={handleAddTier} className="editorial-btn h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Tier</span>
            </button>
            <button
              type="button"
              onClick={handleSavePricing}
              disabled={saving}
              className="editorial-btn editorial-btn-primary h-7 text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Pricing'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="editorial-table [&_th]:px-2 [&_td]:px-2">
            <thead>
              <tr>
                <th>Tier Name</th>
                <th className="text-right">Monthly ({cur})</th>
                <th className="text-right">Eff. Price</th>
                <th className="text-right">Annual Eq.</th>
                <th className="text-right">Mix %</th>
                <th className="text-right">COGS / User</th>
                <th className="text-right">Tier GM %</th>
                <th className="text-center">Upsell</th>
                <th>Features / Usage Notes</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {tiersDraft.map((tier, idx) => {
                const stat = draftStats.rows[idx];
                return (
                  <tr key={tier.id}>
                    <td>
                      <input
                        type="text"
                        value={tier.name}
                        onChange={(e) => handleUpdateTier(idx, { name: e.target.value })}
                        className="editorial-input h-7 w-32 text-xs font-medium"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={tier.monthlyPrice}
                        onChange={(e) => handleUpdateTier(idx, { monthlyPrice: Math.max(0, Number(e.target.value) || 0) })}
                        className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
                      />
                    </td>
                    <td className="text-right font-mono-num font-semibold whitespace-nowrap">
                      {formatMoney(stat?.effectivePrice ?? tier.monthlyPrice, cur, 2)}
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={tier.annualMonthlyEquivalent ?? Math.round(tier.monthlyPrice * 0.85)}
                        onChange={(e) =>
                          handleUpdateTier(idx, {
                            annualMonthlyEquivalent: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={tier.customerMixPct}
                        onChange={(e) => handleUpdateTier(idx, { customerMixPct: Math.max(0, Number(e.target.value) || 0) })}
                        className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={tier.cogsPerUserMonthly ?? 0}
                        onChange={(e) =>
                          handleUpdateTier(idx, { cogsPerUserMonthly: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
                      />
                    </td>
                    <td
                      className="text-right font-mono-num font-medium"
                      style={{ color: (stat?.gmPct ?? 0) >= 75 ? 'var(--accent)' : 'var(--amber)' }}
                    >
                      {formatPct(stat?.gmPct ?? 0, 1)}
                    </td>
                    <td className="text-center">
                      <input
                        type="checkbox"
                        checked={tier.expansionEligible ?? true}
                        onChange={(e) => handleUpdateTier(idx, { expansionEligible: e.target.checked })}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={(tier.features ?? []).join(', ')}
                        onChange={(e) =>
                          handleUpdateTier(idx, {
                            features: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="Seats, token overage..."
                        className="editorial-input h-7 w-full min-w-[260px] text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteTier(idx)}
                        className="editorial-btn h-7 px-2 text-xs"
                        style={{ color: 'var(--crimson)' }}
                        title="Remove tier"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Van Westendorp 4-Curve PSM Chart */}
      <section className="editorial-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Van Westendorp Price Sensitivity Meter (PSM)
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              4-curve cumulative willingness-to-pay intersections vs. current blended ARPA
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono-num">
            {vw ? (
              <>
                <span className="px-2 py-1 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                  PMC {formatMoney(vw.pmc, cur)}
                </span>
                <span className="px-2 py-1 rounded font-semibold" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  OPP {formatMoney(vw.opp, cur)}
                </span>
                <span className="px-2 py-1 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                  IPP {formatMoney(vw.ipp, cur)}
                </span>
                <span className="px-2 py-1 rounded border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                  PME {formatMoney(vw.pme, cur)}
                </span>
                <span
                  className="px-2 py-1 rounded uppercase font-semibold"
                  style={
                    posStatus === 'optimal'
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }
                  }
                >
                  {posStatus}
                </span>
              </>
            ) : (
              <span className="px-2 py-1 rounded" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                No survey data loaded
              </span>
            )}
          </div>
        </div>

        {vw && vw.curvePoints.length > 0 ? (
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={vw.curvePoints} margin={{ top: 28, right: 24, left: 10, bottom: 8 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="price"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  padding={{ left: 20, right: 16 }}
                  tickMargin={6}
                  tickFormatter={(v: number) => formatMoney(v, cur)}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  width={46}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  labelFormatter={(label: number) => `Price: ${formatMoney(label, cur)}`}
                  formatter={(value: number, name: string) => [`${value.toFixed(1)}%`, name]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine x={vw.pmc} stroke="#B45309" strokeDasharray="3 3" label={{ value: `PMC ${formatMoney(vw.pmc, cur)}`, fill: '#B45309', fontSize: 10, position: 'top' }} />
                <ReferenceLine x={vw.opp} stroke="#0F5132" strokeWidth={2} label={{ value: `OPP ${formatMoney(vw.opp, cur)}`, fill: 'var(--accent)', fontSize: 10, position: 'top' }} />
                <ReferenceLine x={vw.pme} stroke="#B91C1C" strokeDasharray="3 3" label={{ value: `PME ${formatMoney(vw.pme, cur)}`, fill: '#B91C1C', fontSize: 10, position: 'top' }} />
                <ReferenceLine
                  x={draftStats.blendedArpa}
                  stroke="#18221F"
                  strokeDasharray="5 2"
                  label={{ value: 'ARPA', fill: 'var(--text-primary)', fontSize: 10, position: 'insideTopRight', dy: 14 }}
                />
                <Line type="monotone" dataKey="tooCheapPct" name="Too Cheap" stroke="#B45309" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="notCheapPct" name="Not Cheap" stroke="#0F5132" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="expensivePct" name="Expensive" stroke="#0284C7" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="tooExpensivePct" name="Too Expensive" stroke="#B91C1C" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            Add survey respondents below or import a Van Westendorp CSV to plot the 4 PSM curves.
          </div>
        )}
      </section>

      {/* 3. Survey CSV Import + Respondent Editor */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="editorial-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif-editorial text-lg">Import Van Westendorp Survey CSV</h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Columns: <code className="font-mono-num">tooCheap, cheap, expensive, tooExpensive</code>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSurveyCsv(SAMPLE_VW_CSV);
                  setSurveyError(null);
                }}
                className="editorial-btn h-7 text-xs"
              >
                Sample CSV
              </button>
              <label className="editorial-btn h-7 text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>File</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <textarea
            rows={5}
            value={surveyCsv}
            onChange={(e) => setSurveyCsv(e.target.value)}
            placeholder={SAMPLE_VW_CSV}
            className="editorial-input font-mono-num w-full text-xs p-2.5"
          />

          {surveyError && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
            >
              {surveyError}
            </div>
          )}

          <button
            type="button"
            onClick={handleImportSurveyCsv}
            disabled={importingSurvey}
            className="editorial-btn editorial-btn-primary h-8 text-xs"
          >
            {importingSurvey ? 'Analyzing Survey...' : 'Import CSV & Compute PSM'}
          </button>
        </div>

        <div className="editorial-card overflow-hidden flex flex-col">
          <div
            className="px-4 py-3 border-b flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border)' }}
          >
            <div>
              <h3 className="font-serif-editorial text-lg">Respondent Rows ({surveyDraft.length})</h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Enforce <span className="font-mono-num">tooCheap &le; cheap &le; expensive &le; tooExpensive</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={handleAddRespondent} className="editorial-btn h-7 text-xs">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Row</span>
              </button>
              <button
                type="button"
                onClick={handleSavePricing}
                disabled={saving}
                className="editorial-btn editorial-btn-primary h-7 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </div>

          <div className="overflow-y-auto max-h-[260px]">
            <table className="editorial-table">
              <thead className="sticky top-0">
                <tr>
                  <th>ID</th>
                  <th className="text-right">Too Cheap</th>
                  <th className="text-right">Cheap</th>
                  <th className="text-right">Expensive</th>
                  <th className="text-right">Too Exp.</th>
                  <th className="text-right">Del</th>
                </tr>
              </thead>
              <tbody>
                {surveyDraft.map((row, idx) => (
                  <tr key={`${row.respondentId ?? 'r'}-${idx}`}>
                    <td>
                      <input
                        type="text"
                        value={row.respondentId ?? `R${idx + 1}`}
                        onChange={(e) => handleUpdateRespondent(idx, { respondentId: e.target.value })}
                        className="editorial-input font-mono-num h-6 w-14 text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={row.tooCheap}
                        onChange={(e) => handleUpdateRespondent(idx, { tooCheap: Number(e.target.value) || 0 })}
                        className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={row.cheap}
                        onChange={(e) => handleUpdateRespondent(idx, { cheap: Number(e.target.value) || 0 })}
                        className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={row.expensive}
                        onChange={(e) => handleUpdateRespondent(idx, { expensive: Number(e.target.value) || 0 })}
                        className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="any"
                        value={row.tooExpensive}
                        onChange={(e) => handleUpdateRespondent(idx, { tooExpensive: Number(e.target.value) || 0 })}
                        className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
                      />
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteRespondent(idx)}
                        className="editorial-btn h-6 px-1.5 text-xs"
                        style={{ color: 'var(--crimson)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
