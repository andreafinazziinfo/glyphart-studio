// @vitest-environment jsdom
/**
 * Unit tests for ADR-020: the 3 natural-element procedural GPU scenes
 * (`fire_embers`, `water_caustics`, `wind_flow` -> `u_scene` 9..11):
 *  - base scene `u_scene` uniform bindings (9, 10, 11)
 *  - N-Layer compositor overlay compatibility (no extra programs/FBOs)
 *  - zero unnecessary `fluid` pass or `ThreeModelRenderer` activation
 *  - `sanitizeStudioConfigPatch` round-trip for base scene & overlay layers
 *  - `generateHtmlExport` / `codeExporter` `sceneIdx` 9/10/11 emission
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import type { SceneId, StudioConfig } from '../types/studio';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { sanitizeStudioConfigPatch } from '../utils/configValidation';
import { generateHtmlExport } from '../utils/codeExporter';
import {
  installFakeCanvasEnv,
  summarizePasses,
  type FakeEnv,
  type FakeGlOptions,
} from './helpers/fakeWebGL';

let env: FakeEnv;
let engine: AsciiWebGLEngine | null = null;

function cfg(over: Partial<StudioConfig> = {}): StudioConfig {
  return { ...structuredClone(DEFAULT_CONFIG), playing: true, interactive: false, ...over };
}

function make(over: Partial<StudioConfig> = {}, glOpts: FakeGlOptions = {}) {
  env = installFakeCanvasEnv(glOpts);
  engine = new AsciiWebGLEngine(env.canvas, cfg(over));
  return { engine, gl: env.gl, canvas: env.canvas };
}

function frame(e: AsciiWebGLEngine, dt = 1 / 60) {
  const before = env.gl.calls.length;
  e.renderDeterministicFrame(dt);
  return env.gl.calls.slice(before);
}

const priv = (e: AsciiWebGLEngine) => e as unknown as Record<string, unknown>;

const NATURAL_SCENES: ReadonlyArray<readonly [SceneId, number]> = [
  ['fire_embers', 9],
  ['water_caustics', 10],
  ['wind_flow', 11],
];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  engine?.dispose();
  engine = null;
  env?.restore();
  vi.restoreAllMocks();
});

describe('ADR-020: natural-element GPU scenes (u_scene 9..11)', () => {
  it.each(NATURAL_SCENES)(
    'binds %s to u_scene=%i without activating fluid pass or ThreeModelRenderer',
    (scene, expectedIdx) => {
      const { engine: e, gl } = make({ scene });
      const passes = summarizePasses(gl, frame(e));

      const scenePasses = passes.filter((p) => p.program === 'scene');
      expect(scenePasses).toHaveLength(1);
      expect(scenePasses[0].uniforms.u_scene).toBe(String(expectedIdx));

      // No fluid ping-pong pass and no 3D ThreeModelRenderer instantiated
      expect(passes.some((p) => p.program === 'fluid')).toBe(false);
      expect(priv(e).threeRenderer).toBeNull();
    }
  );

  it.each(NATURAL_SCENES)(
    'supports %s as an N-Layer compositor overlay blended over a base scene',
    (overlayScene, expectedIdx) => {
      const { engine: e, gl } = make({
        scene: 'fire_embers',
        layers: [
          {
            id: `ov-${overlayScene}`,
            name: overlayScene,
            enabled: true,
            scene: overlayScene,
            opacity: 0.65,
            blendMode: 'screen',
            scale: 1.15,
            speed: 1.2,
          },
        ],
      });
      const passes = summarizePasses(gl, frame(e));

      const scenePasses = passes.filter((p) => p.program === 'scene');
      const compositePasses = passes.filter((p) => p.program === 'composite');
      expect(scenePasses).toHaveLength(2);
      expect(scenePasses[0].uniforms.u_scene).toBe('9');
      expect(scenePasses[1].uniforms.u_scene).toBe(String(expectedIdx));
      expect(compositePasses).toHaveLength(1);
      expect(passes.some((p) => p.program === 'fluid')).toBe(false);
      expect(priv(e).threeRenderer).toBeNull();
    }
  );

  it.each(NATURAL_SCENES)(
    'round-trips %s through sanitizeStudioConfigPatch for base scene and layers',
    (scene) => {
      const patch = sanitizeStudioConfigPatch({
        scene,
        overlay: { enabled: true, scene, opacity: 0.7, blendMode: 'add', scale: 1.1, speed: 1.0 },
        layers: [
          {
            id: 'nat-layer',
            name: 'Natural',
            enabled: true,
            scene,
            opacity: 0.8,
            blendMode: 'screen',
            scale: 1.0,
            speed: 1.0,
          },
        ],
      });
      expect(patch.scene).toBe(scene);
      expect(patch.overlay?.scene).toBe(scene);
      expect(patch.layers?.[0]?.scene).toBe(scene);
    }
  );

  it.each(NATURAL_SCENES)(
    'exports %s with sceneIdx=%i in standalone HTML codeExporter output',
    (scene, expectedIdx) => {
      const html = generateHtmlExport(
        cfg({
          scene,
          layers: [
            {
              id: 'nat-1',
              name: scene,
              enabled: true,
              scene,
              opacity: 0.6,
              blendMode: 'add',
              scale: 1.0,
              speed: 1.0,
            },
          ],
        })
      );
      expect(html).toMatch(new RegExp(`"sceneIdx":\\s*${expectedIdx}\\b`));
      expect(html).toContain(`u_scene == ${expectedIdx}`);
    }
  );
});
