// @vitest-environment jsdom
// Characterization tests for the offline exporters (TD-005): MP4 (incl. audio mux decisions and the
// video-only fallback), WebM alpha staging / failure paths and animated GIF, against fake mediabunny / gifenc.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAnimatedGif, exportOfflineMp4, exportOfflineWebmAlpha } from '../utils/broadcastExporter';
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

interface Knobs {
  canVideo: (codec: string) => boolean | Promise<boolean>;
  canAudio: (codec: string, cfg: { sampleRate: number }) => boolean | Promise<boolean>;
  bufferEmpty: boolean;
  videoAddFails: boolean;
  audioAddFails: Error | null;
  startFails: boolean;
  outputs: Array<{ state: string; started: boolean; cancelled: boolean; tracks: string[] }>;
  videoAdds: Array<[number, number]>;
  audioSourceOpts: unknown[];
}

let k: Knobs;

function fakeMediabunny(): MediabunnyModule {
  return {
    QUALITY_HIGH: 'high',
    canEncodeVideo: vi.fn((codec: string) => Promise.resolve().then(() => k.canVideo(codec))),
    canEncodeAudio: vi.fn((codec: string, cfg: { sampleRate: number }) => Promise.resolve().then(() => k.canAudio(codec, cfg))),
    BufferTarget: class {
      buffer: ArrayBuffer | null = null;
    },
    Mp4OutputFormat: class {},
    WebMOutputFormat: class {},
    CanvasSource: class {
      close = vi.fn();
      add = vi.fn((ts: number, d: number) => {
        if (k.videoAddFails) return Promise.reject(new Error('encoder exploded'));
        k.videoAdds.push([ts, d]);
        return Promise.resolve();
      });
    },
    AudioBufferSource: class {
      constructor(opts: unknown) {
        k.audioSourceOpts.push(opts);
      }
      close = vi.fn();
      add = vi.fn(() => (k.audioAddFails ? Promise.reject(k.audioAddFails) : Promise.resolve()));
    },
    Output: class {
      state = 'pending';
      rec = { state: 'pending', started: false, cancelled: false, tracks: [] as string[] };
      constructor(public opts: { target: { buffer: ArrayBuffer | null } }) {
        k.outputs.push(this.rec);
      }
      addVideoTrack() {
        this.rec.tracks.push('video');
      }
      addAudioTrack() {
        this.rec.tracks.push('audio');
      }
      start() {
        if (k.startFails) return Promise.reject(new Error('start failed'));
        this.rec.started = true;
        return Promise.resolve();
      }
      finalize() {
        this.state = 'finalized';
        this.rec.state = 'finalized';
        if (!k.bufferEmpty) this.opts.target.buffer = new ArrayBuffer(8);
        return Promise.resolve();
      }
      cancel() {
        this.state = 'canceled';
        this.rec.cancelled = true;
        return Promise.resolve();
      }
    },
  } as unknown as MediabunnyModule;
}

let decoded: unknown;
class FakeAudioContext {
  decodeAudioData() {
    return decoded instanceof Error ? Promise.reject(decoded) : Promise.resolve(decoded);
  }
  createBuffer(ch: number, len: number, sr: number) {
    const data = Array.from({ length: ch }, () => new Float32Array(len));
    return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: (i: number) => data[i] };
  }
  close() {
    return Promise.reject(new Error('already closed'));
  }
}

const audioBuf = (len: number, ch = 2, sr = 44100) => {
  const data = Array.from({ length: ch }, () => new Float32Array(len).fill(0.1));
  return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: (i: number) => data[i] };
};
const audioFile = () => ({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }) as unknown as File;
const canvas = (w = 64, h = 32) => ({ width: w, height: h }) as unknown as HTMLCanvasElement;

beforeEach(() => {
  k = {
    canVideo: () => true,
    canAudio: () => true,
    bufferEmpty: false,
    videoAddFails: false,
    audioAddFails: null,
    startFails: false,
    outputs: [],
    videoAdds: [],
    audioSourceOpts: [],
  };
  mocks.load.mockResolvedValue(fakeMediabunny());
  vi.stubGlobal('VideoEncoder', class {});
  vi.stubGlobal('VideoFrame', class {});
  vi.stubGlobal('AudioEncoder', class {});
  vi.stubGlobal('AudioContext', FakeAudioContext);
  decoded = audioBuf(44100 * 3);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mocks.load.mockReset();
  mocks.loadGif.mockReset();
});

