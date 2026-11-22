import { describe, expect, it } from 'vitest';
import { themeTokens, type ThemeName } from './colors';
import { contrastRatio, parseColor } from './contrast';

/** WCAG 1.4.11: the parts of a control needed to see it, and graphics that carry meaning, need 3:1 against what they sit on. */
const THEMES: ThemeName[] = ['dark', 'light'];
const SURFACES = ['background', 'card', 'surface'];
const GRAPHICS = ['primary', 'success', 'warning', 'danger', 'derived'];

describe.each(THEMES)('%s theme non-text contrast (3:1)', (theme) => {
  const t = themeTokens(theme);
  const ratio = (fg: string, bg: string) => contrastRatio(parseColor(t[fg], t[bg]), parseColor(t[bg]));

  it.each(SURFACES)('the focus ring (primary, 2px outline in index.css) on %s', (bg) => {
    expect(ratio('primary', bg)).toBeGreaterThanOrEqual(3);
  });

  it.each(GRAPHICS.flatMap((fg) => SURFACES.map((bg) => [fg, bg])))('icon and status colour %s on %s', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  // Known gap, measured not hidden: a text field is `bg-surface border border-border` on a card. Both its fill and its hairline border are far below 3:1
  // against the card (the focus ring is what makes the field visible while in use). `it.fails` keeps this honest: when a stronger field border token
  // lands this test starts failing, and the `.fails` must be removed.
  it.fails('a text field border over a card reaches 3:1', () => {
    expect(ratio('border', 'card')).toBeGreaterThanOrEqual(3);
  });

  it.fails('a text field fill (surface) against a card reaches 3:1', () => {
    expect(ratio('surface', 'card')).toBeGreaterThanOrEqual(3);
  });
});
