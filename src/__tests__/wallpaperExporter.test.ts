import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import type { StudioConfig } from '../types/studio';
import { generateHtmlExport } from '../utils/codeExporter';
import {
  buildLivelyWallpaperZip,
  buildWallpaperEngineZip,
  buildWallpaperRuntimeBridgeScript,
  getWallpaperPreset,
  GLYPHART_STUDIO_VERSION,
  sanitizeWallpaperTitle,
  WALLPAPER_EXPORT_PRESETS,
} from '../utils/wallpaperExporter';

// Independent IEEE 802.3 CRC-32 implementation to verify ZIP header integrity.
function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ParsedZipEntry {
  name: string;
  data: Uint8Array;
  localCrc: number;
  centralCrc: number;
}

/** Minimal spec parser for PKZIP STORE archives: validates local, central, and EOCD headers + CRC-32. */
function parseStoreZip(bytes: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries: ParsedZipEntry[] = [];
  let offset = 0;

  // Local file headers (0x04034b50)
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    expect(view.getUint16(offset + 8, true)).toBe(0); // STORE method
    const localCrc = view.getUint32(offset + 14, true);
    const compSize = view.getUint32(offset + 18, true);
    const uncompSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    expect(compSize).toBe(uncompSize);
    const nameStart = offset + 30;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + compSize);
    expect(computeCrc32(data)).toBe(localCrc);
    entries.push({ name, data, localCrc, centralCrc: 0 });
    offset = dataStart + compSize;
  }

  // Central directory headers (0x02014b50)
  let cdIndex = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x02014b50) {
    const centralCrc = view.getUint32(offset + 16, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const nameStart = offset + 46;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    expect(entries[cdIndex]?.name).toBe(name);
    entries[cdIndex].centralCrc = centralCrc;
    expect(centralCrc).toBe(entries[cdIndex].localCrc);
    offset = nameStart + nameLen + extraLen + commentLen;
    cdIndex++;
  }
  expect(cdIndex).toBe(entries.length);

  // EOCD record (0x06054b50)
  expect(view.getUint32(offset, true)).toBe(0x06054b50);
  expect(view.getUint16(offset + 8, true)).toBe(entries.length);
  expect(view.getUint16(offset + 10, true)).toBe(entries.length);
  return entries;
}

const SAMPLE_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03]);

const makeCfg = (patch: Partial<StudioConfig> = {}): StudioConfig => ({
  ...DEFAULT_CONFIG,
  colors: [...DEFAULT_CONFIG.colors] as StudioConfig['colors'],
  layers: [],
  ...patch,
});

describe('sanitizeWallpaperTitle', () => {
  it('strips HTML tags, nested tags, bidi overrides, and control characters', () => {
    expect(sanitizeWallpaperTitle('</script><img src=x onerror=1>Neon City')).toBe('Neon City');
    expect(sanitizeWallpaperTitle('<<script>alert(1)</script>Pulse')).toBe('alert(1)Pulse');
    expect(sanitizeWallpaperTitle('Safe\u202Egpj.exe\u200B\uFEFF\x00\x07  Title')).toBe('Safegpj.exe Title');
  });

  it('truncates long titles to 80 characters and falls back on empty/non-string inputs', () => {
    const longTitle = 'A'.repeat(500);
    expect(sanitizeWallpaperTitle(longTitle)).toHaveLength(80);
    expect(sanitizeWallpaperTitle('   <>   \x00\u202E  ')).toBe('GlyphArt Wallpaper');
    expect(sanitizeWallpaperTitle(null as unknown as string)).toBe('GlyphArt Wallpaper');
  });
});

describe('WALLPAPER_EXPORT_PRESETS', () => {
  it('lists all 6 desktop, ultrawide, and mobile presets and falls back safely', () => {
    expect(WALLPAPER_EXPORT_PRESETS.map((p) => p.id)).toEqual([
      'desktop-4k',
      'ultrawide-qhd',
      'super-ultrawide',
      'mobile-fhd',
      'mobile-4k',
      'phone-lockscreen',
    ]);
    expect(getWallpaperPreset('ultrawide-qhd')).toEqual({
      id: 'ultrawide-qhd',
      width: 3440,
      height: 1440,
      aspectRatio: '21:9',
    });
    expect(getWallpaperPreset('unknown' as never).id).toBe('desktop-4k');
  });
});

