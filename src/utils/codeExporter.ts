import { ASCII_FONTS, ASCII_RAMPS, hexToRgbNormalized } from '../data/presets';
import { normalizeRamp64 } from '../engine/glyphAtlas';
import {
  ASCII_POST_FRAG,
  BLOOM_BLUR_FRAG,
  buildCustomGlslFragmentShader,
  FLUID_STEP_FRAG,
  LAYER_COMPOSITE_FRAG,
  SCENE_FRAG,
  TRAILS_BLEND_FRAG,
  VERT_SHADER,
} from '../engine/shaders';
import { BlendModeId, RenderStyleId, SceneId, StudioConfig } from '../types/studio';

const SCENE_NUM: Record<SceneId, number> = {
  humanoid_3d: 0,
  ribbons: 1,
  model_3d: 0,
  sdf_torus: 3,
  fluid_swirl: 4,
  curl_aurora: 5,
  topo_waves: 6,
  kinetic_text: 7,
  media_upload: 1,
  fire_embers: 9,
  water_caustics: 10,
  wind_flow: 11,
};

const RENDER_STYLE_NUM: Record<RenderStyleId, number> = {
  ascii: 0,
  halftone: 1,
  pixel: 2,
  atkinson: 3,
  braille_dots: 4,
  native: 5,
  crt_vhs: 6,
  liquid_glass: 7,
  contour_ink: 8,
  risograph: 9,
  stipple_dither: 10,
  edge: 11,
};

const BLEND_MODE_NUM: Record<BlendModeId, number> = {
  normal: 0,
  add: 1,
  screen: 2,
  difference: 3,
  mask: 4,
};

interface ExportLayerConfig {
  id: string;
  name: string;
  enabled: boolean;
  solo: boolean;
  scene: SceneId;
  sceneIdx: number;
  opacity: number;
  blendMode: BlendModeId;
  blendModeIdx: number;
  scale: number;
  speed: number;
}

/**
 * JSON for embedding inside an inline <script>: escapes every character that could terminate the
 * script element, open an HTML comment (`<!--`), or break a JS string literal in older engines
 * (U+2028 / U+2029). The result is still valid JSON / JS with identical runtime value.
 */
