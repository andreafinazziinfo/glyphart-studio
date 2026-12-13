/**
 * @glyphart/player/global: classic-script build for site builders that cannot use ES modules or a bundler.
 * `<script src=".../glyph-player.global.js" defer></script>` registers `<glyph-player>` and exposes the
 * runtime as `window.GlyphArtPlayer` (mountGlyphPlayer, parsePreset, ...). Not part of the ESM / CJS bundles.
 */
import { registerGlyphPlayerElement } from './index';

export * from './index';

registerGlyphPlayerElement();
