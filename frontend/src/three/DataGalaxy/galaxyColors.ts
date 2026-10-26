import { chartColors, themeTokens, type ThemeName } from '../../theme/colors';
import type { RoleFamily } from '../../features/relationships/galaxyData';

/** Six families, six colours from the theme (the accent and its tints, plus neutrals), so the galaxy stays inside the one-accent rule. */
export function familyColors(theme: ThemeName): Record<RoleFamily, string> {
  const s = chartColors(theme).series;
  return { money: s[0], quantity: s[1], time: s[3], entity: s[2], category: s[5], other: themeTokens(theme)['fg-subtle'] };
}

export function galaxyTokens(theme: ThemeName) {
  const t = themeTokens(theme);
  return { edge: t['fg-subtle'], correlation: t['derived'], dim: t['border'], text: t['fg'], selected: t['warning'] };
}