describe('buildWallpaperEngineZip', () => {
  it('produces a valid PKZIP archive with hardcoded filenames, valid project.json, and preview bytes', () => {
    const cfg = makeCfg({ speed: 1.5, bloom: 0.8, scale: 1.2, intensity: 1.1, colors: ['#000000', '#112233', '#38bdf8', '#ffffff'] });
    const zip = buildWallpaperEngineZip(cfg, {
      title: 'Cyber Dawn',
      previewPngBytes: SAMPLE_PNG,
    });
    const entries = parseStoreZip(zip);
    expect(entries.map((e) => e.name)).toEqual(['index.html', 'project.json', 'preview.png']);
    for (const e of entries) {
      expect(e.name).not.toMatch(/(\.\.|\/|\\)/);
    }

    const html = new TextDecoder().decode(entries[0].data);
    const project = JSON.parse(new TextDecoder().decode(entries[1].data));
    expect(entries[2].data).toEqual(SAMPLE_PNG);

    expect(project.title).toBe('Cyber Dawn');
    expect(project.type).toBe('web');
    expect(project.file).toBe('index.html');
    expect(project.preview).toBe('preview.png');
    expect(project.glyphartStudioVersion).toBe(GLYPHART_STUDIO_VERSION);
    expect(project.general.supportsaudioprocessing).toBe(true);
    expect(project.general.properties.speed.value).toBe(1.5);
    expect(project.general.properties.bloom.value).toBe(0.8);
    expect(project.general.properties.scale.value).toBe(1.2);
    expect(project.general.properties.intensity.value).toBe(1.1);
    expect(project.general.properties.color_accent.type).toBe('color');
    expect(project.general.properties.color_accent.value).toMatch(/^0\.\d{3} 0\.\d{3} 0\.\d{3}$/);

    expect(html).toContain('<title>Cyber Dawn</title>');
    expect(html).toContain('window.wallpaperPropertyListener');
    expect(html).toContain('window.wallpaperRegisterAudioListener');
    expect(html).toContain('wpAudio[0], wpAudio[1], wpAudio[2]');
  });

  it('escapes hostile titles in both project.json and index.html and handles invalid numeric/color config values', () => {
    const hostileCfg = makeCfg({
      speed: Number.NaN,
      bloom: 99,
      scale: -2,
      intensity: Number.POSITIVE_INFINITY,
      colors: ['#000000', '#111111', 'not-a-hex', '#ffffff'],
    });
    const zip = buildWallpaperEngineZip(hostileCfg, {
      title: '</script><img onerror=1> "Evil" & \u202E\x07Test',
      previewPngBytes: null as unknown as Uint8Array,
    });
    const entries = parseStoreZip(zip);
    const html = new TextDecoder().decode(entries[0].data);
    const project = JSON.parse(new TextDecoder().decode(entries[1].data));

    expect(project.title).toBe('"Evil" & Test');
    expect(project.general.properties.speed.value).toBe(1);
    expect(project.general.properties.bloom.value).toBe(2);
    expect(project.general.properties.scale.value).toBe(0.25);
    expect(project.general.properties.intensity.value).toBe(1);
    expect(html).toContain('<title>&#34;Evil&#34; &#38; Test</title>');
    expect(html).not.toContain('<img');
    expect(entries[2].data.byteLength).toBe(0);
  });
});

