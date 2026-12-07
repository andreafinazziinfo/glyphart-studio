/**
 * Security hardening regression tests (audit "Fase 0"): config validation, export escaping,
 * postMessage origin checks, import size limits, CLI ANSI sanitisation.
 * Payloads come from the audit reproductions (/tmp/sec-audit: exp.ts, evil.glyph, esc.glyph).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  MAX_PRESET_HASH_CHARS,
  decodeConfigFromHash,
  encodeConfigToHash,
} from '../data/presets';
import { TEMPLATES } from '../data/templates';
import type { StudioConfig } from '../types/studio';
import {
  LIMITS,
  SCENE_IDS,
  cleanText,
  sanitizeStudioConfigPatch,
  stripShaderActivation,
} from '../utils/configValidation';
import {
  escapeHtml,
  generateHtmlExport,
  generateReactExport,
  generateWebComponentEmbed,
  safeLabel,
  safeScriptJson,
} from '../utils/codeExporter';
import {
  mergeStudioConfig,
  parseGlyphProject,
  serializeGlyphProject,
} from '../utils/projectCodec';
import {
  getPostMessageAllowedOrigins,
  installGlyphForgeAiApi,
  normalizeOrigin,
  setPostMessageAllowedOrigins,
  type GlyphForgeAutomationHooks,
} from '../utils/aiAutomationApi';
import { GLYPH_PROJECT_VERSION } from '../types/project';

const dynamicImport = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;

const b64 = (obj: unknown): string => btoa(unescape(encodeURIComponent(JSON.stringify(obj))));

const EVIL_SCENE = '</title><script>alert(document.domain)</script>';
const EVIL_TEXT = '</script><img src=x onerror=alert(2)>';

describe('config validation (mergeStudioConfig / sanitizeStudioConfigPatch)', () => {
  it('all 60 built-in templates pass validation UNCHANGED (nothing dropped, clamped or rewritten)', () => {
    expect(TEMPLATES).toHaveLength(60);
    for (const tpl of TEMPLATES) {
      expect(sanitizeStudioConfigPatch(tpl.config), `template ${tpl.id}`).toEqual(tpl.config);
      // identical to the legacy (pre-hardening) merge algorithm
      const legacy: StudioConfig = {
        ...DEFAULT_CONFIG,
        ...tpl.config,
        colors: (tpl.config.colors ?? DEFAULT_CONFIG.colors) as StudioConfig['colors'],
        audioRouting: { ...DEFAULT_CONFIG.audioRouting, ...tpl.config.audioRouting },
        pose: { ...DEFAULT_CONFIG.pose, ...tpl.config.pose },
        overlay: { ...DEFAULT_CONFIG.overlay, ...tpl.config.overlay },
        customShader: { ...DEFAULT_CONFIG.customShader, ...tpl.config.customShader },
      };
      expect(mergeStudioConfig(tpl.config), `template ${tpl.id}`).toEqual(legacy);
    }
  });

  it('DEFAULT_CONFIG, .glyph round-trip and #preset round-trip are lossless', () => {
    expect(sanitizeStudioConfigPatch(DEFAULT_CONFIG)).toEqual(DEFAULT_CONFIG);
    expect(mergeStudioConfig(DEFAULT_CONFIG)).toEqual(DEFAULT_CONFIG);

    const cfg = mergeStudioConfig({ ...TEMPLATES[7].config, kineticText: 'ROUND TRIP' });
    const raw = serializeGlyphProject({
      format: 'glyphforge-project',
      version: GLYPH_PROJECT_VERSION,
      name: 'rt',
      savedAt: 1,
      config: cfg,
      timeline: { duration: 8, keyframes: [] },
      sceneObjects: [],
      paint: null,
      nodeGraph: null,
    });
    const parsed = parseGlyphProject(raw);
    expect(parsed.ok && parsed.project.config).toEqual(cfg);

    const hash = `#preset=${encodeConfigToHash(cfg)}`;
    expect(hash.length).toBeLessThan(MAX_PRESET_HASH_CHARS);
    expect(mergeStudioConfig(decodeConfigFromHash(hash))).toEqual(cfg);
  });

  it('audit payload: evil scene / kineticText / colors are rejected or neutralised', () => {
    const evil = {
      scene: EVIL_SCENE,
      kineticText: EVIL_TEXT,
      colors: ['"><img src=x onerror=alert(1)>', '#fff', '#fff', '#fff'],
      renderStyle: 'x"><script>1</script>',
      paletteId: '"><svg onload=alert(1)>',
      customFontName: '<b>"x"</b>',
    };
    const merged = mergeStudioConfig(evil as unknown as Partial<StudioConfig>);
    expect(merged.scene).toBe(DEFAULT_CONFIG.scene);
    expect(merged.renderStyle).toBe(DEFAULT_CONFIG.renderStyle);
    expect(merged.colors).toEqual(DEFAULT_CONFIG.colors);
    expect(merged.paletteId).toBe(DEFAULT_CONFIG.paletteId);
    expect(merged.customFontName).not.toMatch(/[<>"]/);
    // kineticText is free text by design: kept, but must be escaped by every exporter (see below)
    expect(merged.kineticText).toBe(EVIL_TEXT);
  });

  it('every enum field falls back to the default when invalid; every scene id is accepted', () => {
    for (const scene of SCENE_IDS) {
      expect(mergeStudioConfig({ scene }).scene).toBe(scene);
    }
    const bad = {
      scene: 'nope',
      renderStyle: 1,
      rampId: {},
      fontId: null,
      colorMode: 'x',
      aspectRatio: '4:3',
      builtInSculpture: '__proto__',
    };
    expect(mergeStudioConfig(bad as unknown as Partial<StudioConfig>)).toEqual(DEFAULT_CONFIG);
  });

  it('clamps numbers, rejects NaN/Infinity/strings, drops unknown & prototype keys, limits strings', () => {
    const merged = mergeStudioConfig({
      speed: 1e9,
      cellSize: -50,
      bloom: Number.POSITIVE_INFINITY,
      glow: '3' as unknown as number,
      kineticText: 'A'.repeat(10_000) + '\u001b[2J\u0007',
      customRamp: '\u0000\u0001',
      ['__proto__' as keyof StudioConfig]: { polluted: true } as never,
      constructor: 'x' as never,
      unknownKey: 1 as never,
    } as Partial<StudioConfig>);
    expect(merged.speed).toBe(20);
    expect(merged.cellSize).toBe(2);
    expect(merged.bloom).toBe(DEFAULT_CONFIG.bloom);
    expect(merged.glow).toBe(DEFAULT_CONFIG.glow);
    expect(merged.kineticText.length).toBe(LIMITS.MAX_KINETIC_TEXT);
    // eslint-disable-next-line no-control-regex
    expect(merged.kineticText).not.toMatch(/[\u0000-\u001f]/);
    expect(merged.customRamp).toBe(DEFAULT_CONFIG.customRamp);
    expect(Object.keys(merged).sort()).toEqual(Object.keys(DEFAULT_CONFIG).sort());
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('validates nested objects and layers', () => {
    const merged = mergeStudioConfig({
      pose: { preset: 'evil', headYaw: 99, cameraFov: 'x' },
      overlay: { enabled: 'yes', scene: 'zzz', blendMode: 'add', opacity: 7 },
      audioRouting: { bass: 'rm -rf', mid: 'bloom' },
      layers: [
        { id: 'ok', name: 'A\u001b[31m', enabled: true, scene: 'ribbons', opacity: 2, blendMode: 'add', scale: 1, speed: 1 },
        { id: '"><x', name: 'bad id', enabled: true, scene: 'ribbons', opacity: 1, blendMode: 'add', scale: 1, speed: 1 },
        { id: 'bad_scene', name: 'x', enabled: true, scene: '</script>', opacity: 1, blendMode: 'add', scale: 1, speed: 1 },
        'junk',
        ...Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, name: 'n', enabled: true, scene: 'ribbons', opacity: 1, blendMode: 'add', scale: 1, speed: 1 })),
      ],
    } as unknown as Partial<StudioConfig>);
    expect(merged.pose.preset).toBe(DEFAULT_CONFIG.pose.preset);
    expect(merged.pose.headYaw).toBe(2);
    expect(merged.pose.cameraFov).toBe(DEFAULT_CONFIG.pose.cameraFov);
    expect(merged.overlay.enabled).toBe(false);
    expect(merged.overlay.scene).toBe(DEFAULT_CONFIG.overlay.scene);
    expect(merged.overlay.opacity).toBe(1);
    expect(merged.audioRouting.bass).toBe(DEFAULT_CONFIG.audioRouting.bass);
    expect(merged.audioRouting.mid).toBe('bloom');
    expect(merged.layers).toHaveLength(5); // 8 inspected, 3 invalid dropped
    expect(mergeStudioConfig({ layers: Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, name: 'n', enabled: true, scene: 'ribbons', opacity: 1, blendMode: 'add', scale: 1, speed: 1 })) as never }).layers).toHaveLength(LIMITS.MAX_LAYERS);
    expect(merged.layers[0]).toMatchObject({ id: 'ok', name: 'A[31m', opacity: 1 });
    expect(merged.layers.some((l) => l.id.includes('"') || l.scene === ('</script>' as never))).toBe(false);
  });

  it('caps #preset hashes at 64 KB and rejects non-object payloads', () => {
    const big = `#preset=${b64({ kineticText: 'x'.repeat(80 * 1024) })}`;
    expect(big.length).toBeGreaterThan(MAX_PRESET_HASH_CHARS);
    expect(decodeConfigFromHash(big)).toBeNull();
    expect(decodeConfigFromHash(`#preset=${b64([1, 2, 3])}`)).toBeNull();
    expect(decodeConfigFromHash(`#preset=${b64('str')}`)).toBeNull();
    expect(decodeConfigFromHash(`#preset=${b64({ scene: 'ribbons' })}`)).toEqual({ scene: 'ribbons' });
  });

  it('rejects oversized .glyph payloads and sanitises project names (evil.glyph / esc.glyph)', () => {
    const huge = `{"format":"glyphforge-project","version":1,"name":"${'a'.repeat(LIMITS.MAX_GLYPH_BYTES + 1)}"}`;
    const res = parseGlyphProject(huge);
    expect(res.ok).toBe(false);

    const evil = parseGlyphProject(
      '{"format":"glyphforge-project","version":1,"name":"</title><script>alert(1)</script>","config":{"sceneId":"x\\"><script>1</script>","colors":["\\"><img src=x onerror=alert(1)>"]}}'
    );
    expect(evil.ok).toBe(true);
    if (evil.ok) {
      expect(evil.project.config.colors).toEqual(DEFAULT_CONFIG.colors);
      expect(Object.keys(evil.project.config)).not.toContain('sceneId');
    }
    const esc = parseGlyphProject(
      '{"format":"glyphforge-project","version":1,"name":"a\\u001b]0;PWNED\\u0007b\\u001b[2Jc","config":{}}'
    );
    expect(esc.ok && esc.project.name).toBe('a]0;PWNEDb[2Jc');
  });

  it('a custom shader from a link is never activated: stripShaderActivation parks the code', () => {
    const code = 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }';
    const sanitized = sanitizeStudioConfigPatch({ scene: 'ribbons', customShader: { enabled: true, code } });
    const { config, pendingShaderCode } = stripShaderActivation(sanitized);
    expect(pendingShaderCode).toBe(code);
    expect(config.customShader).toBeUndefined();
    const merged = mergeStudioConfig(config);
    expect(merged.customShader.enabled).toBe(false);
    expect(merged.customShader.code).toBe(DEFAULT_CONFIG.customShader.code);

    expect(stripShaderActivation(sanitizeStudioConfigPatch({ customShader: { enabled: false, code } })).pendingShaderCode).toBeNull();
    // oversize shader code is dropped entirely
    const huge = sanitizeStudioConfigPatch({ customShader: { enabled: true, code: 'x'.repeat(LIMITS.MAX_SHADER_CHARS + 1) } });
    expect(huge.customShader?.code).toBeUndefined();
  });

  it('cleanText strips control chars and line separators but keeps newlines', () => {
    expect(cleanText('a\u001bb\u0007c\u2028d\u009be\nf', 50)).toBe('abcde\nf'.replace('abcde', 'abcde'));
  });
});

describe('exporters: XSS escaping (audit exp.ts)', () => {
  const evilCfg = (): StudioConfig =>
    ({
      ...DEFAULT_CONFIG,
      // bypass validation on purpose: exporters must be safe even for unvalidated configs
      scene: EVIL_SCENE as never,
      renderStyle: '--><script>alert(3)</script>' as never,
      kineticText: EVIL_TEXT,
      speed: '1"><script>alert(4)</script>' as never,
    }) as StudioConfig;

  it('safeScriptJson escapes <, >, &, U+2028/2029 and stays valid JSON', () => {
    const value = { a: '</script><!-- <img> & \u2028 \u2029', n: 1 };
    const out = safeScriptJson(value);
    expect(out).not.toMatch(/[<>&\u2028\u2029]/);
    expect(out).not.toContain('<!--');
    expect(JSON.parse(out)).toEqual(value);
    expect(safeScriptJson(undefined)).toBe('null');
    expect(safeScriptJson(value, 2)).toContain('\n');
  });

  it('escapeHtml / safeLabel neutralise markup', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&`)).toBe('&#60;a href=&#34;x&#34; onclick=&#39;y&#39;&#62;&#38;');
    expect(safeLabel(EVIL_SCENE)).not.toMatch(/[<>/]/);
    expect(safeLabel('a--b*/c')).not.toMatch(/--|\*\//);
  });

  it('generateHtmlExport / generateWebComponentEmbed / generateReactExport never reflect raw payloads', () => {
    const html = generateHtmlExport(evilCfg());
    expect(html).not.toContain('<title>GlyphArt Studio Export — </title><script>alert');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).not.toContain('alert(document.domain)</script>');
    expect(html).not.toContain('alert(3)</script>');
    expect(html).toMatch(/<title>[^<]*<\/title>/);
    // exactly one title and no stray script injected by the payload
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/<!--[\s\S]*?-->/g)?.every((c) => !c.includes('<script'))).toBe(true);

    const embed = generateWebComponentEmbed(evilCfg());
    expect(embed).not.toContain('<img src=x onerror');
    expect(embed).not.toContain('alert(3)</script>');
    expect(embed).not.toContain('alert(4)</script>');
    expect(embed).not.toContain('alert(document.domain)</script>');
    expect(embed.match(/<script/g)).toHaveLength(1);

    const react = generateReactExport(evilCfg());
    const header = react.slice(0, react.indexOf('*/') + 2);
    expect(header).not.toContain('<script');
    expect(header.slice(0, -2)).not.toContain('*/');
    expect(header).not.toMatch(/[<>]/);
  });

  it('end-to-end audit repro: #preset link -> merge -> HTML export is clean', () => {
    const hash = `#preset=${b64({ scene: EVIL_SCENE, kineticText: EVIL_TEXT })}`;
    const cfg = mergeStudioConfig(decodeConfigFromHash(hash));
    const html = generateHtmlExport(cfg);
    expect(cfg.scene).toBe(DEFAULT_CONFIG.scene);
    expect(html).not.toContain('<img src=x onerror');
    expect(html).not.toContain('alert(document.domain)');
    expect(html.match(/<script/g)?.length).toBe(1);
  });

  it('exports of all templates still contain their config JSON', () => {
    for (const tpl of TEMPLATES.slice(0, 10)) {
      const cfg = mergeStudioConfig(tpl.config);
      const html = generateHtmlExport(cfg);
      expect(html).toContain('const CONFIG = ');
      expect(html).toContain(`Scene: ${cfg.scene}`);
    }
  });
});

