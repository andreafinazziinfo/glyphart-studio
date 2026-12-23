/**
 * @glyphart/player/vue: Vue 3 wrapper around `@glyphart/player` (`<glyph-player>` & canvas directives).
 *
 * - Optional peer `vue` (`^3.3.0`), externalized so Vue is never bundled into the core.
 * - SSR-safe: importing touches no `window` / `document`; custom element registration runs in `onMounted`.
 */
import {
  defineComponent,
  h,
  onMounted,
  ref,
  watch,
  type ObjectDirective,
  type Plugin,
  type PropType,
} from 'vue';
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

export interface GlyphPlayerProps {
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
  /** Default on: pause the GPU loop while offscreen or tab is hidden. */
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
  /** Keep animating even when `prefers-reduced-motion: reduce` is active. */
  ignoreReducedMotion?: boolean;
}

export interface GlyphPlayerDirectiveOptions extends GlyphPlayerProps {
  scale?: number;
  interactive?: boolean;
  edgeDetection?: boolean;
  ramp?: string;
  fontStack?: string;
  paused?: boolean;
}

const DEFAULT_LABEL = 'Animated ASCII artwork';
const DEFAULT_STYLE: Record<string, string> = { display: 'block', width: '100%', height: '420px' };

/** Props that map 1:1 to an option and to a kebab-case attribute (`cellSize` -> `cell-size`). */
const SHARED_KEYS = [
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
] as const;

/** Maps typed Vue props to `<glyph-player>` HTML attributes; `undefined` values are skipped. */
export function glyphPlayerAttributes(props: GlyphPlayerProps): Record<string, string> {
  const out: Record<string, string> = {};
  const set = (name: string, value: unknown): void => {
    if (value !== undefined) out[name] = String(value);
  };
  const { preset, vars, colors } = props;
  const json = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));
  if (preset !== undefined) set('preset', json(preset));
  if (vars !== undefined) set('vars', json(vars));
  if (colors !== undefined) set('colors', typeof colors === 'string' ? colors : colors.join(','));
  for (const key of SHARED_KEYS) set(key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), props[key]);
  if (props.ignoreReducedMotion) set('ignore-reduced-motion', '');
  return out;
}

const optBool = { type: Boolean as PropType<boolean | undefined>, default: undefined };

/** Vue 3 `<GlyphPlayer>` component wrapping the `<glyph-player>` Custom Element. */
export const GlyphPlayer = defineComponent({
  name: 'GlyphPlayer',
  props: {
    preset: [String, Object] as PropType<string | Record<string, unknown>>,
    vars: [String, Object] as PropType<GlyphPlayerVars | string>,
    scene: String as PropType<GlyphSceneId>,
    renderStyle: String as PropType<GlyphRenderStyle>,
    colors: [Array, String] as PropType<readonly [string, string, string, string] | string>,
    cellSize: Number,
    speed: Number,
    intensity: Number,
    bloom: Number,
    trails: Number,
    rgbSplit: Number,
    glitch: Number,
    seamlessLoop: optBool,
    loopDuration: Number,
    autoPause: optBool,
    scrollReactive: optBool,
    hoverBoost: optBool,
    kineticText: String,
    kineticReveal: String as PropType<GlyphPlayerOptions['kineticReveal']>,
    kineticRevealDuration: Number,
    kineticRevealSeed: Number,
    kineticRevealLoop: optBool,
    label: String,
    ignoreReducedMotion: optBool,
  },
  setup(props, { attrs, expose }) {
    const elRef = ref<GlyphPlayerHTMLElement | null>(null);

    onMounted(() => {
      registerGlyphPlayerElement();
      if (props.vars !== undefined) {
        elRef.value?.setVars(parseVars(props.vars));
      }
    });

    watch(
      () => props.vars,
      (next) => {
        if (next !== undefined) elRef.value?.setVars(parseVars(next));
      },
      { deep: true }
    );

    expose({
      setVars: (v: GlyphPlayerVars): void => elRef.value?.setVars(v),
      setOptions: (patch: Partial<GlyphPlayerOptions>): void => elRef.value?.setOptions(patch),
      play: (): void => elRef.value?.play(),
      pause: (): void => elRef.value?.pause(),
      element: elRef,
    });

    return () => {
      const ariaLabel = props.label ?? (attrs['aria-labelledby'] ? undefined : DEFAULT_LABEL);
      const userStyle = attrs.style && typeof attrs.style === 'object' ? (attrs.style as Record<string, unknown>) : undefined;
      return h('glyph-player', {
        role: 'img',
        ...(ariaLabel !== undefined ? { 'aria-label': ariaLabel } : {}),
        ...attrs,
        ...glyphPlayerAttributes(props),
        style: userStyle ? { ...DEFAULT_STYLE, ...userStyle } : attrs.style ?? DEFAULT_STYLE,
        ref: elRef,
      });
    };
  },
});

