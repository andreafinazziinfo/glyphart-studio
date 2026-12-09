// @vitest-environment jsdom
/**
 * Characterization of exportOfflineMp4 / exportOfflineWebmAlpha control flow (Piano v9 M5): every scenario records the
 * outcome, the progress sequence and the ordered calls on a fake mediabunny. Recorded on the unrefactored code;
 * the snapshot must never be updated by a refactor.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportOfflineMp4, exportOfflineWebmAlpha } from '../utils/broadcastExporter';
import type { MediabunnyModule } from '../utils/exportCodecs';

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../utils/exportCodecs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/exportCodecs')>();
  return { ...actual, loadMediabunny: () => actual.loadMediabunny({ load: mocks.load }) };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mocks.load.mockReset();
});

interface FakeOpts {
  video?: (codec: string) => boolean | 'throw';
  audio?: (codec: string, rate: number) => boolean | 'reject';
  buffer?: ArrayBuffer | null;
  videoAddFail?: (n: number) => unknown;
  audioAddFail?: unknown;
  addAudioTrackFail?: boolean;
  startFail?: unknown;
}

function fakeMb(trace: string[], o: FakeOpts = {}): MediabunnyModule {
  let outputs = 0;
  let videoAdds = 0;
  return {
    QUALITY_HIGH: 'high',
    canEncodeVideo: async (codec: string, cfg: Record<string, unknown>) => {
      trace.push(`canEncodeVideo:${codec}:${cfg.width}x${cfg.height}:${cfg.frameRate}${cfg.alpha ? ':' + String(cfg.alpha) : ''}`);
      const r = (o.video ?? (() => true))(codec);
      if (r === 'throw') throw new Error('probe boom');
      return r;
    },
    canEncodeAudio: async (codec: string, cfg: Record<string, unknown>) => {
      trace.push(`canEncodeAudio:${codec}:${cfg.numberOfChannels}ch:${cfg.sampleRate}`);
      const r = (o.audio ?? (() => true))(codec, cfg.sampleRate as number);
      if (r === 'reject') throw new Error('audio probe boom');
      return r;
    },
    BufferTarget: class {
      buffer = o.buffer === undefined ? new ArrayBuffer(8) : o.buffer;
    },
    Mp4OutputFormat: class {
      constructor(opts: unknown) {
        trace.push(`Mp4OutputFormat:${JSON.stringify(opts)}`);
      }
    },
    WebMOutputFormat: class {
      constructor() {
        trace.push('WebMOutputFormat');
      }
    },
    Output: class {
      state = 'pending';
      id = ++outputs;
      constructor() {
        trace.push(`Output#${this.id}`);
      }
      addVideoTrack(_s: unknown, opts: unknown) {
        trace.push(`addVideoTrack#${this.id}:${JSON.stringify(opts)}`);
      }
      addAudioTrack() {
        trace.push(`addAudioTrack#${this.id}`);
        if (o.addAudioTrackFail) throw new Error('attach boom');
      }
      async start() {
        trace.push(`start#${this.id}`);
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- scenarios throw non-Error values on purpose
        if (o.startFail && this.id === 1) throw o.startFail;
      }
      async finalize() {
        trace.push(`finalize#${this.id}`);
        this.state = 'finalized';
      }
      async cancel() {
        trace.push(`cancel#${this.id}`);
        this.state = 'canceled';
      }
    },
    CanvasSource: class {
      constructor(c: { width: number; height: number }, opts: Record<string, unknown>) {
        trace.push(`CanvasSource:${c.width}x${c.height}:${JSON.stringify(opts)}`);
      }
      async add(ts: number, dur: number) {
        videoAdds += 1;
        trace.push(`videoAdd:${ts.toFixed(4)}:${dur.toFixed(4)}`);
        const f = o.videoAddFail?.(videoAdds);
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- scenarios throw non-Error values on purpose
        if (f) throw f;
      }
      close() {
        trace.push('videoClose');
      }
    },
    AudioBufferSource: class {
      constructor(opts: Record<string, unknown>) {
        trace.push(`AudioBufferSource:${JSON.stringify(opts)}`);
      }
      async add(b: { length: number }) {
        trace.push(`audioAdd:${b.length}`);
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- scenarios throw non-Error values on purpose
        if (o.audioAddFail) throw o.audioAddFail;
      }
      close() {
        trace.push('audioClose');
      }
    },
  } as unknown as MediabunnyModule;
}

function stubWebCodecs(opts: { audio?: boolean } = {}) {
  vi.stubGlobal('VideoEncoder', class {});
  vi.stubGlobal('VideoFrame', class {});
  if (opts.audio) vi.stubGlobal('AudioEncoder', class {});
}

interface AudioStub {
  length?: number;
  sampleRate?: number;
  channels?: number;
  decodeFail?: boolean;
  empty?: boolean;
}
function stubAudioContext(trace: string[], a: AudioStub = {}) {
  const length = a.length ?? 96000;
  const sampleRate = a.sampleRate ?? 48000;
  const channels = a.channels ?? 2;
  const mkBuf = (len: number, ch: number, rate: number) => ({
    length: len,
    numberOfChannels: ch,
    sampleRate: rate,
    getChannelData: () => new Float32Array(len),
  });
  vi.stubGlobal(
    'AudioContext',
    class {
      async decodeAudioData() {
        trace.push('decode');
        if (a.decodeFail) throw new Error('decode boom');
        return a.empty ? null : mkBuf(length, channels, sampleRate);
      }
      createBuffer(ch: number, len: number, rate: number) {
        trace.push(`createBuffer:${ch}:${len}:${rate}`);
        return mkBuf(len, ch, rate);
      }
      async close() {
        trace.push('ctxClose');
      }
    }
  );
}

const audioFile = { arrayBuffer: async () => new ArrayBuffer(4) } as unknown as File;
const cv = (w: number, h: number) => ({ width: w, height: h }) as HTMLCanvasElement;

async function outcome(p: Promise<Blob>) {
  try {
    const b = await p;
    return { ok: true, type: b.type, size: b.size };
  } catch (e) {
    const err = e as Error & { cause?: unknown };
    return {
      ok: false,
      name: err?.name,
      message: err?.message,
      cause: err?.cause instanceof Error ? err.cause.message : err?.cause,
    };
  }
}

function stubStaging(trace: string[], available = true) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    available
      ? {
          clearRect: () => trace.push('stage.clearRect'),
          drawImage: (_c: unknown, _x: number, _y: number, w: number, h: number) => trace.push(`stage.drawImage:${w}x${h}`),
        }
      : null) as never);
}

type Runner = (o: Record<string, unknown>) => Promise<Blob>;

async function scenario(
  run: Runner,
  canvas: unknown,
  setup: (trace: string[]) => FakeOpts | void,
  extra: { fps?: number; durationSec?: number; audio?: boolean; signal?: (steps: () => number) => AbortSignal } = {}
) {
  const trace: string[] = [];
  const o = setup(trace) ?? {};
  mocks.load.mockImplementation(async () => {
    trace.push('load');
    return fakeMb(trace, o);
  });
  const progress: number[] = [];
  let steps = 0;
  const ctrl = new AbortController();
  const signal = extra.signal ? extra.signal(() => steps) : undefined;
  const result = await outcome(
    run({
      canvas,
      stepFrame: (dt: number) => {
        steps += 1;
        trace.push(`step:${dt.toFixed(4)}`);
        if (signal && (signal as AbortSignal & { onStep?: () => void }).onStep) (signal as AbortSignal & { onStep?: () => void }).onStep!();
      },
      durationSec: extra.durationSec ?? 1,
      fps: extra.fps ?? 4,
      audioFile: extra.audio ? audioFile : undefined,
      onProgress: (p: number) => progress.push(p),
      signal: signal ?? ctrl.signal,
    })
  );
  return { result, progress, steps, trace };
}

function abortOnStep(n: number) {
  return (steps: () => number) => {
    const c = new AbortController();
    (c.signal as AbortSignal & { onStep?: () => void }).onStep = () => {
      if (steps() === n) c.abort();
    };
    return c.signal;
  };
}

const mp4 = exportOfflineMp4 as unknown as Runner;
const webm = exportOfflineWebmAlpha as unknown as Runner;

describe('exportOfflineMp4 (characterization)', () => {
  it('records the control flow for every branch', async () => {
    const out: Record<string, unknown> = {};

    stubWebCodecs();
    out.happyEven = await scenario(mp4, cv(640, 360), () => {});
    out.defaultsForBadFpsDuration = await scenario(mp4, cv(64, 32), () => {}, { fps: Number.NaN, durationSec: -3 });
    out.zeroFpsZeroDuration = await scenario(mp4, cv(64, 32), () => {}, { fps: 0, durationSec: 0 });
    out.oddStaging = await scenario(mp4, cv(641, 361), (t) => void stubStaging(t));
    out.tinyOddStaging = await scenario(mp4, cv(1, 1), (t) => void stubStaging(t));
    out.stagingNoContext = await scenario(mp4, cv(641, 361), (t) => void stubStaging(t, false));
    out.zeroWidth = await scenario(mp4, cv(0, 10), () => {});
    out.zeroHeight = await scenario(mp4, cv(10, 0), () => {});
    out.nullCanvas = await scenario(mp4, null, () => {});
    out.noAvc = await scenario(mp4, cv(640, 360), () => ({ video: () => false }));
    out.probeThrows = await scenario(mp4, cv(640, 360), () => ({ video: () => 'throw' }));
    out.emptyBuffer = await scenario(mp4, cv(640, 360), () => ({ buffer: null }));
    out.startFails = await scenario(mp4, cv(640, 360), () => ({ startFail: new Error('start boom') }));
    out.videoAddFailsError = await scenario(mp4, cv(640, 360), () => ({ videoAddFail: (n) => (n === 2 ? new Error('enc boom') : null) }));
    out.videoAddFailsString = await scenario(mp4, cv(640, 360), () => ({ videoAddFail: (n) => (n === 1 ? 'plain' : null) }));
    out.videoAddFailsEmptyMessage = await scenario(mp4, cv(640, 360), () => ({ videoAddFail: (n) => (n === 1 ? new Error('') : null) }));
    out.videoAddAbortError = await scenario(mp4, cv(640, 360), () => ({
      videoAddFail: (n) => (n === 1 ? new DOMException('x', 'AbortError') : null),
    }));
    out.abortDuringStep = await scenario(mp4, cv(640, 360), () => {}, { signal: abortOnStep(2) });
    out.abortAfterLastStep = await scenario(mp4, cv(640, 360), () => {}, { signal: abortOnStep(4) });
    {
      const c = new AbortController();
      c.abort();
      mocks.load.mockImplementation(async () => fakeMb([]));
      const s = vi.fn();
      out.abortedBefore = { result: await outcome(exportOfflineMp4({ canvas: cv(64, 32), stepFrame: s, durationSec: 1, fps: 1, signal: c.signal })), steps: s.mock.calls.length, loads: mocks.load.mock.calls.length };
    }
    {
      const c = new AbortController();
      mocks.load.mockReset();
      mocks.load.mockImplementation(async () => {
        c.abort();
        return fakeMb([]);
      });
      const s = vi.fn();
      out.abortedAfterLoad = { result: await outcome(exportOfflineMp4({ canvas: cv(64, 32), stepFrame: s, durationSec: 1, fps: 1, signal: c.signal })), steps: s.mock.calls.length };
    }

    vi.unstubAllGlobals();
    vi.stubGlobal('VideoEncoder', undefined);
    out.noVideoEncoder = await scenario(mp4, cv(64, 32), () => {});
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', undefined);
    out.noVideoFrame = await scenario(mp4, cv(64, 32), () => {});

    expect(out).toMatchSnapshot();
  });

  it('records the audio muxing branches', async () => {
    const out: Record<string, unknown> = {};
    const a = { audio: true } as const;

    stubWebCodecs({ audio: true });
    out.aac = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t), a);
    out.aacTrimmedMono = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t, { length: 480000, channels: 1 }), a);
    out.opusFallback = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t);
      return { audio: (c) => c === 'opus' };
    }, a);
    out.opusResample = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t, { sampleRate: 44100, length: 44100 });
      return { audio: (c, r) => c === 'opus' && r === 48000 };
    }, a);
    out.noResampleAt48k = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t);
      return { audio: () => false };
    }, a);
    out.noAudioCodec = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t, { sampleRate: 44100 });
      return { audio: () => false };
    }, a);
    out.probeRejects = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t);
      return { audio: () => 'reject' };
    }, a);
    out.threeChannelsClamped = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t, { channels: 6 }), a);
    out.decodeFails = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t, { decodeFail: true }), a);
    out.decodeEmpty = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t, { empty: true }), a);
    out.zeroLengthAudio = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t, { length: 0 }), a);
    out.attachFails = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t);
      return { addAudioTrackFail: true };
    }, a);
    out.runtimeAudioFailureFallsBack = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t);
      return { audioAddFail: new Error('audio enc boom') };
    }, a);
    out.runtimeAudioAbort = await scenario(mp4, cv(64, 32), (t) => {
      stubAudioContext(t);
      return { audioAddFail: new DOMException('x', 'AbortError') };
    }, a);
    out.abortAfterAudioPrepare = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t), { ...a, signal: abortOnStep(1) });

    vi.unstubAllGlobals();
    stubWebCodecs();
    out.audioIgnoredWithoutAudioEncoder = await scenario(mp4, cv(64, 32), (t) => void stubAudioContext(t), a);

    stubWebCodecs({ audio: true });
    vi.stubGlobal('AudioContext', undefined);
    (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext = undefined;
    out.noAudioContext = await scenario(mp4, cv(64, 32), () => {}, a);

    expect(out).toMatchSnapshot();
  });
});

describe('exportOfflineWebmAlpha (characterization)', () => {
  it('records the control flow for every branch', async () => {
    const out: Record<string, unknown> = {};

    stubWebCodecs();
    out.happyVp9 = await scenario(webm, cv(64, 32), () => {});
    out.fallbackVp8 = await scenario(webm, cv(64, 32), () => ({ video: (c) => c === 'vp8' }));
    out.probeThrowsThenVp8 = await scenario(webm, cv(64, 32), () => ({ video: (c) => (c === 'vp9' ? 'throw' : true) }));
    out.noCodec = await scenario(webm, cv(64, 32), () => ({ video: () => false }));
    out.defaults = await scenario(webm, cv(64, 32), () => {}, { fps: -1, durationSec: Number.NaN });
    out.oddStaging = await scenario(webm, cv(65, 33), (t) => void stubStaging(t));
    out.stagingNoContext = await scenario(webm, cv(65, 33), (t) => void stubStaging(t, false));
    out.zeroWidth = await scenario(webm, cv(0, 4), () => {});
    out.nullCanvas = await scenario(webm, null, () => {});
    out.emptyBuffer = await scenario(webm, cv(64, 32), () => ({ buffer: null }));
    out.startFails = await scenario(webm, cv(64, 32), () => ({ startFail: new Error('start boom') }));
    out.videoAddFails = await scenario(webm, cv(64, 32), () => ({ videoAddFail: (n) => (n === 3 ? new Error('enc boom') : null) }));
    out.videoAddFailsNonError = await scenario(webm, cv(64, 32), () => ({ videoAddFail: (n) => (n === 1 ? 42 : null) }));
    out.abortDuringStep = await scenario(webm, cv(64, 32), () => {}, { signal: abortOnStep(2) });
    out.abortAfterLastStep = await scenario(webm, cv(64, 32), () => {}, { signal: abortOnStep(4) });

    vi.stubGlobal('VideoEncoder', undefined);
    out.noVideoEncoder = await scenario(webm, cv(64, 32), () => {});

    expect(out).toMatchSnapshot();
  });
});