describe('postMessage bridge origin policy', () => {
  type Listener = (evt: MessageEvent) => void;
  const originalWindow = (globalThis as { window?: unknown }).window;
  let listeners: Set<Listener>;
  let storage: Map<string, string>;
  const originalStorage = (globalThis as { localStorage?: unknown }).localStorage;

  const hooks = (): GlyphForgeAutomationHooks =>
    ({
      getState: () => ({ workspace: 'studio', config: DEFAULT_CONFIG, sceneObjects: [], keyframes: [], timelineDuration: 8 }),
      setConfig: () => undefined,
    }) as unknown as GlyphForgeAutomationHooks;

  beforeEach(() => {
    listeners = new Set();
    storage = new Map();
    (globalThis as { window?: unknown }).window = {
      location: { origin: 'https://studio.test' },
      addEventListener: (_t: string, l: Listener) => listeners.add(l),
      removeEventListener: (_t: string, l: Listener) => listeners.delete(l),
    };
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
    };
    setPostMessageAllowedOrigins([]);
  });
  afterEach(() => {
    setPostMessageAllowedOrigins([]);
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = originalWindow;
    (globalThis as { localStorage?: unknown }).localStorage = originalStorage;
  });

  function send(origin: string | undefined, data: unknown = { type: 'glyphart:call', id: '1', method: 'listCapabilities', args: [] }) {
    const replies: Array<{ msg: unknown; target: string }> = [];
    const source = { postMessage: (msg: unknown, target: string) => replies.push({ msg, target }) };
    for (const l of listeners) l({ data, source, origin } as unknown as MessageEvent);
    return replies;
  }

  it('same-origin is accepted and the reply targets the sender origin (never "*")', () => {
    const un = installGlyphForgeAiApi(hooks());
    const replies = send('https://studio.test');
    expect(replies).toHaveLength(1);
    expect(replies[0].target).toBe('https://studio.test');
    expect(replies[0].msg).toMatchObject({ type: 'glyphart:result', id: '1', ok: true });
    un();
  });

  it('cross-origin, opaque ("null") and missing origins are ignored silently', () => {
    const un = installGlyphForgeAiApi(hooks());
    expect(send('https://evil.example')).toHaveLength(0);
    expect(send('null')).toHaveLength(0);
    expect(send('')).toHaveLength(0);
    expect(send(undefined)).toHaveLength(0);
    expect(send('https://studio.test.evil.example')).toHaveLength(0);
    un();
  });

  it('opt-in origins (option or persisted allowlist) are accepted and replied to precisely', () => {
    const un = installGlyphForgeAiApi(hooks(), { allowedOrigins: ['https://agent.example/'] });
    expect(send('https://agent.example')[0].target).toBe('https://agent.example');
    expect(send('https://other.example')).toHaveLength(0);

    expect(setPostMessageAllowedOrigins(['https://runtime.example/path', 'javascript:alert(1)', 'not a url'])).toEqual([
      'https://runtime.example',
    ]);
    expect(getPostMessageAllowedOrigins()).toEqual(['https://runtime.example']);
    expect(storage.get('glyphart.rpcAllowedOrigins')).toContain('runtime.example');
    expect(send('https://runtime.example')).toHaveLength(1);
    un();
  });

  it('normalizeOrigin only accepts http(s)', () => {
    expect(normalizeOrigin('https://a.b:8443/x?y#z')).toBe('https://a.b:8443');
    expect(normalizeOrigin('file:///etc/passwd')).toBeNull();
    expect(normalizeOrigin('data:text/html,x')).toBeNull();
  });
});