export function safeScriptJson(value: unknown, indent?: number): string {
  return (JSON.stringify(value, null, indent) ?? 'null').replace(
    /[<>&\u2028\u2029]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

/** HTML-escapes text for element content / attribute values. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/**
 * Reduces an identifier-ish value (scene, render style) to a harmless label for use inside HTML
 * comments, <title> and JS block comments: no markup, no double dash, no block-comment terminator.
 */
export function safeLabel(value: unknown): string {
  return String(value ?? '')
    .replace(/[^A-Za-z0-9_ .:+()-]/g, '_')
    .replace(/-{2,}/g, '-')
    .slice(0, 64);
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function exportColor(hex: string): number[] {
  return hexToRgbNormalized(hex).map((n) => Number(n.toFixed(3)));
}

function buildExportLayers(cfg: StudioConfig): ExportLayerConfig[] {
  const rawLayers = Array.isArray(cfg.layers) ? cfg.layers : [];
  return rawLayers.map((layer, idx) => {
    const layerScene: SceneId = layer.scene ?? 'ribbons';
    const layerBlend: BlendModeId = layer.blendMode ?? 'normal';
    return {
      id: layer.id || `layer_${idx + 1}`,
      name: layer.name || `Layer ${idx + 1}`,
      enabled: Boolean(layer.enabled),
      solo: Boolean(layer.solo),
      scene: layerScene,
      sceneIdx: SCENE_NUM[layerScene] ?? 1,
      opacity:
        typeof layer.opacity === 'number' && Number.isFinite(layer.opacity)
          ? Math.max(0, Math.min(1, layer.opacity))
          : 0.75,
      blendMode: layerBlend,
      blendModeIdx: BLEND_MODE_NUM[layerBlend] ?? 0,
      scale: finiteOr(layer.scale, 1.0),
      speed: finiteOr(layer.speed, 1.0),
    };
  });
}

function buildOverlayExport(cfg: StudioConfig) {
  const overlayScene: SceneId = cfg.overlay?.scene ?? 'ribbons';
  const overlayBlendModeId: BlendModeId = cfg.overlay?.blendMode ?? 'add';
  return {
    overlayEnabled: Boolean(cfg.overlay?.enabled),
    overlaySceneIdx: SCENE_NUM[overlayScene] ?? 1,
    overlayOpacity: cfg.overlay?.opacity ?? 0.5,
    overlayBlendMode: BLEND_MODE_NUM[overlayBlendModeId] ?? 1,
    overlayScale: cfg.overlay?.scale ?? 1.0,
    overlaySpeed: cfg.overlay?.speed ?? 1.0,
  };
}

function buildEmbedExport(cfg: StudioConfig) {
  return {
    embedAutoPause: Boolean(cfg.embedAutoPause),
    embedScrollReactive: Boolean(cfg.embedScrollReactive),
    embedHoverBoost: Boolean(cfg.embedHoverBoost),
    seamlessLoop: Boolean(cfg.seamlessLoop),
    loopDuration: Math.max(2, cfg.loopDuration || 6),
  };
}

function buildPostFxExport(cfg: StudioConfig) {
  return {
    contrast: cfg.contrast,
    brightness: cfg.brightness,
    glow: cfg.glow,
    bloom: cfg.bloom,
    trails: cfg.trails,
    rgbSplit: cfg.rgbSplit,
    glitch: cfg.glitch,
    scanlines: cfg.scanlines,
    vignette: cfg.vignette,
  };
}

function buildExportConfig(cfg: StudioConfig) {
  const ramp =
    cfg.rampId === 'custom'
      ? normalizeRamp64(cfg.customRamp)
      : normalizeRamp64(ASCII_RAMPS[cfg.rampId].chars);
  const renderStyle: RenderStyleId = cfg.renderStyle ?? 'ascii';
  const customShaderEnabled = Boolean(cfg.customShader?.enabled && cfg.customShader.code?.trim());

  return {
    sceneIdx: SCENE_NUM[cfg.scene],
    renderStyle,
    renderStyleIdx: RENDER_STYLE_NUM[renderStyle] ?? 0,
    ramp,
    fontStack: ASCII_FONTS[cfg.fontId]?.stack ?? ASCII_FONTS.mono.stack,
    kineticText: cfg.kineticText || 'GLYPHART',
    cellSize: cfg.cellSize,
    speed: cfg.speed,
    intensity: cfg.intensity,
    scale: cfg.scale,
    interactive: cfg.interactive,
    waveWarp: cfg.waveWarp,
    kaleidoscope: cfg.kaleidoscope,
    twist: cfg.twist,
    mirrorX: cfg.mirrorX ? 1 : 0,
    mirrorY: cfg.mirrorY ? 1 : 0,
    particles: cfg.particles,
    pose: [cfg.pose.headYaw, cfg.pose.armsRaise, cfg.pose.torsoTwist, cfg.pose.haloSpeed],
    edgeOn: cfg.edgeDetection ? 1 : 0,
    edgeThreshold: cfg.edgeThreshold,
    dither: cfg.dithering ? 1 : 0,
    invert: cfg.invert ? 1 : 0,
    ansiBg: cfg.ansiBg ? 1 : 0,
    temporalSmooth: cfg.temporalSmooth,
    colorMode: cfg.colorMode === 'source' ? 1 : 0,
    c0: exportColor(cfg.colors[0]),
    c1: exportColor(cfg.colors[1]),
    c2: exportColor(cfg.colors[2]),
    c3: exportColor(cfg.colors[3]),
    ...buildPostFxExport(cfg),
    ...buildEmbedExport(cfg),
    customShaderEnabled,
    ...buildOverlayExport(cfg),
    layers: buildExportLayers(cfg),
  };
}

function getActiveCompositeLayerCount(ec: ReturnType<typeof buildExportConfig>): number {
  if (ec.layers.length > 0) {
    const enabled = ec.layers.filter((layer) => layer.enabled);
    const hasSolo = enabled.some((layer) => layer.solo);
    const active = hasSolo ? enabled.filter((layer) => layer.solo) : enabled;
    return Math.min(5, active.length);
  }
  return ec.overlayEnabled ? 1 : 0;
}

function resolveCustomGlslSource(cfg: StudioConfig): string | null {
  if (cfg.customShader?.enabled && cfg.customShader.code?.trim()) {
    return buildCustomGlslFragmentShader(cfg.customShader.code).source;
  }
  return null;
}

export function generateReactExport(cfg: StudioConfig): string {
  const ec = buildExportConfig(cfg);
  const customFragSrc = resolveCustomGlslSource(cfg);
  const activeLayerCount = getActiveCompositeLayerCount(ec);
  const customShaderDecl = customFragSrc
    ? `const CUSTOM_FRAG = ${JSON.stringify(customFragSrc)};\n`
    : 'const CUSTOM_FRAG = null;\n';
  const compositeShaderDecl =
    activeLayerCount > 0
      ? `const COMPOSITE_FRAG = ${JSON.stringify(LAYER_COMPOSITE_FRAG)};\n`
      : 'const COMPOSITE_FRAG = null;\n';

  return `import React, { useEffect, useRef } from 'react';

/**
 * Exported from GlyphArt Studio v6.0 (Web Embed Pro)
 * Scene: ${safeLabel(cfg.scene)} | Render Style: ${safeLabel(ec.renderStyle)} | 64-Glyph Full ASCII
 * Pipeline: ${ec.customShaderEnabled ? 'Custom GLSL + ' : ''}${activeLayerCount > 0 ? `N-Layer Compositor (${activeLayerCount}x) + ` : ''}${ec.seamlessLoop ? `Seamless Loop (${ec.loopDuration}s) + ` : ''}Unreal Bloom + Trails + RGB Split + Glitch
 * Embed Pro: Auto-Pause (${ec.embedAutoPause ? 'ON' : 'OFF'}) | Scroll Reactive (${ec.embedScrollReactive ? 'ON' : 'OFF'}) | Hover Boost (${ec.embedHoverBoost ? 'ON' : 'OFF'})
 * Zero external dependencies — GPU WebGL1 multi-pass renderer with cached uniform locations & leak-free cleanup.
 */

const CONFIG = ${JSON.stringify(ec, null, 2)};

const VERT = ${JSON.stringify(VERT_SHADER)};
const FLUID_FRAG = ${JSON.stringify(FLUID_STEP_FRAG)};
const SCENE_FRAG = ${JSON.stringify(SCENE_FRAG)};
${customShaderDecl}${compositeShaderDecl}const TRAILS_FRAG = ${JSON.stringify(TRAILS_BLEND_FRAG)};
const BLOOM_FRAG = ${JSON.stringify(BLOOM_BLUR_FRAG)};
const ASCII_FRAG = ${JSON.stringify(ASCII_POST_FRAG)};

function makeFillAtlas64(charsStr, fontStack) {
  const chars = Array.from(charsStr);
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 80px ' + fontStack;
  for (let i = 0; i < 64; i++) ctx.fillText(chars[i] || ' ', (i % 8) * 64 + 32, Math.floor(i / 8) * 128 + 69);
  return c;
}
function makeEdgeAtlas(fontStack) {
  const chars = ['|', '-', '/', '\\\\'];
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 84px ' + fontStack;
  for (let i = 0; i < 4; i++) ctx.fillText(chars[i], i * 64 + 32, 69);
  return c;
}
function makeTextTex(text) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const size = Math.max(76, Math.min(220, Math.floor(860 / Math.max(text.length * 0.62, 1))));
  ctx.font = '900 ' + size + 'px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.fillText(text, 512, 266);
  return c;
}
function mapLoopTime(rawTime) {
  if (!CONFIG.seamlessLoop) return rawTime;
  const period = Math.max(2, CONFIG.loopDuration || 6);
  const phase = ((rawTime % period) + period) % period;
  return period * 0.5 * (1 - Math.cos((2 * Math.PI * phase) / period));
}
function resolveActiveLayers() {
  if (Array.isArray(CONFIG.layers) && CONFIG.layers.length > 0) {
    const enabled = CONFIG.layers.filter((layer) => layer && layer.enabled);
    const hasSolo = enabled.some((layer) => layer.solo === true);
    const active = hasSolo ? enabled.filter((layer) => layer.solo === true) : enabled;
    return active.slice(0, 5);
  }
  if (CONFIG.overlayEnabled) {
    return [{
      sceneIdx: CONFIG.overlaySceneIdx,
      opacity: CONFIG.overlayOpacity,
      blendModeIdx: CONFIG.overlayBlendMode,
      scale: CONFIG.overlayScale,
      speed: CONFIG.overlaySpeed,
    }];
  }
  return [];
}

export default function GlyphArtCanvas({
  className = 'w-full h-screen bg-black',
  speed = CONFIG.speed,
  intensity = CONFIG.intensity,
  scrollReactive = CONFIG.embedScrollReactive,
  hoverBoost = CONFIG.embedHoverBoost,
  autoPause = CONFIG.embedAutoPause,
}) {
  const ref = useRef(null);
  const runtimeRef = useRef({ speed, intensity, scrollReactive, hoverBoost, autoPause });
  runtimeRef.current = { speed, intensity, scrollReactive, hoverBoost, autoPause };
  const syncControlsRef = useRef(null);

  useEffect(() => {
    if (syncControlsRef.current) syncControlsRef.current();
  }, [autoPause, scrollReactive, hoverBoost]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return;

    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const link = (vs, fs) => {
      const vsh = compile(gl.VERTEX_SHADER, vs);
      const fsh = compile(gl.FRAGMENT_SHADER, fs);
      const p = gl.createProgram();
      gl.attachShader(p, vsh);
      gl.attachShader(p, fsh);
      gl.linkProgram(p);
      gl.deleteShader(vsh);
      gl.deleteShader(fsh);
      return p;
    };
    const cacheLocs = (p, names) => {
      if (!p) return null;
      const locs = { a_pos: gl.getAttribLocation(p, 'a_pos') };
      for (let i = 0; i < names.length; i++) locs[names[i]] = gl.getUniformLocation(p, names[i]);
      return locs;
    };
    const mkTex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
    const mkFbo = (w, h) => { const tex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { fb, tex, w, h }; };
    const delFbo = (f) => { if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); } };

    const fluidProg = link(VERT, FLUID_FRAG);
    const sceneProg = link(VERT, SCENE_FRAG);
    const customProg = CUSTOM_FRAG ? link(VERT, CUSTOM_FRAG) : null;
    const compositeProg = COMPOSITE_FRAG ? link(VERT, COMPOSITE_FRAG) : null;
    const trailsProg = link(VERT, TRAILS_FRAG);
    const bloomProg = link(VERT, BLOOM_FRAG);
    const asciiProg = link(VERT, ASCII_FRAG);

    const uLocs = {
      fluid: cacheLocs(fluidProg, ['u_prev', 'u_resolution', 'u_time', 'u_mouse', 'u_mouseVel', 'u_intensity', 'u_scale', 'u_audio']),
      scene: cacheLocs(sceneProg, ['u_fluidTex', 'u_mediaTex', 'u_resolution', 'u_time', 'u_mouse', 'u_orbit', 'u_audio', 'u_scene', 'u_intensity', 'u_scale', 'u_mediaSize', 'u_hasMedia', 'u_waveWarp', 'u_kaleidoscope', 'u_twist', 'u_mirrorX', 'u_mirrorY', 'u_particles', 'u_pose']),
      custom: cacheLocs(customProg, ['iTime', 'iResolution', 'iMouse', 'u_audio', 'iFrame']),
      composite: cacheLocs(compositeProg, ['uBaseTex', 'uOverlayTex', 'uOpacity', 'uBlendMode']),
      trails: cacheLocs(trailsProg, ['u_curr', 'u_prev', 'u_trails', 'u_temporal']),
      bloom: cacheLocs(bloomProg, ['u_tex', 'u_dir', 'u_extract']),
      ascii: cacheLocs(asciiProg, ['u_sceneTex', 'u_bloomTex', 'u_fillAtlas', 'u_edgeAtlas', 'u_resolution', 'u_cell', 'u_time', 'u_edgeOn', 'u_edgeThreshold', 'u_dither', 'u_invert', 'u_ansiBg', 'u_colorMode', 'u_c0', 'u_c1', 'u_c2', 'u_c3', 'u_contrast', 'u_brightness', 'u_glow', 'u_bloom', 'u_rgbSplit', 'u_glitch', 'u_scanlines', 'u_vignette', 'u_splitOn', 'u_splitPos', 'uRenderStyle']),
    };

    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const bindQ = (posLoc) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); if (posLoc >= 0) { gl.enableVertexAttribArray(posLoc); gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0); } };

    const fillTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeFillAtlas64(CONFIG.ramp, CONFIG.fontStack));
    const edgeTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeEdgeAtlas(CONFIG.fontStack));
    const mediaTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeTextTex(CONFIG.kineticText));

    const activeLayers = resolveActiveLayers();
    const hasLayers = activeLayers.length > 0;
    const needsFluid = (!customProg && CONFIG.sceneIdx === 4) || activeLayers.some((layer) => layer.sceneIdx === 4);

    let sceneFbo = mkFbo(800, 600);
    let overlayFBO = hasLayers ? mkFbo(800, 600) : null;
    let compositeFBOs = hasLayers ? [mkFbo(800, 600), mkFbo(800, 600)] : null;
    let trailFbos = [mkFbo(800, 600), mkFbo(800, 600)];
    const bloomFbos = [mkFbo(256, 256), mkFbo(256, 256)];
    const fluidFbos = [mkFbo(512, 512), mkFbo(512, 512)];
    let ping = 0, tPing = 0, dpr = 1, simT = 0, frameIdx = 0, raf = 0, last = performance.now(), dragging = false, lx = 0, ly = 0;
    let isVisible = true, scrollTarget = 0, scrollSmooth = 0, hoverTarget = 0, hoverSmooth = 0;
    const mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 }, orbit = { yaw: 0, pitch: 0, syaw: 0, spitch: 0 };

    const resize = () => {
      const r = canvas.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(64, Math.floor(r.width * dpr)); canvas.height = Math.max(64, Math.floor(r.height * dpr));
      const fw = Math.max(256, Math.min(1280, Math.floor(canvas.width * 0.75)));
      const fh = Math.max(256, Math.min(1280, Math.floor(canvas.height * 0.75)));
      delFbo(sceneFbo); delFbo(overlayFBO);
      if (compositeFBOs) compositeFBOs.forEach(delFbo);
      trailFbos.forEach(delFbo);
      sceneFbo = mkFbo(fw, fh);
      overlayFBO = hasLayers ? mkFbo(fw, fh) : null;
      compositeFBOs = hasLayers ? [mkFbo(fw, fh), mkFbo(fw, fh)] : null;
      trailFbos = [mkFbo(fw, fh), mkFbo(fw, fh)];
    };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

    const onDown = (e) => { dragging = true; lx = e.clientX; ly = e.clientY; };
    const onUp = () => { dragging = false; };
    const onMove = (e) => {
      if (!CONFIG.interactive) return;
      const r = canvas.getBoundingClientRect();
      mouse.x = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(r.width, 1)));
      mouse.y = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / Math.max(r.height, 1)));
      if (dragging) { orbit.yaw += (e.clientX - lx) * 0.008; orbit.pitch = Math.max(-0.85, Math.min(0.85, orbit.pitch + (e.clientY - ly) * 0.006)); lx = e.clientX; ly = e.clientY; }
    };
    const onEnter = () => { if (runtimeRef.current.hoverBoost) hoverTarget = 1; };
    const onLeave = () => { hoverTarget = 0; };
    const onScroll = () => {
      if (!runtimeRef.current.scrollReactive) { scrollTarget = 0; return; }
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTarget = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerenter', onEnter);
    canvas.addEventListener('pointerleave', onLeave);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointermove', onMove, { passive: true });

    const renderScenePass = (targetFbo, sceneIdx, timeVal, scaleVal, intensityVal, scrollYaw, includeParticles) => {
      const sl = uLocs.scene;
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fb); gl.viewport(0, 0, targetFbo.w, targetFbo.h); gl.useProgram(sceneProg); bindQ(sl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fluidFbos[ping].tex); gl.uniform1i(sl.u_fluidTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mediaTex); gl.uniform1i(sl.u_mediaTex, 1);
      gl.uniform2f(sl.u_resolution, targetFbo.w, targetFbo.h); gl.uniform1f(sl.u_time, timeVal);
      gl.uniform2f(sl.u_mouse, mouse.sx, mouse.sy); gl.uniform2f(sl.u_orbit, orbit.syaw + scrollYaw, orbit.spitch);
      gl.uniform3f(sl.u_audio, 0, 0, 0); gl.uniform1i(sl.u_scene, sceneIdx);
      gl.uniform1f(sl.u_intensity, intensityVal); gl.uniform1f(sl.u_scale, scaleVal);
      gl.uniform2f(sl.u_mediaSize, 1024, 512); gl.uniform1f(sl.u_hasMedia, 0);
      gl.uniform1f(sl.u_waveWarp, CONFIG.waveWarp); gl.uniform1f(sl.u_kaleidoscope, CONFIG.kaleidoscope);
      gl.uniform1f(sl.u_twist, CONFIG.twist); gl.uniform1f(sl.u_mirrorX, CONFIG.mirrorX);
      gl.uniform1f(sl.u_mirrorY, CONFIG.mirrorY); gl.uniform1f(sl.u_particles, includeParticles ? CONFIG.particles : 0);
      gl.uniform4f(sl.u_pose, CONFIG.pose[0], CONFIG.pose[1], CONFIG.pose[2], CONFIG.pose[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const render = (now) => {
      raf = 0;
      if (!isVisible && runtimeRef.current.autoPause) return;

      const rt = runtimeRef.current;
      const dt = Math.min((now - last) * 0.001, 0.05); last = now;
      const damp = 1 - Math.exp(-dt * 6.5);

      const targetHover = rt.hoverBoost ? hoverTarget : 0;
      hoverSmooth += (targetHover - hoverSmooth) * damp;
      scrollSmooth += ((rt.scrollReactive ? scrollTarget : 0) - scrollSmooth) * damp;

      const liveSpeed = rt.speed * (1 + hoverSmooth * 0.35);
      const liveIntensity = rt.intensity * (1 + hoverSmooth * 0.25);
      const liveGlow = CONFIG.glow + hoverSmooth * 0.28;
      const liveBloom = CONFIG.bloom + hoverSmooth * 0.22;

      simT += dt * liveSpeed;
      const effectiveTime = mapLoopTime(simT + scrollSmooth * 2.4);
      const scrollYaw = scrollSmooth * 1.25;

      const px = mouse.sx, py = mouse.sy;
      mouse.sx += ((CONFIG.interactive ? mouse.x : 0.5) - mouse.sx) * damp; mouse.sy += ((CONFIG.interactive ? mouse.y : 0.5) - mouse.sy) * damp;
      mouse.vx = mouse.sx - px; mouse.vy = mouse.sy - py;
      orbit.syaw += (orbit.yaw - orbit.syaw) * damp; orbit.spitch += (orbit.pitch - orbit.spitch) * damp;

      if (needsFluid) {
        const fl = uLocs.fluid;
        const rd = fluidFbos[ping], wr = fluidFbos[1 - ping];
        gl.bindFramebuffer(gl.FRAMEBUFFER, wr.fb); gl.viewport(0, 0, wr.w, wr.h); gl.useProgram(fluidProg); bindQ(fl.a_pos);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rd.tex);
        gl.uniform1i(fl.u_prev, 0); gl.uniform2f(fl.u_resolution, wr.w, wr.h);
        gl.uniform1f(fl.u_time, effectiveTime); gl.uniform2f(fl.u_mouse, mouse.sx, mouse.sy);
        gl.uniform2f(fl.u_mouseVel, mouse.vx, mouse.vy); gl.uniform1f(fl.u_intensity, liveIntensity);
        gl.uniform1f(fl.u_scale, CONFIG.scale); gl.uniform3f(fl.u_audio, 0, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); ping = 1 - ping;
      }

      if (customProg && uLocs.custom) {
        const cl = uLocs.custom;
        gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fb); gl.viewport(0, 0, sceneFbo.w, sceneFbo.h); gl.useProgram(customProg); bindQ(cl.a_pos);
        gl.uniform1f(cl.iTime, effectiveTime);
        gl.uniform2f(cl.iResolution, sceneFbo.w, sceneFbo.h);
        gl.uniform4f(cl.iMouse, mouse.sx * sceneFbo.w, mouse.sy * sceneFbo.h, mouse.x * sceneFbo.w, mouse.y * sceneFbo.h);
        gl.uniform3f(cl.u_audio, 0, 0, 0);
        gl.uniform1f(cl.iFrame, frameIdx);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        renderScenePass(sceneFbo, CONFIG.sceneIdx, effectiveTime, CONFIG.scale, liveIntensity, scrollYaw, true);
      }

      let currentSourceFBO = sceneFbo;
      if (hasLayers && overlayFBO && compositeFBOs && compositeProg && uLocs.composite) {
        const cmp = uLocs.composite;
        let cPing = 0;
        for (let i = 0; i < activeLayers.length; i++) {
          const layer = activeLayers[i];
          const targetComp = compositeFBOs[cPing];
          renderScenePass(overlayFBO, layer.sceneIdx, effectiveTime * layer.speed, layer.scale, liveIntensity, scrollYaw, false);
          gl.bindFramebuffer(gl.FRAMEBUFFER, targetComp.fb); gl.viewport(0, 0, targetComp.w, targetComp.h); gl.useProgram(compositeProg); bindQ(cmp.a_pos);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, currentSourceFBO.tex); gl.uniform1i(cmp.uBaseTex, 0);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, overlayFBO.tex); gl.uniform1i(cmp.uOverlayTex, 1);
          gl.uniform1f(cmp.uOpacity, layer.opacity);
          gl.uniform1i(cmp.uBlendMode, layer.blendModeIdx);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          currentSourceFBO = targetComp;
          cPing = 1 - cPing;
        }
      }
      const compositedTex = currentSourceFBO.tex;

      const tl = uLocs.trails;
      const tRead = trailFbos[tPing], tWrite = trailFbos[1 - tPing];
      gl.bindFramebuffer(gl.FRAMEBUFFER, tWrite.fb); gl.viewport(0, 0, tWrite.w, tWrite.h); gl.useProgram(trailsProg); bindQ(tl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, compositedTex); gl.uniform1i(tl.u_curr, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tRead.tex); gl.uniform1i(tl.u_prev, 1);
      gl.uniform1f(tl.u_trails, CONFIG.trails); gl.uniform1f(tl.u_temporal, CONFIG.temporalSmooth);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); tPing = 1 - tPing;
      const activeSceneTex = trailFbos[tPing].tex;

      const bl = uLocs.bloom;
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[0].fb); gl.viewport(0, 0, bloomFbos[0].w, bloomFbos[0].h); gl.useProgram(bloomProg); bindQ(bl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeSceneTex); gl.uniform1i(bl.u_tex, 0);
      gl.uniform2f(bl.u_dir, 1.8 / bloomFbos[0].w, 0); gl.uniform1f(bl.u_extract, 1.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[1].fb); gl.viewport(0, 0, bloomFbos[1].w, bloomFbos[1].h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bloomFbos[0].tex);
      gl.uniform2f(bl.u_dir, 0, 1.8 / bloomFbos[1].h); gl.uniform1f(bl.u_extract, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const al = uLocs.ascii;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(asciiProg); bindQ(al.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeSceneTex); gl.uniform1i(al.u_sceneTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloomFbos[1].tex); gl.uniform1i(al.u_bloomTex, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fillTex); gl.uniform1i(al.u_fillAtlas, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, edgeTex); gl.uniform1i(al.u_edgeAtlas, 3);
      gl.uniform2f(al.u_resolution, canvas.width, canvas.height); gl.uniform2f(al.u_cell, CONFIG.cellSize * dpr, CONFIG.cellSize * 1.48 * dpr);
      gl.uniform1f(al.u_time, effectiveTime); gl.uniform1f(al.u_edgeOn, CONFIG.edgeOn);
      gl.uniform1f(al.u_edgeThreshold, CONFIG.edgeThreshold); gl.uniform1f(al.u_dither, CONFIG.dither);
      gl.uniform1f(al.u_invert, CONFIG.invert); gl.uniform1f(al.u_ansiBg, CONFIG.ansiBg);
      gl.uniform1i(al.u_colorMode, CONFIG.colorMode);
      gl.uniform3f(al.u_c0, CONFIG.c0[0], CONFIG.c0[1], CONFIG.c0[2]);
      gl.uniform3f(al.u_c1, CONFIG.c1[0], CONFIG.c1[1], CONFIG.c1[2]);
      gl.uniform3f(al.u_c2, CONFIG.c2[0], CONFIG.c2[1], CONFIG.c2[2]);
      gl.uniform3f(al.u_c3, CONFIG.c3[0], CONFIG.c3[1], CONFIG.c3[2]);
      gl.uniform1f(al.u_contrast, CONFIG.contrast); gl.uniform1f(al.u_brightness, CONFIG.brightness);
      gl.uniform1f(al.u_glow, liveGlow); gl.uniform1f(al.u_bloom, liveBloom);
      gl.uniform1f(al.u_rgbSplit, CONFIG.rgbSplit); gl.uniform1f(al.u_glitch, CONFIG.glitch);
      gl.uniform1f(al.u_scanlines, CONFIG.scanlines); gl.uniform1f(al.u_vignette, CONFIG.vignette);
      gl.uniform1f(al.u_splitOn, 0); gl.uniform1f(al.u_splitPos, 0.5);
      if (al.uRenderStyle) gl.uniform1i(al.uRenderStyle, CONFIG.renderStyleIdx);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      frameIdx++;
      raf = requestAnimationFrame(render);
    };

    const startLoop = () => {
      if (!raf && (isVisible || !runtimeRef.current.autoPause)) {
        last = performance.now();
        raf = requestAnimationFrame(render);
      }
    };
    const stopLoop = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    let io = null;
    let scrollBound = false;
    const syncControls = () => {
      const rt = runtimeRef.current;
      if (!rt.hoverBoost) hoverTarget = 0;

      if (rt.scrollReactive && !scrollBound) {
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        scrollBound = true;
      } else if (!rt.scrollReactive && scrollBound) {
        window.removeEventListener('scroll', onScroll);
        scrollTarget = 0;
        scrollBound = false;
      }

      if (io) { io.disconnect(); io = null; }
      if (rt.autoPause && 'IntersectionObserver' in window) {
        io = new IntersectionObserver((entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          if (visible === isVisible) return;
          isVisible = visible;
          if (isVisible) startLoop();
          else stopLoop();
        }, { threshold: 0.01 });
        io.observe(canvas);
      } else {
        isVisible = true;
        startLoop();
      }
    };

    syncControlsRef.current = syncControls;
    syncControls();
    startLoop();

    return () => {
      syncControlsRef.current = null;
      stopLoop();
      ro.disconnect();
      if (io) io.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerenter', onEnter);
      canvas.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointermove', onMove);
      if (scrollBound) window.removeEventListener('scroll', onScroll);

      [sceneFbo, overlayFBO, ...(compositeFBOs || []), ...trailFbos, ...bloomFbos, ...fluidFbos].forEach(delFbo);
      gl.deleteTexture(fillTex);
      gl.deleteTexture(edgeTex);
      gl.deleteTexture(mediaTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(fluidProg);
      gl.deleteProgram(sceneProg);
      if (customProg) gl.deleteProgram(customProg);
      if (compositeProg) gl.deleteProgram(compositeProg);
      gl.deleteProgram(trailsProg);
      gl.deleteProgram(bloomProg);
      gl.deleteProgram(asciiProg);
    };
  }, []);

  return <canvas ref={ref} className={className} style={{ display: 'block', background: '#000', cursor: 'grab' }} />;
}
`;
}

export const generateReactComponent = generateReactExport;

export interface HtmlExportOptions {
  /** Custom sanitized page title (escaped via escapeHtml). */
  title?: string;
  /** Optional trusted runtime bridge JS injected inside the IIFE with access to CONFIG and wpAudio. */
  wallpaperScript?: string;
}

export function generateHtmlExport(cfg: StudioConfig, options?: HtmlExportOptions): string {
  const ec = buildExportConfig(cfg);
  const customFragSrc = resolveCustomGlslSource(cfg);
  const activeLayerCount = getActiveCompositeLayerCount(ec);
  const customShaderDecl = customFragSrc
    ? `  const CUSTOM_FRAG = ${safeScriptJson(customFragSrc)};\n`
    : '  const CUSTOM_FRAG = null;\n';
  const compositeShaderDecl =
    activeLayerCount > 0
      ? `  const COMPOSITE_FRAG = ${safeScriptJson(LAYER_COMPOSITE_FRAG)};\n`
      : '  const COMPOSITE_FRAG = null;\n';
  const pageTitle = options?.title
    ? escapeHtml(options.title)
    : `GlyphArt Studio Export — ${escapeHtml(safeLabel(cfg.scene))} (${escapeHtml(safeLabel(ec.renderStyle))})`;
  const hasWallpaperBridge = Boolean(options?.wallpaperScript);
  const wallpaperDecl = hasWallpaperBridge
    ? `  const wpAudio = [0, 0, 0];\n${options!.wallpaperScript}\n`
    : '';
  const audioArgs = hasWallpaperBridge ? 'wpAudio[0], wpAudio[1], wpAudio[2]' : '0, 0, 0';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" />
<!-- GlyphArt Studio v6.0 (Web Embed Pro) | Scene: ${safeLabel(cfg.scene)} | Render Style: ${safeLabel(ec.renderStyle)} -->
<!-- Pipeline: ${ec.customShaderEnabled ? 'Custom GLSL + ' : ''}${activeLayerCount > 0 ? `N-Layer Compositor (${activeLayerCount}x) + ` : ''}${ec.seamlessLoop ? `Seamless Loop (${ec.loopDuration}s) + ` : ''}Auto-Pause: ${ec.embedAutoPause ? 'ON' : 'OFF'} | Scroll Reactive: ${ec.embedScrollReactive ? 'ON' : 'OFF'} | Hover Boost: ${ec.embedHoverBoost ? 'ON' : 'OFF'} -->
<title>${pageTitle}</title>
<style>html,body,canvas{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000;display:block;cursor:grab}</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
(() => {
  const CONFIG = ${safeScriptJson(ec)};
${wallpaperDecl}  const VERT = ${safeScriptJson(VERT_SHADER)};
  const FLUID_FRAG = ${safeScriptJson(FLUID_STEP_FRAG)};
  const SCENE_FRAG = ${safeScriptJson(SCENE_FRAG)};
${customShaderDecl}${compositeShaderDecl}  const TRAILS_FRAG = ${safeScriptJson(TRAILS_BLEND_FRAG)};
  const BLOOM_FRAG = ${safeScriptJson(BLOOM_BLUR_FRAG)};
  const ASCII_FRAG = ${safeScriptJson(ASCII_POST_FRAG)};

  const canvas = document.getElementById('c');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return;
  const compile = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
  const link = (vs, fs) => {
    const vsh = compile(gl.VERTEX_SHADER, vs);
    const fsh = compile(gl.FRAGMENT_SHADER, fs);
    const p = gl.createProgram();
    gl.attachShader(p, vsh);
    gl.attachShader(p, fsh);
    gl.linkProgram(p);
    gl.deleteShader(vsh);
    gl.deleteShader(fsh);
    return p;
  };
  const cacheLocs = (p, names) => {
    if (!p) return null;
    const locs = { a_pos: gl.getAttribLocation(p, 'a_pos') };
    for (let i = 0; i < names.length; i++) locs[names[i]] = gl.getUniformLocation(p, names[i]);
    return locs;
  };
  const mkTex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
  const mkFbo = (w, h) => { const tex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { fb, tex, w, h }; };
  const delFbo = (f) => { if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); } };
  const mkFill = (str, fs) => { const ch = Array.from(str), a = document.createElement('canvas'); a.width = 512; a.height = 1024; const x = a.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 1024); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 80px ' + fs; for (let i = 0; i < 64; i++) x.fillText(ch[i] || ' ', (i % 8) * 64 + 32, Math.floor(i / 8) * 128 + 69); return a; };
  const mkEdge = (fs) => { const ch = ['|', '-', '/', '\\\\'], a = document.createElement('canvas'); a.width = 256; a.height = 128; const x = a.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 84px ' + fs; for (let i = 0; i < 4; i++) x.fillText(ch[i], i * 64 + 32, 69); return a; };
  const mkText = (txt) => { const a = document.createElement('canvas'); a.width = 1024; a.height = 512; const x = a.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; const sz = Math.max(76, Math.min(220, Math.floor(860 / Math.max(txt.length * 0.62, 1)))); x.font = '900 ' + sz + 'px sans-serif'; x.fillText(txt, 512, 266); return a; };
  const mapLoopTime = (rawTime) => {
    if (!CONFIG.seamlessLoop) return rawTime;
    const period = Math.max(2, CONFIG.loopDuration || 6);
    const phase = ((rawTime % period) + period) % period;
    return period * 0.5 * (1 - Math.cos((2 * Math.PI * phase) / period));
  };
  const resolveActiveLayers = () => {
    if (Array.isArray(CONFIG.layers) && CONFIG.layers.length > 0) {
      const enabled = CONFIG.layers.filter((layer) => layer && layer.enabled);
      const hasSolo = enabled.some((layer) => layer.solo === true);
      const active = hasSolo ? enabled.filter((layer) => layer.solo === true) : enabled;
      return active.slice(0, 5);
    }
    if (CONFIG.overlayEnabled) {
      return [{
        sceneIdx: CONFIG.overlaySceneIdx,
        opacity: CONFIG.overlayOpacity,
        blendModeIdx: CONFIG.overlayBlendMode,
        scale: CONFIG.overlayScale,
        speed: CONFIG.overlaySpeed,
      }];
    }
    return [];
  };

  const fluidProg = link(VERT, FLUID_FRAG);
  const sceneProg = link(VERT, SCENE_FRAG);
  const customProg = CUSTOM_FRAG ? link(VERT, CUSTOM_FRAG) : null;
  const compositeProg = COMPOSITE_FRAG ? link(VERT, COMPOSITE_FRAG) : null;
  const trailsProg = link(VERT, TRAILS_FRAG);
  const bloomProg = link(VERT, BLOOM_FRAG);
  const asciiProg = link(VERT, ASCII_FRAG);

  const uLocs = {
    fluid: cacheLocs(fluidProg, ['u_prev', 'u_resolution', 'u_time', 'u_mouse', 'u_mouseVel', 'u_intensity', 'u_scale', 'u_audio']),
    scene: cacheLocs(sceneProg, ['u_fluidTex', 'u_mediaTex', 'u_resolution', 'u_time', 'u_mouse', 'u_orbit', 'u_audio', 'u_scene', 'u_intensity', 'u_scale', 'u_mediaSize', 'u_hasMedia', 'u_waveWarp', 'u_kaleidoscope', 'u_twist', 'u_mirrorX', 'u_mirrorY', 'u_particles', 'u_pose']),
    custom: cacheLocs(customProg, ['iTime', 'iResolution', 'iMouse', 'u_audio', 'iFrame']),
    composite: cacheLocs(compositeProg, ['uBaseTex', 'uOverlayTex', 'uOpacity', 'uBlendMode']),
    trails: cacheLocs(trailsProg, ['u_curr', 'u_prev', 'u_trails', 'u_temporal']),
    bloom: cacheLocs(bloomProg, ['u_tex', 'u_dir', 'u_extract']),
    ascii: cacheLocs(asciiProg, ['u_sceneTex', 'u_bloomTex', 'u_fillAtlas', 'u_edgeAtlas', 'u_resolution', 'u_cell', 'u_time', 'u_edgeOn', 'u_edgeThreshold', 'u_dither', 'u_invert', 'u_ansiBg', 'u_colorMode', 'u_c0', 'u_c1', 'u_c2', 'u_c3', 'u_contrast', 'u_brightness', 'u_glow', 'u_bloom', 'u_rgbSplit', 'u_glitch', 'u_scanlines', 'u_vignette', 'u_splitOn', 'u_splitPos', 'uRenderStyle']),
  };

  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const bindQ = (posLoc) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); if (posLoc >= 0) { gl.enableVertexAttribArray(posLoc); gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0); } };

  const fillTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mkFill(CONFIG.ramp, CONFIG.fontStack));
  const edgeTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mkEdge(CONFIG.fontStack));
  const mediaTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mkText(CONFIG.kineticText));

  const activeLayers = resolveActiveLayers();
  const hasLayers = activeLayers.length > 0;
  const needsFluid = (!customProg && CONFIG.sceneIdx === 4) || activeLayers.some((layer) => layer.sceneIdx === 4);

  let sceneFbo = mkFbo(800, 600);
  let overlayFBO = hasLayers ? mkFbo(800, 600) : null;
  let compositeFBOs = hasLayers ? [mkFbo(800, 600), mkFbo(800, 600)] : null;
  let trailFbos = [mkFbo(800, 600), mkFbo(800, 600)];
  const bloomFbos = [mkFbo(256, 256), mkFbo(256, 256)];
  const fluidFbos = [mkFbo(512, 512), mkFbo(512, 512)];
  let ping = 0, tPing = 0, dpr = 1, simT = 0, frameIdx = 0, raf = 0, last = performance.now(), drag = false, lx = 0, ly = 0;
  let isVisible = true, scrollTarget = 0, scrollSmooth = 0, hoverTarget = 0, hoverSmooth = 0;
  const mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 }, orbit = { yaw: 0, pitch: 0, syaw: 0, spitch: 0 };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(64, Math.floor((rect.width || window.innerWidth) * dpr));
    canvas.height = Math.max(64, Math.floor((rect.height || window.innerHeight) * dpr));
    const fw = Math.max(256, Math.min(1280, Math.floor(canvas.width * 0.75)));
    const fh = Math.max(256, Math.min(1280, Math.floor(canvas.height * 0.75)));
    delFbo(sceneFbo); delFbo(overlayFBO);
    if (compositeFBOs) compositeFBOs.forEach(delFbo);
    trailFbos.forEach(delFbo);
    sceneFbo = mkFbo(fw, fh);
    overlayFBO = hasLayers ? mkFbo(fw, fh) : null;
    compositeFBOs = hasLayers ? [mkFbo(fw, fh), mkFbo(fw, fh)] : null;
    trailFbos = [mkFbo(fw, fh), mkFbo(fw, fh)];
  };
  resize(); window.addEventListener('resize', resize);
  canvas.addEventListener('pointerdown', (e) => { drag = true; lx = e.clientX; ly = e.clientY; });
  window.addEventListener('pointerup', () => { drag = false; });
  window.addEventListener('pointermove', (e) => {
    if (!CONFIG.interactive) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(rect.width || window.innerWidth, 1)));
    mouse.y = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / Math.max(rect.height || window.innerHeight, 1)));
    if (drag) { orbit.yaw += (e.clientX - lx) * 0.008; orbit.pitch = Math.max(-0.85, Math.min(0.85, orbit.pitch + (e.clientY - ly) * 0.006)); lx = e.clientX; ly = e.clientY; }
  }, { passive: true });

  if (CONFIG.embedHoverBoost) {
    canvas.addEventListener('pointerenter', () => { hoverTarget = 1; });
    canvas.addEventListener('pointerleave', () => { hoverTarget = 0; });
  }

  if (CONFIG.embedScrollReactive) {
    const updateScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTarget = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
  }

  const renderScenePass = (targetFbo, sceneIdx, timeVal, scaleVal, intensityVal, scrollYaw, includeParticles) => {
    const sl = uLocs.scene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fb); gl.viewport(0, 0, targetFbo.w, targetFbo.h); gl.useProgram(sceneProg); bindQ(sl.a_pos);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fluidFbos[ping].tex); gl.uniform1i(sl.u_fluidTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mediaTex); gl.uniform1i(sl.u_mediaTex, 1);
    gl.uniform2f(sl.u_resolution, targetFbo.w, targetFbo.h); gl.uniform1f(sl.u_time, timeVal);
    gl.uniform2f(sl.u_mouse, mouse.sx, mouse.sy); gl.uniform2f(sl.u_orbit, orbit.syaw + scrollYaw, orbit.spitch);
    gl.uniform3f(sl.u_audio, ${audioArgs}); gl.uniform1i(sl.u_scene, sceneIdx);
    gl.uniform1f(sl.u_intensity, intensityVal); gl.uniform1f(sl.u_scale, scaleVal);
    gl.uniform2f(sl.u_mediaSize, 1024, 512); gl.uniform1f(sl.u_hasMedia, 0);
    gl.uniform1f(sl.u_waveWarp, CONFIG.waveWarp); gl.uniform1f(sl.u_kaleidoscope, CONFIG.kaleidoscope);
    gl.uniform1f(sl.u_twist, CONFIG.twist); gl.uniform1f(sl.u_mirrorX, CONFIG.mirrorX);
    gl.uniform1f(sl.u_mirrorY, CONFIG.mirrorY); gl.uniform1f(sl.u_particles, includeParticles ? CONFIG.particles : 0);
    gl.uniform4f(sl.u_pose, CONFIG.pose[0], CONFIG.pose[1], CONFIG.pose[2], CONFIG.pose[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const render = (now) => {
    raf = 0;
    if (!isVisible && CONFIG.embedAutoPause) return;

    const dt = Math.min((now - last) * 0.001, 0.05); last = now;
    const damp = 1 - Math.exp(-dt * 6.5);
    hoverSmooth += (hoverTarget - hoverSmooth) * damp;
    scrollSmooth += (scrollTarget - scrollSmooth) * damp;

    const liveSpeed = CONFIG.speed * (1 + hoverSmooth * 0.35);
    const liveIntensity = CONFIG.intensity * (1 + hoverSmooth * 0.25);
    const liveGlow = CONFIG.glow + hoverSmooth * 0.28;
    const liveBloom = CONFIG.bloom + hoverSmooth * 0.22;

    simT += dt * liveSpeed;
    const effectiveTime = mapLoopTime(simT + scrollSmooth * 2.4);
    const scrollYaw = scrollSmooth * 1.25;

    const px = mouse.sx, py = mouse.sy;
    mouse.sx += ((CONFIG.interactive ? mouse.x : 0.5) - mouse.sx) * damp; mouse.sy += ((CONFIG.interactive ? mouse.y : 0.5) - mouse.sy) * damp;
    mouse.vx = mouse.sx - px; mouse.vy = mouse.sy - py;
    orbit.syaw += (orbit.yaw - orbit.syaw) * damp; orbit.spitch += (orbit.pitch - orbit.spitch) * damp;

    if (needsFluid) {
      const fl = uLocs.fluid;
      const rd = fluidFbos[ping], wr = fluidFbos[1 - ping];
      gl.bindFramebuffer(gl.FRAMEBUFFER, wr.fb); gl.viewport(0, 0, wr.w, wr.h); gl.useProgram(fluidProg); bindQ(fl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rd.tex);
      gl.uniform1i(fl.u_prev, 0); gl.uniform2f(fl.u_resolution, wr.w, wr.h);
      gl.uniform1f(fl.u_time, effectiveTime); gl.uniform2f(fl.u_mouse, mouse.sx, mouse.sy);
      gl.uniform2f(fl.u_mouseVel, mouse.vx, mouse.vy); gl.uniform1f(fl.u_intensity, liveIntensity);
      gl.uniform1f(fl.u_scale, CONFIG.scale); gl.uniform3f(fl.u_audio, ${audioArgs});
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); ping = 1 - ping;
    }

    if (customProg && uLocs.custom) {
      const cl = uLocs.custom;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fb); gl.viewport(0, 0, sceneFbo.w, sceneFbo.h); gl.useProgram(customProg); bindQ(cl.a_pos);
      gl.uniform1f(cl.iTime, effectiveTime);
      gl.uniform2f(cl.iResolution, sceneFbo.w, sceneFbo.h);
      gl.uniform4f(cl.iMouse, mouse.sx * sceneFbo.w, mouse.sy * sceneFbo.h, mouse.x * sceneFbo.w, mouse.y * sceneFbo.h);
      gl.uniform3f(cl.u_audio, ${audioArgs});
      gl.uniform1f(cl.iFrame, frameIdx);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      renderScenePass(sceneFbo, CONFIG.sceneIdx, effectiveTime, CONFIG.scale, liveIntensity, scrollYaw, true);
    }

    let currentSourceFBO = sceneFbo;
    if (hasLayers && overlayFBO && compositeFBOs && compositeProg && uLocs.composite) {
      const cmp = uLocs.composite;
      let cPing = 0;
      for (let i = 0; i < activeLayers.length; i++) {
        const layer = activeLayers[i];
        const targetComp = compositeFBOs[cPing];
        renderScenePass(overlayFBO, layer.sceneIdx, effectiveTime * layer.speed, layer.scale, liveIntensity, scrollYaw, false);
        gl.bindFramebuffer(gl.FRAMEBUFFER, targetComp.fb); gl.viewport(0, 0, targetComp.w, targetComp.h); gl.useProgram(compositeProg); bindQ(cmp.a_pos);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, currentSourceFBO.tex); gl.uniform1i(cmp.uBaseTex, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, overlayFBO.tex); gl.uniform1i(cmp.uOverlayTex, 1);
        gl.uniform1f(cmp.uOpacity, layer.opacity);
        gl.uniform1i(cmp.uBlendMode, layer.blendModeIdx);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        currentSourceFBO = targetComp;
        cPing = 1 - cPing;
      }
    }
    const compositedTex = currentSourceFBO.tex;

    const tl = uLocs.trails;
    const tRead = trailFbos[tPing], tWrite = trailFbos[1 - tPing];
    gl.bindFramebuffer(gl.FRAMEBUFFER, tWrite.fb); gl.viewport(0, 0, tWrite.w, tWrite.h); gl.useProgram(trailsProg); bindQ(tl.a_pos);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, compositedTex); gl.uniform1i(tl.u_curr, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tRead.tex); gl.uniform1i(tl.u_prev, 1);
    gl.uniform1f(tl.u_trails, CONFIG.trails); gl.uniform1f(tl.u_temporal, CONFIG.temporalSmooth);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); tPing = 1 - tPing;
    const activeSceneTex = trailFbos[tPing].tex;

    const bl = uLocs.bloom;
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[0].fb); gl.viewport(0, 0, bloomFbos[0].w, bloomFbos[0].h); gl.useProgram(bloomProg); bindQ(bl.a_pos);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeSceneTex); gl.uniform1i(bl.u_tex, 0);
    gl.uniform2f(bl.u_dir, 1.8 / bloomFbos[0].w, 0); gl.uniform1f(bl.u_extract, 1.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[1].fb); gl.viewport(0, 0, bloomFbos[1].w, bloomFbos[1].h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bloomFbos[0].tex);
    gl.uniform2f(bl.u_dir, 0, 1.8 / bloomFbos[1].h); gl.uniform1f(bl.u_extract, 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const al = uLocs.ascii;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(asciiProg); bindQ(al.a_pos);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeSceneTex); gl.uniform1i(al.u_sceneTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloomFbos[1].tex); gl.uniform1i(al.u_bloomTex, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fillTex); gl.uniform1i(al.u_fillAtlas, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, edgeTex); gl.uniform1i(al.u_edgeAtlas, 3);
    gl.uniform2f(al.u_resolution, canvas.width, canvas.height); gl.uniform2f(al.u_cell, CONFIG.cellSize * dpr, CONFIG.cellSize * 1.48 * dpr);
    gl.uniform1f(al.u_time, effectiveTime); gl.uniform1f(al.u_edgeOn, CONFIG.edgeOn);
    gl.uniform1f(al.u_edgeThreshold, CONFIG.edgeThreshold); gl.uniform1f(al.u_dither, CONFIG.dither);
    gl.uniform1f(al.u_invert, CONFIG.invert); gl.uniform1f(al.u_ansiBg, CONFIG.ansiBg);
    gl.uniform1i(al.u_colorMode, CONFIG.colorMode);
    gl.uniform3f(al.u_c0, CONFIG.c0[0], CONFIG.c0[1], CONFIG.c0[2]);
    gl.uniform3f(al.u_c1, CONFIG.c1[0], CONFIG.c1[1], CONFIG.c1[2]);
    gl.uniform3f(al.u_c2, CONFIG.c2[0], CONFIG.c2[1], CONFIG.c2[2]);
    gl.uniform3f(al.u_c3, CONFIG.c3[0], CONFIG.c3[1], CONFIG.c3[2]);
    gl.uniform1f(al.u_contrast, CONFIG.contrast); gl.uniform1f(al.u_brightness, CONFIG.brightness);
    gl.uniform1f(al.u_glow, liveGlow); gl.uniform1f(al.u_bloom, liveBloom);
    gl.uniform1f(al.u_rgbSplit, CONFIG.rgbSplit); gl.uniform1f(al.u_glitch, CONFIG.glitch);
    gl.uniform1f(al.u_scanlines, CONFIG.scanlines); gl.uniform1f(al.u_vignette, CONFIG.vignette);
    gl.uniform1f(al.u_splitOn, 0); gl.uniform1f(al.u_splitPos, 0.5);
    if (al.uRenderStyle) gl.uniform1i(al.uRenderStyle, CONFIG.renderStyleIdx);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    frameIdx++;
    raf = requestAnimationFrame(render);
  };

  const startLoop = () => {
    if (!raf && isVisible) {
      last = performance.now();
      raf = requestAnimationFrame(render);
    }
  };
  const stopLoop = () => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  if (CONFIG.embedAutoPause && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      if (visible === isVisible) return;
      isVisible = visible;
      if (isVisible) startLoop();
      else stopLoop();
    }, { threshold: 0.01 });
    io.observe(canvas);
  }

  window.addEventListener('pagehide', () => {
    stopLoop();
    [sceneFbo, overlayFBO, ...(compositeFBOs || []), ...trailFbos, ...bloomFbos, ...fluidFbos].forEach(delFbo);
    gl.deleteTexture(fillTex); gl.deleteTexture(edgeTex); gl.deleteTexture(mediaTex);
    gl.deleteBuffer(buf);
    gl.deleteProgram(fluidProg); gl.deleteProgram(sceneProg);
    if (customProg) gl.deleteProgram(customProg);
    if (compositeProg) gl.deleteProgram(compositeProg);
    gl.deleteProgram(trailsProg); gl.deleteProgram(bloomProg); gl.deleteProgram(asciiProg);
  });

  startLoop();
})();
</script>
</body>
</html>`;
}

export const generateStandaloneHtml = generateHtmlExport;

/**
 * Generates a zero-dependency Web Component (`<glyph-embed>`) embed snippet
 * ready to paste directly into Webflow, Framer, WordPress, or any static HTML page.
 * Supports runtime attributes (`speed`, `intensity`, `auto-pause`, `scroll-reactive`, `hover-boost`),
 * CSS custom properties (`--glyph-speed`, `--glyph-intensity`, `--glyph-glow`, `--glyph-bloom`),
 * Custom GLSL shaders, N-Layer 5x Compositor, Seamless Loop, cached uniform locations, and leak-free WebGL cleanup.
 */
export function generateWebComponentEmbed(cfg: StudioConfig): string {
  const ec = buildExportConfig(cfg);
  const customFragSrc = resolveCustomGlslSource(cfg);
  const activeLayerCount = getActiveCompositeLayerCount(ec);
  const customShaderDecl = customFragSrc
    ? `const CUSTOM_FRAG = ${safeScriptJson(customFragSrc)};\n`
    : 'const CUSTOM_FRAG = null;\n';
  const compositeShaderDecl =
    activeLayerCount > 0
      ? `const COMPOSITE_FRAG = ${safeScriptJson(LAYER_COMPOSITE_FRAG)};\n`
      : 'const COMPOSITE_FRAG = null;\n';

  const attrs: string[] = [
    `speed="${Number(ec.speed) || 0}"`,
    `intensity="${Number(ec.intensity) || 0}"`,
  ];
  if (ec.embedAutoPause) attrs.push('auto-pause');
  if (ec.embedScrollReactive) attrs.push('scroll-reactive');
  if (ec.embedHoverBoost) attrs.push('hover-boost');

  return `<!-- GlyphArt Studio v6.0 — Zero-Dependency Web Component Embed (<glyph-embed>) -->
