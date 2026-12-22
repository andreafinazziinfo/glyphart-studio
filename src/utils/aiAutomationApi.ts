import {
  CC0_ONLINE_MODELS,
  SCULPTURE_CATALOG,
  SVG_3D_ICONS,
} from '../data/assetLibrary';
import {
  BLEND_MODES,
  PALETTE_PRESETS,
  RENDER_STYLES,
  SCENES,
} from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { getLogEntries, logger, type LogEntry } from './logger';
import { parseExportFrameOptions, type ExportFrameOptions } from './transparentExport';
import {
  createAutomationExportJobs,
  exportError,
  type AutomationExportChunk,
  type AutomationExportFormat,
  type AutomationExportOptions,
  type AutomationExportResult,
  type AutomationExportRunningSnapshot,
  type AutomationExportStatus,
  type RenderExportFn,
} from './automationExport';
import {
  boundedCellGridJson,
  DEPTH_MAP_INPUT_LIMITS,
  depthError,
  parseCellGridCaptureOptions,
  parseDepthMapInput,
  toCellCaptureError,
  toDepthStatus,
  type AutomationDepthState,
  type AutomationDepthStatus,
  type CellGridCaptureOptions,
  type CellGridFrameRequest,
  type ValidatedPng,
} from './automationGridDepth';
import type { GlyphProjectFile } from '../types/project';
import type {
  BlendModeId,
  BuiltInSculptureId,
  CompositorLayer,
  GpuTelemetry,
  RenderStyleId,
  SceneId,
  SceneObject3D,
  StudioConfig,
  TemplateCategory,
  TimelineKeyframe,
  WorkspaceMode,
} from '../types/studio';

export const GLYPHART_API_VERSION = '5.8.0' as const;

export const ALLOWED_RPC_METHODS = [
  'listCapabilities',
  'getState',
  'setConfig',
  'setWorkspace',
  'applyTemplate',
  'selectSculpture',
  'add3DObject',
  'clear3DObjects',
  'extrudeSvg',
  'setGlslShader',
  'setLayers',
  'setKeyframes',
  'loadGlyphProject',
  'exportGlyphProject',
  'capturePng',
  'captureSvg',
  'captureTxt',
  'captureAnsi',
  'exportMp4',
  'exportWebmAlpha',
  'exportPngSequence',
  'getExportStatus',
  'readExportChunk',
  'cancelExport',
  'releaseExport',
  'captureCellGridJson',
  'setDepthMap',
  'getDepthStatus',
] as const;

export type GlyphArtRpcMethod = (typeof ALLOWED_RPC_METHODS)[number];

const ALLOWED_RPC_METHOD_SET: ReadonlySet<string> = new Set<string>(ALLOWED_RPC_METHODS);

const VALID_WORKSPACES: ReadonlySet<WorkspaceMode> = new Set<WorkspaceMode>([
  'studio',
  'nodes',
  'paint',
  'glsl',
]);

const VALID_TEMPLATE_IDS: ReadonlySet<string> = new Set(TEMPLATES.map((t) => t.id));
const VALID_SCULPTURE_IDS: ReadonlySet<string> = new Set(SCULPTURE_CATALOG.map((s) => s.id));
const MAX_COMPOSITOR_LAYERS = 5;

export interface GlyphArtAutomationState {
  workspace: WorkspaceMode;
  config: StudioConfig;
  sceneObjects: SceneObject3D[];
  keyframes: TimelineKeyframe[];
  timelineDuration: number;
  gpuTelemetry?: GpuTelemetry | null;
}

export interface GlyphArtGlslResult {
  ok: boolean;
  compiled?: boolean;
  error: string | null;
  line: number | null;
  warnings?: string[];
}

export interface GlyphArtCapabilities {
  version: typeof GLYPHART_API_VERSION;
  scenes: {
    id: SceneId;
    name: string;
    category: string;
    tag: string;
    description: string;
  }[];
  renderStyles: {
    id: RenderStyleId;
    name: string;
    tag: string;
    desc: string;
  }[];
  blendModes: {
    id: BlendModeId;
    name: string;
  }[];
  palettes: {
    id: string;
    name: string;
    colors: [string, string, string, string];
  }[];
  sculptures: {
    id: BuiltInSculptureId;
    name: string;
    category: string;
    tag: string;
    description: string;
  }[];
  svgIcons: {
    id: string;
    name: string;
    category: string;
    color: string;
    description: string;
  }[];
  onlineModels: {
    id: string;
    name: string;
    category: string;
    format: 'GLB' | 'GLTF';
    license: string;
    url: string;
  }[];
  templates: {
    id: string;
    name: string;
    category: TemplateCategory;
    badge: string;
    scene?: SceneId;
    renderStyle?: RenderStyleId;
  }[];
  templateCategories: TemplateCategory[];
  methods: readonly GlyphArtRpcMethod[];
}

