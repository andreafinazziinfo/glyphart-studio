// @vitest-environment jsdom
// framer/GlyphPlayer.tsx (paste-into-Framer code component): the Framer runtime and the CDN import are mocked.
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const registered = vi.hoisted(() => vi.fn());
const controls = vi.hoisted(() => ({ current: null as null | Record<string, { type: string; hidden?: (p: never) => boolean }> }));

vi.mock('framer', () => ({
  ControlType: { String: 'string', Enum: 'enum', Color: 'color', Number: 'number', Boolean: 'boolean' },
  RenderTarget: { current: () => 'preview', canvas: 'canvas' },
  addPropertyControls: (_c: unknown, c: typeof controls.current) => {
    controls.current = c;
  },
}));
vi.mock('https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/index.mjs', () => ({ registerGlyphPlayerElement: registered }));

const { default: GlyphPlayer, toHex } = await import('../framer/GlyphPlayer');
const defaults = GlyphPlayer.defaultProps as React.ComponentProps<typeof GlyphPlayer>;

describe('Framer component', () => {
  it('converts Framer colour values to #rrggbb', () => {
    expect(toHex('#ABC', '#000000')).toBe('#aabbcc');
    expect(toHex('#12AB34', '#000000')).toBe('#12ab34');
    expect(toHex('rgba(255, 0, 128, 0.5)', '#000000')).toBe('#ff0080');
    expect(toHex('rgb(1 2 3)', '#000000')).toBe('#010203');
    expect(toHex('var(--token-1, #336699)', '#000000')).toBe('#336699');
    expect(toHex('var(--token-1, rgb(0, 0, 255))', '#000000')).toBe('#0000ff');
    expect(toHex('hsl(0 0% 0%)', '#abcdef')).toBe('#abcdef');
    expect(toHex('', '#abcdef')).toBe('#abcdef');
  });

  it('renders a labelled <glyph-player> from the properties and registers the element', () => {
    const { container } = render(<GlyphPlayer {...defaults} scene="topo_waves" renderStyle="halftone" color1="rgb(0, 0, 0)" autoPause={false} ignoreReducedMotion label="Hero" />);
    const el = container.querySelector('glyph-player')!;
    expect(registered).toHaveBeenCalled();
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Hero');
    expect(el.getAttribute('scene')).toBe('topo_waves');
    expect(el.getAttribute('render-style')).toBe('halftone');
    expect(el.getAttribute('colors')).toBe('#000000,#38bdf8,#a855f7,#ffffff');
    expect(el.getAttribute('auto-pause')).toBe('false');
    expect(el.hasAttribute('ignore-reduced-motion')).toBe(true);
    expect(el.hasAttribute('preset')).toBe(false);
  });

  it('with a preset only the preset (plus the behaviour switches) is passed, so it is not overridden', () => {
    const { container } = render(<GlyphPlayer {...defaults} preset="  #preset=abc  " scene="ribbons" />);
    const el = container.querySelector('glyph-player')!;
    expect(el.getAttribute('preset')).toBe('#preset=abc');
    expect(el.hasAttribute('scene')).toBe(false);
    expect(el.hasAttribute('colors')).toBe(false);
    expect(el.getAttribute('hover-boost')).toBe('true');
  });

  it('declares property controls and hides the look controls when a preset is set', () => {
    const c = controls.current!;
    for (const key of ['preset', 'scene', 'renderStyle', 'color1', 'cellSize', 'bloom', 'autoPause', 'label']) expect(c).toHaveProperty(key);
    expect(c.scene.hidden!({ ...defaults, preset: 'x' } as never)).toBe(true);
    expect(c.scene.hidden!({ ...defaults, preset: '' } as never)).toBe(false);
    expect(c.kineticText.hidden!({ ...defaults, scene: 'ribbons' } as never)).toBe(true);
    expect(c.kineticText.hidden!({ ...defaults, scene: 'kinetic_text' } as never)).toBe(false);
  });
});
