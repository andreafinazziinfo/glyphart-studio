import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { evaluateCubicBezier, sampleTimelineAt } from '../hooks/useTimeline';
import { GLYPH_PROJECT_VERSION, GlyphProjectFile } from '../types/project';
import type { TimelineKeyframe } from '../types/studio';
import {
  clearAutosaveProject,
  loadAutosaveProject,
  saveAutosaveProject,
} from '../utils/autosaveDb';
import {
  generateHtmlExport,
  generateReactExport,
  generateWebComponentEmbed,
} from '../utils/codeExporter';
import { parseGlyphProject } from '../utils/projectCodec';

async function dynamicImport<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

function makeKeyframe(overrides: Partial<TimelineKeyframe> = {}): TimelineKeyframe {
  return {
    id: overrides.id ?? 'kf_1',
    time: overrides.time ?? 0,
    easing: overrides.easing ?? 'linear',
    label: overrides.label ?? 'KF',
    trackMask: overrides.trackMask,
    cubicBezier: overrides.cubicBezier,
    values: {
      speed: 1,
      intensity: 1,
      scale: 1,
      cellSize: 10,
      bloom: 0.2,
      trails: 0.1,
      glitch: 0,
      rgbSplit: 0,
      kaleidoscope: 0,
      waveWarp: 0,
      orbitYaw: 0,
      orbitPitch: 0,
      colors: ['#000000', '#38bdf8', '#a855f7', '#ffffff'],
      ...(overrides.values ?? {}),
    },
  };
}

