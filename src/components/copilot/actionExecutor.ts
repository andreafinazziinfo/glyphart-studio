import {
  ALLOWED_RPC_METHODS,
  type GlyphArtPublicApi,
  type GlyphArtRpcMethod,
} from '../../utils/aiAutomationApi';
import { logger } from '../../utils/logger';
import type { AutomationExportOptions } from '../../utils/automationExport';
import type { CellGridCaptureOptions } from '../../utils/automationGridDepth';
import { parseExportFrameOptions } from '../../utils/transparentExport';
import type {
  BuiltInSculptureId,
  CompositorLayer,
  SceneObject3D,
  StudioConfig,
  TimelineKeyframe,
  WorkspaceMode,
} from '../../types/studio';

const log = logger.scope('copilot');

const ALLOWED_METHOD_SET: ReadonlySet<string> = new Set<string>(ALLOWED_RPC_METHODS);

export interface ActionResult {
  ok: boolean;
  result?: unknown;
  error?: string;
}

type ActionHandler = (api: GlyphArtPublicApi, args: unknown[]) => unknown;

/** Runs a void API call and reports `true`, like the original per-method `{ ok: true, result: true }`. */
const voidCall =
  (fn: ActionHandler): ActionHandler =>
  (api, args) => {
    fn(api, args);
    return true;
  };

const optionalString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const optionalNumber = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const optionalBoolean = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);

/** One handler per allowlisted method: coerces the untrusted args before touching the API. */
const ACTION_HANDLERS: Record<GlyphArtRpcMethod, ActionHandler> = {
  listCapabilities: (api) => api.listCapabilities(),
  getState: (api) => api.getState(),
  setConfig: voidCall((api, args) => api.setConfig((args[0] ?? {}) as Partial<StudioConfig>)),
  setWorkspace: voidCall((api, args) => api.setWorkspace(args[0] as WorkspaceMode)),
  applyTemplate: (api, args) => api.applyTemplate(String(args[0] ?? '')),
  selectSculpture: (api, args) => api.selectSculpture(String(args[0] ?? '') as BuiltInSculptureId),
  add3DObject: (api, args) => api.add3DObject((args[0] ?? {}) as Partial<SceneObject3D>),
  clear3DObjects: voidCall((api) => api.clear3DObjects()),
  extrudeSvg: (api, args) =>
    api.extrudeSvg(String(args[0] ?? 'SVG'), String(args[1] ?? ''), optionalString(args[2])),
  setGlslShader: (api, args) => api.setGlslShader(String(args[0] ?? ''), optionalBoolean(args[1])),
  setLayers: voidCall((api, args) =>
    api.setLayers((Array.isArray(args[0]) ? args[0] : []) as CompositorLayer[])
  ),
  setKeyframes: voidCall((api, args) =>
    api.setKeyframes((Array.isArray(args[0]) ? args[0] : []) as TimelineKeyframe[], optionalNumber(args[1]))
  ),
  loadGlyphProject: (api, args) => api.loadGlyphProject(String(args[0] ?? '')),
  exportGlyphProject: (api) => api.exportGlyphProject(),
  capturePng: (api, args) =>
    args[0] === undefined ? api.capturePng() : api.capturePng(parseExportFrameOptions(args[0])),
  captureSvg: (api, args) =>
    args[0] === undefined ? api.captureSvg() : api.captureSvg(parseExportFrameOptions(args[0])),
  captureTxt: (api) => api.captureTxt(),
  captureAnsi: (api, args) =>
    api.captureAnsi(optionalNumber(args[0]), optionalNumber(args[1]), optionalBoolean(args[2])),
  // API 5.7.0 exports: options and ids are validated by the export runner (aiAutomationApi).
  exportMp4: (api, args) => api.exportMp4(args[0] as AutomationExportOptions | undefined),
  exportWebmAlpha: (api, args) => api.exportWebmAlpha(args[0] as AutomationExportOptions | undefined),
  exportPngSequence: (api, args) => api.exportPngSequence(args[0] as AutomationExportOptions | undefined),
  getExportStatus: (api) => api.getExportStatus(),
  readExportChunk: (api, args) => api.readExportChunk(args[0] as string, args[1] as number),
  cancelExport: (api, args) =>
    args[0] === undefined ? api.cancelExport() : typeof args[0] === 'string' ? api.cancelExport(args[0]) : false,
  releaseExport: (api, args) => api.releaseExport(optionalString(args[0])),
  // API 5.8.0: arguments are validated by the API itself (automationGridDepth).
  captureCellGridJson: (api, args) => api.captureCellGridJson(args[0] as CellGridCaptureOptions | undefined),
  setDepthMap: (api, args) => api.setDepthMap(args[0] as string | null),
  getDepthStatus: (api) => api.getDepthStatus(),
};

/**
 * Safely dispatches an allowlisted RPC call against `window.__GLYPHART__`.
 */
export function executeAllowlistedAction(
  api: GlyphArtPublicApi,
  method: string,
  args: unknown[]
): ActionResult {
  if (!ALLOWED_METHOD_SET.has(method)) {
    return { ok: false, error: `Method "${method}" is not allowed.` };
  }
  if (!Array.isArray(args)) {
    return { ok: false, error: 'Action args must be an array.' };
  }

  try {
    return { ok: true, result: ACTION_HANDLERS[method as GlyphArtRpcMethod](api, args) };
  } catch (err) {
    log.warn('Copilot/relay API call failed', method, err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as { then?: unknown } | null | undefined)?.then === 'function';

/** True when the API method returned a Promise (exports, captures, `setDepthMap`): its outcome is not known yet. */
export const isPendingOutcome = (outcome: ActionResult): boolean => outcome.ok && isThenable(outcome.result);

/** Waits for the Promise of a pending outcome: a rejection becomes `{ ok: false, error }`. */
export async function settleOutcome(outcome: ActionResult, method: string): Promise<ActionResult> {
  if (!isPendingOutcome(outcome)) return outcome;
  try {
    return { ok: true, result: await outcome.result };
  } catch (err) {
    log.warn('Copilot API call rejected', method, err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Like `executeAllowlistedAction`, but waits for a Promise result and reports its real outcome (a rejection
 * is a failed result, never an "OK" log plus an unhandled rejection). It always yields at least once: loops
 * that must keep synchronous actions in one tick (one undo step, one render batch) call
 * `executeAllowlistedAction` and `settleOutcome` themselves and `await` only a pending outcome.
 */
export async function runAllowlistedAction(
  api: GlyphArtPublicApi,
  method: string,
  args: unknown[]
): Promise<ActionResult> {
  return settleOutcome(executeAllowlistedAction(api, method, args), method);
}
