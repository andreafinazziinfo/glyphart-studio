// @vitest-environment jsdom
/**
 * CSP of index.html (Piano v9 M8, Piano v10 Q9): no generic scheme sources, no inline script/style
 * sources (`style-src 'self'` since TD-045), exact remote origins kept in sync with
 * src/security/cspPolicy.ts, and the Trusted Types-ready service worker URL.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import {
  allowInertHtmlParse,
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

/** Directives that would let inline markup run or style the page (CSP falls back to these). */
const INLINE_GUARDED = ['default-src', 'script-src', 'script-src-elem', 'script-src-attr', 'style-src', 'style-src-elem', 'style-src-attr'];

/** Every `'unsafe-inline'` / `'unsafe-hashes'` source in a directive that governs scripts or styles. */
function inlineSourceViolations(policy: Map<string, string[]>): string[] {
  const out: string[] = [];
  for (const name of INLINE_GUARDED) {
    for (const source of policy.get(name) ?? []) {
      if (source === "'unsafe-inline'" || source === "'unsafe-hashes'") out.push(`${name} ${source}`);
    }
  }
  return out;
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

  it('keeps scripts and styles strict: no inline sources at all (Piano v10 Q9, TD-045)', () => {
    expect(csp.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(csp.get('style-src')).toEqual(["'self'"]);
    expect(inlineSourceViolations(csp)).toEqual([]);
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

describe('Trusted Types (enforced since Piano v10 Q9, TD-044)', () => {
  it('requires Trusted Types for script sinks and allows only the two app policies', () => {
    expect(csp.get('require-trusted-types-for')).toEqual(["'script'"]);
    expect(csp.get('trusted-types')).toEqual(['default', 'glyphart-sw']);
    expect(csp.get('trusted-types')).not.toContain("'allow-duplicates'");
  });
});

describe('inline source guard (negative tests)', () => {
  const withStyleSrc = (styleSrc: string) =>
    parseCsp(indexHtml.replace(/style-src [^;"]*/, styleSrc));

  it("fails if 'unsafe-inline' returns to style-src", () => {
    expect(inlineSourceViolations(withStyleSrc("style-src 'self' 'unsafe-inline'"))).toEqual(["style-src 'unsafe-inline'"]);
  });

  it('fails if a style-src-elem / style-src-attr directive reopens inline styles', () => {
    const html = indexHtml.replace("style-src 'self';", "style-src 'self'; style-src-attr 'unsafe-inline'; style-src-elem 'self' 'unsafe-hashes';");
    expect(inlineSourceViolations(parseCsp(html)).sort()).toEqual(["style-src-attr 'unsafe-inline'", "style-src-elem 'unsafe-hashes'"]);
  });

  it("fails if 'unsafe-inline' is added to script-src or default-src", () => {
    const html = indexHtml
      .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
      .replace("default-src 'self'", "default-src 'self' 'unsafe-inline'");
    expect(inlineSourceViolations(parseCsp(html)).sort()).toEqual(["default-src 'unsafe-inline'", "script-src 'unsafe-inline'"]);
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

  it.each([
    ['DOMParser parseFromString', '<svg/>'],
    ['Element innerHTML', null],
    ['Element outerHTML', null],
    ['Element insertAdjacentHTML', null],
    ['Document write', null],
    ['HTMLIFrameElement srcdoc', null],
    [undefined, null],
  ])('allowInertHtmlParse for sink %s -> %s', (sink, expected) => {
    expect(allowInertHtmlParse('<svg/>', 'TrustedHTML', sink)).toBe(expected);
  });

  it('installs one "default" policy (script URLs + inert DOMParser HTML only), once', () => {
    const createPolicy = vi.fn();
    (window as unknown as { trustedTypes: unknown }).trustedTypes = { createPolicy };
    installTrustedTypesDefaultPolicy();
    installTrustedTypesDefaultPolicy();
    expect(createPolicy).toHaveBeenCalledTimes(1);
    const [name, rules] = createPolicy.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe('default');
    expect(Object.keys(rules).sort()).toEqual(['createHTML', 'createScriptURL']);
    const createHTML = rules.createHTML as (s: string, t?: string, sink?: string) => string | null;
    expect(createHTML('<svg/>', 'TrustedHTML', 'DOMParser parseFromString')).toBe('<svg/>');
    expect(createHTML('<img src=x onerror=alert(1)>', 'TrustedHTML', 'Element innerHTML')).toBeNull();
    expect('createScript' in rules).toBe(false);
    delete (window as unknown as { trustedTypes?: unknown }).trustedTypes;
  });
});
