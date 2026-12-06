import { describe, expect, it } from 'vitest';
import {
  CC0_ONLINE_MODELS,
  SCULPTURE_CATALOG,
  SVG_3D_ICONS,
} from '../data/assetLibrary';
import { TEMPLATES } from '../data/templates';
import { buildUncompressedZip } from '../utils/ansiAndZipExporter';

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

describe('v5.5 60 Remixable Templates Gallery (8 Categories)', () => {
  it('ships exactly 60 unique templates spanning 8 categories with complete metadata', () => {
    expect(TEMPLATES).toHaveLength(60);

    const ids = new Set<string>();
    const categories = new Set<string>();

    for (const tpl of TEMPLATES) {
      expect(ids.has(tpl.id), `Duplicate template id: ${tpl.id}`).toBe(false);
      ids.add(tpl.id);
      categories.add(tpl.category);

      expect(tpl.name.trim().length).toBeGreaterThan(0);
      expect(tpl.description.trim().length).toBeGreaterThan(10);
      expect(tpl.badge.trim().length).toBeGreaterThan(0);
      expect(tpl.accent).toHaveLength(3);
      for (const hex of tpl.accent) {
        expect(hex).toMatch(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
      }
      expect(tpl.asciiPreview.length).toBeGreaterThanOrEqual(4);
      expect(tpl.asciiPreview.every((line) => line.length > 0)).toBe(true);
      expect(tpl.config).toBeDefined();
    }

    expect(categories.size).toBe(8);
  });
});

describe('v5.5 Asset Library Catalog (16 Sculptures + 16 SVG 3D Icons + 12 CC0 Models)', () => {
  it('provides 16 unique offline procedural 3D sculptures', () => {
    expect(SCULPTURE_CATALOG).toHaveLength(16);
    const ids = new Set<string>();

    for (const item of SCULPTURE_CATALOG) {
      expect(ids.has(item.id), `Duplicate sculpture id: ${item.id}`).toBe(false);
      ids.add(item.id);
      expect(item.name.trim().length).toBeGreaterThan(0);
      expect(item.description.trim().length).toBeGreaterThan(10);
      expect(item.tag.trim().length).toBeGreaterThan(0);
      expect(item.accent).toHaveLength(3);
      expect(item.asciiIcon).toHaveLength(4);
    }
  });

  it('provides 16 unique SVG 3D icons with valid <svg> markup', () => {
    expect(SVG_3D_ICONS).toHaveLength(16);
    const ids = new Set<string>();

    for (const icon of SVG_3D_ICONS) {
      expect(ids.has(icon.id), `Duplicate SVG icon id: ${icon.id}`).toBe(false);
      ids.add(icon.id);
      expect(icon.name.trim().length).toBeGreaterThan(0);
      expect(icon.description.trim().length).toBeGreaterThan(5);
      expect(icon.color).toMatch(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
      const markup = icon.svgMarkup.trim();
      expect(markup.startsWith('<svg')).toBe(true);
      expect(markup.endsWith('</svg>')).toBe(true);
      expect(markup).toContain('viewBox=');
    }
  });

  it('provides 12 unique CC0 / Khronos online 3D models with valid GLB/GLTF URLs', () => {
    expect(CC0_ONLINE_MODELS).toHaveLength(12);
    const ids = new Set<string>();

    for (const model of CC0_ONLINE_MODELS) {
      expect(ids.has(model.id), `Duplicate online model id: ${model.id}`).toBe(false);
      ids.add(model.id);
      expect(model.name.trim().length).toBeGreaterThan(0);
      expect(model.description.trim().length).toBeGreaterThan(10);
      expect(model.url).toMatch(/^https:\/\/.+\.(glb|gltf)$/i);
      expect(['GLB', 'GLTF']).toContain(model.format);
      expect(model.license.trim().length).toBeGreaterThan(0);
      expect(model.accent).toHaveLength(3);
      expect(model.asciiIcon).toHaveLength(4);
    }
  });
});

describe('Full PKZIP STORE CRC-32 & Round-Trip Verification', () => {
  it('computes exact IEEE 802.3 CRC-32 vector ("123456789" -> 0xCBF43926)', () => {
    const encoder = new TextEncoder();
    const zip = buildUncompressedZip([
      { name: 'crc_vector.txt', data: encoder.encode('123456789') },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    // Local file header CRC-32 at offset 14
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(0xcbf43926);

    // Locate Central Directory via EOCD at end of archive
    const eocdOffset = zip.byteLength - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    expect(view.getUint32(cdOffset, true)).toBe(0x02014b50);
    expect(view.getUint32(cdOffset + 16, true)).toBe(0xcbf43926);
  });

  it('round-trips a multi-file ZIP archive preserving filenames, headers, and exact bytes', () => {
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const binaryPayload = new Uint8Array(256);
    for (let i = 0; i < 256; i++) binaryPayload[i] = i;

    const inputFiles = [
      { name: 'frames/frame_0001.txt', data: encoder.encode('GLYPHFORGE_FRAME_01\n@@@###') },
      { name: 'frames/binary_lut.bin', data: binaryPayload },
      { name: 'meta/progetto_utf8.json', data: encoder.encode('{"title":"Scultura 3D · Ω"}') },
    ];

    const zip = buildUncompressedZip(inputFiles);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    // 1. Parse End of Central Directory (EOCD)
    const eocdOffset = zip.byteLength - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    expect(totalEntries).toBe(inputFiles.length);
    expect(cdOffset + cdSize).toBe(eocdOffset);

    // 2. Walk Central Directory & cross-verify each Local File Header + raw STORE payload
    const extracted: { name: string; data: Uint8Array }[] = [];
    let cursor = cdOffset;

    for (let i = 0; i < totalEntries; i++) {
      expect(view.getUint32(cursor, true)).toBe(0x02014b50);
      const flags = view.getUint16(cursor + 8, true);
      const method = view.getUint16(cursor + 10, true);
      const cdCrc = view.getUint32(cursor + 16, true);
      const cdCompSize = view.getUint32(cursor + 20, true);
      const cdUncompSize = view.getUint32(cursor + 24, true);
      const cdNameLen = view.getUint16(cursor + 28, true);
      const localOffset = view.getUint32(cursor + 42, true);

      expect(flags & 0x0800).toBe(0x0800); // UTF-8 bit
      expect(method).toBe(0); // STORE
      expect(cdCompSize).toBe(cdUncompSize);

      const cdName = decoder.decode(zip.subarray(cursor + 46, cursor + 46 + cdNameLen));
      cursor += 46 + cdNameLen;

      // Cross-check Local File Header
      expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
      const localCrc = view.getUint32(localOffset + 14, true);
      const localCompSize = view.getUint32(localOffset + 18, true);
      const localUncompSize = view.getUint32(localOffset + 22, true);
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);

      expect(localCrc).toBe(cdCrc);
      expect(localCompSize).toBe(cdCompSize);
      expect(localUncompSize).toBe(cdUncompSize);

      const localName = decoder.decode(
        zip.subarray(localOffset + 30, localOffset + 30 + localNameLen)
      );
      expect(localName).toBe(cdName);

      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const payload = zip.slice(dataStart, dataStart + localUncompSize);
      extracted.push({ name: localName, data: payload });
    }

    expect(extracted).toHaveLength(inputFiles.length);
    for (let i = 0; i < inputFiles.length; i++) {
      expect(extracted[i].name).toBe(inputFiles[i].name);
      expect(Array.from(extracted[i].data)).toEqual(Array.from(inputFiles[i].data));
    }
  });
});

describe('Live @glyphforge/mcp-bridge Stdio JSON-RPC Integration', () => {
  it('handles initialize, tools/list, and tools/call (list_scenes, create_preset_url, validate_glsl_shader)', async () => {
    const cpSpecifier = 'node:child_process';
    const { spawn } = (await import(/* @vite-ignore */ cpSpecifier)) as ChildProcessModule;
    const serverPath = decodeURIComponent(
      new URL('../../packages/mcp-bridge/server.mjs', import.meta.url).pathname
    );

    const child = spawn('node', [serverPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses = new Map<number, JsonRpcResponse>();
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
            responses.set(parsed.id, parsed);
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

    const rpcCall = (
      id: number,
      method: string,
      params?: Record<string, unknown>
    ): Promise<JsonRpcResponse> => {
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

    try {
      // 1. initialize
      const initRes = await rpcCall(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'vitest-mcp-client', version: '1.0.0' },
      });
      expect(initRes.error).toBeUndefined();
      expect(
        (initRes.result?.serverInfo as { name?: string } | undefined)?.name
      ).toBe('@glyphart/mcp-bridge');

      // 2. tools/list
      const listRes = await rpcCall(2, 'tools/list');
      expect(listRes.error).toBeUndefined();
      const tools = (listRes.result?.tools as { name: string }[] | undefined) ?? [];
      const toolNames = tools.map((t) => t.name);
      expect(toolNames).toContain('list_scenes');
      expect(toolNames).toContain('create_preset_url');
      expect(toolNames).toContain('validate_glsl_shader');
      expect(toolNames).toContain('generate_embed_tag');

      // 3. tools/call -> list_scenes
      const scenesRes = await rpcCall(3, 'tools/call', {
        name: 'list_scenes',
        arguments: {},
      });
      expect(scenesRes.error).toBeUndefined();
      const scenesText = (
        scenesRes.result?.content as { type: string; text: string }[] | undefined
      )?.[0]?.text;
      expect(scenesText).toBeTruthy();
      const scenesData = JSON.parse(scenesText ?? '{}') as {
        scenes: unknown[];
        renderStyles: unknown[];
      };
      expect(scenesData.scenes.length).toBeGreaterThanOrEqual(9);
      expect(scenesData.renderStyles).toHaveLength(5);

      // 4. tools/call -> create_preset_url
      const presetRes = await rpcCall(4, 'tools/call', {
        name: 'create_preset_url',
        arguments: {
          scene: 'ribbons',
          renderStyle: 'halftone',
          bloom: 0.72,
          seamlessLoop: true,
          loopDuration: 8,
        },
      });
      expect(presetRes.error).toBeUndefined();
      const presetText = (
        presetRes.result?.content as { type: string; text: string }[] | undefined
      )?.[0]?.text;
      const presetData = JSON.parse(presetText ?? '{}') as {
        hash: string;
        url: string;
        config: { scene: string; renderStyle: string; bloom: number };
      };
      expect(presetData.hash.startsWith('#preset=')).toBe(true);
      expect(presetData.url).toContain(presetData.hash);
      expect(presetData.config.scene).toBe('ribbons');
      expect(presetData.config.renderStyle).toBe('halftone');
      expect(presetData.config.bloom).toBeCloseTo(0.72, 4);

      // 5. tools/call -> validate_glsl_shader (valid + invalid)
      const validGlslRes = await rpcCall(5, 'tools/call', {
        name: 'validate_glsl_shader',
        arguments: {
          code: 'void mainImage(out vec4 fragColor, in vec2 fragCoord) { vec2 uv = fragCoord / iResolution.xy; fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0); }',
        },
      });
      const validGlslText = (
        validGlslRes.result?.content as { type: string; text: string }[] | undefined
      )?.[0]?.text;
      const validGlslData = JSON.parse(validGlslText ?? '{}') as {
        valid: boolean;
        errors: unknown[];
        uniformsUsed: string[];
      };
      expect(validGlslData.valid).toBe(true);
      expect(validGlslData.errors).toHaveLength(0);
      expect(validGlslData.uniformsUsed).toContain('iTime');
      expect(validGlslData.uniformsUsed).toContain('iResolution');

      const invalidGlslRes = await rpcCall(6, 'tools/call', {
        name: 'validate_glsl_shader',
        arguments: {
          code: '#version 300 es\nvoid main() { gl_FragColor = texture(uTex, vec2(0.5)); }',
        },
      });
      const invalidGlslText = (
        invalidGlslRes.result?.content as { type: string; text: string }[] | undefined
      )?.[0]?.text;
      const invalidGlslData = JSON.parse(invalidGlslText ?? '{}') as {
        valid: boolean;
        errors: { rule: string }[];
      };
      expect(invalidGlslData.valid).toBe(false);
      expect(invalidGlslData.errors.length).toBeGreaterThanOrEqual(2);

      expect(stderrText).toBe('');
      expect(responses.size).toBe(6);
    } finally {
      child.stdin?.end();
      child.kill();
    }
  });
});
