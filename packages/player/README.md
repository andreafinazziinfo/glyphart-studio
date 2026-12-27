# `@glyphart/player`

Lightweight, zero-dependency WebGL1 runtime (`~56 kB` raw / `~17 kB` gzip for the ESM build, CI budget `< 30 kB` gzip; exact figures at the bottom) for rendering **GlyphArt Studio** ASCII HD 64, Halftone Dots, Pixel Mosaic, Atkinson Dither, and Braille Matrix animations anywhere on the web.

## Features

- **Zero dependencies** — pure TypeScript + WebGL1 + Canvas2D glyph atlas
- **10 procedural scenes**: `humanoid_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `fire_embers`, `water_caustics`, `wind_flow` (the last three use the Studio's own GLSL; they have no audio input in the player). The Studio scene ids `model_3d` and `media_upload` are accepted (so a Studio config can be passed through) but the player has no Three.js, model loader or media input: `model_3d` renders `humanoid_3d` and `media_upload` renders `ribbons`.
- **5 of the Studio's 12 render styles** (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`). The 7 GPU-only looks of the Studio (`native`, `crt_vhs`, `liquid_glass`, `contour_ink`, `risograph`, `stipple_dither`, `edge`) are not part of the player: a project or preset that uses one is shown in the default `ascii` style, and `npx @glyphart/player encode` does not warn about it
- **Multi-pass VFX** — motion trails FBO, separable bloom, RGB chromatic split, ASCII glitch, seamless looping
- **Runtime preset variables (`vars` & `setVars()`)** — override uniforms, single palette stops (`c0`..`c3`), or kinetic `text` live with **0 WebGL re-init**
- **Embed Pro ergonomics** — `IntersectionObserver` auto-pause offscreen, scroll-reactive phase/orbit, pointer hover boost, and leak-free `destroy()`
- **Native `<glyph-player>` Custom Element** for zero-build HTML, Webflow, Wix, WordPress and Framer embeds, with a `preset` attribute that takes a Studio share link
- **First-class framework wrappers** — **React** (`@glyphart/player/react`, ~1.0 kB gzip), **Vue 3** (`@glyphart/player/vue`, ~1.65 kB gzip), **Svelte 4/5** (`@glyphart/player/svelte`, ~1.2 kB gzip), all SSR-safe and under `< 2 kB` gzip, plus a **Framer code component** and a **classic `<script src>` build**
- **Accessible by default**: the element is a labelled image and shows one still frame for visitors who prefer reduced motion
- **CLI** (`npx @glyphart/player encode project.glyph`) that turns a `.glyph` project or share link into attributes

Full integration guide for site builders, including CSP notes: [docs/EMBED.md](../../docs/EMBED.md).

---

## Installation

> **Not published yet.** `@glyphart/player` is not on npm: the first publish is pending an owner action (see [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md)). The command below will work after that. Until then build it from this repository:
>
> ```bash
> git clone https://github.com/andreafinazziinfo/glyphart-studio.git && cd glyphart-studio
> npm ci && npm run build:player   # emits packages/player/dist/{index,react,vue,svelte}.{mjs,cjs,d.ts}
> ```
>
> Requires Node.js `>= 18` to use the package; building from the repository requires Node.js `>= 22`.

```bash
npm install @glyphart/player   # available after the first npm publish
```

---

## Vanilla HTML (`<glyph-player>` Web Component)

```html
<script type="module">
  import { registerGlyphPlayerElement } from '@glyphart/player';
  registerGlyphPlayerElement();
</script>

<glyph-player
  scene="humanoid_3d"
  render-style="ascii"
  colors="#1638b8,#38bdf8,#a855f7,#ffffff"
  cell-size="8"
  speed="1"
  intensity="1"
  bloom="0.55"
  trails="0.25"
  rgb-split="0.12"
  glitch="0"
  seamless-loop
  loop-duration="6"
  auto-pause
  scroll-reactive
  hover-boost
  style="display:block;width:100%;height:540px;border-radius:16px;overflow:hidden;"
></glyph-player>
```

