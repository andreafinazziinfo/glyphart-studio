import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SCENE_FRAG } from '../src/engine/shaders';

/**
 * TD-061: the built `@glyphart/player` renders the 3 natural scenes (`u_scene` 9..11, ADR-020) with the same
 * maths as the Studio engine.
 *
 * Deterministic parity proof in a real WebGL context (Chromium + SwiftShader): the exact fragment shader the
 * built player compiles (captured from `dist/index.mjs` through `shaderSource`) and the Studio `SCENE_FRAG`
 * are drawn with the same fixed uniforms (time, mouse, orbit, scale, intensity, resolution) and the pixels are
 * compared. Both shaders run in the same GPU/driver, so the only allowed difference is a rounding step.
 * The player has no audio input (`u_audio` = 0) and no particle overlay, so the Studio side runs with
 * `u_audio = 0` and `u_particles = 0` as well.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'packages/player/dist');

const W = 160;
const H = 90;
const SCENES = [
  ['fire_embers', 9],
  ['water_caustics', 10],
  ['wind_flow', 11],
] as const;
const FIXED = { time: 1.7, mouse: [0.4, 0.62], orbit: [0.3, 0.1], intensity: 1.2, scale: 1.1 } as const;

test.beforeAll(() => {
  // Always rebuild: a stale dist/ would test yesterday's code.
  execFileSync(process.execPath, [path.join(ROOT, 'packages/player/build.mjs')], { cwd: ROOT, stdio: 'inherit' });
});

test('player and Studio draw the same natural-scene pixels (fixed time / mouse / orbit)', async ({ page }) => {
  await page.route('**/__par/**', async (route) => {
    const name = new URL(route.request().url()).pathname.replace('/__par/', '');
    if (name === 'page.html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body><canvas id="p" width="64" height="64"></canvas></body></html>' });
    if (name === 'index.mjs') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(path.join(DIST, 'index.mjs')) });
    return route.fulfill({ status: 404, body: 'not found' });
  });
  await page.goto('/__par/page.html');

  const result = await page.evaluate(
    async ({ studioFrag, scenes, fixed, w, h }) => {
      // 1. The player's real scene shader, captured while the built bundle mounts a natural scene.
      const captured: string[] = [];
      const original = WebGLRenderingContext.prototype.shaderSource;
      WebGLRenderingContext.prototype.shaderSource = function (shader, source) {
        captured.push(source);
        return original.call(this, shader, source);
      };
      const { mountGlyphPlayer } = await import('/__par/index.mjs');
      const handle = mountGlyphPlayer(document.getElementById('p') as HTMLCanvasElement, { scene: 'fire_embers', autoPause: false });
      handle.destroy();
      WebGLRenderingContext.prototype.shaderSource = original;
      const playerFrag = captured.find((s) => s.includes('renderFireEmbers'));
      if (!playerFrag) return { error: 'the built player does not contain the natural scenes' };

      // 2. Render a fragment shader once with the fixed uniforms and read the pixels back.
      const vert = 'attribute vec2 a_pos; varying vec2 v_uv; void main(){ v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }';
      const draw = (frag: string, resName: string, sceneIdx: number): number[] | string => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false })!;
        const compile = (type: number, src: string): WebGLShader => {
          const sh = gl.createShader(type)!;
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'compile failed');
          return sh;
        };
        const prog = gl.createProgram()!;
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vert));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
        gl.bindAttribLocation(prog, 0, 'a_pos');
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return gl.getProgramInfoLog(prog) ?? 'link failed';
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const u = (n: string) => gl.getUniformLocation(prog, n);
        gl.uniform2f(u(resName), w, h);
        gl.uniform1f(u('u_time'), fixed.time);
        gl.uniform2f(u('u_mouse'), fixed.mouse[0], fixed.mouse[1]);
        gl.uniform2f(u('u_orbit'), fixed.orbit[0], fixed.orbit[1]);
        gl.uniform1f(u('u_intensity'), fixed.intensity);
        gl.uniform1f(u('u_scale'), fixed.scale);
        gl.uniform1i(u('u_scene'), sceneIdx);
        gl.viewport(0, 0, w, h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Array.from(px);
      };

      const out: Record<string, { maxDiff: number; meanDiff: number; lit: number; error?: string }> = {};
      for (const [id, idx] of scenes) {
        const a = draw(playerFrag, 'u_res', idx);
        const b = draw(studioFrag, 'u_resolution', idx);
        if (typeof a === 'string' || typeof b === 'string') {
          out[id] = { maxDiff: -1, meanDiff: -1, lit: 0, error: `${typeof a === 'string' ? 'player: ' + a : ''} ${typeof b === 'string' ? 'studio: ' + b : ''}` };
          continue;
        }
        let max = 0;
        let sum = 0;
        let lit = 0;
        for (let i = 0; i < a.length; i += 4) {
          for (let c = 0; c < 3; c++) {
            const d = Math.abs(a[i + c] - b[i + c]);
            max = Math.max(max, d);
            sum += d;
          }
          if (a[i] + a[i + 1] + a[i + 2] > 30) lit++;
        }
        out[id] = { maxDiff: max, meanDiff: sum / (w * h * 3), lit: lit / (w * h) };
      }
      return { scenes: out };
    },
    { studioFrag: SCENE_FRAG, scenes: SCENES, fixed: FIXED, w: W, h: H }
  );

  expect('error' in result ? result.error : '').toBe('');
  if (!('scenes' in result)) return;
  for (const [id] of SCENES) {
    const r = result.scenes[id];
    expect(r.error, id).toBeUndefined();
    // The scene is really drawn (not a black frame / not the humanoid fallback) ...
    expect(r.lit, `${id} lit fraction`).toBeGreaterThan(0.2);
    // ... and matches the Studio shader: same maths, same driver, so at most 1/255 of rounding.
    expect(r.maxDiff, `${id} max channel diff (mean ${r.meanDiff}, lit ${r.lit})`).toBeLessThanOrEqual(1);
  }
});
