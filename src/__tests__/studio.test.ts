import { describe, expect, it } from 'vitest';
import {
  ASCII_FONTS,
  ASCII_RAMPS,
  DEFAULT_CONFIG,
  PALETTE_PRESETS,
  RENDER_STYLES,
  SCENES,
  decodeConfigFromHash,
  encodeConfigToHash,
  hexToRgbNormalized,
  lerpHex,
} from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { classifyAudioError, describeAudioFailure } from '../utils/audioFeedback';
import { loadAutosaveProject } from '../utils/autosaveDb';
import { parseGlyphProject } from '../utils/projectCodec';
import {
  LEGACY_PRESETS_STORAGE_KEY,
  PRESETS_STORAGE_KEY,
  readWithLegacyFallback,
} from '../utils/storageMigration';
import { normalizeRamp64 } from '../engine/glyphAtlas';
import {
  buildTerminalShellScript,
  buildUncompressedZip,
  frameToAnsi24Bit,
} from '../utils/ansiAndZipExporter';
import {
  generateHtmlExport,
  generateReactExport,
  generateWebComponentEmbed,
} from '../utils/codeExporter';

describe('Glyph Atlas & 64-Level Ramp Normalization', () => {
  it('always produces exactly 64 Unicode-safe characters', () => {
    expect(Array.from(normalizeRamp64(ASCII_RAMPS.full_ascii_64.chars)).length).toBe(64);
    expect(Array.from(normalizeRamp64(ASCII_RAMPS.braille.chars)).length).toBe(64);
    expect(Array.from(normalizeRamp64(ASCII_RAMPS.blocks.chars)).length).toBe(64);
    expect(Array.from(normalizeRamp64(' .@#')).length).toBe(64);
    expect(Array.from(normalizeRamp64('')).length).toBe(64);
  });

  it('preserves endpoints from lightest to densest character', () => {
    const out = Array.from(normalizeRamp64(' .:-=+*#%@'));
    expect(out[0]).toBe(' ');
    expect(out[63]).toBe('@');
  });
});

