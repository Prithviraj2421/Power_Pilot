import { describe, expect, it } from 'vitest';
import { formatNumber, unitForKind } from './formatNumber';

const RUPEE = '₹';

describe('formatNumber', () => {
  it('chooses decimals from the size of the value', () => {
    expect(formatNumber(2197699.91)).toBe('2,197,700');
    expect(formatNumber(12.3456)).toBe('12.35');
    expect(formatNumber(0.012345)).toBe('0.0123');
    expect(formatNumber(476)).toBe('476');
  });

  it('writes counts as whole numbers', () => {
    expect(formatNumber(1234.6, { unit: 'count' })).toBe('1,235');
  });

  it('writes percentages, from a percent or from a fraction', () => {
    expect(formatNumber(12.34, { unit: 'percent' })).toBe('12.3%');
    expect(formatNumber(0.953, { unit: 'fraction', decimals: 0 })).toBe('95%');
  });

  it('groups rupees the Indian way, with the sign, only when the data says INR', () => {
    expect(formatNumber(2197699.91, { unit: 'currency', currency: 'INR' })).toBe(`${RUPEE}21,97,700`);
    expect(formatNumber(-1500, { unit: 'currency', currency: 'INR' })).toBe(`-${RUPEE}1,500`);
    expect(formatNumber(2197699.91, { unit: 'currency', currency: 'USD' })).toBe('$2,197,700');
  });

  it('never assumes a currency: no evidence means no symbol and ordinary grouping', () => {
    expect(formatNumber(2197699.91, { unit: 'currency' })).toBe('2,197,700');
    expect(formatNumber(2197699.91, { unit: 'currency', currency: null })).toBe('2,197,700');
    expect(formatNumber(1999.5, { unit: 'currency', currency: 'XYZ' })).toBe('2,000');
  });

  it('keeps paise on small money', () => {
    expect(formatNumber(499.5, { unit: 'currency', currency: 'INR' })).toBe(`${RUPEE}499.50`);
  });

  it('is null for anything that is not a finite number, so the UI says "not computed"', () => {
    expect(formatNumber(null)).toBeNull();
    expect(formatNumber(undefined)).toBeNull();
    expect(formatNumber(Number.NaN)).toBeNull();
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('can drop trailing zeros for values compared digit by digit', () => {
    expect(formatNumber(2261537, { decimals: 6, trim: true })).toBe('2,261,537');
    expect(formatNumber(0.5, { decimals: 6, trim: true })).toBe('0.5');
  });

  it('does not print a minus sign for a value that rounds to zero', () => {
    expect(formatNumber(-0.0001, { decimals: 2 })).toBe('0.00');
  });

  it('maps the server value_kind to a unit', () => {
    expect(unitForKind('money')).toBe('currency');
    expect(unitForKind('percent')).toBe('percent');
    expect(unitForKind('count')).toBe('count');
    expect(unitForKind('number')).toBe('number');
    expect(unitForKind(undefined)).toBe('number');
    expect(unitForKind('')).toBe('number');
  });
});
