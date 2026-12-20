// @vitest-environment jsdom
/**
 * Characterization tests for the 5 import paths that feed `mergeStudioConfig` / `updateConfig`
 * (TD-001, ADR-008 step 2). Written against the code BEFORE the config slice refactor: they pin
 * the resulting config AND the observable side effects (engine calls, toasts, banners, history,
 * timeline / 3D state) for full, partial, legacy (GlyphForge-era) and hostile inputs.
 *
 * Rule: these snapshots are never updated during a refactor (`vitest -u`). A diff here means the
 * behaviour changed.
 *
 * Deliberate update (TD-032, PR `fix/api-same-tick-updates`): handlers now derive nested patches
 * from the latest store config instead of the last committed one, so two snapshots changed on
 * purpose: "nested merges in ONE tick" (no more lost pose/overlay/shader updates) and the Copilot
 * "shader prompt followed by a 3D text prompt" (the shader reset requested by the plan is kept).
 *
 * Paths:
 *  1. `.glyph` file load (global drag & drop -> handleGlobalFileDrop -> handleLoadGlyphFile)
 *  2. `#preset=` URL hash (module-level initial load, pending shader banner)
 *  3. MCP / relay / postMessage: `window.__GLYPHART__.setConfig` / `loadGlyphProject`, the relay
 *     dispatcher `executeAllowlistedAction` and the same-origin postMessage RPC
 *  4. Copilot apply (offline prompt in the real drawer: several actions in one click)
 *  5. Autosave restore (current and legacy GlyphForge storage keys)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import { createAutoMockClass } from './helpers/engineMocks';
import type { StudioConfig } from '../types/studio';

const engineMock = vi.hoisted(() => ({
  ctor: null as unknown as ReturnType<typeof createAutoMockClass>,
  /** Constructor arguments of every engine instance: (canvas, config, onFps, onAudioLevel, onTelemetry). */
  ctorArgs: [] as unknown[][],
}));

vi.mock('../engine/AsciiWebGLEngine', async () => {
  const { createAutoMockClass: make, FAKE_GRID: grid } = await import('./helpers/engineMocks');
  engineMock.ctor = make({
    compileCustomShader: (code: string) =>
      code.includes('SYNTAX_ERROR')
        ? { ok: false, error: 'ERROR: 0:1: syntax error', line: 1 }
        : { ok: true, error: null, line: null },
    captureAsciiGrid: () => grid,
    captureAsciiFrame: () => 'frame-text',
    capturePNG: () => 'data:image/png;base64,AAAA',
    getOrbit: () => ({ yaw: 0, pitch: 0 }),
    getSimTime: () => 0,
    getAudioTelemetry: () => ({ bpm: 0, beatPulse: 0, spectrum: [], bass: 0, mid: 0, treble: 0 }),
  });
  class RecordingEngine extends engineMock.ctor.AutoMock {
    constructor(...args: unknown[]) {
      super(...args);
      engineMock.ctorArgs.push(args);
    }
  }
  return { AsciiWebGLEngine: RecordingEngine };
});
vi.mock('../engine/AudioReactiveEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { AudioReactiveEngine: make().AutoMock, extractOfflineAudioBands: vi.fn(async () => []) };
});
vi.mock('../engine/MidiEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { MidiEngine: make({ isSupported: () => false }).AutoMock };
});
vi.mock('../engine/WebcamVisionEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { WebcamVisionEngine: make().AutoMock };
});

import App from '../App';
import { DEFAULT_CONFIG, encodeConfigToHash } from '../data/presets';
import { saveAutosaveProject } from '../utils/autosaveDb';
import { executeAllowlistedAction } from '../components/AiCopilotDrawer';
import type { GlyphArtPublicApi } from '../utils/aiAutomationApi';

const api = () => window.__GLYPHART__ as GlyphArtPublicApi;
const engine = () => engineMock.ctor.instances.at(-1)!;

// ---------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------

const VALID_SHADER = 'void mainImage(out vec4 fragColor, in vec2 fragCoord) { fragColor = vec4(1.0); }';