Attributes (all observed, so changing one at runtime updates the player): `preset`, `vars`, `scene`, `render-style`, `colors` (exactly 4 comma-separated hex values), `cell-size`, `speed`, `intensity`, `bloom`, `trails`, `rgb-split`, `glitch`, `seamless-loop`, `loop-duration`, `auto-pause`, `scroll-reactive`, `hover-boost`, `kinetic-text`, `kinetic-reveal`, `kinetic-reveal-duration`, `kinetic-reveal-seed`, `kinetic-reveal-loop`, `ignore-reduced-motion`.

Boolean attributes are true when present with no value (or any value other than `false` / `0`). `auto-pause`, `scroll-reactive` and `hover-boost` default to **on**, so to turn one off write `auto-pause="false"`; removing the attribute does not disable it. `seamless-loop` defaults to off. The element also exposes `setOptions(patch)`, `setVars(vars)`, `play()` and `pause()`. If WebGL is unavailable the player does nothing (no error is thrown).

### Studio preset (`preset` attribute and `parsePreset`)

Copy a link from the Studio (Export Center, **Copy link**) and paste it into the element. It accepts the whole link, the `#preset=...` hash, the bare base64 or a JSON string; explicit attributes win over the preset, the preset wins over the defaults.

```html
<glyph-player preset="https://your-studio-url/#preset=eyJzY2VuZSI6InRvcG9fd2F2ZXMi..." cell-size="12"></glyph-player>
```

`parsePreset(input)` returns the sanitised `Partial<GlyphPlayerOptions>` (never throws; unknown keys, wrong types, custom GLSL and anything the player cannot render are dropped). It accepts a link, a string, a Studio config, a `.glyph` project or player options, so it also works with `mountGlyphPlayer(canvas, parsePreset(link))`.

**Multi-scene projects (`.glyph` v7, `glyphart-multiscene`).** The player shows one scene: `parsePreset` and `npx @glyphart/player encode|decode` read the scene that was open when the project was saved (`activeScene`, the first scene if that is missing or out of range), exactly as stored. The other scenes, the transitions and the project variables are not applied (the CLI says so on stderr). For a faithful copy of another scene, use the per-scene **Export scene … as .glyph** button in the Studio *Project* tab (it writes a v5 file) and publish that file.

### Runtime preset variables (`vars` attribute, `parseVars`, and `setVars()`)

Override uniforms, single palette stops (`c0`..`c3`), or kinetic `text` live with **0 WebGL re-init** (shader programs and FBOs are never recreated; text texture re-uploads only if text changes). Precedence: `defaults < preset < explicit attributes < vars attribute < imperative setVars()`.

```html
<glyph-player id="hero" preset="..." vars="speed=1.8;bloom=0.9;c1=#ff00aa;text=LIVE"></glyph-player>
<script>
  document.querySelector('#hero').setVars({ bloom: 1.2, c2: '#38bdf8' });
</script>
```

`parseVars(input)` accepts a plain object, a JSON string (`{...}`), or concise `key=value;key2=value2` shorthand, enforces a 16 KB cap and an explicit key allowlist (`hasOwnProperty`, blocking `__proto__` / `constructor`), and never throws.

### Accessibility

The element sets `role="img"` and `aria-label="Animated ASCII artwork"` (override both with your own attributes) and hides its canvas from assistive technology. With `prefers-reduced-motion: reduce` it draws one still frame and stops, and follows the setting live; add `ignore-reduced-motion` to opt out.

### CLI

```bash
npx @glyphart/player encode project.glyph              # attributes, one per line
npx @glyphart/player encode "<link>" --format html     # attrs | html | react | hash | json
npx @glyphart/player encode project.glyph --compact    # a single preset="..." attribute
npx @glyphart/player decode "<link>"                   # the options the player will use
```

Run `npx @glyphart/player --help` for all options. It prints a `note:` for everything the player cannot render.

### Classic script (Webflow, Wix, WordPress, plain HTML)

No module syntax needed; `dist/glyph-player.global.js` registers the element and exposes the API as `window.GlyphArtPlayer`:

```html
<script src="https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/glyph-player.global.js" defer></script>
<glyph-player preset="..." aria-label="Hero artwork" style="display:block;width:100%;height:420px"></glyph-player>
```

