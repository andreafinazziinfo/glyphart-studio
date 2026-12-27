import { describe, expect, it } from 'vitest';
import { normalizePaintSnapshot, PROJECT_LIMITS } from '../utils/projectCodec';

const layers = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `l${i}`, name: `L${i}` }));
const frameCounts = (raw: unknown) =>
  (normalizePaintSnapshot(raw)!.frames as unknown as Array<{ layers: unknown[] }>).map((f) => f.layers.length);

describe('normalizePaintSnapshot: layer cap per frame (TD-070 6)', () => {
  it('the cap is 256', () => {
    expect(PROJECT_LIMITS.MAX_PAINT_LAYERS).toBe(256);
  });

  it('255 and 256 layers pass untouched, 257 is cut to the first 256', () => {
    const raw = { frames: [{ id: 'a', layers: layers(255) }, { id: 'b', layers: layers(256) }, { id: 'c', layers: layers(257) }] };
    expect(frameCounts(raw)).toEqual([255, 256, 256]);
    const kept = (normalizePaintSnapshot(raw)!.frames[2] as unknown as { layers: Array<{ id: string }> }).layers;
    expect(kept[0].id).toBe('l0');
    expect(kept[255].id).toBe('l255');
  });

  it('keeps the other frame properties and does not mutate the input', () => {
    const frame = { id: 'big', extra: 42, layers: layers(300) };
    const raw = { frames: [frame] };
    const out = normalizePaintSnapshot(raw)!.frames[0] as unknown as Record<string, unknown>;
    expect(out.id).toBe('big');
    expect(out.extra).toBe(42);
    expect(out).not.toBe(frame);
    expect(frame.layers).toHaveLength(300);
    expect(raw.frames[0]).toBe(frame);
  });

  it('non-record frames and frames without a layers array are left exactly as before', () => {
    const noLayers = { id: 'x' };
    const frames = [null, 'junk', 7, noLayers, { id: 'y', layers: 'nope' }];
    const out = normalizePaintSnapshot({ frames })!.frames as unknown[];
    expect(out).toEqual(frames);
    expect(out[3]).toBe(noLayers);
  });
});
