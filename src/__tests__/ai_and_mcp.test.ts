import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, decodeConfigFromHash } from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import type {
  BuiltInSculptureId,
  CompositorLayer,
  SceneObject3D,
  StudioConfig,
  TimelineKeyframe,
  WorkspaceMode,
} from '../types/studio';
import {
  ALLOWED_RPC_METHODS,
  GLYPHART_API_VERSION,
  installGlyphArtAiApi,
  GLYPHFORGE_API_VERSION,
  createGlyphForgeApi,
  installGlyphForgeAiApi,
  createGlyphArtApi,
  type GlyphArtAutomationHooks,
  type GlyphArtPublicApi,
  type GlyphArtRpcResponse,
} from '../utils/aiAutomationApi';
import { parseGlyphProject } from '../utils/projectCodec';

interface MinimalReadable {
  on(event: 'data', listener: (chunk: Uint8Array | string) => void): void;
  on(event: 'end', listener: () => void): void;
}

interface MinimalWritable {
  write(chunk: string): boolean;
  end(): void;
}

interface MinimalChildProcess {
  stdin: MinimalWritable | null;
  stdout: MinimalReadable | null;
  stderr: MinimalReadable | null;
  kill(): boolean;
  on(event: 'error', listener: (err: Error) => void): void;
  on(event: 'close', listener: (code: number | null) => void): void;
}

interface ChildProcessModule {
  spawn(
    command: string,
    args: string[],
    options: { stdio?: ['pipe', 'pipe', 'pipe'] }
  ): MinimalChildProcess;
}

interface JsonRpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

type MessageListener = (event: MessageEvent) => void;

interface MockWindow {
  __GLYPHART__?: GlyphArtPublicApi;
  /** Deprecated alias (accessor installed by installGlyphArtAiApi). */
  __GLYPHFORGE__?: GlyphArtPublicApi;
  addEventListener(type: string, listener: MessageListener): void;
  removeEventListener(type: string, listener: MessageListener): void;
  location: { origin: string };
  dispatchMessage(
    data: unknown,
    source?: { postMessage: (msg: unknown, targetOrigin: string) => void },
    origin?: string
  ): void;
  listenerCount(): number;
}

function createMockWindow(): MockWindow {
  const listeners = new Set<MessageListener>();
  return {
    location: { origin: 'https://studio.test' },
    addEventListener(type: string, listener: MessageListener) {
      if (type === 'message') listeners.add(listener);
    },
    removeEventListener(type: string, listener: MessageListener) {
      if (type === 'message') listeners.delete(listener);
    },
    dispatchMessage(
      data: unknown,
      source?: { postMessage: (msg: unknown, targetOrigin: string) => void },
      origin = 'https://studio.test'
    ) {
      // Security hardening: events carry the sender origin (default: same-origin as the mock window).
      const evt = { data, source: source ?? null, origin } as unknown as MessageEvent;
      for (const listener of listeners) {
        listener(evt);
      }
    },
    listenerCount() {
      return listeners.size;
    },
  };
}

