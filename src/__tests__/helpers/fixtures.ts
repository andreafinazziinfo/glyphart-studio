import { DEFAULT_CONFIG } from '../../data/presets';
import type { StudioConfig } from '../../types/studio';

export function makeConfig(patch: Partial<StudioConfig> = {}): StudioConfig {
  return { ...structuredClone(DEFAULT_CONFIG), ...patch };
}
