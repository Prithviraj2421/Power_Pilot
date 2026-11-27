import type { DashboardView } from './types';

/** A small, hand-written dashboard payload for the tests: two regions, a trend, a share chart and one chart that could not be drawn. */
export function studioView(overrides: Partial<DashboardView> = {}): DashboardView {
  const provenance = { measure: 'Sales', aggregate: 'sum', text: 'Sum of Sales by Region', rows_used: 120, rows_total: 120, why: 'Region has 2 different values here.' };
  return {
    catalog: {
      date: { column: 'Order Date', min: '2024-01-01', max: '2024-06-30' },
      slicers: [
        { column: 'Region', distinct: 2, values: [{ value: 'East', rows: 70 }, { value: 'West', rows: 50 }] },
        { column: 'Segment', distinct: 2, values: [{ value: 'Retail', rows: 80 }, { value: 'Online', rows: 40 }] },
      ],
      measures: [
        { column: 'Sales', label: 'Sum Sales', aggregate: 'sum', text: 'Sum of Sales', value_kind: 'money', default: true },
        { column: 'Discount', label: 'Average Discount', aggregate: 'mean', text: 'Average of Discount', value_kind: 'number', default: false },
      ],
      dimensions: [
        { column: 'Region', default: true },
        { column: 'Segment', default: false },
      ],
    },
    applied: { date: null, categories: {}, active: false, measure: 'Sales', dimension: 'Region' },
    summary: { rows_total: 120, rows_used: 120, date_from: '2024-01-01', date_to: '2024-06-30' },
    kpis: [
      { name: 'Total Sales Revenue', question: 'How much came in?', value: 5000, value_kind: 'money', formula: "SUM('t'[Sales])", spark: [{ label: '2024-01', value: 800 }, { label: '2024-02', value: 900 }, { label: '2024-03', value: 1000 }],
        compare: { label: 'Latest complete month 2024-05 vs 2024-04', current: 1100, previous: 1000, change_pct: 10 } },
      { name: 'Active Customer Count', question: '', value: null, value_kind: 'count', formula: null, spark: [], compare: null },
    ],
    callouts: [{ id: 'leader', title: 'Biggest contributor', parts: [{ text: 'East brings ' }, { value: 3000, kind: 'money' }, { text: ', ' }, { value: 60, kind: 'percent' }, { text: ' of the total.' }] }],
    charts: [
      { id: 'trend', type: 'line', title: 'Over time', status: 'ok', value_kind: 'money', partial_last: true, reference: 900, provenance: { ...provenance, text: 'Sum of Sales by month' },
        points: [{ label: '2024-01', value: 800, rows: 20 }, { label: '2024-02', value: 900, rows: 20 }, { label: '2024-03', value: 1000, rows: 20 }] },
      { id: 'by_dimension', type: 'bar', title: 'By Region', status: 'ok', value_kind: 'money', dimension: 'Region', groups_total: 2, groups_shown: 2, total: 5000, provenance,
        points: [{ label: 'East', value: 3000, rows: 70, share: 60 }, { label: 'West', value: 2000, rows: 50, share: 40 }] },
      { id: 'share', type: 'donut', title: 'Share by Segment', status: 'ok', value_kind: 'money', dimension: 'Segment', groups_total: 2, groups_shown: 2, total: 5000, provenance: { ...provenance, text: 'Sum of Sales by Segment' },
        points: [{ label: 'Retail', value: 3500, rows: 80, share: 70 }, { label: 'Online', value: 1500, rows: 40, share: 30 }] },
      { id: 'scatter', type: 'note', title: 'Two columns together', status: 'unavailable', reason: 'No pair of numeric columns passed the statistical checks for moving together, so none is drawn.' },
    ],
    ...overrides,
  };
}