function createStudioHarness() {
  let workspace: WorkspaceMode = 'studio';
  let config: StudioConfig = {
    ...DEFAULT_CONFIG,
    colors: [...DEFAULT_CONFIG.colors] as [string, string, string, string],
    layers: [],
  };
  let sceneObjects: SceneObject3D[] = [];
  let keyframes: TimelineKeyframe[] = [];
  let timelineDuration = 8;
  let objCounter = 0;

  const hooks: GlyphArtAutomationHooks = {
    getState: () => ({
      workspace,
      config,
      sceneObjects,
      keyframes,
      timelineDuration,
    }),
    setConfig: (patch) => {
      config = { ...config, ...patch };
    },
    setWorkspace: (mode) => {
      workspace = mode;
    },
    applyTemplate: (templateId) => {
      const found = TEMPLATES.find((t) => t.id === templateId);
      if (!found) return false;
      config = { ...config, ...found.config };
      return true;
    },
    selectSculpture: (sculptureId: BuiltInSculptureId) => {
      config = { ...config, scene: 'model_3d', builtInSculpture: sculptureId };
      return true;
    },
    add3DObject: (obj) => {
      objCounter += 1;
      const created: SceneObject3D = {
        id: obj.id ?? `obj_${objCounter}`,
        name: obj.name ?? `Object ${objCounter}`,
        kind: obj.kind ?? 'sphere',
        position: obj.position ?? [0, 0, 0],
        rotation: obj.rotation ?? [0, 0, 0],
        scale: obj.scale ?? [1, 1, 1],
        color: obj.color ?? '#38bdf8',
        emissive: obj.emissive ?? false,
        ...(obj.text !== undefined ? { text: obj.text } : {}),
        ...(obj.svgMarkup !== undefined ? { svgMarkup: obj.svgMarkup } : {}),
      };
      sceneObjects = [...sceneObjects, created];
      return created;
    },
    setSceneObjects: (objects) => {
      sceneObjects = [...objects];
    },
    extrudeSvg: (name, svgMarkup, color) => {
      objCounter += 1;
      sceneObjects = [
        ...sceneObjects,
        {
          id: `svg_${objCounter}`,
          name,
          kind: 'svg3d',
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: color ?? '#38bdf8',
          emissive: false,
          svgMarkup,
        },
      ];
      return true;
    },
    setGlslShader: (code, enable = true) => {
      config = {
        ...config,
        customShader: { enabled: enable, code },
      };
      return { ok: true, error: null, line: null };
    },
    setLayers: (layers: CompositorLayer[]) => {
      config = { ...config, layers: [...layers] };
    },
    setKeyframes: (kfs, duration) => {
      keyframes = [...kfs];
      if (duration !== undefined) timelineDuration = duration;
    },
    loadGlyphProject: (rawJson) => {
      const parsed = parseGlyphProject(rawJson);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      config = parsed.project.config;
      sceneObjects = parsed.project.sceneObjects;
      keyframes = parsed.project.timeline.keyframes;
      timelineDuration = parsed.project.timeline.duration;
      return { ok: true };
    },
    exportGlyphProject: (): GlyphProjectFile => ({
      format: 'glyphart-project',
      version: GLYPH_PROJECT_VERSION,
      name: 'Harness Project',
      savedAt: 1700000000000,
      config,
      timeline: { duration: timelineDuration, keyframes },
      sceneObjects,
      paint: null,
      nodeGraph: null,
    }),
    capturePng: () => 'data:image/png;base64,iVBORw0KGgo=',
    captureSvg: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>',
    captureTxt: () => '@@@###***\n...:::---',
    captureAnsi: (cols = 40, rows = 10, includeBg = false) =>
      `\x1b[38;2;56;189;248m${includeBg ? '\x1b[48;2;10;10;15m' : ''}GLYPH_${cols}x${rows}\x1b[0m\n`,
  };

  return { hooks };
}

