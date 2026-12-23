/**
 * @glyphart/player v6.0.0
 * Lightweight, zero-dependency WebGL1 ASCII / Halftone / Pixel / Atkinson / Braille runtime
 * and <glyph-player> Custom Element for GlyphArt Studio.
 */

import { NATURAL_SCENE_HELPERS } from './naturalScenes';
import {
  evaluateTextReveal,
  isRevealComplete,
  isTextRevealPresetId,
  normalizeTextRevealParams,
  type GlyphFrame,
  type TextRevealPresetId,
} from './textReveal/index';

export type GlyphSceneId =
  | 'humanoid_3d'
  | 'ribbons'
  | 'model_3d'
  | 'sdf_torus'
  | 'fluid_swirl'
  | 'curl_aurora'
  | 'topo_waves'
  | 'kinetic_text'
  | 'media_upload'
  | 'fire_embers'
  | 'water_caustics'
  | 'wind_flow';

/** Text reveal presets of the `kinetic_text` scene (same ids and pure code as the Studio, ADR-023). */
export type GlyphTextRevealId = TextRevealPresetId;

export type GlyphRenderStyle =
  | 'ascii'
  | 'halftone'
  | 'pixel'
  | 'atkinson'
  | 'braille_dots';

export interface GlyphPlayerOptions {
  scene: GlyphSceneId;
  renderStyle: GlyphRenderStyle;
  colors: [string, string, string, string];
  cellSize: number;
  speed: number;
  intensity: number;
  bloom: number;
  trails: number;
  rgbSplit: number;
  glitch: number;
  seamlessLoop: boolean;
  loopDuration: number;
  autoPause: boolean;
  scrollReactive: boolean;
  hoverBoost: boolean;
  kineticText?: string;
  /** Reveal animation of `kineticText` (`kinetic_text` scene only); `'none'` shows the static text. */
  kineticReveal?: GlyphTextRevealId | 'none';
  /** Seconds the reveal takes (0.2 .. 20). */
  kineticRevealDuration?: number;
  /** Integer seed of the reveal's random choices (0 .. 999999). */
  kineticRevealSeed?: number;
  /** Replay the reveal forever (with a short hold on the final text). */
  kineticRevealLoop?: boolean;
  ramp?: string;
  fontStack?: string;
  interactive?: boolean;
  scale?: number;
  edgeDetection?: boolean;
}

export interface GlyphPlayerVars {
  speed?: number;
  intensity?: number;
  bloom?: number;
  trails?: number;
  rgbSplit?: number;
  glitch?: number;
  cellSize?: number;
  scale?: number;
  loopDuration?: number;
  colors?: readonly [string, string, string, string] | string;
  c0?: string;
  c1?: string;
  c2?: string;
  c3?: string;
  text?: string;
  kineticText?: string;
  scene?: GlyphSceneId;
  renderStyle?: GlyphRenderStyle;
  seamlessLoop?: boolean;
  edgeDetection?: boolean;
  /** Text reveal of the `kinetic_text` scene (`'none'` = static text). Skipped under reduced motion. */
  kineticReveal?: GlyphTextRevealId | 'none';
  kineticRevealDuration?: number;
  kineticRevealSeed?: number;
  kineticRevealLoop?: boolean;
}

/** The `<glyph-player>` element as seen from TypeScript (what a React `ref` or `querySelector` gives you). */
export interface GlyphPlayerHTMLElement extends HTMLElement {
  setOptions(patch: Partial<GlyphPlayerOptions>): void;
  setVars(vars: GlyphPlayerVars): void;
  play(): void;
  pause(): void;
}

export interface GlyphPlayerHandle {
  setOptions(patch: Partial<GlyphPlayerOptions>): void;
  setVars(vars: GlyphPlayerVars): void;
  play(): void;
  pause(): void;
  destroy(): void;
}

const DEFAULT_RAMP =
  " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
const DEFAULT_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

export const DEFAULT_GLYPH_PLAYER_OPTIONS: Required<GlyphPlayerOptions> = {
  scene: 'humanoid_3d',
  renderStyle: 'ascii',
  colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
  cellSize: 8,
  speed: 1.0,
  intensity: 1.0,
  bloom: 0.55,
  trails: 0.25,
  rgbSplit: 0.12,
  glitch: 0.0,
  seamlessLoop: false,
  loopDuration: 6,
  autoPause: true,
  scrollReactive: true,
  hoverBoost: true,
  kineticText: 'GLYPHART',
  kineticReveal: 'none',
  kineticRevealDuration: 2,
  kineticRevealSeed: 1,
  kineticRevealLoop: false,
  ramp: DEFAULT_RAMP,
  fontStack: DEFAULT_FONT,
  interactive: true,
  scale: 1.0,
  edgeDetection: true,
};

