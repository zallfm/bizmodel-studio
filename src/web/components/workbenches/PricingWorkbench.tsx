/**
 * Pricing Tiers, Gross Margin, Blended ARPA, and Van Westendorp 4-Curve PSM Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  formatCompactMoney,
  formatMoney,
  formatPct,
  getDefaultFxRate,
  isZeroDecimalCurrency,
} from '../../utils/format.js';
import { getCached, setCached } from '../../utils/view-cache.js';
import { DataTable, type DataTableColumn } from '../ui/DataTable.js';

export interface PricingWorkbenchProps {
  model: BusinessModel;
  activePriceMultiplier: number;
  onSaveModel: (nextModel: BusinessModel) => Promise<void>;
  onModelRefreshed: (nextModel: BusinessModel) => void;
}

interface SurveyDraftRow extends VanWestendorpPoint {
  _rowKey: string;
}

const TIER_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [5, 10, 'all'];
const SURVEY_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [5, 10, 25, 50, 'all'];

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
  const rowKeyCounterRef = useRef(0);
  const nextRowKey = useCallback(() => {
    rowKeyCounterRef.current += 1;
    return `vw-row-${rowKeyCounterRef.current}`;
  }, []);

  const toSurveyDraftRows = useCallback(
    (points: readonly VanWestendorpPoint[]): SurveyDraftRow[] =>
      points.map((p) => ({
        ...p,
        _rowKey: nextRowKey(),
      })),
    [nextRowKey],
  );

  const pricingCacheKey = `${model.metadata.id}:${model.metadata.updatedAt}:${activePriceMultiplier.toFixed(3)}:pricing`;

  const [tiersDraft, setTiersDraft] = useState<PricingTier[]>(model.pricing.tiers);
  const [surveyDraft, setSurveyDraft] = useState<SurveyDraftRow[]>(() =>
    toSurveyDraftRows(model.pricing.vanWestendorpSurvey),
  );
  const [analysis, setAnalysis] = useState<PricingAnalysisResult | null>(
    () => getCached<PricingAnalysisResult>(pricingCacheKey) ?? null,
  );
  const [saving, setSaving] = useState(false);
  const [surveyCsv, setSurveyCsv] = useState('');
  const [surveyError, setSurveyError] = useState<string | null>(null);
  const [importingSurvey, setImportingSurvey] = useState(false);

  useEffect(() => {
    setTiersDraft(model.pricing.tiers);
    setSurveyDraft(toSurveyDraftRows(model.pricing.vanWestendorpSurvey));
  }, [model.metadata.id, model.metadata.currency, model.metadata.updatedAt, toSurveyDraftRows]);

  useEffect(() => {
    const cached = getCached<PricingAnalysisResult>(pricingCacheKey);
    if (cached) {
      setAnalysis(cached);
      return;
    }
    let cancelled = false;
    api
      .analyzePricing(model.metadata.id, activePriceMultiplier)
      .then((res) => {
        if (!cancelled) {
          setCached(pricingCacheKey, res);
          setAnalysis(res);
        }
      })
      .catch(() => {
        if (!cancelled) setAnalysis(null);
      });
    return () => {
      cancelled = true;
    };
  }, [model.metadata.id, activePriceMultiplier, pricingCacheKey]);

  const draftStats = useMemo(() => {
    const mixTotal = tiersDraft.reduce((acc, t) => acc + (Number.isFinite(t.customerMixPct) ? t.customerMixPct : 0), 0);
    const divisor = mixTotal > 0 ? mixTotal : 100;
    let blendedArpa = 0;
    for (const t of tiersDraft) {
      const effectivePrice = t.monthlyPrice * activePriceMultiplier;
      const weight = t.customerMixPct / divisor;
      blendedArpa += effectivePrice * weight;
    }
    return {
      mixTotal,
      isMixValid: Math.abs(mixTotal - 100) <= 0.05,
      blendedArpa,
    };
  }, [tiersDraft, activePriceMultiplier]);

  const handleAddTier = () => {
    const idx = tiersDraft.length + 1;
    const fxRate = getDefaultFxRate('USD', cur);
    const scaleAmount = (usdAmount: number) =>
      isZeroDecimalCurrency(cur)
        ? Math.round(usdAmount * fxRate)
        : Number((usdAmount * fxRate).toFixed(2));
    setTiersDraft((prev) => [
      ...prev,
      {
        id: `tier-${idx}-${Date.now().toString(36).slice(-3)}`,
        name: `Tier ${idx}`,
        monthlyPrice: scaleAmount(99),
        annualMonthlyEquivalent: scaleAmount(79),
        customerMixPct: 0,
        cogsPerUserMonthly: scaleAmount(10),
        expansionEligible: true,
        features: ['Core workspace'],
      },
    ]);
  };

  const handleUpdateTier = useCallback((tierId: string, patch: Partial<PricingTier>) => {
    setTiersDraft((prev) => prev.map((t) => (t.id === tierId ? { ...t, ...patch } : t)));
  }, []);

  const handleDeleteTier = useCallback((tierId: string) => {
    setTiersDraft((prev) => prev.filter((t) => t.id !== tierId));
  }, []);

  const handleAddRespondent = () => {
    setSurveyDraft((prev) => [
      ...prev,
      {
        _rowKey: nextRowKey(),
        respondentId: `R${prev.length + 1}`,
        tooCheap: 20,
        cheap: 40,
        expensive: 90,
        tooExpensive: 140,
      },
    ]);
  };

  const handleUpdateRespondent = useCallback((rowKey: string, patch: Partial<VanWestendorpPoint>) => {
    setSurveyDraft((prev) =>
      prev.map((r) => (r._rowKey === rowKey ? { ...r, ...patch } : r)),
    );
  }, []);

  const handleDeleteRespondent = useCallback((rowKey: string) => {
    setSurveyDraft((prev) => prev.filter((r) => r._rowKey !== rowKey));
  }, []);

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
          vanWestendorpSurvey: surveyDraft.map(({ _rowKey: _ignored, ...point }) => point),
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
      setCached(
        `${refreshed.metadata.id}:${refreshed.metadata.updatedAt}:${activePriceMultiplier.toFixed(3)}:pricing`,
        res,
      );
      setSurveyDraft(toSurveyDraftRows(refreshed.pricing.vanWestendorpSurvey));
      onModelRefreshed(refreshed);
    } catch (err) {
      setSurveyError(err instanceof Error ? err.message : 'Failed to parse Van Westendorp CSV');
    } finally {
      setImportingSurvey(false);
    }
  };

  const tierColumns = useMemo<DataTableColumn<PricingTier>[]>(
    () => [
      {
        id: 'name',
        header: 'Tier Name',
        sortable: true,
        sortValue: (tier) => tier.name,
        searchValue: (tier) => tier.name,
        render: (tier) => (
          <input
            type="text"
            value={tier.name}
            onChange={(e) => handleUpdateTier(tier.id, { name: e.target.value })}
            className="editorial-input h-7 w-32 text-xs font-medium"
          />
        ),
      },
      {
        id: 'monthlyPrice',
        header: `Monthly (${cur})`,
        align: 'right',
        sortable: true,
        sortValue: (tier) => tier.monthlyPrice,
        render: (tier) => (
          <input
            type="number"
            step="any"
            value={tier.monthlyPrice}
            onChange={(e) =>
              handleUpdateTier(tier.id, {
                monthlyPrice: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
          />
        ),
      },
      {
        id: 'effectivePrice',
        header: 'Eff. Price',
        align: 'right',
        sortable: true,
        sortValue: (tier) => tier.monthlyPrice * activePriceMultiplier,
        cellClassName: 'font-mono-num font-semibold whitespace-nowrap',
        render: (tier) => formatMoney(tier.monthlyPrice * activePriceMultiplier, cur, 2),
      },
      {
        id: 'annualMonthlyEquivalent',
        header: 'Annual Eq.',
        align: 'right',
        sortable: false,
        render: (tier) => (
          <input
            type="number"
            step="any"
            value={tier.annualMonthlyEquivalent ?? Math.round(tier.monthlyPrice * 0.85)}
            onChange={(e) =>
              handleUpdateTier(tier.id, {
                annualMonthlyEquivalent: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
          />
        ),
      },
      {
        id: 'customerMixPct',
        header: 'Mix %',
        align: 'right',
        sortable: true,
        sortValue: (tier) => tier.customerMixPct,
        render: (tier) => (
          <input
            type="number"
            step="any"
            value={tier.customerMixPct}
            onChange={(e) =>
              handleUpdateTier(tier.id, {
                customerMixPct: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="editorial-input font-mono-num h-7 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'cogsPerUserMonthly',
        header: 'COGS / User',
        align: 'right',
        sortable: true,
        sortValue: (tier) => tier.cogsPerUserMonthly ?? 0,
        render: (tier) => (
          <input
            type="number"
            step="any"
            value={tier.cogsPerUserMonthly ?? 0}
            onChange={(e) =>
              handleUpdateTier(tier.id, {
                cogsPerUserMonthly: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="editorial-input font-mono-num h-7 w-20 text-right text-xs"
          />
        ),
      },
      {
        id: 'tierGmPct',
        header: 'Tier GM %',
        align: 'right',
        sortable: true,
        sortValue: (tier) => {
          const effective = tier.monthlyPrice * activePriceMultiplier;
          const cogs = tier.cogsPerUserMonthly ?? 0;
          return effective > 0 ? ((effective - cogs) / effective) * 100 : 0;
        },
        cellClassName: 'font-mono-num font-medium whitespace-nowrap',
        render: (tier) => {
          const effective = tier.monthlyPrice * activePriceMultiplier;
          const cogs = tier.cogsPerUserMonthly ?? 0;
          const gmPct = effective > 0 ? ((effective - cogs) / effective) * 100 : 0;
          return (
            <span style={{ color: gmPct >= 75 ? 'var(--accent)' : 'var(--amber)' }}>
              {formatPct(gmPct, 1)}
            </span>
          );
        },
      },
      {
        id: 'expansionEligible',
        header: 'Upsell',
        align: 'center',
        sortable: false,
        render: (tier) => (
          <input
            type="checkbox"
            checked={tier.expansionEligible ?? true}
            onChange={(e) => handleUpdateTier(tier.id, { expansionEligible: e.target.checked })}
          />
        ),
      },
      {
        id: 'features',
        header: 'Features / Usage Notes',
        sortable: false,
        searchValue: (tier) => (tier.features ?? []).join(', '),
        render: (tier) => (
          <input
            type="text"
            value={(tier.features ?? []).join(', ')}
            onChange={(e) =>
              handleUpdateTier(tier.id, {
                features: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            placeholder="Seats, token overage..."
            className="editorial-input h-7 w-full min-w-[220px] text-xs"
          />
        ),
      },
      {
        id: 'actions',
        header: 'Action',
        align: 'right',
        sortable: false,
        render: (tier) => (
          <button
            type="button"
            onClick={() => handleDeleteTier(tier.id)}
            className="editorial-btn h-7 px-2 text-xs"
            style={{ color: 'var(--crimson)' }}
            title="Remove tier"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        ),
      },
    ],
    [activePriceMultiplier, cur, handleDeleteTier, handleUpdateTier],
  );

  const surveyColumns = useMemo<DataTableColumn<SurveyDraftRow>[]>(
    () => [
      {
        id: 'respondentId',
        header: 'ID',
        sortable: true,
        sortValue: (row) => row.respondentId ?? '',
        searchValue: (row) => row.respondentId ?? '',
        render: (row, idx) => (
          <input
            type="text"
            value={row.respondentId ?? `R${idx + 1}`}
            onChange={(e) =>
              handleUpdateRespondent(row._rowKey, { respondentId: e.target.value })
            }
            className="editorial-input font-mono-num h-6 w-14 text-xs"
          />
        ),
      },
      {
        id: 'tooCheap',
        header: 'Too Cheap',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.tooCheap,
        render: (row) => (
          <input
            type="number"
            step="any"
            value={row.tooCheap}
            onChange={(e) =>
              handleUpdateRespondent(row._rowKey, { tooCheap: Number(e.target.value) || 0 })
            }
            className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'cheap',
        header: 'Cheap',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.cheap,
        render: (row) => (
          <input
            type="number"
            step="any"
            value={row.cheap}
            onChange={(e) =>
              handleUpdateRespondent(row._rowKey, { cheap: Number(e.target.value) || 0 })
            }
            className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'expensive',
        header: 'Expensive',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.expensive,
        render: (row) => (
          <input
            type="number"
            step="any"
            value={row.expensive}
            onChange={(e) =>
              handleUpdateRespondent(row._rowKey, { expensive: Number(e.target.value) || 0 })
            }
            className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'tooExpensive',
        header: 'Too Exp.',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.tooExpensive,
        render: (row) => (
          <input
            type="number"
            step="any"
            value={row.tooExpensive}
            onChange={(e) =>
              handleUpdateRespondent(row._rowKey, { tooExpensive: Number(e.target.value) || 0 })
            }
            className="editorial-input font-mono-num h-6 w-16 text-right text-xs"
          />
        ),
      },
      {
        id: 'actions',
        header: 'Del',
        align: 'right',
        sortable: false,
        render: (row) => (
          <button
            type="button"
            onClick={() => handleDeleteRespondent(row._rowKey)}
            className="editorial-btn h-6 px-1.5 text-xs"
            style={{ color: 'var(--crimson)' }}
            title="Delete respondent"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        ),
      },
    ],
    [handleDeleteRespondent, handleUpdateRespondent],
  );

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
      <DataTable
        rows={tiersDraft}
        columns={tierColumns}
        getRowId={(t) => t.id}
        title="Pricing Packaging, Tier Mix & Unit Margin"
        subtitle={`Active multiplier ${activePriceMultiplier.toFixed(2)}x | Blended ARPA: ${formatMoney(draftStats.blendedArpa, cur, 2)}/mo`}
        headerRight={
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
        }
        compact={true}
        searchable
        searchPlaceholder="Search tiers or features..."
        pageSizeOptions={TIER_PAGE_SIZE_OPTIONS}
        defaultPageSize={10}
      />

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
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={vw.curvePoints} margin={{ top: 28, right: 24, left: 10, bottom: 8 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="price"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  padding={{ left: 20, right: 16 }}
                  tickMargin={6}
                  tickFormatter={(v: number) => formatCompactMoney(v, cur)}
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
                <ReferenceLine x={vw.ipp} stroke="#0284C7" strokeDasharray="3 3" label={{ value: `IPP ${formatMoney(vw.ipp, cur)}`, fill: '#0284C7', fontSize: 10, position: 'insideBottomLeft', dy: -6 }} />
                <ReferenceLine x={vw.opp} stroke="#0F5132" strokeWidth={2} label={{ value: `OPP ${formatMoney(vw.opp, cur)}`, fill: 'var(--accent)', fontSize: 10, position: 'top' }} />
                <ReferenceLine x={vw.pme} stroke="#B91C1C" strokeDasharray="3 3" label={{ value: `PME ${formatMoney(vw.pme, cur)}`, fill: '#B91C1C', fontSize: 10, position: 'top' }} />
                <ReferenceLine
                  x={draftStats.blendedArpa}
                  stroke="#18221F"
                  strokeDasharray="5 2"
                  label={{ value: 'ARPA', fill: 'var(--text-primary)', fontSize: 10, position: 'insideTopRight', dy: 14 }}
                />
                <Line type="monotone" dataKey="tooCheapPct" name="Too Cheap" stroke="#B45309" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="notCheapPct" name="Not Cheap" stroke="#0F5132" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="notExpensivePct" name="Not Expensive" stroke="#0284C7" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="tooExpensivePct" name="Too Expensive" stroke="#B91C1C" strokeWidth={2} dot={false} isAnimationActive={false} />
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
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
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

        <DataTable
          rows={surveyDraft}
          columns={surveyColumns}
          getRowId={(r) => r._rowKey}
          title={`Respondent Rows (${surveyDraft.length})`}
          subtitle="Enforce tooCheap ≤ cheap ≤ expensive ≤ tooExpensive"
          headerRight={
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
          }
          compact={true}
          searchable
          searchPlaceholder="Search respondent ID..."
          pageSizeOptions={SURVEY_PAGE_SIZE_OPTIONS}
          defaultPageSize={10}
          exportCsvFilename={`${model.metadata.id}-van-westendorp.csv`}
        />
      </section>
    </div>
  );
}