describe('Color Utilities & Preset Integrity', () => {
  it('normalizes 6-char and 3-char hex colors accurately', () => {
    expect(hexToRgbNormalized('#ffffff')).toEqual([1, 1, 1]);
    expect(hexToRgbNormalized('#000000')).toEqual([0, 0, 0]);
    expect(hexToRgbNormalized('#f0f')).toEqual([1, 0, 1]);
    const [r, g, b] = hexToRgbNormalized('#38bdf8');
    expect(r).toBeCloseTo(56 / 255, 4);
    expect(g).toBeCloseTo(189 / 255, 4);
    expect(b).toBeCloseTo(248 / 255, 4);
  });

  it('interpolates hex colors smoothly via lerpHex', () => {
    expect(lerpHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(lerpHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(lerpHex('#000000', '#fe00fe', 0.5)).toBe('#7f007f');
  });

  it('has valid non-empty scenes, fonts, ramps, 12 render styles, and 4-stop palettes', () => {
    expect(SCENES.length).toBeGreaterThanOrEqual(9);
    expect(Object.keys(ASCII_FONTS).length).toBeGreaterThanOrEqual(4);
    expect(RENDER_STYLES.length).toBe(12);
    expect(PALETTE_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const pal of PALETTE_PRESETS) {
      expect(pal.colors).toHaveLength(4);
    }
  });
});

describe('v5.5 60 Remixable Templates Gallery', () => {
  it('ships 60 unique templates across 8 categories with valid previews', () => {
    expect(TEMPLATES.length).toBe(60);
    const ids = new Set(TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(60);

    const byCategory = new Map<string, number>();
    for (const t of TEMPLATES) {
      byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + 1);
      expect(t.asciiPreview.length).toBe(4);
      expect(t.accent.length).toBe(3);
    }
    expect(byCategory.size).toBe(8);
    for (const count of byCategory.values()) {
      expect(count).toBeGreaterThanOrEqual(7);
    }
  });
});

describe('Shareable URL Preset Codec', () => {
  it('round-trips a customized StudioConfig cleanly through URL hash encoding', () => {
    const custom = {
      ...DEFAULT_CONFIG,
      scene: 'ribbons' as const,
      renderStyle: 'halftone' as const,
      kaleidoscope: 6,
      glitch: 0.44,
      kineticText: 'GLYPHART',
      colors: ['#112233', '#38bdf8', '#a855f7', '#ffffff'] as [string, string, string, string],
    };
    const encoded = encodeConfigToHash(custom);
    expect(encoded.length).toBeGreaterThan(20);
    const decoded = decodeConfigFromHash(`#preset=${encoded}`);
    expect(decoded).not.toBeNull();
    expect(decoded?.scene).toBe('ribbons');
    expect(decoded?.renderStyle).toBe('halftone');
    expect(decoded?.kaleidoscope).toBe(6);
    expect(decoded?.glitch).toBe(0.44);
    expect(decoded?.kineticText).toBe('GLYPHART');
    expect(decoded?.colors).toEqual(custom.colors);
  });

  it('returns null safely on invalid or empty hashes', () => {
    expect(decodeConfigFromHash('')).toBeNull();
    expect(decodeConfigFromHash('#preset=!!!not-base64!!!')).toBeNull();
  });
});

describe('v4.0 ANSI 24-Bit Terminal & Pure-TS ZIP Archive Exporters', () => {
  it('encodes 24-bit TrueColor ANSI escape sequences with color coalescing', () => {
    const ans = frameToAnsi24Bit(
      {
        cols: 2,
        rows: 1,
        chars: ['@', '#'],
        colors: [
          [56, 189, 248],
          [56, 189, 248],
        ],
        bgColors: [
          [10, 12, 20],
          [10, 12, 20],
        ],
      },
      true
    );
    expect(ans).toContain('\x1b[38;2;56;189;248m');
    expect(ans).toContain('\x1b[48;2;10;12;20m');
    expect(ans).toContain('@#');
    expect(ans.endsWith('\x1b[0m\n')).toBe(true);
  });

  it('builds a clean executable bash animation player script', () => {
    const sh = buildTerminalShellScript(
      [
        { cols: 2, rows: 1, chars: ['A', 'B'], colors: [[255, 255, 255], [56, 189, 248]] },
        { cols: 2, rows: 1, chars: ['B', 'A'], colors: [[56, 189, 248], [255, 255, 255]] },
      ],
      15
    );
    expect(sh.startsWith('#!/usr/bin/env bash')).toBe(true);
    expect(sh).toContain('tput civis');
    expect(sh).toContain('trap ');
    expect(sh).toContain('tput cnorm');
  });

  it('writes a spec-compliant uncompressed PKZIP archive with local, central, and EOCD signatures', () => {
    const encoder = new TextEncoder();
    const zip = buildUncompressedZip([
      { name: 'frame_0001.png', data: encoder.encode('PNG_FRAME_1') },
      { name: 'frame_0002.png', data: encoder.encode('PNG_FRAME_2') },
    ]);
    // Local file header magic: PK\x03\x04
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
    // EOCD magic near end: PK\x05\x06
    const eocdOffset = zip.length - 22;
    expect(zip[eocdOffset]).toBe(0x50);
    expect(zip[eocdOffset + 1]).toBe(0x4b);
    expect(zip[eocdOffset + 2]).toBe(0x05);
    expect(zip[eocdOffset + 3]).toBe(0x06);
  });
});

describe('Standalone Code & Web Embed Pro Exporters (React, HTML, <glyph-embed>)', () => {
  it('generates a valid zero-dependency React component with active VFX and Web Embed Pro props', () => {
    const jsx = generateReactExport({
      ...DEFAULT_CONFIG,
      renderStyle: 'halftone',
      bloom: 0.72,
      trails: 0.4,
      rgbSplit: 0.25,
      glitch: 0.15,
      embedAutoPause: true,
      embedScrollReactive: true,
      embedHoverBoost: true,
    });
    expect(jsx).toContain('export default function GlyphArtCanvas');
    expect(jsx).toContain('"bloom": 0.72');
    expect(jsx).toContain('"renderStyle": "halftone"');
    expect(jsx).toContain('IntersectionObserver');
    expect(jsx).not.toContain('undefined');
  });

  it('generates a valid self-contained HTML document', () => {
    const html = generateHtmlExport(DEFAULT_CONFIG);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<canvas id="c"></canvas>');
    expect(html).toContain('</html>');
  });

  it('generates a drop-in <glyph-embed> Web Component with runtime attributes', () => {
    const embed = generateWebComponentEmbed(DEFAULT_CONFIG);
    expect(embed).toContain('<glyph-embed');
    expect(embed).toContain("customElements.define('glyph-embed'");
    expect(embed).toContain('IntersectionObserver');
    expect(embed).toContain('observedAttributes');
  });
});

describe('v5.0 Sprint 1: Unified .glyph Project Codec & Legacy JSON Fallback', () => {
  it('round-trips a full .glyph v5.0 project with timeline, 3D objects, paint, and node graph', async () => {
    const { serializeGlyphProject, parseGlyphProject } = await import('../utils/projectCodec');
    const { GLYPH_PROJECT_VERSION } = await import('../types/project');
    const serialized = serializeGlyphProject({
      format: 'glyphart-project',
      version: GLYPH_PROJECT_VERSION,
      name: 'cyber_demo',
      savedAt: 1700000000000,
      config: { ...DEFAULT_CONFIG, renderStyle: 'halftone', glitch: 0.35 },
      timeline: {
        duration: 10,
        keyframes: [
          {
            id: 'kf1',
            time: 0,
            easing: 'easeInOut',
            label: 'Start',
            values: {
              speed: 1,
              intensity: 1,
              scale: 1,
              cellSize: 8,
              bloom: 0.5,
              trails: 0.2,
              glitch: 0,
              rgbSplit: 0.1,
              kaleidoscope: 0,
              waveWarp: 0,
              orbitYaw: 0,
              orbitPitch: 0,
              colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
            },
          },
        ],
      },
      sceneObjects: [
        {
          id: 'obj_1',
          name: 'Orb',
          kind: 'sphere',
          position: [1, 2, 3],
          rotation: [0, 1, 0],
          scale: [1, 1, 1],
          color: '#38bdf8',
          emissive: true,
        },
      ],
      paint: { frames: [{ id: 'f1', layers: [] }], fps: 12, activeFrameIdx: 0 },
      nodeGraph: { nodes: [{ id: 'source', position: { x: 10, y: 20 } }], edges: [] },
    });

    const parsed = parseGlyphProject(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.isLegacyConfig).toBe(false);
      expect(parsed.project.name).toBe('cyber_demo');
      expect(parsed.project.config.renderStyle).toBe('halftone');
      expect(parsed.project.timeline.duration).toBe(10);
      expect(parsed.project.timeline.keyframes).toHaveLength(1);
      expect(parsed.project.sceneObjects).toHaveLength(1);
      expect(parsed.project.paint?.fps).toBe(12);
      expect(parsed.project.nodeGraph?.nodes).toHaveLength(1);
    }
  });

  it('imports legacy plain StudioConfig JSON with deep-merged defaults', async () => {
    const { parseGlyphProject } = await import('../utils/projectCodec');
    const legacy = JSON.stringify({ scene: 'ribbons', cellSize: 10, overlay: { enabled: true } });
    const parsed = parseGlyphProject(legacy);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.isLegacyConfig).toBe(true);
      expect(parsed.project.config.scene).toBe('ribbons');
      expect(parsed.project.config.cellSize).toBe(10);
      expect(parsed.project.config.overlay.enabled).toBe(true);
      expect(parsed.project.config.pose.preset).toBe(DEFAULT_CONFIG.pose.preset);
    }
  });

  it('rejects malformed or empty payloads gracefully', async () => {
    const { parseGlyphProject } = await import('../utils/projectCodec');
    expect(parseGlyphProject('{invalid').ok).toBe(false);
    expect(parseGlyphProject('{}').ok).toBe(false);
  });
});