/** Every section of StudioConfig moved away from its default. */
const FULL_CONFIG: Partial<StudioConfig> = {
  scene: 'sdf_torus',
  playing: false,
  speed: 1.7,
  intensity: 0.6,
  scale: 1.3,
  interactive: false,
  kineticText: 'FULL CONFIG',
  waveWarp: 0.4,
  kaleidoscope: 3,
  twist: 0.2,
  mirrorX: true,
  mirrorY: true,
  audioReactive: true,
  audioGain: 2,
  audioRouting: { bass: 'scale', mid: 'glitch', treble: 'bloom' } as StudioConfig['audioRouting'],
  renderStyle: 'halftone',
  cellSize: 12,
  rampId: 'binary_hex',
  customRamp: ' .:#',
  edgeDetection: false,
  edgeThreshold: 0.5,
  dithering: true,
  invert: true,
  ansiBg: true,
  temporalSmooth: 0.4,
  colorMode: 'palette',
  paletteId: 'cyber_emerald',
  colors: ['#022c22', '#10b981', '#5eead4', '#ecfdf5'],
  contrast: 1.4,
  brightness: 0.1,
  glow: 0.6,
  bloom: 1.2,
  trails: 0.5,
  rgbSplit: 0.3,
  glitch: 0.2,
  particles: 0.7,
  scanlines: 0.3,
  vignette: 0.5,
  splitView: true,
  splitPos: 0.3,
  aspectRatio: '16:9' as StudioConfig['aspectRatio'],
  pose: { ...DEFAULT_CONFIG.pose, preset: 'wave' as StudioConfig['pose']['preset'], headYaw: 0.4, cameraFov: 50 },
  overlay: { enabled: true, scene: 'ribbons', opacity: 0.4, blendMode: 'add', scale: 1.2, speed: 0.7 } as StudioConfig['overlay'],
  customShader: { enabled: true, code: VALID_SHADER },
  seamlessLoop: true,
  loopDuration: 10,
  pbrEnvironment: false,
  vrmLipSync: false,
  layers: [
    { id: 'l1', name: 'Aurora', enabled: true, scene: 'curl_aurora', opacity: 0.5, blendMode: 'screen', scale: 1, speed: 1 },
  ] as StudioConfig['layers'],
  builtInSculpture: 'wolf_lowpoly',
};

const PARTIAL_CONFIG = { scene: 'fluid_swirl', bloom: 0.3, pose: { headYaw: 0.25 } } as unknown as Partial<StudioConfig>;

/** A pre-layers / pre-audioRouting config as written by GlyphForge-era (<= 6.x) presets. */
const LEGACY_CONFIG = {
  scene: 'topo_waves',
  renderStyle: 'ascii',
  cellSize: 10,
  colors: ['#000000', '#ff00ff', '#00ffff', '#ffffff'],
  kineticText: 'GLYPHFORGE',
  bloom: 0.8,
  // fields that no longer exist / were renamed
  ramp: 'classic',
  palette: 'neon',
  glyphForgeVersion: '4.2',
} as unknown as Partial<StudioConfig>;

/** Hostile / invalid values on every kind of field. */
function hostileConfig(): Record<string, unknown> {
  const raw = JSON.parse('{"__proto__": {"polluted": true}, "constructor": {"prototype": {"polluted2": true}}}') as Record<string, unknown>;
  return {
    ...raw,
    scene: 'definitely_not_a_scene',
    renderStyle: '<script>',
    playing: 'yes',
    speed: -50,
    intensity: Number.MAX_VALUE,
    bloom: 1e9,
    cellSize: 'huge',
    kaleidoscope: 1e6,
    kineticText: `<img src=x onerror=alert(1)>\u0000\u2028${'A'.repeat(5000)}`,
    customRamp: 'x'.repeat(10_000),
    customFontName: 'Evil";}body{background:url(x)}',
    colors: ['javascript:alert(1)', '#zzzzzz', 42, null, '#fff'],
    paletteId: '../../etc/passwd',
    aspectRatio: '99:1',
    audioRouting: { bass: 'eval', mid: null, treble: 7 },
    pose: { preset: 'hack', headYaw: 'NaN', cameraFov: 1e9, extra: 1 },
    overlay: { enabled: 'true', scene: 'nope', opacity: 99, blendMode: 'evil' },
    customShader: { enabled: true, code: 'x'.repeat(70 * 1024) },
    layers: Array.from({ length: 20 }, (_, i) => ({ id: `bad id ${i}`, name: 'x'.repeat(200), scene: 'nope', opacity: 5 })),
    builtInSculpture: 'not_a_sculpture',
    unknownField: { deep: true },
  };
}