export interface GlyphArtAutomationHooks {
  getState: () => GlyphArtAutomationState;
  setConfig: (patch: Partial<StudioConfig>) => void;
  setWorkspace: (mode: WorkspaceMode) => void;
  applyTemplate: (templateId: string) => boolean;
  selectSculpture: (sculptureId: BuiltInSculptureId) => boolean;
  add3DObject: (obj: Partial<SceneObject3D>) => SceneObject3D;
  setSceneObjects: (objects: SceneObject3D[]) => void;
  extrudeSvg: (name: string, svgMarkup: string, color?: string) => boolean;
  setGlslShader: (code: string, enable?: boolean) => GlyphArtGlslResult;
  setLayers: (layers: CompositorLayer[]) => void;
  setKeyframes: (keyframes: TimelineKeyframe[], duration?: number) => void;
  loadGlyphProject: (rawJson: string) => { ok: boolean; error?: string };
  exportGlyphProject: () => GlyphProjectFile;
  capturePng: (options?: ExportFrameOptions) => MaybePromise<string | null>;
  captureSvg: (options?: ExportFrameOptions) => MaybePromise<string | null>;
  captureTxt: () => MaybePromise<string | null>;
  captureAnsi: (cols?: number, rows?: number, includeBg?: boolean) => MaybePromise<string | null>;
  /**
   * API 5.7.0 (Piano v9 N4): the Export Center pipeline (timeline + offline audio baked) returning the
   * file instead of downloading it. Optional so older embedders of the hooks keep compiling; without it
   * the export methods fail with `[EXPORT_UNAVAILABLE]`.
   */
  renderExport?: RenderExportFn;
  /**
   * API 5.8.0 (ADR-XXX), optional like `renderExport`. `null` = the frame on screen; a request renders
   * timeline frame N through the baked export pipeline (which it holds meanwhile) and restores the state.
   */
  captureCellGridJson?: (request: CellGridFrameRequest | null) => MaybePromise<string | null>;
  /**
   * API 5.8.0: applies a header-checked PNG as depth map, or removes the map (`null`). `beforeApply`
   * must run right before the state changes: it throws when an export started during the decode.
   */
  setDepthMap?: (map: ValidatedPng | null, beforeApply: () => void) => MaybePromise<void>;
  /** API 5.8.0: depth settings and whether an image / a map is loaded. */
  getDepthState?: () => AutomationDepthState;
  /** True while the Export Center (or an unwinding API render) holds the export pipeline. */
  isExportPipelineBusy?: () => boolean;
  /** Notifies the Studio UI when an API export starts, advances, begins aborting, or settles (TD-057). */
  onExportStatusChange?: (
    running: AutomationExportRunningSnapshot | null,
    cancel: (() => void) | null
  ) => void;
}

/**
 * Capture methods return a Promise when the frame has to wait for an on-demand asset (the 3D engine
 * chunk, ADR-007); always `await` them. Plain values are still accepted from sync implementations.
 */
export type MaybePromise<T> = T | Promise<T>;

