/**
 * Characterization of the postMessage RPC argument validation (dispatchRpcMethod), recorded on the
 * unrefactored code (Piano v9 M5). The snapshot must never be updated by a refactor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_RPC_METHODS,
  installGlyphArtAiApi,
  type GlyphArtAutomationHooks,
  type GlyphArtRpcResponse,
} from '../utils/aiAutomationApi';

type Listener = (event: MessageEvent) => void;

const ARG_MATRIX: Record<string, unknown[][]> = {
  listCapabilities: [[]],
  getState: [[]],
  setConfig: [[], [null], ['x'], [[1]], [{}], [{ bloom: 0.5 }], [{ __proto__: { polluted: true } }]],
  setWorkspace: [[], [1], ['nope'], ['studio'], ['constructor'], [null]],
  applyTemplate: [[], [5], ['unknown_tpl'], ['scifi_saturn_rings'], ['saas_plety_flagship']],
  selectSculpture: [[], [5], ['unknown'], ['torus']],
  add3DObject: [[], [undefined], [null], ['s'], [[]], [{ type: 'cube' }]],
  clear3DObjects: [[]],
  extrudeSvg: [
    [],
    ['n'],
    [1, '<svg/>'],
    ['n', 5],
    ['n', 'no svg'],
    ['  ', '<svg></svg>'],
    ['n', '<svg></svg>', 7],
    ['n', '<svg></svg>', '#fff'],
  ],
  setGlslShader: [[], [5], ['   '], ['void main(){}'], ['void main(){}', true], ['void main(){}', 'yes']],
  setLayers: [[], ['x'], [{}], [[]], [[{ id: 'a' }]]],
  setKeyframes: [[], ['x'], [[]], [[{ t: 0 }], 5], [[{ t: 0 }], '5'], [[{ t: 0 }], -1], [[{ t: 0 }], NaN]],
  loadGlyphProject: [[], [1], [''], ['{}']],
  exportGlyphProject: [[]],
  capturePng: [[], [null], ['x'], [{}], [{ transparent: false }], [{ transparent: true }], [{ transparent: 'true' }]],
  captureSvg: [[], [null], [{}], [{ transparent: true }]],
  captureTxt: [[]],
  captureAnsi: [[], [80], [80, 24], [80, 24, true], ['80', '24', 'true'], [80, 24, 1]],
  // API 5.7.0 (Piano v9 N4), added after M5: every row here answers synchronously (validation errors,
  // or [EXPORT_UNAVAILABLE] because these hooks have no renderExport). Successful renders: ai_and_mcp.
  exportMp4: [[], ['x'], [[1]], [{ durationSec: 999 }], [{ fps: 0.5 }], [{ durationSec: 20, fps: 60 }], [{ transparent: true }]],
  exportWebmAlpha: [[], [{ durationSec: '2' }], [{ fps: 61 }], [{ transparent: false }]],
  exportPngSequence: [[], [null], [{ durationSec: 0.1 }], [{ transparent: true }]],
  getExportStatus: [[]],
  readExportChunk: [[], [5, 0], ['exp_x', 0], ['exp_x', -1]],
  cancelExport: [[]],
  releaseExport: [[], ['exp_x'], [5]],
  // API 5.8.0 (ADR-030): synchronous answers only (these hooks have no grid / depth support). See api_grid_depth.
  captureCellGridJson: [[], [null], [{ frame: -1 }], [{ frame: 1, cols: 9 }], [{ fps: 24 }], [{ frame: 1 }]],
  setDepthMap: [[], [null], [5], ['https://evil.test/a.png']],
  getDepthStatus: [[]],
};

describe('postMessage RPC argument validation (characterization)', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const listeners = new Set<Listener>();

  beforeEach(() => {
    listeners.clear();
    (globalThis as { window?: unknown }).window = {
      location: { origin: 'https://studio.test' },
      addEventListener: (t: string, l: Listener) => void (t === 'message' && listeners.add(l)),
      removeEventListener: (t: string, l: Listener) => void (t === 'message' && listeners.delete(l)),
    };
  });
  afterEach(() => {
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = originalWindow;
  });

  function makeHooks() {
    const calls: Array<[string, unknown[]]> = [];
    const rec =
      <T>(name: string, ret: T) =>
      (...a: unknown[]): T => {
        calls.push([name, a]);
        return ret;
      };
    const hooks = {
      getState: rec('getState', { workspace: 'studio' }),
      setConfig: rec('setConfig', undefined),
      setWorkspace: rec('setWorkspace', undefined),
      applyTemplate: rec('applyTemplate', true),
      selectSculpture: rec('selectSculpture', true),
      add3DObject: rec('add3DObject', { id: 'o1' }),
      setSceneObjects: rec('setSceneObjects', undefined),
      extrudeSvg: rec('extrudeSvg', true),
      setGlslShader: rec('setGlslShader', { ok: true }),
      setLayers: rec('setLayers', undefined),
      setKeyframes: rec('setKeyframes', undefined),
      loadGlyphProject: rec('loadGlyphProject', { ok: true }),
      exportGlyphProject: rec('exportGlyphProject', { version: 1 }),
      capturePng: rec('capturePng', 'png'),
      captureSvg: rec('captureSvg', 'svg'),
      captureTxt: rec('captureTxt', 'txt'),
      captureAnsi: rec('captureAnsi', 'ansi'),
    } as unknown as GlyphArtAutomationHooks;
    return { hooks, calls };
  }

  function send(method: string, args: unknown[]): GlyphArtRpcResponse {
    const replies: GlyphArtRpcResponse[] = [];
    const source = { postMessage: (m: unknown) => void replies.push(m as GlyphArtRpcResponse) };
    const evt = {
      data: { type: 'glyphart:call', id: 'r', method, args },
      source,
      origin: 'https://studio.test',
    } as unknown as MessageEvent;
    for (const l of listeners) l(evt);
    expect(replies).toHaveLength(1);
    return replies[0];
  }

  it('covers every allowlisted method in the matrix', () => {
    expect(Object.keys(ARG_MATRIX).sort()).toEqual([...ALLOWED_RPC_METHODS].sort());
  });

  it('records reply and hook calls for every method x argument shape', () => {
    const out: Record<string, unknown> = {};
    for (const method of ALLOWED_RPC_METHODS) {
      const rows: unknown[] = [];
      for (const args of ARG_MATRIX[method]) {
        const { hooks, calls } = makeHooks();
        const uninstall = installGlyphArtAiApi(hooks);
        const reply = send(method, args);
        uninstall();
        const result =
          method === 'listCapabilities' && reply.ok
            ? { templates: (reply.result as { templates: unknown[] }).templates.length }
            : reply.result;
        rows.push({ args, ok: reply.ok, result, error: reply.error, calls });
      }
      out[method] = rows;
    }
    expect(out).toMatchSnapshot();
  });

  it('replies to capture calls that return promises', async () => {
    const { hooks } = makeHooks();
    hooks.capturePng = vi.fn(() => Promise.resolve('later'));
    const uninstall = installGlyphArtAiApi(hooks);
    const replies: GlyphArtRpcResponse[] = [];
    const source = { postMessage: (m: unknown) => void replies.push(m as GlyphArtRpcResponse) };
    for (const l of listeners)
      l({
        data: { type: 'glyphart:call', id: 'p', method: 'capturePng', args: [] },
        source,
        origin: 'https://studio.test',
      } as unknown as MessageEvent);
    await Promise.resolve();
    await Promise.resolve();
    expect(replies).toEqual([{ type: 'glyphart:result', id: 'p', ok: true, result: 'later' }]);
    uninstall();
  });
});
