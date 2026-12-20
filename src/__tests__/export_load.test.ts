import { describe, expect, it } from 'vitest';
import { assessExportLoad, HEAVY_MEMORY_MB } from '../perf/exportLoad';
import { makeConfig } from './helpers/fixtures';

const base = { config: makeConfig(), width: 1280, height: 720 };

describe('assessExportLoad (TD-049 c)', () => {
  it('does not warn for the default export (4 s, 30 fps, 1280x720)', () => {
    for (const kind of ['mp4', 'gif', 'zip', 'webm'] as const) {
      expect(assessExportLoad({ ...base, kind, durationSec: 4, fps: 30 }).heavy).toBe(false);
    }
  });

  it('does not warn for the largest export the dialog offers at the default size (12 s, 60 fps MP4 / 12 s ZIP)', () => {
    expect(assessExportLoad({ ...base, kind: 'zip', durationSec: 12, fps: 30 }).heavy).toBe(false);
    expect(assessExportLoad({ ...base, kind: 'mp4', durationSec: 12, fps: 60 }).heavy).toBe(false);
  });

  it('warns for a long buffered export at 4K', () => {
    const load = assessExportLoad({ ...base, width: 3840, height: 2160, kind: 'zip', durationSec: 12, fps: 30 });
    expect(load.frames).toBe(360);
    expect(load.memoryMb).toBeGreaterThanOrEqual(HEAVY_MEMORY_MB);
    expect(load.heavy).toBe(true);
  });

  it('MP4 keeps far less in memory than a PNG ZIP of the same size and length', () => {
    const args = { ...base, width: 1920, height: 1080, durationSec: 12, fps: 30 };
    expect(assessExportLoad({ ...args, kind: 'mp4' }).memoryMb).toBeLessThan(assessExportLoad({ ...args, kind: 'zip' }).memoryMb / 3);
  });

  it('a heavier configuration never estimates less time', () => {
    const light = assessExportLoad({ ...base, kind: 'mp4', durationSec: 8, fps: 30 });
    const heavy = assessExportLoad({ ...base, config: makeConfig({ bloom: 1, scene: 'fluid_swirl' }), kind: 'mp4', durationSec: 8, fps: 30 });
    expect(heavy.seconds).toBeGreaterThanOrEqual(light.seconds);
  });

  it('is robust to nonsense input', () => {
    const load = assessExportLoad({ ...base, kind: 'gif', durationSec: Number.NaN, fps: -1, width: 0, height: Number.NaN });
    expect(load).toEqual({ frames: 0, memoryMb: 0, seconds: 0, heavy: false });
  });
});
