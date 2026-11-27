import { useMemo } from 'react';
import { chartColors } from '../../theme/colors';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { formatKind } from './studioFormat';

/** The chart palette for the current theme (one hue, so colour keeps its meaning). */
export function useChartColors() {
  const theme = usePreferencesStore((s) => s.theme);
  return useMemo(() => chartColors(theme), [theme]);
}

/** What a screen reader hears for a chart: its title and its values, the same ones the table view lists. */
export function summarise(title: string, points: { label: string; value: number | null }[], kind: string, currency: string | null, limit = 6): string {
  const shown = points.slice(0, limit).map((p) => `${p.label} ${formatKind(p.value, kind, currency)}`);
  return `${title}: ${shown.join(', ')}${points.length > limit ? `, and ${points.length - limit} more` : ''}`;
}