<!-- Scene: ${safeLabel(cfg.scene)} | Render Style: ${safeLabel(ec.renderStyle)} | Paste into Webflow, Framer, WordPress, or HTML -->
<!-- Runtime API: el.setAttribute('speed', '1.5') | CSS vars: --glyph-speed, --glyph-intensity, --glyph-glow, --glyph-bloom -->
<glyph-embed ${attrs.join(' ')} style="display:block;width:100%;height:540px;background:#000;"></glyph-embed>

<script type="module">
const CONFIG = ${safeScriptJson(ec, 2)};
const VERT = ${safeScriptJson(VERT_SHADER)};
const FLUID_FRAG = ${safeScriptJson(FLUID_STEP_FRAG)};
const SCENE_FRAG = ${safeScriptJson(SCENE_FRAG)};
${customShaderDecl}${compositeShaderDecl}const TRAILS_FRAG = ${safeScriptJson(TRAILS_BLEND_FRAG)};
const BLOOM_FRAG = ${safeScriptJson(BLOOM_BLUR_FRAG)};
const ASCII_FRAG = ${safeScriptJson(ASCII_POST_FRAG)};

function makeFillAtlas64(charsStr, fontStack) {
  const chars = Array.from(charsStr);
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 80px ' + fontStack;
  for (let i = 0; i < 64; i++) ctx.fillText(chars[i] || ' ', (i % 8) * 64 + 32, Math.floor(i / 8) * 128 + 69);
  return c;
}
function makeEdgeAtlas(fontStack) {
  const chars = ['|', '-', '/', '\\\\'];
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 84px ' + fontStack;
  for (let i = 0; i < 4; i++) ctx.fillText(chars[i], i * 64 + 32, 69);
  return c;
}
function makeTextTex(text) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const size = Math.max(76, Math.min(220, Math.floor(860 / Math.max(text.length * 0.62, 1))));
  ctx.font = '900 ' + size + 'px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
  ctx.fillText(text, 512, 266);
  return c;
}
function mapLoopTime(rawTime) {
  if (!CONFIG.seamlessLoop) return rawTime;
  const period = Math.max(2, CONFIG.loopDuration || 6);
  const phase = ((rawTime % period) + period) % period;
  return period * 0.5 * (1 - Math.cos((2 * Math.PI * phase) / period));
}
function resolveActiveLayers() {
  if (Array.isArray(CONFIG.layers) && CONFIG.layers.length > 0) {
    const enabled = CONFIG.layers.filter((layer) => layer && layer.enabled);
    const hasSolo = enabled.some((layer) => layer.solo === true);
    const active = hasSolo ? enabled.filter((layer) => layer.solo === true) : enabled;
    return active.slice(0, 5);
  }
  if (CONFIG.overlayEnabled) {
    return [{
      sceneIdx: CONFIG.overlaySceneIdx,
      opacity: CONFIG.overlayOpacity,
      blendModeIdx: CONFIG.overlayBlendMode,
      scale: CONFIG.overlayScale,
      speed: CONFIG.overlaySpeed,
    }];
  }
  return [];
}

