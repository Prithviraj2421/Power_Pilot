/**
 * Stands in for `three/webgpu` in the production build (aliased in vite.config.ts). three-render-objects imports WebGPURenderer at the top of its
 * module but only constructs it when `useWebGPU` is passed, which the galaxy never does; the real module is a second, ~600 kB copy of three.
 */
export class WebGPURenderer {
  constructor() {
    throw new Error('WebGPU is not bundled: the galaxy draws with WebGL.');
  }
}
