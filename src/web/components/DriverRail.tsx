/**
 * Collapsible 290px Live Interactive Assumptions Inspector (Driver Rail).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { BusinessModel } from '../../domain/types.js';
import { formatCompactMoney, formatMoney, getDefaultFxRate } from '../utils/format.js';

export interface DriverRailValues {
  monthlyNewCustomers: number;
  monthlyAcquisitionGrowthPct: number;
  monthlyLogoChurnPct: number;
  monthlyExpansionPct: number;
  priceMultiplier: number;
  cacPerCustomer: number;
  startingCash: number;
  discountRatePct: number;
}

export interface DriverRailProps {
  model: BusinessModel;
  values: DriverRailValues;
  dirty: boolean;
  saving: boolean;
  evaluating: boolean;
  onChange: (next: DriverRailValues) => void;
  onSaveToYaml: () => void;
  onReset: () => void;
}

interface DriverFieldProps {
  id: string;
  label: string;
  hint: string;
  hintTitle?: string | undefined;
  value: number;
  min: number;
  max: number;
  hardMin?: number | undefined;
  hardMax?: number | undefined;
  step: number;
  inputStep: '1' | 'any';
  unit: string;
  formatRange?: ((val: number) => string) | undefined;
  onChange: (val: number) => void;
}

function niceStep(max: number, targetSteps = 200): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const raw = max / targetSteps;
  const pow10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const fraction = raw / pow10;
  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;
  return Math.max(1, niceFraction * pow10);
}

function parseNumericDraft(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (
    normalized === '' ||
    normalized === '-' ||
    normalized === '+' ||
    normalized === '.' ||
    normalized === '-.' ||
    normalized === '+.'
  ) {
    return null;
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function DriverField({
  id,
  label,
  hint,
  hintTitle,
  value,
  min,
  max,
  hardMin,
  hardMax,
  step,
  inputStep,
  unit,
  formatRange,
  onChange,
}: DriverFieldProps) {
  const clampedSlider = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => (Number.isFinite(value) ? String(value) : '0'));

  useEffect(() => {
    if (!focused) {
      setDraft(Number.isFinite(value) ? String(value) : '0');
    }
  }, [value, focused]);

  const clampCommit = (rawVal: number): number => {
    let next = inputStep === '1' ? Math.round(rawVal) : rawVal;
    if (hardMin !== undefined) next = Math.max(hardMin, next);
    if (hardMax !== undefined) next = Math.min(hardMax, next);
    return next;
  };

  const commitDraft = () => {
    const parsed = parseNumericDraft(draft);
    if (parsed === null) {
      setDraft(Number.isFinite(value) ? String(value) : '0');
      return;
    }
    const next = clampCommit(parsed);
    setDraft(String(next));
    if (Math.abs(next - value) > 1e-9) {
      onChange(next);
    }
  };

  return (
    <div
      className="pb-3 border-b last:border-b-0 last:pb-0"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="text-xs font-medium leading-tight">
          {label}
        </label>
        <div className="flex items-center gap-1 shrink-0">
          <input
            id={id}
            type="text"
            inputMode={inputStep === '1' ? 'numeric' : 'decimal'}
            value={draft}
            onFocus={() => setFocused(true)}
            onChange={(e) => {
              const rawText = e.target.value;
              setDraft(rawText);
              const parsed = parseNumericDraft(rawText);
              if (parsed !== null) {
                const next = clampCommit(parsed);
                if (Math.abs(next - value) > 1e-9) {
                  onChange(next);
                }
              }
            }}
            onBlur={() => {
              setFocused(false);
              commitDraft();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setFocused(false);
                setDraft(Number.isFinite(value) ? String(value) : '0');
                e.currentTarget.blur();
              }
            }}
            className="editorial-input font-mono-num text-right w-28 min-w-[108px] h-6 px-1.5 text-xs"
          />
          <span
            className="text-[10px] font-mono-num w-7 truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            {unit}
          </span>
        </div>
      </div>
      <input
        type="range"
        aria-label={`${label} slider`}
        min={min}
        max={max}
        step={step}
        value={clampedSlider}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) {
            const next = clampCommit(parsed);
            setDraft(String(next));
            onChange(next);
          }
        }}
        className="editorial-slider"
      />
      <div
        className="flex items-center justify-between gap-2 text-[10px] mt-0.5"
        style={{ color: 'var(--text-faint)' }}
      >
        <span className="truncate min-w-0" title={hintTitle ?? hint}>
          {hint}
        </span>
        <span className="font-mono-num shrink-0 whitespace-nowrap">
          {formatRange ? `${formatRange(min)}..${formatRange(max)}` : `${min}..${max}`}
        </span>
      </div>
    </div>
  );
}

export function extractDriverValues(model: BusinessModel): DriverRailValues {
  return {
    monthlyNewCustomers: Math.round(model.financials.monthlyNewCustomers),
    monthlyAcquisitionGrowthPct: model.financials.monthlyCustomerGrowthRatePct,
    monthlyLogoChurnPct: model.financials.monthlyLogoChurnRatePct,
    monthlyExpansionPct: model.financials.monthlyExpansionRatePct,
    priceMultiplier: model.pricing.priceMultiplier ?? 1,
    cacPerCustomer: model.financials.cac,
    startingCash: model.financials.initialCash,
    discountRatePct: model.financials.waccPct,
  };
}

export function DriverRail({
  model,
  values,
  dirty,
  saving,
  evaluating,
  onChange,
  onSaveToYaml,
  onReset,
}: DriverRailProps) {
  const cur = model.metadata.currency;
  const fxScale = getDefaultFxRate('USD', cur);
  const peakCashRef = Math.max(model.financials.initialCash, values.startingCash);
  const cashFloor = 5_000_000 * fxScale;
  const cashTarget = Math.max(cashFloor, peakCashRef * 2);
  const cashQuantum = niceStep(cashTarget, 10);
  const maxCashSlider = Math.max(
    cashFloor,
    Math.ceil((peakCashRef * 2) / cashQuantum) * cashQuantum,
  );
  const cashStep = niceStep(maxCashSlider, 200);

  const peakCustRef = Math.max(model.financials.monthlyNewCustomers, values.monthlyNewCustomers);
  const maxCustSlider = Math.max(250, Math.ceil((peakCustRef * 2.5) / 50) * 50);

  const peakCacRef = Math.max(model.financials.cac, values.cacPerCustomer);
  const cacFloor = 5_000 * fxScale;
  const cacTarget = Math.max(cacFloor, peakCacRef * 2.5);
  const cacQuantum = niceStep(cacTarget, 10);
  const maxCacSlider = Math.max(
    cacFloor,
    Math.ceil((peakCacRef * 2.5) / cacQuantum) * cacQuantum,
  );
  const cacStep = niceStep(maxCacSlider, 200);

  const patch = (key: keyof DriverRailValues, val: number) => {
    onChange({ ...values, [key]: val });
  };

  return (
    <aside
      aria-label="Live Assumptions Inspector"
      className="w-[290px] shrink-0 border-r flex flex-col h-full overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Header */}
      <div
        className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--border)' }}
      >
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Assumptions Inspector
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {evaluating ? 'Recomputing 36-mo engine...' : 'Live 150ms debounced eval'}
          </div>
        </div>
        {dirty && (
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
            style={{
              backgroundColor: 'var(--amber-soft)',
              color: 'var(--amber)',
            }}
          >
            Unsaved Changes
          </span>
        )}
      </div>

      {/* Scrollable Sliders */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        <DriverField
          id="driver-new-customers"
          label="New Customers / Mo"
          hint="Base acquisition volume"
          value={values.monthlyNewCustomers}
          min={0}
          max={maxCustSlider}
          hardMin={0}
          step={1}
          inputStep="1"
          unit="/mo"
          onChange={(v) => patch('monthlyNewCustomers', Math.max(0, v))}
        />

        <DriverField
          id="driver-acq-growth"
          label="Acquisition Growth"
          hint="MoM compounding rate"
          value={values.monthlyAcquisitionGrowthPct}
          min={-10}
          max={25}
          hardMin={-95}
          hardMax={500}
          step={0.25}
          inputStep="any"
          unit="%/mo"
          onChange={(v) => patch('monthlyAcquisitionGrowthPct', v)}
        />

        <DriverField
          id="driver-logo-churn"
          label="Monthly Logo Churn"
          hint="Logo attrition rate"
          value={values.monthlyLogoChurnPct}
          min={0}
          max={15}
          hardMin={0}
          hardMax={100}
          step={0.1}
          inputStep="any"
          unit="%/mo"
          onChange={(v) => patch('monthlyLogoChurnPct', Math.min(100, Math.max(0, v)))}
        />

        <DriverField
          id="driver-expansion"
          label="Monthly Expansion"
          hint="Seat / usage upsell"
          value={values.monthlyExpansionPct}
          min={0}
          max={12}
          hardMin={0}
          hardMax={500}
          step={0.1}
          inputStep="any"
          unit="%/mo"
          onChange={(v) => patch('monthlyExpansionPct', Math.max(0, v))}
        />

        <DriverField
          id="driver-price-mult"
          label="Price Multiplier"
          hint="Scales all tier prices"
          value={values.priceMultiplier}
          min={0.5}
          max={2.0}
          hardMin={0.05}
          hardMax={1000}
          step={0.05}
          inputStep="any"
          unit="x"
          onChange={(v) => patch('priceMultiplier', Math.max(0.05, v))}
        />

        <DriverField
          id="driver-cac"
          label="CAC per Customer"
          hint={`Blended acquisition cost (${cur})`}
          value={values.cacPerCustomer}
          min={0}
          max={maxCacSlider}
          hardMin={0}
          step={cacStep}
          inputStep="any"
          unit={cur}
          formatRange={(v) => formatCompactMoney(v, cur)}
          onChange={(v) => patch('cacPerCustomer', Math.max(0, v))}
        />

        <DriverField
          id="driver-starting-cash"
          label="Starting Cash"
          hint={`Opening balance (${formatCompactMoney(values.startingCash, cur)})`}
          hintTitle={`Opening balance (${formatMoney(values.startingCash, cur)})`}
          value={values.startingCash}
          min={0}
          max={maxCashSlider}
          hardMin={0}
          step={cashStep}
          inputStep="any"
          unit={cur}
          formatRange={(v) => formatCompactMoney(v, cur)}
          onChange={(v) => patch('startingCash', Math.max(0, v))}
        />

        <DriverField
          id="driver-discount-rate"
          label="Discount Rate (WACC)"
          hint="Capital hurdle & DCF rate"
          value={values.discountRatePct}
          min={1}
          max={35}
          hardMin={0}
          hardMax={100}
          step={0.5}
          inputStep="any"
          unit="%"
          onChange={(v) => patch('discountRatePct', Math.min(100, Math.max(0, v)))}
        />
      </div>

      {/* Footer Actions */}
      <div
        className="p-3 border-t flex items-center gap-2 shrink-0"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--bg-subtle)',
        }}
      >
        <button
          type="button"
          onClick={onSaveToYaml}
          disabled={!dirty || saving}
          className="editorial-btn editorial-btn-primary flex-1 h-8 text-xs"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save to YAML'}</span>
        </button>
        <button
          type="button"
          onClick={onReset}
          disabled={!dirty || saving}
          className="editorial-btn h-8 px-2.5 text-xs"
          title="Reset unsaved driver overrides"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>
    </aside>
  );
}