describe('AI Automation Browser API (window.__GLYPHART__ & postMessage RPC)', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  let mockWin: MockWindow;

  beforeEach(() => {
    mockWin = createMockWindow();
    (globalThis as { window?: unknown }).window = mockWin;
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('installs window.__GLYPHART__, exposes full capabilities, executes studio actions, and cleans up on uninstall()', () => {
    const { hooks } = createStudioHarness();
    const uninstall = installGlyphArtAiApi(hooks);

    const api = mockWin.__GLYPHART__;
    expect(api).toBeDefined();
    expect(api?.version).toBe(GLYPHART_API_VERSION);
    expect(mockWin.listenerCount()).toBe(1);

    // 1. listCapabilities()
    const caps = api!.listCapabilities();
    expect(caps.version).toBe('5.6.0');
    expect(caps.scenes).toHaveLength(9);
    expect(caps.renderStyles).toHaveLength(5);
    expect(caps.blendModes).toHaveLength(5);
    expect(caps.sculptures).toHaveLength(16);
    expect(caps.svgIcons).toHaveLength(16);
    expect(caps.onlineModels).toHaveLength(12);
    expect(caps.templates).toHaveLength(60);
    expect(caps.templateCategories).toHaveLength(8);
    expect(caps.methods).toEqual(ALLOWED_RPC_METHODS);

    // 2. setConfig & setWorkspace
    api!.setConfig({ renderStyle: 'halftone', bloom: 0.82, kineticText: 'AI_HUB' });
    api!.setWorkspace('glsl');
    expect(api!.getState().config.renderStyle).toBe('halftone');
    expect(api!.getState().config.bloom).toBeCloseTo(0.82, 4);
    expect(api!.getState().config.kineticText).toBe('AI_HUB');
    expect(api!.getState().workspace).toBe('glsl');

    // 3. applyTemplate (valid + invalid)
    expect(api!.applyTemplate('nat_wolf_alpha')).toBe(true);
    expect(api!.getState().config.builtInSculpture).toBe('wolf_lowpoly');
    expect(api!.applyTemplate('does_not_exist_tpl')).toBe(false);

    // 4. selectSculpture (valid + invalid)
    expect(api!.selectSculpture('cyber_skull')).toBe(true);
    expect(api!.getState().config.builtInSculpture).toBe('cyber_skull');
    expect(api!.selectSculpture('invalid_sculpture' as BuiltInSculptureId)).toBe(false);

    // 5. add3DObject, extrudeSvg, clear3DObjects
    const sphere = api!.add3DObject({ name: 'Orb', kind: 'sphere', color: '#a855f7' });
    expect(sphere.kind).toBe('sphere');
    expect(
      api!.extrudeSvg(
        'LogoMark',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10 H90 V90 H10 Z"/></svg>',
        '#38bdf8'
      )
    ).toBe(true);
    expect(api!.extrudeSvg('BadSvg', 'not-svg-markup')).toBe(false);
    expect(api!.getState().sceneObjects).toHaveLength(2);
    api!.clear3DObjects();
    expect(api!.getState().sceneObjects).toHaveLength(0);

    // 6. setGlslShader, setLayers (max 5 cap), setKeyframes
    const glslOk = api!.setGlslShader(
      'void mainImage(out vec4 fragColor, in vec2 fragCoord){ fragColor = vec4(1.0); }',
      true
    );
    expect(glslOk.ok).toBe(true);
    expect(api!.setGlslShader('   ').ok).toBe(false);

    const sevenLayers: CompositorLayer[] = Array.from({ length: 7 }, (_, i) => ({
      id: `l_${i}`,
      name: `Layer ${i}`,
      enabled: true,
      scene: 'curl_aurora',
      opacity: 0.4,
      blendMode: 'screen',
      scale: 1.0,
      speed: 1.0,
    }));
    api!.setLayers(sevenLayers);
    expect(api!.getState().config.layers).toHaveLength(5);

    api!.setKeyframes([], 12);
    expect(api!.getState().timelineDuration).toBe(12);

    // 7. exportGlyphProject & loadGlyphProject round-trip + captures
    const exported = api!.exportGlyphProject();
    expect(exported.format).toBe('glyphart-project');
    const loadRes = api!.loadGlyphProject(JSON.stringify(exported));
    expect(loadRes.ok).toBe(true);
    expect(api!.loadGlyphProject('{invalid-json').ok).toBe(false);

    expect(api!.capturePng()).toContain('data:image/png;base64,');
    expect(api!.captureSvg()).toContain('<svg');
    expect(api!.captureTxt()).toContain('@@@');
    expect(api!.captureAnsi(80, 24, true)).toContain('\x1b[48;2;');

    // 8. uninstall() cleanup
    uninstall();
    expect(mockWin.__GLYPHART__).toBeUndefined();
    expect(mockWin.__GLYPHFORGE__).toBeUndefined();
    expect(mockWin.listenerCount()).toBe(0);
  });

  it('keeps window.__GLYPHFORGE__ as a deprecated alias that warns once and is removed on uninstall()', () => {
    const { hooks } = createStudioHarness();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const uninstall = installGlyphArtAiApi(hooks);
    try {
      expect(warn).not.toHaveBeenCalled();
      expect(mockWin.__GLYPHFORGE__).toBe(mockWin.__GLYPHART__);
      expect(mockWin.__GLYPHFORGE__).toBe(mockWin.__GLYPHART__);
      expect(warn).toHaveBeenCalledTimes(1);
      expect((warn.mock.calls[0] ?? []).join(' ')).toContain('deprecated');
    } finally {
      uninstall();
      warn.mockRestore();
    }
    expect(mockWin.__GLYPHFORGE__).toBeUndefined();
  });

  it('keeps the deprecated GlyphForge* function aliases exported', () => {
    expect(installGlyphForgeAiApi).toBe(installGlyphArtAiApi);
    expect(createGlyphForgeApi).toBe(createGlyphArtApi);
    expect(GLYPHFORGE_API_VERSION).toBe(GLYPHART_API_VERSION);
  });

  it('handles allowlisted postMessage RPC calls safely and blocks disallowed methods', () => {
    const { hooks } = createStudioHarness();
    const uninstall = installGlyphArtAiApi(hooks);

    const replies: GlyphArtRpcResponse[] = [];
    const mockSource = {
      postMessage: (msg: unknown) => {
        replies.push(msg as GlyphArtRpcResponse);
      },
    };

    // Allowed method: listCapabilities
    mockWin.dispatchMessage(
      { type: 'glyphforge:call', id: 'rpc-1', method: 'listCapabilities', args: [] },
      mockSource
    );
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ type: 'glyphforge:result', id: 'rpc-1', ok: true });
    expect((replies[0].result as { templates: unknown[] }).templates).toHaveLength(60);

    // Allowed method with args: applyTemplate
    mockWin.dispatchMessage(
      { type: 'glyphforge:call', id: 'rpc-2', method: 'applyTemplate', args: ['scifi_saturn_rings'] },
      mockSource
    );
    expect(replies[1]).toEqual({
      type: 'glyphforge:result',
      id: 'rpc-2',
      ok: true,
      result: true,
    });

    // Blocked dangerous methods: eval, constructor, __proto__
    for (const badMethod of ['eval', 'constructor', '__proto__', 'unknownMethod']) {
      mockWin.dispatchMessage(
        { type: 'glyphforge:call', id: `bad-${badMethod}`, method: badMethod, args: ['alert(1)'] },
        mockSource
      );
      const last = replies[replies.length - 1];
      expect(last.ok).toBe(false);
      expect(last.id).toBe(`bad-${badMethod}`);
      expect(last.error).toContain('not allowed');
    }

    // Invalid args (non-array)
    mockWin.dispatchMessage(
      { type: 'glyphforge:call', id: 'bad-args', method: 'setConfig', args: { bloom: 0.9 } },
      mockSource
    );
    expect(replies[replies.length - 1]).toMatchObject({
      type: 'glyphforge:result',
      id: 'bad-args',
      ok: false,
    });

    // Unrelated postMessage ignored
    const beforeIgnored = replies.length;
    mockWin.dispatchMessage({ type: 'other:event', foo: 'bar' }, mockSource);
    expect(replies).toHaveLength(beforeIgnored);

    uninstall();
  });

  it('capturePng / captureSvg accept an optional { transparent: true } (API 5.6.0, ADR-010), backwards compatible', () => {
    const { hooks } = createStudioHarness();
    const capturePng = vi.fn(hooks.capturePng);
    const captureSvg = vi.fn(hooks.captureSvg);
    const uninstall = installGlyphArtAiApi({ ...hooks, capturePng, captureSvg });
    const api = mockWin.__GLYPHART__!;

    void api.capturePng();
    expect(capturePng).toHaveBeenLastCalledWith();
    void api.capturePng({ transparent: true });
    expect(capturePng).toHaveBeenLastCalledWith({ transparent: true });
    // Anything but an explicit true is ignored (untrusted callers).
    void api.capturePng({ transparent: 'yes' } as unknown as { transparent: boolean });
    expect(capturePng).toHaveBeenLastCalledWith();

    const replies: GlyphArtRpcResponse[] = [];
    const src = { postMessage: (msg: unknown) => void replies.push(msg as GlyphArtRpcResponse) };
    mockWin.dispatchMessage({ type: 'glyphart:call', id: 't1', method: 'captureSvg', args: [{ transparent: true }] }, src);
    expect(captureSvg).toHaveBeenLastCalledWith({ transparent: true });
    mockWin.dispatchMessage({ type: 'glyphart:call', id: 't2', method: 'captureSvg', args: [] }, src);
    expect(captureSvg).toHaveBeenLastCalledWith();
    mockWin.dispatchMessage({ type: 'glyphart:call', id: 't3', method: 'capturePng', args: [{ transparent: 1, __proto__: {} }] }, src);
    expect(capturePng).toHaveBeenLastCalledWith();
    expect(replies.map((r) => r.ok)).toEqual([true, true, true]);
    uninstall();
  });
});

