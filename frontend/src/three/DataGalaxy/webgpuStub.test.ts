import { describe, expect, it } from 'vitest';
import config from '../../../vite.config';
import { WebGPURenderer } from './webgpuStub';

describe('three/webgpu stub', () => {
  it('is what the bundler resolves three/webgpu to, so the second copy of three stays out of the galaxy chunk', () => {
    const alias = (config.resolve?.alias ?? {}) as Record<string, string>;
    expect(alias['three/webgpu']?.replace(/\\/g, '/')).toMatch(/src\/three\/DataGalaxy\/webgpuStub\.ts$/);
  });

  it('refuses loudly if anything ever asks for a WebGPU renderer', () => {
    expect(() => new WebGPURenderer()).toThrow(/WebGL/);
  });
});