describe('cli-render ANSI sanitisation (esc.glyph)', () => {
  it('strips ESC/C0/C1 from project name, kinetic text and layer names; escapes cdnUrl backslashes', async () => {
    const mod = await dynamicImport<{
      stripControlChars: (s: string) => string;
      normalizeGlyphProject: (raw: string, fallback?: string) => { summary: { name: string; kineticText: string; layers: { name: string }[] } };
      renderAnsiPreview: (n: unknown, o?: object) => string;
      renderHtmlEmbed: (n: unknown, o?: { cdnUrl?: string }) => string;
    }>('../../packages/mcp-bridge/cli-render.mjs');

    expect(mod.stripControlChars('a\u001b]0;x\u0007b\u009bc\u2028d')).toBe('a]0;xbcd');

    const raw = JSON.stringify({
      format: 'glyphforge-project',
      version: 1,
      name: 'a\u001b]0;PWNED\u0007b\u001b[2Jc',
      config: { kineticText: 'k\u001b[31m', layers: [{ id: 'x', name: 'l\u001b[2J', scene: 'ribbons', blendMode: 'add' }] },
    });
    const n = mod.normalizeGlyphProject(raw);
    expect(n.summary.name).toBe('a]0;PWNEDb[2Jc');
    expect(n.summary.kineticText).toBe('k[31m');
    expect(n.summary.layers[0].name).toBe('l[2J');

    const ansi = mod.renderAnsiPreview(n, { cols: 40, rows: 12 });
    // only SGR sequences (ESC [ ... m) may remain
    // eslint-disable-next-line no-control-regex
    const stray = ansi.replace(/\u001b\[[0-9;]*m/g, '').match(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/);
    expect(stray).toBeNull();

    const html = mod.renderHtmlEmbed(n, { cdnUrl: "https://x.test/a\\'; alert(1); //</script>" });
    expect(html).toContain("a\\\\\\'; alert(1); //\\u003c/script>");
    expect(html).not.toContain('</script>; ');
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });
});
