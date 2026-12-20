import type { BlendModeId, BuiltInSculptureId, CompositorLayer, RenderStyleId, SceneId } from '../types/studio';

// Lookup tables and internal types of the engine (moved verbatim from AsciiWebGLEngine.ts, Piano v10 Q7).

export const SLIDER_DEFINE_RE =
  /^(\s*)#define\s+([A-Za-z_][A-Za-z0-9_]*)\s+([-+]?(?:\d+\.?\d*|\.\d+))\s*\/\/\s*@slider\b(.*)$/;

export const BUILTIN_SHADER_UNIFORMS = new Set([
  'iTime',
  'iResolution',
  'iMouse',
  'u_audio',
  'iFrame',
]);

export const SCENE_INDEX: Record<SceneId, number> = {
  humanoid_3d: 0,
  ribbons: 1,
  model_3d: 2,
  sdf_torus: 3,
  fluid_swirl: 4,
  curl_aurora: 5,
  topo_waves: 6,
  kinetic_text: 7,
  media_upload: 8,
  fire_embers: 9,
  water_caustics: 10,
  wind_flow: 11,
};

export const RENDER_STYLE_INDEX: Record<RenderStyleId, number> = {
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

export const BLEND_MODE_INDEX: Record<BlendModeId, number> = {
  normal: 0,
  add: 1,
  screen: 2,
  difference: 3,
  mask: 4,
};

export interface FBO {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
  isFloat: boolean;
}

export type ActiveOverlayLayer = Pick<
  CompositorLayer,
  'scene' | 'opacity' | 'blendMode' | 'scale' | 'speed'
>;

export type Pick3DResult = {
  id: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
};

export type ExtendedThreeModelRenderer = {
  setBuiltInSculpture?: (id: BuiltInSculptureId) => void;
  loadModelFromUrl?: (
    url: string,
    label?: string
  ) => Promise<string | { name: string; clips?: string[] }>;
  pickAndDrag3DObject?: (
    uvX: number,
    uvY: number,
    dx: number,
    dy: number,
    mode: 'translate' | 'rotate' | 'scale',
    selectedId: string | null
  ) => Pick3DResult | null;
};