export interface GlyphArtPublicApi {
  readonly version: typeof GLYPHART_API_VERSION;
  listCapabilities(): GlyphArtCapabilities;
  getState(): GlyphArtAutomationState;
  setConfig(patch: Partial<StudioConfig>): void;
  setWorkspace(mode: WorkspaceMode): void;
  applyTemplate(templateId: string): boolean;
  selectSculpture(sculptureId: BuiltInSculptureId): boolean;
  add3DObject(obj: Partial<SceneObject3D>): SceneObject3D;
  clear3DObjects(): void;
  extrudeSvg(name: string, svgMarkup: string, color?: string): boolean;
  setGlslShader(code: string, enable?: boolean): GlyphArtGlslResult;
  setLayers(layers: CompositorLayer[]): void;
  setKeyframes(keyframes: TimelineKeyframe[], duration?: number): void;
  loadGlyphProject(rawJson: string): { ok: boolean; error?: string };
  exportGlyphProject(): GlyphProjectFile;
  /** `{ transparent: true }` (API 5.6.0, ADR-011): background as alpha = 0. Omit for the opaque frame. */
  capturePng(options?: ExportFrameOptions): MaybePromise<string | null>;
  /** `{ transparent: true }` (API 5.6.0, ADR-011): no page background on the <svg>. */
  captureSvg(options?: ExportFrameOptions): MaybePromise<string | null>;
  captureTxt(): MaybePromise<string | null>;
  captureAnsi(cols?: number, rows?: number, includeBg?: boolean): MaybePromise<string | null>;
  /**
   * API 5.7.0: offline MP4 (H.264, opaque, with the loaded audio track) of the live scene. Options
   * `{ durationSec?, fps? }` within `getExportStatus().limits`; one export at a time (`[EXPORT_BUSY]`).
   */
  exportMp4(options?: AutomationExportOptions): Promise<AutomationExportResult>;
  /** API 5.7.0: WebM VP9/VP8 with alpha (ADR-011), video only. */
  exportWebmAlpha(options?: AutomationExportOptions): Promise<AutomationExportResult>;
  /** API 5.7.0: ZIP of PNG frames; `{ transparent: true }` for an alpha background. */
  exportPngSequence(options?: AutomationExportOptions): Promise<AutomationExportResult>;
  /** API 5.7.0: running export (with progress), the finished one held in memory, and the limits. */
  getExportStatus(): AutomationExportStatus;
  /** API 5.7.0: base64 of chunk `index` (0-based, `chunkBytes` raw bytes each) of a finished export. */
  readExportChunk(exportId: string, index: number): Promise<AutomationExportChunk>;
  /**
   * API 5.7.0: aborts the running export; `true` if one was running. With an `exportId`, only that
   * export is cancelled (a different or finished one is left alone and `false` is returned).
   */
  cancelExport(exportId?: string): boolean;
  /** API 5.7.0: frees the finished export (and revokes its blob URL); `true` if it existed. */
  releaseExport(exportId?: string): boolean;
  /**
   * API 5.8.0: `glyphart-cell-grid` v1 JSON (glyph, fg, bg per cell; same grid as `captureTxt`) of the frame
   * on screen, or of timeline frame `{ frame, fps? }` (0-based, at most 600 frames / 20 s / 25 s of rendering).
   */
  captureCellGridJson(options?: CellGridCaptureOptions): MaybePromise<string | null>;
  /**
   * API 5.8.0: PNG depth map (data URL or base64, <= 700 KiB, <= 2048 px per side, white = near) for the
   * image loaded in the Studio; `null` goes back to the built-in estimate. Failures carry a `[DEPTH_*]` code.
   */
  setDepthMap(image: string | null): Promise<AutomationDepthStatus>;
  /** API 5.8.0: depth settings (`depthParallax`, `depthMotion`, `depthInvert`), source size and map limits. */
  getDepthStatus(): AutomationDepthStatus;
  /** Read-only snapshot of the last ~200 log entries (secrets redacted). Diagnostics only; not an RPC method. */
  getLogs?(): readonly LogEntry[];
}

export interface GlyphArtRpcRequest {
  type: 'glyphart:call' | 'glyphforge:call';
  id: string;
  method: string;
  args?: unknown[];
}

export interface GlyphArtRpcResponse {
  type: 'glyphart:result' | 'glyphforge:result';
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

declare global {
  interface Window {
    __GLYPHART__?: GlyphArtPublicApi;
    /** Resolved with the API once it is installed (TD-051, see src/app/automationReady.ts). */
    __GLYPHART_READY__?: Promise<GlyphArtPublicApi>;
    __GLYPHFORGE__?: GlyphArtPublicApi;
  }
}

function buildCapabilities(): GlyphArtCapabilities {
  const categorySet = new Set<TemplateCategory>();
  const templates = TEMPLATES.map((t) => {
    categorySet.add(t.category);
    return {
      id: t.id,
      name: t.name,
      category: t.category,
      badge: t.badge,
      scene: t.config.scene,
      renderStyle: t.config.renderStyle,
    };
  });

  return {
    version: GLYPHART_API_VERSION,
    scenes: SCENES.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      tag: s.tag,
      description: s.description,
    })),
    renderStyles: RENDER_STYLES.map((r) => ({
      id: r.id,
      name: r.name,
      tag: r.tag,
      desc: r.desc,
    })),
    blendModes: BLEND_MODES.map((b) => ({
      id: b.id,
      name: b.name,
    })),
    palettes: PALETTE_PRESETS.map((p) => ({
      id: p.id,
      name: p.name,
      colors: [...p.colors] as [string, string, string, string],
    })),
    sculptures: SCULPTURE_CATALOG.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      tag: s.tag,
      description: s.description,
    })),
    svgIcons: SVG_3D_ICONS.map((icon) => ({
      id: icon.id,
      name: icon.name,
      category: icon.category,
      color: icon.color,
      description: icon.description,
    })),
    onlineModels: CC0_ONLINE_MODELS.map((m) => ({
      id: m.id,
      name: m.name,
      category: m.category,
      format: m.format,
      license: m.license,
      url: m.url,
    })),
    templates,
    templateCategories: Array.from(categorySet),
    methods: ALLOWED_RPC_METHODS,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRpcRequest(data: unknown): data is GlyphArtRpcRequest {
  if (!isRecord(data)) return false;
  return (
    (data.type === 'glyphart:call' || data.type === 'glyphforge:call') &&
    typeof data.id === 'string' &&
    data.id.length > 0 &&
    typeof data.method === 'string'
  );
}

