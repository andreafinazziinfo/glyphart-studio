// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { domRasterizer } from '../depth/domRasterizer';
import { decodeImageFile, MAX_DEPTH_FILE_BYTES } from '../depth/loadDepthImage';

afterEach(() => vi.restoreAllMocks());

describe('domRasterizer', () => {
  it('reads pixels through a 2D canvas and writes the output surface', () => {
    const put = vi.fn();
    const draw = vi.fn();
    const ctx = {
      drawImage: draw,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(7) }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: put,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const img = domRasterizer.read({}, 4, 2);
    expect(img).toMatchObject({ width: 4, height: 2 });
    expect(img?.data[0]).toBe(7);
    expect(draw).toHaveBeenCalledWith({}, 0, 0, 4, 2);
    const out = domRasterizer.output(4, 2);
    expect(out?.surface).toBeInstanceOf(HTMLCanvasElement);
    expect(out?.buffer).toHaveLength(32);
    out?.commit();
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('returns null instead of throwing without 2D canvas or when the readback is blocked', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(domRasterizer.read({}, 4, 2)).toBeNull();
    expect(domRasterizer.output(4, 2)).toBeNull();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => undefined,
      getImageData: () => {
        throw new DOMException('tainted', 'SecurityError');
      },
    } as unknown as CanvasRenderingContext2D);
    expect(domRasterizer.read({}, 4, 2)).toBeNull();
  });
});

describe('decodeImageFile', () => {
  const file = (name = 'a.png') => new File(['x'], name, { type: 'image/png' });
  const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() });
  afterEach(() => vi.unstubAllGlobals());

  it('refuses non-images and oversized files without touching the decoder', async () => {
    const decode = vi.fn();
    vi.stubGlobal('createImageBitmap', decode);
    expect(await decodeImageFile(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBeNull();
    const big = file('big.png');
    Object.defineProperty(big, 'size', { value: MAX_DEPTH_FILE_BYTES + 1 });
    expect(await decodeImageFile(big)).toBe('too-large');
    expect(decode).not.toHaveBeenCalled();
  });

  it('TD-073 (6): decodes with createImageBitmap and resolves the bitmap and its size', async () => {
    const decoded = bitmap(12, 7);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => decoded));
    expect(await decodeImageFile(file())).toEqual({ image: decoded, width: 12, height: 7 });
    expect(decoded.close).not.toHaveBeenCalled(); // the depth session owns it now
  });

  it('TD-073 (6): a corrupt file (the decoder rejects) or a missing decoder is "not an image", never a blank map', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('The source image could not be decoded.'); }));
    expect(await decodeImageFile(file())).toBeNull();
    vi.stubGlobal('createImageBitmap', undefined);
    expect(await decodeImageFile(file())).toBeNull();
  });

  it('TD-073 (6): over 2048 px per side is refused and the bitmap is closed', async () => {
    const ok = bitmap(2048, 2048);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ok));
    expect(await decodeImageFile(file())).toMatchObject({ width: 2048, height: 2048 });
    for (const [w, h] of [[2049, 10], [10, 2049], [4096, 4096]]) {
      const big = bitmap(w, h);
      vi.stubGlobal('createImageBitmap', vi.fn(async () => big));
      expect(await decodeImageFile(file())).toBe('too-large');
      expect(big.close).toHaveBeenCalledTimes(1);
    }
  });
});
