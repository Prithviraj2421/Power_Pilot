import { afterEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { prefersReducedMotion, useReducedMotion } from './useReducedMotion';

const original = window.matchMedia;

function stub(matches: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('reduce') ? matches : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

describe('reduced motion', () => {
  afterEach(() => {
    window.matchMedia = original;
  });

  it('is false by default', () => {
    stub(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(false);
  });

  it('is true when the system asks for less motion', () => {
    stub(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
  });

  it('is false, not an error, where matchMedia is missing', () => {
    // @ts-expect-error simulating an old webview
    window.matchMedia = undefined;
    expect(prefersReducedMotion()).toBe(false);
  });
});
