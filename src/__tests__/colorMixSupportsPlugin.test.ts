import { describe, expect, it } from 'vitest';
import { stripColorMixFallbacks } from '../../build/colorMixSupportsPlugin';

const SUP = '@supports (color:color-mix(in lab, red, red))';

describe('stripColorMixFallbacks (TD-028)', () => {
  it('unwraps the @supports rule and drops the hex fallback it overrides', () => {
    const css = `.a{border-color:#ffd23666}${SUP}{.a{border-color:color-mix(in oklab, var(--c) 40%, transparent)}}.b{color:red}`;
    expect(stripColorMixFallbacks(css)).toBe('.a{border-color:color-mix(in oklab, var(--c) 40%, transparent)}.b{color:red}');
  });

  it('keeps a fallback rule that declares other properties', () => {
    const css = `.a{color:#fff;margin:0}${SUP}{.a{color:color-mix(in oklab, red 50%, transparent)}}`;
    expect(stripColorMixFallbacks(css)).toBe(`.a{color:#fff;margin:0}.a{color:color-mix(in oklab, red 50%, transparent)}`);
  });

  it('recurses into @layer / @media and keeps the banner and other @supports rules', () => {
    const css = `/*! banner */@layer base{.a{color:#fff}${SUP}{.a{color:color-mix(in oklab, red 50%, transparent)}}}@supports (display:grid){.g{display:grid}}`;
    expect(stripColorMixFallbacks(css)).toBe(
      '/*! banner */@layer base{.a{color:color-mix(in oklab, red 50%, transparent)}}@supports (display:grid){.g{display:grid}}'
    );
  });

  it('leaves unbalanced input untouched', () => {
    expect(stripColorMixFallbacks('.a{color:red')).toBe('.a{color:red');
  });
});
