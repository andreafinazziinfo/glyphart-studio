import type { ThreeModelRenderer } from './ThreeModelRenderer';
import { createLazyModule } from '../utils/lazyModule';

/**
 * three.js + @pixiv/three-vrm (the `vendor-3d` chunk, ~900 kB) are only needed for the `model_3d`
 * scene. ThreeModelRenderer is therefore imported dynamically and never from the entry chunk
 * (see ADR-007). Import it only as a type anywhere else.
 */
export const threeModelModule = createLazyModule<typeof ThreeModelRenderer>(
  async () => (await import('./ThreeModelRenderer')).ThreeModelRenderer
);
