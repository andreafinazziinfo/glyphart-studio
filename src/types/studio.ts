import type { TextRevealPresetId } from '../animation/textReveal/types';
import type { DepthMotionId } from '../depth/types';

export type WorkspaceMode = 'studio' | 'nodes' | 'paint' | 'glsl';

export type SceneId =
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

export type AsciiRampId =
  | 'full_ascii_64'
  | 'detailed'
  | 'letters_digits'
  | 'symbols_only'
  | 'binary_hex'
  | 'tech'
  | 'blocks'
  | 'braille'
  | 'custom';

export type AsciiFontId = 'mono' | 'condensed' | 'slab' | 'retro';

export type RenderStyleId =
  | 'ascii'
  | 'halftone'
  | 'pixel'
  | 'atkinson'
  | 'braille_dots'
  | 'native'
  | 'crt_vhs'
  | 'liquid_glass'
  | 'contour_ink'
  | 'risograph'
  | 'stipple_dither'
  | 'edge';

export type BlendModeId = 'normal' | 'add' | 'screen' | 'difference' | 'mask';

export type AspectRatioId = 'full' | '16:9' | '1:1' | '9:16' | '21:9' | '32:9' | '9:19.5';

export type ColorMode = 'palette' | 'source';

export type InspectorTab = 'scene' | 'ascii' | 'color' | 'fx' | 'project';

export type AudioTarget = 'none' | 'intensity' | 'bloom' | 'glitch' | 'rgbSplit' | 'scale' | 'kaleidoscope';

export interface LayerOverlayConfig {
  enabled: boolean;
  scene: SceneId;
  opacity: number;       // 0 .. 1
  blendMode: BlendModeId;
  scale: number;         // 0.4 .. 2.5
  speed: number;         // 0.1 .. 3.0
}

export interface CompositorLayer {
  id: string;
  name: string;
  enabled: boolean;
  solo?: boolean;
  scene: SceneId;
  opacity: number;       // 0 .. 1
  blendMode: BlendModeId;
  scale: number;         // 0.4 .. 2.5
  speed: number;         // 0.1 .. 3.0
}

export type BuiltInSculptureId =
  | 'cyber_humanoid'
  | 'wolf_lowpoly'
  | 'butterfly_wings'
  | 'jellyfish_bio'
  | 'shark_mech'
  | 'cyber_skull'
  | 'saturn_planet'
  | 'dna_helix'
  | 'space_rocket'
  | 'floating_crystal'
  | 'cyber_eye'
  | 'pulsing_heart'
  | 'ancient_bust'
  | 'bonsai_tree'
  | 'dragon_coil'
  | 'mech_drone';

export interface CustomShaderState {
  enabled: boolean;
  code: string;
  uniforms?: Record<string, number>;
}

export type CustomShaderConfig = CustomShaderState;

export interface GpuTelemetry {
  fps: number;
  frameMs: number;
  passes: number;
  width: number;
  height: number;
  vramMb: number;
  pausedOffscreen: boolean;
}

export type TemplateCategory =
  | 'SaaS Hero'
  | 'Cyber Humanoid'
  | 'Animali & Natura'
  | 'Oggetti & Sci-Fi'
  | 'Audio & VFX'
  | 'Retro CRT'
  | '3D Showcase'
  | 'Typography';

export interface TemplateItem {
  id: string;
  name: string;
  category: TemplateCategory;
  description: string;
  badge: string;
  accent: [string, string, string];
  asciiPreview: string[];
  config: Partial<StudioConfig>;
}

export type HumanoidPoseId = 'idle' | 'levitate' | 'tpose' | 'wave' | 'meditate';

export type PrimitiveKind =
  | 'sphere'
  | 'capsule'
  | 'torus'
  | 'box'
  | 'octahedron'
  | 'ring'
  | 'text3d'
  | 'svg3d';

export type WebcamVisionMode = 'off' | 'silhouette' | 'mocap';

export type MidiTargetParam =
  | 'speed'
  | 'intensity'
  | 'scale'
  | 'bloom'
  | 'trails'
  | 'glitch'
  | 'rgbSplit'
  | 'cellSize'
  | 'waveWarp'
  | 'kaleidoscope'
  | 'overlayOpacity';

export interface MidiMapping {
  id: string;
  cc: number;
  channel: number;
  target: MidiTargetParam;
  min: number;
  max: number;
}

export interface AudioTelemetry {
  bass: number;
  mid: number;
  treble: number;
  level: number;
  bpm: number;
  beat: boolean;
  beatPulse: number;
  spectrum: number[];
  currentTime: number;
  duration: number;
  paused: boolean;
  volume: number;
}

export interface SceneObject3D {
  id: string;
  name: string;
  kind: PrimitiveKind;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  emissive: boolean;
  text?: string;
  svgMarkup?: string;
  extrudeDepth?: number;
  roughness?: number;
  metalness?: number;
  wireframe?: boolean;
  visible?: boolean;
  autoSpin?: number;
}

export interface HumanoidPoseState {
  preset: HumanoidPoseId;
  headYaw: number;      // -1 .. 1
  armsRaise: number;    // -1 .. 1.5
  torsoTwist: number;   // -1 .. 1
  haloSpeed: number;    // 0 .. 3
  cameraFov: number;    // 22 .. 65
  lightAngle: number;   // 0 .. 6.28
  depthFog: number;     // 0 .. 1
}