// Complete keyframe values. A keyframe without `colors` used to crash MultiTrackTimeline (TD-031,
// fixed in normalizeTimeline); the hostile fixture below now carries such a keyframe on purpose.
function keyframeValues(speed: number) {
  return {
    speed, intensity: 1, scale: 1, cellSize: 8, bloom: 0.5, trails: 0.2, glitch: 0, rgbSplit: 0.1,
    kaleidoscope: 0, waveWarp: 0, orbitYaw: 0, orbitPitch: 0,
    colors: ['#000000', '#ff0000', '#00ff00', '#ffffff'],
  };
}

function glyphProject(config: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'glyphart-project',
    version: '5.0',
    name: 'Characterization',
    savedAt: 1_700_000_000_000,
    config,
    timeline: {
      duration: 6,
      keyframes: [
        { id: 'k1', time: 0, easing: 'linear', label: 'A', values: keyframeValues(1) },
        { id: 'k2', time: 3, easing: 'easeInOut', label: 'B', values: keyframeValues(2) },
      ],
    },
    sceneObjects: [{ id: 'o1', name: 'Torus', kind: 'torus', position: [0, 0, 0] }],
    paint: null,
    nodeGraph: null,
    ...extra,
  };
}

const GLYPH_INPUTS: Record<string, string> = {
  full: JSON.stringify(glyphProject(FULL_CONFIG)),
  partial: JSON.stringify({ format: 'glyphart-project', config: PARTIAL_CONFIG }),
  legacyGlyphForgeFormat: JSON.stringify({ ...glyphProject(LEGACY_CONFIG), format: 'glyphforge-project', version: '4.0' }),
  legacyBareConfig: JSON.stringify({ ...LEGACY_CONFIG, name: 'Old preset' }),
  hostile: JSON.stringify(
    glyphProject(hostileConfig(), {
      name: '\u0000evil'.repeat(100),
      timeline: { duration: -1, keyframes: [{ id: 1 }, 'x', { id: 'ok', time: 1, values: keyframeValues(3) }, { id: 'nan', time: 'x', values: {} }, { id: 'no-colors', time: 2, values: { speed: 2 } }] },
      sceneObjects: [{ id: 'a' }, { id: 'b', name: 'B', kind: 'cube' }, 'junk'],
    })
  ),
  shaderSyntaxError: JSON.stringify(glyphProject({ customShader: { enabled: true, code: 'SYNTAX_ERROR here' } })),
  invalidJson: '{not json',
  jsonArray: '[1,2,3]',
  unknownFormat: JSON.stringify({ hello: 'world' }),
  empty: '   ',
};

// ---------------------------------------------------------------------------------------------
// Observation helpers
// ---------------------------------------------------------------------------------------------

/** Keys whose value differs from DEFAULT_CONFIG (union of keys), so snapshots stay readable. */
function diffFromDefault(config: StudioConfig): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(DEFAULT_CONFIG), ...Object.keys(config)]);
  for (const key of [...keys].sort()) {
    const a = (DEFAULT_CONFIG as unknown as Record<string, unknown>)[key];
    const b = (config as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(a) !== JSON.stringify(b)) out[key] = summarize(b);
  }
  return out;
}

function summarize(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value === DEFAULT_CONFIG.customShader.code) return '<DEFAULT_GLSL>';
    return value.length > 120 ? `<string len=${value.length} head=${JSON.stringify(value.slice(0, 24))}>` : value;
  }
  if (Array.isArray(value)) return value.map(summarize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, summarize(v)]));
  }
  return value;
}

type EngineStore = Record<string, ReturnType<typeof vi.fn>>;
const IGNORED_ENGINE_METHODS = new Set(['resize', 'setPausedOffscreen']);

function markEngine(): Map<string, number> {
  const inst = engine() as EngineStore;
  return new Map(Object.entries(inst).map(([k, fn]) => [k, fn.mock.calls.length]));
}

