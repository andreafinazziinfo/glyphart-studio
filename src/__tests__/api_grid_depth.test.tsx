// @vitest-environment jsdom
/**
 * API 5.8.0 (ADR-030): `captureCellGridJson`, `setDepthMap`, `getDepthStatus`. Input validation (every
 * caller is untrusted), export lock, decode races, and the Studio side behind the hooks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ihdrBody, pngBytes, type PngSpec } from './helpers/pngBytes';
import { createFakeEngine, createTestRuntime } from './helpers/studioRuntime';

import { API_DEPTH_MAP_LABEL, applyApiDepthMap } from '../app/automationDepth';
import { useExportActions } from '../app/useExportActions';
import { useAutomationHooks } from '../app/useStudioAutomation';
import { executeAllowlistedAction } from '../components/copilot/actionExecutor';
import { createGlyphArtApi, type GlyphArtAutomationHooks } from '../utils/aiAutomationApi';
import { bytesToBase64 } from '../utils/automationExport';
import {
  boundedCellGridJson,
  CELL_CAPTURE_LIMITS,
  DEPTH_MAP_INPUT_LIMITS,
  parseCellGridCaptureOptions,
  parseDepthMapInput,
} from '../utils/automationGridDepth';

const b64 = (spec?: PngSpec) => bytesToBase64(pngBytes(spec));
/** Stands in for `createImageBitmap` (absent in jsdom). */
const decode = vi.fn();
const bitmap = (width = 48, height = 27) => ({ width, height, close: vi.fn() });
const GRID = '{"format":"glyphart-cell-grid"}';