export interface AudioRouting {
  bass: AudioTarget;
  mid: AudioTarget;
  treble: AudioTarget;
}

export type TimelineTrackId = 'camera' | 'motion' | 'vfx' | 'palette';

export type EasingType = 'linear' | 'easeInOut' | 'elastic' | 'spring' | 'bezier';

export interface TimelineKeyframe {
  id: string;
  time: number; // seconds (0 .. duration)
  easing: EasingType;
  cubicBezier?: [number, number, number, number];
  trackMask?: TimelineTrackId[];
  label: string;
  values: {
    speed: number;
    intensity: number;
    scale: number;
    cellSize: number;
    bloom: number;
    trails: number;
    glitch: number;
    rgbSplit: number;
    kaleidoscope: number;
    waveWarp: number;
    orbitYaw: number;
    orbitPitch: number;
    colors: [string, string, string, string];
  };
}

export interface PalettePreset {
  id: string;
  name: string;
  colors: [string, string, string, string];
}

export interface SceneMeta {
  id: SceneId;
  name: string;
  category: '3D & Humanoid' | 'Procedural' | 'Fluid & Sim' | 'Typography' | 'Media';
  tag: string;
  description: string;
  accent: string;
}

export interface SavedPreset {
  id: string;
  name: string;
  createdAt: number;
  config: StudioConfig;
}

export interface StudioConfig {
  // Scene
  scene: SceneId;
  playing: boolean;
  speed: number;
  intensity: number;
  scale: number;
  interactive: boolean;
  kineticText: string;
  /**
   * Optional reveal animation of the kinetic text (Piano v10 F5). Absent = today's static text.
   * Deliberately NOT in DEFAULT_CONFIG: files, templates and snapshots without it stay byte-identical.
   */
  kineticReveal?: TextRevealPresetId;
  kineticRevealDuration?: number; // seconds, 0.2 .. 20 (default 2)
  kineticRevealSeed?: number;     // integer 0 .. 999999 (default 1)
  kineticRevealLoop?: boolean;    // replay forever (default false)
  /**
   * Optional depth parallax of the uploaded image (Piano v10 F7). Absent or 0 = today's flat image.
   * Deliberately NOT in DEFAULT_CONFIG (same reason as `kineticReveal`). Only used by `media_upload`.
   */
  depthParallax?: number;         // strength 0 .. 1 (0 = off)
  depthMotion?: DepthMotionId;    // 'sway' (default, clock) | 'pointer'
  depthInvert?: boolean;          // swap near and far (depth maps differ in convention)

  // No-Code Geometry Modifiers (controllable from Studio OR Visual Node Graph)
  waveWarp: number;      // 0 .. 1
  kaleidoscope: number;  // 0 (off), 2..12 segments
  twist: number;         // -2 .. 2
  mirrorX: boolean;
  mirrorY: boolean;

  // Audio Reactivity + Routing Matrix
  audioReactive: boolean;
  audioGain: number;
  audioRouting: AudioRouting;

  // ASCII Engine HD (64-level 8x8 atlas) + Multi-Style v4.0
  renderStyle: RenderStyleId;
  cellSize: number;
  rampId: AsciiRampId;
  customRamp: string;
  fontId: AsciiFontId;
  customFontName: string | null;
  edgeDetection: boolean;
  edgeThreshold: number;
  dithering: boolean;
  invert: boolean;
  ansiBg: boolean;         // Dual-color cell background (ANSI mode)
  temporalSmooth: number;  // 0 .. 0.85 anti-flicker temporal blending

  // Color Grading
  colorMode: ColorMode;
  paletteId: string;
  colors: [string, string, string, string];
  contrast: number;
  brightness: number;

  // Pro VFX Stack (Multi-Pass GPU)
  glow: number;            // Base glow
  bloom: number;           // 0 .. 1 True Multi-Pass Unreal Bloom
  trails: number;          // 0 .. 0.92 Motion Trails / Afterimage FBO
  rgbSplit: number;        // 0 .. 1 Chromatic Aberration
  glitch: number;          // 0 .. 1 ASCII Glitch / Row-Tear
  particles: number;       // 0 .. 1 GPU 3D Particle Overlay
  scanlines: number;       // 0 .. 0.6 CRT Scanlines
  vignette: number;        // 0 .. 0.8 Vignette

  // Viewport
  splitView: boolean;
  splitPos: number;
  aspectRatio: AspectRatioId;

  // 3D Humanoid Pose & Lighting
  pose: HumanoidPoseState;

  // v4.0 Multi-Layer Compositor (overlay second source with blend modes)
  overlay: LayerOverlayConfig;

  // v4.0 Live GLSL / Shadertoy Lab
  customShader: CustomShaderState;

  // v4.0 Web Embed Pro triggers (for React / HTML / <glyph-embed> export)
  embedScrollReactive: boolean;
  embedHoverBoost: boolean;
  embedAutoPause: boolean;

  // v5.0 Seamless Loop & 3D Studio Pro
  seamlessLoop: boolean;
  loopDuration: number;     // seconds (2 .. 16)
  pbrEnvironment: boolean;  // RoomEnvironment IBL + ACES Filmic
  vrmLipSync: boolean;      // Audio-driven VRM facial lip-sync & auto-blink

  // v5.5 N-Layer Stack (up to 5 layers) & Built-in 3D Sculptures
  layers: CompositorLayer[];
  builtInSculpture: BuiltInSculptureId;
}