/** Engine calls made since `mark`, in invocation order; config arguments are summarised. */
function engineCallsSince(mark: Map<string, number>): unknown[] {
  const inst = engine() as EngineStore;
  const calls: { order: number; entry: unknown }[] = [];
  for (const [method, fn] of Object.entries(inst)) {
    if (IGNORED_ENGINE_METHODS.has(method)) continue;
    const from = mark.get(method) ?? 0;
    fn.mock.calls.slice(from).forEach((args, i) => {
      const order = fn.mock.invocationCallOrder[from + i];
      const shown = args.map((a: unknown) =>
        method === 'updateConfig' ? '<config>' : summarize(a)
      );
      calls.push({ order, entry: [method, ...shown] });
    });
  }
  return normalizeIds(calls.sort((a, b) => a.order - b.order).map((c) => c.entry)) as unknown[];
}

function lastEngineConfig(): StudioConfig | undefined {
  const calls = (engine() as EngineStore).updateConfig?.mock.calls ?? [];
  return calls.at(-1)?.[0] as StudioConfig | undefined;
}

function toastText(): string | null {
  // Info toasts are role=status (polite), import errors role=alert (assertive, Piano v9 M9): same text, same snapshot.
  const el = document.querySelector('[role="status"][aria-live="polite"].top-14, [role="alert"][aria-live="assertive"].top-14');
  return el?.textContent ?? null;
}

function undoButton(): HTMLButtonElement {
  return screen.getByTitle('Annulla (Ctrl+Z)');
}

function normalizeIds(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value)
      .replace(/obj_\d+_\d+/g, 'obj_<id>')
      .replace(/svg3d_\d+/g, 'svg3d_<id>')
  ) as unknown;
}

/** Everything observable after an import, compared to the state just before it. */
function observe(before: StudioConfig, mark: Map<string, number>, extra: Record<string, unknown> = {}) {
  const state = api().getState();
  const engineCfg = lastEngineConfig();
  return {
    ...extra,
    configDiff: diffFromDefault(state.config),
    changedVsBefore: JSON.stringify(before) !== JSON.stringify(state.config),
    engineSeesSameConfig: JSON.stringify(engineCfg) === JSON.stringify(state.config),
    engineCalls: engineCallsSince(mark),
    toast: toastText(),
    pendingShaderBanner: Boolean(screen.queryByTestId('pending-shader-banner')),
    canUndo: !undoButton().disabled,
    workspace: state.workspace,
    timelineDuration: state.timelineDuration,
    keyframeIds: state.keyframes.map((k) => k.id),
    sceneObjects: normalizeIds(state.sceneObjects.map((o) => ({ id: o.id, name: o.name, kind: o.kind }))),
    prototypePolluted: Boolean(({} as Record<string, unknown>).polluted || ({} as Record<string, unknown>).polluted2),
  };
}

/** Clicks undo and reports whether the config is back to `before` (and what the engine got). */
async function undoOutcome(before: StudioConfig) {
  const user = userEvent.setup();
  if (undoButton().disabled) return { undoAvailable: false };
  await user.click(undoButton());
  await waitFor(() => expect(JSON.stringify(lastEngineConfig())).toBe(JSON.stringify(api().getState().config)));
  return {
    undoAvailable: true,
    restoresPrevious: JSON.stringify(api().getState().config) === JSON.stringify(before),
    canRedo: !screen.getByTitle('Ripeti (Ctrl+Shift+Z)').hasAttribute('disabled'),
  };
}

async function mount(Component: ComponentType = App) {
  const utils = render(<Component />);
  await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
  await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
  return utils;
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  engineMock.ctor.instances.length = 0;
  engineMock.ctorArgs.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = '';
});

// ---------------------------------------------------------------------------------------------
// 1. .glyph file load (drag & drop on the app root)
// ---------------------------------------------------------------------------------------------