type RpcHandler = (api: GlyphArtPublicApi, args: unknown[]) => unknown;

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/** Untrusted-argument validation per allowlisted method; every handler throws a descriptive Error on bad input. */
const RPC_HANDLERS: Record<GlyphArtRpcMethod, RpcHandler> = {
  listCapabilities: (api) => api.listCapabilities(),
  getState: (api) => api.getState(),
  setConfig: (api, args) => {
    const patch = args[0];
    if (!isRecord(patch)) {
      throw new Error('setConfig requires a partial StudioConfig object.');
    }
    api.setConfig(patch as Partial<StudioConfig>);
    return true;
  },
  setWorkspace: (api, args) => {
    const mode = args[0];
    if (typeof mode !== 'string' || !VALID_WORKSPACES.has(mode as WorkspaceMode)) {
      throw new Error(`Invalid workspace mode: ${String(mode)}`);
    }
    api.setWorkspace(mode as WorkspaceMode);
    return true;
  },
  applyTemplate: (api, args) => {
    const templateId = args[0];
    if (typeof templateId !== 'string') {
      throw new Error('applyTemplate requires a string templateId.');
    }
    return api.applyTemplate(templateId);
  },
  selectSculpture: (api, args) => {
    const sculptureId = args[0];
    if (typeof sculptureId !== 'string') {
      throw new Error('selectSculpture requires a string sculptureId.');
    }
    return api.selectSculpture(sculptureId as BuiltInSculptureId);
  },
  add3DObject: (api, args) => {
    const obj = args[0];
    if (obj !== undefined && !isRecord(obj)) {
      throw new Error('add3DObject requires an object payload.');
    }
    return api.add3DObject((obj ?? {}) as Partial<SceneObject3D>);
  },
  clear3DObjects: (api) => {
    api.clear3DObjects();
    return true;
  },
  extrudeSvg: (api, args) => {
    const [name, svgMarkup, color] = args;
    if (typeof name !== 'string' || typeof svgMarkup !== 'string') {
      throw new Error('extrudeSvg requires (name: string, svgMarkup: string, color?: string).');
    }
    return api.extrudeSvg(name, svgMarkup, optionalString(color));
  },
  setGlslShader: (api, args) => {
    const [code, enable] = args;
    if (typeof code !== 'string') {
      throw new Error('setGlslShader requires a GLSL code string.');
    }
    return api.setGlslShader(code, optionalBoolean(enable));
  },
  setLayers: (api, args) => {
    const layers = args[0];
    if (!Array.isArray(layers)) {
      throw new Error('setLayers requires an array of CompositorLayer objects.');
    }
    api.setLayers(layers as CompositorLayer[]);
    return true;
  },
  setKeyframes: (api, args) => {
    const [keyframes, duration] = args;
    if (!Array.isArray(keyframes)) {
      throw new Error('setKeyframes requires an array of TimelineKeyframe objects.');
    }
    api.setKeyframes(keyframes as TimelineKeyframe[], optionalNumber(duration));
    return true;
  },
  loadGlyphProject: (api, args) => {
    const rawJson = args[0];
    if (typeof rawJson !== 'string') {
      throw new Error('loadGlyphProject requires a JSON string.');
    }
    return api.loadGlyphProject(rawJson);
  },
  exportGlyphProject: (api) => api.exportGlyphProject(),
  capturePng: (api, args) => {
    const options = parseExportFrameOptions(args[0]);
    return options ? api.capturePng(options) : api.capturePng();
  },
  captureSvg: (api, args) => {
    const options = parseExportFrameOptions(args[0]);
    return options ? api.captureSvg(options) : api.captureSvg();
  },
  captureTxt: (api) => api.captureTxt(),
  captureAnsi: (api, args) =>
    api.captureAnsi(optionalNumber(args[0]), optionalNumber(args[1]), optionalBoolean(args[2])),
  // Options are validated inside the export runner (synchronous throw = immediate error reply).
  exportMp4: (api, args) => api.exportMp4(args[0] as AutomationExportOptions | undefined),
  exportWebmAlpha: (api, args) => api.exportWebmAlpha(args[0] as AutomationExportOptions | undefined),
  exportPngSequence: (api, args) => api.exportPngSequence(args[0] as AutomationExportOptions | undefined),
  getExportStatus: (api) => api.getExportStatus(),
  readExportChunk: (api, args) => api.readExportChunk(args[0] as string, args[1] as number),
  // A non-string target never cancels (untargeted cancels must be explicit: no argument).
  cancelExport: (api, args) =>
    args[0] === undefined ? api.cancelExport() : typeof args[0] === 'string' ? api.cancelExport(args[0]) : false,
  releaseExport: (api, args) => api.releaseExport(optionalString(args[0])),
  // Validated inside the API (the direct window callers get the same checks).
  captureCellGridJson: (api, args) => api.captureCellGridJson(args[0] as CellGridCaptureOptions | undefined),
  setDepthMap: (api, args) => api.setDepthMap(args[0] as string | null),
  getDepthStatus: (api) => api.getDepthStatus(),
};

