/**
 * Single source of truth for the remote origins the Studio may reach, mirrored by the CSP `<meta>`
 * in index.html (`connect-src`, `img-src`). `csp_policy.test.ts` fails if the two drift apart.
 *
 * GitHub Pages cannot send HTTP headers, so the CSP lives in `<meta>` and is fixed at build time:
 * a host that is not listed here is blocked by the browser, whatever the user types.
 */

/** Hosts of the online model catalogue (`src/data/assetLibrary.ts`) and of user-pasted GLB URLs. */
export const REMOTE_MODEL_ORIGINS = Object.freeze(['https://raw.githubusercontent.com']);

/**
 * Host of the community gallery (Piano v9 N2, `src/gallery/communityGallery.ts`): its index, works
 * and thumbnails are read as static files from raw.githubusercontent.com, which serves them as
 * `text/plain` / images with `nosniff` and a sandbox CSP, on an origin that is NOT the Studio's.
 * GitHub Pages of the gallery repo was rejected on purpose: it would be `<owner>.github.io`, the
 * same origin as the deployed Studio, so contributor-supplied HTML there could read its storage.
 * The code narrows this origin to one repository prefix; the CSP cannot (the model catalogue
 * shares the host), so `connect-src` / `img-src` list the origin once.
 */
export const GALLERY_ORIGINS = Object.freeze(['https://raw.githubusercontent.com']);

/**
 * Remote LLM providers the AI Copilot may call (Ollama runs on loopback). The Copilot sends an
 * OpenAI-style `POST <endpoint>` with `{ model, messages }` and `Authorization: Bearer <key>`, so a
 * provider works when the endpoint is its OpenAI-compatible chat completions URL (see
 * docs/AUTOMATION_API.md and SECURITY.md for the exact URLs). OpenAI and OpenRouter are presets.
 */
export const LLM_ORIGINS = Object.freeze([
  'https://api.openai.com',
  'https://openrouter.ai',
  'https://api.anthropic.com',
  'https://generativelanguage.googleapis.com',
  'https://api.groq.com',
  'https://api.mistral.ai',
  'https://api.together.xyz',
  'https://api.deepseek.com',
]);

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * True when the CSP lets the app fetch a model from `rawUrl`: same origin, a listed model host,
 * or loopback over http (a local file server). Anything else would fail with an opaque
 * "Failed to fetch", so the UI checks first and explains why.
 */
export function isModelUrlAllowedByCsp(rawUrl: string, pageOrigin = window.location.origin): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.origin === pageOrigin) return true;
  if (url.protocol === 'https:') return REMOTE_MODEL_ORIGINS.includes(url.origin);
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
}

/**
 * True when the CSP lets the Copilot call `rawUrl`: a listed LLM provider over https, loopback over
 * http (Ollama, LM Studio, any port) or the page's own origin. A LAN host (another PC running
 * Ollama) is blocked. Checked before fetching so the user sees why instead of "Failed to fetch".
 */
export function isLlmEndpointAllowedByCsp(rawUrl: string, pageOrigin = window.location.origin): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.origin === pageOrigin) return true;
  if (url.protocol === 'https:') return LLM_ORIGINS.includes(url.origin);
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
}

/** Minimal Trusted Types typing (not in TypeScript's lib.dom yet). */
interface TrustedTypePolicyLike {
  createScriptURL(input: string): unknown;
}
interface TrustedTypesFactoryLike {
  createPolicy(
    name: string,
    rules: {
      createScriptURL: (input: string) => string | null;
      createHTML?: (input: string, trustedTypeName?: string, sink?: string) => string | null;
    }
  ): TrustedTypePolicyLike;
}

const trustedTypesFactory = (): TrustedTypesFactoryLike | undefined =>
  (window as unknown as { trustedTypes?: TrustedTypesFactoryLike }).trustedTypes;

/**
 * Directory the app is served from (`import.meta.env.BASE_URL`, `./` on GitHub Pages, resolved
 * against the document). Every project site of a GitHub account shares the `<user>.github.io`
 * origin, so "same origin" is not "this app": script URLs must also live under this path.
 */
export function appBasePath(baseURI = document.baseURI): string {
  return new URL(import.meta.env.BASE_URL || './', baseURI).pathname;
}