(The CDN URL works only after the first npm publish; until then host `dist/glyph-player.global.js` yourself.) Step-by-step recipes per builder and CSP notes: [docs/EMBED.md](../../docs/EMBED.md).

---

## Imperative Canvas API (`mountGlyphPlayer`)

```ts
import { mountGlyphPlayer } from '@glyphart/player';

const canvas = document.querySelector<HTMLCanvasElement>('#hero-canvas')!;
const player = mountGlyphPlayer(canvas, {
  scene: 'ribbons',
  renderStyle: 'ascii',
  colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
  cellSize: 8,
  bloom: 0.6,
  trails: 0.3,
  autoPause: true,
  scrollReactive: true,
  hoverBoost: true,
});

// Live updates without recreating the WebGL context
player.setOptions({ renderStyle: 'braille_dots', glitch: 0.25 });

// Playback controls
player.pause();
player.play();

// Leak-free teardown (cancels RAF, observers, listeners, WebGL FBOs & shaders)
player.destroy();
```

---

## React

`@glyphart/player/react` is a subpath of this package (optional peer dependency `react ^18 || ^19`; React is not part of the core bundle). SSR-safe: importing touches no `window`, and on the server it renders the labelled `<glyph-player>` tag.

```tsx
import { useRef } from 'react';
import { GlyphPlayer, type GlyphPlayerHTMLElement } from '@glyphart/player/react';

export function Hero() {
  const ref = useRef<GlyphPlayerHTMLElement>(null); // the element: play() / pause() / setOptions() / setVars()
  return (
    <GlyphPlayer
      ref={ref}
      scene="curl_aurora"
      renderStyle="halftone"
      colors={['#1638b8', '#38bdf8', '#a855f7', '#ffffff']}
      vars={{ speed: 1.5, c1: '#ff00aa' }}
      seamlessLoop
      loopDuration={8}
      label="Animated hero artwork"
      style={{ height: 480 }}
    />
  );
}
```

Props mirror the attributes (`preset`, `vars`, `scene`, `renderStyle`, `colors`, `cellSize`, `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `seamlessLoop`, `loopDuration`, `autoPause`, `scrollReactive`, `hoverBoost`, `kineticText`, `kineticReveal`, `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`, `ignoreReducedMotion`) plus `label`, `className`, `style` and any HTML attribute. `preset` and `vars` also accept objects. If you need full control of the canvas, `mountGlyphPlayer` in a `useEffect` still works.

---

## Vue 3

`@glyphart/player/vue` is a subpath of this package (optional peer `vue ^3.3.0`, SSR-safe, `~1.65 kB` gzip).

```vue
<script setup lang="ts">
import { reactive, ref } from 'vue';
import { GlyphPlayer } from '@glyphart/player/vue';

const playerRef = ref<InstanceType<typeof GlyphPlayer> | null>(null);
const vars = reactive({ speed: 1.5, bloom: 0.9, c1: '#ff00aa' });
</script>

<template>
  <GlyphPlayer ref="playerRef" scene="curl_aurora" :vars="vars" label="Animated hero artwork" />
</template>
```

Also exports `vGlyphPlayer` (for `<canvas v-glyph-player="opts">` and `<glyph-player v-glyph-player="opts">`), `vGlyphVars`, `GlyphPlayerPlugin`, `glyphPlayerAttributes`, and core helpers/types. Watching `:vars` pushes updates via `setVars()` with **0 WebGL re-init**.

---

## Svelte (4 / 5 / SvelteKit)

`@glyphart/player/svelte` has **zero external imports** (optional peer `svelte ^4 || ^5`, SSR-safe, `~1.2 kB` gzip).

```svelte
<script lang="ts">
  import { glyphPlayer, glyphPlayerAttributes } from '@glyphart/player/svelte';

  let bloom = $state(0.8);
  const attrs = glyphPlayerAttributes({ scene: 'ribbons', label: 'Hero artwork' });
</script>

<glyph-player {...attrs} use:glyphPlayer={{ vars: { bloom, c1: '#ff00aa' } }}></glyph-player>
<!-- or directly on a <canvas>: -->
<canvas use:glyphPlayer={{ scene: 'ribbons', vars: { bloom } }} style="width:100%;height:420px;display:block"></canvas>
```

---

## Next.js (App Router)

The React wrapper above already starts with `'use client'`, so `<GlyphPlayer />` can be used from a Server Component. To drive the canvas yourself, mark your component with `'use client'` so WebGL only initializes in the browser:

```tsx
'use client';

import { useEffect, useRef } from 'react';
import { mountGlyphPlayer } from '@glyphart/player';

export default function HeroAsciiBackground() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const player = mountGlyphPlayer(ref.current, {
      scene: 'curl_aurora',
      renderStyle: 'halftone',
      seamlessLoop: true,
      loopDuration: 8,
      autoPause: true,
      scrollReactive: true,
    });
    return () => player.destroy();
  }, []);

  return <canvas ref={ref} className="w-full h-[540px] block bg-black" />;
}
```

---

## Framer (Code Component)

Paste [`framer/GlyphPlayer.tsx`](./framer/GlyphPlayer.tsx) into a new Code Component (Assets -> Code -> + -> New Component). It exposes property controls for the preset link, scene, style, four colours, cell size, speed, intensity, bloom, trails, RGB split, glitch, the behaviour switches and alt text. Before the npm publish, host `dist/index.mjs` yourself and change the import URL at the top of the file. Details: [docs/EMBED.md](../../docs/EMBED.md#5-framer).

---

## Webflow, Wix, WordPress

Load the classic script once, then place the tag in an Embed / Custom HTML element (see [Classic script](#classic-script-webflow-wix-wordpress-plain-html) above):

```html
<script src="SCRIPT_URL" defer></script>
<glyph-player scene="topo_waves" render-style="ascii" colors="#0f296b,#0284c7,#7dd3fc,#ffffff"
  aria-label="Topographic waves" style="display:block;width:100%;height:420px"></glyph-player>