function dispatchRpcMethod(
  api: GlyphArtPublicApi,
  method: GlyphArtRpcMethod,
  args: unknown[]
): unknown {
  return RPC_HANDLERS[method](api, args);
}

interface PostMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

function isPostMessageTarget(source: unknown): source is PostMessageTarget {
  return (
    typeof source === 'object' &&
    source !== null &&
    'postMessage' in source &&
    typeof (source as PostMessageTarget).postMessage === 'function'
  );
}

/**
 * Creates a validated `GlyphArtPublicApi` facade backed by the given Studio hooks.
 */
export function createGlyphArtApi(hooks: GlyphArtAutomationHooks): GlyphArtPublicApi {
  const exportJobs = createAutomationExportJobs(hooks.renderExport, {
    isPipelineBusy: () => hooks.isExportPipelineBusy?.() ?? false,
    onRunningChange: hooks.onExportStatusChange,
  });
  const startExport = (format: AutomationExportFormat, options: unknown) => exportJobs.start(format, options);
  // TD-058: refuse state-mutating calls while an API or Export Center baked render holds the engine,
  // so mid-export config writes cannot corrupt frames or desync the store from the restored engine.
  const assertNotExporting = (method: string): void => {
    if (exportJobs.status().busy) {
      throw exportError(
        'EXPORT_BUSY',
        `Cannot call ${method}() while an export is in progress: wait for it to finish or call cancelExport().`
      );
    }
  };
  const depthStatus = (): AutomationDepthStatus => {
    if (!hooks.getDepthState) throw depthError('DEPTH_UNAVAILABLE', 'This Studio build has no depth support attached.');
    return toDepthStatus(hooks.getDepthState());
  };
  // One decode at a time: bounds the memory remote callers can pin and keeps "last call wins" true.
  let depthDecoding = false;
  const api: GlyphArtPublicApi = {
    version: GLYPHART_API_VERSION,
    listCapabilities(): GlyphArtCapabilities {
      return buildCapabilities();
    },
    getState(): GlyphArtAutomationState {
      return hooks.getState();
    },
    setConfig(patch: Partial<StudioConfig>): void {
      assertNotExporting('setConfig');
      if (!isRecord(patch)) return;
      hooks.setConfig(patch);
    },
    setWorkspace(mode: WorkspaceMode): void {
      assertNotExporting('setWorkspace');
      if (!VALID_WORKSPACES.has(mode)) {
        throw new Error(`Invalid workspace mode: ${String(mode)}`);
      }
      hooks.setWorkspace(mode);
    },
    applyTemplate(rawTemplateId: string): boolean {
      assertNotExporting('applyTemplate');
      // Legacy template id kept as an alias after the rename.
      const templateId = rawTemplateId === 'saas_plety_flagship' ? 'saas_glyphart_flagship' : rawTemplateId;
      if (typeof templateId !== 'string' || !VALID_TEMPLATE_IDS.has(templateId)) {
        return false;
      }
      return hooks.applyTemplate(templateId);
    },
    selectSculpture(sculptureId: BuiltInSculptureId): boolean {
      assertNotExporting('selectSculpture');
      if (typeof sculptureId !== 'string' || !VALID_SCULPTURE_IDS.has(sculptureId)) {
        return false;
      }
      return hooks.selectSculpture(sculptureId);
    },
    add3DObject(obj: Partial<SceneObject3D>): SceneObject3D {
      assertNotExporting('add3DObject');
      return hooks.add3DObject(isRecord(obj) ? obj : {});
    },
    clear3DObjects(): void {
      assertNotExporting('clear3DObjects');
      hooks.setSceneObjects([]);
    },
    extrudeSvg(name: string, svgMarkup: string, color?: string): boolean {
      assertNotExporting('extrudeSvg');
      if (typeof svgMarkup !== 'string' || !/<svg[\s>]/i.test(svgMarkup)) {
        return false;
      }
      const cleanName = typeof name === 'string' && name.trim().length > 0 ? name.trim() : 'SVG 3D';
      return hooks.extrudeSvg(cleanName, svgMarkup, color);
    },
    setGlslShader(code: string, enable?: boolean): GlyphArtGlslResult {
      assertNotExporting('setGlslShader');
      if (typeof code !== 'string' || code.trim().length === 0) {
        return { ok: false, error: 'GLSL shader source cannot be empty.', line: 1 };
      }
      return hooks.setGlslShader(code, enable);
    },
    setLayers(layers: CompositorLayer[]): void {
      assertNotExporting('setLayers');
      if (!Array.isArray(layers)) return;
      hooks.setLayers(layers.slice(0, MAX_COMPOSITOR_LAYERS));
    },
    setKeyframes(keyframes: TimelineKeyframe[], duration?: number): void {
      assertNotExporting('setKeyframes');
      if (!Array.isArray(keyframes)) return;
      const safeDuration =
        typeof duration === 'number' && Number.isFinite(duration) && duration > 0
          ? duration
          : undefined;
      hooks.setKeyframes(keyframes, safeDuration);
    },
    loadGlyphProject(rawJson: string): { ok: boolean; error?: string } {
      assertNotExporting('loadGlyphProject');
      if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
        return { ok: false, error: 'Project JSON must be a non-empty string.' };
      }
      return hooks.loadGlyphProject(rawJson);
    },
    exportGlyphProject(): GlyphProjectFile {
      return hooks.exportGlyphProject();
    },
    capturePng(options?: ExportFrameOptions): MaybePromise<string | null> {
      // Untrusted callers (Copilot, scripts): only an explicit `transparent: true` changes the output.
      const safe = parseExportFrameOptions(options);
      return safe ? hooks.capturePng(safe) : hooks.capturePng();
    },
    captureSvg(options?: ExportFrameOptions): MaybePromise<string | null> {
      const safe = parseExportFrameOptions(options);
      return safe ? hooks.captureSvg(safe) : hooks.captureSvg();
    },
    captureTxt(): MaybePromise<string | null> {
      return hooks.captureTxt();
    },
    captureAnsi(cols?: number, rows?: number, includeBg?: boolean): MaybePromise<string | null> {
      return hooks.captureAnsi(cols, rows, includeBg);
    },
    exportMp4(options?: AutomationExportOptions): Promise<AutomationExportResult> {
      return startExport('mp4', options);
    },
    exportWebmAlpha(options?: AutomationExportOptions): Promise<AutomationExportResult> {
      return startExport('webm-alpha', options);
    },
    exportPngSequence(options?: AutomationExportOptions): Promise<AutomationExportResult> {
      return startExport('png-sequence', options);
    },
    getExportStatus(): AutomationExportStatus {
      return exportJobs.status();
    },
    readExportChunk(exportId: string, index: number): Promise<AutomationExportChunk> {
      return exportJobs.readChunk(exportId, index);
    },
    cancelExport(exportId?: string): boolean {
      if (exportId !== undefined && typeof exportId !== 'string') return false;
      return exportJobs.cancel(exportId);
    },
    releaseExport(exportId?: string): boolean {
      return exportJobs.release(exportId);
    },
    captureCellGridJson(options?: CellGridCaptureOptions): MaybePromise<string | null> {
      const request = parseCellGridCaptureOptions(options);
      // A timeline frame drives the engine like an export does; the frame on screen is a plain read.
      if (request) assertNotExporting('captureCellGridJson');
      if (!hooks.captureCellGridJson) {
        throw exportError('EXPORT_UNAVAILABLE', 'This Studio build has no cell-grid capture attached.');
      }
      const out = hooks.captureCellGridJson(request);
      if (!(out instanceof Promise)) return boundedCellGridJson(out);
      return out.then(boundedCellGridJson, (err: unknown) => {
        throw toCellCaptureError(err);
      });
    },
    setDepthMap(image: string | null): Promise<AutomationDepthStatus> {
      const guard = () => assertNotExporting('setDepthMap');
      guard();
      if (image !== null && depthDecoding) {
        throw depthError('DEPTH_BUSY', 'Another depth map is being decoded: retry when it is done.');
      }
      const png = image === null ? null : parseDepthMapInput(image);
      const apply = hooks.setDepthMap;
      if (!apply) throw depthError('DEPTH_UNAVAILABLE', 'This Studio build has no depth support attached.');
      if (!png) return Promise.resolve(apply(null, guard)).then(depthStatus);
      depthDecoding = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let expired = false;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(depthError('DEPTH_DECODE_FAILED', 'The browser did not decode the depth map in time.'));
        }, DEPTH_MAP_INPUT_LIMITS.decodeTimeoutMs);
      });
      const work = (async () =>
        apply(png, () => {
          // The caller already got the timeout error: a late decode must not change the scene.
          if (expired) throw depthError('DEPTH_DECODE_FAILED', 'Decoded after the deadline.');
          guard();
        }))();
      return Promise.race([work, deadline])
        .then(depthStatus)
        .finally(() => {
          clearTimeout(timer);
          depthDecoding = false;
        });
    },
    getDepthStatus(): AutomationDepthStatus {
      return depthStatus();
    },
  };
  // Not a property of the public object: page scripts cannot tear down the export runner.
  API_DISPOSERS.set(api, () => exportJobs.dispose());
  return api;
}