const SCENE_INDEX: Record<GlyphSceneId, number> = {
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

const STYLE_INDEX: Record<GlyphRenderStyle, number> = {
  ascii: 0,
  halftone: 1,
  pixel: 2,
  atkinson: 3,
  braille_dots: 4,
};

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FLUID_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_prev;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_vel;
uniform float u_intensity;
uniform float u_scale;

void main() {
  float asp = u_res.x / max(u_res.y, 1.0);
  vec2 p = v_uv * vec2(asp, 1.0);
  float s = 3.2 * u_scale;
  vec2 curl = vec2(
    sin(p.y * s + u_time * 0.9) + 0.5 * cos(p.x * s * 1.3 - u_time * 0.6),
    cos(p.x * s - u_time * 0.8) + 0.5 * sin(p.y * s * 1.4 + u_time * 0.7)
  ) * 0.0042 * u_intensity;

  vec2 md = (v_uv - u_mouse) * vec2(asp, 1.0);
  float md2 = dot(md, md);
  curl += u_vel * exp(-md2 * 18.0) * 0.55;

  vec2 uv = clamp(v_uv - curl, vec2(0.002), vec2(0.998));
  vec2 px = 1.0 / max(u_res, vec2(1.0));
  vec3 c = texture2D(u_prev, uv).rgb * 0.64
    + (texture2D(u_prev, uv + vec2(px.x, 0.0)).rgb
    +  texture2D(u_prev, uv - vec2(px.x, 0.0)).rgb
    +  texture2D(u_prev, uv + vec2(0.0, px.y)).rgb
    +  texture2D(u_prev, uv - vec2(0.0, px.y)).rgb) * 0.09;
  c *= 0.976;

  vec2 e1 = vec2(0.5 + 0.30 * cos(u_time * 0.75), 0.5 + 0.24 * sin(u_time * 1.15));
  vec2 e2 = vec2(0.5 + 0.28 * sin(u_time * 0.62 + 2.1), 0.5 + 0.28 * cos(u_time * 0.92));
  vec2 d1 = (v_uv - e1) * vec2(asp, 1.0);
  vec2 d2 = (v_uv - e2) * vec2(asp, 1.0);
  float k = 38.0 / max(u_scale, 0.4);
  c += vec3(0.22, 0.72, 1.0) * exp(-dot(d1, d1) * k) * 0.16 * u_intensity;
  c += vec3(0.70, 0.28, 1.0) * exp(-dot(d2, d2) * k) * 0.16 * u_intensity;
  float sp = clamp(length(u_vel) * 28.0, 0.0, 1.5);
  c += mix(vec3(0.25, 0.80, 1.0), vec3(1.0), clamp(sp, 0.0, 1.0)) * exp(-md2 * 55.0) * (0.09 + sp * 0.35);
  gl_FragColor = vec4(clamp(c, 0.0, 1.4), 1.0);
}`;

const SCENE_SRC = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_orbit;
uniform int u_scene;
uniform float u_intensity;
uniform float u_scale;
uniform sampler2D u_fluidTex;
uniform sampler2D u_textTex;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot(0.45) * p * 2.04;
    a *= 0.5;
  }
  return v;
}

// Natural scenes (u_scene 9..11): the Studio's own GLSL (shared module), adapted through these aliases.
// hash / rot are the same maths as the Studio's hash21 / rot2; the player has no audio input.
#define u_resolution u_res
const vec3 u_audio = vec3(0.0);
float hash21(vec2 p) { return hash(p); }
mat2 rot2(float a) { return rot(a); }
${NATURAL_SCENE_HELPERS}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdCap(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdTorus(vec3 p, vec2 t) {
  return length(vec2(length(p.xz) - t.x, p.y)) - t.y;
}

float mapHumanoid(vec3 p, float t) {
  p.xz *= rot(u_orbit.x + t * 0.35);
  p.yz *= rot(u_orbit.y * 0.5);
  p.y -= sin(t * 1.4) * 0.07;
  float head = length(p - vec3(0.0, 0.88, 0.0)) - 0.24;
  float neck = sdCap(p, vec3(0.0, 0.58, 0.0), vec3(0.0, 0.72, 0.0), 0.09);
  float torso = sdCap(p, vec3(0.0, -0.10, 0.0), vec3(0.0, 0.52, 0.0), 0.24);
  float chest = length((p - vec3(0.0, 0.36, 0.03)) * vec3(0.75, 1.15, 1.2)) - 0.26;
  float armL = sdCap(p, vec3(-0.34, 0.44, 0.0), vec3(-0.62, 0.06 + sin(t * 1.6) * 0.14, 0.12), 0.095);
  float armR = sdCap(p, vec3( 0.34, 0.44, 0.0), vec3( 0.62, 0.06 - sin(t * 1.6) * 0.14, -0.10), 0.095);
  float legL = sdCap(p, vec3(-0.15, -0.15, 0.0), vec3(-0.20, -0.92, 0.04), 0.11);
  float legR = sdCap(p, vec3( 0.15, -0.15, 0.0), vec3( 0.20, -0.92, -0.04), 0.11);
  float body = smin(head, neck, 0.08);
  body = smin(body, smin(torso, chest, 0.14), 0.10);
  body = smin(body, min(armL, armR), 0.10);
  body = smin(body, min(legL, legR), 0.10);
  vec3 rp = p - vec3(0.0, 0.32, 0.0);
  rp.xy *= rot(0.45 + t * 0.5);
  rp.xz *= rot(t * 0.75);
  float halo = sdTorus(rp, vec2(0.86, 0.032));
  return min(body, halo);
}

float mapTorus(vec3 p, float t) {
  p.xz *= rot(u_orbit.x + t * 0.5);
  p.xy *= rot(u_orbit.y + t * 0.32);
  float q = sdTorus(p, vec2(0.68, 0.22));
  vec3 p2 = p;
  p2.yz *= rot(1.57 + t * 0.45);
  float r2 = sdTorus(p2, vec2(0.68, 0.14));
  vec3 orb = vec3(cos(t * 1.4) * 0.78, sin(t * 1.1) * 0.45, sin(t * 1.4) * 0.65);
  return smin(min(q, r2), length(p - orb) - 0.22, 0.22);
}

vec3 march(vec2 uv, float t, bool isTorus) {
  vec3 ro = vec3(0.0, 0.05, 3.1 / max(u_scale, 0.4));
  vec3 rd = normalize(vec3(uv, -1.65));
  float d = 0.0, hit = 0.0;
  for (int i = 0; i < 44; i++) {
    vec3 p = ro + rd * d;
    float s = isTorus ? mapTorus(p, t) : mapHumanoid(p, t);
    if (s < 0.004) { hit = 1.0; break; }
    if (d > 7.5) break;
    d += s * 0.9;
  }
  if (hit < 0.5) {
    float bg = exp(-length(uv) * 2.1) * 0.16;
    return vec3(bg * 0.45, bg * 0.72, bg * 1.15);
  }
  vec3 p = ro + rd * d;
  vec2 e = vec2(0.004, 0.0);
  vec3 n = normalize(vec3(
    (isTorus ? mapTorus(p + e.xyy, t) : mapHumanoid(p + e.xyy, t)) - (isTorus ? mapTorus(p - e.xyy, t) : mapHumanoid(p - e.xyy, t)),
    (isTorus ? mapTorus(p + e.yxy, t) : mapHumanoid(p + e.yxy, t)) - (isTorus ? mapTorus(p - e.yxy, t) : mapHumanoid(p - e.yxy, t)),
    (isTorus ? mapTorus(p + e.yyx, t) : mapHumanoid(p + e.yyx, t)) - (isTorus ? mapTorus(p - e.yyx, t) : mapHumanoid(p - e.yyx, t))
  ));
  vec3 l1 = normalize(vec3(0.7, 0.9, 1.0));
  vec3 l2 = normalize(vec3(-0.8, -0.3, 0.5));
  float diff = max(dot(n, l1), 0.0);
  float fill = max(dot(n, l2), 0.0) * 0.45;
  float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.4);
  float spec = pow(max(dot(reflect(-l1, n), -rd), 0.0), 18.0);
  vec3 col = vec3(0.14, 0.45, 0.95) * (0.16 + diff * 0.85)
           + vec3(0.66, 0.30, 1.0) * (fill + rim * 0.9)
           + vec3(1.0) * spec * 0.75;
  return col * u_intensity;
}

void main() {
  float asp = u_res.x / max(u_res.y, 1.0);
  vec2 uv = (v_uv - 0.5) * vec2(asp, 1.0) * 2.0;
  float t = u_time;
  vec3 col = vec3(0.0);

  if (u_scene == 0) {
    col = march(uv, t, false);
  } else if (u_scene == 3) {
    col = march(uv, t, true);
  } else if (u_scene == 4) {
    col = texture2D(u_fluidTex, v_uv).rgb * (1.15 * u_intensity);
  } else if (u_scene == 5) {
    vec2 p = uv * (1.35 * u_scale) + (u_mouse - 0.5) * 0.5;
    vec2 q = vec2(fbm(p + vec2(0.0, t * 0.25)), fbm(p + vec2(4.2, -t * 0.2)));
    float f = fbm(p + 2.4 * q + vec2(t * 0.18, -t * 0.14));
    float band = smoothstep(0.18, 0.88, f);
    col = mix(vec3(0.08, 0.22, 0.72), vec3(0.22, 0.78, 1.0), band);
    col = mix(col, vec3(0.75, 0.35, 1.0), smoothstep(0.45, 0.95, q.x));
    col += vec3(1.0) * pow(max(band, 0.0), 4.0) * 0.65;
    col *= u_intensity;
  } else if (u_scene == 6) {
    vec2 p = uv * (1.8 * u_scale);
    p *= rot(u_orbit.x * 0.35);
    float h = fbm(p + vec2(t * 0.22, t * 0.14)) * 1.4 + 0.35 * sin(p.x * 2.4 - t);
    float lines = abs(fract(h * 7.5) - 0.5);
    float ridge = smoothstep(0.14, 0.02, lines);
    float shade = smoothstep(0.15, 1.25, h);
    col = mix(vec3(0.06, 0.16, 0.45), vec3(0.25, 0.78, 1.0), shade) * 0.45
        + vec3(0.92, 0.96, 1.0) * ridge * (0.75 + 0.5 * shade);
    col *= u_intensity;
  } else if (u_scene == 7) {
    vec2 tuv = v_uv;
    tuv.y += sin(tuv.x * 9.0 - t * 2.6) * 0.032 * u_intensity;
    tuv.x += cos(tuv.y * 7.0 + t * 2.1) * 0.015;
    float txt = texture2D(u_textTex, clamp(vec2(tuv.x, 1.0 - tuv.y), 0.0, 1.0)).r;
    float wave = 0.5 + 0.5 * sin(uv.x * 4.0 - t * 2.2 + uv.y * 2.0);
    vec3 bg = vec3(0.06, 0.18, 0.45) * (0.25 + 0.35 * wave) * exp(-length(uv) * 0.8);
    vec3 fg = mix(vec3(0.25, 0.80, 1.0), vec3(0.85, 0.45, 1.0), wave) + vec3(0.45);
    col = bg + fg * txt * (1.15 * u_intensity);
  } else if (u_scene >= 9) {
    // Natural scenes: same UV space and 0..1 clamp as the Studio scene pass
    col = u_scene == 9 ? renderFireEmbers(v_uv, t) : (u_scene == 10 ? renderWaterCaustics(v_uv, t) : renderWindFlow(v_uv, t));
    col = min(col, vec3(1.0));
  } else {
    // Scene 1: Liquid Ribbons 3D
    vec2 p = uv * u_scale;
    p *= rot(u_orbit.x * 0.35);
    float acc = 0.0;
    vec3 c = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float y = sin(p.x * (1.7 + fi * 0.35) + t * (1.1 + fi * 0.22) + fi * 1.4) * 0.48
              + cos(p.x * 0.85 - t * 0.7 + fi) * 0.16;
      float d = abs(p.y - y);
      float ribbon = exp(-d * (6.5 + fi * 1.4));
      float core = exp(-d * 24.0);
      vec3 tint = mix(vec3(0.18, 0.65, 1.0), vec3(0.72, 0.32, 1.0), fi / 3.0);
      c += tint * ribbon * 0.65 + vec3(1.0) * core * 0.42;
      acc += ribbon;
    }
    col = c * (0.72 + 0.25 * clamp(acc, 0.0, 1.5)) * u_intensity;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.6), 1.0);
}`;

const TRAILS_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_curr;
uniform sampler2D u_prev;
uniform float u_trails;
void main() {
  vec3 curr = texture2D(u_curr, v_uv).rgb;
  vec3 prev = texture2D(u_prev, v_uv).rgb * clamp(u_trails, 0.0, 0.92);
  gl_FragColor = vec4(max(curr, prev), 1.0);
}`;

const BLOOM_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_dir;
uniform float u_extract;
void main() {
  vec3 acc = vec3(0.0);
  float w[5];
  w[0] = 0.227027; w[1] = 0.1945946; w[2] = 0.1216216; w[3] = 0.054054; w[4] = 0.016216;
  for (int i = -4; i <= 4; i++) {
    vec3 s = texture2D(u_tex, clamp(v_uv + u_dir * float(i), 0.001, 0.999)).rgb;
    if (u_extract > 0.5) {
      float lum = dot(s, vec3(0.299, 0.587, 0.114));
      s *= smoothstep(0.28, 0.85, lum);
    }
    int idx = i < 0 ? -i : i;
    float wt = idx == 0 ? w[0] : (idx == 1 ? w[1] : (idx == 2 ? w[2] : (idx == 3 ? w[3] : w[4])));
    acc += s * wt;
  }
  gl_FragColor = vec4(acc, 1.0);
}`;

const POST_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_sceneTex;
uniform sampler2D u_bloomTex;
uniform sampler2D u_fillAtlas;
uniform sampler2D u_edgeAtlas;
uniform vec2 u_res;
uniform vec2 u_cell;
uniform float u_time;
uniform int u_style;
uniform float u_edgeOn;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform float u_bloom;
uniform float u_rgbSplit;
uniform float u_glitch;

float getLum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float hash12(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float bayer4(vec2 p) {
  vec2 m = mod(floor(p), 4.0);
  float i = m.y * 4.0 + m.x;
  float v = 0.0;
  if (i < 1.0) v = 0.0; else if (i < 2.0) v = 8.0; else if (i < 3.0) v = 2.0; else if (i < 4.0) v = 10.0;
  else if (i < 5.0) v = 12.0; else if (i < 6.0) v = 4.0; else if (i < 7.0) v = 14.0; else if (i < 8.0) v = 6.0;
  else if (i < 9.0) v = 3.0; else if (i < 10.0) v = 11.0; else if (i < 11.0) v = 1.0; else if (i < 12.0) v = 9.0;
  else if (i < 13.0) v = 15.0; else if (i < 14.0) v = 7.0; else if (i < 15.0) v = 13.0; else v = 5.0;
  return (v + 0.5) / 16.0;
}

vec3 mapPalette(float lum) {
  float t = clamp(lum, 0.0, 1.0);
  if (t < 0.333) return mix(u_c0, u_c1, t * 3.0);
  if (t < 0.666) return mix(u_c1, u_c2, (t - 0.333) * 3.0);
  return mix(u_c2, u_c3, (t - 0.666) * 3.0);
}

void main() {
  vec2 px = v_uv * u_res;
  vec2 cellIdx = floor(px / u_cell);
  vec2 localUV = fract(px / u_cell);
  vec2 centerUV = (cellIdx + 0.5) * u_cell / u_res;

  vec2 gOff = vec2(0.0);
  float glitchChar = 0.0;
  if (u_glitch > 0.01) {
    float rowNoise = hash12(vec2(cellIdx.y, floor(u_time * 12.0)));
    if (rowNoise > 1.0 - u_glitch * 0.42) {
      gOff.x = (hash12(vec2(cellIdx.y * 1.7, floor(u_time * 18.0))) - 0.5) * 0.14 * u_glitch;
      glitchChar = floor(hash12(cellIdx + floor(u_time * 15.0)) * 22.0 * u_glitch);
    }
  }

  vec2 sUV = clamp(centerUV + gOff, 0.001, 0.999);
  float splitAmt = u_rgbSplit * 0.012;
  vec3 rgb;
  if (splitAmt > 0.0005) {
    rgb.r = texture2D(u_sceneTex, clamp(sUV + vec2(splitAmt, 0.0), 0.001, 0.999)).r;
    rgb.g = texture2D(u_sceneTex, sUV).g;
    rgb.b = texture2D(u_sceneTex, clamp(sUV - vec2(splitAmt, 0.0), 0.001, 0.999)).b;
  } else {
    rgb = texture2D(u_sceneTex, sUV).rgb;
  }

  float lum = clamp(getLum(rgb) * 1.12, 0.0, 1.0);
  vec3 palCol = mapPalette(lum);
  float glyphMask = 0.0;

  if (u_style == 1) {
    // Halftone Dots
    float asp = u_cell.x / max(u_cell.y, 1.0);
    float d = length((localUV - 0.5) * vec2(asp, 1.0));
    float rad = sqrt(lum) * 0.48 * min(asp, 1.0);
    float aa = 1.15 / max(min(u_cell.x, u_cell.y), 2.0);
    glyphMask = smoothstep(rad + aa, rad - aa, d);
  } else if (u_style == 2) {
    // Pixel Mosaic
    vec2 edge = abs(localUV - 0.5);
    float bevel = smoothstep(0.49, 0.41, max(edge.x, edge.y));
    glyphMask = bevel * (0.22 + 0.78 * lum);
  } else if (u_style == 3) {
    // Atkinson Dither
    float thresh = bayer4(cellIdx) * 0.85 + 0.08;
    float lit = step(thresh, lum);
    vec2 edge = abs(localUV - 0.5);
    glyphMask = lit * smoothstep(0.49, 0.42, max(edge.x, edge.y));
  } else if (u_style == 4) {
    // Braille 2x4 Matrix
    vec2 subGrid = vec2(2.0, 4.0);
    vec2 subIdx = floor(localUV * subGrid);
    vec2 subUV = fract(localUV * subGrid);
    vec2 subSampleUV = clamp((cellIdx * u_cell + (subIdx + 0.5) * (u_cell / subGrid)) / u_res + gOff, 0.001, 0.999);
    float subLum = clamp(getLum(texture2D(u_sceneTex, subSampleUV).rgb) * 1.15, 0.0, 1.0);
    float dotDist = length(subUV - 0.5);
    float dotCircle = smoothstep(0.38, 0.24, dotDist);
    float subThresh = 0.16 + 0.10 * fract(sin(dot(subIdx, vec2(12.9, 78.2))) * 437.5);
    glyphMask = dotCircle * smoothstep(subThresh - 0.04, subThresh + 0.04, subLum);
    palCol = mapPalette(subLum);
  } else {
    // Style 0: ASCII HD 64 + Sobel Edge
    bool usedEdge = false;
    if (u_edgeOn > 0.5) {
      vec2 stepUV = u_cell / u_res;
      float tl = getLum(texture2D(u_sceneTex, clamp(sUV + vec2(-stepUV.x,  stepUV.y), 0.0, 1.0)).rgb);
      float t  = getLum(texture2D(u_sceneTex, clamp(sUV + vec2(      0.0,  stepUV.y), 0.0, 1.0)).rgb);
      float tr = getLum(texture2D(u_sceneTex, clamp(sUV + vec2( stepUV.x,  stepUV.y), 0.0, 1.0)).rgb);
      float l  = getLum(texture2D(u_sceneTex, clamp(sUV + vec2(-stepUV.x,       0.0), 0.0, 1.0)).rgb);
      float r  = getLum(texture2D(u_sceneTex, clamp(sUV + vec2( stepUV.x,       0.0), 0.0, 1.0)).rgb);
      float bl = getLum(texture2D(u_sceneTex, clamp(sUV + vec2(-stepUV.x, -stepUV.y), 0.0, 1.0)).rgb);
      float b  = getLum(texture2D(u_sceneTex, clamp(sUV + vec2(      0.0, -stepUV.y), 0.0, 1.0)).rgb);
      float br = getLum(texture2D(u_sceneTex, clamp(sUV + vec2( stepUV.x, -stepUV.y), 0.0, 1.0)).rgb);
      float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
      float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
      if (length(vec2(gx, gy)) > 0.34) {
        usedEdge = true;
        float ang = abs(atan(gy, gx));
        float eIdx = (ang < 0.39 || ang > 2.75) ? 0.0 : (ang > 1.18 && ang < 1.96) ? 1.0 : ((gx * gy) > 0.0 ? 2.0 : 3.0);
        glyphMask = texture2D(u_edgeAtlas, vec2((eIdx + localUV.x) / 4.0, 1.0 - localUV.y)).r;
      }
    }
    if (!usedEdge) {
      float idx = mod(floor(lum * 63.999) + glitchChar, 64.0);
      vec2 aUV = vec2((mod(idx, 8.0) + localUV.x) / 8.0, (floor(idx / 8.0) + (1.0 - localUV.y)) / 8.0);
      glyphMask = texture2D(u_fillAtlas, aUV).r;
    }
  }

  vec3 bloomSample = texture2D(u_bloomTex, v_uv).rgb;
  vec3 bloomTint = mapPalette(clamp(getLum(bloomSample) * 1.4, 0.0, 1.0)) * getLum(bloomSample) * u_bloom * 1.15;
  vec3 glowBg = palCol * lum * 0.14;
  vec3 outCol = clamp(glowBg + bloomTint + palCol * glyphMask * (0.45 + 0.85 * lum), 0.0, 1.0);

  vec2 vd = v_uv - 0.5;
  outCol *= clamp(1.0 - dot(vd, vd) * 0.42, 0.2, 1.0);
  gl_FragColor = vec4(outCol, 1.0);
}`;

interface Fbo {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [1, 1, 1];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function normalizeRamp64(ramp: string): string {
  const chars = Array.from(ramp && ramp.length > 0 ? ramp : DEFAULT_RAMP);
  if (chars.length === 64) return chars.join('');
  const out: string[] = [];
  for (let i = 0; i < 64; i++) {
    const idx = Math.min(chars.length - 1, Math.floor((i / 63) * (chars.length - 1)));
    out.push(chars[idx] ?? ' ');
  }
  return out.join('');
}

function createFillAtlas(ramp: string, fontStack: string): HTMLCanvasElement {
  const chars = Array.from(normalizeRamp64(ramp));
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 80px ${fontStack}`;
  for (let i = 0; i < 64; i++) {
    ctx.fillText(chars[i] ?? ' ', (i % 8) * 64 + 32, Math.floor(i / 8) * 128 + 69);
  }
  return c;
}

function createEdgeAtlas(fontStack: string): HTMLCanvasElement {
  const chars = ['|', '-', '/', '\\'];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 84px ${fontStack}`;
  for (let i = 0; i < 4; i++) {
    ctx.fillText(chars[i], i * 64 + 32, 69);
  }
  return c;
}

function createTextCanvas(text: string): HTMLCanvasElement {
  const safe = text.trim() || 'GLYPHART';
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = Math.max(72, Math.min(220, Math.floor(860 / Math.max(safe.length * 0.62, 1))));
  ctx.font = `900 ${size}px -apple-system, BlinkMacSystemFont, Inter, sans-serif`;
  ctx.fillText(safe, 512, 266);
  return c;
}

/**
 * Same white-on-black layout as `createTextCanvas`, glyph by glyph, so a reveal can hide, swap, offset and
 * scale each glyph. Offsets are in em (font size) units; `slot` places the `blink_cursor` cursor.
 */
function createRevealCanvas(text: string, frames: readonly GlyphFrame[]): HTMLCanvasElement {
  const label = text.trim() || 'GLYPHART';
  const glyphs = Array.from(label);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = Math.max(72, Math.min(220, Math.floor(860 / Math.max(label.length * 0.62, 1))));
  ctx.font = `900 ${size}px -apple-system, BlinkMacSystemFont, Inter, sans-serif`;
  // Slot centres from the advance of each prefix of the final label (kerning-aware, the text stays centred).
  const left = 512 - ctx.measureText(label).width / 2;
  const centres = glyphs.map((g, i) => left + ctx.measureText(glyphs.slice(0, i).join('')).width + ctx.measureText(g).width / 2);
  frames.forEach((f, i) => {
    if (f.alpha <= 0 || f.char.trim() === '') return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, f.alpha));
    ctx.translate((centres[f.slot ?? i] ?? centres[centres.length - 1] ?? 512) + f.dx * size, 266 + f.dy * size);
    ctx.scale(f.scale, f.scale);
    ctx.fillText(f.char, 0, 0);
    ctx.restore();
  });
  return c;
}

function mergeOptions(
  base: Required<GlyphPlayerOptions>,
  patch?: Partial<GlyphPlayerOptions>
): Required<GlyphPlayerOptions> {
  if (!patch) return { ...base, colors: [...base.colors] as [string, string, string, string] };
  const nextColors: [string, string, string, string] =
    Array.isArray(patch.colors) && patch.colors.length === 4
      ? [patch.colors[0], patch.colors[1], patch.colors[2], patch.colors[3]]
      : ([...base.colors] as [string, string, string, string]);
  const rawScale = Number(patch.scale ?? base.scale);
  return {
    ...base,
    ...patch,
    colors: nextColors,
    cellSize: Math.max(3, Math.min(32, Number(patch.cellSize ?? base.cellSize) || base.cellSize)),
    speed: Math.max(0, Math.min(5, Number(patch.speed ?? base.speed))),
    intensity: Math.max(0.1, Math.min(3, Number(patch.intensity ?? base.intensity))),
    bloom: Math.max(0, Math.min(1.5, Number(patch.bloom ?? base.bloom))),
    trails: Math.max(0, Math.min(0.92, Number(patch.trails ?? base.trails))),
    rgbSplit: Math.max(0, Math.min(1, Number(patch.rgbSplit ?? base.rgbSplit))),
    glitch: Math.max(0, Math.min(1, Number(patch.glitch ?? base.glitch))),
    loopDuration: Math.max(2, Number(patch.loopDuration ?? base.loopDuration) || 6),
    scale: Math.max(0.25, Math.min(4, Number.isFinite(rawScale) ? rawScale : base.scale)),
    kineticReveal: isTextRevealPresetId(patch.kineticReveal ?? base.kineticReveal)
      ? (patch.kineticReveal ?? base.kineticReveal)
      : 'none',
    kineticRevealDuration: normalizeTextRevealParams({ duration: patch.kineticRevealDuration ?? base.kineticRevealDuration }).duration,
    kineticRevealSeed: normalizeTextRevealParams({ seed: patch.kineticRevealSeed ?? base.kineticRevealSeed }).seed,
    kineticRevealLoop: (patch.kineticRevealLoop ?? base.kineticRevealLoop) === true,
  };
}

/**
 * Mounts a self-contained WebGL1 GlyphArt Studio player onto an HTMLCanvasElement.
 */
export function mountGlyphPlayer(
  canvas: HTMLCanvasElement,
  initialOptions?: Partial<GlyphPlayerOptions>
): GlyphPlayerHandle {
  let opts = mergeOptions(DEFAULT_GLYPH_PLAYER_OPTIONS, initialOptions);
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) {
    return {
      setOptions(patch) {
        opts = mergeOptions(opts, patch);
      },
      setVars(vars) {
        const patch = varsToOptionsPatch(vars, opts.colors);
        if (Object.keys(patch).length > 0) opts = mergeOptions(opts, patch);
      },
      play() {},
      pause() {},
      destroy() {},
    };
  }

  let destroyed = false;
  let playing = true;
  let isVisible = true;
  /** Tab hidden (`document.hidden`): with `autoPause` the loop stops even if the canvas is in view. */
  let tabHidden = false;
  const shouldPause = (): boolean => opts.autoPause && (!isVisible || tabHidden);
  let rafId = 0;
  let lastTime = performance.now();
  let simTime = 0;
  let dpr = 1;
  let fluidPing = 0;
  let trailPing = 0;

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let scrollTarget = 0;
  let scrollSmooth = 0;
  let hoverTarget = 0;
  let hoverSmooth = 0;

  const mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 };
  const orbit = { yaw: 0, pitch: 0, syaw: 0, spitch: 0 };

  let paletteRgb: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]] = [
    hexToRgb(opts.colors[0]),
    hexToRgb(opts.colors[1]),
    hexToRgb(opts.colors[2]),
    hexToRgb(opts.colors[3]),
  ];

  const compile = (type: number, src: string): WebGLShader => {
    const sh = gl.createShader(type);
    if (!sh) throw new Error('Failed to create WebGL shader');
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };

  const link = (vs: string, fs: string): WebGLProgram => {
    const vsh = compile(gl.VERTEX_SHADER, vs);
    const fsh = compile(gl.FRAGMENT_SHADER, fs);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Failed to create WebGL program');
    gl.attachShader(prog, vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    gl.deleteShader(vsh);
    gl.deleteShader(fsh);
    return prog;
  };

  const createTex = (): WebGLTexture => {
    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  };

  const createFbo = (w: number, h: number): Fbo => {
    const tex = createTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    if (!fb) throw new Error('Failed to create WebGL framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  };

  const deleteFbo = (fbo: Fbo | null): void => {
    if (!fbo) return;
    gl.deleteFramebuffer(fbo.fb);
    gl.deleteTexture(fbo.tex);
  };

  const fluidProg = link(VERT_SRC, FLUID_SRC);
  const sceneProg = link(VERT_SRC, SCENE_SRC);
  const trailsProg = link(VERT_SRC, TRAILS_SRC);
  const bloomProg = link(VERT_SRC, BLOOM_SRC);
  const postProg = link(VERT_SRC, POST_SRC);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const bindQuad = (prog: WebGLProgram): void => {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
  };

  const fillTex = createTex();
  const edgeTex = createTex();
  const textTex = createTex();

  const uploadAtlases = (): void => {
    gl.bindTexture(gl.TEXTURE_2D, fillTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createFillAtlas(opts.ramp, opts.fontStack));
    gl.bindTexture(gl.TEXTURE_2D, edgeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createEdgeAtlas(opts.fontStack));
  };

  const uploadText = (): void => {
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createTextCanvas(opts.kineticText));
  };

  uploadAtlases();
  uploadText();

  // Text reveal (ADR-023): the pure presets give glyph frames for the reveal clock; the texture is re-uploaded
  // per frame only while a reveal is running, and the static text comes back once it has settled.
  let revealClock = 0;
  let revealShown = false;
  const revealParams = () => ({ duration: opts.kineticRevealDuration, seed: opts.kineticRevealSeed, loop: opts.kineticRevealLoop });
  const stepReveal = (dt: number): void => {
    const preset = opts.kineticReveal;
    const active = opts.scene === 'kinetic_text' && isTextRevealPresetId(preset);
    if (active) revealClock += dt;
    if (active && !isRevealComplete(revealClock, revealParams())) {
      const frames = evaluateTextReveal(preset, (opts.kineticText ?? '').trim() || 'GLYPHART', revealClock, revealParams());
      gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createRevealCanvas(opts.kineticText ?? '', frames));
      revealShown = true;
    } else if (revealShown) {
      revealShown = false;
      uploadText();
    }
  };
  /** The reveal restarts when its inputs change. */
  const restartReveal = (prev: Required<GlyphPlayerOptions>): void => {
    if (
      opts.kineticReveal !== prev.kineticReveal ||
      opts.kineticRevealDuration !== prev.kineticRevealDuration ||
      opts.kineticRevealSeed !== prev.kineticRevealSeed ||
      opts.kineticRevealLoop !== prev.kineticRevealLoop ||
      opts.kineticText !== prev.kineticText ||
      opts.scene !== prev.scene
    ) {
      revealClock = 0;
      stepReveal(0);
    }
  };

  let sceneFbo = createFbo(640, 480);
  let trailFbos: [Fbo, Fbo] = [createFbo(640, 480), createFbo(640, 480)];
  const bloomFbos: [Fbo, Fbo] = [createFbo(256, 256), createFbo(256, 256)];
  const fluidFbos: [Fbo, Fbo] = [createFbo(384, 384), createFbo(384, 384)];

  const resize = (): void => {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = rect.width || canvas.clientWidth || 640;
    const cssH = rect.height || canvas.clientHeight || 360;
    const nextW = Math.max(64, Math.floor(cssW * dpr));
    const nextH = Math.max(64, Math.floor(cssH * dpr));
    if (canvas.width === nextW && canvas.height === nextH) return;

    canvas.width = nextW;
    canvas.height = nextH;
    const fw = Math.max(256, Math.min(1024, Math.floor(nextW * 0.75)));
    const fh = Math.max(256, Math.min(1024, Math.floor(nextH * 0.75)));
    deleteFbo(sceneFbo);
    deleteFbo(trailFbos[0]);
    deleteFbo(trailFbos[1]);
    sceneFbo = createFbo(fw, fh);
    trailFbos = [createFbo(fw, fh), createFbo(fw, fh)];
  };

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);
  resize();

  const onPointerDown = (e: PointerEvent): void => {
    if (!opts.interactive) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerUp = (): void => {
    dragging = false;
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (!opts.interactive) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(rect.width, 1)));
    mouse.y = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / Math.max(rect.height, 1)));
    if (dragging) {
      orbit.yaw += (e.clientX - lastX) * 0.008;
      orbit.pitch = Math.max(-0.85, Math.min(0.85, orbit.pitch + (e.clientY - lastY) * 0.006));
      lastX = e.clientX;
      lastY = e.clientY;
    }
  };
  const onPointerEnter = (): void => {
    if (opts.hoverBoost) hoverTarget = 1;
  };
  const onPointerLeave = (): void => {
    hoverTarget = 0;
  };
  const onScroll = (): void => {
    if (!opts.scrollReactive) {
      scrollTarget = 0;
      return;
    }
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollTarget = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  const mapLoopTime = (raw: number): number => {
    if (!opts.seamlessLoop) return raw;
    const period = Math.max(2, opts.loopDuration);
    const phase = ((raw % period) + period) % period;
    return period * 0.5 * (1 - Math.cos((2 * Math.PI * phase) / period));
  };

  const renderFrame = (now: number): void => {
    rafId = 0;
    if (destroyed || !playing || shouldPause()) return;

    const dt = Math.min((now - lastTime) * 0.001, 0.05);
    lastTime = now;
    stepReveal(dt);
    const damp = 1 - Math.exp(-dt * 6.5);

    hoverSmooth += ((opts.hoverBoost ? hoverTarget : 0) - hoverSmooth) * damp;
    scrollSmooth += ((opts.scrollReactive ? scrollTarget : 0) - scrollSmooth) * damp;

    const liveSpeed = opts.speed * (1 + hoverSmooth * 0.35);
    const liveIntensity = opts.intensity * (1 + hoverSmooth * 0.25);
    const liveBloom = opts.bloom + hoverSmooth * 0.22;

    simTime += dt * liveSpeed;
    const effectiveTime = mapLoopTime(simTime + scrollSmooth * 2.4);
    const scrollYaw = scrollSmooth * 1.25;

    const px = mouse.sx;
    const py = mouse.sy;
    mouse.sx += ((opts.interactive ? mouse.x : 0.5) - mouse.sx) * damp;
    mouse.sy += ((opts.interactive ? mouse.y : 0.5) - mouse.sy) * damp;
    mouse.vx = mouse.sx - px;
    mouse.vy = mouse.sy - py;
    orbit.syaw += (orbit.yaw - orbit.syaw) * damp;
    orbit.spitch += (orbit.pitch - orbit.spitch) * damp;

    const sceneIdx = SCENE_INDEX[opts.scene] ?? 0;

    // 1. Optional ping-pong fluid simulation
    if (sceneIdx === 4) {
      const rd = fluidFbos[fluidPing];
      const wr = fluidFbos[1 - fluidPing];
      gl.bindFramebuffer(gl.FRAMEBUFFER, wr.fb);
      gl.viewport(0, 0, wr.w, wr.h);
      gl.useProgram(fluidProg);
      bindQuad(fluidProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, rd.tex);
      gl.uniform1i(gl.getUniformLocation(fluidProg, 'u_prev'), 0);
      gl.uniform2f(gl.getUniformLocation(fluidProg, 'u_res'), wr.w, wr.h);
      gl.uniform1f(gl.getUniformLocation(fluidProg, 'u_time'), effectiveTime);
      gl.uniform2f(gl.getUniformLocation(fluidProg, 'u_mouse'), mouse.sx, mouse.sy);
      gl.uniform2f(gl.getUniformLocation(fluidProg, 'u_vel'), mouse.vx, mouse.vy);
      gl.uniform1f(gl.getUniformLocation(fluidProg, 'u_intensity'), liveIntensity);
      gl.uniform1f(gl.getUniformLocation(fluidProg, 'u_scale'), opts.scale);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      fluidPing = 1 - fluidPing;
    }

    // 2. Scene pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fb);
    gl.viewport(0, 0, sceneFbo.w, sceneFbo.h);
    gl.useProgram(sceneProg);
    bindQuad(sceneProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fluidFbos[fluidPing].tex);
    gl.uniform1i(gl.getUniformLocation(sceneProg, 'u_fluidTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.uniform1i(gl.getUniformLocation(sceneProg, 'u_textTex'), 1);
    gl.uniform2f(gl.getUniformLocation(sceneProg, 'u_res'), sceneFbo.w, sceneFbo.h);
    gl.uniform1f(gl.getUniformLocation(sceneProg, 'u_time'), effectiveTime);
    gl.uniform2f(gl.getUniformLocation(sceneProg, 'u_mouse'), mouse.sx, mouse.sy);
    gl.uniform2f(gl.getUniformLocation(sceneProg, 'u_orbit'), orbit.syaw + scrollYaw, orbit.spitch);
    gl.uniform1i(gl.getUniformLocation(sceneProg, 'u_scene'), sceneIdx);
    gl.uniform1f(gl.getUniformLocation(sceneProg, 'u_intensity'), liveIntensity);
    gl.uniform1f(gl.getUniformLocation(sceneProg, 'u_scale'), opts.scale);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3. Motion trails feedback pass
    const tRead = trailFbos[trailPing];
    const tWrite = trailFbos[1 - trailPing];
    gl.bindFramebuffer(gl.FRAMEBUFFER, tWrite.fb);
    gl.viewport(0, 0, tWrite.w, tWrite.h);
    gl.useProgram(trailsProg);
    bindQuad(trailsProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
    gl.uniform1i(gl.getUniformLocation(trailsProg, 'u_curr'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tRead.tex);
    gl.uniform1i(gl.getUniformLocation(trailsProg, 'u_prev'), 1);
    gl.uniform1f(gl.getUniformLocation(trailsProg, 'u_trails'), opts.trails);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    trailPing = 1 - trailPing;
    const activeTex = trailFbos[trailPing].tex;

    // 4. Separable 2-pass Gaussian Bloom
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[0].fb);
    gl.viewport(0, 0, bloomFbos[0].w, bloomFbos[0].h);
    gl.useProgram(bloomProg);
    bindQuad(bloomProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, activeTex);
    gl.uniform1i(gl.getUniformLocation(bloomProg, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(bloomProg, 'u_dir'), 1.8 / bloomFbos[0].w, 0);
    gl.uniform1f(gl.getUniformLocation(bloomProg, 'u_extract'), 1.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbos[1].fb);
    gl.viewport(0, 0, bloomFbos[1].w, bloomFbos[1].h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bloomFbos[0].tex);
    gl.uniform2f(gl.getUniformLocation(bloomProg, 'u_dir'), 0, 1.8 / bloomFbos[1].h);
    gl.uniform1f(gl.getUniformLocation(bloomProg, 'u_extract'), 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 5. Final ASCII / Halftone / Pixel / Atkinson / Braille Post Pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(postProg);
    bindQuad(postProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, activeTex);
    gl.uniform1i(gl.getUniformLocation(postProg, 'u_sceneTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomFbos[1].tex);
    gl.uniform1i(gl.getUniformLocation(postProg, 'u_bloomTex'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, fillTex);
    gl.uniform1i(gl.getUniformLocation(postProg, 'u_fillAtlas'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, edgeTex);
    gl.uniform1i(gl.getUniformLocation(postProg, 'u_edgeAtlas'), 3);
    gl.uniform2f(gl.getUniformLocation(postProg, 'u_res'), canvas.width, canvas.height);
    gl.uniform2f(gl.getUniformLocation(postProg, 'u_cell'), opts.cellSize * dpr, opts.cellSize * 1.48 * dpr);
    gl.uniform1f(gl.getUniformLocation(postProg, 'u_time'), effectiveTime);
    gl.uniform1i(gl.getUniformLocation(postProg, 'u_style'), STYLE_INDEX[opts.renderStyle] ?? 0);
    gl.uniform1f(gl.getUniformLocation(postProg, 'u_edgeOn'), opts.edgeDetection ? 1.0 : 0.0);
    gl.uniform3f(gl.getUniformLocation(postProg, 'u_c0'), paletteRgb[0][0], paletteRgb[0][1], paletteRgb[0][2]);
    gl.uniform3f(gl.getUniformLocation(postProg, 'u_c1'), paletteRgb[1][0], paletteRgb[1][1], paletteRgb[1][2]);
    gl.uniform3f(gl.getUniformLocation(postProg, 'u_c2'), paletteRgb[2][0], paletteRgb[2][1], paletteRgb[2][2]);
    gl.uniform3f(gl.getUniformLocation(postProg, 'u_c3'), paletteRgb[3][0], paletteRgb[3][1], paletteRgb[3][2]);
    gl.uniform1f(gl.getUniformLocation(postProg, 'u_bloom'), liveBloom);
    gl.uniform1f(gl.getUniformLocation(postProg, 'u_rgbSplit'), opts.rgbSplit);
    gl.uniform1f(gl.getUniformLocation(postProg, 'u_glitch'), opts.glitch);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    rafId = requestAnimationFrame(renderFrame);
  };

  const startLoop = (): void => {
    if (destroyed || !playing || rafId) return;
    if (shouldPause()) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  };

  const stopLoop = (): void => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  let io: IntersectionObserver | null = null;
  let scrollBound = false;
  let visibilityBound = false;

  const onVisibilityChange = (): void => {
    tabHidden = document.hidden;
    if (tabHidden) stopLoop();
    else startLoop();
  };

  const syncRuntimeBindings = (): void => {
    if (destroyed) return;
    if (!opts.hoverBoost) hoverTarget = 0;

    if (opts.scrollReactive && !scrollBound) {
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      scrollBound = true;
    } else if (!opts.scrollReactive && scrollBound) {
      window.removeEventListener('scroll', onScroll);
      scrollTarget = 0;
      scrollBound = false;
    }

    if (opts.autoPause && !visibilityBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
      visibilityBound = true;
      tabHidden = document.hidden;
    } else if (!opts.autoPause && visibilityBound) {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      visibilityBound = false;
      tabHidden = false;
    }

    if (io) {
      io.disconnect();
      io = null;
    }
    if (opts.autoPause && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          if (visible === isVisible) return;
          isVisible = visible;
          if (isVisible) startLoop();
          else stopLoop();
        },
        { threshold: 0.01 }
      );
      io.observe(canvas);
    } else {
      isVisible = true;
      startLoop();
    }
  };

  syncRuntimeBindings();
  startLoop();

  return {
    setOptions(patch: Partial<GlyphPlayerOptions>): void {
      if (destroyed) return;
      const prev = opts;
      opts = mergeOptions(opts, patch);
      if (patch.colors) {
        paletteRgb = [
          hexToRgb(opts.colors[0]),
          hexToRgb(opts.colors[1]),
          hexToRgb(opts.colors[2]),
          hexToRgb(opts.colors[3]),
        ];
      }
      if (opts.ramp !== prev.ramp || opts.fontStack !== prev.fontStack) {
        uploadAtlases();
      }
      if (opts.kineticText !== prev.kineticText) {
        uploadText();
      }
      restartReveal(prev);
      if (
        opts.autoPause !== prev.autoPause ||
        opts.scrollReactive !== prev.scrollReactive ||
        opts.hoverBoost !== prev.hoverBoost
      ) {
        syncRuntimeBindings();
      }
    },
    setVars(vars: GlyphPlayerVars): void {
      if (destroyed) return;
      const patch = varsToOptionsPatch(vars, opts.colors);
      if (Object.keys(patch).length === 0) return;
      const prev = opts;
      opts = mergeOptions(opts, patch);
      if (patch.colors) {
        paletteRgb = [
          hexToRgb(opts.colors[0]),
          hexToRgb(opts.colors[1]),
          hexToRgb(opts.colors[2]),
          hexToRgb(opts.colors[3]),
        ];
      }
      if (opts.kineticText !== prev.kineticText) {
        uploadText();
      }
      restartReveal(prev);
    },
    play(): void {
      if (destroyed) return;
      playing = true;
      startLoop();
    },
    pause(): void {
      playing = false;
      stopLoop();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      playing = false;
      stopLoop();
      ro?.disconnect();
      io?.disconnect();
      io = null;
      if (visibilityBound) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        visibilityBound = false;
      }
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointermove', onPointerMove);
      if (scrollBound) {
        window.removeEventListener('scroll', onScroll);
        scrollBound = false;
      }
      deleteFbo(sceneFbo);
      deleteFbo(trailFbos[0]);
      deleteFbo(trailFbos[1]);
      deleteFbo(bloomFbos[0]);
      deleteFbo(bloomFbos[1]);
      deleteFbo(fluidFbos[0]);
      deleteFbo(fluidFbos[1]);
      gl.deleteTexture(fillTex);
      gl.deleteTexture(edgeTex);
      gl.deleteTexture(textTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(fluidProg);
      gl.deleteProgram(sceneProg);
      gl.deleteProgram(trailsProg);
      gl.deleteProgram(bloomProg);
      gl.deleteProgram(postProg);
    },
  };
}

/** Hard cap on the base64 part of a preset (same 64 KB limit as the Studio `#preset=` links). */
const PRESET_MAX_CHARS = 64 * 1024;
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const NUMERIC_PRESET_KEYS = [
  'cellSize',
  'speed',
  'intensity',
  'bloom',
  'trails',
  'rgbSplit',
  'glitch',
  'loopDuration',
  'scale',
] as const;
const BOOLEAN_PRESET_KEYS = ['seamlessLoop', 'autoPause', 'scrollReactive', 'hoverBoost', 'interactive', 'edgeDetection'] as const;

function decodePresetText(input: string): unknown {
  let text = input.trim();
  if (!text) return null;
  const marker = text.indexOf('preset=');
  if (marker >= 0) text = text.slice(marker + 'preset='.length);
  if (text.startsWith('{')) return JSON.parse(text);
  if (/%[0-9a-f]{2}/i.test(text)) text = decodeURIComponent(text);
  // The Studio uses standard base64; accept the URL-safe alphabet and missing padding too.
  text = text.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!text || text.length > PRESET_MAX_CHARS) return null;
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/**
 * Turns a Studio preset into player options. Accepts a `#preset=` link or hash, the bare base64, a JSON
 * string, or an already-parsed object (a Studio config, a `.glyph` project with a `config` field, or
 * player options). The input is untrusted: only known keys with the right type survive; custom GLSL,
 * layers, 3D objects and everything else the standalone player cannot render are dropped.
 * A multi-scene `.glyph` v7 (`glyphart-multiscene`) yields its active scene's config as saved (project
 * variable bindings and the other scenes are not applied; publish a scene as v5 for a faithful copy).
 * Never throws: an unusable input gives `{}`.
 */
export function parsePreset(input: unknown): Partial<GlyphPlayerOptions> {
  let data: unknown = input;
  try {
    if (typeof input === 'string') data = decodePresetText(input);
  } catch {
    return {};
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  let src = data as Record<string, unknown>;
  // Multi-scene `.glyph` v7 (ADR-027): the player shows one scene, the one that was open when saved.
  if (src.format === 'glyphart-multiscene' && Array.isArray(src.scenes)) {
    const at = Number.isInteger(src.activeScene) ? (src.activeScene as number) : 0;
    const scene: unknown = src.scenes[at] ?? src.scenes[0];
    src = scene && typeof scene === 'object' ? (scene as Record<string, unknown>) : {};
  }
  if (src.config && typeof src.config === 'object' && !Array.isArray(src.config)) {
    src = src.config as Record<string, unknown>;
  }
  const out: Partial<GlyphPlayerOptions> = {};
  const o = out as Record<string, unknown>;
  if (typeof src.scene === 'string' && Object.prototype.hasOwnProperty.call(SCENE_INDEX, src.scene)) {
    out.scene = src.scene as GlyphSceneId;
  }
  if (typeof src.renderStyle === 'string' && Object.prototype.hasOwnProperty.call(STYLE_INDEX, src.renderStyle)) {
    out.renderStyle = src.renderStyle as GlyphRenderStyle;
  }
  if (
    Array.isArray(src.colors) &&
    src.colors.length === 4 &&
    src.colors.every((c) => typeof c === 'string' && HEX_COLOR_RE.test(c.trim()))
  ) {
    out.colors = src.colors.map((c) => (c as string).trim()) as GlyphPlayerOptions['colors'];
  }
  for (const k of NUMERIC_PRESET_KEYS) {
    const v = src[k];
    if (typeof v === 'number' && Number.isFinite(v)) o[k] = v;
  }
  for (const k of BOOLEAN_PRESET_KEYS) {
    if (typeof src[k] === 'boolean') o[k] = src[k];
  }
  // Studio configs name the three embed triggers `embed*`.
  const embedKeys = { embedAutoPause: 'autoPause', embedScrollReactive: 'scrollReactive', embedHoverBoost: 'hoverBoost' } as const;
  for (const [from, to] of Object.entries(embedKeys)) {
    if (typeof src[from] === 'boolean' && typeof src[to] !== 'boolean') o[to] = src[from];
  }
  if (typeof src.kineticText === 'string') out.kineticText = src.kineticText.slice(0, 200);
  if (isTextRevealPresetId(src.kineticReveal)) out.kineticReveal = src.kineticReveal;
  if (typeof src.kineticRevealDuration === 'number' && Number.isFinite(src.kineticRevealDuration)) {
    out.kineticRevealDuration = normalizeTextRevealParams({ duration: src.kineticRevealDuration }).duration;
  }
  if (typeof src.kineticRevealSeed === 'number' && Number.isFinite(src.kineticRevealSeed)) {
    out.kineticRevealSeed = normalizeTextRevealParams({ seed: src.kineticRevealSeed }).seed;
  }
  if (typeof src.kineticRevealLoop === 'boolean') out.kineticRevealLoop = src.kineticRevealLoop;
  return out;
}

/** Hard cap on runtime variable strings (16 KB). */
const VARS_MAX_CHARS = 16 * 1024;
const VAR_BOOLEAN_KEYS = ['seamlessLoop', 'edgeDetection', 'kineticRevealLoop'] as const;
const VAR_REVEAL_NUMERIC_KEYS = ['kineticRevealDuration', 'kineticRevealSeed'] as const;
const VAR_COLOR_STOP_KEYS = ['c0', 'c1', 'c2', 'c3'] as const;
const VAR_NUMERIC_SET: ReadonlySet<string> = new Set([...NUMERIC_PRESET_KEYS, ...VAR_REVEAL_NUMERIC_KEYS]);
const VAR_BOOLEAN_SET: ReadonlySet<string> = new Set(VAR_BOOLEAN_KEYS);
const VAR_COLOR_STOP_SET: ReadonlySet<string> = new Set(VAR_COLOR_STOP_KEYS);

function parseFourHexColors(value: unknown): [string, string, string, string] | undefined {
  if (Array.isArray(value)) {
    if (value.length === 4 && value.every((c) => typeof c === 'string' && HEX_COLOR_RE.test(c.trim()))) {
      return [value[0].trim(), value[1].trim(), value[2].trim(), value[3].trim()];
    }
    return undefined;
  }
  if (typeof value === 'string') {
    const parts = value.split(',').map((s) => s.trim());
    if (parts.length === 4 && parts.every((c) => HEX_COLOR_RE.test(c))) {
      return [parts[0], parts[1], parts[2], parts[3]];
    }
  }
  return undefined;
}

function assignVarEntry(out: GlyphPlayerVars, key: string, value: unknown, fromString: boolean): void {
  const o = out as Record<string, unknown>;
  if (VAR_NUMERIC_SET.has(key)) {
    const n = fromString && typeof value === 'string' ? (value === '' ? Number.NaN : Number(value)) : value;
    if (typeof n === 'number' && Number.isFinite(n)) o[key] = n;
    return;
  }
  if (VAR_BOOLEAN_SET.has(key)) {
    if (typeof value === 'boolean') {
      o[key] = value;
    } else if (fromString && typeof value === 'string') {
      const low = value.toLowerCase();
      if (low === 'true' || low === '1') o[key] = true;
      else if (low === 'false' || low === '0') o[key] = false;
    }
    return;
  }
  if (VAR_COLOR_STOP_SET.has(key)) {
    if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) o[key] = value.trim();
    return;
  }
  if (key === 'colors') {
    const cols = parseFourHexColors(value);
    if (cols) out.colors = cols;
    return;
  }
  if (key === 'scene') {
    if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(SCENE_INDEX, value.trim())) {
      out.scene = value.trim() as GlyphSceneId;
    }
    return;
  }
  if (key === 'renderStyle') {
    if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(STYLE_INDEX, value.trim())) {
      out.renderStyle = value.trim() as GlyphRenderStyle;
    }
    return;
  }
  if (key === 'kineticReveal') {
    const id = typeof value === 'string' ? value.trim() : '';
    if (id === 'none' || isTextRevealPresetId(id)) out.kineticReveal = id;
    return;
  }
  if (key === 'text' || key === 'kineticText') {
    if (typeof value === 'string') out[key] = value.slice(0, 200);
  }
}

