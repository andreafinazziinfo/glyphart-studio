/**
 * GlyphArt Player: Framer code component.
 *
 * How to use (details in docs/EMBED.md):
 *   1. In Framer open Assets -> Code -> "+" -> New Component, name it "GlyphPlayer", paste this whole file.
 *   2. Drop the component on the canvas. Everything below shows up as properties in the right-hand panel.
 *   3. Paste a Studio preset link (Export Center -> Copy share link) into "Preset", or tweak the properties.
 *
 * The player is loaded from a CDN as an ES module. Before @glyphart/player is on npm, host `dist/index.mjs`
 * yourself (Framer: Assets -> upload file, then paste its URL in PLAYER_URL).
 *
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight any
 * @framerIntrinsicWidth 640
 * @framerIntrinsicHeight 360
 * @framerDisableUnlink
 */
import { createElement, useEffect, useState, type CSSProperties } from 'react';
import { addPropertyControls, ControlType, RenderTarget } from 'framer';
import { registerGlyphPlayerElement } from 'https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/index.mjs';

type Scene = 'humanoid_3d' | 'ribbons' | 'sdf_torus' | 'fluid_swirl' | 'curl_aurora' | 'topo_waves' | 'kinetic_text';
type Style = 'ascii' | 'halftone' | 'pixel' | 'atkinson' | 'braille_dots';

interface Props {
  preset: string;
  scene: Scene;
  renderStyle: Style;
  color1: string;
  color2: string;
  color3: string;
  color4: string;
  cellSize: number;
  speed: number;
  intensity: number;
  bloom: number;
  trails: number;
  rgbSplit: number;
  glitch: number;
  kineticText: string;
  kineticReveal: string;
  kineticRevealDuration: number;
  kineticRevealLoop: boolean;
  autoPause: boolean;
  scrollReactive: boolean;
  hoverBoost: boolean;
  ignoreReducedMotion: boolean;
  label: string;
  style?: CSSProperties;
}

