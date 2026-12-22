/**
 * Shared constants for @glyphart/mcp-bridge.
 * Single source of truth for the default share/embed base URL.
 */
export const DEFAULT_SHARE_URL = 'https://andreafinazziinfo.github.io/glyphart-studio/';

/**
 * Render style catalog: single source of truth for server.mjs (list_scenes + validation) and
 * cli-render.mjs. Must match `RenderStyleId` / `RENDER_STYLE_IDS` of the Studio (parity test:
 * src/__tests__/scene_surface_parity.test.ts). `cpuRamp` is the glyph ramp the offline CLI
 * (ANSI/SVG/HTML) uses; `cpuExact: false` marks GPU-only looks that the CLI can only approximate.
 */
export const RENDER_STYLES = [
  { id: 'ascii', name: 'ASCII HD 64', tag: 'GLYPH', description: '64-glyph 8x8 atlas with directional Sobel edge detection', cpuRamp: ' .:-=+*#%@', cpuExact: true },
  { id: 'halftone', name: 'Halftone Dots', tag: 'PRINT', description: 'Circular typographic CMYK/neon print halftone screen', cpuRamp: ' .\u00b7\u2022\u25cf\u25c9\u2b24', cpuExact: true },
  { id: 'pixel', name: 'Pixel / Mosaic', tag: '8-BIT', description: 'Crisp pixel-art mosaic tiles with micro-bevel shading', cpuRamp: ' \u2591\u2592\u2593\u2588', cpuExact: true },
  { id: 'atkinson', name: 'Atkinson Dither', tag: 'MAC', description: 'Classic 1984 Macintosh high-contrast error-diffusion dither', cpuRamp: ' \u00b7:+*#\u2588', cpuExact: true },
  { id: 'braille_dots', name: 'Braille Matrix', tag: 'DOTS', description: 'High-density 2x4 sub-cell Braille dot matrix', cpuRamp: ' \u2801\u2803\u2807\u280f\u281f\u283f\u287f\u28ff', cpuExact: true },
  { id: 'native', name: 'Native GPU', tag: 'RAW', description: 'Clean full-resolution GPU output without a glyph grid (ADR-017)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
  { id: 'crt_vhs', name: 'CRT / VHS', tag: 'VHS', description: 'CRT phosphor and VHS tracking look (ADR-017)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
  { id: 'liquid_glass', name: 'Liquid Glass', tag: 'GLASS', description: 'Refractive liquid-glass look (ADR-017)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
  { id: 'contour_ink', name: 'Contour Ink', tag: 'INK', description: 'Ink contour lines (ADR-017)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
  { id: 'risograph', name: 'Risograph', tag: 'RISO', description: 'Two-ink risograph print grain (ADR-017)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
  { id: 'stipple_dither', name: 'Stipple Dither', tag: 'STIPPLE', description: 'Stipple dot dithering (ADR-017)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
  { id: 'edge', name: 'Edge (Sobel)', tag: 'EDGE', description: 'Sobel edge-driven glyph selection beyond luminance (ADR-024)', cpuRamp: ' .:-=+*#%@', cpuExact: false },
];

export const RENDER_STYLE_IDS = RENDER_STYLES.map((s) => s.id);
