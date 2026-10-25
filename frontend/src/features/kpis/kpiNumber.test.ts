import { describe, expect, it } from 'vitest';
import type { KPIRecommendation } from '../../types';
import { kpiProvenance, kpiStatus } from './kpiNumber';

const base = { name: 'Total Sales Revenue', priority: 'CRITICAL', confidence: 0.95, reason: 'r' } as KPIRecommendation;

describe('kpiStatus', () => {
  it('is verified when recomputed and sensible', () => {
    expect(kpiStatus({ ...base, verified: true, sensible: true, warnings: [] })).toBe('verified');
  });
  it('is failed when it was not reproduced', () => {
    expect(kpiStatus({ ...base, verified: false })).toBe('failed');
  });
  it('is ambiguous when computed but flagged', () => {
    expect(kpiStatus({ ...base, verified: true, warnings: ['a rate was added up'] })).toBe('ambiguous');
    expect(kpiStatus({ ...base, verified: true, sensible: false })).toBe('ambiguous');
  });
  it('is derived when nothing was recorded about verification', () => {
    expect(kpiStatus({ ...base })).toBe('derived');
  });
});

describe('kpiProvenance', () => {
  it('uses only what the server recorded', () => {
    const provenance = kpiProvenance({
      ...base,
      formula: "SUM('Sales'[amount])",
      question: 'How much money came in from sales?',
      verification_note: 'computed on 960 rows of the cleaned dataset',
      trace: { roles: [{ role: 'revenue', chosen: 'amount' }], rows: { total: 960, used: 960 } },
    });
    expect(provenance).toEqual({
      question: 'How much money came in from sales?',
      formula: "SUM('Sales'[amount])",
      columns: ['amount'],
      rowsUsed: 960,
      rowsTotal: 960,
      notes: ['computed on 960 rows of the cleaned dataset'],
    });
  });

  it('falls back to the trace question and drops repeated columns', () => {
    const provenance = kpiProvenance({
      ...base,
      trace: { question: 'Q?', roles: [{ role: 'a', chosen: 'x' }, { role: 'b', chosen: 'x' }, { role: 'c', chosen: null }] },
    });
    expect(provenance?.question).toBe('Q?');
    expect(provenance?.columns).toEqual(['x']);
  });

  it('is undefined when there is nothing to show', () => {
    expect(kpiProvenance({ ...base })).toBeUndefined();
  });
});
