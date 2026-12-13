/**
 * `.ans` importer: ANSI / CP437 art with SGR colours (16, 256 and truecolor), cursor movement, SAUCE width.
 * Mirrors `generateAnsi24Bit` (the Paint exporter), so export -> import is lossless for exported art.
 * Pure, never throws: any malformed input yields a typed error.
 */
import { createEmptyCell } from "../grid";
import type { PaintCell } from "../types";
import { CP437 } from "./cp437";
import { stripSauce } from "./sauce";
import { IMPORT_LIMITS, fail, succeed, type ImportResult } from "./types";

const DEFAULT_FG = "#aaaaaa";
const DEFAULT_WRAP_COLS = 80;
const VGA16 = [
  "#000000",
  "#aa0000",
  "#00aa00",
  "#aa5500",
  "#0000aa",
  "#aa00aa",
  "#00aaaa",
  "#aaaaaa",
  "#555555",
  "#ff5555",
  "#55ff55",
  "#ffff55",
  "#5555ff",
  "#ff55ff",
  "#55ffff",
  "#ffffff",
] as const;
const CUBE = [0, 95, 135, 175, 215, 255];

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");
const rgbHex = (r: number, g: number, b: number) =>
  `#${hex2(r)}${hex2(g)}${hex2(b)}`;

export function xterm256(n: number): string {
  if (n < 16) return VGA16[n];
  if (n < 232) {
    const i = n - 16;
    return rgbHex(
      CUBE[Math.floor(i / 36)],
      CUBE[Math.floor(i / 6) % 6],
      CUBE[i % 6],
    );
  }
  const g = 8 + (n - 232) * 10;
  return rgbHex(g, g, g);
}

/** UTF-8 when valid, else CP437 for the high half; control bytes stay raw so escapes still parse. */
function decodeAnsi(bytes: Uint8Array): { text: string; cp437: boolean } {
  try {
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      cp437: false,
    };
  } catch {
    let out = "";
    for (let i = 0; i < bytes.length; i++)
      out += bytes[i] >= 0x80 ? CP437[bytes[i]] : String.fromCharCode(bytes[i]);
    return { text: out, cp437: true };
  }
}

interface Pen {
  fg: string | null;
  bg: string | null;
  bold: boolean;
  reverse: boolean;
}

function resetPen(pen: Pen): void {
  pen.fg = null;
  pen.bg = null;
  pen.bold = false;
  pen.reverse = false;
}

/** Reads an extended colour (`5;n` or `2;r;g;b`) starting after the 38/48 code; returns it and the next index. */
function readExtendedColor(
  p: number[],
  i: number,
): { color: string | null; next: number } {
  if (p[i + 1] === 5 && p[i + 2] !== undefined) {
    const n = p[i + 2];
    return { color: n >= 0 && n <= 255 ? xterm256(n) : null, next: i + 2 };
  }
  if (p[i + 1] === 2 && p[i + 4] !== undefined) {
    return { color: rgbHex(p[i + 2], p[i + 3], p[i + 4]), next: i + 4 };
  }
  return { color: null, next: p.length }; // malformed: ignore the rest of the sequence
}

/** Applies one simple (non-extended) SGR code; returns false when the code is not a simple one. */
function applySimpleSgr(pen: Pen, v: number): boolean {
  if (v === 0) resetPen(pen);
  else if (v === 1) pen.bold = true;
  else if (v === 22) pen.bold = false;
  else if (v === 7) pen.reverse = true;
  else if (v === 27) pen.reverse = false;
  else if (v === 39) pen.fg = null;
  else if (v === 49) pen.bg = null;
  else if (v >= 30 && v <= 37) pen.fg = VGA16[v - 30 + (pen.bold ? 8 : 0)];
  else if (v >= 40 && v <= 47) pen.bg = VGA16[v - 40];
  else if (v >= 90 && v <= 97) pen.fg = VGA16[v - 90 + 8];
  else if (v >= 100 && v <= 107) pen.bg = VGA16[v - 100 + 8];
  else return false;
  return true;
}

function applySgr(pen: Pen, params: number[]): void {
  const p = params.length === 0 ? [0] : params;
  for (let i = 0; i < p.length; i++) {
    const v = p[i];
    if (applySimpleSgr(pen, v) || (v !== 38 && v !== 48)) continue;
    const { color, next } = readExtendedColor(p, i);
    i = next;
    if (!color) continue;
    if (v === 38) pen.fg = color;
    else pen.bg = color;
  }
}

/** Parses CSI parameters; non-numeric or oversized values become 0 and at most `maxCsiParams` are kept. */
function parseCsiParams(body: string): number[] {
  return body
    .split(";")
    .slice(0, IMPORT_LIMITS.maxCsiParams)
    .map((s) => (/^\d{1,5}$/.test(s) ? Number(s) : 0));
}

const positive = (n: number | undefined) => (n && n > 0 ? n : 1);

/** Cursor and canvas state of the ANSI interpreter. */
class AnsiCanvas {
  readonly pen: Pen = { fg: null, bg: null, bold: false, reverse: false };
  rows: PaintCell[][] = [];
  row = 0;
  col = 0;
  maxCol: number;
  maxRow = -1;
  tooTall = false;
  private saved: [number, number] = [0, 0];

  constructor(
    readonly wrap: number,
    private readonly defaultFg: string,
    initialWidth: number,
  ) {
    this.maxCol = initialWidth;
  }

