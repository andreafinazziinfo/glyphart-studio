/**
 * Single-file build CSP (Piano v10 Q9, TD-045): inline bundle and inlined CSS are allowed by sha256,
 * never by 'unsafe-inline'.
 */
import { describe, expect, it } from 'vitest';
import { addInlineHashesToCsp, sha256Source as sha } from '../../build/singleFileCsp';
const meta = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'" />`;
const policyOf = (html: string) => /content="([^"]*)"/.exec(html)?.[1] ?? '';
const directive = (html: string, name: string) =>
  policyOf(html)
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `)) ?? '';

describe('addInlineHashesToCsp', async () => {
  it('adds the hash of each inline script to script-src and of each <style> to style-src', async () => {
    const js = 'console.log(1)';
    const css = 'body{margin:0}';
    const out = await addInlineHashesToCsp(`<head>${meta}<script type="module">${js}</script><style rel="stylesheet">${css}</style></head>`);
    expect(directive(out, 'script-src')).toBe(`script-src 'self' 'wasm-unsafe-eval' ${await sha(js)}`);
    expect(directive(out, 'style-src')).toBe(`style-src 'self' ${await sha(css)}`);
    expect(policyOf(out)).not.toContain("'unsafe-inline'");
    expect(directive(out, 'img-src')).toBe("img-src 'self'");
  });

  it('never hashes a "<style>" string that lives inside the inlined JS', async () => {
    const js = 'const tpl = "<style>body{background:red}</style>";';
    const out = await addInlineHashesToCsp(`<head>${meta}<script>${js}</script></head>`);
    expect(directive(out, 'style-src')).toBe("style-src 'self'");
    expect(out).not.toContain(await sha('body{background:red}'));
  });

  it('handles a closing tag with whitespace and upper-case tags', async () => {
    const js = 'console.log("<style>x{}</style>")';
    const css = 'a{color:red}';
    const out = await addInlineHashesToCsp(`<head>${meta}<SCRIPT>${js}</script ><STYLE>${css}</STYLE ></head>`);
    expect(directive(out, 'script-src')).toContain(await sha(js));
    expect(directive(out, 'style-src')).toBe(`style-src 'self' ${await sha(css)}`);
  });

  it('drops the Trusted Types directives (file:// origin is null) and keeps everything else', async () => {
    const tt = meta.replace(`img-src 'self'"`, `img-src 'self'; require-trusted-types-for 'script'; trusted-types default glyphart-sw"`);
    const out = await addInlineHashesToCsp(`<head>${tt}</head>`);
    expect(policyOf(out)).toBe("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'");
  });

  it('leaves the html untouched when nothing is inline', async () => {
    const html = `<head>${meta}<script type="module" src="/a.js"></script><link rel="stylesheet" href="/a.css"></head>`;
    expect(await addInlineHashesToCsp(html)).toBe(html);
  });
});