describe('import path 1: .glyph file (drag & drop -> handleLoadGlyphFile)', () => {
  for (const [label, content] of Object.entries(GLYPH_INPUTS)) {
    it(`file "${label}"`, async () => {
      const { container } = await mount();
      const before = api().getState().config;
      const mark = markEngine();
      const file = new File([content], `${label}.glyph`, { type: 'application/json' });
      const root = container.firstElementChild as HTMLElement;
      await act(async () => {
        fireEvent.drop(root, { dataTransfer: { files: [file], types: ['Files'] } });
        await new Promise((r) => setTimeout(r, 30));
      });
      await waitFor(() => expect(toastText()).not.toBeNull());
      const observed = observe(before, mark);
      expect(observed.engineSeesSameConfig).toBe(true);
      expect({ ...observed, undo: await undoOutcome(before) }).toMatchSnapshot();
    });
  }
});

// ---------------------------------------------------------------------------------------------
// 2. #preset= URL hash (read once at module load)
// ---------------------------------------------------------------------------------------------

function presetHash(config: unknown): string {
  return `#preset=${encodeConfigToHash(config as StudioConfig)}`;
}

const PRESET_INPUTS: Record<string, string> = {
  full: presetHash(FULL_CONFIG),
  partial: presetHash(PARTIAL_CONFIG),
  legacy: presetHash(LEGACY_CONFIG),
  hostile: presetHash(hostileConfig()),
  shaderNotEnabled: presetHash({ scene: 'ribbons', customShader: { enabled: false, code: VALID_SHADER } }),
  invalidBase64: '#preset=%%%not-base64%%%',
  notAnObject: `#preset=${btoa('[1,2,3]')}`,
  oversized: `#preset=${'A'.repeat(64 * 1024 + 4)}`,
};