const API_DISPOSERS = new WeakMap<GlyphArtPublicApi, () => void>();

/** Cancels a running API export and frees the held result (called by the bridge uninstall). */
export function disposeGlyphArtApi(api: GlyphArtPublicApi): void {
  API_DISPOSERS.get(api)?.();
  API_DISPOSERS.delete(api);
}

const RPC_ORIGINS_STORAGE_KEY = 'glyphart.rpcAllowedOrigins';
const MAX_RPC_ORIGINS = 16;

/** Canonical `scheme://host[:port]` for an http(s) origin, or null if not a valid web origin. */
export function normalizeOrigin(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch (err) {
    logger.scope('api').debug('normalizeOrigin: not a valid URL', err);
    return null;
  }
}

let runtimeAllowedOrigins: string[] | null = null;

function readStoredOrigins(): string[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RPC_ORIGINS_STORAGE_KEY) : null;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed
          .filter((o): o is string => typeof o === 'string')
          .map(normalizeOrigin)
          .filter((o): o is string => o !== null)
          .slice(0, MAX_RPC_ORIGINS)
      : [];
  } catch (err) {
    // Corrupt stored origin list: fall back to same-origin only (the safe default).
    logger.scope('api').warn('Could not read stored postMessage origins', err);
    return [];
  }
}

