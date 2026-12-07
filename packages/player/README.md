# `@glyphart/player`

Lightweight, zero-dependency WebGL1 runtime (`~34 kB` raw / `~10.3 kB` gzip for the ESM build, CI budget `< 30 kB` gzip) for rendering **GlyphArt Studio** ASCII HD 64, Halftone Dots, Pixel Mosaic, Atkinson Dither, and Braille Matrix animations anywhere on the web.

## Features

- **Zero dependencies** — pure TypeScript + WebGL1 + Canvas2D glyph atlas
- **7 procedural scenes**: `humanoid_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`. The Studio scene ids `model_3d` and `media_upload` are accepted (so a Studio config can be passed through) but the player has no Three.js, model loader or media input: `model_3d` renders `humanoid_3d` and `media_upload` renders `ribbons`.
- **All 5 render styles** (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`)
- **Multi-pass VFX** — motion trails FBO, separable bloom, RGB chromatic split, ASCII glitch, seamless looping
- **Embed Pro ergonomics** — `IntersectionObserver` auto-pause offscreen, scroll-reactive phase/orbit, pointer hover boost, and leak-free `destroy()`
- **Native `<glyph-player>` Custom Element** for zero-build HTML, Webflow, and Framer embeds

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

Attributes (all observed, so changing one at runtime updates the player): `scene`, `render-style`, `colors` (exactly 4 comma-separated hex values), `cell-size`, `speed`, `intensity`, `bloom`, `trails`, `rgb-split`, `glitch`, `seamless-loop`, `loop-duration`, `auto-pause`, `scroll-reactive`, `hover-boost`, `kinetic-text`.

Boolean attributes are true when present with no value (or any value other than `false` / `0`). `auto-pause`, `scroll-reactive` and `hover-boost` default to **on**, so to turn one off write `auto-pause="false"`; removing the attribute does not disable it. `seamless-loop` defaults to off. The element also exposes `setOptions(patch)`, `play()` and `pause()`. If WebGL is unavailable the player does nothing (no error is thrown).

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

```tsx
import { useEffect, useRef } from 'react';
import { mountGlyphPlayer, type GlyphPlayerHandle, type GlyphPlayerOptions } from '@glyphart/player';

export function GlyphHero(props: Partial<GlyphPlayerOptions>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<GlyphPlayerHandle | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    handleRef.current = mountGlyphPlayer(canvasRef.current, props);
    return () => {
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // Mount once; updates flow through setOptions below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handleRef.current?.setOptions(props);
  }, [props]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: 520, display: 'block' }} />;
}
```

---

## Next.js (App Router)

Mark the wrapper component with `'use client'` so WebGL only initializes in the browser:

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

Create a new Code Component in Framer and paste:

```tsx
import { useEffect, useRef } from 'react';
import { addPropertyControls, ControlType } from 'framer';
import { mountGlyphPlayer, type GlyphPlayerOptions } from '@glyphart/player';

export default function GlyphArtPlayer(props: Partial<GlyphPlayerOptions>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const handle = mountGlyphPlayer(canvasRef.current, props);
    return () => handle.destroy();
  }, [props.scene, props.renderStyle, props.speed, props.bloom, props.cellSize]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}

addPropertyControls(GlyphArtPlayer, {
  scene: {
    type: ControlType.Enum,
    defaultValue: 'humanoid_3d',
    options: ['humanoid_3d', 'ribbons', 'sdf_torus', 'fluid_swirl', 'curl_aurora', 'topo_waves', 'kinetic_text'],
  },
  renderStyle: {
    type: ControlType.Enum,
    defaultValue: 'ascii',
    options: ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'],
  },
  cellSize: { type: ControlType.Number, defaultValue: 8, min: 4, max: 20 },
  speed: { type: ControlType.Number, defaultValue: 1, min: 0.1, max: 3, step: 0.1 },
  bloom: { type: ControlType.Number, defaultValue: 0.55, min: 0, max: 1, step: 0.05 },
});
```

---

## Webflow

1. Open **Site Settings → Custom Code → Footer Code** (or a Page's **Before `</body>` tag**) and load the element module:
   ```html
   <script type="module">
     // Works only after @glyphart/player is published to npm; until then host dist/index.mjs yourself
     import { registerGlyphPlayerElement } from 'https://esm.sh/@glyphart/player@6.0.0';
     registerGlyphPlayerElement();
   </script>
   ```
2. Drop an **Embed** element anywhere on the canvas:
   ```html
   <glyph-player
     scene="topo_waves"
     render-style="ascii"
     colors="#0f296b,#0284c7,#7dd3fc,#ffffff"
     bloom="0.5"
     auto-pause
     scroll-reactive
     hover-boost
     style="display:block;width:100%;height:100%;min-height:420px;"
   ></glyph-player>
   ```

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
| `autoPause` | `boolean` | `true` | Pauses GPU loop via `IntersectionObserver` offscreen |
| `scrollReactive` | `boolean` | `true` | Couples page scroll to phase & 3D orbit yaw |
| `hoverBoost` | `boolean` | `true` | Boosts speed, intensity & bloom on pointer hover |
| `kineticText` | `string` | `'GLYPHART'` | Text displayed when `scene: 'kinetic_text'` |
| `ramp` | `string` | 64-level default ramp | Characters ordered from dark to light |
| `fontStack` | `string` | system monospace stack | CSS font stack used to build the glyph atlas |
| `interactive` | `boolean` | `true` | Pointer drag orbits the camera / drives fluid scenes |
| `scale` | `number` | `1.0` | Scene scale multiplier |
| `edgeDetection` | `boolean` | `true` | Directional Sobel edge glyphs |

`ramp`, `fontStack`, `interactive`, `scale` and `edgeDetection` are options of `mountGlyphPlayer` / `setOptions` only; they have no `<glyph-player>` attribute. Defaults are exported as `DEFAULT_GLYPH_PLAYER_OPTIONS`.

### `GlyphPlayerHandle`

- `setOptions(patch: Partial<GlyphPlayerOptions>): void` — applies partial updates live.
- `play(): void` — resumes the animation loop.
- `pause(): void` — pauses the animation loop.
- `destroy(): void` — releases all WebGL resources, observers, and DOM listeners.
