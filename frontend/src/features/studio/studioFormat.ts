import { formatNumber, unitForKind, type NumberUnit } from '../../utils/formatNumber';
import type { CalloutPart } from './types';

/** A number the way the rest of the app writes it: the server's kind picks the unit, the data's currency (never assumed) the symbol. */
export function formatKind(value: number | null | undefined, kind: string | undefined, currency: string | null, decimals?: number): string {
  return formatNumber(value, { unit: unitForKind(kind) as NumberUnit, currency, decimals }) ?? 'not computed';
}

/** A callout sentence as plain text: text pieces as they are, numbers formatted. */
export function calloutText(parts: CalloutPart[], currency: string | null): string {
  return parts.map((p) => ('text' in p ? p.text : formatKind(p.value, p.kind, currency))).join('');
}

export interface DatePreset {
  id: string;
  label: string;
  from: string | null;
  to: string | null;
}

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (value: string) => new Date(`${value}T00:00:00Z`);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

/**
 * Quick ranges counted back from the last day in the data (not from today: a file from last year would show nothing), never earlier than its first day.
 * A range that would equal the whole file is left out, since "All time" already is that.
 */
export function datePresets(min: string, max: string): DatePreset[] {
  const last = utc(max);
  const first = utc(min);
  const clamp = (date: Date) => (date < first ? first : date);
  const candidates: DatePreset[] = [
    { id: 'last30', label: 'Last 30 days', from: iso(clamp(addDays(last, -29))), to: max },
    { id: 'last90', label: 'Last 90 days', from: iso(clamp(addDays(last, -89))), to: max },
    { id: 'ytd', label: 'This year', from: iso(clamp(new Date(Date.UTC(last.getUTCFullYear(), 0, 1)))), to: max },
    { id: 'month', label: 'Latest month', from: iso(clamp(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1)))), to: max },
  ];
  return [{ id: 'all', label: 'All time', from: null, to: null }, ...candidates.filter((p) => p.from !== min)];
}

/** "2024-01-01 to 2024-03-31", or just one end when only one is set. */
export function describeRange(from: string | null, to: string | null): string {
  if (from && to) return `${from} to ${to}`;
  if (from) return `from ${from}`;
  if (to) return `up to ${to}`;
  return 'all dates';
}
