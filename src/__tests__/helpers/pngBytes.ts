/** Hand-built PNG containers for the header checks (CRCs are zero: the validator leaves them to the decoder). */
export interface PngSpec {
  width?: number;
  height?: number;
  bitDepth?: number;
  colorType?: number;
  /** Size of the (meaningless) IDAT payload. */
  dataBytes?: number;
  /** Chunk types between IHDR and IDAT. */
  extra?: string[];
  trailing?: number;
  skip?: Array<'IHDR' | 'IDAT' | 'IEND'>;
}

function chunk(type: string, body: number[] | Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  new DataView(out.buffer).setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  return out;
}

export function pngBytes(spec: PngSpec = {}): Uint8Array {
  const { width = 48, height = 27, bitDepth = 8, colorType = 0, dataBytes = 16, extra = [], trailing = 0, skip = [] } = spec;
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ...(skip.includes('IHDR') ? [] : [chunk('IHDR', ihdr)]),
    ...extra.map((t) => chunk(t, [0, 0, 0, 1])),
    ...(skip.includes('IDAT') ? [] : [chunk('IDAT', new Uint8Array(dataBytes))]),
    ...(skip.includes('IEND') ? [] : [chunk('IEND', [])]),
    new Uint8Array(trailing),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
