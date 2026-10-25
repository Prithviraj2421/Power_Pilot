/** One way to write a number everywhere. Pure: no React, no locale surprises. */

export type NumberUnit = 'number' | 'count' | 'percent' | 'fraction' | 'currency';

export interface FormatOptions {
  unit?: NumberUnit;
  /** ISO code from the data (`dataset_profile.metadata.currency`). Unknown means no symbol: a currency is never assumed. */
  currency?: string | null;
  /** Fixed number of decimals; otherwise chosen from the size of the value. */
  decimals?: number;
  /** Drop trailing zeros (up to `decimals`), for values that are compared digit by digit. */
  trim?: boolean;
}

export const NOT_COMPUTED = 'not computed';

const SYMBOLS: Record<string, string> = { INR: '\u20B9', USD: '$', EUR: '\u20AC', GBP: '\u00A3', JPY: '\u00A5' };

/** INR is grouped the Indian way (12,34,567); everything else the usual way (1,234,567). */
function localeFor(currency?: string | null): string {
  return currency === 'INR' ? 'en-IN' : 'en-US';
}

export function defaultDecimals(value: number, unit: NumberUnit = 'number'): number {
  if (unit === 'count') return 0;
  if (unit === 'percent' || unit === 'fraction') return 1;
  const size = Math.abs(value);
  if (size >= 1000) return 0;
  if (unit === 'number' && Number.isInteger(value)) return 0; // a whole quantity reads as 476, not 476.00 (money keeps its paise)
  if (size >= 1 || unit === 'currency') return 2;
  return 4;
}

/** The text for a value, or null when it is missing or not a finite number (the caller shows "not computed"). */
export function formatNumber(value: number | null | undefined, options: FormatOptions = {}): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const unit = options.unit ?? 'number';
  const shown = unit === 'fraction' ? value * 100 : value;
  const digits = options.decimals ?? defaultDecimals(shown, unit);
  const text = Math.abs(shown).toLocaleString(localeFor(options.currency), { minimumFractionDigits: options.trim ? 0 : digits, maximumFractionDigits: digits });
  const sign = shown < 0 && Number(text.replace(/[^\d.]/g, '')) !== 0 ? '-' : '';
  if (unit === 'percent' || unit === 'fraction') return `${sign}${text}%`;
  if (unit === 'currency') {
    const symbol = options.currency ? SYMBOLS[options.currency] : undefined;
    return `${sign}${symbol ?? ''}${text}`;
  }
  return `${sign}${text}`;
}

/** A short form for chart axes: 12K, 3.4M (or 12K, 3.4L, 2.1Cr when the currency is INR). Exact values are always shown in tooltips and tables. */
export function formatCompact(value: number, currency?: string | null): string {
  if (!Number.isFinite(value)) return '';
  return new Intl.NumberFormat(localeFor(currency), { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

/** Maps the server's `value_kind` to a unit. */
export function unitForKind(kind: string | undefined | null): NumberUnit {
  if (kind === 'money') return 'currency';
  if (kind === 'percent') return 'percent';
  if (kind === 'count') return 'count';
  return 'number';
}
