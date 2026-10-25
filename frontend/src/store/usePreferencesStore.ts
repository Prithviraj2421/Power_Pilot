import { create } from 'zustand';
import type { ThemeName } from '../theme/colors';

const THEME_KEY = 'powerpilot.theme';

/** The saved choice, else the system's, else dark. Safe where storage or matchMedia is blocked. */
export function initialTheme(): ThemeName {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* private window or blocked storage: fall through */
  }
  try {
    if (window.matchMedia?.('(prefers-color-scheme: light)').matches) return 'light';
  } catch {
    /* ignore */
  }
  return 'dark';
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
}

interface PreferencesState {
  theme: ThemeName;
  denseView: boolean;
  autoAnalyzeOnUpload: boolean;
  setTheme: (theme: ThemeName) => void;
  toggleTheme: () => void;
  setDenseView: (dense: boolean) => void;
  setAutoAnalyzeOnUpload: (auto: boolean) => void;
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  theme: initialTheme(),
  denseView: false,
  autoAnalyzeOnUpload: true,
  setTheme: (theme) => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* the choice still applies for this visit */
    }
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
  setDenseView: (dense) => set({ denseView: dense }),
  setAutoAnalyzeOnUpload: (auto) => set({ autoAnalyzeOnUpload: auto }),
}));
