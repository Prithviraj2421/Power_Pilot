import { describe, expect, it } from 'vitest';
import { decideTier, detectTier } from './qualityTier';

const good = { reducedMotion: false, webgl: true, cores: 8, memoryGb: 8 };

describe('decideTier', () => {
  it('gives the full scene with bloom to a strong device', () => {
    expect(decideTier(good)).toBe('high');
  });

  it('gives the plain scene to a middling one', () => {
    expect(decideTier({ ...good, cores: 6 })).toBe('standard');
    expect(decideTier({ ...good, memoryGb: 4 })).toBe('standard');
  });

  it('falls back to the static diagram under reduced motion, whatever the hardware', () => {
    expect(decideTier({ ...good, reducedMotion: true })).toBe('static');
  });

  it('falls back to the static diagram without WebGL', () => {
    expect(decideTier({ ...good, webgl: false })).toBe('static');
  });

  it('falls back to the static diagram on a weak device (4 cores or fewer)', () => {
    expect(decideTier({ ...good, cores: 4 })).toBe('static');
    expect(decideTier({ ...good, cores: 2 })).toBe('static');
  });

  it('does not penalise a browser that does not report its cores or memory', () => {
    expect(decideTier({ reducedMotion: false, webgl: true })).toBe('standard');
  });
});

describe('detectTier', () => {
  it('is static where there is no WebGL (this test environment)', () => {
    expect(detectTier()).toBe('static');
  });
});
