import { beforeEach, describe, expect, it } from 'vitest';
import { initialTheme, usePreferencesStore } from './usePreferencesStore';

describe('theme preference', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    usePreferencesStore.setState({ theme: 'dark' });
  });

  it('switches data-theme on <html> and saves the choice', () => {
    usePreferencesStore.getState().setTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('powerpilot.theme')).toBe('light');
    expect(usePreferencesStore.getState().theme).toBe('light');
  });

  it('toggles between dark and light', () => {
    usePreferencesStore.getState().toggleTheme();
    expect(usePreferencesStore.getState().theme).toBe('light');
    usePreferencesStore.getState().toggleTheme();
    expect(usePreferencesStore.getState().theme).toBe('dark');
  });

  it('starts from the saved choice, and from dark when nothing is saved', () => {
    expect(initialTheme()).toBe('dark');
    window.localStorage.setItem('powerpilot.theme', 'light');
    expect(initialTheme()).toBe('light');
  });

  it('ignores a saved value it does not know', () => {
    window.localStorage.setItem('powerpilot.theme', 'purple');
    expect(initialTheme()).toBe('dark');
  });
});
