/**
 * Financial Formatting & Download Utilities.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
  zeroDecimal: boolean;
  defaultRateFromUsd: number;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyOption[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar', zeroDecimal: false, defaultRateFromUsd: 1 },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', zeroDecimal: true, defaultRateFromUsd: 16000 },
  { code: 'EUR', symbol: '€', name: 'Euro', zeroDecimal: false, defaultRateFromUsd: 0.92 },
  { code: 'GBP', symbol: '£', name: 'British Pound', zeroDecimal: false, defaultRateFromUsd: 0.79 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', zeroDecimal: false, defaultRateFromUsd: 1.34 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', zeroDecimal: false, defaultRateFromUsd: 1.54 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', zeroDecimal: true, defaultRateFromUsd: 155 },
];

const CURRENCY_META_MAP: Record<string, CurrencyOption> = Object.fromEntries(
  SUPPORTED_CURRENCIES.map((c) => [c.code, c]),
);

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  IDR: 'Rp ',
  SGD: 'S$',
  AUD: 'A$',
  JPY: '¥',
};

export function isZeroDecimalCurrency(currency: string): boolean {
  const code = currency.trim().toUpperCase();
  return CURRENCY_META_MAP[code]?.zeroDecimal ?? false;
}

export function getDefaultFxRate(fromCurrency: string, toCurrency: string): number {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();
  if (!from || !to || from === to) return 1;
  const fromRate = CURRENCY_META_MAP[from]?.defaultRateFromUsd;
  const toRate = CURRENCY_META_MAP[to]?.defaultRateFromUsd;
  if (!fromRate || !toRate) return 1;
  const raw = toRate / fromRate;
  return Number(raw.toPrecision(6));
}

export function getCurrencyDisplaySymbol(currency: string): string {
  const code = currency.trim().toUpperCase();
  return CURRENCY_META_MAP[code]?.symbol ?? code;
}

function getCurrencySymbol(currency: string): string {
  return CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} `;
}

export function formatMoney(value: number, currency = 'USD', decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const symbol = getCurrencySymbol(currency);
  const resolvedDecimals = isZeroDecimalCurrency(currency) ? 0 : decimals;
  return `${sign}${symbol}${abs.toLocaleString('en-US', {
    minimumFractionDigits: resolvedDecimals,
    maximumFractionDigits: resolvedDecimals,
  })}`;
}

export function formatCompactMoney(value: number, currency = 'USD'): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const symbol = getCurrencySymbol(currency);
  if (abs >= 1_000_000_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000_000_000).toFixed(2)}T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000_000).toFixed(2)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${symbol}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

export function formatMultiple(value: number | null | undefined, suffix = 'x', decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}${suffix}`;
}

export function downloadBinaryBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain'): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  downloadBinaryBlob(filename, blob);
}