describe('import path 2: #preset= URL hash (initial load + pending shader banner)', () => {
  for (const [label, hash] of Object.entries(PRESET_INPUTS)) {
    it(`hash "${label}"`, async () => {
      window.location.hash = hash;
      vi.resetModules();
      const { default: FreshApp } = await import('../App');
      await mount(FreshApp);
      const ctorConfig = engineMock.ctorArgs.at(-1)?.[1] as StudioConfig;
      const state = api().getState();
      const atMount = {
        configDiff: diffFromDefault(state.config),
        engineCtorConfigMatches: JSON.stringify(ctorConfig) === JSON.stringify(state.config),
        engineCallsAtMount: engineCallsSince(new Map()),
        pendingShaderBanner: screen.queryByTestId('pending-shader-banner')?.textContent ?? null,
        canUndo: !undoButton().disabled,
        prototypePolluted: Boolean(({} as Record<string, unknown>).polluted),
      };
      let afterEnable: unknown = null;
      if (screen.queryByTestId('pending-shader-banner')) {
        const before = api().getState().config;
        const mark = markEngine();
        const user = userEvent.setup();
        await user.click(within(screen.getByTestId('pending-shader-banner')).getByRole('button', { name: 'Attiva' }));
        await waitFor(() => expect(screen.queryByTestId('pending-shader-banner')).toBeNull());
        afterEnable = { ...observe(before, mark), undo: await undoOutcome(before) };
      }
      expect({ atMount, afterEnable }).toMatchSnapshot();
    });
  }

  it('hash "full" then "Ignora" drops the pending shader without touching the config', async () => {
    window.location.hash = PRESET_INPUTS.full;
    vi.resetModules();
    const { default: FreshApp } = await import('../App');
    await mount(FreshApp);
    const before = api().getState().config;
    const mark = markEngine();
    const user = userEvent.setup();
    await user.click(within(screen.getByTestId('pending-shader-banner')).getByRole('button', { name: 'Ignora' }));
    await waitFor(() => expect(screen.queryByTestId('pending-shader-banner')).toBeNull());
    expect(observe(before, mark)).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------------------------
// 3. MCP / relay / postMessage: window.__GLYPHART__ setConfig + loadGlyphProject
// ---------------------------------------------------------------------------------------------

describe('import path 3: MCP / relay (window.__GLYPHART__, executeAllowlistedAction, postMessage)', () => {
  const SET_CONFIG_INPUTS: Record<string, unknown> = {
    full: FULL_CONFIG,
    partialNested: PARTIAL_CONFIG,
    legacy: LEGACY_CONFIG,
    hostile: hostileConfig(),
    notAnObject: 'scene=ribbons',
    nullPatch: null,
  };

  for (const [label, patch] of Object.entries(SET_CONFIG_INPUTS)) {
    it(`setConfig "${label}"`, async () => {
      await mount();
      const before = api().getState().config;
      const mark = markEngine();
      let threw: string | null = null;
      act(() => {
        try {
          api().setConfig(patch as Partial<StudioConfig>);
        } catch (err) {
          threw = err instanceof Error ? err.message : String(err);
        }
      });
      expect({ ...observe(before, mark, { threw }), undo: await undoOutcome(before) }).toMatchSnapshot();
    });
  }

  for (const label of ['full', 'partial', 'legacyGlyphForgeFormat', 'legacyBareConfig', 'hostile', 'invalidJson'] as const) {
    it(`loadGlyphProject "${label}"`, async () => {
      await mount();
      const before = api().getState().config;
      const mark = markEngine();
      let result: unknown;
      act(() => {
        result = api().loadGlyphProject(GLYPH_INPUTS[label]);
      });
      expect({ ...observe(before, mark, { result }), undo: await undoOutcome(before) }).toMatchSnapshot();
    });
  }

  it('relay batch: several nested setConfig + setLayers + setGlslShader in ONE tick', async () => {
    await mount();
    const before = api().getState().config;
    const mark = markEngine();
    const outcomes: unknown[] = [];
    act(() => {
      const batch: [string, unknown[]][] = [
        ['setConfig', [{ pose: { headYaw: 0.5 } }]],
        ['setConfig', [{ pose: { armsRaise: 0.7 } }]],
        ['setGlslShader', [VALID_SHADER, true]],
        ['setConfig', [{ customShader: { enabled: false } }]],
        ['setLayers', [[{ id: 'r1', name: 'Relay', enabled: true, scene: 'ribbons', opacity: 0.5, blendMode: 'add', scale: 1, speed: 1 }]]],
        ['setConfig', [{ overlay: { enabled: true } }]],
        ['setConfig', [{ overlay: { opacity: 0.2 } }]],
        ['notAllowed', []],
        ['loadGlyphProject', [GLYPH_INPUTS.partial]],
        ['setConfig', [{ bloom: 0.9 }]],
      ];
      for (const [method, args] of batch) {
        outcomes.push(summarize(executeAllowlistedAction(api(), method, args)));
      }
    });
    expect({ ...observe(before, mark, { outcomes }), undo: await undoOutcome(before) }).toMatchSnapshot();
  });

  it('relay batch: nested merges in ONE tick build on the latest store config (TD-032)', async () => {
    await mount();
    const before = api().getState().config;
    const mark = markEngine();
    act(() => {
      executeAllowlistedAction(api(), 'setConfig', [{ pose: { headYaw: 0.5 } }]);
      executeAllowlistedAction(api(), 'setConfig', [{ pose: { armsRaise: 0.7 } }]);
      executeAllowlistedAction(api(), 'setGlslShader', [VALID_SHADER, true]);
      executeAllowlistedAction(api(), 'selectSculpture', ['wolf_lowpoly']);
      executeAllowlistedAction(api(), 'setConfig', [{ overlay: { enabled: true } }]);
      executeAllowlistedAction(api(), 'setConfig', [{ overlay: { opacity: 0.2 } }]);
    });
    expect({ ...observe(before, mark), undo: await undoOutcome(before) }).toMatchSnapshot();
  });

  it('relay batch: same calls in SEPARATE ticks', async () => {
    await mount();
    const before = api().getState().config;
    const mark = markEngine();
    const calls: [string, unknown[]][] = [
      ['setConfig', [{ pose: { headYaw: 0.5 } }]],
      ['setConfig', [{ pose: { armsRaise: 0.7 } }]],
      ['setConfig', [{ overlay: { enabled: true } }]],
      ['setConfig', [{ overlay: { opacity: 0.2 } }]],
    ];
    // TD-062: the undo-merge window (HISTORY_MERGE_MS) reads performance.now(). Drive it with a fake clock that
    // advances 400 ms per read so every call is in its own window regardless of CPU load. Test-only; the spy is
    // restored right after the loop so React and user-event keep the real clock.
    let fakeNow = 10_000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (fakeNow += 400));
    try {
      for (const [method, args] of calls) {
        act(() => {
          executeAllowlistedAction(api(), method, args);
        });
      }
    } finally {
      clock.mockRestore();
    }
    expect({ ...observe(before, mark), undo: await undoOutcome(before) }).toMatchSnapshot();
  });

  it('same-origin postMessage RPC setConfig + loadGlyphProject', async () => {
    await mount();
    const before = api().getState().config;
    const mark = markEngine();
    const post = (id: string, method: string, args: unknown[], origin = window.location.origin) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { origin, data: { type: 'glyphart:call', id, method, args } }));
      });
    post('1', 'setConfig', [{ scene: 'ribbons', overlay: { enabled: true } }]);
    post('2', 'setConfig', [{ scene: 'curl_aurora' }], 'https://evil.example');
    post('3', 'loadGlyphProject', [GLYPH_INPUTS.legacyGlyphForgeFormat]);
    post('4', 'setConfig', [hostileConfig()]);
    // legacy message type is still accepted
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          data: { type: 'glyphforge:call', id: '5', method: 'setConfig', args: [{ kineticText: 'LEGACY RPC' }] },
        })
      );
    });
    expect({ ...observe(before, mark), undo: await undoOutcome(before) }).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------------------------