const ALLOWED_VAR_KEYS = [
  ...NUMERIC_PRESET_KEYS,
  ...VAR_BOOLEAN_KEYS,
  ...VAR_REVEAL_NUMERIC_KEYS,
  ...VAR_COLOR_STOP_KEYS,
  'colors',
  'kineticReveal',
  'scene',
  'renderStyle',
  'text',
  'kineticText',
] as const;

/**
 * Parses runtime preset variables from a plain object, a JSON string (`{...}`), or concise HTML
 * shorthand (`speed=1.8;bloom=0.9;c1=#ff00aa;text=LIVE`). Untrusted-input safe: validates every key
 * against an explicit allowlist via `hasOwnProperty`, caps string length at 16 KB, and never throws.
 */
export function parseVars(input: unknown): GlyphPlayerVars {
  const out: GlyphPlayerVars = {};
  if (typeof input === 'string') {
    if (input.length > VARS_MAX_CHARS) return out;
    const trimmed = input.trim();
    if (!trimmed) return out;
    if (trimmed.startsWith('{')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return out;
      }
      return parseVars(parsed);
    }
    for (const part of trimmed.split(';')) {
      const seg = part.trim();
      if (!seg) continue;
      const eq = seg.indexOf('=');
      if (eq <= 0) continue;
      const key = seg.slice(0, eq).trim();
      const val = seg.slice(eq + 1).trim();
      assignVarEntry(out, key, val, true);
    }
    return out;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  const src = input as Record<string, unknown>;
  for (const key of ALLOWED_VAR_KEYS) {
    if (Object.prototype.hasOwnProperty.call(src, key)) {
      assignVarEntry(out, key, src[key], false);
    }
  }
  return out;
}

