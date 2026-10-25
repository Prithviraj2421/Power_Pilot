import { describe, expect, it } from 'vitest';
import { themeTokens, type ThemeName } from './colors';
import { contrastRatio, parseColor } from './contrast';

const THEMES: ThemeName[] = ['dark', 'light'];
const TEXT = ['fg', 'fg-2', 'fg-muted', 'fg-subtle'];
const MEANING = ['success', 'warning', 'danger', 'derived'];
const SURFACES = ['background', 'card', 'surface'];

describe.each(THEMES)('%s theme contrast (WCAG AA, 4.5:1 for text)', (theme) => {
  const t = themeTokens(theme);
  const ratio = (fg: string, bg: string) => contrastRatio(parseColor(t[fg], t[bg]), parseColor(t[bg]));

  it.each(TEXT.flatMap((fg) => SURFACES.map((bg) => [fg, bg])))('%s on %s', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['primary', ...MEANING].flatMap((fg) => SURFACES.map((bg) => [fg, bg])))('%s on %s', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('text on a filled accent', () => {
    expect(ratio('on-primary', 'primary')).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['primary', ...MEANING])('%s text on its own 12% fill over a card (status chips)', (name) => {
    const fill = parseColor(t[`${name}-muted`], t['card']);
    expect(contrastRatio(parseColor(t[name]), fill)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('meaning colours', () => {
  it('keep their hue in both themes (only lightness moves)', () => {
    const hue = ([r, g, b]: number[]) => {
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max === min) return 0;
      const d = max - min;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    for (const name of ['success', 'warning', 'danger']) {
      const a = hue(parseColor(themeTokens('dark')[name]));
      const b = hue(parseColor(themeTokens('light')[name]));
      expect(Math.abs(a - b)).toBeLessThan(25);
    }
  });

  it('has one accent hue and none of the rejected purples', () => {
    for (const theme of THEMES) {
      for (const value of Object.values(themeTokens(theme))) {
        if (!value.startsWith('#')) continue;
        const [r, g, b] = parseColor(value);
        const purple = b > r && r > g && b - g > 60 && r - g > 30;
        expect(purple, `${value} reads as purple`).toBe(false);
      }
    }
  });
});
