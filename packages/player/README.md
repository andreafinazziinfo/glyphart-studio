# `@glyphart/player`

Lightweight, zero-dependency WebGL1 runtime (`~37 kB` raw / `~11.3 kB` gzip for the ESM build, CI budget `< 30 kB` gzip) for rendering **GlyphArt Studio** ASCII HD 64, Halftone Dots, Pixel Mosaic, Atkinson Dither, and Braille Matrix animations anywhere on the web.

## Features

- **Zero dependencies** — pure TypeScript + WebGL1 + Canvas2D glyph atlas
- **7 procedural scenes**: `humanoid_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`. The Studio scene ids `model_3d` and `media_upload` are accepted (so a Studio config can be passed through) but the player has no Three.js, model loader or media input: `model_3d` renders `humanoid_3d` and `media_upload` renders `ribbons`.
- **All 5 render styles** (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`)
- **Multi-pass VFX** — motion trails FBO, separable bloom, RGB chromatic split, ASCII glitch, seamless looping
- **Embed Pro ergonomics** — `IntersectionObserver` auto-pause offscreen, scroll-reactive phase/orbit, pointer hover boost, and leak-free `destroy()`
- **Native `<glyph-player>` Custom Element** for zero-build HTML, Webflow, Wix, WordPress and Framer embeds, with a `preset` attribute that takes a Studio share link
- **React wrapper** (`@glyphart/player/react`, ~1 kB gzip, SSR-safe, typed, forwards a ref), a **Framer code component** and a **classic `<script src>` build**
- **Accessible by default**: the element is a labelled image and shows one still frame for visitors who prefer reduced motion
- **CLI** (`npx @glyphart/player encode project.glyph`) that turns a `.glyph` project or share link into attributes

Full integration guide for site builders, including CSP notes: [docs/EMBED.md](../../docs/EMBED.md).

---

## Installation

> **Not published yet.** `@glyphart/player` is not on npm: the first publish is pending an owner action (see [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md)). The command below will work after that. Until then build it from this repository:
>
> ```bash
> git clone https://github.com/andreafinazziinfo/glyphart-studio.git && cd glyphart-studio
> npm ci && npm run build:player   # emits packages/player/dist/{index.mjs,index.cjs,index.d.ts}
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

Attributes (all observed, so changing one at runtime updates the player): `preset`, `scene`, `render-style`, `colors` (exactly 4 comma-separated hex values), `cell-size`, `speed`, `intensity`, `bloom`, `trails`, `rgb-split`, `glitch`, `seamless-loop`, `loop-duration`, `auto-pause`, `scroll-reactive`, `hover-boost`, `kinetic-text`, `ignore-reduced-motion`.

Boolean attributes are true when present with no value (or any value other than `false` / `0`). `auto-pause`, `scroll-reactive` and `hover-boost` default to **on**, so to turn one off write `auto-pause="false"`; removing the attribute does not disable it. `seamless-loop` defaults to off. The element also exposes `setOptions(patch)`, `play()` and `pause()`. If WebGL is unavailable the player does nothing (no error is thrown).

### Studio preset (`preset` attribute and `parsePreset`)

Copy a link from the Studio (Export Center, **Copy link**) and paste it into the element. It accepts the whole link, the `#preset=...` hash, the bare base64 or a JSON string; explicit attributes win over the preset, the preset wins over the defaults.

```html
<glyph-player preset="https://your-studio-url/#preset=eyJzY2VuZSI6InRvcG9fd2F2ZXMi..." cell-size="12"></glyph-player>
```

`parsePreset(input)` returns the sanitised `Partial<GlyphPlayerOptions>` (never throws; unknown keys, wrong types, custom GLSL and anything the player cannot render are dropped). It accepts a link, a string, a Studio config, a `.glyph` project or player options, so it also works with `mountGlyphPlayer(canvas, parsePreset(link))`.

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
  const ref = useRef<GlyphPlayerHTMLElement>(null); // the element: play() / pause() / setOptions()
  return (
    <GlyphPlayer
      ref={ref}
      scene="curl_aurora"
      renderStyle="halftone"
      colors={['#1638b8', '#38bdf8', '#a855f7', '#ffffff']}
      seamlessLoop
      loopDuration={8}
      label="Animated hero artwork"
      style={{ height: 480 }}
    />
  );
}
```

Props mirror the attributes (`preset`, `scene`, `renderStyle`, `colors`, `cellSize`, `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `seamlessLoop`, `loopDuration`, `autoPause`, `scrollReactive`, `hoverBoost`, `kineticText`, `ignoreReducedMotion`) plus `label`, `className`, `style` and any HTML attribute. `preset` also accepts an object. If you need full control of the canvas, `mountGlyphPlayer` in a `useEffect` still works.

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
| `ramp` | `string` | 64-level default ramp | Characters ordered from dark to light |
| `fontStack` | `string` | system monospace stack | CSS font stack used to build the glyph atlas |
| `interactive` | `boolean` | `true` | Pointer drag orbits the camera / drives fluid scenes |
| `scale` | `number` | `1.0` | Scene scale multiplier |
| `edgeDetection` | `boolean` | `true` | Directional Sobel edge glyphs |

`ramp`, `fontStack`, `interactive`, `scale` and `edgeDetection` are options of `mountGlyphPlayer` / `setOptions` only; they have no `<glyph-player>` attribute (`scale`, `interactive` and `edgeDetection` can still come from a `preset`). Defaults are exported as `DEFAULT_GLYPH_PLAYER_OPTIONS`.

### `GlyphPlayerHandle`

- `setOptions(patch: Partial<GlyphPlayerOptions>): void` — applies partial updates live.
- `play(): void` — resumes the animation loop.
- `pause(): void` — pauses the animation loop.
- `destroy(): void` — releases all WebGL resources, observers, and DOM listeners.

### Package exports

| Import | What |
| --- | --- |
| `@glyphart/player` | core: `mountGlyphPlayer`, `registerGlyphPlayerElement`, `parsePreset`, types (ESM + CJS + `.d.ts`) |
| `@glyphart/player/react` | `GlyphPlayer` React component and `glyphPlayerAttributes` (ESM + CJS + `.d.ts`) |
| `@glyphart/player/global` | `dist/glyph-player.global.js`, classic script that registers `<glyph-player>` (also the `unpkg` / `jsdelivr` default) |
| `glyphart-player` (bin) | the CLI above |

Sizes (gzip): core ESM 11.3 kB, classic script 10.8 kB, React wrapper 0.9 kB (separate budget `< 2 kB`; the core budget stays `< 30 kB`).
