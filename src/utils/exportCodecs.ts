import { t } from '../i18n/i18n';
import { createLazyModule } from './lazyModule';

/**
 * On-demand encoder chunks for the offline exports (ADR-009, same pattern as ADR-007).
 * `mediabunny` (MP4/WebM muxing, MPL-2.0, see ADR-003) and `gifenc` are only fetched when an export
 * that needs them starts, so they stay out of the initial load. Importers must `await` the loaders:
 * an export never starts without its encoder, and a failed download surfaces as an error.
 */
export type MediabunnyModule = typeof import('./mediabunnyEntry');

type GifColor = [number, number, number] | [number, number, number, number];
type GifPalette = GifColor[];

interface GifWriteFrameOptions {
  palette?: GifPalette | null;
  first?: boolean;
  transparent?: boolean;
  transparentIndex?: number;
  delay?: number;
  repeat?: number;
  colorDepth?: number;
  dispose?: number;
}

interface GifEncoderInstance {
  writeFrame: (index: Uint8Array, width: number, height: number, opts?: GifWriteFrameOptions) => void;
  finish: () => void;
  bytes: () => Uint8Array<ArrayBuffer>;
  bytesView: () => Uint8Array<ArrayBuffer>;
  reset: () => void;
}

export interface GifencModule {
  GIFEncoder: (opts?: { initialCapacity?: number; auto?: boolean }) => GifEncoderInstance;
  quantize: (
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }
  ) => GifPalette;
  applyPalette: (
    rgba: Uint8Array | Uint8ClampedArray,
    palette: GifPalette,
    format?: 'rgb565' | 'rgb444' | 'rgba4444'
  ) => Uint8Array;
}

export const mediabunnyModule = createLazyModule<MediabunnyModule>(() => import('./mediabunnyEntry'));

export const gifencModule = createLazyModule<GifencModule>(
  // @ts-expect-error gifenc does not ship TypeScript declaration files
  () => import('gifenc') as Promise<GifencModule>
);

/** A lazy export encoder chunk could not be downloaded; the message is user-facing, in the UI language. */
export class EncoderLoadError extends Error {
  constructor(options?: ErrorOptions) {
    super(t('export.encoderLoadError'), options);
    this.name = 'EncoderLoadError';
  }
}

async function loadOrExplain<T>(mod: { load: () => Promise<T> }): Promise<T> {
  try {
    return await mod.load();
  } catch (err) {
    throw new EncoderLoadError({ cause: err });
  }
}

/** Resolves once the MP4/WebM encoder chunk is in; rejects with a user-facing error if it cannot load. */
export const loadMediabunny = (mod: { load: () => Promise<MediabunnyModule> } = mediabunnyModule) => loadOrExplain(mod);

/** Resolves once the GIF encoder chunk is in; rejects with a user-facing error if it cannot load. */
export const loadGifenc = (mod: { load: () => Promise<GifencModule> } = gifencModule) => loadOrExplain(mod);