// 4. Copilot apply (real drawer, offline prompt: several RPC actions in one click)
// ---------------------------------------------------------------------------------------------

async function runCopilotPrompt(prompt: string) {
  const user = userEvent.setup();
  if (!screen.queryByLabelText('Prompt per il Copilot offline')) {
    await user.click(screen.getByTitle(/^AI Copilot/));
  }
  const box = await screen.findByLabelText('Prompt per il Copilot offline', {}, { timeout: 8000 });
  await user.clear(box);
  await user.type(box, prompt);
  await user.click(screen.getByRole('button', { name: /^Esegui/ }));
  await waitFor(() => expect(toastText()).toMatch(/AI Copilot/));
}

describe('import path 4: Copilot apply (offline prompt)', () => {
  const PROMPTS = [
    'lupo cyber con bloom viola e stile braille',
    'matrix con 3 layer e timeline keyframe',
    'testo 3D HELLO WORLD',
    'vaporwave',
    'reset',
    'qualcosa di creativo',
  ];
  for (const prompt of PROMPTS) {
    it(`prompt "${prompt}"`, async () => {
      await mount();
      const before = api().getState().config;
      const mark = markEngine();
      await runCopilotPrompt(prompt);
      expect({ ...observe(before, mark), undo: await undoOutcome(before) }).toMatchSnapshot();
    });
  }

  it('shader prompt followed by a 3D text prompt (custom shader state carried across actions)', async () => {
    await mount();
    await runCopilotPrompt('matrix');
    const before = api().getState().config;
    const mark = markEngine();
    await new Promise((r) => setTimeout(r, 400)); // leave the 350 ms history window
    await runCopilotPrompt('testo 3D CIAO');
    expect({ ...observe(before, mark), undo: await undoOutcome(before) }).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------------------------
// 5. Autosave restore (crash-recovery banner)
// ---------------------------------------------------------------------------------------------

describe('import path 5: autosave restore', () => {
  const projects: Record<string, () => Promise<void>> = {
    full: async () => {
      await saveAutosaveProject(JSON.parse(GLYPH_INPUTS.full) as never);
    },
    hostile: async () => {
      await saveAutosaveProject(JSON.parse(GLYPH_INPUTS.hostile) as never);
    },
    legacyGlyphForgeKey: async () => {
      window.localStorage.setItem(
        'glyphforge_autosave_v1:latest',
        JSON.stringify({ savedAt: 1_700_000_000_000, project: JSON.parse(GLYPH_INPUTS.legacyGlyphForgeFormat) })
      );
    },
  };

  for (const [label, seed] of Object.entries(projects)) {
    it(`restore "${label}"`, async () => {
      await seed();
      await mount();
      const restore = await screen.findByRole('button', { name: 'Ripristina' }, { timeout: 5000 });
      const before = api().getState().config;
      const mark = markEngine();
      const user = userEvent.setup();
      await user.click(restore);
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Ripristina' })).toBeNull());
      expect({ ...observe(before, mark), undo: await undoOutcome(before) }).toMatchSnapshot();
    });
  }
});