  private lineAt(r: number): PaintCell[] | null {
    if (r >= IMPORT_LIMITS.maxRows) {
      this.tooTall = true;
      return null;
    }
    while (this.rows.length <= r) {
      this.rows.push(
        Array.from({ length: IMPORT_LIMITS.maxCols }, () => createEmptyCell()),
      );
    }
    return this.rows[r];
  }

  put(glyph: string): void {
    if (this.col >= this.wrap) {
      this.col = 0;
      this.row++;
    }
    const line = this.lineAt(this.row);
    if (!line) return;
    let fg = this.pen.fg ?? this.defaultFg;
    let bg = this.pen.bg;
    if (this.pen.reverse) [fg, bg] = [bg ?? "#000000", fg];
    const visible = glyph !== " " && glyph !== "\u00a0";
    line[this.col] = visible
      ? { char: glyph, color: fg, bg: bg ?? "" }
      : { char: "", color: "", bg: bg ?? "" };
    this.maxRow = Math.max(this.maxRow, this.row);
    this.col++;
    this.maxCol = Math.max(this.maxCol, this.col);
  }

  private moveTo(row: number, col: number): void {
    this.row = row;
    this.col = Math.min(this.wrap - 1, col);
    if (row >= IMPORT_LIMITS.maxRows) this.tooTall = true;
  }

  eraseLine(): void {
    const line = this.lineAt(this.row);
    if (line)
      for (let c = this.col; c < this.wrap; c++) line[c] = createEmptyCell();
  }

  clearScreen(): void {
    this.rows = [];
    this.row = 0;
    this.col = 0;
    this.maxRow = -1;
  }

  /** Executes a CSI sequence; unsupported finals are ignored, never fatal. */
  csi(final: string, params: number[]): void {
    const n = positive(params[0]);
    switch (final) {
      case "m":
        applySgr(this.pen, params);
        break;
      case "A":
        this.row = Math.max(0, this.row - n);
        break;
      case "B":
        this.moveTo(this.row + n, this.col);
        break;
      case "C":
        this.col = Math.min(this.wrap, this.col + n);
        break;
      case "D":
        this.col = Math.max(0, this.col - n);
        break;
      case "H":
      case "f":
        this.moveTo(n - 1, positive(params[1]) - 1);
        break;
      case "s":
        this.saved = [this.row, this.col];
        break;
      case "u":
        [this.row, this.col] = this.saved;
        break;
      case "J":
        if (params[0] === 2) this.clearScreen();
        break;
      case "K":
        this.eraseLine();
        break;
      default:
        break;
    }
  }

  /** Handles a C0 control character; returns true when it was one. */
  control(code: number): boolean {
    if (code === 0x0a) {
      this.row++;
      this.col = 0;
    } else if (code === 0x0d) this.col = 0;
    else if (code === 0x08) this.col = Math.max(0, this.col - 1);
    else if (code === 0x09) {
      const next = Math.min(this.wrap, Math.floor(this.col / 8) * 8 + 8);
      while (this.col < next) this.put(" ");
    } else return code < 0x20 || code === 0x7f; // other control bytes carry no glyph
    return true;
  }
}

/** Reads a CSI sequence starting after `ESC [`; returns the body, the final byte and the index of the final. */
function readCsi(
  chars: string[],
  start: number,
): { body: string; final: string; end: number } | null {
  let body = "";
  let overlong = false;
  let j = start;
  while (j < chars.length && !/[@-~]/.test(chars[j])) {
    if (body.length < 128) body += chars[j];
    else overlong = true;
    j++;
  }
  if (j >= chars.length || overlong) return null; // unterminated or absurdly long: dropped whole
  return { body, final: chars[j], end: j };
}

export function parseAnsi(
  bytes: Uint8Array,
  defaultFg: string = DEFAULT_FG,
): ImportResult {
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) return fail("tooLarge");
  const { content, sauce } = stripSauce(bytes);
  if (content.length === 0) return fail("empty");
  const { text, cp437 } = decodeAnsi(content);

  const wrap = Math.min(
    IMPORT_LIMITS.maxCols,
    sauce?.width ?? (cp437 ? DEFAULT_WRAP_COLS : IMPORT_LIMITS.maxCols),
  );
  const cv = new AnsiCanvas(
    wrap,
    defaultFg,
    sauce?.width ? Math.min(sauce.width, IMPORT_LIMITS.maxCols) : 0,
  );
  const chars = Array.from(text);
  for (let i = 0; i < chars.length && !cv.tooTall; i++) {
    const code = chars[i].codePointAt(0) ?? 0;
    if (code === 0x1a) break;
    if (code === 0x1b) {
      if (chars[i + 1] !== "[") continue;
      const seq = readCsi(chars, i + 2);
      if (!seq) {
        i = chars.length;
        continue;
      }
      i = seq.end;
      if (!/^[<=>?]/.test(seq.body))
        cv.csi(seq.final, parseCsiParams(seq.body)); // private sequences are skipped
      continue;
    }
    if (!cv.control(code)) cv.put(chars[i]);
  }

  return finishCanvas(cv);
}

function finishCanvas(cv: AnsiCanvas): ImportResult {
  if (cv.tooTall) return fail("dimensions");
  if (cv.maxRow < 0) return fail("empty");
  const rows = cv.maxRow + 1;
  const cols = Math.max(1, cv.maxCol);
  if (rows > IMPORT_LIMITS.maxRows || cols > IMPORT_LIMITS.maxCols)
    return fail("dimensions");
  return succeed({
    cols,
    rows,
    layers: [cv.rows.slice(0, rows).map((line) => line.slice(0, cols))],
  });
}
