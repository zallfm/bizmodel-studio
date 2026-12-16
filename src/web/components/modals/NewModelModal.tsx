/**
 * New Model & Model Duplication Modal (4 Built-In Vertical Templates).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import { Copy, Plus, X } from 'lucide-react';
import type { BusinessModel } from '../../../domain/types.js';
import { api, type ModelTemplateSummary } from '../../api.js';
import { getDefaultFxRate, SUPPORTED_CURRENCIES } from '../../utils/format.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

export interface NewModelModalProps {
  open: boolean;
  currentModelId: string;
  currentModelName: string;
  onClose: () => void;
  onCreated: (model: BusinessModel) => void;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function NewModelModal({
  open,
  currentModelId,
  currentModelName,
  onClose,
  onCreated,
}: NewModelModalProps) {
  const [mode, setMode] = useState<'template' | 'duplicate'>('template');
  const [templates, setTemplates] = useState<ModelTemplateSummary[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [currency, setCurrency] = useState<string>('USD');
  const [fxRateStr, setFxRateStr] = useState<string>('1');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currencyOptions: SelectOption<string>[] = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: `${c.symbol} ${c.code} — ${c.name}`,
        badge: c.symbol,
        badgeTone: c.code === 'IDR' || c.code === 'USD' ? 'emerald' : 'neutral',
        description: c.zeroDecimal
          ? `Zero-decimal (1 USD ≈ ${c.defaultRateFromUsd.toLocaleString('en-US')} ${c.code})`
          : `1 USD ≈ ${c.defaultRateFromUsd} ${c.code}`,
      })),
    [],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    api
      .listTemplates()
      .then((list) => {
        setTemplates(list);
        if (list[0] && !selectedTemplateId) {
          setSelectedTemplateId(list[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load starter templates');
      });
  }, [open, selectedTemplateId]);

  if (!open) return null;

  const resetForm = () => {
    setName('');
    setId('');
    setIdTouched(false);
    setCurrency('USD');
    setFxRateStr('1');
    setError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency);
    setFxRateStr(String(getDefaultFxRate('USD', nextCurrency)));
    setError(null);
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!idTouched) {
      setId(slugify(nextName));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = slugify(id);
    if (!cleanId) {
      setError('Model slug ID is required (lowercase letters, numbers, hyphens).');
      return;
    }
    const parsedFxRate = Number(fxRateStr);
    if (mode === 'template' && currency !== 'USD' && (!Number.isFinite(parsedFxRate) || parsedFxRate <= 0)) {
      setError('FX Rate vs USD must be a finite number greater than 0.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created =
        mode === 'template'
          ? await api.createModel({
              id: cleanId,
              name: name.trim() || undefined,
              templateId: selectedTemplateId || undefined,
              currency,
              fxRate: currency !== 'USD' ? parsedFxRate : undefined,
            })
          : await api.duplicateModel(
              currentModelId,
              cleanId,
              name.trim() || `${currentModelName} (Copy)`,
            );
      onCreated(created);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create model');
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
      aria-label="Create New Financial Model"
    >
      <div
        className="editorial-card w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-2xl leading-none">
              New Financial Model Workspace
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Instantiate from a vertical starter template or duplicate an existing model
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center justify-center h-8 w-8 rounded-md border text-[var(--text-primary)] hover:opacity-80 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
            aria-label="Close"
          >
            <X className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Mode Tabs */}
          <div
            className="inline-flex rounded-md p-0.5 border text-xs"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={() => setMode('template')}
              className="px-3 py-1 rounded font-medium cursor-pointer"
              style={{
                backgroundColor: mode === 'template' ? 'var(--accent)' : 'transparent',
                color: mode === 'template' ? 'var(--accent-contrast)' : 'var(--text-muted)',
              }}
            >
              From Starter Template ({templates.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('duplicate')}
              disabled={!currentModelId}
              className="px-3 py-1 rounded font-medium cursor-pointer"
              style={{
                backgroundColor: mode === 'duplicate' ? 'var(--accent)' : 'transparent',
                color: mode === 'duplicate' ? 'var(--accent-contrast)' : 'var(--text-muted)',
              }}
            >
              Duplicate Current ({currentModelId || 'none'})
            </button>
          </div>

          {mode === 'template' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {templates.map((tpl) => {
                const selected = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className="text-left p-3 rounded-lg border transition-colors cursor-pointer"
                    style={{
                      borderColor: selected ? 'var(--accent)' : 'var(--border)',
                      backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    }}
                  >
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs">{tpl.name}</span>
                      <span
                        className="inline-block w-fit mt-1 text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded whitespace-nowrap"
                        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                      >
                        {tpl.industry}
                      </span>
                    </div>
                    <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                      {tpl.description}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Model Display Name
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Acme Series A Plan"
                className="editorial-input w-full h-8 text-xs"
              />
            </label>

            <label className="text-xs space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Directory Slug ID (^[a-z0-9-]+$)
              </span>
              <input
                type="text"
                required
                value={id}
                onChange={(e) => {
                  setIdTouched(true);
                  setId(e.target.value);
                }}
                placeholder="e.g. acme-series-a"
                className="editorial-input font-mono-num w-full h-8 text-xs"
              />
            </label>
          </div>

          {mode === 'template' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="text-xs space-y-1">
                <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                  Model Currency
                </span>
                <EditorialSelect
                  ariaLabel="Model Currency"
                  value={currency}
                  options={currencyOptions}
                  onChange={handleCurrencyChange}
                  size="md"
                  className="w-full"
                  menuWidth="trigger"
                  searchable
                />
              </div>

              {currency !== 'USD' && (
                <label className="text-xs space-y-1">
                  <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                    FX Rate vs USD (1 USD = {currency})
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={fxRateStr}
                    onChange={(e) => setFxRateStr(e.target.value)}
                    placeholder={String(getDefaultFxRate('USD', currency))}
                    className="editorial-input font-mono-num w-full h-8 text-xs text-right"
                  />
                </label>
              )}
            </div>
          )}

          {error && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <button type="button" onClick={handleClose} className="editorial-btn h-8 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="editorial-btn editorial-btn-primary h-8 text-xs">
              {mode === 'template' ? <Plus className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{submitting ? 'Creating...' : mode === 'template' ? 'Create Model' : 'Duplicate Model'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