```

Per-builder steps (Webflow Embed, Wix Custom element, WordPress `wp_enqueue_script`) and the CSP table are in [docs/EMBED.md](../../docs/EMBED.md#4-webflow-wix-wordpress-and-plain-html).

---

## API Reference

### `GlyphPlayerOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `scene` | `GlyphSceneId` | `'humanoid_3d'` | Active procedural/fluid/typography scene |
| `renderStyle` | `GlyphRenderStyle` | `'ascii'` | `'ascii' \| 'halftone' \| 'pixel' \| 'atkinson' \| 'braille_dots'` |
| `colors` | `[string, string, string, string]` | `['#1638b8', '#38bdf8', '#a855f7', '#ffffff']` | 4-stop gradient palette (dark → highlight) |
| `cellSize` | `number` | `8` | Character / dot / mosaic cell width in CSS px (clamped to `3..32`) |
| `speed` | `number` | `1.0` | Simulation speed multiplier (`0..5`) |
| `intensity` | `number` | `1.0` | Scene energy / luminance intensity (`0.1..3`) |
| `bloom` | `number` | `0.55` | Multi-pass bloom intensity (`0..1.5`) |
| `trails` | `number` | `0.25` | Temporal motion trail persistence (`0..0.92`) |
| `rgbSplit` | `number` | `0.12` | Chromatic aberration amount (`0..1`) |
| `glitch` | `number` | `0.0` | Row-tear + glyph jitter intensity (`0..1`) |
| `seamlessLoop` | `boolean` | `false` | Maps time cleanly across `loopDuration` |
| `loopDuration` | `number` | `6` | Loop period in seconds (`>= 2`) |
| `autoPause` | `boolean` | `true` | Pauses the GPU loop while the canvas is offscreen (`IntersectionObserver`) or the tab is hidden (`visibilitychange`); resumes when both are visible |
| `scrollReactive` | `boolean` | `true` | Couples page scroll to phase & 3D orbit yaw |
| `hoverBoost` | `boolean` | `true` | Boosts speed, intensity & bloom on pointer hover |
| `kineticText` | `string` | `'GLYPHART'` | Text displayed when `scene: 'kinetic_text'` |
| `kineticReveal` | `'none'` or one of `typewriter`, `blink_cursor`, `scramble`, `decode`, `shuffle_in`, `wave`, `cascade`, `slide_in`, `rain_in`, `fade_glyph`, `flicker_on`, `zoom_pop`, `glitch` | `'none'` | Reveal animation of the `kinetic_text` text (same presets as the Studio). `<glyph-player>` shows the final text when the visitor prefers reduced motion |
| `kineticRevealDuration` | `number` | `2` | Seconds the reveal takes (0.2 to 20) |
| `kineticRevealSeed` | `number` | `1` | Seed of the reveal's random choices (0 to 999999) |
| `kineticRevealLoop` | `boolean` | `false` | Replay the reveal forever (with a 1 s hold on the final text) |
| `ramp` | `string` | 64-level default ramp | Characters ordered from dark to light |
| `fontStack` | `string` | system monospace stack | CSS font stack used to build the glyph atlas |
| `interactive` | `boolean` | `true` | Pointer drag orbits the camera / drives fluid scenes |
| `scale` | `number` | `1.0` | Scene scale multiplier (clamped to `0.25..4`) |
| `edgeDetection` | `boolean` | `true` | Directional Sobel edge glyphs |