/**
 * Script URL check of the Trusted Types `default` policy: blob URLs minted by this page
 * (`blob:<own origin>/...`, the Draco decoder and mediabunny workers) and http(s) URLs of the
 * page's origin under the app's own base path. Anything else returns null, which the browser
 * blocks (Trusted Types are enforced by index.html since Piano v10 Q9). Note: the single-file build
 * opened from `file://` has origin `null` and mints `blob:null/...` URLs, which this check rejects:
 * that build ships without the Trusted Types directives (build/singleFileCsp.ts).
 */
export function allowWorkerScriptUrl(
  input: string,
  pageOrigin = window.location.origin,
  basePath = appBasePath()
): string | null {
  try {
    if (input.startsWith('blob:')) {
      return new URL(input.slice('blob:'.length)).origin === pageOrigin ? input : null;
    }
    const url = new URL(input, document.baseURI);
    const httpish = url.protocol === 'https:' || url.protocol === 'http:';
    return httpish && url.origin === pageOrigin && url.pathname.startsWith(basePath) ? url.href : null;
  } catch {
    return null;
  }
}

/** The only TrustedHTML sink the `default` policy lets through (Chromium's sink name). */
export const INERT_HTML_PARSE_SINK = 'DOMParser parseFromString';

/**
 * HTML check of the Trusted Types `default` policy. Three's SVGLoader (SVG -> 3D extrude) parses
 * the markup with `DOMParser.parseFromString`, a TrustedHTML sink; a DOMParser document is inert
 * (scripting disabled, nothing is inserted in the page), so that one sink is allowed as is. Every
 * other HTML sink (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `srcdoc`...)
 * gets null: reported, and blocked once Trusted Types are enforced.
 *
 * Limit: the browser sets `sink` itself when it calls the policy, so it cannot be forged by page
 * markup; but code that already runs scripts could call `trustedTypes.defaultPolicy.createHTML`
 * with a made-up sink name. The policy guards the sink *path*, not the caller (ADR-021).
 */
export function allowInertHtmlParse(input: string, _trustedTypeName?: string, sink?: string): string | null {
  return sink === INERT_HTML_PARSE_SINK ? input : null;
}

let defaultPolicyInstalled = false;

/**
 * Installs the Trusted Types `default` policy, needed because third-party code builds sinks itself:
 * `new Worker(blobUrl)` (three's DRACOLoader, mediabunny) and `DOMParser.parseFromString` (three's
 * SVGLoader). Script URLs go through `allowWorkerScriptUrl`, HTML only for the inert DOMParser sink
 * (`allowInertHtmlParse`); no script string is ever converted, so `innerHTML` / `eval`-style sinks
 * stay violations.
 * Safe without TT support (no-op) and when called twice; harmless if another script won the name.
 */
export function installTrustedTypesDefaultPolicy(): void {
  const tt = trustedTypesFactory();
  if (!tt || defaultPolicyInstalled) return;
  try {
    tt.createPolicy('default', {
      createScriptURL: (input) => allowWorkerScriptUrl(input),
      createHTML: (input, trustedTypeName, sink) => allowInertHtmlParse(input, trustedTypeName, sink),
    });
    defaultPolicyInstalled = true;
  } catch (err) {
    console.warn('[GlyphArt Studio] Trusted Types default policy not installed:', err);
  }
}

let swPolicy: TrustedTypePolicyLike | null = null;

/**
 * Service worker script URL for `navigator.serviceWorker.register()`, the Trusted Types sink the
 * app's own code hits (found with the CSP report probe, see vite.config.ts). With Trusted Types
 * available it goes through the `glyphart-sw` policy, which accepts only `sw.js` on the page's
 * own origin; elsewhere the checked string is returned unchanged.
 */
export function serviceWorkerScriptUrl(baseURI = document.baseURI): string {
  const expected = new URL('sw.js', baseURI);
  const check = (input: string): string => {
    const url = new URL(input, baseURI);
    if (url.origin !== window.location.origin || url.pathname !== expected.pathname || url.search || url.hash) {
      throw new TypeError(`Refusing service worker script URL: ${input}`);
    }
    return url.href;
  };
  const tt = trustedTypesFactory();
  if (!tt) return check(expected.href);
  swPolicy ??= tt.createPolicy('glyphart-sw', { createScriptURL: check });
  // A TrustedScriptURL is accepted wherever a string URL is (register() stringifies it otherwise).
  return swPolicy.createScriptURL(expected.href) as string;
}
