// @vitest-environment jsdom
/**
 * Transparent-background exports (ADR-011): shader derivation, alpha readback, option parsing,
 * WebM-alpha feature detection, GIF 1-bit transparency and the WebM alpha exporter.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASCII_POST_ALPHA_FRAG, ASCII_POST_FRAG, deriveTransparentMasterShader } from '../engine/shaders';
import { premultipliedBottomUpToStraight } from '../engine/alphaReadback';
import {
  GIF_ALPHA_THRESHOLD,
  TRANSPARENCY_SUPPORT,
  applyGifTransparency,
  parseExportFrameOptions,
  probeWebmAlphaCodec,
} from '../utils/transparentExport';
import {
  WEBM_ALPHA_UNAVAILABLE_ERROR_IT,
  exportAnimatedGif,
  exportOfflineWebmAlpha,
} from '../utils/broadcastExporter';
import type { GifencModule, MediabunnyModule } from '../utils/exportCodecs';

const mocks = vi.hoisted(() => ({ load: vi.fn(), loadGif: vi.fn() }));
vi.mock('../utils/exportCodecs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/exportCodecs')>();
  return {
    ...actual,
    loadMediabunny: () => actual.loadMediabunny({ load: mocks.load }),
    loadGifenc: () => actual.loadGifenc({ load: mocks.loadGif }),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mocks.load.mockReset();
  mocks.loadGif.mockReset();
});

describe('ASCII_POST_ALPHA_FRAG (derived transparent master shader)', () => {
  it('leaves the opaque shader untouched and only changes the two colour outputs', () => {
    expect(ASCII_POST_FRAG).toContain('gl_FragColor = vec4(finalCol, 1.0);');
    expect(ASCII_POST_FRAG).not.toContain('glyphartLightAlpha');
    expect(ASCII_POST_ALPHA_FRAG).not.toContain('gl_FragColor = vec4(finalCol, 1.0);');
    expect(ASCII_POST_ALPHA_FRAG).toContain(
      'gl_FragColor = vec4(finalCol, max(clamp(glyphMask, 0.0, 1.0), glyphartLightAlpha(finalCol)));'
    );
    expect(ASCII_POST_ALPHA_FRAG).toContain('gl_FragColor = vec4(haloOnly, glyphartLightAlpha(haloOnly));');
    // Split view (raw side and divider) stays opaque.
    expect(ASCII_POST_ALPHA_FRAG).toContain('gl_FragColor = vec4(0.22, 0.78, 1.0, 1.0);');
    expect(ASCII_POST_ALPHA_FRAG).toContain('gl_FragColor = vec4(clamp(graded + blm, 0.0, 1.0), 1.0);');
  });

  it('stays GLSL ES 1.00 (WebGL1-safe): no ES 3.00 syntax', () => {
    expect(ASCII_POST_ALPHA_FRAG).not.toMatch(/#version|\bout vec4\b|\btexture\(|\bin vec2\b/);
    expect(ASCII_POST_ALPHA_FRAG).not.toMatch(/pow\(\s*glyph/);
  });

  it('fails loudly when the opaque source drifts', () => {
    expect(() => deriveTransparentMasterShader('void main() {}')).toThrow(/exactly one match/);
    const doubled = ASCII_POST_FRAG.replace(
      '    gl_FragColor = vec4(finalCol, 1.0);',
      '    gl_FragColor = vec4(finalCol, 1.0);\n    gl_FragColor = vec4(finalCol, 1.0);'
    );
    expect(() => deriveTransparentMasterShader(doubled)).toThrow(/exactly one match/);
  });
});

/** CPU model of the alpha output: alpha = max(coverage, max channel); rgb unchanged (premultiplied). */
function alphaModel(rgb: [number, number, number], coverage: number) {
  return Math.max(Math.min(1, Math.max(0, coverage)), Math.max(...rgb));
}

describe('alpha model invariants (ADR-011)', () => {
  it('is a valid premultiplied colour and reproduces the opaque frame over black', () => {
    const samples: [[number, number, number], number][] = [
      [[0, 0, 0], 0], // background
      [[0.2, 0.05, 0.1], 0], // bloom halo only
      [[0.1, 0.1, 0.4], 1], // dark glyph, full coverage
      [[0.9, 0.7, 0.2], 0.35], // anti-aliased glyph edge
    ];
    for (const [rgb, coverage] of samples) {
      const a = alphaModel(rgb, coverage);
      expect(Math.max(...rgb)).toBeLessThanOrEqual(a);
      // over black: premultiplied rgb + 0 * (1 - a) = rgb = opaque output
      expect(rgb.map((c) => c + 0 * (1 - a))).toEqual(rgb);
    }
    expect(alphaModel([0, 0, 0], 0)).toBe(0);
    expect(alphaModel([0.1, 0.1, 0.4], 1)).toBe(1);
  });
});

