/** Byte to text decoding shared by the text-based importers: UTF-8 when valid, else IBM CP437. */
import { CP437 } from "./cp437";

export interface DecodedText {
  text: string;
  /** true when the bytes were not valid UTF-8 and were mapped through CP437. */
  cp437: boolean;
}

export function decodeBytes(bytes: Uint8Array): DecodedText {
  try {
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      cp437: false,
    };
  } catch {
    let out = "";
    for (let i = 0; i < bytes.length; i++) out += CP437[bytes[i]] ?? "";
    return { text: out, cp437: true };
  }
}
