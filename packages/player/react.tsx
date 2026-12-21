/**
 * @glyphart/player/react: React wrapper around the `<glyph-player>` Custom Element.
 *
 * - No React in the core bundle: this file is a separate entry (`@glyphart/player/react`) and `react` is an
 *   optional peer dependency.
 * - SSR-safe: nothing touches `window` / `document` at import time; the element is rendered as plain markup
 *   (already labelled for assistive tech) and the browser upgrades it once the component mounts.
 * - Every attribute is passed as a string, so it behaves the same on React 18 and 19.
 */
import {
  createElement,
  forwardRef,
  useEffect,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
} from 'react';
import {
  parseVars,
  registerGlyphPlayerElement,
  type GlyphPlayerHTMLElement,
  type GlyphPlayerOptions,
  type GlyphPlayerVars,
  type GlyphRenderStyle,
  type GlyphSceneId,
} from './index';

export { parseVars };
export type { GlyphPlayerHTMLElement, GlyphPlayerOptions, GlyphPlayerVars, GlyphRenderStyle, GlyphSceneId };

export interface GlyphPlayerProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'color'> {
  /** A Studio `#preset=` link, its hash, the bare base64, a JSON string, or a config / `.glyph` / options object. */
  preset?: string | Record<string, unknown>;
  /** Runtime preset variables override (object, JSON string, or `key=value;...` shorthand). */
  vars?: GlyphPlayerVars | string;
  scene?: GlyphSceneId;
  renderStyle?: GlyphRenderStyle;
  /** Exactly 4 hex colours (dark to highlight), as an array or a comma-separated string. */
  colors?: readonly [string, string, string, string] | string;
  cellSize?: number;
  speed?: number;
  intensity?: number;
  bloom?: number;
  trails?: number;
  rgbSplit?: number;
  glitch?: number;
  seamlessLoop?: boolean;
  loopDuration?: number;
  /** Default on: pause the GPU loop while offscreen. */
  autoPause?: boolean;
  /** Default on: scroll drives phase and orbit. */
  scrollReactive?: boolean;
  /** Default on: pointer hover boosts the animation. */
  hoverBoost?: boolean;
  kineticText?: string;
  /** Reveal animation of the `kinetic_text` scene (13 presets, e.g. `'typewriter'`); `'none'` = static text. Skipped under reduced motion. */
  kineticReveal?: GlyphPlayerOptions['kineticReveal'];
  kineticRevealDuration?: number;
  kineticRevealSeed?: number;
  kineticRevealLoop?: boolean;
  /** Accessible name of the artwork (same as `aria-label`). */
  label?: string;
  /** Keep animating even when the visitor asked for reduced motion (default: show one still frame). */
  ignoreReducedMotion?: boolean;
}

const PLAYER_PROPS: ReadonlySet<string> = new Set([
  'preset',
  'vars',
  'scene',
  'renderStyle',
  'colors',
  'cellSize',
  'speed',
  'intensity',
  'bloom',
  'trails',
  'rgbSplit',
  'glitch',
  'seamlessLoop',
  'loopDuration',
  'autoPause',
  'scrollReactive',
  'hoverBoost',
  'kineticText',
  'kineticReveal',
  'kineticRevealDuration',
  'kineticRevealSeed',
  'kineticRevealLoop',
  'label',
  'ignoreReducedMotion',
  'className',
  'style',
]);
const DEFAULT_LABEL = 'Animated ASCII artwork';
const DEFAULT_STYLE: CSSProperties = { display: 'block', width: '100%', height: 420 };

/** Maps the typed props to the attribute names of `<glyph-player>`; `undefined` values are skipped. */
export function glyphPlayerAttributes(props: GlyphPlayerProps): Record<string, string> {
  const out: Record<string, string> = {};
  const set = (name: string, value: string | number | boolean | undefined): void => {
    if (value === undefined) return;
    out[name] = String(value);
  };
  const { preset, vars, colors } = props;
  if (preset !== undefined) set('preset', typeof preset === 'string' ? preset : JSON.stringify(preset));
  if (vars !== undefined) set('vars', typeof vars === 'string' ? vars : JSON.stringify(vars));
  set('scene', props.scene);
  set('render-style', props.renderStyle);
  if (colors !== undefined) set('colors', typeof colors === 'string' ? colors : colors.join(','));
  set('cell-size', props.cellSize);
  set('speed', props.speed);
  set('intensity', props.intensity);
  set('bloom', props.bloom);
  set('trails', props.trails);
  set('rgb-split', props.rgbSplit);
  set('glitch', props.glitch);
  set('seamless-loop', props.seamlessLoop);
  set('loop-duration', props.loopDuration);
  set('auto-pause', props.autoPause);
  set('scroll-reactive', props.scrollReactive);
  set('hover-boost', props.hoverBoost);
  set('kinetic-text', props.kineticText);
  set('kinetic-reveal', props.kineticReveal);
  set('kinetic-reveal-duration', props.kineticRevealDuration);
  set('kinetic-reveal-seed', props.kineticRevealSeed);
  set('kinetic-reveal-loop', props.kineticRevealLoop);
  if (props.ignoreReducedMotion) set('ignore-reduced-motion', '');
  return out;
}

export const GlyphPlayer = forwardRef<GlyphPlayerHTMLElement, GlyphPlayerProps>(function GlyphPlayer(
  props,
  ref
): ReactElement {
  const { label, className, style } = props;
  // Everything that is not one of the player props goes straight to the element (id, data-*, aria-*, handlers...).
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!PLAYER_PROPS.has(key)) rest[key] = value;
  }

  // Registration only touches `customElements` in the browser (the core function is a no-op during SSR).
  useEffect(() => {
    registerGlyphPlayerElement();
  }, []);

  return createElement('glyph-player', {
    role: 'img',
    'aria-label': label ?? (rest['aria-labelledby'] ? undefined : DEFAULT_LABEL),
    ...rest,
    ...glyphPlayerAttributes(props),
    // `class` (not `className`) so React 18 and 19 both write the attribute on a custom element.
    ...(className ? { class: className } : {}),
    style: { ...DEFAULT_STYLE, ...style },
    ref,
  });
});
GlyphPlayer.displayName = 'GlyphPlayer';