describe('premultipliedBottomUpToStraight', () => {
  it('flips rows, un-premultiplies, zeroes fully transparent pixels', () => {
    // 1x2 image, bottom-up: row0 (bottom) = half-transparent red, row1 (top) = transparent junk.
    const px = new Uint8Array([128, 0, 0, 128, 9, 9, 9, 0]);
    const out = premultipliedBottomUpToStraight(px, 1, 2);
    expect(Array.from(out)).toEqual([0, 0, 0, 0, 255, 0, 0, 128]);
  });

  it('keeps opaque pixels as they are and clamps over-bright rounding', () => {
    const px = new Uint8Array([10, 20, 30, 255, 200, 0, 0, 100]);
    const out = premultipliedBottomUpToStraight(px, 2, 1);
    expect(Array.from(out)).toEqual([10, 20, 30, 255, 255, 0, 0, 100]);
  });

  it('rejects undersized buffers', () => {
    expect(() => premultipliedBottomUpToStraight(new Uint8Array(4), 2, 2)).toThrow(RangeError);
  });
});

describe('parseExportFrameOptions (untrusted automation input)', () => {
  it('only an explicit transparent: true opts in', () => {
    expect(parseExportFrameOptions({ transparent: true })).toEqual({ transparent: true });
    for (const v of [undefined, null, true, 'transparent', [], {}, { transparent: 'yes' }, { transparent: 1 }]) {
      expect(parseExportFrameOptions(v)).toBeUndefined();
    }
    expect(parseExportFrameOptions({ transparent: true, evil: 1 })).toEqual({ transparent: true });
  });
});

describe('probeWebmAlphaCodec', () => {
  it('returns null without WebCodecs', async () => {
    vi.stubGlobal('VideoEncoder', undefined);
    await expect(probeWebmAlphaCodec()).resolves.toBeNull();
  });

  it('prefers VP9, falls back to VP8, probes plain configs with even sizes (mediabunny encodes alpha itself)', async () => {
    const isConfigSupported = vi.fn(async (c: VideoEncoderConfig) => ({ supported: c.codec === 'vp8' }));
    vi.stubGlobal('VideoEncoder', { isConfigSupported });
    await expect(probeWebmAlphaCodec(641, 361)).resolves.toBe('vp8');
    expect(isConfigSupported).toHaveBeenCalledWith({ codec: 'vp09.00.10.08', width: 640, height: 360 });
    isConfigSupported.mockImplementation(async () => ({ supported: true }));
    await expect(probeWebmAlphaCodec()).resolves.toBe('vp9');
  });

  it('treats rejected probes as unsupported', async () => {
    vi.stubGlobal('VideoEncoder', { isConfigSupported: vi.fn(async () => Promise.reject(new TypeError('bad'))) });
    await expect(probeWebmAlphaCodec()).resolves.toBeNull();
  });
});

describe('applyGifTransparency', () => {
  it('maps pixels below the alpha threshold to the transparent index', () => {
    const rgba = new Uint8Array([1, 1, 1, 0, 2, 2, 2, GIF_ALPHA_THRESHOLD - 1, 3, 3, 3, GIF_ALPHA_THRESHOLD, 4, 4, 4, 255]);
    const index = new Uint8Array([5, 6, 7, 8]);
    expect(Array.from(applyGifTransparency(rgba, index, 99))).toEqual([99, 99, 7, 8]);
  });
});

describe('format capability table', () => {
  it('MP4 cannot carry alpha; the others can', () => {
    expect(TRANSPARENCY_SUPPORT.mp4.supported).toBe(false);
    expect(TRANSPARENCY_SUPPORT.mp4.note).toMatch(/MP4/);
    for (const k of ['png', 'pngZip', 'svg', 'gif', 'webm'] as const) expect(TRANSPARENCY_SUPPORT[k].supported).toBe(true);
  });
});

/** Fake 2D context with a 2x2 frame: left column transparent, right column opaque red. */
function stubGif2d() {
  const ops: string[] = [];
  const data = new Uint8ClampedArray([0, 0, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255]);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    clearRect: () => ops.push('clearRect'),
    drawImage: () => ops.push('drawImage'),
    getImageData: () => ({ data }),
  })) as never);
  return ops;
}

function fakeGifenc() {
  const frames: { index: Uint8Array; opts: Record<string, unknown> }[] = [];
  const mod = {
    GIFEncoder: () => ({
      writeFrame: (index: Uint8Array, _w: number, _h: number, opts: Record<string, unknown>) => frames.push({ index: index.slice(), opts }),
      finish: () => {},
      bytes: () => new Uint8Array([71, 73, 70]),
    }),
    quantize: vi.fn((_d: Uint8ClampedArray, max: number) => (max === 127 ? [[255, 0, 0]] : [[0, 0, 0], [255, 0, 0]])),
    applyPalette: vi.fn((d: Uint8ClampedArray) => new Uint8Array(d.length / 4).fill(0)),
  } as unknown as GifencModule;
  return { mod, frames };
}