/**
 * Converts a `GlyphPlayerVars` map into a `Partial<GlyphPlayerOptions>` patch, resolving `text -> kineticText`
 * and applying single-stop `c0..c3` overrides cleanly onto `currentColors`.
 */
export function varsToOptionsPatch(
  vars: GlyphPlayerVars,
  currentColors: readonly [string, string, string, string]
): Partial<GlyphPlayerOptions> {
  const clean = parseVars(vars);
  const patch: Partial<GlyphPlayerOptions> = {};
  const p = patch as Record<string, unknown>;
  const c = clean as Record<string, unknown>;

  for (const key of [...NUMERIC_PRESET_KEYS, ...VAR_REVEAL_NUMERIC_KEYS]) {
    if (c[key] !== undefined) p[key] = c[key];
  }
  if (clean.kineticReveal !== undefined) patch.kineticReveal = clean.kineticReveal;
  for (const key of VAR_BOOLEAN_KEYS) {
    if (c[key] !== undefined) p[key] = c[key];
  }
  if (clean.scene !== undefined) patch.scene = clean.scene;
  if (clean.renderStyle !== undefined) patch.renderStyle = clean.renderStyle;

  if (clean.kineticText !== undefined) {
    patch.kineticText = clean.kineticText;
  } else if (clean.text !== undefined) {
    patch.kineticText = clean.text;
  }

  let colorsChanged = false;
  const nextColors: [string, string, string, string] =
    Array.isArray(clean.colors) && clean.colors.length === 4
      ? ((colorsChanged = true), [clean.colors[0], clean.colors[1], clean.colors[2], clean.colors[3]])
      : [currentColors[0], currentColors[1], currentColors[2], currentColors[3]];

  if (clean.c0 !== undefined) {
    nextColors[0] = clean.c0;
    colorsChanged = true;
  }
  if (clean.c1 !== undefined) {
    nextColors[1] = clean.c1;
    colorsChanged = true;
  }
  if (clean.c2 !== undefined) {
    nextColors[2] = clean.c2;
    colorsChanged = true;
  }
  if (clean.c3 !== undefined) {
    nextColors[3] = clean.c3;
    colorsChanged = true;
  }
  if (colorsChanged) patch.colors = nextColors;

  return patch;
}

