import type { Plugin } from 'vite';

/**
 * Tailwind v4 emits, for every colour with an opacity, a hex fallback rule followed by
 * `@supports (color:color-mix(in lab, red, red)){ same selector { color-mix(...) } }`. The supported
 * browsers (build.cssTarget: Chrome 111, Safari 16.4, Firefox 128) all implement color-mix(), so the
 * wrapper and the overridden fallback are dead weight (~48 kB raw of the initial CSS, TD-028).
 * This post-minify pass unwraps those `@supports` rules and drops the fallback rule they fully override.
 * It only understands Vite's minified output; anything else is left untouched.
 */
const COLOR_MIX_SUPPORTS = /^@supports\s*\(color:\s*color-mix\(in lab,\s*red,\s*red\)\)$/;

/** Splits a CSS rule list into top-level items (`prelude{body}`), brace-aware. Returns null on unbalanced input. */
function splitRules(css: string): { prelude: string; body: string }[] | null {
  const items: { prelude: string; body: string }[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) return css.slice(i).trim() === '' ? items : null;
    let depth = 1;
    let k = open + 1;
    while (k < css.length && depth > 0) {
      const c = css[k++];
      if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    if (depth !== 0) return null;
    items.push({ prelude: css.slice(i, open).trim(), body: css.slice(open + 1, k - 1) });
    i = k;
  }
  return items;
}

const declProps = (body: string): string[] | null =>
  body.includes('{') ? null : body.split(';').filter(Boolean).map((d) => d.slice(0, d.indexOf(':')).trim());

function processList(css: string): string {
  const items = splitRules(css);
  if (!items) return css;
  const out: { prelude: string; body: string }[] = [];
  const push = (item: { prelude: string; body: string }) => {
    // A fallback rule with the same selector whose properties are all overridden by `item` is dead.
    const prev = out.at(-1);
    if (prev && prev.prelude === item.prelude && !prev.prelude.startsWith('@')) {
      const prevProps = declProps(prev.body);
      const props = declProps(item.body);
      if (prevProps && props && prevProps.length > 0 && prevProps.every((p) => props.includes(p))) out.pop();
    }
    out.push(item);
  };
  for (const item of items) {
    if (COLOR_MIX_SUPPORTS.test(item.prelude)) {
      for (const inner of splitRules(item.body) ?? []) push(inner);
    } else if (item.prelude.startsWith('@') && item.body.includes('{') && !item.prelude.startsWith('@font-face')) {
      push({ prelude: item.prelude, body: processList(item.body) });
    } else {
      push(item);
    }
  }
  return out.map((r) => `${r.prelude}{${r.body}}`).join('');
}

/** Pure transform, exported for tests. */
export function stripColorMixFallbacks(css: string): string {
  const banner = /^\/\*![\s\S]*?\*\//.exec(css)?.[0] ?? '';
  return banner + processList(css.slice(banner.length));
}

export function colorMixSupportsPlugin(): Plugin {
  return {
    name: 'glyphart-color-mix-supports',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.css') && typeof file.source === 'string') {
          file.source = stripColorMixFallbacks(file.source);
        }
      }
    },
  };
}
