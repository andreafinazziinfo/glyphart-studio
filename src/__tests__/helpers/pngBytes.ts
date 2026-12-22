/** Hand-built PNG containers for the header checks (CRCs are zero: the validator leaves them to the decoder). */
export interface PngSpec {
  width?: number;
  height?: number;
  bitDepth?: number;
  colorType?: number;
  /** Size of the (meaningless) IDAT payload. */
  dataBytes?: number;
  /** Chunks between IHDR and IDAT: a type (4-byte body) or type + body. */
  extra?: Array<string | [string, Uint8Array]>;
  /** Same, between IDAT and IEND. */
  afterData?: Array<string | [string, Uint8Array]>;
  trailing?: number;
  skip?: Array<'IHDR' | 'IDAT' | 'IEND'>;
}

export function ihdrBody(width: number, height: number, bitDepth = 8, colorType = 0): Uint8Array {
  const body = new Uint8Array(13);
  const view = new DataView(body.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  body[8] = bitDepth;
  body[9] = colorType;
  return body;
}

function chunk(type: string, body: number[] | Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  new DataView(out.buffer).setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  return out;
}

export function pngBytes(spec: PngSpec = {}): Uint8Array {
  const { width = 48, height = 27, bitDepth = 8, colorType = 0, dataBytes = 16, extra = [], afterData = [], trailing = 0, skip = [] } = spec;
  const more = (list: Array<string | [string, Uint8Array]>) =>
    list.map((c) => (typeof c === 'string' ? chunk(c, [0, 0, 0, 1]) : chunk(c[0], c[1])));
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ...(skip.includes('IHDR') ? [] : [chunk('IHDR', ihdrBody(width, height, bitDepth, colorType))]),
    ...more(extra),
    ...(skip.includes('IDAT') ? [] : [chunk('IDAT', new Uint8Array(dataBytes))]),
    ...more(afterData),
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
