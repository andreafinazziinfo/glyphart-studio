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
  it('refuses non-images and oversized files without touching the decoder', async () => {
    const create = vi.fn(() => 'blob:x');
    URL.createObjectURL = create;
    URL.revokeObjectURL = vi.fn();
    expect(await decodeImageFile(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBeNull();
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: MAX_DEPTH_FILE_BYTES + 1 });
    expect(await decodeImageFile(big)).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('resolves the decoded size, or null when the browser cannot decode the file', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    URL.revokeObjectURL = revoke;
    class OkImage {
      naturalWidth = 12;
      naturalHeight = 7;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', OkImage);
    expect(await decodeImageFile(new File(['x'], 'a.png', { type: 'image/png' }))).toMatchObject({ width: 12, height: 7 });
    class BadImage extends OkImage {
      override set src(_v: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BadImage);
    expect(await decodeImageFile(new File(['x'], 'b.png', { type: 'image/png' }))).toBeNull();
    expect(revoke).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
