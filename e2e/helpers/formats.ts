import { crc32 } from 'node:zlib';

/** ISO-BMFF box walker: returns the first box of `type` inside [start, end). */
function findBox(buf: Buffer, type: string, start = 0, end = buf.length): { start: number; size: number; body: number } | null {
  let off = start;
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off);
    const t = buf.toString('latin1', off + 4, off + 8);
    let header = 8;
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(off + 8));
      header = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < header) return null;
    if (t === type) return { start: off, size, body: off + header };
    off += size;
  }
  return null;
}

export interface Mp4Info {
  majorBrand: string;
  durationSec: number;
  videoSamples: number;
  hasAudioTrack: boolean;
}

/** ffprobe-free MP4 inspection: ftyp brand, mvhd duration, stsz sample count of the first track. */
export function inspectMp4(buf: Buffer): Mp4Info {
  const ftyp = findBox(buf, 'ftyp');
  if (!ftyp) throw new Error('no ftyp box');
  const majorBrand = buf.toString('latin1', ftyp.body, ftyp.body + 4);
  const moov = findBox(buf, 'moov');
  if (!moov) throw new Error('no moov box');
  const mvhd = findBox(buf, 'mvhd', moov.body, moov.start + moov.size);
  if (!mvhd) throw new Error('no mvhd box');
  const version = buf.readUInt8(mvhd.body);
  const timescale = version === 1 ? buf.readUInt32BE(mvhd.body + 20) : buf.readUInt32BE(mvhd.body + 12);
  const duration = version === 1 ? Number(buf.readBigUInt64BE(mvhd.body + 24)) : buf.readUInt32BE(mvhd.body + 16);

  let videoSamples = 0;
  let hasAudioTrack = false;
  let off = moov.body;
  const moovEnd = moov.start + moov.size;
  while (off + 8 <= moovEnd) {
    const trak = findBox(buf, 'trak', off, moovEnd);
    if (!trak) break;
    const trakEnd = trak.start + trak.size;
    const hdlr = (() => {
      const mdia = findBox(buf, 'mdia', trak.body, trakEnd);
      if (!mdia) return null;
      return findBox(buf, 'hdlr', mdia.body, mdia.start + mdia.size);
    })();
    const handler = hdlr ? buf.toString('latin1', hdlr.body + 8, hdlr.body + 12) : '';
    if (handler === 'soun') hasAudioTrack = true;
    if (handler === 'vide' && videoSamples === 0) {
      const mdia = findBox(buf, 'mdia', trak.body, trakEnd)!;
      const minf = findBox(buf, 'minf', mdia.body, mdia.start + mdia.size);
      const stbl = minf && findBox(buf, 'stbl', minf.body, minf.start + minf.size);
      const stsz = stbl && findBox(buf, 'stsz', stbl.body, stbl.start + stbl.size);
      if (stsz) videoSamples = buf.readUInt32BE(stsz.body + 8);
    }
    off = trakEnd;
  }
  return { majorBrand, durationSec: duration / timescale, videoSamples, hasAudioTrack };
}

export interface GifInfo {
  header: string;
  width: number;
  height: number;
  frames: number;
  loops: boolean;
}

/** Proper GIF block walker (does not guess from 0x2C bytes inside LZW data). */
export function inspectGif(buf: Buffer): GifInfo {
  const header = buf.toString('latin1', 0, 6);
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  const flags = buf.readUInt8(10);
  let off = 13;
  if (flags & 0x80) off += 3 * (1 << ((flags & 7) + 1));
  let frames = 0;
  let loops = false;
  const skipSubBlocks = () => {
    while (off < buf.length) {
      const n = buf.readUInt8(off++);
      if (n === 0) return;
      off += n;
    }
  };
  while (off < buf.length) {
    const b = buf.readUInt8(off++);
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = buf.readUInt8(off++);
      if (label === 0xff && buf.toString('latin1', off + 1, off + 12).startsWith('NETSCAPE')) loops = true;
      skipSubBlocks();
    } else if (b === 0x2c) {
      frames += 1;
      off += 8;
      const lf = buf.readUInt8(off++);
      if (lf & 0x80) off += 3 * (1 << ((lf & 7) + 1));
      off += 1; // LZW min code size
      skipSubBlocks();
    } else {
      throw new Error(`unexpected GIF block 0x${b.toString(16)} at ${off - 1}`);
    }
  }
  return { header, width, height, frames, loops };
}

export interface ZipEntryInfo {
  name: string;
  size: number;
  crcOk: boolean;
  crcStored: number;
  data: Buffer;
}

/** Reads a stored (method 0) ZIP via its central directory and recomputes every CRC-32. */
export function readStoredZip(buf: Buffer): ZipEntryInfo[] {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('no end-of-central-directory record');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out: ZipEntryInfo[] = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('bad central directory entry');
    const method = buf.readUInt16LE(off + 10);
    const crcStored = buf.readUInt32LE(off + 16);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    if (method !== 0) throw new Error(`entry ${name} is compressed (method ${method})`);
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    out.push({ name, size: compSize, crcStored, crcOk: crc32(data) === crcStored, data });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const ESC = String.fromCharCode(27);
const ANSI_SGR = new RegExp(`${ESC}\\[[0-9;]*m`, 'g');
/** Removes ANSI SGR colour sequences. */
export const stripAnsi = (s: string): string => s.replace(ANSI_SGR, '');