class GlyphEmbedElement extends HTMLElement {
  static observedAttributes = ['speed', 'intensity', 'auto-pause', 'scroll-reactive', 'hover-boost'];

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._speed = CONFIG.speed;
    this._intensity = CONFIG.intensity;
    this._glow = CONFIG.glow;
    this._bloom = CONFIG.bloom;
    this._autoPause = CONFIG.embedAutoPause;
    this._scrollReactive = CONFIG.embedScrollReactive;
    this._hoverBoost = CONFIG.embedHoverBoost;
    this._cleanup = null;
    this._syncObserver = null;
    this._syncScroll = null;
  }

  _readNumAttr(name, fallback) {
    const raw = this.getAttribute(name);
    if (raw === null || raw.trim() === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  _readBoolAttr(name) {
    if (!this.hasAttribute(name)) return false;
    const raw = this.getAttribute(name);
    return raw !== 'false' && raw !== '0';
  }

  _readCssVar(name, fallback) {
    const raw = getComputedStyle(this).getPropertyValue(name).trim();
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  _syncAttributes() {
    this._speed = this._readNumAttr('speed', this._readCssVar('--glyph-speed', CONFIG.speed));
    this._intensity = this._readNumAttr('intensity', this._readCssVar('--glyph-intensity', CONFIG.intensity));
    this._glow = this._readCssVar('--glyph-glow', CONFIG.glow);
    this._bloom = this._readCssVar('--glyph-bloom', CONFIG.bloom);
    this._autoPause = this._readBoolAttr('auto-pause');
    this._scrollReactive = this._readBoolAttr('scroll-reactive');
    this._hoverBoost = this._readBoolAttr('hover-boost');
  }

  attributeChangedCallback(name) {
    this._syncAttributes();
    if (name === 'auto-pause' && this._syncObserver) this._syncObserver();
    if (name === 'scroll-reactive' && this._syncScroll) this._syncScroll();
  }

  connectedCallback() {
    if (this._cleanup) this._cleanup();
    this._syncAttributes();

    const style = document.createElement('style');
    style.textContent = ':host{display:block;position:relative;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%;cursor:grab}';
    const canvas = document.createElement('canvas');
    this.shadowRoot.replaceChildren(style, canvas);

    const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return;

    const compile = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
    const link = (vs, fs) => {
      const vsh = compile(gl.VERTEX_SHADER, vs);
      const fsh = compile(gl.FRAGMENT_SHADER, fs);
      const p = gl.createProgram();
      gl.attachShader(p, vsh);
      gl.attachShader(p, fsh);
      gl.linkProgram(p);
      gl.deleteShader(vsh);
      gl.deleteShader(fsh);
      return p;
    };
    const cacheLocs = (p, names) => {
      if (!p) return null;
      const locs = { a_pos: gl.getAttribLocation(p, 'a_pos') };
      for (let i = 0; i < names.length; i++) locs[names[i]] = gl.getUniformLocation(p, names[i]);
      return locs;
    };
    const mkTex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
    const mkFbo = (w, h) => { const tex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { fb, tex, w, h }; };
    const delFbo = (f) => { if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); } };

    const fluidProg = link(VERT, FLUID_FRAG);
    const sceneProg = link(VERT, SCENE_FRAG);
    const customProg = CUSTOM_FRAG ? link(VERT, CUSTOM_FRAG) : null;
    const compositeProg = COMPOSITE_FRAG ? link(VERT, COMPOSITE_FRAG) : null;
    const trailsProg = link(VERT, TRAILS_FRAG);
    const bloomProg = link(VERT, BLOOM_FRAG);
    const asciiProg = link(VERT, ASCII_FRAG);

    const uLocs = {
      fluid: cacheLocs(fluidProg, ['u_prev', 'u_resolution', 'u_time', 'u_mouse', 'u_mouseVel', 'u_intensity', 'u_scale', 'u_audio']),
      scene: cacheLocs(sceneProg, ['u_fluidTex', 'u_mediaTex', 'u_resolution', 'u_time', 'u_mouse', 'u_orbit', 'u_audio', 'u_scene', 'u_intensity', 'u_scale', 'u_mediaSize', 'u_hasMedia', 'u_waveWarp', 'u_kaleidoscope', 'u_twist', 'u_mirrorX', 'u_mirrorY', 'u_particles', 'u_pose']),
      custom: cacheLocs(customProg, ['iTime', 'iResolution', 'iMouse', 'u_audio', 'iFrame']),
      composite: cacheLocs(compositeProg, ['uBaseTex', 'uOverlayTex', 'uOpacity', 'uBlendMode']),
      trails: cacheLocs(trailsProg, ['u_curr', 'u_prev', 'u_trails', 'u_temporal']),
      bloom: cacheLocs(bloomProg, ['u_tex', 'u_dir', 'u_extract']),
      ascii: cacheLocs(asciiProg, ['u_sceneTex', 'u_bloomTex', 'u_fillAtlas', 'u_edgeAtlas', 'u_resolution', 'u_cell', 'u_time', 'u_edgeOn', 'u_edgeThreshold', 'u_dither', 'u_invert', 'u_ansiBg', 'u_colorMode', 'u_c0', 'u_c1', 'u_c2', 'u_c3', 'u_contrast', 'u_brightness', 'u_glow', 'u_bloom', 'u_rgbSplit', 'u_glitch', 'u_scanlines', 'u_vignette', 'u_splitOn', 'u_splitPos', 'uRenderStyle']),
    };

    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const bindQ = (posLoc) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); if (posLoc >= 0) { gl.enableVertexAttribArray(posLoc); gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0); } };

    const fillTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeFillAtlas64(CONFIG.ramp, CONFIG.fontStack));
    const edgeTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeEdgeAtlas(CONFIG.fontStack));
    const mediaTex = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeTextTex(CONFIG.kineticText));

    const activeLayers = resolveActiveLayers();
    const hasLayers = activeLayers.length > 0;
    const needsFluid = (!customProg && CONFIG.sceneIdx === 4) || activeLayers.some((layer) => layer.sceneIdx === 4);

    let sceneFbo = mkFbo(800, 600);
    let overlayFBO = hasLayers ? mkFbo(800, 600) : null;
    let compositeFBOs = hasLayers ? [mkFbo(800, 600), mkFbo(800, 600)] : null;
    let trailFbos = [mkFbo(800, 600), mkFbo(800, 600)];
    const bloomFbos = [mkFbo(256, 256), mkFbo(256, 256)];
    const fluidFbos = [mkFbo(512, 512), mkFbo(512, 512)];
    let ping = 0, tPing = 0, dpr = 1, simT = 0, frameIdx = 0, raf = 0, last = performance.now(), drag = false, lx = 0, ly = 0;
    let isVisible = true, scrollTarget = 0, scrollSmooth = 0, hoverTarget = 0, hoverSmooth = 0;
    const mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 }, orbit = { yaw: 0, pitch: 0, syaw: 0, spitch: 0 };

    const resize = () => {
      this._syncAttributes();
      const r = this.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(64, Math.floor((r.width || 640) * dpr));
      canvas.height = Math.max(64, Math.floor((r.height || 360) * dpr));
      const fw = Math.max(256, Math.min(1280, Math.floor(canvas.width * 0.75)));
      const fh = Math.max(256, Math.min(1280, Math.floor(canvas.height * 0.75)));
      delFbo(sceneFbo); delFbo(overlayFBO);
      if (compositeFBOs) compositeFBOs.forEach(delFbo);
      trailFbos.forEach(delFbo);
      sceneFbo = mkFbo(fw, fh);
      overlayFBO = hasLayers ? mkFbo(fw, fh) : null;
      compositeFBOs = hasLayers ? [mkFbo(fw, fh), mkFbo(fw, fh)] : null;
      trailFbos = [mkFbo(fw, fh), mkFbo(fw, fh)];
    };
    const ro = new ResizeObserver(resize); ro.observe(this); resize();

    const onDown = (e) => { drag = true; lx = e.clientX; ly = e.clientY; };
    const onUp = () => { drag = false; };
    const onMove = (e) => {
      if (!CONFIG.interactive) return;
      const r = canvas.getBoundingClientRect();
      mouse.x = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(r.width, 1)));
      mouse.y = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / Math.max(r.height, 1)));
      if (drag) { orbit.yaw += (e.clientX - lx) * 0.008; orbit.pitch = Math.max(-0.85, Math.min(0.85, orbit.pitch + (e.clientY - ly) * 0.006)); lx = e.clientX; ly = e.clientY; }
    };
    const onEnter = () => { if (this._hoverBoost) hoverTarget = 1; };
    const onLeave = () => { hoverTarget = 0; };
    const onScroll = () => {
      if (!this._scrollReactive) { scrollTarget = 0; return; }
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTarget = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    canvas.addEventListener('pointerdown', onDown);
    this.addEventListener('pointerenter', onEnter);
    this.addEventListener('pointerleave', onLeave);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointermove', onMove, { passive: true });

    let scrollBound = false;
    this._syncScroll = () => {
      if (this._scrollReactive && !scrollBound) {
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        scrollBound = true;
      } else if (!this._scrollReactive && scrollBound) {
        window.removeEventListener('scroll', onScroll);
        scrollTarget = 0;
        scrollBound = false;
      }
    };
    this._syncScroll();

    const renderScenePass = (targetFbo, sceneIdx, timeVal, scaleVal, intensityVal, scrollYaw, includeParticles) => {
      const sl = uLocs.scene;
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fb); gl.viewport(0, 0, targetFbo.w, targetFbo.h); gl.useProgram(sceneProg); bindQ(sl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fluidFbos[ping].tex); gl.uniform1i(sl.u_fluidTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mediaTex); gl.uniform1i(sl.u_mediaTex, 1);
      gl.uniform2f(sl.u_resolution, targetFbo.w, targetFbo.h); gl.uniform1f(sl.u_time, timeVal);
      gl.uniform2f(sl.u_mouse, mouse.sx, mouse.sy); gl.uniform2f(sl.u_orbit, orbit.syaw + scrollYaw, orbit.spitch);
      gl.uniform3f(sl.u_audio, 0, 0, 0); gl.uniform1i(sl.u_scene, sceneIdx);
      gl.uniform1f(sl.u_intensity, intensityVal); gl.uniform1f(sl.u_scale, scaleVal);
      gl.uniform2f(sl.u_mediaSize, 1024, 512); gl.uniform1f(sl.u_hasMedia, 0);
      gl.uniform1f(sl.u_waveWarp, CONFIG.waveWarp); gl.uniform1f(sl.u_kaleidoscope, CONFIG.kaleidoscope);
      gl.uniform1f(sl.u_twist, CONFIG.twist); gl.uniform1f(sl.u_mirrorX, CONFIG.mirrorX);
      gl.uniform1f(sl.u_mirrorY, CONFIG.mirrorY); gl.uniform1f(sl.u_particles, includeParticles ? CONFIG.particles : 0);
      gl.uniform4f(sl.u_pose, CONFIG.pose[0], CONFIG.pose[1], CONFIG.pose[2], CONFIG.pose[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const render = (now) => {
      raf = 0;
      if (!isVisible && this._autoPause) return;

      const dt = Math.min((now - last) * 0.001, 0.05); last = now;
      const damp = 1 - Math.exp(-dt * 6.5);
      hoverSmooth += ((this._hoverBoost ? hoverTarget : 0) - hoverSmooth) * damp;
      scrollSmooth += ((this._scrollReactive ? scrollTarget : 0) - scrollSmooth) * damp;

      const liveSpeed = this._speed * (1 + hoverSmooth * 0.35);
      const liveIntensity = this._intensity * (1 + hoverSmooth * 0.25);
      const liveGlow = this._glow + hoverSmooth * 0.28;
      const liveBloom = this._bloom + hoverSmooth * 0.22;

      simT += dt * liveSpeed;
      const effectiveTime = mapLoopTime(simT + scrollSmooth * 2.4);
      const scrollYaw = scrollSmooth * 1.25;

      const px = mouse.sx, py = mouse.sy;
      mouse.sx += ((CONFIG.interactive ? mouse.x : 0.5) - mouse.sx) * damp; mouse.sy += ((CONFIG.interactive ? mouse.y : 0.5) - mouse.sy) * damp;
      mouse.vx = mouse.sx - px; mouse.vy = mouse.sy - py;
      orbit.syaw += (orbit.yaw - orbit.syaw) * damp; orbit.spitch += (orbit.pitch - orbit.spitch) * damp;

      if (needsFluid) {
        const fl = uLocs.fluid;
        const rd = fluidFbos[ping], wr = fluidFbos[1 - ping];
        gl.bindFramebuffer(gl.FRAMEBUFFER, wr.fb); gl.viewport(0, 0, wr.w, wr.h); gl.useProgram(fluidProg); bindQ(fl.a_pos);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rd.tex);
        gl.uniform1i(fl.u_prev, 0); gl.uniform2f(fl.u_resolution, wr.w, wr.h);
        gl.uniform1f(fl.u_time, effectiveTime); gl.uniform2f(fl.u_mouse, mouse.sx, mouse.sy);
        gl.uniform2f(fl.u_mouseVel, mouse.vx, mouse.vy); gl.uniform1f(fl.u_intensity, liveIntensity);
        gl.uniform1f(fl.u_scale, CONFIG.scale); gl.uniform3f(fl.u_audio, 0, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); ping = 1 - ping;
      }

      if (customProg && uLocs.custom) {
        const cl = uLocs.custom;
        gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fb); gl.viewport(0, 0, sceneFbo.w, sceneFbo.h); gl.useProgram(customProg); bindQ(cl.a_pos);
        gl.uniform1f(cl.iTime, effectiveTime);
        gl.uniform2f(cl.iResolution, sceneFbo.w, sceneFbo.h);
        gl.uniform4f(cl.iMouse, mouse.sx * sceneFbo.w, mouse.sy * sceneFbo.h, mouse.x * sceneFbo.w, mouse.y * sceneFbo.h);
        gl.uniform3f(cl.u_audio, 0, 0, 0);
        gl.uniform1f(cl.iFrame, frameIdx);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        renderScenePass(sceneFbo, CONFIG.sceneIdx, effectiveTime, CONFIG.scale, liveIntensity, scrollYaw, true);
      }

      let currentSourceFBO = sceneFbo;
      if (hasLayers && overlayFBO && compositeFBOs && compositeProg && uLocs.composite) {
        const cmp = uLocs.composite;
        let cPing = 0;
        for (let i = 0; i < activeLayers.length; i++) {
          const layer = activeLayers[i];
          const targetComp = compositeFBOs[cPing];
          renderScenePass(overlayFBO, layer.sceneIdx, effectiveTime * layer.speed, layer.scale, liveIntensity, scrollYaw, false);
          gl.bindFramebuffer(gl.FRAMEBUFFER, targetComp.fb); gl.viewport(0, 0, targetComp.w, targetComp.h); gl.useProgram(compositeProg); bindQ(cmp.a_pos);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, currentSourceFBO.tex); gl.uniform1i(cmp.uBaseTex, 0);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, overlayFBO.tex); gl.uniform1i(cmp.uOverlayTex, 1);
          gl.uniform1f(cmp.uOpacity, layer.opacity);
          gl.uniform1i(cmp.uBlendMode, layer.blendModeIdx);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          currentSourceFBO = targetComp;
          cPing = 1 - cPing;
        }
      }
      const compositedTex = currentSourceFBO.tex;

      const tl = uLocs.trails;
      const tRead = trailFbos[tPing], tWrite = trailFbos[1 - tPing];
      gl.bindFramebuffer(gl.FRAMEBUFFER, tWrite.fb); gl.viewport(0, 0, tWrite.w, tWrite.h); gl.useProgram(trailsProg); bindQ(tl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, compositedTex); gl.uniform1i(tl.u_curr, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tRead.tex); gl.uniform1i(tl.u_prev, 1);
      gl.uniform1f(tl.u_trails, CONFIG.trails); gl.uniform1f(tl.u_temporal, CONFIG.temporalSmooth);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); tPing = 1 - tPing;
      const activeSceneTex = trailFbos[tPing].tex;

      const bl = uLocs.bloom;
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[0].fb); gl.viewport(0, 0, bloomFbos[0].w, bloomFbos[0].h); gl.useProgram(bloomProg); bindQ(bl.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeSceneTex); gl.uniform1i(bl.u_tex, 0);
      gl.uniform2f(bl.u_dir, 1.8 / bloomFbos[0].w, 0); gl.uniform1f(bl.u_extract, 1.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[1].fb); gl.viewport(0, 0, bloomFbos[1].w, bloomFbos[1].h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bloomFbos[0].tex);
      gl.uniform2f(bl.u_dir, 0, 1.8 / bloomFbos[1].h); gl.uniform1f(bl.u_extract, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const al = uLocs.ascii;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(asciiProg); bindQ(al.a_pos);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, activeSceneTex); gl.uniform1i(al.u_sceneTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloomFbos[1].tex); gl.uniform1i(al.u_bloomTex, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fillTex); gl.uniform1i(al.u_fillAtlas, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, edgeTex); gl.uniform1i(al.u_edgeAtlas, 3);
      gl.uniform2f(al.u_resolution, canvas.width, canvas.height); gl.uniform2f(al.u_cell, CONFIG.cellSize * dpr, CONFIG.cellSize * 1.48 * dpr);
      gl.uniform1f(al.u_time, effectiveTime); gl.uniform1f(al.u_edgeOn, CONFIG.edgeOn);
      gl.uniform1f(al.u_edgeThreshold, CONFIG.edgeThreshold); gl.uniform1f(al.u_dither, CONFIG.dither);
      gl.uniform1f(al.u_invert, CONFIG.invert); gl.uniform1f(al.u_ansiBg, CONFIG.ansiBg);
      gl.uniform1i(al.u_colorMode, CONFIG.colorMode);
      gl.uniform3f(al.u_c0, CONFIG.c0[0], CONFIG.c0[1], CONFIG.c0[2]);
      gl.uniform3f(al.u_c1, CONFIG.c1[0], CONFIG.c1[1], CONFIG.c1[2]);
      gl.uniform3f(al.u_c2, CONFIG.c2[0], CONFIG.c2[1], CONFIG.c2[2]);
      gl.uniform3f(al.u_c3, CONFIG.c3[0], CONFIG.c3[1], CONFIG.c3[2]);
      gl.uniform1f(al.u_contrast, CONFIG.contrast); gl.uniform1f(al.u_brightness, CONFIG.brightness);
      gl.uniform1f(al.u_glow, liveGlow); gl.uniform1f(al.u_bloom, liveBloom);
      gl.uniform1f(al.u_rgbSplit, CONFIG.rgbSplit); gl.uniform1f(al.u_glitch, CONFIG.glitch);
      gl.uniform1f(al.u_scanlines, CONFIG.scanlines); gl.uniform1f(al.u_vignette, CONFIG.vignette);
      gl.uniform1f(al.u_splitOn, 0); gl.uniform1f(al.u_splitPos, 0.5);
      if (al.uRenderStyle) gl.uniform1i(al.uRenderStyle, CONFIG.renderStyleIdx);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      frameIdx++;
      raf = requestAnimationFrame(render);
    };

    const startLoop = () => {
      if (!raf && (isVisible || !this._autoPause)) {
        last = performance.now();
        raf = requestAnimationFrame(render);
      }
    };
    const stopLoop = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    let io = null;
    this._syncObserver = () => {
      if (io) { io.disconnect(); io = null; }
      if (this._autoPause && 'IntersectionObserver' in window) {
        io = new IntersectionObserver((entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          if (visible === isVisible) return;
          isVisible = visible;
          if (isVisible) startLoop();
          else stopLoop();
        }, { threshold: 0.01 });
        io.observe(this);
      } else {
        isVisible = true;
        startLoop();
      }
    };
    this._syncObserver();
    startLoop();

    this._cleanup = () => {
      stopLoop();
      ro.disconnect();
      if (io) io.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      this.removeEventListener('pointerenter', onEnter);
      this.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointermove', onMove);
      if (scrollBound) window.removeEventListener('scroll', onScroll);

      [sceneFbo, overlayFBO, ...(compositeFBOs || []), ...trailFbos, ...bloomFbos, ...fluidFbos].forEach(delFbo);
      gl.deleteTexture(fillTex);
      gl.deleteTexture(edgeTex);
      gl.deleteTexture(mediaTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(fluidProg);
      gl.deleteProgram(sceneProg);
      if (customProg) gl.deleteProgram(customProg);
      if (compositeProg) gl.deleteProgram(compositeProg);
      gl.deleteProgram(trailsProg);
      gl.deleteProgram(bloomProg);
      gl.deleteProgram(asciiProg);
      this._syncObserver = null;
      this._syncScroll = null;
    };
  }

  disconnectedCallback() {
    if (this._cleanup) {
      this._cleanup();
      this._cleanup = null;
    }
  }
}

if (!customElements.get('glyph-embed')) {
  customElements.define('glyph-embed', GlyphEmbedElement);
}
</script>`;
}

export const generateEmbedSnippet = generateWebComponentEmbed;
