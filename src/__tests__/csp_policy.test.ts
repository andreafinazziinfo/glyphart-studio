// @vitest-environment jsdom
/**
 * CSP of index.html (Piano v9 M8): no generic scheme sources, exact remote origins kept in sync with
 * src/security/cspPolicy.ts, and the Trusted Types-ready service worker URL.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import {
  allowWorkerScriptUrl,
  appBasePath,
  GALLERY_ORIGINS,
  installTrustedTypesDefaultPolicy,
  isModelUrlAllowedByCsp,
  LLM_ORIGINS,
  REMOTE_MODEL_ORIGINS,
  serviceWorkerScriptUrl,
} from '../security/cspPolicy';

function parseCsp(html: string): Map<string, string[]> {
  const content = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i.exec(html)?.[1];
  if (!content) throw new Error('CSP meta missing');
  return new Map(
    content
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((parts) => parts[0])
      .map(([name, ...sources]) => [name, sources])
  );
}

const csp = parseCsp(indexHtml);
const httpsOrigins = (directive: string) =>
  (csp.get(directive) ?? []).filter((s) => s.startsWith('https://')).sort();

describe('index.html CSP', () => {
  it('has no generic scheme or wildcard source in any directive', () => {
    for (const [name, sources] of csp) {
      for (const bare of ['https:', 'http:', 'ws:', 'wss:', '*', 'https://*', "'unsafe-eval'"]) {
        expect({ name, has: sources.includes(bare) }).toEqual({ name, has: false });
      }
    }
  });

  it('keeps scripts strict and documents the only style exception', () => {
    expect(csp.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(csp.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('frame-src')).toEqual(["'none'"]);
    expect(csp.get('default-src')).toEqual(["'self'"]);
  });

  it('connect-src lists exactly the model + LLM + community gallery origins and loopback', () => {
    expect(httpsOrigins('connect-src')).toEqual([...new Set([...REMOTE_MODEL_ORIGINS, ...LLM_ORIGINS, ...GALLERY_ORIGINS])].sort());
    expect(csp.get('connect-src')).toEqual(
      expect.arrayContaining(['ws://127.0.0.1:*', 'ws://localhost:*', 'http://127.0.0.1:*', 'http://localhost:*'])
    );
  });

  it('img-src allows remote images only from the model host (glTF textures) and the gallery host (thumbnails); media/font are local', () => {
    expect(httpsOrigins('img-src')).toEqual([...new Set([...REMOTE_MODEL_ORIGINS, ...GALLERY_ORIGINS])].sort());
    expect(httpsOrigins('media-src')).toEqual([]);
    expect(httpsOrigins('font-src')).toEqual([]);
  });
});

describe('community gallery origin (Piano v9 N2)', () => {
  it('is one exact https origin, distinct from the GitHub Pages origin that serves the Studio', () => {
    expect(GALLERY_ORIGINS).toEqual(['https://raw.githubusercontent.com']);
    for (const origin of GALLERY_ORIGINS) {
      expect(new URL(origin).origin).toBe(origin);
      expect(origin.endsWith('.github.io')).toBe(false);
    }
  });
});

describe('isModelUrlAllowedByCsp', () => {
  const page = 'https://andreafinazziinfo.github.io';
  it.each([
    ['https://raw.githubusercontent.com/KhronosGroup/x/Fox.glb', true],
    [`${page}/glyphart-studio/models/a.glb`, true],
    ['http://localhost:8080/a.glb', true],
    ['http://127.0.0.1:9000/a.glb', true],
    ['https://example.com/a.glb', false],
    ['https://raw.githubusercontent.com.evil.io/a.glb', false],
    ['http://raw.githubusercontent.com/a.glb', false],
    ['https://localhost/a.glb', false],
    ['javascript:alert(1)', false],
    ['not a url', false],
  ])('%s -> %s', (url, expected) => {
    expect(isModelUrlAllowedByCsp(url, page)).toBe(expected);
  });
});

describe('serviceWorkerScriptUrl', () => {
  afterEach(() => {
    delete (window as unknown as { trustedTypes?: unknown }).trustedTypes;
    vi.restoreAllMocks();
  });

  it('returns the same-origin sw.js URL without Trusted Types', () => {
    expect(serviceWorkerScriptUrl(`${window.location.origin}/app/`)).toBe(`${window.location.origin}/app/sw.js`);
  });

  it('refuses a base URI on another origin', () => {
    expect(() => serviceWorkerScriptUrl('https://evil.example/')).toThrow(/Refusing/);
  });

  it('goes through the glyphart-sw policy when Trusted Types exist', () => {
    const createPolicy = vi.fn((name: string, rules: { createScriptURL: (s: string) => string }) => ({
      createScriptURL: (s: string) => ({ trusted: rules.createScriptURL(s), name }),
    }));
    (window as unknown as { trustedTypes: unknown }).trustedTypes = { createPolicy };
    const out = serviceWorkerScriptUrl(`${window.location.origin}/`) as unknown as { trusted: string; name: string };
    expect(out).toEqual({ trusted: `${window.location.origin}/sw.js`, name: 'glyphart-sw' });
  });
});

describe('Trusted Types default policy', () => {
  const origin = 'https://andreafinazziinfo.github.io';
  it.each([
    [`blob:${origin}/2ece4a9f-a503-4c11`, `blob:${origin}/2ece4a9f-a503-4c11`],
    ['blob:https://evil.example/2ece4a9f', null],
    ['blob:null/abc', null],
    ['https://evil.example/w.js', null],
    ['data:text/javascript,postMessage(1)', null],
    ['javascript:alert(1)', null],
  ])('allowWorkerScriptUrl(%s) -> %s', (input, expected) => {
    expect(allowWorkerScriptUrl(input, origin)).toBe(expected);
  });

  it('same-origin script URLs pass, resolved against the document', () => {
    expect(allowWorkerScriptUrl('/assets/w.js', window.location.origin)).toBe(`${window.location.origin}/assets/w.js`);
  });

  it('same-origin URLs outside the app base path are refused (shared github.io origin)', () => {
    const o = window.location.origin;
    expect(allowWorkerScriptUrl(`${o}/glyphart-studio/assets/w.js`, o, '/glyphart-studio/')).toBe(`${o}/glyphart-studio/assets/w.js`);
    expect(allowWorkerScriptUrl(`${o}/other-project/evil.js`, o, '/glyphart-studio/')).toBeNull();
    expect(allowWorkerScriptUrl(`${o}/glyphart-studio-evil/w.js`, o, '/glyphart-studio/')).toBeNull();
  });

  it('appBasePath resolves the build base against the document', () => {
    expect(appBasePath('https://andreafinazziinfo.github.io/glyphart-studio/')).toBe('/');
  });

  it('installs one script-URL-only "default" policy, once', () => {
    const createPolicy = vi.fn();
    (window as unknown as { trustedTypes: unknown }).trustedTypes = { createPolicy };
    installTrustedTypesDefaultPolicy();
    installTrustedTypesDefaultPolicy();
    expect(createPolicy).toHaveBeenCalledTimes(1);
    const [name, rules] = createPolicy.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe('default');
    expect(Object.keys(rules)).toEqual(['createScriptURL']);
    delete (window as unknown as { trustedTypes?: unknown }).trustedTypes;
  });
});
