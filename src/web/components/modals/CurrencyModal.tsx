/**
 * Model Currency & FX Conversion Modal (USD <-> IDR / EUR / GBP / SGD / AUD / JPY).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Coins, RotateCcw, X } from 'lucide-react';
import {
  formatCompactMoney,
  formatMoney,
  getDefaultFxRate,
  isZeroDecimalCurrency,
  SUPPORTED_CURRENCIES,
} from '../../utils/format.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

export interface CurrencyModalProps {
  open: boolean;
  modelId: string;
  modelName: string;
  currentCurrency: string;
  currentEndingArr?: number | undefined;
  onClose: () => void;
  onConvert: (currency: string, fxRate: number | undefined, scaleValues: boolean) => Promise<void>;
}

export function CurrencyModal({
  open,
  modelId,
  modelName,
  currentCurrency,
  currentEndingArr,
  onClose,
  onConvert,
}: CurrencyModalProps) {
  const normalizedCurrent = (currentCurrency || 'USD').toUpperCase();
  const defaultTarget = normalizedCurrent === 'USD' ? 'IDR' : 'USD';

  const [targetCurrency, setTargetCurrency] = useState<string>(defaultTarget);
  const [scaleValues, setScaleValues] = useState<boolean>(true);
  const [fxRateStr, setFxRateStr] = useState<string>(() =>
    String(getDefaultFxRate(normalizedCurrent, defaultTarget)),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextTarget = normalizedCurrent === 'USD' ? 'IDR' : 'USD';
    setTargetCurrency(nextTarget);
    setScaleValues(true);
    setFxRateStr(String(getDefaultFxRate(normalizedCurrent, nextTarget)));
    setError(null);
  }, [open, normalizedCurrent, modelId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  const currencyOptions: SelectOption<string>[] = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: `${c.symbol} ${c.code} — ${c.name}`,
        badge: c.code === normalizedCurrent ? 'Current' : c.symbol,
        badgeTone: c.code === normalizedCurrent ? 'emerald' : 'neutral',
        description: c.zeroDecimal
          ? `Zero-decimal (1 USD ≈ ${c.defaultRateFromUsd.toLocaleString('en-US')} ${c.code})`
          : `1 USD ≈ ${c.defaultRateFromUsd} ${c.code}`,
      })),
    [normalizedCurrent],
  );

  if (!open) return null;

  const suggestedRate = getDefaultFxRate(normalizedCurrent, targetCurrency);
  const parsedFxRate = Number(fxRateStr);
  const isRateValid = Number.isFinite(parsedFxRate) && parsedFxRate > 0;
  const isSameCurrency = targetCurrency === normalizedCurrent;

  const projectedEndingArr =
    currentEndingArr !== undefined && Number.isFinite(currentEndingArr)
      ? scaleValues
        ? isRateValid
          ? isZeroDecimalCurrency(targetCurrency)
            ? Math.round(currentEndingArr * parsedFxRate)
            : currentEndingArr * parsedFxRate
          : null
        : currentEndingArr
      : null;

  const handleTargetChange = (nextCurrency: string) => {
    setTargetCurrency(nextCurrency);
    setFxRateStr(String(getDefaultFxRate(normalizedCurrent, nextCurrency)));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSameCurrency) {
      setError(`Model is already denominated in ${normalizedCurrent}. Choose a different target currency.`);
      return;
    }
    if (scaleValues && !isRateValid) {
      setError('FX rate must be a finite number greater than 0.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onConvert(targetCurrency, scaleValues ? parsedFxRate : undefined, scaleValues);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert model currency');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(14, 21, 18, 0.55)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Switch Model Currency"
    >
      <div
        className="editorial-card w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-2xl leading-none">
              Model Currency &amp; FX Conversion
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {modelName || modelId} &bull; Active denomination:{' '}
              <span className="font-mono-num font-semibold" style={{ color: 'var(--text-primary)' }}>
                {normalizedCurrent}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex items-center justify-center h-8 w-8 rounded-md border text-[var(--text-primary)] hover:opacity-80 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
            aria-label="Close"
          >
            <X className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Target Currency EditorialSelect */}
          <div className="text-xs space-y-1.5">
            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
              Target Currency
            </span>
            <EditorialSelect
              ariaLabel="Target Currency"
              value={targetCurrency}
              options={currencyOptions}
              onChange={handleTargetChange}
              size="md"
              className="w-full"
              menuWidth="trigger"
              searchable
              disabled={submitting}
            />
          </div>

          {/* Conversion Mode Toggle */}
          <div className="space-y-2">
            <span className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Conversion Behavior
            </span>
            <div className="grid grid-cols-1 gap-2">
              <label
                className="flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors"
                style={{
                  borderColor: scaleValues ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: scaleValues ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                }}
              >
                <input
                  type="radio"
                  name="currency-scale-mode"
                  checked={scaleValues}
                  onChange={() => {
                    setScaleValues(true);
                    setError(null);
                  }}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <div className="text-xs">
                  <div className="font-semibold">Scale all monetary values at FX rate</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    Converts cash, CAC, OpEx, pricing tiers, Van Westendorp survey, salaries, MRR
                    triggers, fundraising rounds, business case, and actuals while keeping ratios &amp;
                    margins invariant.
                  </div>
                </div>
              </label>

              <label
                className="flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors"
                style={{
                  borderColor: !scaleValues ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: !scaleValues ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                }}
              >
                <input
                  type="radio"
                  name="currency-scale-mode"
                  checked={!scaleValues}
                  onChange={() => {
                    setScaleValues(false);
                    setError(null);
                  }}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <div className="text-xs">
                  <div className="font-semibold">Change currency label only</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    Updates the currency code and formatting symbol without multiplying existing numbers.
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* FX Rate Input when scaling */}
          {scaleValues && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="currency-fx-rate" className="font-medium" style={{ color: 'var(--text-muted)' }}>
                  FX Rate ({normalizedCurrent} &rarr; {targetCurrency})
                </label>
                {Number(fxRateStr) !== suggestedRate && (
                  <button
                    type="button"
                    onClick={() => setFxRateStr(String(suggestedRate))}
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset default ({suggestedRate})</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="currency-fx-rate"
                  type="number"
                  step="any"
                  min="0"
                  value={fxRateStr}
                  onChange={(e) => {
                    setFxRateStr(e.target.value);
                    setError(null);
                  }}
                  disabled={submitting}
                  className="editorial-input font-mono-num flex-1 h-8 text-xs text-right"
                  placeholder={String(suggestedRate)}
                />
                <span className="text-xs font-mono-num shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {targetCurrency} / {normalizedCurrent}
                </span>
              </div>
              <p className="text-[11px] font-mono-num" style={{ color: 'var(--text-faint)' }}>
                {isRateValid
                  ? `1 ${normalizedCurrent} = ${parsedFxRate.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${targetCurrency}`
                  : 'Enter a positive FX multiplier'}
              </p>
            </div>
          )}

          {/* Live Ending ARR Preview */}
          {currentEndingArr !== undefined && Number.isFinite(currentEndingArr) && (
            <div
              className="p-3 rounded-lg border space-y-1.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}
            >
              <div
                className="text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Live Conversion Preview &bull; Ending ARR
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
                <div>
                  <span className="font-semibold">{formatMoney(currentEndingArr, normalizedCurrent)}</span>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>
                    ({formatCompactMoney(currentEndingArr, normalizedCurrent)})
                  </span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <div>
                  {projectedEndingArr !== null ? (
                    <>
                      <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                        {formatMoney(projectedEndingArr, targetCurrency)}
                      </span>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        ({formatCompactMoney(projectedEndingArr, targetCurrency)})
                      </span>
                    </>
                  ) : (
                    <span style={{ color: 'var(--text-faint)' }}>Enter valid FX rate</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{
                backgroundColor: 'var(--crimson-soft)',
                color: 'var(--crimson)',
                borderColor: 'var(--crimson)',
              }}
            >
              {error}
            </div>
          )}

          <div
            className="flex items-center justify-end gap-2 pt-2 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="editorial-btn h-8 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isSameCurrency || (scaleValues && !isRateValid)}
              className="editorial-btn editorial-btn-primary h-8 text-xs"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? 'Converting...'
                  : scaleValues
                    ? `Convert & Scale to ${targetCurrency}`
                    : `Switch Label to ${targetCurrency}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