function parseBoolAttr(el: HTMLElement, name: string, fallback: boolean): boolean {
  if (!el.hasAttribute(name)) return fallback;
  const raw = el.getAttribute(name);
  if (raw === '' || raw === null) return true;
  return raw !== 'false' && raw !== '0';
}

function parseNumAttr(el: HTMLElement, name: string, fallback: number): number {
  const raw = el.getAttribute(name);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parseColorsAttr(el: HTMLElement): [string, string, string, string] | undefined {
  const raw = el.getAttribute('colors');
  if (!raw) return undefined;
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 4) {
    return [parts[0], parts[1], parts[2], parts[3]];
  }
  return undefined;
}

/**
 * The only inline style the element adds (inside its shadow root). Hosts with a strict CSP can allow it
 * with `style-src 'sha256-...'` of exactly this text (hash in docs/EMBED.md, checked by a test).
 */
export const GLYPH_PLAYER_SHADOW_CSS =
  ':host{display:block;position:relative;overflow:hidden;background:#000}canvas{width:100%;height:100%;display:block;cursor:grab}';

const OBSERVED_ATTRIBUTES = [
  'scene',
  'render-style',
  'colors',
  'cell-size',
  'speed',
  'intensity',
  'bloom',
  'trails',
  'rgb-split',
  'glitch',
  'seamless-loop',
  'loop-duration',
  'auto-pause',
  'scroll-reactive',
  'hover-boost',
  'kinetic-text',
  'kinetic-reveal',
  'kinetic-reveal-duration',
  'kinetic-reveal-seed',
  'kinetic-reveal-loop',
  'preset',
  'vars',
  'ignore-reduced-motion',
] as const;

