/**
 * @glyphart/player/svelte: Svelte 4/5 & SvelteKit SSR-safe wrapper around `@glyphart/player`.
 *
 * - Zero external imports: works with Svelte 4, Svelte 5 runes, and SvelteKit SSR without
 *   touching `window` or `document` at import time.
 * - `use:glyphPlayer` action works on both `<canvas>` (imperative WebGL mount) and
 *   `<glyph-player>` (registers the Custom Element and pushes live updates with 0 re-init).
 */
import {
  mountGlyphPlayer,
  parsePreset,
  parseVars,
  registerGlyphPlayerElement,
  type GlyphPlayerHandle,
  type GlyphPlayerHTMLElement,
  type GlyphPlayerOptions,
  type GlyphPlayerVars,
  type GlyphRenderStyle,
  type GlyphSceneId,
} from './index';

export { mountGlyphPlayer, parsePreset, parseVars, registerGlyphPlayerElement };
export type {
  GlyphPlayerHandle,
  GlyphPlayerHTMLElement,
  GlyphPlayerOptions,
  GlyphPlayerVars,
  GlyphRenderStyle,
  GlyphSceneId,
};

export interface GlyphPlayerSvelteParams {
  /** A Studio `#preset=` link, hash, base64, JSON string, or config / `.glyph` / options object. */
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
  autoPause?: boolean;
  scrollReactive?: boolean;
  hoverBoost?: boolean;
  kineticText?: string;
  /** Reveal animation of the `kinetic_text` scene (13 presets, e.g. `'typewriter'`); `'none'` = static text. Skipped under reduced motion. */
  kineticReveal?: GlyphPlayerOptions['kineticReveal'];
  kineticRevealDuration?: number;
  kineticRevealSeed?: number;
  kineticRevealLoop?: boolean;
  scale?: number;
  interactive?: boolean;
  edgeDetection?: boolean;
  ramp?: string;
  fontStack?: string;
  /** Accessible name of the artwork (mapped to `aria-label`). */
  label?: string;
  /** Keep animating even when `prefers-reduced-motion: reduce` is active. */
  ignoreReducedMotion?: boolean;
  /** Imperative pause toggle (`true` pauses, `false` resumes). */
  paused?: boolean;
}

export interface SvelteActionReturn<T = GlyphPlayerSvelteParams> {
  update?: (params?: T) => void;
  destroy?: () => void;
}

const OPTION_KEYS = [
  'scene',
  'renderStyle',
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
  'scale',
  'interactive',
  'edgeDetection',
  'ramp',
  'fontStack',
] as const;

function paramsToOptions(params?: GlyphPlayerSvelteParams): Partial<GlyphPlayerOptions> {
  if (!params) return {};
  const out: Partial<GlyphPlayerOptions> = params.preset !== undefined ? parsePreset(params.preset) : {};
  const o = out as Record<string, unknown>;
  const p = params as Record<string, unknown>;
  for (const key of OPTION_KEYS) {
    if (p[key] !== undefined) o[key] = p[key];
  }
  if (params.colors !== undefined) {
    const parts =
      typeof params.colors === 'string'
        ? params.colors.split(',').map((c) => c.trim())
        : params.colors.map((c) => c.trim());
    if (parts.length === 4 && parts.every(Boolean)) {
      out.colors = [parts[0], parts[1], parts[2], parts[3]];
    }
  }
  return out;
}

/**
 * SSR-safe attribute mapper for `<glyph-player {...glyphPlayerAttributes(props)} />`.
 * Skips `undefined` values so omitted attributes keep `<glyph-player>` defaults.
 */
export function glyphPlayerAttributes(props: GlyphPlayerSvelteParams): Record<string, string> {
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
  if (props.label !== undefined) set('aria-label', props.label);
  if (props.ignoreReducedMotion) set('ignore-reduced-motion', '');
  return out;
}

/**
 * Svelte Action (`use:glyphPlayer={params}`) supporting both:
 * - `<canvas use:glyphPlayer={...}>`: mounts WebGL via `mountGlyphPlayer`, updates via `setOptions` / `setVars` with 0 re-init, destroys on unmount.
 * - `<glyph-player use:glyphPlayer={...}>`: registers the Custom Element and pushes `setOptions` / `setVars` with 0 re-init.
 */
export function glyphPlayer(
  node: HTMLElement,
  params?: GlyphPlayerSvelteParams
): SvelteActionReturn<GlyphPlayerSvelteParams> {
  if (node.tagName === 'CANVAS') {
    const handle = mountGlyphPlayer(node as HTMLCanvasElement, paramsToOptions(params));
    if (params?.vars !== undefined) handle.setVars(parseVars(params.vars));
    if (params?.paused) handle.pause();
    return {
      update(next?: GlyphPlayerSvelteParams): void {
        const opts = paramsToOptions(next);
        if (Object.keys(opts).length > 0) handle.setOptions(opts);
        if (next?.vars !== undefined) handle.setVars(parseVars(next.vars));
        if (next?.paused === true) handle.pause();
        else if (next?.paused === false) handle.play();
      },
      destroy(): void {
        handle.destroy();
      },
    };
  }

  registerGlyphPlayerElement();
  if (typeof customElements !== 'undefined' && typeof customElements.upgrade === 'function') {
    customElements.upgrade(node);
  }
  const el = node as GlyphPlayerHTMLElement;

  const applyToElement = (next?: GlyphPlayerSvelteParams): void => {
    if (!next) return;
    if (next.label !== undefined) el.setAttribute('aria-label', next.label);
    if (next.ignoreReducedMotion !== undefined) {
      if (next.ignoreReducedMotion) el.setAttribute('ignore-reduced-motion', '');
      else el.removeAttribute('ignore-reduced-motion');
    }
    const opts = paramsToOptions(next);
    if (Object.keys(opts).length > 0 && typeof el.setOptions === 'function') {
      el.setOptions(opts);
    }
    if (next.vars !== undefined && typeof el.setVars === 'function') {
      el.setVars(parseVars(next.vars));
    }
    if (next.paused === true && typeof el.pause === 'function') el.pause();
    else if (next.paused === false && typeof el.play === 'function') el.play();
  };

  applyToElement(params);

  return {
    update(next?: GlyphPlayerSvelteParams): void {
      applyToElement(next);
    },
    destroy(): void {
      // `<glyph-player>` cleans up its own WebGL resources in `disconnectedCallback`.
    },
  };
}
