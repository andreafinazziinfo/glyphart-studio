import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { AsciiPaintSnapshot } from '../components/AsciiPaintStudio';
import type { NodeGraphSnapshot } from '../components/NodeGraphEditor';
import { DEFAULT_CONFIG, decodeConfigFromHash } from '../data/presets';
import { useI18n } from '../i18n/i18n';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { MidiEngine } from '../engine/MidiEngine';
import type { WebcamVisionEngine } from '../engine/WebcamVisionEngine';
import { useReloadGuard } from './useReloadGuard';
import { createAppStores, type AppStores } from '../state/appStores';
import type { InitialConfigLoad } from '../state/configStore';
import type { StudioConfig } from '../types/studio';
import { sanitizeStudioConfigPatch, stripShaderActivation } from '../utils/configValidation';
import { mergeStudioConfig } from '../utils/projectCodec';

/**
 * Config coming from a #preset= link is untrusted: it is schema-validated by mergeStudioConfig and
 * any custom GLSL it carries is NEVER compiled or enabled automatically (GPU hang / abuse). The
 * code is parked in `pendingShaderCode` and the user must click "Enable" in a banner.
 */
export function loadInitialLoad(): InitialConfigLoad {
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#preset=')) {
    const decoded = decodeConfigFromHash(window.location.hash);
    if (decoded) {
      const sanitized = sanitizeStudioConfigPatch(decoded);
      const { config, pendingShaderCode } = stripShaderActivation(sanitized);
      return { config: mergeStudioConfig(config), pendingShaderCode };
    }
  }
  return { config: DEFAULT_CONFIG, pendingShaderCode: null };
}

// Read once when the module loads (as it was in App.tsx): a later hash change does not reload it.
const INITIAL_LOAD = loadInitialLoad();

/**
 * Everything the domain hooks of `App` share (TD-001, Piano v9 M2): the per-instance stores, the
 * engine/media refs and the two helpers every handler needs. One object, stable for the lifetime
 * of the `App` mount, so hooks can list it as a dependency without re-creating their handlers.
 */
export interface StudioRuntime {
  stores: AppStores;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  engineRef: MutableRefObject<AsciiWebGLEngine | null>;
  midiEngineRef: MutableRefObject<MidiEngine | null>;
  visionEngineRef: MutableRefObject<WebcamVisionEngine | null>;
  videoElRef: MutableRefObject<HTMLVideoElement | null>;
  streamRef: MutableRefObject<MediaStream | null>;
  /** Audio file currently driving the FFT; offline exports re-analyse it (baked audio bands). */
  audioFileRef: MutableRefObject<File | null>;
  /** .glyph persistence: Paint Pro and Node Graph own their data and expose a snapshot getter. */
  paintSnapshotGetterRef: MutableRefObject<(() => AsciiPaintSnapshot) | null>;
  nodeSnapshotGetterRef: MutableRefObject<(() => NodeGraphSnapshot) | null>;
  /**
   * Latest config, read at call time by handlers that derive a patch from the current value
   * ({ ...cur.pose, ... }, toggles). The store is updated synchronously, so several calls in one
   * tick (Copilot, LLM, relay batches, window.__GLYPHART__) each see the previous one; the rendered
   * `config` would lose all but the last update (TD-032).
   */
  latestConfig: () => StudioConfig;
  /** The history-aware `updateConfig` facade (config slice action, same signature as before). */
  updateConfig: AppStores['config']['actions']['update'];
  /** Toast slice: stable function, the banner subscribes on its own. */
  showToast: AppStores['toast']['show'];
}

/** Creates the stores (once per mount, ADR-008) and the shared refs of one `App` instance; subscribes to the UI language. */
export function useStudioRuntime(): StudioRuntime {
  const [stores] = useState(() => createAppStores(INITIAL_LOAD));
  useReloadGuard(stores);
  // Re-render the caller (App, hence the whole tree) on a language switch (ADR-014); handlers call
  // the module-level `t` at call time.
  useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AsciiWebGLEngine | null>(null);
  const midiEngineRef = useRef<MidiEngine | null>(null);
  const visionEngineRef = useRef<WebcamVisionEngine | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioFileRef = useRef<File | null>(null);
  const paintSnapshotGetterRef = useRef<(() => AsciiPaintSnapshot) | null>(null);
  const nodeSnapshotGetterRef = useRef<(() => NodeGraphSnapshot) | null>(null);
  const latestConfig = useCallback(() => stores.config.store.getState().config, [stores]);
  return useMemo(
    () => ({
      stores,
      canvasRef,
      engineRef,
      midiEngineRef,
      visionEngineRef,
      videoElRef,
      streamRef,
      audioFileRef,
      paintSnapshotGetterRef,
      nodeSnapshotGetterRef,
      latestConfig,
      updateConfig: stores.config.actions.update,
      showToast: stores.toast.show,
    }),
    [stores, latestConfig]
  );
}