describe('buildLivelyWallpaperZip', () => {
  it('produces a valid PKZIP archive with hardcoded filenames, LivelyInfo.json, LivelyProperties.json, and thumbnail.png', () => {
    const cfg = makeCfg({ speed: 2.0, bloom: 0.4, scale: 0.9, intensity: 1.3, colors: ['#000000', '#222222', '#A855F7', '#ffffff'] });
    const zip = buildLivelyWallpaperZip(cfg, {
      title: 'Aurora Matrix',
      thumbnailPngBytes: SAMPLE_PNG,
    });
    const entries = parseStoreZip(zip);
    expect(entries.map((e) => e.name)).toEqual([
      'index.html',
      'LivelyInfo.json',
      'LivelyProperties.json',
      'thumbnail.png',
    ]);

    const html = new TextDecoder().decode(entries[0].data);
    const info = JSON.parse(new TextDecoder().decode(entries[1].data));
    const props = JSON.parse(new TextDecoder().decode(entries[2].data));
    expect(entries[3].data).toEqual(SAMPLE_PNG);

    expect(info.Title).toBe('Aurora Matrix');
    expect(info.FileName).toBe('index.html');
    expect(info.Thumbnail).toBe('thumbnail.png');
    expect(info.Preview).toBe('thumbnail.png');
    expect(info.Type).toBe(1);
    expect(info.IsAbsolutePath).toBe(false);
    expect(info.Arguments).toBe('--audio');
    expect(info.glyphartStudioVersion).toBe(GLYPHART_STUDIO_VERSION);

    expect(props.speed.value).toBe(2);
    expect(props.bloom.value).toBe(0.4);
    expect(props.scale.value).toBe(0.9);
    expect(props.intensity.value).toBe(1.3);
    expect(props.color_accent.value).toBe('#a855f7');

    expect(html).toContain('<title>Aurora Matrix</title>');
    expect(html).toContain('window.livelyPropertyListener');
    expect(html).toContain('window.livelyAudioListener');
  });

  it('sanitizes empty/omitted title, fallback accent color, and non-Uint8Array thumbnail safely', () => {
    const bareCfg = makeCfg({ colors: ['#000000', '#111111', '', '#ffffff'] });
    const weZip = buildWallpaperEngineZip(bareCfg, {
      previewPngBytes: SAMPLE_PNG,
    });
    const weEntries = parseStoreZip(weZip);
    const weProject = JSON.parse(new TextDecoder().decode(weEntries[1].data));
    expect(weProject.title).toBe('GlyphArt Wallpaper');

    const livelyZip = buildLivelyWallpaperZip(bareCfg, {
      thumbnailPngBytes: undefined as unknown as Uint8Array,
    });
    const entries = parseStoreZip(livelyZip);
    const info = JSON.parse(new TextDecoder().decode(entries[1].data));
    const props = JSON.parse(new TextDecoder().decode(entries[2].data));
    expect(info.Title).toBe('GlyphArt Wallpaper');
    expect(props.color_accent.value).toBe('#38bdf8');
    expect(entries[3].data.byteLength).toBe(0);
  });
});

