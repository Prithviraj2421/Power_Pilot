import tokensCss from './tokens.css?raw';

export type ThemeName = 'dark' | 'light';

/** `--pp-*` custom properties of one theme block in tokens.css, name without the prefix. tokens.css is the single source: charts and three.js read it here. */
function parseBlock(selector: string): Record<string, string> {
  const start = tokensCss.indexOf(selector);
  const open = tokensCss.indexOf('{', start);
  const close = tokensCss.indexOf('\n}', open);
  const out: Record<string, string> = {};
  for (const m of tokensCss.slice(open + 1, close).matchAll(/--pp-([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const DARK = parseBlock(':root {');
const LIGHT = { ...DARK, ...parseBlock("[data-theme='light'] {") };

export function themeTokens(theme: ThemeName): Readonly<Record<string, string>> {
  return theme === 'light' ? LIGHT : DARK;
}

export interface ChartColors {
  /** Series ramp: the accent first, then lighter and neutral steps. One hue, so colour keeps its meaning. */
  series: readonly string[];
  grid: string;
  axis: string;
  tooltipBackground: string;
  tooltipBorder: string;
  tooltipText: string;
  primary: string;
  success: string;
  warning: string;
  danger: string;
  derived: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** Mixes two #rrggbb colours; `amount` is the share of `b`. */
export function mixHex(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const channel = (x: number, y: number) => Math.round(x + (y - x) * amount).toString(16).padStart(2, '0');
  return `#${channel(ar, br)}${channel(ag, bg)}${channel(ab, bb)}`;
}

export function chartColors(theme: ThemeName): ChartColors {
  const t = themeTokens(theme);
  const back = t['card'];
  return {
    series: [t['primary'], mixHex(t['primary'], back, 0.35), t['fg-muted'], mixHex(t['primary'], back, 0.6), t['fg-subtle'], mixHex(t['fg-2'], back, 0.5), mixHex(t['primary'], t['fg'], 0.4)],
    grid: mixHex(t['fg-subtle'], back, 0.75),
    axis: t['fg-muted'],
    tooltipBackground: t['card'],
    tooltipBorder: mixHex(t['fg-subtle'], back, 0.6),
    tooltipText: t['fg'],
    primary: t['primary'],
    success: t['success'],
    warning: t['warning'],
    danger: t['danger'],
    derived: t['derived'],
  };
}
