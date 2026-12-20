import { describe, expect, it } from 'vitest';
import { buildAsciiCellGrid, buildAsciiFrameText, type AsciiCaptureInput } from '../engine/asciiFrameCapture';
import { DEFAULT_CONFIG } from '../data/presets';
import type { StudioConfig } from '../types/studio';
import {
  CELL_GRID_FORMAT,
  cellGridToText,
  hashStudioConfig,
  parseCellGridJson,
  rgbToHex,
  serializeCellGridJson,
} from '../utils/cellGridJson';

const RAMP = Array.from(' .:-=+*#%@abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789').slice(0, 64);

/** Deterministic RGBA8 gradient with a dark band so the "empty cell" branch is exercised. */
function makeInput(over: Partial<StudioConfig> = {}, ramp: string[] = RAMP): AsciiCaptureInput {
  const width = 96;
  const height = 48;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const dark = y < 6;
      pixels[o] = dark ? 0 : Math.round((x / width) * 255);
      pixels[o + 1] = dark ? 0 : Math.round((y / height) * 255);
      pixels[o + 2] = dark ? 0 : 140;
      pixels[o + 3] = 255;
    }
  }
  const pal: AsciiCaptureInput['palette'] = [
    [0.1, 0.2, 0.7],
    [0.2, 0.7, 1],
    [0.6, 0.3, 0.9],
    [1, 1, 1],
  ];
  return {
    pixels,
    width,
    height,
    viewW: 800,
    viewH: 400,
    cellPx: 10,
    cols: 40,
    rows: 20,
    ramp,
    palette: pal,
    config: { ...DEFAULT_CONFIG, ...over },
  };
}

describe('cell-grid JSON export (Piano v10 F3)', () => {
  it.each([
    ['default', {}],
    ['invert', { invert: true }],
    ['ansiBg + dithering', { ansiBg: true, dithering: true }],
    ['source colour', { colorMode: 'source' as const, ansiBg: true }],
  ])('round trip: JSON -> text is identical to the TXT export (%s)', (_name, over) => {
    const input = makeInput(over);
    const txt = buildAsciiFrameText(input);
    const json = serializeCellGridJson(buildAsciiCellGrid(input), input.config);
    const parsed = parseCellGridJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(cellGridToText(parsed.doc)).toBe(txt);
    expect(parsed.doc.cols).toBe(40);
    expect(parsed.doc.rows).toBe(20);
    expect(parsed.doc.fg).toHaveLength(800);
    expect(parsed.doc.bg).toHaveLength(800);
    expect(parsed.doc.renderStyle).toBe(input.config.renderStyle);
    expect(parsed.doc.configHash).toBe(hashStudioConfig(input.config));
  });

  it('keeps multi-code-point glyphs as single cells', () => {
    const wide = [...RAMP.slice(0, 60), '█', '▓', '░', '😀'];
    const input = makeInput({}, wide);
    const txt = buildAsciiFrameText(input);
    const parsed = parseCellGridJson(serializeCellGridJson(buildAsciiCellGrid(input), input.config));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(cellGridToText(parsed.doc)).toBe(txt);
  });

  it('fg/bg: blank cells are black, bg is black unless ansiBg is on', () => {
    const off = buildAsciiCellGrid(makeInput({ ansiBg: false }));
    expect(off.fg[19 * 40]).toBe('#000000'); // readback is bottom-up: the dark band is the last text row
    expect(off.bg.every((c) => c === '#000000')).toBe(true);
    expect(off.fg.some((c) => c !== '#000000')).toBe(true);
    const on = buildAsciiCellGrid(makeInput({ ansiBg: true }));
    expect(on.bg.some((c) => c !== '#000000')).toBe(true);
    expect(on.chars).toEqual(off.chars);
  });

  it('is deterministic and the config hash ignores key order but not values', () => {
    const input = makeInput();
    const a = serializeCellGridJson(buildAsciiCellGrid(input), input.config);
    expect(serializeCellGridJson(buildAsciiCellGrid(input), input.config)).toBe(a);
    const reordered = Object.fromEntries(Object.entries(input.config).reverse()) as unknown as StudioConfig;
    expect(hashStudioConfig(reordered)).toBe(hashStudioConfig(input.config));
    expect(hashStudioConfig({ ...input.config, contrast: input.config.contrast + 0.1 })).not.toBe(
      hashStudioConfig(input.config)
    );
    expect(hashStudioConfig(input.config)).toMatch(/^fnv1a32:[0-9a-f]{8}$/);
  });

  it('rgbToHex clamps and rounds', () => {
    expect(rgbToHex([-5, 127.6, 999])).toBe('#0080ff');
    expect(rgbToHex([1, 2, 3])).toBe('#010203');
  });

  it('parser rejects malformed documents without throwing', () => {
    const input = makeInput();
    const good = JSON.parse(serializeCellGridJson(buildAsciiCellGrid(input), input.config));
    const bad: unknown[] = [
      'nope',
      null,
      { ...good, format: 'x' },
      { ...good, version: 2 },
      { ...good, cols: 0 },
      { ...good, cols: 100000 },
      { ...good, rows: 2.5 },
      { ...good, chars: good.chars.slice(1) },
      { ...good, chars: [...good.chars.slice(1), 'short'] },
      { ...good, fg: good.fg.slice(1) },
      { ...good, bg: good.bg.map(() => 'red') },
      { ...good, configHash: 5 },
    ];
    for (const b of bad) {
      const r = parseCellGridJson(typeof b === 'string' ? b : JSON.stringify(b));
      expect(r.ok, JSON.stringify(b)?.slice(0, 60)).toBe(false);
    }
    expect(good.format).toBe(CELL_GRID_FORMAT);
  });
});
