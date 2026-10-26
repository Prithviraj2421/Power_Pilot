import { describe, expect, it } from 'vitest';

const RAW = /\b(?:bg|text|border|ring|from|to|via|fill|stroke|shadow|divide|outline|decoration|placeholder|accent|caret)-(?:white|black|gray|slate|zinc|neutral|purple|violet|indigo|blue|emerald|green|red|amber|yellow|orange|sky|pink|rose|teal|fuchsia|lime|cyan)(?:-\d{2,3})?(?:\/\d+)?\b/g;

// every source file except the tests themselves, read as text
const files = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('the design tokens are the only colours', () => {
  it('reads the source files', () => {
    expect(Object.keys(files).length).toBeGreaterThan(100);
  });

  it('no source file uses a raw palette utility (it would not follow the theme or the meaning colours)', () => {
    const offenders = Object.entries(files).flatMap(([file, text]) => {
      const found = text.match(RAW);
      return found ? [`${file}: ${[...new Set(found)].join(', ')}`] : [];
    });
    expect(offenders).toEqual([]);
  });
});
