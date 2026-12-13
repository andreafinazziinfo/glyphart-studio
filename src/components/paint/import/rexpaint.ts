/**
 * REXPaint `.xp` importer. The file is a gzip stream of: int32 version, int32 layer count, then per layer
 * int32 width, int32 height and width*height cells of 10 bytes (uint32 CP437 code, fg RGB, bg RGB) in
 * column-major order. Background 255,0,255 is transparent. Layers map 1:1 to Paint layers (bottom first).
 * Pure apart from `DecompressionStream`; never throws.
 */
import { createEmptyGrid } from "../grid";
import { cp437Glyph } from "./cp437";
import { IMPORT_LIMITS, fail, succeed, type ImportResult } from "./types";

const CELL_BYTES = 10;
const HEADER_BYTES = 8;

const hex2 = (n: number) => n.toString(16).padStart(2, "0");
const rgb = (r: number, g: number, b: number) =>
  `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** Inflates gzip data, aborting as soon as the output would exceed `maxBytes` (decompression-bomb guard). */
export async function gunzipLimited(
  bytes: Uint8Array,
  maxBytes: number = IMPORT_LIMITS.maxDecompressedBytes,
): Promise<
  | { ok: true; data: Uint8Array }
  | { ok: false; code: "decompressedTooLarge" | "badFormat" | "unavailable" }
> {
  if (typeof DecompressionStream === "undefined")
    return { ok: false, code: "unavailable" };
  try {
    const source = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    const reader = source.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, code: "decompressedTooLarge" };
      }
      chunks.push(value);
    }
    const data = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      data.set(c, offset);
      offset += c.length;
    }
    return { ok: true, data };
  } catch {
    return { ok: false, code: "badFormat" };
  }
}

/** Parses an already inflated REXPaint payload. */
export function parseXpPayload(data: Uint8Array): ImportResult {
  if (data.length < HEADER_BYTES) return fail("truncated");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const version = view.getInt32(0, true);
  const layerCount = view.getInt32(4, true);
  if (version >= 0 || version < -1000) return fail("badFormat");
  if (layerCount < 1) return fail("badFormat");
  if (layerCount > IMPORT_LIMITS.maxLayers) return fail("tooManyLayers");

  let offset = HEADER_BYTES;
  const dims: { w: number; h: number; start: number }[] = [];
  let cols = 0;
  let rows = 0;
  for (let l = 0; l < layerCount; l++) {
    if (offset + 8 > data.length) return fail("truncated");
    const w = view.getInt32(offset, true);
    const h = view.getInt32(offset + 4, true);
    if (
      w < 1 ||
      h < 1 ||
      w > IMPORT_LIMITS.maxCols ||
      h > IMPORT_LIMITS.maxRows
    )
      return fail("dimensions");
    const start = offset + 8;
    const end = start + w * h * CELL_BYTES;
    if (end > data.length) return fail("truncated");
    dims.push({ w, h, start });
    cols = Math.max(cols, w);
    rows = Math.max(rows, h);
    offset = end;
  }

  const layers = dims.map(({ w, h, start }) => {
    const grid = createEmptyGrid(cols, rows);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const o = start + (x * h + y) * CELL_BYTES;
        const glyph = cp437Glyph(view.getUint32(o, true));
        const transparent =
          data[o + 7] === 255 && data[o + 8] === 0 && data[o + 9] === 255;
        if (!glyph && transparent) continue;
        grid[y][x] = {
          char: glyph,
          color: glyph ? rgb(data[o + 4], data[o + 5], data[o + 6]) : "",
          bg: transparent ? "" : rgb(data[o + 7], data[o + 8], data[o + 9]),
        };
      }
    }
    return grid;
  });
  return succeed({ cols, rows, layers });
}

export async function parseXp(bytes: Uint8Array): Promise<ImportResult> {
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) return fail("tooLarge");
  if (bytes.length === 0) return fail("empty");
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b)
    return fail("badFormat");
  const inflated = await gunzipLimited(bytes);
  if (!inflated.ok) return fail(inflated.code);
  return parseXpPayload(inflated.data);
}