describe('exportAnimatedGif transparent option', () => {
  const canvas = { width: 32, height: 32 } as HTMLCanvasElement;

  it('reserves a transparent palette entry, clears before each draw and flags the frame', async () => {
    const ops = stubGif2d();
    const { mod, frames } = fakeGifenc();
    mocks.loadGif.mockResolvedValue(mod);
    await exportAnimatedGif({ canvas, stepFrame: vi.fn(), durationSec: 1, fps: 2, width: 2, transparent: true });
    expect(frames).toHaveLength(2);
    expect(mod.quantize).toHaveBeenCalledWith(expect.anything(), 127);
    const { opts, index } = frames[0];
    expect(opts).toMatchObject({ transparent: true, transparentIndex: 1, palette: [[255, 0, 0], [0, 0, 0]] });
    // 16x16 minimum size: the fake context returns 4 pixels, alpha decides per pixel.
    expect(Array.from(index.slice(0, 4))).toEqual([1, 0, 1, 0]);
    expect(ops.slice(0, 2)).toEqual(['clearRect', 'drawImage']);
  });

  it('opaque GIF is unchanged: 128 colours, no transparency, no clear', async () => {
    const ops = stubGif2d();
    const { mod, frames } = fakeGifenc();
    mocks.loadGif.mockResolvedValue(mod);
    await exportAnimatedGif({ canvas, stepFrame: vi.fn(), durationSec: 1, fps: 1, width: 2 });
    expect(mod.quantize).toHaveBeenCalledWith(expect.anything(), 128);
    expect(frames[0].opts).toEqual({ palette: [[0, 0, 0], [255, 0, 0]], delay: 1000, repeat: 0 });
    expect(ops).not.toContain('clearRect');
  });
});

function fakeMediabunny(supported: (codec: string) => boolean) {
  const created: { source?: Record<string, unknown>; format?: string } = {};
  const add = vi.fn(async () => {});
  const mod = {
    QUALITY_HIGH: 'high',
    canEncodeVideo: vi.fn(async (codec: string) => supported(codec)),
    BufferTarget: class {
      buffer = new ArrayBuffer(8);
    },
    WebMOutputFormat: class {
      constructor() {
        created.format = 'webm';
      }
    },
    Output: class {
      state = 'pending';
      addVideoTrack() {}
      async start() {}
      async finalize() {
        this.state = 'finalized';
      }
      async cancel() {}
    },
    CanvasSource: class {
      constructor(_c: unknown, opts: Record<string, unknown>) {
        created.source = opts;
      }
      add = add;
      close() {}
    },
  } as unknown as MediabunnyModule;
  return { mod, created, add };
}

describe('exportOfflineWebmAlpha', () => {
  const canvas = { width: 64, height: 32 } as HTMLCanvasElement;

  it('encodes VP9 with alpha keep into WebM, one sample per frame', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', class {});
    const { mod, created, add } = fakeMediabunny(() => true);
    mocks.load.mockResolvedValue(mod);
    const stepFrame = vi.fn();
    const blob = await exportOfflineWebmAlpha({ canvas, stepFrame, durationSec: 1, fps: 4 });
    expect(blob.type).toBe('video/webm');
    expect(created).toMatchObject({ format: 'webm', source: { codec: 'vp9', alpha: 'keep' } });
    expect(mod.canEncodeVideo).toHaveBeenCalledWith('vp9', expect.objectContaining({ alpha: 'keep' }));
    expect(stepFrame).toHaveBeenCalledTimes(4);
    expect(add).toHaveBeenCalledTimes(4);
  });

  it('falls back to VP8', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', class {});
    const { mod, created } = fakeMediabunny((c) => c === 'vp8');
    mocks.load.mockResolvedValue(mod);
    await exportOfflineWebmAlpha({ canvas, stepFrame: vi.fn(), durationSec: 1, fps: 1 });
    expect(created.source).toMatchObject({ codec: 'vp8', alpha: 'keep' });
  });

  it('explains and steps no frame when no alpha codec is available', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', class {});
    const { mod } = fakeMediabunny(() => false);
    mocks.load.mockResolvedValue(mod);
    const stepFrame = vi.fn();
    await expect(exportOfflineWebmAlpha({ canvas, stepFrame, durationSec: 1, fps: 1 })).rejects.toThrow(
      WEBM_ALPHA_UNAVAILABLE_ERROR_IT
    );
    expect(stepFrame).not.toHaveBeenCalled();
  });

  it('fails fast without WebCodecs (no chunk download)', async () => {
    vi.stubGlobal('VideoEncoder', undefined);
    await expect(exportOfflineWebmAlpha({ canvas, stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow(
      WEBM_ALPHA_UNAVAILABLE_ERROR_IT
    );
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it('honours abort', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', class {});
    const { mod } = fakeMediabunny(() => true);
    mocks.load.mockResolvedValue(mod);
    const ctrl = new AbortController();
    const stepFrame = vi.fn(() => ctrl.abort());
    await expect(
      exportOfflineWebmAlpha({ canvas, stepFrame, durationSec: 1, fps: 4, signal: ctrl.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(stepFrame).toHaveBeenCalledTimes(1);
  });
});
