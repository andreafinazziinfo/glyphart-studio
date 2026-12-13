/** SAUCE metadata record (trailing 128 bytes of ANSI art files). Pure. */
export interface SauceInfo {
  /** Declared character width (TInfo1) of a Character/ANSi record, else null. */
  width: number | null;
}

const SAUCE_SIZE = 128;
const COMMENT_BLOCK_ID = "COMNT";

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let s = "";
  for (let i = start; i < start + len && i < bytes.length; i++)
    s += String.fromCharCode(bytes[i]);
  return s;
}

/** Returns the content without the SAUCE record, its comment block and the 0x1A EOF marker, plus the metadata. */
export function stripSauce(bytes: Uint8Array): {
  content: Uint8Array;
  sauce: SauceInfo | null;
} {
  let end = bytes.length;
  let sauce: SauceInfo | null = null;
  if (end >= SAUCE_SIZE && readAscii(bytes, end - SAUCE_SIZE, 5) === "SAUCE") {
    const base = end - SAUCE_SIZE;
    const dataType = bytes[base + 94];
    const fileType = bytes[base + 95];
    const tinfo1 = bytes[base + 96] | (bytes[base + 97] << 8);
    sauce = {
      width:
        dataType === 1 && (fileType === 0 || fileType === 1) && tinfo1 > 0
          ? tinfo1
          : null,
    };
    end = base;
    const commentLines = bytes[base + 104];
    const commentSize = 5 + commentLines * 64;
    if (
      commentLines > 0 &&
      end >= commentSize &&
      readAscii(bytes, end - commentSize, 5) === COMMENT_BLOCK_ID
    ) {
      end -= commentSize;
    }
  }
  // The EOF marker precedes the SAUCE block (and some files end with it even without SAUCE).
  while (end > 0 && bytes[end - 1] === 0x1a) end--;
  return { content: bytes.subarray(0, end), sauce };
}