describe('v6.0 Sprint 1–4 Complete Verification Suite', () => {
  it('evaluates independent Timeline tracks (camera, motion, vfx, palette) and exact Cubic Bezier curves', () => {
    expect(evaluateCubicBezier(0, 0.22, 1, 0.36, 1)).toBe(0);
    expect(evaluateCubicBezier(1, 0.22, 1, 0.36, 1)).toBe(1);
    const midEaseOut = evaluateCubicBezier(0.5, 0.16, 1, 0.3, 1);
    expect(midEaseOut).toBeGreaterThan(0.75);
    expect(midEaseOut).toBeLessThanOrEqual(1);

    // Overshoot bezier (y2 > 1)
    const overshoot = evaluateCubicBezier(0.65, 0.34, 1.56, 0.64, 1);
    expect(overshoot).toBeGreaterThan(1.0);

    // Independent tracks: camera only animates 0..4s, vfx only animates 0..2s
    const kfs: TimelineKeyframe[] = [
      makeKeyframe({
        id: 'cam_0',
        time: 0,
        trackMask: ['camera'],
        values: { ...makeKeyframe().values, orbitYaw: 0, orbitPitch: 0 },
      }),
      makeKeyframe({
        id: 'cam_4',
        time: 4,
        easing: 'linear',
        trackMask: ['camera'],
        values: { ...makeKeyframe().values, orbitYaw: 4, orbitPitch: 2 },
      }),
      makeKeyframe({
        id: 'vfx_0',
        time: 0,
        trackMask: ['vfx'],
        values: { ...makeKeyframe().values, bloom: 0.1, glitch: 0 },
      }),
      makeKeyframe({
        id: 'vfx_2',
        time: 2,
        easing: 'bezier',
        cubicBezier: [0.22, 1, 0.36, 1],
        trackMask: ['vfx'],
        values: { ...makeKeyframe().values, bloom: 0.9, glitch: 0.8 },
      }),
    ];

    const sampleAt1s = sampleTimelineAt(kfs, 1.0);
    expect(sampleAt1s).not.toBeNull();
    // Camera at t=1/4 = 0.25 -> yaw=1.0, pitch=0.5
    expect(sampleAt1s?.orbitYaw).toBeCloseTo(1.0, 2);
    expect(sampleAt1s?.orbitPitch).toBeCloseTo(0.5, 2);
    // VFX at t=1/2 = 0.5 with fast ease-out bezier -> bloom well above midpoint 0.5
    expect(sampleAt1s?.patch.bloom).toBeGreaterThan(0.7);
    // Motion & Palette have no keyframes -> should NOT clobber unrelated fields
    expect(sampleAt1s?.patch.speed).toBeUndefined();
    expect(sampleAt1s?.patch.colors).toBeUndefined();
  });

  it('generates 5-layer cached-uniform CodeExporter bundles with clean GlyphArt branding', () => {
    const multiLayerCfg = {
      ...DEFAULT_CONFIG,
      kineticText: 'GLYPHART',
      layers: [
        {
          id: 'l1',
          name: 'Aurora Layer',
          scene: 'curl_aurora' as const,
          blendMode: 'screen' as const,
          opacity: 0.65,
          enabled: true,
          solo: false,
          scale: 1.1,
          speed: 1.2,
        },
        {
          id: 'l2',
          name: 'Torus Layer',
          scene: 'sdf_torus' as const,
          blendMode: 'add' as const,
          opacity: 0.45,
          enabled: true,
          solo: false,
          scale: 0.9,
          speed: 0.8,
        },
      ],
    };

    const jsx = generateReactExport(multiLayerCfg);
    const html = generateHtmlExport(multiLayerCfg);
    const embed = generateWebComponentEmbed(multiLayerCfg);

    expect(jsx).toContain('GlyphArtCanvas');
    expect(jsx).not.toMatch(/Plety/i);
    expect(html).not.toMatch(/Plety/i);
    expect(embed).not.toMatch(/Plety/i);

    // Must serialize layers array and compositeFBOs ping-pong
    expect(jsx).toContain('compositeFBOs');
    expect(html).toContain('"curl_aurora"');
    expect(html).toContain('"sdf_torus"');

    // Uniform locations must be cached once in cacheLocs, never queried per-frame
    expect((jsx.match(/gl\.getUniformLocation\(/g) ?? []).length).toBe(1);
    expect((html.match(/gl\.getUniformLocation\(/g) ?? []).length).toBe(1);
  });

  it('preserves custom Paint cols & rows in .glyph projectCodec and clamps out-of-range values', () => {
    const project: GlyphProjectFile = {
      format: 'glyphart-project',
      version: GLYPH_PROJECT_VERSION,
      name: 'PaintResizeTest',
      savedAt: Date.now(),
      config: DEFAULT_CONFIG,
      timeline: { duration: 6, keyframes: [] },
      sceneObjects: [],
      paint: {
        cols: 84,
        rows: 36,
        fps: 12,
        activeFrameIdx: 0,
        frames: [
          {
            id: 'f1',
            layers: [
              {
                id: 'l1',
                name: 'Base',
                visible: true,
                cells: Array.from({ length: 36 }, () =>
                  Array.from({ length: 84 }, () => ({ char: '#', fg: '#38bdf8', bg: '' }))
                ),
              },
            ],
          },
        ],
      },
      nodeGraph: null,
    };

    const parsed = parseGlyphProject(JSON.stringify(project));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.paint?.cols).toBe(84);
      expect(parsed.project.paint?.rows).toBe(36);
    }

    // Clamp extremes
    const extreme = { ...project, paint: { ...project.paint!, cols: 999, rows: 3 } };
    const parsedExtreme = parseGlyphProject(JSON.stringify(extreme));
    expect(parsedExtreme.ok).toBe(true);
    if (parsedExtreme.ok) {
      expect(parsedExtreme.project.paint?.cols).toBe(120);
      expect(parsedExtreme.project.paint?.rows).toBe(12);
    }
  });

  it('saves, loads, and clears crash-recovery autosave safely via autosaveDb', async () => {
    const memStore = new Map<string, string>();
    const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: Storage }).localStorage = {
      get length() {
        return memStore.size;
      },
      clear: () => memStore.clear(),
      getItem: (k: string) => memStore.get(k) ?? null,
      key: (i: number) => Array.from(memStore.keys())[i] ?? null,
      removeItem: (k: string) => {
        memStore.delete(k);
      },
      setItem: (k: string, v: string) => {
        memStore.set(k, v);
      },
    };

    try {
      const proj: GlyphProjectFile = {
        format: 'glyphart-project',
        version: GLYPH_PROJECT_VERSION,
        name: 'AutosaveCheck',
        savedAt: 1700000001000,
        config: { ...DEFAULT_CONFIG, renderStyle: 'braille_dots', bloom: 0.66 },
        timeline: { duration: 10, keyframes: [] },
        sceneObjects: [],
        paint: null,
        nodeGraph: null,
      };

      const saved = await saveAutosaveProject(proj);
      expect(saved).toBe(true);
      const loaded = await loadAutosaveProject();
      expect(loaded).not.toBeNull();
      expect(loaded?.project.name).toBe('AutosaveCheck');
      expect((loaded?.project as GlyphProjectFile | undefined)?.config.renderStyle).toBe('braille_dots');

      await clearAutosaveProject();
      const afterClear = await loadAutosaveProject();
      expect(afterClear).toBeNull();
    } finally {
      if (origStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage?: Storage }).localStorage = origStorage;
      }
    }
  });

  it('runs Live Two-Way MCP WebSocket Relay end-to-end (/status + WS client + /rpc round-trip)', async () => {
    const relayMod = await dynamicImport<{
      startLiveRelay: (opts?: { port?: number; host?: string }) => Promise<{
        port: number;
        token: string;
        close: () => Promise<void>;
      }>;
    }>('../../packages/mcp-bridge/live-relay.mjs');

    const relay = await relayMod.startLiveRelay({ port: 0, host: '127.0.0.1' });
    try {
      // Initially 0 browser tabs connected
      // Security hardening: every endpoint now requires the per-start relay token.
      const authHeaders = { Authorization: `Bearer ${relay.token}` };
      const statusBefore = (await (
        await fetch(`http://127.0.0.1:${relay.port}/status`, { headers: authHeaders })
      ).json()) as { connectedClients: number };
      expect(statusBefore.connectedClients).toBe(0);

      // Connect a real RFC 6455 WebSocket client (Node 22 native global WebSocket)
      const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, [`glyphart-token.${relay.token}`]);
      await new Promise<void>((resolve, reject) => {
        ws.addEventListener('open', () => resolve());
        ws.addEventListener('error', (err) => reject(err));
      });

      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data)) as {
          type: string;
          id: string;
          method: string;
          args?: unknown[];
        };
        if (msg.type === 'glyphforge:call') {
          ws.send(
            JSON.stringify({
              type: 'glyphforge:result',
              id: msg.id,
              ok: true,
              result: { echoedMethod: msg.method, args: msg.args ?? [] },
            })
          );
        }
      });

      const statusAfter = (await (
        await fetch(`http://127.0.0.1:${relay.port}/status`, { headers: authHeaders })
      ).json()) as { connectedClients: number };
      expect(statusAfter.connectedClients).toBe(1);

      // Forward an allowlisted RPC call via HTTP /rpc -> WS -> reply
      const rpcRes = (await (
        await fetch(`http://127.0.0.1:${relay.port}/rpc`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...authHeaders },
          body: JSON.stringify({ method: 'selectSculpture', args: ['dragon_coil'] }),
        })
      ).json()) as { ok: boolean; result: { echoedMethod: string; args: string[] } };

      expect(rpcRes.ok).toBe(true);
      expect(rpcRes.result.echoedMethod).toBe('selectSculpture');
      expect(rpcRes.result.args).toEqual(['dragon_coil']);

      ws.close();
    } finally {
      await relay.close();
    }
  });

  it('renders .glyph projects via headless CLI batch renderer (ansi, svg, html, url, json)', async () => {
    const fs = await dynamicImport<{
      mkdtempSync: (prefix: string) => string;
      writeFileSync: (p: string, data: string, enc: string) => void;
      existsSync: (p: string) => boolean;
      rmSync: (p: string, opts: { recursive: boolean; force: boolean }) => void;
    }>('node:fs');
    const os = await dynamicImport<{ tmpdir: () => string }>('node:os');
    const path = await dynamicImport<{ join: (...parts: string[]) => string }>('node:path');
    const cliMod = await dynamicImport<{
      renderGlyphCli: (opts: {
        input: string;
        format: string;
        out?: string;
        cols?: number;
        rows?: number;
      }) => Promise<{ ok: boolean; format: string; output: string; outPath?: string | null }>;
    }>('../../packages/mcp-bridge/cli-render.mjs');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glyphart-cli-'));
    const inputPath = path.join(tmpDir, 'demo.glyph');
    const outSvgPath = path.join(tmpDir, 'demo.svg');

    const proj: GlyphProjectFile = {
      format: 'glyphart-project',
      version: GLYPH_PROJECT_VERSION,
      name: 'CLI Wolf Demo',
      savedAt: Date.now(),
      config: {
        ...DEFAULT_CONFIG,
        scene: 'model_3d',
        builtInSculpture: 'wolf_lowpoly',
        renderStyle: 'ascii',
      },
      timeline: { duration: 8, keyframes: [] },
      sceneObjects: [],
      paint: null,
      nodeGraph: null,
    };
    fs.writeFileSync(inputPath, JSON.stringify(proj, null, 2), 'utf8');

    try {
      const ansiRes = await cliMod.renderGlyphCli({
        input: inputPath,
        format: 'ansi',
        cols: 48,
        rows: 16,
      });
      expect(ansiRes.output).toContain('\x1b[');

      const svgRes = await cliMod.renderGlyphCli({
        input: inputPath,
        format: 'svg',
        out: outSvgPath,
      });
      expect(svgRes.output).toContain('<svg');
      expect(fs.existsSync(outSvgPath)).toBe(true);

      const htmlRes = await cliMod.renderGlyphCli({ input: inputPath, format: 'html' });
      expect(htmlRes.output.toLowerCase()).toContain('<!doctype html>');
      expect(htmlRes.output).toContain('glyph-player');

      const urlRes = await cliMod.renderGlyphCli({ input: inputPath, format: 'url' });
      expect(urlRes.output).toContain('#preset=');

      const jsonRes = await cliMod.renderGlyphCli({ input: inputPath, format: 'json' });
      const summary = JSON.parse(jsonRes.output) as { name: string; scene: string };
      expect(summary.name).toBe('CLI Wolf Demo');
      expect(summary.scene).toBe('model_3d');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
