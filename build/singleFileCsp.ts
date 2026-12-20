const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
const ANY_SCRIPT = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const STYLE_ELEMENT = /<style[^>]*>([\s\S]*?)<\/style>/gi;

/** CSP hash source of `text` (Web Crypto: no Node typings needed, Node >= 22 and browsers alike). */
export async function sha256Source(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`;
}

/**
 * Single-file build (`vite build --mode singlefile`): the bundle and the CSS are inlined, so the
 * strict CSP `<meta>` would block them. Instead of 'unsafe-inline', append the sha256 of every inline
 * `<script>` to `script-src` and of every `<style>` element to `style-src`. Scripts are cut out
 * before looking for styles, so a "<style>" string inside the inlined JS is never allowed.
 * Also drops the Trusted Types directives (see below). Returns the html unchanged when there is
 * nothing to change.
 */
export async function addInlineHashesToCsp(input: string): Promise<string> {
  const html = dropTrustedTypesDirectives(input);
  const scriptHashes = await Promise.all([...html.matchAll(INLINE_SCRIPT)].map((m) => sha256Source(m[1])));
  const markupOnly = html.replace(ANY_SCRIPT, '');
  const styleHashes = await Promise.all([...markupOnly.matchAll(STYLE_ELEMENT)].map((m) => sha256Source(m[1])));
  let out = html;
  if (scriptHashes.length > 0) out = out.replace(/(script-src[^;"]*)/, `$1 ${scriptHashes.join(' ')}`);
  if (styleHashes.length > 0) out = out.replace(/(style-src[^;"]*)/, `$1 ${styleHashes.join(' ')}`);
  return out;
}

/**
 * The single file is opened from `file://`: its origin is `null` and the workers it starts get
 * `blob:null/...` URLs, which the Trusted Types `default` policy refuses (it cannot tell this page's
 * `blob:null` URLs from another opaque origin's). Trusted Types are therefore enforced only by the
 * hosted build; the single file keeps the rest of the policy (TD-044).
 */
export function dropTrustedTypesDirectives(html: string): string {
  return html.replace(/;\s*require-trusted-types-for [^;"]*/g, '').replace(/;\s*trusted-types [^;"]*/g, '');
}