/**
 * Registers the `<glyph-player>` Custom Element (idempotent, SSR-safe).
 */
export function registerGlyphPlayerElement(tagName = 'glyph-player'): void {
  if (typeof window === 'undefined' || typeof customElements === 'undefined') return;
  if (customElements.get(tagName)) return;

  class GlyphPlayerElement extends HTMLElement {
    private handle: GlyphPlayerHandle | null = null;
    private canvas: HTMLCanvasElement | null = null;
    private motionQuery: MediaQueryList | null = null;
    private frameTimer = 0;
    private runtimeVars: GlyphPlayerVars = {};
    private readonly onMotionChange = (): void => this.applyMotionPreference();

    private reduceMotion(): boolean {
      return Boolean(this.motionQuery?.matches) && !this.hasAttribute('ignore-reduced-motion');
    }

    /** Reduced motion: show one still frame and stop the loop; otherwise keep (or resume) playing. */
    private applyMotionPreference(): void {
      if (!this.handle) return;
      this.handle.setOptions({ kineticReveal: this.readOptions().kineticReveal });
      cancelAnimationFrame(this.frameTimer);
      this.frameTimer = 0;
      const reduce = this.reduceMotion();
      if (!reduce) {
        this.handle.play();
        return;
      }
      // Let two frames render so the canvas shows a real picture, then freeze it.
      this.handle.play();
      this.frameTimer = requestAnimationFrame(() => {
        this.frameTimer = requestAnimationFrame(() => {
          this.frameTimer = 0;
          this.handle?.pause();
        });
      });
    }

    static get observedAttributes(): readonly string[] {
      return OBSERVED_ATTRIBUTES;
    }

    private readOptions(): Partial<GlyphPlayerOptions> {
      const preset = parsePreset(this.getAttribute('preset'));
      // Precedence: defaults < preset < explicit attributes < vars attribute < imperative runtimeVars.
      const base = { ...DEFAULT_GLYPH_PLAYER_OPTIONS, ...preset };
      const sceneAttr = this.getAttribute('scene') as GlyphSceneId | null;
      const styleAttr = this.getAttribute('render-style') as GlyphRenderStyle | null;
      const baseColors: [string, string, string, string] =
        parseColorsAttr(this) ?? preset.colors ?? DEFAULT_GLYPH_PLAYER_OPTIONS.colors;
      const fromAttrs: Partial<GlyphPlayerOptions> = {
        scene: sceneAttr && sceneAttr in SCENE_INDEX ? sceneAttr : base.scene,
        renderStyle: styleAttr && styleAttr in STYLE_INDEX ? styleAttr : base.renderStyle,
        colors: baseColors,
        cellSize: parseNumAttr(this, 'cell-size', base.cellSize),
        speed: parseNumAttr(this, 'speed', base.speed),
        intensity: parseNumAttr(this, 'intensity', base.intensity),
        bloom: parseNumAttr(this, 'bloom', base.bloom),
        trails: parseNumAttr(this, 'trails', base.trails),
        rgbSplit: parseNumAttr(this, 'rgb-split', base.rgbSplit),
        glitch: parseNumAttr(this, 'glitch', base.glitch),
        seamlessLoop: parseBoolAttr(this, 'seamless-loop', base.seamlessLoop),
        loopDuration: parseNumAttr(this, 'loop-duration', base.loopDuration),
        autoPause: parseBoolAttr(this, 'auto-pause', base.autoPause),
        scrollReactive: parseBoolAttr(this, 'scroll-reactive', base.scrollReactive),
        hoverBoost: parseBoolAttr(this, 'hover-boost', base.hoverBoost),
        kineticText: this.getAttribute('kinetic-text') ?? base.kineticText,
        // Reduced motion: no animation, the final text is shown (the attribute stays, the preference decides)
        kineticReveal: this.reduceMotion() ? 'none' : ((this.getAttribute('kinetic-reveal') ?? base.kineticReveal) as GlyphTextRevealId | 'none'),
        kineticRevealDuration: parseNumAttr(this, 'kinetic-reveal-duration', base.kineticRevealDuration),
        kineticRevealSeed: parseNumAttr(this, 'kinetic-reveal-seed', base.kineticRevealSeed),
        kineticRevealLoop: parseBoolAttr(this, 'kinetic-reveal-loop', base.kineticRevealLoop),
        ...(preset.scale !== undefined ? { scale: preset.scale } : {}),
        ...(preset.interactive !== undefined ? { interactive: preset.interactive } : {}),
        ...(preset.edgeDetection !== undefined ? { edgeDetection: preset.edgeDetection } : {}),
      };
      const attrVars = parseVars(this.getAttribute('vars'));
      const attrVarsPatch = varsToOptionsPatch(attrVars, baseColors);
      const afterAttrVars: Partial<GlyphPlayerOptions> = { ...fromAttrs, ...attrVarsPatch };
      const midColors = afterAttrVars.colors ?? baseColors;
      const runtimePatch = varsToOptionsPatch(this.runtimeVars, midColors);
      const merged = { ...afterAttrVars, ...runtimePatch };
      // Reduced motion wins over a reveal set through `vars` too: the final text is shown.
      if (this.reduceMotion()) merged.kineticReveal = 'none';
      return merged;
    }

    connectedCallback(): void {
      if (this.handle) return;
      const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
      // Built with DOM calls, not innerHTML: no Trusted Types sink, so hosts that enforce
      // `require-trusted-types-for 'script'` can embed the element.
      const style = document.createElement('style');
      style.textContent = GLYPH_PLAYER_SHADOW_CSS;
      this.canvas = document.createElement('canvas');
      root.replaceChildren(style, this.canvas);
      // Accessibility: the artwork is decorative-but-meaningful imagery, so expose it as one labelled image.
      if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      if (!this.hasAttribute('aria-label') && !this.hasAttribute('aria-labelledby')) {
        this.setAttribute('aria-label', 'Animated ASCII artwork');
      }
      this.canvas?.setAttribute('aria-hidden', 'true');
      if (this.canvas) {
        this.handle = mountGlyphPlayer(this.canvas, this.readOptions());
        if (typeof matchMedia === 'function') {
          this.motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
          this.motionQuery.addEventListener?.('change', this.onMotionChange);
          this.applyMotionPreference();
        }
      }
    }

    attributeChangedCallback(name: string): void {
      this.handle?.setOptions(this.readOptions());
      // While frozen for reduced motion, redraw one still frame so attribute edits stay visible.
      if (name === 'ignore-reduced-motion' || this.reduceMotion()) this.applyMotionPreference();
    }

    disconnectedCallback(): void {
      cancelAnimationFrame(this.frameTimer);
      this.frameTimer = 0;
      this.motionQuery?.removeEventListener?.('change', this.onMotionChange);
      this.motionQuery = null;
      this.handle?.destroy();
      this.handle = null;
      this.canvas = null;
    }

    setOptions(patch: Partial<GlyphPlayerOptions>): void {
      this.handle?.setOptions(patch);
    }

    setVars(vars: GlyphPlayerVars): void {
      const parsed = parseVars(vars);
      if (Object.keys(parsed).length === 0) return;
      const next: GlyphPlayerVars = { ...this.runtimeVars };
      if (parsed.colors) {
        delete next.c0;
        delete next.c1;
        delete next.c2;
        delete next.c3;
      }
      if (parsed.text !== undefined && parsed.kineticText === undefined) {
        delete next.kineticText;
      }
      if (parsed.kineticText !== undefined && parsed.text === undefined) {
        delete next.text;
      }
      this.runtimeVars = { ...next, ...parsed };
      if (this.reduceMotion()) {
        // The final text is shown: a reveal set through vars must not draw even its first frame.
        this.handle?.setVars({ ...parsed, kineticReveal: undefined });
        this.applyMotionPreference();
      } else this.handle?.setVars(parsed);
    }

    play(): void {
      this.handle?.play();
    }

    pause(): void {
      this.handle?.pause();
    }
  }

  customElements.define(tagName, GlyphPlayerElement);
}