beforeEach(() => {
  decode.mockReset();
  decode.mockImplementation(async () => bitmap());
  vi.stubGlobal('createImageBitmap', decode);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('parseCellGridCaptureOptions', () => {
  it('no argument or an empty object is the current frame; a frame gets the default fps and the time budget', () => {
    expect(parseCellGridCaptureOptions(undefined)).toBeNull();
    expect(parseCellGridCaptureOptions({})).toBeNull();
    expect(parseCellGridCaptureOptions({ frame: 0 })).toEqual({ frame: 0, fps: 24, timeoutMs: 25_000 });
    expect(parseCellGridCaptureOptions({ frame: 599, fps: 30 })).toMatchObject({ frame: 599, fps: 30 });
  });

  it.each([
    [null], [[]], ['0'], [3],
    [{ frame: -1 }], [{ frame: 1.5 }], [{ frame: '1' }], [{ frame: NaN }], [{ frame: Infinity }], [{ frame: 600, fps: 60 }], [{ frame: null }],
    [{ frame: 1, fps: 0 }], [{ frame: 1, fps: 61 }], [{ frame: 1, fps: 23.9 }], [{ frame: 20, fps: 1 }], [{ frame: 480 }],
    [{ fps: 24 }], [{ frame: 1, cols: 9999 }], [JSON.parse('{"__proto__":{"frame":1}}')],
  ])('refuses %j', (raw) => {
    expect(() => parseCellGridCaptureOptions(raw)).toThrow(/^\[EXPORT_INVALID_OPTIONS\]/);
  });

  it('bounds the result: empty is null, over the cap is an error', () => {
    expect(boundedCellGridJson('')).toBeNull();
    expect(boundedCellGridJson(GRID)).toBe(GRID);
    expect(() => boundedCellGridJson('x'.repeat(CELL_CAPTURE_LIMITS.maxChars + 1))).toThrow(/^\[EXPORT_TOO_LARGE\]/);
  });
});

describe('parseDepthMapInput', () => {
  it('accepts a data URL or bare base64 and returns the bytes with the declared size', () => {
    const bytes = pngBytes({ width: 300, height: 200 });
    for (const raw of [bytesToBase64(bytes), `data:image/png;base64,${bytesToBase64(bytes)}`]) {
      const out = parseDepthMapInput(raw);
      expect([out.width, out.height]).toEqual([300, 200]);
      expect(Array.from(out.bytes)).toEqual(Array.from(bytes));
    }
    for (const [colorType, bitDepth] of [[0, 16], [2, 8], [3, 4], [4, 8], [6, 16]]) {
      const extra: PngSpec['extra'] = colorType === 3 ? [['PLTE', new Uint8Array(48)]] : [];
      expect(parseDepthMapInput(b64({ colorType, bitDepth, extra })).width).toBe(48);
    }
  });

  it.each([
    ['undefined', undefined], ['number', 5], ['object', {}], ['array', ['iVBORw0KGgo=']], ['empty', ''], ['prefix only', 'data:image/png;base64,'],
    ['http URL', 'https://evil.test/depth.png'], ['blob URL', 'blob:https://studio.test/1'], ['file URL', 'file:///etc/passwd'],
    ['SVG', `data:image/svg+xml;base64,${btoa('<svg onload="alert(1)"/>')}`], ['jpeg mime', `data:image/jpeg;base64,${b64()}`],
    ['data URL parameters', `data:image/png;x=1;base64,${b64()}`], ['whitespace', ` ${b64()}`], ['newline', `${b64()}\n`],
    ['bad charset', 'iVBOR*0KGgo='], ['base64url', 'iVBOR_-KGgoA'], ['bad length', 'iVBOR'],
    ['not a PNG', btoa('GIF89a-not-a-png')], ['no IHDR', b64({ skip: ['IHDR'] })], ['no IDAT', b64({ skip: ['IDAT'] })],
    ['no IEND', b64({ skip: ['IEND'] })], ['trailing payload', b64({ trailing: 40 })], ['animated', b64({ extra: ['acTL'] })],
    ['bad depth / colour type', b64({ colorType: 2, bitDepth: 4 })], ['unknown colour type', b64({ colorType: 5 })],
    ['zero width', b64({ width: 0 })],
  ])('refuses %s as [DEPTH_INVALID_IMAGE]', (_name, raw) => {
    expect(() => parseDepthMapInput(raw)).toThrow(/^\[DEPTH_INVALID_IMAGE\]/);
  });

  it('N2: exactly one IHDR, and first: a second one cannot smuggle another size', () => {
    const bomb = ihdrBody(30_000, 30_000);
    for (const spec of [{ extra: [['IHDR', bomb]] }, { afterData: [['IHDR', bomb]] }, { extra: [['IHDR', ihdrBody(48, 27)]] }] as PngSpec[]) {
      expect(() => parseDepthMapInput(b64(spec))).toThrow(/^\[DEPTH_INVALID_IMAGE\].*IHDR/);
    }
    // Image data, or an ancillary chunk, before the header.
    expect(() => parseDepthMapInput(b64({ skip: ['IHDR'], extra: ['IDAT', ['IHDR', ihdrBody(48, 27)]] }))).toThrow(/missing header/);
    expect(() => parseDepthMapInput(b64({ skip: ['IHDR'], extra: ['gAMA', ['IHDR', ihdrBody(48, 27)]] }))).toThrow(/missing header/);
    expect(() => parseDepthMapInput(b64({ afterData: ['tEXt', 'IDAT'] }))).toThrow(/split image data/);
    expect(() => parseDepthMapInput(b64({ afterData: ['PLTE'] }))).toThrow(/misplaced palette/);
    const palette: [string, Uint8Array] = ['PLTE', new Uint8Array(3)];
    expect(() => parseDepthMapInput(b64({ extra: [palette, palette] }))).toThrow(/misplaced palette/);
  });

  it('N3: only allowlisted chunks: compressed, animated, rotating or unknown ones are refused', () => {
    // What a bomb looks like: a name, a NUL, method 0, then a deflate stream that inflates ~1000x.
    const profile = new Uint8Array(300_000);
    profile.set([0x70, 0, 0, 0x78, 0x9c]);
    for (const type of ['iCCP', 'zTXt', 'iTXt']) {
      expect(() => parseDepthMapInput(b64({ extra: [[type, profile]] })), type).toThrow(new RegExp(`^\\[DEPTH_INVALID_IMAGE\\].*${type}`));
      expect(() => parseDepthMapInput(b64({ afterData: [type] })), type).toThrow(/not accepted/);
    }
    for (const type of ['acTL', 'fcTL', 'fdAT', 'eXIf', 'sPLT', 'hIST', 'cICP', 'prVt', 'idat']) {
      expect(() => parseDepthMapInput(b64({ extra: [type] })), type).toThrow(/not accepted/);
    }
    // A type that is not four letters is not echoed back.
    expect(() => parseDepthMapInput(b64({ extra: ['<b>\u0000'] }))).toThrow(/: chunk not accepted/);
  });

  it('N3: harmless metadata passes within its own length and 4 KiB in total', () => {
    const harmless: PngSpec = {
      extra: ['gAMA', ['cHRM', new Uint8Array(32)], ['sRGB', new Uint8Array(1)], 'sBIT', ['pHYs', new Uint8Array(9)], ['PLTE', new Uint8Array(768)], ['tRNS', new Uint8Array(256)], 'bKGD'],
      afterData: ['tEXt', ['tIME', new Uint8Array(7)]],
    };
    expect(parseDepthMapInput(b64(harmless)).width).toBe(48);
    expect(parseDepthMapInput(b64({ extra: [['tEXt', new Uint8Array(4096)]] })).width).toBe(48);
    expect(() => parseDepthMapInput(b64({ extra: [['tEXt', new Uint8Array(4096)], 'tEXt'] }))).toThrow(/too much metadata/);
    expect(() => parseDepthMapInput(b64({ extra: [['tEXt', new Uint8Array(4097)]] }))).toThrow(/oversized tEXt/);
    expect(() => parseDepthMapInput(b64({ extra: [['gAMA', new Uint8Array(5)]] }))).toThrow(/oversized gAMA/);
  });

  it('TD-073 (7): the second IHDR gets its own message, not the colour-profile one', () => {
    for (const spec of [{ extra: [['IHDR', ihdrBody(48, 27)]] }, { afterData: [['IHDR', ihdrBody(48, 27)]] }] as PngSpec[]) {
      expect(() => parseDepthMapInput(b64(spec))).toThrow(/more than one IHDR header/);
      expect(() => parseDepthMapInput(b64(spec))).not.toThrow(/colour profile/);
    }
    expect(() => parseDepthMapInput(b64({ extra: ['iCCP'] }))).toThrow(/colour profile/);
  });

  it('TD-073 (7): the 12 bytes of header and CRC count, and so does the number of chunks', () => {
    // 4096 bytes of payload fit exactly once; every extra chunk costs its 12 bytes even when empty.
    expect(parseDepthMapInput(b64({ extra: [['tEXt', new Uint8Array(4096)]] })).width).toBe(48);
    const empties = (n: number) => Array.from({ length: n }, () => ['tEXt', new Uint8Array(0)] as [string, Uint8Array]);
    expect(parseDepthMapInput(b64({ extra: empties(342) })).width).toBe(48); // 342 * 12 = 4104 <= 4108
    expect(() => parseDepthMapInput(b64({ extra: empties(343) }))).toThrow(/too much metadata/);
    expect(() => parseDepthMapInput(b64({ extra: [['tEXt', new Uint8Array(4090)], ...empties(1)] }))).toThrow(/too much metadata/);
    // Empty IDAT chunks are not metadata: they hit the chunk-count cap instead (58,000 of them fit the byte cap).
    const base = pngBytes({ dataBytes: 0 });
    const [head, idat, iend] = [base.subarray(0, 33), base.subarray(33, 45), base.subarray(45)]; // signature + IHDR | empty IDAT | IEND
    const withIdats = (n: number) => {
      const out = new Uint8Array(head.length + idat.length * n + iend.length);
      out.set(head);
      for (let i = 0; i < n; i++) out.set(idat, head.length + i * idat.length);
      out.set(iend, head.length + idat.length * n);
      return bytesToBase64(out);
    };
    expect(parseDepthMapInput(withIdats(1000)).width).toBe(48);
    const flood = withIdats(1100);
    expect(() => parseDepthMapInput(flood)).toThrow(/too many chunks/);
  });

  it('TD-073 (7): a duplicate or misplaced tRNS is refused', () => {
    const trns = (n = 1): [string, Uint8Array] => ['tRNS', new Uint8Array(n)];
    expect(parseDepthMapInput(b64({ extra: [trns()] })).width).toBe(48);
    expect(() => parseDepthMapInput(b64({ extra: [trns(), trns()] }))).toThrow(/misplaced transparency/);
    expect(() => parseDepthMapInput(b64({ afterData: [trns()] }))).toThrow(/misplaced transparency/);
  });

  it('TD-073 (7): the palette length must be a multiple of 3 and indexed colour needs a palette', () => {
    for (const length of [1, 4, 767, 0]) {
      expect(() => parseDepthMapInput(b64({ colorType: 3, bitDepth: 8, extra: [['PLTE', new Uint8Array(length)]] })), String(length)).toThrow(
        /palette length is not a multiple of 3/
      );
    }
    expect(parseDepthMapInput(b64({ colorType: 3, bitDepth: 8, extra: [['PLTE', new Uint8Array(768)]] })).width).toBe(48);
    expect(() => parseDepthMapInput(b64({ colorType: 3, bitDepth: 8 }))).toThrow(/indexed colour without palette/);
    expect(() => parseDepthMapInput(b64({ colorType: 3, bitDepth: 8, afterData: [['PLTE', new Uint8Array(3)]] }))).toThrow(
      /indexed colour without palette/
    );
    // Other colour types do not need one.
    expect(parseDepthMapInput(b64({ colorType: 2 })).width).toBe(48);
  });

  it('refuses a chunk length that points past the end', () => {
    const bytes = pngBytes();
    new DataView(bytes.buffer).setUint32(8 + 25, 0xffffffff); // IDAT length
    expect(() => parseDepthMapInput(bytesToBase64(bytes))).toThrow(/truncated chunk/);
  });

  it('enforces the byte cap at the exact boundary and the pixel cap from the header (no decoding)', () => {
    const overhead = pngBytes({ dataBytes: 0 }).length;
    const max = DEPTH_MAP_INPUT_LIMITS.maxBytes;
    expect(parseDepthMapInput(b64({ dataBytes: max - overhead })).bytes).toHaveLength(max);
    expect(() => parseDepthMapInput(b64({ dataBytes: max - overhead + 1 }))).toThrow(/^\[DEPTH_TOO_LARGE\]/);
    expect(() => parseDepthMapInput('A'.repeat(20_000_000))).toThrow(/^\[DEPTH_TOO_LARGE\]/);
    expect(parseDepthMapInput(b64({ width: 2048, height: 2048 })).width).toBe(2048);
    expect(() => parseDepthMapInput(b64({ width: 2049, height: 1 }))).toThrow(/^\[DEPTH_TOO_LARGE\]/);
    expect(() => parseDepthMapInput(b64({ width: 1, height: 0xffffffff }))).toThrow(/^\[DEPTH_TOO_LARGE\]/);
  });
});

/** The real Studio hooks over real stores and a fake engine. */
function setup(engineOverrides: Record<string, unknown> = {}) {
  const engine = createFakeEngine({ captureCellGridJson: vi.fn(() => GRID), ...engineOverrides });
  const runtime = createTestRuntime(engine);
  const { result } = renderHook(() => {
    const exports = useExportActions(runtime);
    const hooks = useAutomationHooks(runtime, {
      shader: { setGlslShader: vi.fn() },
      project: { applyTemplate: vi.fn(), loadGlyphRaw: vi.fn(() => null), buildCurrentGlyphProject: vi.fn() },
      assets: { onSelectSculpture: vi.fn(), onAddSvg3D: vi.fn() },
      exports,
    } as unknown as Parameters<typeof useAutomationHooks>[1]);
    return { hooks, exports };
  });
  const api = createGlyphArtApi(result.current.hooks);
  const { depth } = runtime.stores;
  const loadImage = (w = 96, h = 54) => act(() => depth.actions.sourceLoaded({ name: 'photo' }, w, h));
  return { engine, runtime, api, depth, loadImage, exports: result.current.exports };
}

describe('captureCellGridJson', () => {
  it('returns the frame on screen without touching the loop or the simulation', async () => {
    const { api, engine } = setup();
    expect(await api.captureCellGridJson()).toBe(GRID);
    expect(engine.whenAssetsReady).toHaveBeenCalled();
    expect(engine.stop).not.toHaveBeenCalled();
    expect(engine.renderDeterministicFrame).not.toHaveBeenCalled();
  });

  it('frame N renders N+1 baked steps at that fps inside an export session, captures, then restores the live state', async () => {
    const { api, engine, runtime } = setup();
    expect(await api.captureCellGridJson({ frame: 4, fps: 10 })).toBe(GRID);
    expect(engine.renderDeterministicFrame.mock.calls.map((c) => (c as unknown[])[0])).toEqual([0.1, 0.1, 0.1, 0.1, 0.1]);
    const order = (fn: { mock: { invocationCallOrder: number[] } }) => fn.mock.invocationCallOrder.at(-1)!;
    const capture = engine as unknown as { captureCellGridJson: ReturnType<typeof vi.fn> };
    expect(order(engine.stop)).toBeLessThan(order(capture.captureCellGridJson));
    expect(order(capture.captureCellGridJson)).toBeGreaterThan(order(engine.renderDeterministicFrame));
    // TD-071 / ADR-029: the session opens before frame 0 and closes, once, only after the capture.
    expect(engine.beginExportSession).toHaveBeenCalledTimes(1);
    expect(order(engine.beginExportSession)).toBeLessThan(engine.renderDeterministicFrame.mock.invocationCallOrder[0]);
    expect(engine.endExportSession).toHaveBeenCalledTimes(1);
    expect(order(engine.endExportSession)).toBeGreaterThan(order(capture.captureCellGridJson));
    expect(order(engine.start)).toBeGreaterThan(order(engine.endExportSession));
    expect(engine.updateConfig).toHaveBeenLastCalledWith(runtime.latestConfig());
    expect(engine.start).toHaveBeenCalledTimes(1);
    expect(api.getExportStatus().busy).toBe(false);
  });

  it('holds the export lock while it renders: mutations, exports and a second frame get [EXPORT_BUSY]', async () => {
    let release = () => {};
    const { api, engine } = setup({ whenAssetsReady: vi.fn(() => new Promise<void>((r) => (release = r))) });
    const pending = api.captureCellGridJson({ frame: 0 });
    expect(api.getExportStatus().busy).toBe(true);
    expect(() => api.setConfig({ bloom: 1 })).toThrow(/^\[EXPORT_BUSY\]/);
    expect(() => api.exportPngSequence()).toThrow(/^\[EXPORT_BUSY\]/);
    expect(() => api.captureCellGridJson({ frame: 1 })).toThrow(/^\[EXPORT_BUSY\]/);
    expect(() => api.setDepthMap(null)).toThrow(/^\[EXPORT_BUSY\]/);
    release();
    expect(await pending).toBe(GRID);
    expect(engine.start).toHaveBeenCalledTimes(1);
    expect(() => api.setConfig({ bloom: 1 })).not.toThrow();
  });

  it('a render past its budget stops with [EXPORT_TIMEOUT], restores the engine and frees the lock', async () => {
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    try {
      const { api, engine } = setup({ renderDeterministicFrame: vi.fn(() => (clock += 9_000)) });
      await expect(api.captureCellGridJson({ frame: 100 })).rejects.toThrow(/^\[EXPORT_TIMEOUT\]/);
      expect(engine.renderDeterministicFrame).toHaveBeenCalledTimes(3);
      expect(engine.start).toHaveBeenCalledTimes(1);
      expect(engine.beginExportSession).toHaveBeenCalledTimes(1);
      expect(engine.endExportSession).toHaveBeenCalledTimes(1);
      expect(api.getExportStatus().busy).toBe(false);
    } finally {
      now.mockRestore();
    }
  });

  it('invalid options never reach the engine, also through the Copilot / relay executor', () => {
    const { api, engine } = setup();
    expect(() => api.captureCellGridJson({ frame: 1e9 })).toThrow(/^\[EXPORT_INVALID_OPTIONS\]/);
    expect(executeAllowlistedAction(api, 'captureCellGridJson', [{ frame: 1, fps: 1e9 }])).toMatchObject({ ok: false });
    expect(engine.stop).not.toHaveBeenCalled();
  });

  it('maps the pipeline lock error and passes other errors through; no engine gives null', async () => {
    const base = {} as GlyphArtAutomationHooks;
    const busy = Object.assign(new Error('localized'), { name: 'ExportBusyError' });
    const failing = (err: unknown) => createGlyphArtApi({ ...base, captureCellGridJson: () => Promise.reject(err) });
    await expect(failing(busy).captureCellGridJson()).rejects.toThrow(/^\[EXPORT_BUSY\]/);
    await expect(failing(new Error('3D context lost')).captureCellGridJson()).rejects.toThrow('3D context lost');
    await expect(failing('boom').captureCellGridJson()).rejects.toThrow('boom');
    expect(() => createGlyphArtApi(base).captureCellGridJson()).toThrow(/^\[EXPORT_UNAVAILABLE\]/);
    const { api, runtime } = setup();
    runtime.engineRef.current = null;
    expect(await api.captureCellGridJson()).toBeNull();
    expect(await api.captureCellGridJson({ frame: 2 })).toBeNull();
  });
});

describe('setDepthMap / getDepthStatus', () => {
  it('reports settings, image size and limits, never the file name of the user map', () => {
    const { api, depth, loadImage, runtime } = setup();
    expect(api.getDepthStatus()).toMatchObject({
      hasSource: false, source: null, kind: 'none', active: false, depthParallax: 0, depthMotion: 'sway', depthInvert: false,
      limits: { maxBytes: 716_800, maxSide: 2048, mimeType: 'image/png', aspectTolerance: 0.03 },
    });
    loadImage();
    act(() => runtime.updateConfig({ scene: 'media_upload', depthParallax: 0.5, depthMotion: 'pointer', depthInvert: true }));
    act(() => void depth.actions.mapLoaded({}, 96, 54, 'private-name.png'));
    const status = api.getDepthStatus();
    expect(status).toMatchObject({ hasSource: true, source: { width: 96, height: 54 }, kind: 'map', active: true, depthParallax: 0.5, depthMotion: 'pointer', depthInvert: true });
    expect(JSON.stringify(status)).not.toContain('private-name');
  });

  it('applies a map from an in-memory PNG file, labels it in the panel, and clears it with null', async () => {
    const { api, depth, loadImage } = setup();
    loadImage();
    const status = await api.setDepthMap(`data:image/png;base64,${b64()}`);
    expect(status).toMatchObject({ kind: 'map' });
    const file = decode.mock.calls[0][0] as Blob;
    expect([file.type, file.size]).toEqual(['image/png', pngBytes().length]);
    expect(depth.store.getState()).toMatchObject({ kind: 'map', mapLabel: API_DEPTH_MAP_LABEL, notice: null });
    expect(await api.setDepthMap(null)).toMatchObject({ kind: 'heuristic' });
    expect(await api.setDepthMap(null)).toMatchObject({ kind: 'heuristic' }); // idempotent
  });

  it('a missing argument is an error, not a clear', async () => {
    const { api, depth, loadImage } = setup();
    loadImage();
    await api.setDepthMap(b64());
    expect(() => api.setDepthMap(undefined as unknown as null)).toThrow(/^\[DEPTH_INVALID_IMAGE\]/);
    expect(executeAllowlistedAction(api, 'setDepthMap', [])).toMatchObject({ ok: false });
    expect(depth.session.kind()).toBe('map');
  });

  it('refuses without an image or with another aspect before decoding, leaving no notice in the UI', async () => {
    const { api, depth, loadImage } = setup();
    await expect(api.setDepthMap(b64())).rejects.toThrow(/^\[DEPTH_NO_SOURCE\]/);
    loadImage();
    await expect(api.setDepthMap(b64({ width: 27, height: 48 }))).rejects.toThrow(/^\[DEPTH_ASPECT_MISMATCH\]/);
    expect(decode).not.toHaveBeenCalled();
    expect(depth.store.getState()).toMatchObject({ kind: 'heuristic', notice: null });
  });

  it('refuses an image the browser cannot decode or whose real size differs from the header', async () => {
    const { api, depth, loadImage } = setup();
    loadImage();
    decode.mockRejectedValueOnce(new Error('The source image could not be decoded.'));
    await expect(api.setDepthMap(b64())).rejects.toThrow(/^\[DEPTH_DECODE_FAILED\]/);
    const huge = bitmap(9600, 5400);
    decode.mockResolvedValueOnce(huge);
    await expect(api.setDepthMap(b64())).rejects.toThrow(/^\[DEPTH_DECODE_FAILED\]/);
    expect(huge.close).toHaveBeenCalledTimes(1);
    // The pixel cap also holds on the decoded bitmap, for a map that skipped the parser.
    const big = bitmap(4096, 2304);
    decode.mockResolvedValueOnce(big);
    await expect(applyApiDepthMap(depth, { bytes: new Uint8Array(1), width: 4096, height: 2304 }, () => {})).rejects.toThrow(/^\[DEPTH_TOO_LARGE\]/);
    expect(big.close).toHaveBeenCalledTimes(1);
    expect(depth.session.kind()).toBe('heuristic');
  });

  it('N7: the bitmap is closed when the map is cleared, replaced, or its image goes away', async () => {
    const { api, depth, loadImage } = setup();
    loadImage();
    const maps = [bitmap(), bitmap(), bitmap(), bitmap()];
    for (const m of maps) decode.mockResolvedValueOnce(m);
    const closed = () => maps.map((m) => m.close.mock.calls.length);
    await api.setDepthMap(b64());
    expect(closed()).toEqual([0, 0, 0, 0]);
    await api.setDepthMap(b64()); // replaced
    expect(closed()).toEqual([1, 0, 0, 0]);
    await api.setDepthMap(null); // cleared
    expect(closed()).toEqual([1, 1, 0, 0]);
    await api.setDepthMap(b64());
    loadImage(); // another picture
    expect(closed()).toEqual([1, 1, 1, 0]);
    await api.setDepthMap(b64());
    act(() => depth.actions.sourceCleared());
    expect(closed()).toEqual([1, 1, 1, 1]);
  });

  /** A decode the test finishes by hand. */
  function heldDecode() {
    let finish = () => {};
    decode.mockImplementationOnce(() => new Promise((r) => (finish = () => r(bitmap()))));
    return () => finish();
  }

  it('one decode at a time; the slot is free again afterwards', async () => {
    const { api, loadImage } = setup();
    loadImage();
    const finish = heldDecode();
    const first = api.setDepthMap(b64());
    await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    expect(() => api.setDepthMap(b64())).toThrow(/^\[DEPTH_BUSY\]/);
    finish();
    await first;
    expect(await api.setDepthMap(b64())).toMatchObject({ kind: 'map' });
  });

  it('a new image, or a clear, during the decode wins: the late map is not applied', async () => {
    for (const change of ['image', 'clear'] as const) {
      const { api, depth, loadImage } = setup();
      loadImage();
      const finish = heldDecode();
      const calls = decode.mock.calls.length;
      const pending = api.setDepthMap(b64());
      await vi.waitFor(() => expect(decode.mock.calls.length).toBe(calls + 1));
      if (change === 'image') loadImage();
      else await api.setDepthMap(null);
      finish();
      await expect(pending).rejects.toThrow(/^\[DEPTH_SOURCE_CHANGED\]/);
      expect(depth.session.kind()).toBe('heuristic');
    }
  });

  it('an export that starts during the decode blocks the map', async () => {
    const { api, depth, loadImage } = setup({ whenAssetsReady: vi.fn(() => new Promise<void>(() => {})) });
    loadImage();
    const finish = heldDecode();
    const pending = api.setDepthMap(b64());
    await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    void api.captureCellGridJson({ frame: 0 });
    finish();
    await expect(pending).rejects.toThrow(/^\[EXPORT_BUSY\]/);
    expect(depth.session.kind()).toBe('heuristic');
  });

  it('a decode that never settles frees the slot after the deadline and cannot apply later', async () => {
    const { api, depth, loadImage } = setup();
    loadImage();
    const finish = heldDecode();
    vi.useFakeTimers();
    const pending = expect(api.setDepthMap(b64())).rejects.toThrow(/^\[DEPTH_DECODE_FAILED\]/);
    await vi.advanceTimersByTimeAsync(DEPTH_MAP_INPUT_LIMITS.decodeTimeoutMs + 1);
    await pending;
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(depth.session.kind()).toBe('heuristic');
    expect(await api.setDepthMap(b64())).toMatchObject({ kind: 'map' });
  });

  it('hooks without depth support answer [DEPTH_UNAVAILABLE]', () => {
    const api = createGlyphArtApi({} as GlyphArtAutomationHooks);
    expect(() => api.setDepthMap(null)).toThrow(/^\[DEPTH_UNAVAILABLE\]/);
    expect(() => api.getDepthStatus()).toThrow(/^\[DEPTH_UNAVAILABLE\]/);
  });
});