describe('@glyphart/mcp-bridge (12 Tools + Resources) Stdio Integration', () => {
  it('exposes all 12 tools, MCP resources, and executes the tools via real JSON-RPC stdio', async () => {
    const cpSpecifier = 'node:child_process';
    const { spawn } = (await import(/* @vite-ignore */ cpSpecifier)) as ChildProcessModule;
    const serverPath = decodeURIComponent(
      new URL('../../packages/mcp-bridge/server.mjs', import.meta.url).pathname
    );

    const child = spawn('node', [serverPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const waiters = new Map<number, (resp: JsonRpcResponse) => void>();
    const decoder = new TextDecoder();
    let stdoutBuf = '';
    let stderrText = '';

    child.stdout?.on('data', (chunk) => {
      stdoutBuf += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
      let nlIdx = stdoutBuf.indexOf('\n');
      while (nlIdx !== -1) {
        const line = stdoutBuf.slice(0, nlIdx).trim();
        stdoutBuf = stdoutBuf.slice(nlIdx + 1);
        if (line) {
          const parsed = JSON.parse(line) as JsonRpcResponse;
          if (typeof parsed.id === 'number') {
            const resolver = waiters.get(parsed.id);
            if (resolver) {
              waiters.delete(parsed.id);
              resolver(parsed);
            }
          }
        }
        nlIdx = stdoutBuf.indexOf('\n');
      }
    });

    child.stderr?.on('data', (chunk) => {
      stderrText += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    });

    let nextId = 1;
    const rpcCall = (
      method: string,
      params?: Record<string, unknown>
    ): Promise<JsonRpcResponse> => {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.delete(id);
          reject(new Error(`Timeout waiting for JSON-RPC response id=${id} (${method})`));
        }, 5000);

        waiters.set(id, (resp) => {
          clearTimeout(timer);
          resolve(resp);
        });

        const payload = JSON.stringify({
          jsonrpc: '2.0',
          id,
          method,
          ...(params !== undefined ? { params } : {}),
        });
        child.stdin?.write(`${payload}\n`);
      });
    };

    const callToolJson = async <T,>(
      name: string,
      args: Record<string, unknown> = {}
    ): Promise<T> => {
      const res = await rpcCall('tools/call', { name, arguments: args });
      expect(res.error, `Tool ${name} returned RPC error`).toBeUndefined();
      expect((res.result as { isError?: boolean } | undefined)?.isError).toBeUndefined();
      const text = (res.result?.content as { type: string; text: string }[] | undefined)?.[0]?.text;
      expect(text, `Tool ${name} returned empty content`).toBeTruthy();
      return JSON.parse(text ?? '{}') as T;
    };

    try {
      // 1. initialize
      const initRes = await rpcCall('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'vitest-ai-mcp', version: '1.0.0' },
      });
      expect(initRes.error).toBeUndefined();
      expect(initRes.result?.serverInfo).toEqual({
        name: '@glyphart/mcp-bridge',
        version: '6.0.0',
      });
      expect(
        (initRes.result?.capabilities as { resources?: unknown } | undefined)?.resources
      ).toBeDefined();

      // 2. tools/list -> all 12 tools (v6.0 includes live_studio_status & live_studio_call)
      const toolsRes = await rpcCall('tools/list');
      const tools = (toolsRes.result?.tools as { name: string }[] | undefined) ?? [];
      expect(tools).toHaveLength(12);
      const toolNames = tools.map((t) => t.name);
      expect(toolNames).toEqual(
        expect.arrayContaining([
          'list_scenes',
          'create_preset_url',
          'validate_glsl_shader',
          'generate_embed_tag',
          'list_sculptures_and_assets',
          'list_templates',
          'compose_glyph_project',
          'generate_ansi_banner',
          'inspect_glyph_project',
          'get_ai_automation_guide',
          'live_studio_status',
          'live_studio_call',
        ])
      );

      // 3. resources/list & resources/read
      const resList = await rpcCall('resources/list');
      const resources = (resList.result?.resources as { uri: string }[] | undefined) ?? [];
      expect(resources.length).toBeGreaterThanOrEqual(4);
      const readTemplates = await rpcCall('resources/read', {
        uri: 'glyphart://catalog/templates',
      });
      // Legacy glyphforge:// URIs remain readable as aliases.
      const readLegacy = await rpcCall('resources/read', {
        uri: 'glyphforge://catalog/templates',
      });
      expect(readLegacy.error).toBeUndefined();
      expect(readTemplates.error).toBeUndefined();
      const readText = (
        readTemplates.result?.contents as { uri: string; text: string }[] | undefined
      )?.[0]?.text;
      const readData = JSON.parse(readText ?? '{}') as { total: number };
      expect(readData.total).toBe(60);

      // 4. list_sculptures_and_assets
      const assets = await callToolJson<{
        counts: { sculptures: number; svgIcons: number; onlineModels: number };
        sculptures: { id: string }[];
        svgIcons: { id: string; svgMarkup: string }[];
        onlineModels: { id: string; url: string }[];
      }>('list_sculptures_and_assets');
      expect(assets.counts).toMatchObject({ sculptures: 16, svgIcons: 16, onlineModels: 12 });
      expect(assets.sculptures).toHaveLength(16);
      expect(assets.svgIcons).toHaveLength(16);
      expect(assets.onlineModels).toHaveLength(12);

      // 5. list_templates (all 60 + filtered)
      const allTpls = await callToolJson<{
        total: number;
        matched: number;
        categories: string[];
        templates: { id: string; category: string; renderStyle: string }[];
      }>('list_templates');
      expect(allTpls.total).toBe(60);
      expect(allTpls.matched).toBe(60);
      expect(allTpls.categories).toHaveLength(8);

      const filteredTpls = await callToolJson<{
        matched: number;
        templates: { category: string; renderStyle: string }[];
      }>('list_templates', { category: 'Animali & Natura', renderStyle: 'braille_dots' });
      expect(filteredTpls.matched).toBeGreaterThanOrEqual(1);
      for (const tpl of filteredTpls.templates) {
        expect(tpl.category).toBe('Animali & Natura');
        expect(tpl.renderStyle).toBe('braille_dots');
      }

      // 6. compose_glyph_project
      const composed = await callToolJson<{
        project: GlyphProjectFile;
        projectJson: string;
        hash: string;
        url: string;
        validation: { valid: boolean; warnings: string[]; glslValidation: { valid: boolean } | null };
      }>('compose_glyph_project', {
        name: 'Cyber Dragon Showcase',
        scene: 'model_3d',
        builtInSculpture: 'dragon_coil',
        renderStyle: 'braille_dots',
        colors: ['#1e1b4b', '#38bdf8', '#a855f7', '#ffffff'],
        bloom: 0.78,
        trails: 0.42,
        glitch: 0.15,
        seamlessLoop: true,
        loopDuration: 8,
        layers: [
          { name: 'Aurora BG', scene: 'curl_aurora', blendMode: 'screen', opacity: 0.4 },
          { name: 'Ribbons FX', scene: 'ribbons', blendMode: 'add', opacity: 0.3 },
        ],
        sceneObjects: [
          { name: 'Orbit Ring', kind: 'torus', position: [0, 0.5, 0], color: '#38bdf8', emissive: true },
        ],
        keyframes: [
          { time: 0, easing: 'linear', label: 'Start', values: { bloom: 0.4 } },
          { time: 4, easing: 'easeInOut', label: 'Peak', values: { bloom: 0.9 } },
        ],
        timelineDuration: 8,
        customShaderCode:
          'void mainImage(out vec4 fragColor, in vec2 fragCoord) { vec2 uv = fragCoord / iResolution.xy; fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0); }',
      });

      expect(composed.validation.valid).toBe(true);
      expect(composed.validation.glslValidation?.valid).toBe(true);
      expect(composed.hash.startsWith('#preset=')).toBe(true);
      expect(composed.url).toContain(composed.hash);

      // Verify projectJson is 100% compatible with GlyphArt's own parseGlyphProject() codec!
      const parsedBack = parseGlyphProject(composed.projectJson);
      expect(parsedBack.ok).toBe(true);
      if (parsedBack.ok) {
        expect(parsedBack.project.name).toBe('Cyber Dragon Showcase');
        expect(parsedBack.project.config.builtInSculpture).toBe('dragon_coil');
        expect(parsedBack.project.config.layers).toHaveLength(2);
        expect(parsedBack.project.sceneObjects).toHaveLength(1);
        expect(parsedBack.project.timeline.keyframes).toHaveLength(2);
      }

      // Verify #preset= hash decodes with decodeConfigFromHash()
      const decodedHash = decodeConfigFromHash(composed.hash);
      expect(decodedHash?.scene).toBe('model_3d');
      expect(decodedHash?.builtInSculpture).toBe('dragon_coil');

      // 7. inspect_glyph_project (v5.0 .glyph + legacy + invalid)
      const inspected = await callToolJson<{
        valid: boolean;
        format: string;
        summary: {
          scene: string;
          builtInSculpture: string;
          layerCount: number;
          keyframeCount: number;
          sceneObjectCount: number;
          customShader: { enabled: boolean; valid: boolean };
        };
      }>('inspect_glyph_project', { rawJson: composed.projectJson });
      expect(inspected.valid).toBe(true);
      expect(inspected.format).toBe('glyphart-project');
      expect(inspected.summary.scene).toBe('model_3d');
      expect(inspected.summary.builtInSculpture).toBe('dragon_coil');
      expect(inspected.summary.layerCount).toBe(2);
      expect(inspected.summary.keyframeCount).toBe(2);
      expect(inspected.summary.sceneObjectCount).toBe(1);
      expect(inspected.summary.customShader.enabled).toBe(true);
      expect(inspected.summary.customShader.valid).toBe(true);

      const inspectedLegacy = await callToolJson<{ valid: boolean; format: string }>(
        'inspect_glyph_project',
        { rawJson: JSON.stringify({ scene: 'ribbons', cellSize: 8 }) }
      );
      expect(inspectedLegacy.valid).toBe(true);
      expect(inspectedLegacy.format).toBe('legacy-studio-config');

      const inspectedInvalid = await callToolJson<{ valid: boolean; errors: string[] }>(
        'inspect_glyph_project',
        { rawJson: 'not valid json' }
      );
      expect(inspectedInvalid.valid).toBe(false);
      expect(inspectedInvalid.errors.length).toBeGreaterThan(0);

      // 8. generate_ansi_banner
      const ansiRes = await callToolJson<{
        ansi: string;
        plainText: string;
        cols: number;
        rows: number;
        includeBg: boolean;
        byteLength: number;
      }>('generate_ansi_banner', {
        text: 'GLYPH',
        paletteId: 'glyphart_cosmic',
        width: 48,
        height: 11,
        includeBg: true,
      });
      expect(ansiRes.cols).toBe(48);
      expect(ansiRes.rows).toBe(11);
      expect(ansiRes.includeBg).toBe(true);
      expect(ansiRes.ansi).toContain('\x1b[38;2;');
      expect(ansiRes.ansi).toContain('\x1b[48;2;');
      expect(ansiRes.ansi).toContain('\x1b[0m\n');
      expect(ansiRes.plainText.split('\n')).toHaveLength(11);
      expect(ansiRes.byteLength).toBeGreaterThan(100);

      // 9. get_ai_automation_guide
      const guide = await callToolJson<{
        version: string;
        browserApi: { globalObject: string; methods: unknown[] };
        postMessageRpc: { requestFormat: { type: string } };
        glyphSchema: { format: string };
        mcpTools: unknown[];
        recipes: unknown[];
      }>('get_ai_automation_guide', { topic: 'all' });
      expect(guide.version).toBe('6.0.0');
      expect(guide.browserApi.globalObject).toBe('window.__GLYPHART__');
      expect(guide.browserApi.methods.length).toBe(18);
      expect(guide.postMessageRpc.requestFormat.type).toBe('glyphart:call');
      expect(guide.glyphSchema.format).toBe('glyphart-project');
      expect(guide.mcpTools).toHaveLength(12);
      expect(guide.recipes.length).toBeGreaterThanOrEqual(3);

      expect(stderrText).toBe('');
    } finally {
      child.stdin?.end();
      child.kill();
    }
  });
});