describe('v5.0 Sprint 1: Pure Timeline Keyframe Sampler (Baked Export Engine)', () => {
  it('interpolates values, orbit, and colors accurately between keyframes', async () => {
    const { sampleTimelineAt } = await import('../App');
    const kfs = [
      {
        id: 'a',
        time: 0,
        easing: 'linear' as const,
        label: 'A',
        values: {
          speed: 1,
          intensity: 1,
          scale: 1,
          cellSize: 8,
          bloom: 0.2,
          trails: 0,
          glitch: 0,
          rgbSplit: 0,
          kaleidoscope: 0,
          waveWarp: 0,
          orbitYaw: 0,
          orbitPitch: 0,
          colors: ['#000000', '#000000', '#000000', '#000000'] as [string, string, string, string],
        },
      },
      {
        id: 'b',
        time: 4,
        easing: 'linear' as const,
        label: 'B',
        values: {
          speed: 2,
          intensity: 2,
          scale: 2,
          cellSize: 16,
          bloom: 1.0,
          trails: 0.8,
          glitch: 0.5,
          rgbSplit: 0.5,
          kaleidoscope: 6,
          waveWarp: 1,
          orbitYaw: 2,
          orbitPitch: 1,
          colors: ['#fe00fe', '#fe00fe', '#fe00fe', '#fe00fe'] as [string, string, string, string],
        },
      },
    ];
    const mid = sampleTimelineAt(kfs, 2);
    expect(mid).not.toBeNull();
    expect(mid?.orbitYaw).toBeCloseTo(1, 4);
    expect(mid?.orbitPitch).toBeCloseTo(0.5, 4);
    expect(mid?.patch.bloom).toBeCloseTo(0.6, 4);
    expect(mid?.patch.cellSize).toBe(12);
    expect(mid?.patch.colors?.[0]).toBe('#7f007f');
  });
});