describe('buildWallpaperRuntimeBridgeScript execution & clamping', () => {
  it('Wallpaper Engine bridge clamps numeric values, validates colors, ignores hostile inputs, and maps 128-bin stereo FFT', () => {
    const script = buildWallpaperRuntimeBridgeScript('wallpaper-engine');
    expect(script).not.toContain('</script>');

    let registeredAudioCb: ((arr: unknown) => void) | null = null;
    const mockWin: Record<string, unknown> = {
      wallpaperRegisterAudioListener: vi.fn((cb: (arr: unknown) => void) => {
        registeredAudioCb = cb;
      }),
    };
    const cfg = { speed: 1, bloom: 0.5, scale: 1, intensity: 1, c2: [0.1, 0.2, 0.3] };
    const wpAudio = [0, 0, 0];

    new Function('window', 'CONFIG', 'wpAudio', script)(mockWin, cfg, wpAudio);

    const listener = mockWin.wallpaperPropertyListener as { applyUserProperties: (p: unknown) => void };
    expect(listener).toBeDefined();
    expect(registeredAudioCb).not.toBeNull();

    // Valid & out-of-range numeric clamping
    listener.applyUserProperties({
      speed: { value: 99 },
      bloom: { value: -5 },
      scale: { value: 0.01 },
      intensity: { value: 1.75 },
      color_accent: { value: '#ff8000' },
    });
    expect(cfg.speed).toBe(4);
    expect(cfg.bloom).toBe(0);
    expect(cfg.scale).toBe(0.25);
    expect(cfg.intensity).toBe(1.75);
    expect(cfg.c2[0]).toBeCloseTo(1, 3);
    expect(cfg.c2[1]).toBeCloseTo(128 / 255, 3);
    expect(cfg.c2[2]).toBeCloseTo(0, 3);

    // Wallpaper Engine space-separated RGB triplet format
    listener.applyUserProperties({ color_accent: { value: '0.2 0.5 0.8' } });
    expect(cfg.c2).toEqual([0.2, 0.5, 0.8]);

    // Hostile / invalid inputs must be ignored without mutating CONFIG
    listener.applyUserProperties(null);
    listener.applyUserProperties({
      speed: { value: Number.NaN },
      bloom: { value: Number.POSITIVE_INFINITY },
      scale: { value: 'not-a-number' },
      intensity: { value: true },
      color_accent: { value: 'javascript:alert(1)' },
      __proto__: { value: 99 },
    });
    expect(cfg.speed).toBe(4);
    expect(cfg.bloom).toBe(0);
    expect(cfg.scale).toBe(0.25);
    expect(cfg.intensity).toBe(1.75);
    expect(cfg.c2).toEqual([0.2, 0.5, 0.8]);

    // Invalid RGB triplet & non-string color
    listener.applyUserProperties({ color_accent: { value: 123 } });
    listener.applyUserProperties({ color_accent: { value: '0.2 NaN 0.8' } });
    expect(cfg.c2).toEqual([0.2, 0.5, 0.8]);

    // 128-bin stereo FFT mapping + clamping of hostile bins
    const fft = new Array<number>(128).fill(0);
    for (let i = 0; i <= 7; i++) fft[i] = 0.8;
    for (let i = 64; i <= 71; i++) fft[i] = 0.4;
    for (let i = 8; i <= 31; i++) fft[i] = 2.5; // clamped to 1
    for (let i = 72; i <= 95; i++) fft[i] = 0.5;
    for (let i = 32; i <= 63; i++) fft[i] = -3; // clamped to 0
    for (let i = 96; i <= 127; i++) fft[i] = Number.NaN; // skipped
    registeredAudioCb!(fft);
    expect(wpAudio[0]).toBeCloseTo(0.6, 3);
    expect(wpAudio[1]).toBeCloseTo(0.75, 3);
    expect(wpAudio[2]).toBe(0);

    // Malformed audio payloads
    registeredAudioCb!(null);
    expect(wpAudio).toEqual([0, 0, 0]);
  });

  it('Lively bridge clamps numeric strings/numbers, validates hex colors, and maps 128-bin FFT', () => {
    const script = buildWallpaperRuntimeBridgeScript('lively');
    expect(script).not.toContain('</script>');

    const mockWin: Record<string, unknown> = {};
    const cfg = { speed: 1, bloom: 0.5, scale: 1, intensity: 1, c2: [0.1, 0.2, 0.3] };
    const wpAudio = [0, 0, 0];

    new Function('window', 'CONFIG', 'wpAudio', script)(mockWin, cfg, wpAudio);

    const propListener = mockWin.livelyPropertyListener as (name: unknown, val: unknown) => void;
    const audioListener = mockWin.livelyAudioListener as (arr: unknown) => void;

    propListener('speed', '2.5');
    propListener('bloom', 5);
    propListener('scale', '3.5');
    propListener('intensity', -1);
    propListener('color_accent', '#00ff80');
    expect(cfg.speed).toBe(2.5);
    expect(cfg.bloom).toBe(2);
    expect(cfg.scale).toBe(3.5);
    expect(cfg.intensity).toBe(0);
    expect(cfg.c2[0]).toBe(0);
    expect(cfg.c2[1]).toBe(1);
    expect(cfg.c2[2]).toBeCloseTo(128 / 255, 3);

    // Reject hostile values
    propListener(123, 1);
    propListener('speed', '');
    propListener('bloom', Number.NaN);
    propListener('scale', Number.NEGATIVE_INFINITY);
    propListener('intensity', {});
    propListener('color_accent', '#zzzzzz');
    expect(cfg.speed).toBe(2.5);
    expect(cfg.bloom).toBe(2);
    expect(cfg.scale).toBe(3.5);
    expect(cfg.intensity).toBe(0);
    expect(cfg.c2[1]).toBe(1);

    // 128-bin FFT mapping
    const fft = new Array<number>(128).fill(0);
    for (let i = 0; i <= 15; i++) fft[i] = 0.9;
    for (let i = 16; i <= 63; i++) fft[i] = 0.5;
    for (let i = 64; i <= 127; i++) fft[i] = 0.25;
    audioListener(fft);
    expect(wpAudio[0]).toBeCloseTo(0.9, 3);
    expect(wpAudio[1]).toBeCloseTo(0.5, 3);
    expect(wpAudio[2]).toBeCloseTo(0.25, 3);

    audioListener([]);
    expect(wpAudio).toEqual([0, 0, 0]);
  });

  it('keeps default generateHtmlExport(DEFAULT_CONFIG) untouched with no wallpaper runtime bridge', () => {
    const defaultHtml = generateHtmlExport(DEFAULT_CONFIG);
    expect(defaultHtml).not.toContain('wallpaperPropertyListener');
    expect(defaultHtml).not.toContain('livelyPropertyListener');
    expect(defaultHtml).not.toContain('wpAudio');
  });
});
