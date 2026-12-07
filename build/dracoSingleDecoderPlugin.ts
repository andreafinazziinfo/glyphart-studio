import type { Plugin } from 'vite';

/**
 * three's DRACOLoader declares URL constants for three decoder flavours at module level
 * (`new URL('../libs/draco/...', import.meta.url)`), and the bundler emits every referenced file:
 * a second wasm + wrapper and a 719 kB draco_decoder.js that are never used, because
 * ThreeModelRenderer always calls setDecoderPath(DRACO_GLTF_CONFIG). Replace the three unused
 * constants with empty strings so only the gltf decoder pair ships.
 */
export function dracoSingleDecoderPlugin(): Plugin {
  const UNUSED = /^const (WASM_BIN_URL|WASM_JS_URL|JS_URL) = new URL\(\s*'\.\.\/libs\/draco\/[^']+'\s*,\s*import\.meta\.url\s*\)\.toString\(\);$/gm;
  return {
    name: 'glyphart-draco-single-decoder',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]three[\\/]examples[\\/]jsm[\\/]loaders[\\/]DRACOLoader\.js$/.test(id)) return null;
      const out = code.replace(UNUSED, "const $1 = '';");
      if (out === code) {
        this.error('DRACOLoader layout changed: update dracoSingleDecoderPlugin (three upgrade?)');
      }
      return { code: out, map: null };
    },
  };
}
