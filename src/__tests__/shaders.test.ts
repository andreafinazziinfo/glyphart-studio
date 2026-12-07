import { describe, expect, it } from 'vitest';
import { GLSL_STARTER_PRESETS } from '../data/templates';
import {
  ASCII_POST_FRAG,
  BLOOM_BLUR_FRAG,
  FLUID_STEP_FRAG,
  LAYER_COMPOSITE_FRAG,
  SCENE_FRAG,
  TRAILS_BLEND_FRAG,
  VERT_SHADER,
  buildCustomGlslFragmentShader,
} from '../engine/shaders';

const FRAGMENT_SHADERS: Record<string, string> = {
  FLUID_STEP_FRAG,
  SCENE_FRAG,
  LAYER_COMPOSITE_FRAG,
  TRAILS_BLEND_FRAG,
  BLOOM_BLUR_FRAG,
  ASCII_POST_FRAG,
};

function countChar(str: string, ch: string): number {
  let n = 0;
  for (let i = 0; i < str.length; i++) if (str[i] === ch) n++;
  return n;
}

describe('GLSL ES 1.00 (WebGL1) Shader Safety & Contract Suite', () => {
  it('ensures vertex shader defines position attribute, v_uv and vUv varyings', () => {
    expect(VERT_SHADER).toContain('attribute vec2 a_pos');
    expect(VERT_SHADER).toContain('varying vec2 v_uv');
    expect(VERT_SHADER).toContain('varying vec2 vUv');
    expect(VERT_SHADER).toContain('gl_Position');
  });

  it('verifies every fragment shader declares highp precision, main(), and balanced braces/parens', () => {
    for (const [name, src] of Object.entries(FRAGMENT_SHADERS)) {
      expect(src, `${name} missing precision`).toContain('precision highp float;');
      expect(src, `${name} missing main()`).toContain('void main()');
      expect(src, `${name} missing gl_FragColor`).toContain('gl_FragColor');
      expect(countChar(src, '{'), `${name} unbalanced braces`).toBe(countChar(src, '}'));
      expect(countChar(src, '('), `${name} unbalanced parens`).toBe(countChar(src, ')'));
    }
  });

  it('guards against WebGL1 undefined pow(x, 2.0) NaN hazards on negative bases', () => {
    for (const [name, src] of Object.entries(FRAGMENT_SHADERS)) {
      const rawPowMatches = src.match(/pow\s*\([^;]*?,\s*2\.0\s*\)/g) ?? [];
      expect(rawPowMatches, `${name} contains unsafe pow(x, 2.0)`).toEqual([]);
    }
  });

  it('exposes all GlyphArt v4.0 multi-pass VFX, multi-style, and layer compositor uniforms', () => {
    const requiredSceneUniforms = [
      'u_waveWarp',
      'u_kaleidoscope',
      'u_twist',
      'u_mirrorX',
      'u_mirrorY',
      'u_particles',
      'u_pose',
      'u_audio',
      'u_orbit',
    ];
    for (const u of requiredSceneUniforms) {
      expect(SCENE_FRAG).toContain(`uniform `);
      expect(SCENE_FRAG).toContain(u);
    }

    const requiredPostUniforms = [
      'u_sceneTex',
      'u_bloomTex',
      'u_fillAtlas',
      'u_edgeAtlas',
      'u_bloom',
      'u_rgbSplit',
      'u_glitch',
      'u_ansiBg',
      'u_edgeOn',
      'u_splitOn',
      'uRenderStyle',
    ];
    for (const u of requiredPostUniforms) {
      expect(ASCII_POST_FRAG).toContain(u);
    }

    expect(LAYER_COMPOSITE_FRAG).toContain('uBaseTex');
    expect(LAYER_COMPOSITE_FRAG).toContain('uOverlayTex');
    expect(LAYER_COMPOSITE_FRAG).toContain('uOpacity');
    expect(LAYER_COMPOSITE_FRAG).toContain('uBlendMode');
  });

  it('wraps all 5 Shadertoy starter presets into valid WebGL1 GLSL ES 1.00 fragment shaders', () => {
    expect(GLSL_STARTER_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const preset of GLSL_STARTER_PRESETS) {
      const { source, lineOffset } = buildCustomGlslFragmentShader(preset.code);
      expect(lineOffset).toBeGreaterThan(0);
      expect(source).toContain('precision highp float;');
      expect(source).toContain('uniform float iTime;');
      expect(source).toContain('uniform vec2 iResolution;');
      expect(source).toContain('uniform vec4 iMouse;');
      expect(source).toContain('uniform vec3 u_audio;');
      expect(source).toContain('uniform float iFrame;');
      expect(source).toContain('mainImage(');
      expect(source).toContain('void main()');
      expect(countChar(source, '{'), `${preset.id} unbalanced braces`).toBe(countChar(source, '}'));
      expect(countChar(source, '('), `${preset.id} unbalanced parens`).toBe(countChar(source, ')'));
      const rawPowMatches = source.match(/pow\s*\([^;]*?,\s*2\.0\s*\)/g) ?? [];
      expect(rawPowMatches, `${preset.id} contains unsafe pow(x, 2.0)`).toEqual([]);
    }
  });
});
