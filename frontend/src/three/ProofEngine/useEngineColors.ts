import { useMemo } from 'react';
import { Color } from 'three';
import { themeTokens, type ThemeName } from '../../theme/colors';

/** The colours come from the same tokens as the page, so the light theme works and the meanings stay: cyan kept, red refused, green output. */
export function useEngineColors(theme: ThemeName) {
  return useMemo(() => {
    const t = themeTokens(theme);
    return {
      raw: new Color(t['fg-subtle']),
      kept: new Color(t['primary']),
      refused: new Color(t['danger']),
      output: new Color(t['success']),
      ringIdle: new Color(t['fg-subtle']),
      ringLit: new Color(t['primary']),
    };
  }, [theme]);
}

export type EngineColors = ReturnType<typeof useEngineColors>;