/**
 * Cross-origin postMessage callers explicitly opted in (Live MCP panel -> "Allowed postMessage
 * origins", persisted in localStorage). Empty by default = same-origin only.
 */
export function getPostMessageAllowedOrigins(): string[] {
  if (runtimeAllowedOrigins === null) runtimeAllowedOrigins = readStoredOrigins();
  return runtimeAllowedOrigins;
}

/** Replaces the opt-in allowlist; invalid entries are ignored. Returns the stored list. */
export function setPostMessageAllowedOrigins(origins: readonly string[]): string[] {
  const clean = Array.from(
    new Set(origins.map(normalizeOrigin).filter((o): o is string => o !== null))
  ).slice(0, MAX_RPC_ORIGINS);
  runtimeAllowedOrigins = clean;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RPC_ORIGINS_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch (err) {
    // storage unavailable: keep in-memory only
    logger.scope('api').debug('Could not persist postMessage origins', err);
  }
  return clean;
}

/**
 * Installs `window.__GLYPHART__` (with `window.__GLYPHFORGE__` alias) and the allowlisted `postMessage` structured RPC bridge
 * (same-origin only unless origins are opted in via `setPostMessageAllowedOrigins`; replies target the sender origin).
 * Returns a clean uninstall function that detaches listeners and removes both globals.
 */
