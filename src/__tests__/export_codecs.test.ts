import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportAnimatedGif, exportOfflineMp4 } from '../utils/broadcastExporter';
import { t } from '../i18n/i18n';
import { type GifencModule, type MediabunnyModule } from '../utils/exportCodecs';

// Tests run in Italian (setup/global.ts): the user-facing message of EncoderLoadError.
const ENCODER_LOAD_ERROR_IT = t('export.encoderLoadError');
import { createLazyModule } from '../utils/lazyModule';

const mocks = vi.hoisted(() => ({ load: vi.fn(), loadGif: vi.fn() }));
vi.mock('../utils/exportCodecs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/exportCodecs')>();
  return {
    ...actual,
    loadMediabunny: () => actual.loadMediabunny({ load: mocks.load }),
    loadGifenc: () => actual.loadGifenc({ load: mocks.loadGif }),
  };
});

const fakeCanvas = { width: 640, height: 360 } as HTMLCanvasElement;

afterEach(() => {
  vi.unstubAllGlobals();
  mocks.load.mockReset();
  mocks.loadGif.mockReset();
});

describe('export encoder loaders (ADR-009)', () => {
  it('wraps a failed chunk download in a user-facing error and retries on the next call', async () => {
    const { loadGifenc, loadMediabunny } = await vi.importActual<typeof import('../utils/exportCodecs')>('../utils/exportCodecs');
    let attempt = 0;
    const mod = createLazyModule<MediabunnyModule>(async () => {
      attempt += 1;
      if (attempt === 1) throw new TypeError('Failed to fetch dynamically imported module');
      return { ok: true } as unknown as MediabunnyModule;
    });
    await expect(loadMediabunny(mod)).rejects.toThrow(ENCODER_LOAD_ERROR_IT);
    expect(mod.getStatus()).toBe('error');
    await expect(loadMediabunny(mod)).resolves.toEqual({ ok: true });
    expect(mod.getStatus()).toBe('ready');
    const gif = createLazyModule<GifencModule>(async () => {
      throw new Error('offline');
    });
    await expect(loadGifenc(gif)).rejects.toThrow(ENCODER_LOAD_ERROR_IT);
  });
});

describe('exportOfflineMp4 awaits the on-demand encoder', () => {
  it('does not step a single frame until the chunk is loaded', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', class {});
    let release!: (m: MediabunnyModule) => void;
    mocks.load.mockReturnValue(new Promise<MediabunnyModule>((r) => (release = r)));
    const stepFrame = vi.fn();
    const result = exportOfflineMp4({ canvas: fakeCanvas, stepFrame, durationSec: 1, fps: 24 });
    const settled = vi.fn();
    void result.then(settled, settled);
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.load).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();
    // The encoder reports "no AVC": export ends with the explanatory error, still without stepping frames.
    release({ canEncodeVideo: async () => false, QUALITY_HIGH: 'high' } as unknown as MediabunnyModule);
    await expect(result).rejects.toThrow(/MP4 offline non disponibile/);
    expect(stepFrame).not.toHaveBeenCalled();
  });

  it('rejects with the load error and never steps frames when the chunk fails to download', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    vi.stubGlobal('VideoFrame', class {});
    mocks.load.mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    const stepFrame = vi.fn();
    await expect(exportOfflineMp4({ canvas: fakeCanvas, stepFrame, durationSec: 1, fps: 24 })).rejects.toThrow(
      ENCODER_LOAD_ERROR_IT
    );
    expect(stepFrame).not.toHaveBeenCalled();
  });
});

describe('exportAnimatedGif awaits the on-demand encoder', () => {
  it('rejects with the load error and never steps frames when gifenc fails to download', async () => {
    mocks.loadGif.mockRejectedValue(new Error('offline'));
    const stepFrame = vi.fn();
    await expect(exportAnimatedGif({ canvas: fakeCanvas, stepFrame, durationSec: 1, fps: 10 })).rejects.toThrow(
      ENCODER_LOAD_ERROR_IT
    );
    expect(stepFrame).not.toHaveBeenCalled();
  });
});