function stagingCanvas() {
  const ctx = { drawImage: vi.fn(), clearRect: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  return ctx;
}

describe('exportOfflineMp4', () => {
  it('rejects without WebCodecs, with an unusable canvas, and when AVC is not encodable', async () => {
    vi.stubGlobal('VideoEncoder', undefined);
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 10 })).rejects.toThrow(/MP4/);
    vi.stubGlobal('VideoEncoder', class {});
    await expect(exportOfflineMp4({ canvas: canvas(0, 10), stepFrame: vi.fn(), durationSec: 1, fps: 10 })).rejects.toThrow(/MP4/);
    k.canVideo = () => false;
    const step = vi.fn();
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: step, durationSec: 1, fps: 10 })).rejects.toThrow(/MP4/);
    expect(step).not.toHaveBeenCalled();
    k.canVideo = () => {
      throw new Error('probe');
    };
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: step, durationSec: 1, fps: 10 })).rejects.toThrow(/MP4/);
  });

  it('encodes one sample per frame with monotonic timestamps and reports progress up to 100', async () => {
    const step = vi.fn();
    const progress: number[] = [];
    const blob = await exportOfflineMp4({ canvas: canvas(), stepFrame: step, durationSec: 1, fps: 5, onProgress: (p) => progress.push(p) });
    expect(blob.type).toBe('video/mp4');
    expect(step).toHaveBeenCalledTimes(5);
    expect(step).toHaveBeenCalledWith(0.2);
    expect(k.videoAdds.map(([t]) => t)).toEqual([0, 0.2, 0.4, 0.6000000000000001, 0.8]);
    expect(progress[0]).toBe(0);
    expect(progress[progress.length - 1]).toBe(100);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('sanitizes fps / duration and stages odd canvas sizes at even dimensions', async () => {
    const ctx = stagingCanvas();
    const step = vi.fn();
    await exportOfflineMp4({ canvas: canvas(65, 33), stepFrame: step, durationSec: Number.NaN, fps: -2 });
    expect(step).toHaveBeenCalledTimes(30); // 1 s at the default 30 fps
    expect(ctx.drawImage).toHaveBeenCalledTimes(30);
    expect(ctx.drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 64, 32]);
  });

  it('fails when the staging 2D context is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(exportOfflineMp4({ canvas: canvas(65, 33), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow(/MP4/);
  });

  it('muxes AAC audio when encodable and trims the track to the duration', async () => {
    await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2, audioFile: audioFile() });
    expect(k.audioSourceOpts[0]).toMatchObject({ codec: 'aac' });
    expect(k.outputs[0].tracks).toEqual(['video', 'audio']);
  });

  it('falls back to Opus, then to Opus @ 48 kHz resampling, then to video-only', async () => {
    k.canAudio = (c) => c === 'opus';
    await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1, audioFile: audioFile() });
    expect(k.audioSourceOpts[0]).toMatchObject({ codec: 'opus' });
    expect(k.audioSourceOpts[0]).not.toHaveProperty('transform');

    k.audioSourceOpts.length = 0;
    k.canAudio = (c, cfg) => c === 'opus' && cfg.sampleRate === 48000;
    await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1, audioFile: audioFile() });
    expect(k.audioSourceOpts[0]).toMatchObject({ codec: 'opus', transform: { sampleRate: 48000 } });

    k.audioSourceOpts.length = 0;
    k.canAudio = () => false;
    await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1, audioFile: audioFile() });
    expect(k.audioSourceOpts).toHaveLength(0);
  });

  it('skips audio when WebAudio / AudioEncoder / decoding is unavailable or empty', async () => {
    for (const setup of [
      () => vi.stubGlobal('AudioEncoder', undefined),
      () => {
        vi.stubGlobal('AudioContext', undefined);
        (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext = undefined;
      },
      () => {
        decoded = audioBuf(0);
      },
      () => {
        decoded = audioBuf(10, 0);
      },
      () => {
        decoded = new Error('cannot decode');
      },
    ]) {
      vi.unstubAllGlobals();
      vi.stubGlobal('VideoEncoder', class {});
      vi.stubGlobal('VideoFrame', class {});
      vi.stubGlobal('AudioEncoder', class {});
      vi.stubGlobal('AudioContext', FakeAudioContext);
      decoded = audioBuf(44100);
      setup();
      k.audioSourceOpts.length = 0;
      const blob = await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1, audioFile: audioFile() });
      expect(blob.type).toBe('video/mp4');
      expect(k.audioSourceOpts).toHaveLength(0);
    }
  });

  it('keeps an untrimmed buffer when the audio is shorter than the video', async () => {
    decoded = audioBuf(1000);
    await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 5, fps: 1, audioFile: audioFile() });
    expect(k.audioSourceOpts[0]).toMatchObject({ codec: 'aac' });
  });

  it('rebuilds a video-only output when audio encoding fails at runtime', async () => {
    k.audioAddFails = new Error('AudioEncoder boom');
    const blob = await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2, audioFile: audioFile() });
    expect(blob.type).toBe('video/mp4');
    expect(k.outputs).toHaveLength(2);
    expect(k.outputs[0].cancelled).toBe(true);
    expect(k.outputs[1].tracks).toEqual(['video']);
  });

  it('turns a runtime audio AbortError into an abort', async () => {
    const abort = new DOMException('x', 'AbortError');
    k.audioAddFails = abort as never;
    await expect(
      exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2, audioFile: audioFile() })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(k.outputs[0].cancelled).toBe(true);
  });

  it('honours abort before start and between frames, cancelling the output', async () => {
    const pre = new AbortController();
    pre.abort();
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2, signal: pre.signal })).rejects.toMatchObject({ name: 'AbortError' });
    const ctrl = new AbortController();
    const step = vi.fn(() => ctrl.abort());
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: step, durationSec: 1, fps: 4, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(step).toHaveBeenCalledTimes(1);
    expect(k.outputs[0].cancelled).toBe(true);
  });

  it('wraps encoder errors with the cause and cancels the output', async () => {
    k.videoAddFails = true;
    const err = await exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2 }).catch((e) => e);
    expect(err.message).toMatch(/encoder exploded/);
    expect((err.cause as Error).message).toBe('encoder exploded');
    expect(k.outputs[0].cancelled).toBe(true);
  });

  it('wraps start failures and reports an empty buffer', async () => {
    k.startFails = true;
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2 })).rejects.toThrow(/start failed/);
    k.startFails = false;
    k.bufferEmpty = true;
    await expect(exportOfflineMp4({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 2 })).rejects.toThrow(/MP4/);
  });
});