export function installGlyphArtAiApi(
  hooks: GlyphArtAutomationHooks,
  options: {
    allowedOrigins?: readonly string[];
    /** `glyphart:call` messages received before the bridge was installed (TD-051): answered right away. */
    pendingMessages?: readonly MessageEvent[];
  } = {}
): () => void {
  const api = createGlyphArtApi(hooks);

  if (typeof window === 'undefined') {
    return () => {
      // No-op in non-browser environments
    };
  }

  api.getLogs = () => getLogEntries();
  window.__GLYPHART__ = api;
  // Deprecated alias (kept for one major version, see ADR-006): warns once on first access.
  let legacyAliasWarned = false;
  Object.defineProperty(window, '__GLYPHFORGE__', {
    configurable: true,
    enumerable: false,
    get(): GlyphArtPublicApi {
      if (!legacyAliasWarned) {
        legacyAliasWarned = true;
        logger.scope('api').warn(
          'window.__GLYPHFORGE__ is deprecated and will be removed in the next major version. Use window.__GLYPHART__ instead.'
        );
      }
      return api;
    },
    set(value: GlyphArtPublicApi | undefined) {
      Object.defineProperty(window, '__GLYPHFORGE__', {
        configurable: true,
        enumerable: false,
        writable: true,
        value,
      });
    },
  });

  const extraOrigins = new Set<string>(
    (options.allowedOrigins ?? []).map(normalizeOrigin).filter((o): o is string => o !== null)
  );

  const handleMessage = (event: MessageEvent): void => {
    // Security: only same-origin senders (or explicitly opted-in origins) may drive the Studio.
    // Opaque origins ("null": sandboxed iframes, file://, data:) are never accepted.
    const origin = typeof event.origin === 'string' ? event.origin : '';
    if (!origin || origin === 'null') return;
    const selfOrigin = typeof window.location?.origin === 'string' ? window.location.origin : '';
    const isSameOrigin = selfOrigin !== '' && selfOrigin !== 'null' && origin === selfOrigin;
    if (!isSameOrigin && !extraOrigins.has(origin) && !getPostMessageAllowedOrigins().includes(origin)) return;
    if (!isRpcRequest(event.data)) return;

    const { type, id, method, args } = event.data;
    const resultType: GlyphArtRpcResponse['type'] =
      type === 'glyphart:call' ? 'glyphart:result' : 'glyphforge:result';
    const reply = (payload: GlyphArtRpcResponse): void => {
      if (isPostMessageTarget(event.source)) {
        event.source.postMessage(payload, origin);
      }
    };

    if (!ALLOWED_RPC_METHOD_SET.has(method)) {
      reply({
        type: resultType,
        id,
        ok: false,
        error: `Method "${method}" is not allowed.`,
      });
      return;
    }

    if (args !== undefined && !Array.isArray(args)) {
      reply({
        type: resultType,
        id,
        ok: false,
        error: 'RPC "args" must be an array.',
      });
      return;
    }

    try {
      const pending = dispatchRpcMethod(api, method as GlyphArtRpcMethod, args ?? []);
      if (pending instanceof Promise) {
        // Captures wait for on-demand assets (ADR-007): reply when they settle. Everything else stays synchronous.
        void pending.then(
          (result) => reply({ type: resultType, id, ok: true, result }),
          (err: unknown) => {
            logger.scope('api').warn('RPC call failed', method, err);
            reply({ type: resultType, id, ok: false, error: err instanceof Error ? err.message : String(err) });
          }
        );
      } else {
        reply({ type: resultType, id, ok: true, result: pending });
      }
    } catch (err) {
      logger.scope('api').warn('RPC call failed', method, err);
      reply({
        type: resultType,
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  window.addEventListener('message', handleMessage);
  for (const early of options.pendingMessages ?? []) handleMessage(early);

  return () => {
    window.removeEventListener('message', handleMessage);
    disposeGlyphArtApi(api);
    if (window.__GLYPHART__ === api) {
      delete window.__GLYPHART__;
    }
    const legacy = Object.getOwnPropertyDescriptor(window, '__GLYPHFORGE__');
    // Remove the alias only if it is still ours (accessor installed above) without triggering the warning.
    if (legacy && typeof legacy.get === 'function') {
      delete window.__GLYPHFORGE__;
    }
  };
}

/** @deprecated Use `GLYPHART_API_VERSION`. Kept for one major version. */
export const GLYPHFORGE_API_VERSION = GLYPHART_API_VERSION;
/** @deprecated Use `createGlyphArtApi`. */
export const createGlyphForgeApi = createGlyphArtApi;
/** @deprecated Use `installGlyphArtAiApi`. */
export const installGlyphForgeAiApi = installGlyphArtAiApi;
/** @deprecated Use `GlyphArtRpcMethod`. */
export type GlyphForgeRpcMethod = GlyphArtRpcMethod;
/** @deprecated Use `GlyphArtAutomationState`. */
export type GlyphForgeAutomationState = GlyphArtAutomationState;
/** @deprecated Use `GlyphArtGlslResult`. */
export type GlyphForgeGlslResult = GlyphArtGlslResult;
/** @deprecated Use `GlyphArtCapabilities`. */
export type GlyphForgeCapabilities = GlyphArtCapabilities;
/** @deprecated Use `GlyphArtAutomationHooks`. */
export type GlyphForgeAutomationHooks = GlyphArtAutomationHooks;
/** @deprecated Use `GlyphArtPublicApi`. */
export type GlyphForgePublicApi = GlyphArtPublicApi;
/** @deprecated Use `GlyphArtRpcRequest`. */
export type GlyphForgeRpcRequest = GlyphArtRpcRequest;
/** @deprecated Use `GlyphArtRpcResponse`. */
export type GlyphForgeRpcResponse = GlyphArtRpcResponse;