`ramp`, `fontStack`, `interactive`, `scale` and `edgeDetection` are options of `mountGlyphPlayer` / `setOptions` (`scale` and `edgeDetection` can also be set via `preset` or `vars`). Defaults are exported as `DEFAULT_GLYPH_PLAYER_OPTIONS`.

### `GlyphPlayerVars`

Runtime variables accepted by `<glyph-player vars="...">`, `parseVars()`, and `setVars()`: `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `cellSize`, `scale`, `loopDuration`, `colors` (4-stop array or comma string), `c0` / `c1` / `c2` / `c3` (single-stop hex overrides), `text` (alias for `kineticText`), `kineticText`, `scene`, `renderStyle`, `seamlessLoop`, `edgeDetection`, and the text reveal: `kineticReveal` (a preset id or `'none'`), `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`. Changing the reveal restarts it; a visitor who prefers reduced motion still sees the final text. The reveal runs on the real player clock: it does not follow `speed`, and it pauses with `pause()` and with `autoPause` (canvas offscreen).

### `GlyphPlayerHandle`

- `setOptions(patch: Partial<GlyphPlayerOptions>): void` — applies partial updates live.
- `setVars(vars: GlyphPlayerVars): void` — applies runtime variable overrides (including single-stop `c0..c3` and `text`) with 0 WebGL re-init.
- `play(): void` — resumes the animation loop.
- `pause(): void` — pauses the animation loop.
- `destroy(): void` — releases all WebGL resources, observers, and DOM listeners.

### Package exports

| Import | What |
| --- | --- |
| `@glyphart/player` | core: `mountGlyphPlayer`, `registerGlyphPlayerElement`, `parsePreset`, `parseVars`, `varsToOptionsPatch`, types (ESM + CJS + `.d.ts`) |
| `@glyphart/player/react` | `GlyphPlayer` React component, `glyphPlayerAttributes`, `parseVars` (ESM + CJS + `.d.ts`) |
| `@glyphart/player/vue` | `GlyphPlayer` Vue 3 component, `vGlyphPlayer`, `vGlyphVars`, `GlyphPlayerPlugin`, `glyphPlayerAttributes` (ESM + CJS + `.d.ts`) |
| `@glyphart/player/svelte` | `glyphPlayer` Svelte Action (`<canvas>` & `<glyph-player>`), `glyphPlayerAttributes` (ESM + CJS + `.d.ts`) |
| `@glyphart/player/global` | `dist/glyph-player.global.js`, classic script that registers `<glyph-player>` (also the `unpkg` / `jsdelivr` default) |
| `glyphart-player` (bin) | the CLI above |

Sizes (gzip, measured with `npm run build:player` on 2026-12-23; 1 kB = 1024 B as in the build report): core ESM `17.21 kB` (`56.10 kB` raw), core CJS `16.22 kB`, classic script `16.22 kB`, React wrapper `1.00 kB`, Vue 3 wrapper `1.65 kB`, Svelte wrapper `1.20 kB`; wrapper figures are the ESM builds (wrapper budget `< 2 kB` each; core budget `< 30 kB`).
