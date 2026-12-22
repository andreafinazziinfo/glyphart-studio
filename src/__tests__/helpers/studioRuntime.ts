import { vi } from 'vitest';
import type { StudioRuntime } from '../../app/useStudioRuntime';
import type { AsciiWebGLEngine } from '../../engine/AsciiWebGLEngine';
import { createAppStores } from '../../state/appStores';
import { FAKE_GRID } from './engineMocks';

/** Engine double for the domain hooks of `src/app/`: every method a `vi.fn`, sensible returns. */
export function createFakeEngine(overrides: Record<string, unknown> = {}) {
  const audioEngine = {
    label: 'Test Audio',
    startMic: vi.fn(async () => true),
    startAudioFile: vi.fn(async () => true),
    stop: vi.fn(),
    getLastErrorKind: vi.fn(() => null as string | null),
    getAudioStream: vi.fn(() => null),
    togglePlay: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    tapTempo: vi.fn(),
  };
  const endExportSession = vi.fn();
  const sceneSequence = { load: vi.fn(), end: vi.fn() };
  const engine = {
    sceneSequence,
    beginSceneSequence: vi.fn(() => sceneSequence),
    hasExternalModel: vi.fn(() => false),
    setKineticRevealFrame: vi.fn(),
    audioEngine,
    whenAssetsReady: vi.fn(async () => undefined),
    stop: vi.fn(),
    start: vi.fn(),
    getOrbit: vi.fn(() => ({ yaw: 0.1, pitch: 0.2 })),
    setOrbit: vi.fn(),
    setExportOrbit: vi.fn(),
    endExportSession,
    beginExportSession: vi.fn(() => endExportSession),
    getSimTime: vi.fn(() => 3),
    setSimTime: vi.fn(),
    updateConfig: vi.fn(),
    setOfflineAudioOverride: vi.fn(),
    renderDeterministicFrame: vi.fn(),
    prepareTransparentExport: vi.fn(() => document.createElement('canvas')),
    captureAsciiGrid: vi.fn(() => FAKE_GRID),
    captureAsciiFrame: vi.fn((format: string) => (format === 'svg' ? '<svg/>' : 'TXT')),
    capturePNG: vi.fn(() => 'data:image/png;base64,AAAA'),
    compileCustomShader: vi.fn(() => ({ ok: true, error: null, line: null })),
    setCustomShaderUniforms: vi.fn(),
    setMediaElement: vi.fn(),
    getAudioTelemetry: vi.fn(() => ({ bpm: 120, beatPulse: 0, spectrum: [], bass: 0, mid: 0, treble: 0 })),
    load3DModel: vi.fn(async (file: File) => ({ name: file.name, clips: ['Idle'] })),
    reset3DModel: vi.fn(() => ({ name: 'Default', clips: [] })),
    resetOrbit: vi.fn(),
    selectAnimationClip: vi.fn(),
    setBuiltInSculpture: vi.fn(),
    loadModelFromUrl: vi.fn(async (_url: string, name: string) => ({ name, clips: [] })),
    pickGizmoAxis: vi.fn(() => 'x'),
    setGizmoActiveAxis: vi.fn(),
    setPointer: vi.fn(),
    applyViewportGizmoDrag: vi.fn(() => ({ position: [1, 0, 0] })),
    addOrbitDelta: vi.fn(),
    withExportSize: vi.fn((_w: number, _h: number, fn: () => unknown) => fn()),
    ...overrides,
  };
  return engine;
}

export type FakeEngine = ReturnType<typeof createFakeEngine>;

/** A `StudioRuntime` outside React (stores, refs, helpers), with an optional fake engine mounted. */
export function createTestRuntime(engine: FakeEngine | null = createFakeEngine()): StudioRuntime & {
  toast: ReturnType<typeof vi.fn>;
} {
  const stores = createAppStores();
  const toast = vi.fn();
  stores.toast.show = toast as unknown as typeof stores.toast.show;
  return {
    stores,
    canvasRef: { current: document.createElement('canvas') },
    engineRef: { current: engine as unknown as AsciiWebGLEngine | null },
    midiEngineRef: { current: null },
    visionEngineRef: { current: null },
    videoElRef: { current: null },
    streamRef: { current: null },
    audioFileRef: { current: null },
    paintSnapshotGetterRef: { current: null },
    nodeSnapshotGetterRef: { current: null },
    latestConfig: () => stores.config.store.getState().config,
    updateConfig: stores.config.actions.update,
    showToast: toast as unknown as StudioRuntime['showToast'],
    toast,
  };
}
