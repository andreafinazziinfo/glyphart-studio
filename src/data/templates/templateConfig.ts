import { DEFAULT_GLSL_SHADER } from '../presets';
import type { StudioConfig } from '../../types/studio';

const DEFAULT_POSE: StudioConfig['pose'] = {
  preset: 'idle',
  headYaw: 0,
  armsRaise: 0,
  torsoTwist: 0,
  haloSpeed: 1.0,
  cameraFov: 36,
  lightAngle: 0.8,
  depthFog: 0.2,
};

const DISABLED_OVERLAY: StudioConfig['overlay'] = {
  enabled: false,
  scene: 'kinetic_text',
  opacity: 0.5,
  blendMode: 'screen',
  scale: 1.0,
  speed: 1.0,
};

const DISABLED_SHADER: StudioConfig['customShader'] = {
  enabled: false,
  code: DEFAULT_GLSL_SHADER,
};

export function makeTemplateConfig(overrides: Partial<StudioConfig>): Partial<StudioConfig> {
  return {
    playing: true,
    speed: 1.0,
    intensity: 1.0,
    scale: 1.0,
    interactive: true,
    waveWarp: 0,
    kaleidoscope: 0,
    twist: 0,
    mirrorX: false,
    mirrorY: false,
    audioReactive: false,
    audioGain: 1.3,
    renderStyle: 'ascii',
    cellSize: 8,
    rampId: 'full_ascii_64',
    fontId: 'mono',
    edgeDetection: true,
    edgeThreshold: 0.28,
    dithering: false,
    invert: false,
    ansiBg: false,
    temporalSmooth: 0.15,
    colorMode: 'palette',
    contrast: 1.12,
    brightness: 0.0,
    glow: 0.3,
    bloom: 0.55,
    trails: 0.25,
    rgbSplit: 0.12,
    glitch: 0.0,
    particles: 0.3,
    scanlines: 0.0,
    vignette: 0.22,
    aspectRatio: 'full',
    pose: DEFAULT_POSE,
    overlay: DISABLED_OVERLAY,
    customShader: DISABLED_SHADER,
    embedScrollReactive: true,
    embedHoverBoost: true,
    embedAutoPause: true,
    seamlessLoop: false,
    loopDuration: 6,
    pbrEnvironment: true,
    layers: [],
    builtInSculpture: 'cyber_humanoid',
    ...overrides,
  };
}
