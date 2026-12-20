interface InlineElement {
  tag: 'script' | 'style';
  /** Opening tag text, e.g. `<script type="module">`. */
  open: string;
  body: string;
}

/**
 * Single linear pass over the (build-generated) html: returns the `<script>` and `<style>` elements in
 * document order. A script is consumed up to its closing tag (`</script` followed by optional
 * whitespace and `>`), so a "<style>" string inside inlined JS is never reported as a style element.
 * No regex-based HTML filtering: the result is only used to compute hashes, never to sanitize.
 */
function scanInlineElements(html: string): InlineElement[] {
  const lower = html.toLowerCase();
  const found: InlineElement[] = [];
  let pos = 0;
  while (pos < html.length) {
    const nextScript = lower.indexOf('<script', pos);
    const nextStyle = lower.indexOf('<style', pos);
    const candidates = [nextScript, nextStyle].filter((i) => i >= 0);
    if (candidates.length === 0) break;
    const at = Math.min(...candidates);
    const tag = at === nextScript ? 'script' : 'style';
    const afterName = lower[at + tag.length + 1];
    if (afterName !== '>' && afterName !== ' ' && afterName !== '\t' && afterName !== '\n' && afterName !== '\r' && afterName !== '/') {
      pos = at + 1; // e.g. "<scripted>": not this element
      continue;
    }
    const openEnd = html.indexOf('>', at);
    if (openEnd < 0) break;
    const closeStart = lower.indexOf(`</${tag}`, openEnd + 1);
    if (closeStart < 0) break;
    const closeEnd = html.indexOf('>', closeStart);
    if (closeEnd < 0) break;
    found.push({ tag, open: html.slice(at, openEnd + 1), body: html.slice(openEnd + 1, closeStart) });
    pos = closeEnd + 1;
  }
  return found;
}

/** CSP hash source of `text` (Web Crypto: no Node typings needed, Node >= 22 and browsers alike). */
export async function sha256Source(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`;
}

/**
 * Single-file build (`vite build --mode singlefile`): the bundle and the CSS are inlined, so the
 * strict CSP `<meta>` would block them. Instead of 'unsafe-inline', append the sha256 of every inline
 * `<script>` to `script-src` and of every `<style>` element to `style-src`. Scripts are skipped
 * as a whole while scanning for styles, so a "<style>" string inside the inlined JS is never allowed.
 * Also drops the Trusted Types directives (see below). Returns the html unchanged when there is
 * nothing to change.
 */
export async function addInlineHashesToCsp(input: string): Promise<string> {
  const html = dropTrustedTypesDirectives(input);
  const elements = scanInlineElements(html);
  const scriptHashes = await Promise.all(
    elements.filter((e) => e.tag === 'script' && !/\bsrc\s*=/i.test(e.open)).map((e) => sha256Source(e.body)),
  );
  const styleHashes = await Promise.all(elements.filter((e) => e.tag === 'style').map((e) => sha256Source(e.body)));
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
