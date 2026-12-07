# `@glyphart/player`

Lightweight, zero-dependency WebGL1 runtime (`~30 KB` minified / `~9.5 KB` gzip) for rendering **GlyphArt Studio** ASCII HD 64, Halftone Dots, Pixel Mosaic, Atkinson Dither, and Braille Matrix animations anywhere on the web.

## Features

- **Zero dependencies** — pure TypeScript + WebGL1 + Canvas2D glyph atlas
- **All 9 GlyphArt Studio scenes** (`humanoid_3d`, `ribbons`, `model_3d`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `media_upload`)
- **All 5 render styles** (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`)
- **Multi-pass VFX** — motion trails FBO, separable bloom, RGB chromatic split, ASCII glitch, seamless looping
- **Embed Pro ergonomics** — `IntersectionObserver` auto-pause offscreen, scroll-reactive phase/orbit, pointer hover boost, and leak-free `destroy()`
- **Native `<glyph-player>` Custom Element** for zero-build HTML, Webflow, and Framer embeds

---

## Installation

> **Coming soon.** `@glyphart/player` has not been published to npm yet; the command below will work after the first publish. Until then, build it from this repository (`npm run build:player`).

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
| `cellSize` | `number` | `8` | Character / dot / mosaic cell width in CSS px |
| `speed` | `number` | `1.0` | Simulation speed multiplier |
| `intensity` | `number` | `1.0` | Scene energy / luminance intensity |
| `bloom` | `number` | `0.55` | Multi-pass bloom intensity (`0..1`) |
| `trails` | `number` | `0.25` | Temporal motion trail persistence (`0..0.92`) |
| `rgbSplit` | `number` | `0.12` | Chromatic aberration amount (`0..1`) |
| `glitch` | `number` | `0.0` | Row-tear + glyph jitter intensity (`0..1`) |
| `seamlessLoop` | `boolean` | `false` | Maps time cleanly across `loopDuration` |
| `loopDuration` | `number` | `6` | Loop period in seconds (`>= 2`) |
| `autoPause` | `boolean` | `true` | Pauses GPU loop via `IntersectionObserver` offscreen |
| `scrollReactive` | `boolean` | `true` | Couples page scroll to phase & 3D orbit yaw |
| `hoverBoost` | `boolean` | `true` | Boosts speed, intensity & bloom on pointer hover |
| `kineticText` | `string` | `'GLYPHART'` | Text displayed when `scene: 'kinetic_text'` |

### `GlyphPlayerHandle`

- `setOptions(patch: Partial<GlyphPlayerOptions>): void` — applies partial updates live.
- `play(): void` — resumes the animation loop.
- `pause(): void` — pauses the animation loop.
- `destroy(): void` — releases all WebGL resources, observers, and DOM listeners.
