/** Paint art import entry point: picks the parser from the file extension and applies the size caps. */
import { parseAnsi } from "./ansi";
import { parseXp } from "./rexpaint";
import { parsePlainText } from "./text";
import {
  IMPORT_LIMITS,
  fail,
  type ImportFormat,
  type ImportResult,
} from "./types";

export { IMPORT_LIMITS } from "./types";
export type {
  ImportErrorCode,
  ImportFormat,
  ImportResult,
  ImportedArt,
} from "./types";

/** Value for the file input `accept` attribute. */
export const IMPORT_ACCEPT = ".ans,.xp,.txt,.asc,.diz,.nfo";

export function detectImportFormat(fileName: string): ImportFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  if (ext === "ans") return "ans";
  if (ext === "xp") return "xp";
  if (ext === "txt" || ext === "asc" || ext === "diz" || ext === "nfo")
    return "txt";
  return null;
}

export async function importArtBytes(
  fileName: string,
  bytes: Uint8Array,
  defaultFg: string,
): Promise<ImportResult> {
  const format = detectImportFormat(fileName);
  if (!format) return fail("unsupportedExtension");
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) return fail("tooLarge");
  if (format === "xp") return parseXp(bytes);
  if (format === "ans") return parseAnsi(bytes);
  return parsePlainText(bytes, defaultFg);
}

/** Reads a user file (size checked before reading) and parses it; never throws. */
export async function importArtFile(
  file: File,
  defaultFg: string,
): Promise<ImportResult> {
  if (!detectImportFormat(file.name)) return fail("unsupportedExtension");
  if (file.size > IMPORT_LIMITS.maxFileBytes) return fail("tooLarge");
  try {
    return await importArtBytes(
      file.name,
      new Uint8Array(await file.arrayBuffer()),
      defaultFg,
    );
  } catch {
    return fail("badFormat");
  }
}
