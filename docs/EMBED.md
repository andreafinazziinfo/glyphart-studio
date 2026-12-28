# Embed GlyphArt in your site

How to put a GlyphArt Studio animation on a website: React / Next.js, Vue 3, Svelte / SvelteKit, Framer, Webflow, Wix, WordPress or plain HTML. Everything is built on the `<glyph-player>` Web Component from [`@glyphart/player`](../packages/player/README.md): one WebGL canvas, no dependencies, about **17.2 kB gzip** (core ESM).

> **Availability.** `@glyphart/player` is **not on npm yet** (first publish is an owner action, see [LOCAL_ACTIONS.md](../LOCAL_ACTIONS.md)). Every recipe below has a **now** path (build the package from this repository and host the file yourself) and a **after publish** path (CDN or `npm install`). The snippets that use a CDN URL will only work after the first publish.

## 1. Pick a path

| You use | Use | Needs a build step |
| :--- | :--- | :---: |
| Webflow, Wix, WordPress, Squarespace, any HTML page | `<script src>` + `<glyph-player>` ([section 4](#4-webflow-wix-wordpress-and-plain-html)) | no |
| Framer | the code component [`framer/GlyphPlayer.tsx`](../packages/player/framer/GlyphPlayer.tsx) ([section 5](#5-framer)) | no |
| React, Next.js, Remix, Astro (React island) | `import { GlyphPlayer } from '@glyphart/player/react'` ([section 3](#3-react-and-nextjs)) | yes (your app's) |
| Vue 3, Nuxt | `import { GlyphPlayer } from '@glyphart/player/vue'` ([section 3a](#3a-vue-3)) | yes (your app's) |
| Svelte 4/5, SvelteKit | `import { glyphPlayer, glyphPlayerAttributes } from '@glyphart/player/svelte'` ([section 3b](#3b-svelte)) | yes (your app's) |
| A bundler without a framework | `import { registerGlyphPlayerElement } from '@glyphart/player'` | yes |
| Imperative control (your own canvas) | `mountGlyphPlayer(canvas, options)` | yes |

## 2. Get the look from the Studio into the player

The Studio stores a project's look in the **`#preset=` link**: the configuration as base64 JSON in the URL fragment (never sent to a server).

1. In the Studio, design the animation.
2. Open the **Export Center** and press **Copy link** (the link looks like `https://.../#preset=eyJzY2VuZSI6...`). A `.glyph` project file (**Save .glyph**) works too. For a multi-scene project (v7) the player uses the scene that was open when you saved; to publish another scene, use the per-scene **Export scene … as .glyph** button in the *Project* tab.
3. Give it to the player in whichever form suits you:

**a) Paste the link into the `preset` attribute** (shortest; no tooling):

```html
<glyph-player preset="https://your-studio-url/#preset=eyJzY2VuZSI6InRvcG9fd2F2ZXMi..."></glyph-player>
```

The attribute accepts the whole link, the `#preset=...` hash, the bare base64, or a JSON string. In React / Vue / Svelte: pass `preset="..."` (also accepts an object).

**b) Turn it into readable attributes** with the helper CLI that ships in the package (zero dependencies, Node >= 18):

```bash
npx @glyphart/player encode project.glyph                 # attributes, one per line
npx @glyphart/player encode "https://.../#preset=..." -f html    # a complete <glyph-player> tag
npx @glyphart/player encode project.glyph -f react        # a <GlyphPlayer .../> element
npx @glyphart/player encode project.glyph -f hash         # a clean "#preset=..." (sanitised)
npx @glyphart/player encode project.glyph --compact       # one preset="..." attribute
npx @glyphart/player decode "https://.../#preset=..."     # show what the player will use
```

From a clone of this repository (before the npm publish): `npm run build:player` then `node packages/player/bin/glyphart-player.mjs encode project.glyph`.

Editable attributes are better when a designer will tweak the look later; the `preset` attribute is better when you want a one-paste embed that matches the Studio exactly.

**Precedence.** `defaults < preset < explicit attributes < vars attribute < imperative setVars()`. So `<glyph-player preset="..." cell-size="12" vars="bloom=0.9;c1=#ff00aa">` keeps the preset, overrides the cell size via attribute, overrides bloom and palette stop `c1` via `vars`, and any subsequent imperative `el.setVars(...)` wins over all of them and survives later HTML attribute updates.

### Runtime preset variables (`vars` attribute and `setVars()`)

Override individual uniforms or palette stops at runtime with **zero WebGL re-initialization** (no shader recompilation or FBO reallocation; text texture is re-uploaded only when `text` / `kineticText` changes).

- **HTML attribute (`vars`)**: accepts concise semicolon shorthand (`speed=1.8;bloom=0.9;c1=#ff00aa;text=LIVE`) or a JSON object string (`{"speed":1.8,"c1":"#ff00aa"}`).
- **Text reveal**: `kineticReveal`, `kineticRevealDuration`, `kineticRevealSeed` and `kineticRevealLoop` are valid variables too (`vars="kineticReveal=typewriter;kineticRevealDuration=3"`); reduced motion still shows the final text.
- **Imperative API (`setVars(vars)`)**: available on `<glyph-player>` elements, React `ref`, Vue `expose`, and `mountGlyphPlayer()` handles.
- **Supported keys (`GlyphPlayerVars`)**: `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `cellSize`, `scale` (`0.25..4`), `loopDuration`, `colors` (4-stop hex array or comma-separated string), individual palette stops `c0`, `c1`, `c2`, `c3` (hex), `text` (alias for `kineticText`), `kineticText`, `scene`, `renderStyle`, `seamlessLoop`, `edgeDetection`.
- **Safety**: parsed by `parseVars(input)` with a 16 KB cap, explicit key allowlist (`hasOwnProperty`), hex/type checks, and never throws. Under `prefers-reduced-motion: reduce`, `setVars()` redraws the frozen still frame.

```html
<glyph-player id="hero" preset="..." vars="speed=1.8;bloom=0.9;c1=#ff00aa;text=LIVE"></glyph-player>
<script>
  document.querySelector('#hero').setVars({ bloom: 1.2, c2: '#38bdf8' });
</script>
```

### What the player can render

The player runs the **10 procedural scenes** (`humanoid_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `fire_embers`, `water_caustics`, `wind_flow`) in 5 of the Studio's 12 render styles (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`; a project that uses one of the 7 GPU-only styles is shown as `ascii`), with palette, bloom, trails, RGB split, glitch, seamless loop and the three behaviour switches. It is a small runtime, not the Studio: **not supported** are imported 3D models (`model_3d` renders `humanoid_3d`), image/video/webcam sources (`media_upload` renders `ribbons`), custom GLSL, layers, Paint frames, the node graph and the timeline. The preset is **untrusted input** and is sanitised: unknown keys are dropped, values are type-checked and clamped, and a preset can never carry code. `encode` prints a `note:` for everything it dropped.

### Attribute reference

| Attribute | Default | Notes |
| :--- | :--- | :--- |
| `preset` | none | link / hash / base64 / JSON, see above |
| `vars` | none | runtime variable overrides (`key=value;...` or JSON), see above |
| `scene`, `render-style` | `humanoid_3d`, `ascii` | see the lists in the package README |
| `colors` | `#1638b8,#38bdf8,#a855f7,#ffffff` | exactly 4 hex colours, dark to highlight |
| `cell-size` | `8` | 3 to 32 CSS px |
| `speed`, `intensity`, `bloom`, `trails`, `rgb-split`, `glitch` | see README | numbers, clamped |
| `seamless-loop`, `loop-duration` | off, `6` | seamless loop of N seconds |
| `kinetic-text` | `GLYPHART` | text of the `kinetic_text` scene |
| `kinetic-reveal`, `kinetic-reveal-duration`, `kinetic-reveal-seed`, `kinetic-reveal-loop` | none, `2`, `1`, off | text reveal animation of the `kinetic_text` scene (13 presets, see the package README); a visitor who prefers reduced motion sees the final text |
| `auto-pause` | **on** | pauses the GPU loop while the element is offscreen or the tab is hidden |
| `scroll-reactive` | **on** | page scroll drives phase and camera orbit |
| `hover-boost` | **on** | pointer hover boosts speed, intensity and bloom |
| `ignore-reduced-motion` | off | see accessibility |
| `aria-label`, `role` | `Animated ASCII artwork`, `img` | see accessibility |

The three behaviour switches are on by default; switch one off with `="false"`, because removing the attribute does not disable it. **Triggers in practice:** *scroll* (`scroll-reactive`) ties the animation to how far the page is scrolled, *hover* (`hover-boost`) reacts to the pointer on desktop, *offscreen pause* (`auto-pause`) is what keeps a page with several players cheap: leave it on.

### Accessibility and motion

- The element is exposed to assistive technology as **one image** (`role="img"`) with the label `Animated ASCII artwork`; the inner canvas is hidden from the accessibility tree. **Set a meaningful `aria-label`** (or `aria-labelledby`) that describes the artwork, or `role="presentation"` / `aria-hidden="true"` if it is purely decorative. The React, Vue and Svelte wrappers have a `label` prop.
- With **`prefers-reduced-motion: reduce`** the player draws **one still frame and stops** (it follows the setting live, if the visitor changes it). Add `ignore-reduced-motion` only when the motion is the content and you accept that tradeoff.
- Dragging on the canvas orbits the camera with the pointer only; there is no keyboard-only interaction to reach, so the element is not focusable.

## 3. React and Next.js

The wrapper lives **inside `@glyphart/player`** as a subpath export, not in a separate package. It is a separate file (`dist/react.mjs`, about 1 kB gzip) that imports the core, so **React is never part of the core bundle** and apps that do not use it pay nothing. `react` is an optional peer dependency (`^18 || ^19`). Releasing one package keeps the wrapper and the core always in sync.

```bash
npm install @glyphart/player      # after the first publish
```

```tsx
import { GlyphPlayer, type GlyphPlayerHTMLElement } from '@glyphart/player/react';
import { useRef } from 'react';

export function Hero() {
  const ref = useRef<GlyphPlayerHTMLElement>(null);
  return (
    <GlyphPlayer
      ref={ref}
      preset="https://your-studio-url/#preset=eyJ..."      // or scene / renderStyle / colors / cellSize ...
      vars={{ speed: 1.6, c1: '#ff00aa' }}
      label="Animated hero artwork"
      className="hero-art"
      style={{ height: 480 }}
      autoPause
      scrollReactive={false}
    />
  );
}
// ref.current?.pause() / .play() / .setOptions({ speed: 2 }) / .setVars({ bloom: 1.1 })
```

- **Props** mirror the attributes in camelCase: `preset`, `vars` (object or string), `scene`, `renderStyle`, `colors` (array or string), `cellSize`, `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `seamlessLoop`, `loopDuration`, `autoPause`, `scrollReactive`, `hoverBoost`, `kineticText`, `kineticReveal`, `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`, `ignoreReducedMotion`, plus `label`, `className`, `style` and any other HTML attribute (`id`, `data-*`, `aria-*`, handlers). All typed; `GlyphPlayerOptions`, `GlyphPlayerVars`, `parseVars`, `GlyphSceneId` and `GlyphRenderStyle` are re-exported.
- **SSR-safe.** Importing touches no `window` or `document`. On the server the component renders the labelled `<glyph-player>` tag with its attributes; the browser upgrades it when the component mounts. Tested without a DOM (`react_ssr.test.tsx`).
- **Next.js App Router.** `dist/react.mjs` starts with `'use client'`, so you can import it from a Server Component. Hydration is safe because the server and client markup are identical.
- **Ref** points at the custom element (`GlyphPlayerHTMLElement`), which has `play()`, `pause()`, `setOptions(patch)` and `setVars(vars)`.
- The default size is `width: 100%; height: 420px`; override with `style` or CSS.

## 3a. Vue 3

`@glyphart/player/vue` is a separate subpath export (`dist/vue.mjs`, ~1.7 kB gzip; optional peer `vue ^3.3.0`, SSR-safe).

```vue
<script setup lang="ts">
import { reactive, ref } from 'vue';
import { GlyphPlayer } from '@glyphart/player/vue';

const playerRef = ref<InstanceType<typeof GlyphPlayer> | null>(null);
const vars = reactive({ speed: 1.5, bloom: 0.85, c1: '#ff00aa' });
</script>

<template>
  <GlyphPlayer
    ref="playerRef"
    preset="https://your-studio-url/#preset=eyJ..."
    :vars="vars"
    label="Animated hero artwork"
    :style="{ height: '480px' }"
  />
</template>
```

- **Reactivity**: watching `:vars` calls `setVars()` directly on the element with **0 WebGL re-init**.
- **Exposed API**: `playerRef.value?.setVars(...)`, `.setOptions(...)`, `.play()`, `.pause()`, and `.element`.
- **Directives & plugin**: `vGlyphPlayer` (works on both `<canvas v-glyph-player="opts">` and `<glyph-player v-glyph-player="opts">`), `vGlyphVars` (`<glyph-player v-glyph-vars="vars">`), `glyphPlayerAttributes`, and `GlyphPlayerPlugin` (`app.use(GlyphPlayerPlugin)`).

## 3b. Svelte

`@glyphart/player/svelte` has **zero external imports** (`dist/svelte.mjs`, ~1.2 kB gzip; optional peer `svelte ^4 || ^5`; works with Svelte 4, Svelte 5 runes, and SvelteKit SSR).

```svelte
<script lang="ts">
  import { glyphPlayer, glyphPlayerAttributes } from '@glyphart/player/svelte';

  let bloom = $state(0.8);
  const ssrAttrs = glyphPlayerAttributes({ scene: 'curl_aurora', label: 'Hero artwork' });
</script>

<!-- Option A: SSR-friendly <glyph-player> with live updates -->
<glyph-player {...ssrAttrs} use:glyphPlayer={{ vars: { bloom, c1: '#ff00aa' } }}></glyph-player>

<!-- Option B: Imperative <canvas> mount with automatic teardown -->
<canvas use:glyphPlayer={{ scene: 'ribbons', vars: { bloom } }} style="width:100%;height:420px;display:block"></canvas>
```

- `use:glyphPlayer` handles both `<canvas>` (mounts WebGL via `mountGlyphPlayer`, updates via `setOptions` / `setVars` with 0 re-init, destroys on unmount) and `<glyph-player>` (registers the Custom Element and pushes live updates with 0 re-init).
- `glyphPlayerAttributes(props)` produces SSR-safe HTML attributes without touching `window` or `document`.

## 4. Webflow, Wix, WordPress and plain HTML

Use the **classic script** `dist/glyph-player.global.js`: no module syntax, no bundler. It registers `<glyph-player>` and exposes the API as `window.GlyphArtPlayer`.

**Get the file**

| | URL |
| :--- | :--- |
| After publish (pin the version) | `https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/glyph-player.global.js` or `https://unpkg.com/@glyphart/player@6.0.0/dist/glyph-player.global.js` |
| Now (self-hosted) | `git clone https://github.com/andreafinazziinfo/glyphart-studio.git && cd glyphart-studio && npm ci && npm run build:player`, then upload `packages/player/dist/glyph-player.global.js` to your site or host's asset storage and use that URL |

**The snippet** (the same everywhere; replace `SCRIPT_URL` and `PRESET`):

```html
<script src="SCRIPT_URL" defer></script>
<glyph-player
  preset="PRESET"
  aria-label="Describe the artwork here"
  style="display:block;width:100%;height:420px"
></glyph-player>
```

Or readable attributes instead of `preset`, e.g. `scene="topo_waves" render-style="halftone" colors="#0f296b,#0284c7,#7dd3fc,#ffffff"`. Load the script **once per page** even with several players.

### Webflow

1. **Script once**: *Site settings -> Custom code -> Footer code* (or *Page settings -> Before `</body>` tag*) with the `<script src="SCRIPT_URL" defer></script>` line. Custom code needs a paid Site plan.
2. **Element**: drag an **Embed** element (Add -> Components -> Embed) where you want the art, paste the `<glyph-player ...></glyph-player>` tag, **Save & Close**.
3. Set the size with the tag's `style` (or give the Embed a class and size it in the Designer). The animation shows on the published site and in preview, not in the Designer canvas.

### Wix

- **Velo / Wix Studio / Premium plan**: *Add -> Embed code -> Custom element* is the clean option: set **Tag name** `glyph-player`, **Server URL** the script URL (it must be HTTPS and allow cross-origin loading, which jsDelivr and unpkg do), then add the attributes in the element's settings (`preset`, `scene`, ...). 
- Alternatively *Add -> Embed code -> Embed HTML* (an iframe): paste the full snippet; the art lives inside the iframe, set a fixed height.
- *Settings -> Custom code* (Premium) works for the `<script>` line plus an HTML embed for the tag.

### WordPress

- **Block editor**: add a **Custom HTML** block and paste the snippet. Needs a role with the `unfiltered_html` capability (Administrator on a single site); other roles and multisite strip `<script>`, so use the next option.
- **Theme or plugin** (recommended, loads the script once and pins the version):

```php
add_action( 'wp_enqueue_scripts', function () {
    wp_enqueue_script(
        'glyph-player',
        'https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/glyph-player.global.js', // or your uploaded file
        array(),
        null,
        array( 'strategy' => 'defer', 'in_footer' => true )
    );
} );
```

  then use a Custom HTML block with only the `<glyph-player>` tag. Page builders (Elementor, Divi, Bricks) have an HTML widget that takes the same tag.

### Plain HTML, Astro, 11ty, Hugo...

Paste the snippet. With a bundler you can instead `import { registerGlyphPlayerElement } from '@glyphart/player'; registerGlyphPlayerElement();` once and use the tag anywhere.

### Self-hosting without a CDN

Hosting the file yourself is the more private option: no third-party request, no CDN outage in your critical path, and you control the exact bytes. Use a versioned file name when you update it (`glyph-player.6.0.0.js`) so caches cannot serve an old build.

## 5. Framer

Framer sites use code components. [`framer/GlyphPlayer.tsx`](../packages/player/framer/GlyphPlayer.tsx) is a single file with **property controls**: a `Preset` field (paste the Studio link), scene, style, four colours, cell size, speed, intensity, bloom, trails, RGB split, glitch, the three behaviour switches, reduced-motion override and alt text.

1. In Framer: **Assets -> Code -> + -> New Component**, name it `GlyphPlayer`.
2. Delete the template code and **paste the whole file**.
3. If `@glyphart/player` is not published yet, host `dist/index.mjs` yourself (Framer: upload it in Assets and copy its URL) and replace the `https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/index.mjs` import at the top with that URL.
4. Drag **GlyphPlayer** from Assets onto the canvas, resize it, and set the properties. With a **Preset** filled in the look properties hide (the preset wins).

Notes: in the Framer editor canvas the component renders one still frame (so the editor stays fast) and animates in Preview and on the published site. Framer colour properties accept tokens (`var(--token, #hex)`) and rgba values; they are converted to `#rrggbb` (alpha is ignored). The file imports from a URL, which Framer supports for code components; pin the version in the URL. It has unit tests (`packages/player/test/framer.test.tsx`) but could not be tried inside Framer itself, see TD-050.

## 6. Content Security Policy notes

Most site builders do not let you set headers, so nothing here is required for Webflow, Wix, Framer or a default WordPress. If **your** site sends a CSP, the player needs:

| Directive | Needed | Why |
| :--- | :--- | :--- |
| `script-src` | the origin that serves the script (`'self'`, `https://cdn.jsdelivr.net`, or `https://unpkg.com`) | loading `glyph-player.global.js` / `index.mjs` |
| `style-src` | `'sha256-W1asCa5RX8Z9v7bfpwKsNLmc1PApfmp/4Lcj61NaIuw='` (or `'unsafe-inline'`) | the one `<style>` the element adds inside its shadow root (hash of the exact text, `GLYPH_PLAYER_SHADOW_CSS`; a test keeps this hash in sync) |
| `style-src-attr` / `style-src` | `'unsafe-inline'` **only if you size the element with a `style="..."` attribute** | CSP blocks inline style attributes. With a strict CSP size it from a stylesheet: `glyph-player { width: 100%; height: 420px }`. (The React wrapper sets `style` through the DOM, which is allowed; the HTML attribute form is the one that is blocked.) |
| `connect-src`, `img-src`, `font-src`, `media-src`, `worker-src`, `frame-src` | **nothing** | the player makes no network request, loads no image, font or worker; the glyph atlas is drawn on a Canvas 2D at runtime |
| Trusted Types | **compatible** | no `innerHTML` or script sinks (the element is built with DOM calls) |
| `'unsafe-eval'`, `'wasm-unsafe-eval'` | not needed | shaders go through the WebGL API, not `eval` |

An end-to-end test (`e2e/player-embed.spec.ts`) serves the built player under `default-src 'none'; script-src 'self'; style-src 'self' 'sha256-...'; require-trusted-types-for 'script'` and requires zero violations.

If you load the script from a CDN, pin an exact version. For a `<script type="module">` or `<link rel="modulepreload">` you can add `integrity="sha384-..."` (jsDelivr shows the hash of every file); for the classic script use `<script src integrity crossorigin="anonymous">`. A cross-origin script with `integrity` needs `crossorigin="anonymous"`.

If WebGL is unavailable (very old devices, blocked GPU) the element stays an empty black box and throws nothing; give it a `background` and a sensible `aria-label`.

## 7. Verify an embed locally

```bash
npm ci && npm run build:player
npx vite preview --outDir packages/player/dist   # or any static server on packages/player/dist
```

Open a page with `<script src="/glyph-player.global.js"></script><glyph-player scene="ribbons"></glyph-player>`. The test suite does the same for you: `npm run test:e2e -- e2e/player-embed.spec.ts` builds the player, bundles the React wrapper with React and checks the vanilla, classic-script, React, reduced-motion, accessibility and strict-CSP cases in Chromium.

## 8. Sizes (gzip)

| File | Size | Budget |
| :--- | ---: | :--- |
| `dist/index.mjs` (core, ESM) | 17.21 kB | < 30 kB |
| `dist/index.cjs` (core, CJS) | 16.22 kB | < 30 kB |
| `dist/glyph-player.global.js` (core, classic script) | 16.22 kB | < 30 kB |
| `dist/react.mjs` (React wrapper, imports the core) | 1.00 kB | < 2 kB |
| `dist/vue.mjs` (Vue 3 wrapper, imports the core) | 1.65 kB | < 2 kB |
| `dist/svelte.mjs` (Svelte wrapper, imports the core) | 1.20 kB | < 2 kB |

`npm run build:player` prints these and fails above the budgets.

## 9. The full Studio in an iframe (automation)

The player above is the lightweight way to show an animation. If instead you embed the **whole Studio** in an `<iframe>` and drive it from your page with the `postMessage` RPC (see [AUTOMATION_API.md](./AUTOMATION_API.md#2-postmessage-rpc)):

- Your page's origin must be the Studio's own origin, or opted in from **AI Copilot -> Live MCP -> postMessage origins**; otherwise the Studio ignores your calls.
- The automation bridge is installed a few ms after the iframe loads. When it is ready the Studio posts `{ type: 'glyphart:ready', version, methods }` to your page (only to allowed origins). Calls you send before that are buffered (up to 32) and answered once the bridge is installed, so waiting for the ready message is optional but recommended.
- Since API 5.7.0 you can render video from the parent: `exportWebmAlpha`, `exportPngSequence`, `exportMp4`, then read the file with `readExportChunk` (limits and error codes in the reference).

```js
const frame = document.querySelector('iframe#studio');
const STUDIO = 'https://andreafinazziinfo.github.io';
window.addEventListener('message', (e) => {
  if (e.origin === STUDIO && e.source === frame.contentWindow && e.data?.type === 'glyphart:ready') {
    console.log('GlyphArt API', e.data.version, 'ready');
  }
});
```