/** Framer colour values are hex, rgb()/rgba() or `var(--token, #hex)`; the player wants #rrggbb. */
export function toHex(input: string, fallback: string): string {
  const value = (input || '').trim();
  const token = /var\([^,]+,\s*(.+)\)$/.exec(value);
  const raw = token ? token[1].trim() : value;
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(raw);
  if (rgb) {
    return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`;
  }
  return fallback;
}

export default function GlyphPlayer(props: Props) {
  const [player, setPlayer] = useState<(HTMLElement & { pause(): void; play(): void }) | null>(null);
  const inEditor = RenderTarget.current() === RenderTarget.canvas;

  useEffect(() => {
    registerGlyphPlayerElement(); // no-op on the server, idempotent in the browser
  }, []);

  // In the Framer editor canvas render one still frame instead of a live GPU loop.
  useEffect(() => {
    if (!inEditor || !player) return undefined;
    player.play();
    const id = window.setTimeout(() => player.pause(), 400);
    return () => window.clearTimeout(id);
  }, [inEditor, player, props.scene, props.renderStyle, props.preset]);

  const attrs: Record<string, string> = {
    scene: props.scene,
    'render-style': props.renderStyle,
    colors: [
      toHex(props.color1, '#1638b8'),
      toHex(props.color2, '#38bdf8'),
      toHex(props.color3, '#a855f7'),
      toHex(props.color4, '#ffffff'),
    ].join(','),
    'cell-size': String(props.cellSize),
    speed: String(props.speed),
    intensity: String(props.intensity),
    bloom: String(props.bloom),
    trails: String(props.trails),
    'rgb-split': String(props.rgbSplit),
    glitch: String(props.glitch),
    'kinetic-text': props.kineticText,
    'kinetic-reveal': props.kineticReveal,
    'kinetic-reveal-duration': String(props.kineticRevealDuration),
    'kinetic-reveal-loop': String(props.kineticRevealLoop),
    'auto-pause': String(props.autoPause),
    'scroll-reactive': String(props.scrollReactive),
    'hover-boost': String(props.hoverBoost),
  };
  if (props.ignoreReducedMotion) attrs['ignore-reduced-motion'] = '';
  // A preset sets the whole look; the properties above stay the fallback when it is empty or unreadable.
  // (Explicit attributes win over a preset, so with a preset only the preset is passed.)
  const preset = props.preset.trim();
  const finalAttrs = preset ? { preset, 'auto-pause': attrs['auto-pause'], 'scroll-reactive': attrs['scroll-reactive'], 'hover-boost': attrs['hover-boost'] } : attrs;

  return createElement('glyph-player', {
    ref: setPlayer,
    role: 'img',
    'aria-label': props.label || 'Animated ASCII artwork',
    ...finalAttrs,
    style: { display: 'block', width: '100%', height: '100%', ...props.style },
  });
}

GlyphPlayer.defaultProps = {
  preset: '',
  scene: 'humanoid_3d',
  renderStyle: 'ascii',
  color1: '#1638b8',
  color2: '#38bdf8',
  color3: '#a855f7',
  color4: '#ffffff',
  cellSize: 8,
  speed: 1,
  intensity: 1,
  bloom: 0.55,
  trails: 0.25,
  rgbSplit: 0.12,
  glitch: 0,
  kineticText: 'GLYPHART',
  kineticReveal: 'none',
  kineticRevealDuration: 2,
  kineticRevealLoop: false,
  autoPause: true,
  scrollReactive: true,
  hoverBoost: true,
  ignoreReducedMotion: false,
  label: 'Animated ASCII artwork',
  width: 640,
  height: 360,
};

const hasPreset = (p: Props) => p.preset.trim().length > 0;

addPropertyControls(GlyphPlayer, {
  preset: {
    type: ControlType.String,
    title: 'Preset',
    defaultValue: '',
    placeholder: 'Paste a Studio share link',
    description: 'Studio: Export Center -> Copy share link. Overrides the look properties below.',
  },
  scene: {
    type: ControlType.Enum,
    title: 'Scene',
    defaultValue: 'humanoid_3d',
    options: ['humanoid_3d', 'ribbons', 'sdf_torus', 'fluid_swirl', 'curl_aurora', 'topo_waves', 'kinetic_text', 'fire_embers', 'water_caustics', 'wind_flow'],
    optionTitles: ['Humanoid 3D', 'Ribbons', 'SDF torus', 'Fluid swirl', 'Curl aurora', 'Topo waves', 'Kinetic text', 'Fire embers', 'Water caustics', 'Wind flow'],
    hidden: hasPreset,
  },
  renderStyle: {
    type: ControlType.Enum,
    title: 'Style',
    defaultValue: 'ascii',
    options: ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'],
    optionTitles: ['ASCII', 'Halftone', 'Pixel', 'Atkinson', 'Braille'],
    hidden: hasPreset,
  },
  kineticText: { type: ControlType.String, title: 'Text', defaultValue: 'GLYPHART', hidden: (p: Props) => hasPreset(p) || p.scene !== 'kinetic_text' },
  kineticReveal: {
    type: ControlType.Enum,
    title: 'Text reveal',
    defaultValue: 'none',
    options: ['none', 'typewriter', 'blink_cursor', 'scramble', 'decode', 'shuffle_in', 'wave', 'cascade', 'slide_in', 'rain_in', 'fade_glyph', 'flicker_on', 'zoom_pop', 'glitch'],
    hidden: (p: Props) => hasPreset(p) || p.scene !== 'kinetic_text',
  },
  kineticRevealDuration: { type: ControlType.Number, title: 'Reveal secs', defaultValue: 2, min: 0.2, max: 20, step: 0.1, hidden: (p: Props) => hasPreset(p) || p.scene !== 'kinetic_text' || p.kineticReveal === 'none' },
  kineticRevealLoop: { type: ControlType.Boolean, title: 'Reveal loop', defaultValue: false, hidden: (p: Props) => hasPreset(p) || p.scene !== 'kinetic_text' || p.kineticReveal === 'none' },
  color1: { type: ControlType.Color, title: 'Color 1', defaultValue: '#1638b8', hidden: hasPreset },
  color2: { type: ControlType.Color, title: 'Color 2', defaultValue: '#38bdf8', hidden: hasPreset },
  color3: { type: ControlType.Color, title: 'Color 3', defaultValue: '#a855f7', hidden: hasPreset },
  color4: { type: ControlType.Color, title: 'Color 4', defaultValue: '#ffffff', hidden: hasPreset },
  cellSize: { type: ControlType.Number, title: 'Cell size', defaultValue: 8, min: 3, max: 32, step: 1, hidden: hasPreset },
  speed: { type: ControlType.Number, title: 'Speed', defaultValue: 1, min: 0, max: 5, step: 0.1, hidden: hasPreset },
  intensity: { type: ControlType.Number, title: 'Intensity', defaultValue: 1, min: 0.1, max: 3, step: 0.1, hidden: hasPreset },
  bloom: { type: ControlType.Number, title: 'Bloom', defaultValue: 0.55, min: 0, max: 1.5, step: 0.05, hidden: hasPreset },
  trails: { type: ControlType.Number, title: 'Trails', defaultValue: 0.25, min: 0, max: 0.92, step: 0.01, hidden: hasPreset },
  rgbSplit: { type: ControlType.Number, title: 'RGB split', defaultValue: 0.12, min: 0, max: 1, step: 0.01, hidden: hasPreset },
  glitch: { type: ControlType.Number, title: 'Glitch', defaultValue: 0, min: 0, max: 1, step: 0.01, hidden: hasPreset },
  autoPause: { type: ControlType.Boolean, title: 'Pause offscreen', defaultValue: true },
  scrollReactive: { type: ControlType.Boolean, title: 'Scroll reactive', defaultValue: true },
  hoverBoost: { type: ControlType.Boolean, title: 'Hover boost', defaultValue: true },
  ignoreReducedMotion: {
    type: ControlType.Boolean,
    title: 'Ignore reduced motion',
    defaultValue: false,
    description: 'By default visitors who ask for reduced motion see one still frame.',
  },
  label: { type: ControlType.String, title: 'Alt text', defaultValue: 'Animated ASCII artwork' },
});