const OPTION_KEYS = [...SHARED_KEYS, 'scale', 'interactive', 'edgeDetection', 'ramp', 'fontStack'] as const;

function toPlayerOptions(opts?: GlyphPlayerDirectiveOptions): Partial<GlyphPlayerOptions> {
  if (!opts) return {};
  const out: Partial<GlyphPlayerOptions> = opts.preset !== undefined ? parsePreset(opts.preset) : {};
  const o = out as Record<string, unknown>;
  const src = opts as Record<string, unknown>;
  for (const key of OPTION_KEYS) {
    if (src[key] !== undefined) o[key] = src[key];
  }
  if (opts.colors !== undefined) {
    const parts =
      typeof opts.colors === 'string'
        ? opts.colors.split(',').map((c) => c.trim())
        : opts.colors.map((c) => c.trim());
    if (parts.length === 4 && parts.every(Boolean)) {
      out.colors = [parts[0], parts[1], parts[2], parts[3]];
    }
  }
  return out;
}

const canvasHandles = new WeakMap<HTMLElement, GlyphPlayerHandle>();

type Target = GlyphPlayerHandle | GlyphPlayerHTMLElement;

/** Pushes directive options onto a canvas handle or a `<glyph-player>` (`update`: also resumes on `paused: false`). */
function sync(t: Target, val: GlyphPlayerDirectiveOptions | undefined, update: boolean, skipOptions?: boolean): void {
  const opts = skipOptions ? {} : toPlayerOptions(val);
  if (Object.keys(opts).length > 0) t.setOptions?.(opts);
  if (val?.vars !== undefined) t.setVars?.(parseVars(val.vars));
  if (val?.paused === true) t.pause?.();
  else if (update && val?.paused === false) t.play?.();
}

/** Vue 3 directive (`v-glyph-player`) supporting both `<canvas>` and `<glyph-player>` elements. */
export const vGlyphPlayer: ObjectDirective<HTMLElement, GlyphPlayerDirectiveOptions | undefined> = {
  mounted(el, binding) {
    const val = binding.value;
    if (el.tagName === 'CANVAS') {
      const handle = mountGlyphPlayer(el as HTMLCanvasElement, toPlayerOptions(val));
      canvasHandles.set(el, handle);
      sync(handle, val, false, true);
      return;
    }
    registerGlyphPlayerElement();
    if (typeof customElements !== 'undefined' && typeof customElements.upgrade === 'function') {
      customElements.upgrade(el);
    }
    sync(el as GlyphPlayerHTMLElement, val, false);
  },
  updated(el, binding) {
    sync(canvasHandles.get(el) ?? (el as GlyphPlayerHTMLElement), binding.value, true);
  },
  unmounted(el) {
    const handle = canvasHandles.get(el);
    if (handle) {
      handle.destroy();
      canvasHandles.delete(el);
    }
  },
};

/** Vue 3 directive (`v-glyph-vars`) that pushes live runtime variables onto `<glyph-player>` with 0 re-init. */
export const vGlyphVars: ObjectDirective<GlyphPlayerHTMLElement, GlyphPlayerVars | string | undefined> = {
  mounted(el, binding) {
    if (binding.value !== undefined) el.setVars?.(parseVars(binding.value));
  },
  updated(el, binding) {
    if (binding.value !== undefined) el.setVars?.(parseVars(binding.value));
  },
};

/** Vue 3 plugin: registers `<glyph-player>`, global `<GlyphPlayer>`, `v-glyph-player`, and `v-glyph-vars`. */
export const GlyphPlayerPlugin: Plugin = {
  install(app) {
    registerGlyphPlayerElement();
    app.component('GlyphPlayer', GlyphPlayer);
    app.directive('glyph-player', vGlyphPlayer);
    app.directive('glyph-vars', vGlyphVars);
  },
};
