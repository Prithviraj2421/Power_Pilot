import { describe, expect, it } from 'vitest';
import { calloutText, datePresets, describeRange, formatKind } from './studioFormat';

describe('formatKind', () => {
  it('writes money with the data\'s currency and never invents one', () => {
    expect(formatKind(2197699.91, 'money', 'INR')).toBe('₹21,97,700');
    expect(formatKind(1500, 'money', null)).toBe('1,500');
  });

  it('writes a percent, a count and a plain number by their kind, and says so when there is no number', () => {
    expect(formatKind(9.58, 'percent', null)).toBe('9.6%');
    expect(formatKind(4446, 'count', null)).toBe('4,446');
    expect(formatKind(0.2, 'number', null)).toBe('0.2000'); // the app's one way of writing a small number
    expect(formatKind(null, 'money', 'INR')).toBe('not computed');
  });
});

describe('calloutText', () => {
  it('joins the sentence and formats each number by its own kind', () => {
    const parts = [{ text: 'East brings ' }, { value: 78652.43, kind: 'money' as const }, { text: ', ' }, { value: 28.5, kind: 'percent' as const }, { text: ' of the total.' }];

    expect(calloutText(parts, null)).toBe('East brings 78,652, 28.5% of the total.');
  });
});

describe('datePresets', () => {
  it('counts back from the last day in the data, not from today', () => {
    const presets = Object.fromEntries(datePresets('2023-01-03', '2024-11-22').map((p) => [p.id, p]));

    expect(presets.last30).toMatchObject({ from: '2024-10-24', to: '2024-11-22' });
    expect(presets.last90).toMatchObject({ from: '2024-08-25', to: '2024-11-22' });
    expect(presets.ytd).toMatchObject({ from: '2024-01-01', to: '2024-11-22' });
    expect(presets.month).toMatchObject({ from: '2024-11-01', to: '2024-11-22' });
  });

  it('starts with All time, and leaves out a range that is the whole file', () => {
    const ids = datePresets('2024-11-05', '2024-11-22').map((p) => p.id);

    expect(ids[0]).toBe('all');
    expect(ids).not.toContain('last30'); // 30 days back is before the first day: that is "All time"
    expect(ids).not.toContain('last90');
  });

  it('never goes earlier than the first day of the data', () => {
    const presets = datePresets('2024-10-01', '2024-11-22');

    expect(presets.find((p) => p.id === 'last90')).toBeUndefined();
    expect(presets.find((p) => p.id === 'last30')?.from).toBe('2024-10-24');
  });
});

describe('describeRange', () => {
  it('describes both ends, one end, or neither', () => {
    expect(describeRange('2024-01-01', '2024-03-31')).toBe('2024-01-01 to 2024-03-31');
    expect(describeRange('2024-01-01', null)).toBe('from 2024-01-01');
    expect(describeRange(null, '2024-03-31')).toBe('up to 2024-03-31');
    expect(describeRange(null, null)).toBe('all dates');
  });
});
