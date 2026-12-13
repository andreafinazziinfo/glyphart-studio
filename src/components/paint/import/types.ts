/** Shared types and hard caps of the Paint art importers (.ans, .xp, .txt). Pure. */
import type { PaintCell } from "../types";

/** Hard caps: every importer treats its input as hostile and rejects (never clamps silently) beyond these. */
export const IMPORT_LIMITS = {
  /** Compressed / raw file size accepted by any importer. */
  maxFileBytes: 2 * 1024 * 1024,
  /** Maximum bytes a gzip stream may inflate to (decompression-bomb guard). */
  maxDecompressedBytes: 1024 * 1024,
  /** Same bounds as the Paint grid (`inferSnapshotDimensions`). */
  maxCols: 120,
  maxRows: 60,
  /** REXPaint itself allows 9 layers. */
  maxLayers: 9,
  /** Maximum CSI parameters kept per escape sequence. */
  maxCsiParams: 32,
} as const;

export type ImportFormat = "ans" | "xp" | "txt";

export type ImportErrorCode =
  | "tooLarge"
  | "empty"
  | "badFormat"
  | "truncated"
  | "dimensions"
  | "tooManyLayers"
  | "decompressedTooLarge"
  | "unsupportedExtension"
  | "unavailable";

export interface ImportError {
  code: ImportErrorCode;
}

export interface ImportedArt {
  cols: number;
  rows: number;
  /** Bottom-to-top; every grid is `rows x cols`. */
  layers: PaintCell[][][];
}

export type ImportResult =
  { ok: true; art: ImportedArt } | { ok: false; error: ImportError };

export const fail = (code: ImportErrorCode): ImportResult => ({
  ok: false,
  error: { code },
});
export const succeed = (art: ImportedArt): ImportResult => ({ ok: true, art });