describe('v5.0 Sprint 2-6: Faithful CodeExporter (GLSL + Multi-Layer + Seamless + Zero Leak) & MIDI', () => {
  it('embeds Custom GLSL, Multi-Layer Overlay, Seamless Loop, and leak-free deleteProgram in React & <glyph-embed>', () => {
    const cfg = {
      ...DEFAULT_CONFIG,
      seamlessLoop: true,
      loopDuration: 8,
      overlay: {
        enabled: true,
        scene: 'ribbons' as const,
        opacity: 0.7,
        blendMode: 'screen' as const,
        scale: 1.2,
        speed: 1.1,
      },
      customShader: {
        enabled: true,
        code: 'void mainImage(out vec4 fragColor, in vec2 fragCoord) { fragColor = vec4(1.0); }',
      },
    };
    const jsx = generateReactExport(cfg);
    expect(jsx).toContain('deleteProgram');
    expect(jsx).toContain('uOverlayTex');
    expect(jsx).toContain('mainImage');
    expect(jsx).toContain('seamlessLoop');

    const embed = generateWebComponentEmbed(cfg);
    expect(embed).toContain('deleteProgram');
    expect(embed).toContain('uOverlayTex');
    expect(embed).toContain('mainImage');
  });

  it('instantiates MidiEngine safely and manages learn/mappings without throwing in headless env', async () => {
    const { MidiEngine } = await import('../engine/MidiEngine');
    const midi = new MidiEngine();
    expect(typeof midi.isSupported()).toBe('boolean');
    expect(midi.getMappings()).toEqual([]);
    midi.startLearn('bloom', 0, 1);
    midi.cancelLearn();
    midi.dispose();
  });

  it('exports mountGlyphPlayer & registerGlyphPlayerElement from standalone @glyphart/player package', async () => {
    const playerMod = await import('../../packages/player/index');
    expect(typeof playerMod.mountGlyphPlayer).toBe('function');
    expect(typeof playerMod.registerGlyphPlayerElement).toBe('function');
    expect(playerMod.DEFAULT_GLYPH_PLAYER_OPTIONS.renderStyle).toBe('ascii');
  });
});

