/** `.txt` importer: plain grid, one glyph per cell, no colour. Pure. */
import { createEmptyGrid } from "../grid";
import { decodeBytes } from "./decode";
import { IMPORT_LIMITS, fail, succeed, type ImportResult } from "./types";

const isControl = (cp: number) => cp < 0x20 || (cp >= 0x7f && cp < 0xa0);

export function parsePlainText(
  bytes: Uint8Array,
  defaultFg: string,
): ImportResult {
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) return fail("tooLarge");
  const decoded = decodeBytes(bytes).text;
  const text = decoded.charCodeAt(0) === 0xfeff ? decoded.slice(1) : decoded; // strip BOM
  const lines = text.split(/\r\n|\r|\n/);
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  if (lines.length === 0) return fail("empty");
  if (lines.length > IMPORT_LIMITS.maxRows) return fail("dimensions");

  const rowsOfGlyphs: string[][] = [];
  let cols = 0;
  for (const line of lines) {
    const glyphs: string[] = [];
    for (const ch of line) {
      if (ch === "\t") {
        const next = Math.ceil((glyphs.length + 1) / 8) * 8;
        while (glyphs.length < next) glyphs.push(" ");
        continue;
      }
      const cp = ch.codePointAt(0) ?? 0;
      if (isControl(cp)) continue; // control characters are dropped
      glyphs.push(ch);
      if (glyphs.length > IMPORT_LIMITS.maxCols) return fail("dimensions");
    }
    rowsOfGlyphs.push(glyphs);
    cols = Math.max(cols, glyphs.length);
  }
  if (cols === 0) return fail("empty");

  const grid = createEmptyGrid(cols, rowsOfGlyphs.length);
  rowsOfGlyphs.forEach((glyphs, r) => {
    glyphs.forEach((g, c) => {
      if (g !== " ") grid[r][c] = { char: g, color: defaultFg, bg: "" };
    });
  });
  return succeed({ cols, rows: rowsOfGlyphs.length, layers: [grid] });
}