describe('exportOfflineWebmAlpha (extra paths)', () => {
  it('validates canvas size, stages odd sizes and clears the staging canvas per frame', async () => {
    await expect(exportOfflineWebmAlpha({ canvas: canvas(10, 0), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow(/WebM/);
    const ctx = stagingCanvas();
    const blob = await exportOfflineWebmAlpha({ canvas: canvas(65, 33), stepFrame: vi.fn(), durationSec: 1, fps: 2 });
    expect(blob.type).toBe('video/webm');
    expect(ctx.clearRect).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
  });

  it('fails when the staging context is missing, the buffer is empty, or the encoder throws', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(exportOfflineWebmAlpha({ canvas: canvas(65, 33), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow(/WebM/);
    vi.restoreAllMocks();
    k.bufferEmpty = true;
    await expect(exportOfflineWebmAlpha({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow();
    k.bufferEmpty = false;
    k.videoAddFails = true;
    const err = await exportOfflineWebmAlpha({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1 }).catch((e) => e);
    expect(err.message).toMatch(/encoder exploded/);
    expect(k.outputs[k.outputs.length - 1].cancelled).toBe(true);
  });

  it('treats a throwing capability probe as unsupported', async () => {
    k.canVideo = () => {
      throw new Error('probe');
    };
    await expect(exportOfflineWebmAlpha({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow(/WebM|alpha/i);
  });
});

describe('exportAnimatedGif (opaque and error paths)', () => {
  function fakeGif() {
    const frames: Array<{ w: number; h: number; opts: Record<string, unknown> }> = [];
    const mod = {
      GIFEncoder: () => ({
        writeFrame: (_i: Uint8Array, w: number, h: number, opts: Record<string, unknown>) => frames.push({ w, h, opts }),
        finish: vi.fn(),
        bytes: () => new Uint8Array([71, 73, 70]),
      }),
      quantize: vi.fn(() => [[0, 0, 0], [255, 255, 255]]),
      applyPalette: vi.fn(() => new Uint8Array(4)),
    } as unknown as GifencModule;
    return { mod, frames };
  }
  function gifCtx() {
    const ctx = {
      drawImage: vi.fn(),
      clearRect: vi.fn(),
      getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })),
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    return ctx;
  }

  it('writes one frame per step at the scaled size with the right delay and progress', async () => {
    const { mod, frames } = fakeGif();
    mocks.loadGif.mockResolvedValue(mod);
    gifCtx();
    const progress: number[] = [];
    const blob = await exportAnimatedGif({ canvas: canvas(200, 100), stepFrame: vi.fn(), durationSec: 1, fps: 4, width: 100, onProgress: (p) => progress.push(p) });
    expect(blob.type).toBe('image/gif');
    expect(frames).toHaveLength(4);
    expect(frames[0]).toMatchObject({ w: 100, h: 50, opts: { delay: 250, repeat: 0 } });
    expect(progress[0]).toBe(0);
    expect(progress[progress.length - 1]).toBe(100);
  });

  it('applies defaults for invalid fps / width / duration, with a minimum size of 16', async () => {
    const { mod, frames } = fakeGif();
    mocks.loadGif.mockResolvedValue(mod);
    gifCtx();
    await exportAnimatedGif({ canvas: canvas(100, 1), stepFrame: vi.fn(), durationSec: -1, fps: 0, width: Number.NaN });
    expect(frames).toHaveLength(15);
    expect(frames[0].w).toBe(640);
    expect(frames[0].h).toBe(16);
  });

  it('rejects an unusable canvas / missing 2D context and honours abort', async () => {
    const { mod } = fakeGif();
    mocks.loadGif.mockResolvedValue(mod);
    await expect(exportAnimatedGif({ canvas: canvas(0, 0), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow(/GIF/);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(exportAnimatedGif({ canvas: canvas(), stepFrame: vi.fn(), durationSec: 1, fps: 1 })).rejects.toThrow();
    vi.restoreAllMocks();
    gifCtx();
    const ctrl = new AbortController();
    const step = vi.fn(() => ctrl.abort());
    await expect(exportAnimatedGif({ canvas: canvas(), stepFrame: step, durationSec: 1, fps: 4, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