describe('GlyphForge/Plety -> GlyphArt rename: backward compatibility (ADR-006)', () => {
  it('still imports a .glyph written by an old version (format "glyphforge-project")', () => {
    const oldPayload = JSON.stringify({
      format: 'glyphforge-project',
      version: '5.0',
      name: 'Vecchio Progetto',
      savedAt: 1700000000000,
      config: { ...DEFAULT_CONFIG, paletteId: 'plety_cosmic', kineticText: 'PLETY' },
      timeline: { duration: 8, keyframes: [] },
      sceneObjects: [],
      paint: { frames: [{ id: 'f1', layers: [] }], fps: 8, activeFrameIdx: 0 },
      nodeGraph: { nodes: [], edges: [] },
    });
    const res = parseGlyphProject(oldPayload);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.isLegacyConfig).toBe(false);
      expect(res.project.format).toBe('glyphart-project');
      expect(res.project.name).toBe('Vecchio Progetto');
      expect(res.project.config.paletteId).toBe('glyphart_cosmic');
      expect(res.project.paint?.fps).toBe(8);
      expect(res.project.timeline.duration).toBe(8);
    }
  });

  it('new exports use the glyphart-project format and re-import cleanly', () => {
    const res = parseGlyphProject(
      JSON.stringify({ format: 'glyphart-project', version: '5.0', config: { ...DEFAULT_CONFIG } })
    );
    expect(res.ok).toBe(true);
  });

  it('migrates presets from the legacy localStorage key once, keeping the old entry untouched', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    store.set(LEGACY_PRESETS_STORAGE_KEY, '[{"id":"p1"}]');
    expect(readWithLegacyFallback(storage, PRESETS_STORAGE_KEY, LEGACY_PRESETS_STORAGE_KEY)).toBe('[{"id":"p1"}]');
    expect(store.get(PRESETS_STORAGE_KEY)).toBe('[{"id":"p1"}]');
    expect(store.get(LEGACY_PRESETS_STORAGE_KEY)).toBe('[{"id":"p1"}]');
    // New key wins once present.
    store.set(PRESETS_STORAGE_KEY, '[{"id":"p2"}]');
    expect(readWithLegacyFallback(storage, PRESETS_STORAGE_KEY, LEGACY_PRESETS_STORAGE_KEY)).toBe('[{"id":"p2"}]');
    expect(PRESETS_STORAGE_KEY).toBe('glyphart_presets_v1');
    expect(LEGACY_PRESETS_STORAGE_KEY).toBe('plety_ascii_hub_presets_v3');
  });

  it('returns null when neither key exists', () => {
    const storage = { getItem: () => null, setItem: () => {} };
    expect(readWithLegacyFallback(storage, 'a', 'b')).toBeNull();
  });

  it('reads a legacy autosave entry (old localStorage key + old format) without touching it', async () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    try {
      const legacyJson = JSON.stringify({
        savedAt: 123,
        project: { format: 'glyphforge-project', version: '5.0', name: 'x', savedAt: 1, config: DEFAULT_CONFIG,
          timeline: { duration: 5, keyframes: [] }, sceneObjects: [], paint: null, nodeGraph: null },
      });
      store.set('glyphforge_autosave_v1:latest', legacyJson);
      const entry = await loadAutosaveProject();
      expect(entry?.project.format).toBe('glyphart-project');
      expect(entry?.savedAt).toBe(123);
      expect(store.get('glyphforge_autosave_v1:latest')).toBe(legacyJson);
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe('Audio failure feedback messages (TD-009)', () => {
  it('classifies microphone and file errors and builds a visible message', () => {
    const denied = Object.assign(new Error('x'), { name: 'NotAllowedError' });
    expect(classifyAudioError(denied, 'mic')).toBe('denied');
    expect(describeAudioFailure('denied', 'mic')).toMatch(/Microfono negato/);
    expect(classifyAudioError(Object.assign(new Error('x'), { name: 'NotFoundError' }), 'mic')).toBe('no_device');
    expect(describeAudioFailure('no_device', 'mic')).toMatch(/Nessun microfono/);
    expect(classifyAudioError(new Error('Microphone capture is not supported in this browser.'), 'mic')).toBe('unsupported');
    expect(describeAudioFailure('unsupported', 'mic')).toMatch(/non supportata/);
    const decode = Object.assign(new Error('The element has no supported sources.'), { name: 'NotSupportedError' });
    expect(classifyAudioError(decode, 'file')).toBe('decode');
    expect(describeAudioFailure('decode', 'file', 'rotto.mp3')).toMatch(/"rotto\.mp3"/);
    expect(classifyAudioError(new Error('boom'), 'mic')).toBe('other');
  });
});
