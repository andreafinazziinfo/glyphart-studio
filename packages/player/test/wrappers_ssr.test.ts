// @vitest-environment node
// SSR safety for @glyphart/player/vue, @glyphart/player/svelte, and parseVars (no window / document / customElements).
import { describe, expect, it } from 'vitest';
import {
  GlyphPlayer as VueGlyphPlayer,
  GlyphPlayerPlugin,
  glyphPlayerAttributes as vueAttrs,
  parseVars as vueParseVars,
} from '../vue';
import {
  glyphPlayerAttributes as svelteAttrs,
  parseVars as svelteParseVars,
  registerGlyphPlayerElement,
} from '../svelte';
import { __createStubContext, type StubVNode } from './vue-stub';

describe('Vue & Svelte SSR safety (Node environment)', () => {
  it('imports and runs helpers without window / document / customElements', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
    expect(() => registerGlyphPlayerElement()).not.toThrow();
    expect(vueParseVars('speed=1.8;c1=#ff00aa;text=SSR')).toEqual({ speed: 1.8, c1: '#ff00aa', text: 'SSR' });
    expect(svelteParseVars({ bloom: 0.8, edgeDetection: false })).toEqual({ bloom: 0.8, edgeDetection: false });
  });

  it('maps SSR attributes cleanly for both Vue and Svelte', () => {
    expect(vueAttrs({ scene: 'ribbons', vars: { speed: 2 } })).toEqual({
      scene: 'ribbons',
      vars: '{"speed":2}',
    });
    expect(svelteAttrs({ scene: 'topo_waves', vars: 'speed=2;c1=#ff00aa', label: 'Hero' })).toEqual({
      scene: 'topo_waves',
      vars: 'speed=2;c1=#ff00aa',
      'aria-label': 'Hero',
    });
  });

  it('renders Vue GlyphPlayer VNode and installs GlyphPlayerPlugin without DOM', () => {
    const ctx = __createStubContext();
    const render = ctx.runSetup(() =>
      (VueGlyphPlayer.setup as (p: Record<string, unknown>, c: { attrs: Record<string, unknown>; expose: () => void }) => () => StubVNode)(
        { scene: 'sdf_torus', vars: 'bloom=0.9' },
        { attrs: {}, expose: () => {} }
      )
    );
    const vnode = render();
    expect(vnode.type).toBe('glyph-player');
    expect(vnode.props?.role).toBe('img');
    expect(vnode.props?.scene).toBe('sdf_torus');
    expect(vnode.props?.vars).toBe('bloom=0.9');

    const registered: string[] = [];
    const app = {
      component(name: string) {
        registered.push(`c:${name}`);
        return app;
      },
      directive(name: string) {
        registered.push(`d:${name}`);
        return app;
      },
    };
    expect(() => GlyphPlayerPlugin.install(app)).not.toThrow();
    expect(registered).toEqual(['c:GlyphPlayer', 'd:glyph-player', 'd:glyph-vars']);
  });
});
