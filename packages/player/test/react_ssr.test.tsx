// @vitest-environment node
// @glyphart/player/react in a server environment (no window, no document): importing is side-effect free and
// the component renders accessible markup that the browser upgrades later (Piano v9 N1).
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GlyphPlayer } from '../react';
import * as core from '../index';

describe('SSR safety', () => {
  it('runs without window / document / customElements', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
    expect(() => core.registerGlyphPlayerElement()).not.toThrow();
  });

  it('renders the labelled element with its attributes on the server', () => {
    const html = renderToString(
      <GlyphPlayer scene="ribbons" renderStyle="halftone" colors={['#111', '#222', '#333', '#444']} autoPause={false} cellSize={10} className="hero" />
    );
    expect(html).toContain('<glyph-player');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Animated ASCII artwork"');
    expect(html).toContain('scene="ribbons"');
    expect(html).toContain('render-style="halftone"');
    expect(html).toContain('colors="#111,#222,#333,#444"');
    expect(html).toContain('auto-pause="false"');
    expect(html).toContain('cell-size="10"');
    expect(html).toContain('class="hero"');
  });

  it('parsePreset works in a server (Node) environment', () => {
    expect(core.parsePreset({ scene: 'sdf_torus' })).toEqual({ scene: 'sdf_torus' });
  });
});
