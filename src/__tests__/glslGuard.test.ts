// @vitest-environment jsdom
/**
 * Unit tests for GLSL static guard, WebGL info-log line mapping, TS/MJS parity
 * (`src/engine/glslGuard.ts` <-> `packages/mcp-bridge/glsl-guard.mjs`), and
 * `AsciiWebGLEngine.compileCustomShader` guard integration (Piano v10 F2, ADR-018).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_GLSL_BYTES,
  MAX_LOOP_ITERATIONS,
  WARN_LOOP_ITERATIONS,
  parseGlslInfoLogLine,
  stripGlslComments,
  utf8ByteLength,
  validateGlslSource,
  type GlslGuardResult,
} from '../engine/glslGuard';
import { DEFAULT_CONFIG, DEFAULT_GLSL_SHADER } from '../data/presets';
import { GLSL_STARTER_PRESETS } from '../data/templates';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { installFakeCanvasEnv, type FakeEnv } from './helpers/fakeWebGL';

interface MjsGuardModule {
  MAX_GLSL_BYTES: number;
  MAX_LOOP_ITERATIONS: number;
  WARN_LOOP_ITERATIONS: number;
  utf8ByteLength: (source: string) => number;
  stripGlslComments: (source: string) => string;
  validateGlslSource: (code: string) => GlslGuardResult;
  parseGlslInfoLogLine: (infoLog: string, headerLineOffset?: number) => number | null;
}

const loadMjsGuard = (): Promise<MjsGuardModule> => {
  const specifier = '../../packages/mcp-bridge/glsl-guard.mjs';
  return import(/* @vite-ignore */ specifier) as Promise<MjsGuardModule>;
};

const MINIMAL_OK = 'void mainImage(out vec4 fragColor, in vec2 fragCoord) { fragColor = vec4(1.0); }';

describe('glslGuard: size cap, empty input, and comment stripping', () => {
  it('rejects empty, whitespace-only, and non-string inputs on line 1', () => {
    expect(validateGlslSource('')).toEqual({
      ok: false,
      error: 'GLSL shader source cannot be empty.',
      line: 1,
      warnings: [],
    });
    expect(validateGlslSource('   \n\t  ')).toEqual({
      ok: false,
      error: 'GLSL shader source cannot be empty.',
      line: 1,
      warnings: [],
    });
    expect(validateGlslSource(null as unknown as string).ok).toBe(false);
  });

  it('enforces the 32 KB (32768 UTF-8 bytes) size cap accurately including multi-byte UTF-8', () => {
    const padPrefix = `${MINIMAL_OK}\n// `;
    const exactRemaining = MAX_GLSL_BYTES - utf8ByteLength(padPrefix);
    const exactOk = padPrefix + 'a'.repeat(exactRemaining);
    expect(utf8ByteLength(exactOk)).toBe(MAX_GLSL_BYTES);
    expect(validateGlslSource(exactOk)).toEqual({ ok: true, error: null, line: null, warnings: [] });

    const oneOver = `${exactOk}a`;
    expect(utf8ByteLength(oneOver)).toBe(MAX_GLSL_BYTES + 1);
    const overRes = validateGlslSource(oneOver);
    expect(overRes.ok).toBe(false);
    expect(overRes.line).toBe(1);
    expect(overRes.error).toContain('32 KB');

    // Multi-byte UTF-8 characters (4-byte emoji): string length < 32768 but UTF-8 bytes > 32768
    const emojiComment = `${MINIMAL_OK}\n// ${'🔥'.repeat(9000)}`;
    expect(emojiComment.length).toBeLessThan(MAX_GLSL_BYTES);
    expect(utf8ByteLength(emojiComment)).toBeGreaterThan(MAX_GLSL_BYTES);
    expect(validateGlslSource(emojiComment).ok).toBe(false);
  });

  it('strips // and /* ... */ comments while preserving exact 1-based line numbers', () => {
    const src = [
      '// #version 300 es',
      '/* block comment with',
      '   while (true) {}',
      '   #extension GL_EXT_frag_depth : enable */',
      '#pragma optimize(off)',
      MINIMAL_OK,
    ].join('\n');
    const stripped = stripGlslComments(src);
    expect(stripped.split('\n')).toHaveLength(6);
    expect(stripped).not.toContain('while');
    expect(stripped).not.toContain('#version');

    const res = validateGlslSource(src);
    expect(res.ok).toBe(false);
    expect(res.line).toBe(5);
    expect(res.error).toContain('#pragma');

    // Unclosed block comment is handled cleanly without hanging
    const unclosed = `${MINIMAL_OK}\n/* unclosed comment\nwhile (true) {}`;
    expect(validateGlslSource(unclosed).ok).toBe(true);
  });
});

describe('glslGuard: preprocessor directives', () => {
  it.each([
    ['#extension GL_OES_standard_derivatives : enable', '#extension', 2],
    ['  #version 300 es', '#version', 2],
    ['# pragma debug(on)', '#pragma', 2],
    ['#EXTENSION foo : require', '#extension', 2],
  ])('rejects banned directive %s with exact line number', (directive, expectedTag, expectedLine) => {
    const code = `// header\n${directive}\n${MINIMAL_OK}`;
    const res = validateGlslSource(code);
    expect(res.ok).toBe(false);
    expect(res.line).toBe(expectedLine);
    expect(res.error).toContain(expectedTag);
  });

  it('allows safe #define @slider and conditional directives', () => {
    const code = [
      '#define SPEED 1.5 // @slider 0.1 4.0',
      '#ifdef SPEED',
      MINIMAL_OK,
      '#endif',
    ].join('\n');
    expect(validateGlslSource(code)).toEqual({ ok: true, error: null, line: null, warnings: [] });
  });
});

describe('glslGuard: loops (while, do-while, bounded/unbounded for)', () => {
  it('rejects while and do-while loops with exact 1-based line numbers', () => {
    const whileCode = `void mainImage(out vec4 c, in vec2 p) {\n  float x = 0.0;\n  while (x < 10.0) { x += 1.0; }\n  c = vec4(x);\n}`;
    const whileRes = validateGlslSource(whileCode);
    expect(whileRes.ok).toBe(false);
    expect(whileRes.line).toBe(3);
    expect(whileRes.error).toContain('while');

    const doCode = `void mainImage(out vec4 c, in vec2 p) {\n  float x = 0.0;\n  do {\n    x += 1.0;\n  } while (x < 10.0);\n  c = vec4(x);\n}`;
    const doRes = validateGlslSource(doCode);
    expect(doRes.ok).toBe(false);
    expect(doRes.line).toBe(3);
    expect(doRes.error).toContain('do-while');
  });

  it('does not false-positive on identifiers containing "do" or "while"', () => {
    const code = `void mainImage(out vec4 c, in vec2 p) {\n  float shadow = dot(p, p);\n  float meanwhile = shadow * 0.5;\n  c = vec4(meanwhile);\n}`;
    expect(validateGlslSource(code)).toEqual({ ok: true, error: null, line: null, warnings: [] });
  });

  it('allows standard constant-bounded for loops up to 256 iterations', () => {
    const validLoops = [
      'for (int i = 0; i < 64; i++) { acc += 0.01; }',
      'for (float i = 0.0; i < 10.0; i += 1.0) { acc += 0.01; }',
      'for (int i = 32; i > 0; i--) { acc += 0.01; }',
      'for (int i = 32; i >= 0; i -= 2) { acc += 0.01; }',
      'for (int i = 0; 16 > i; ++i) { acc += 0.01; }',
      'for (int i = 0; i < int(32); i = i + 2) { acc += 0.01; }',
      'for (int i = 0; i < 10; i = 1 + i) { acc += 0.01; }',
      'for (int i = 10; i > 0; i = i - 2) { acc += 0.01; }',
      'for (int i = 0; i != 10; i += 2) { acc += 0.01; }',
      'for (mediump int i = 0; i < 8; i++) { acc += 0.01; }',
      'int j; for (j = 0; j < 8; j++) { acc += 0.01; }',
      'for (int i = 10; i < 5; i++) { acc += 0.01; }', // 0 iterations
      'for (int i = 5; i > 10; i--) { acc += 0.01; }', // 0 iterations
      'for (int i = 0; i != 0; i++) { acc += 0.01; }', // 0 iterations
    ];
    for (const loop of validLoops) {
      const code = `void mainImage(out vec4 c, in vec2 p) { float acc = 0.0; ${loop} c = vec4(acc); }`;
      expect(validateGlslSource(code), loop).toEqual({ ok: true, error: null, line: null, warnings: [] });
    }

    // Boundary: exactly 256 iterations allowed (with > 64 warning)
    const maxOk = validateGlslSource(
      `void mainImage(out vec4 c, in vec2 p) {\n  float a = 0.0;\n  for (int i = 0; i < ${MAX_LOOP_ITERATIONS}; i++) { a += 0.001; }\n  c = vec4(a);\n}`
    );
    expect(maxOk.ok).toBe(true);
    expect(maxOk.warnings).toHaveLength(1);
    expect(maxOk.warnings[0]).toContain('Line 3');
    expect(maxOk.warnings[0]).toContain(`${MAX_LOOP_ITERATIONS}`);
  });

  it.each([
    ['for (;;)', 'constant numeric value'],
    ['for (int i = 0; i < n; i++)', 'constant numeric bound'],
    ['for (int i = k; i < 10; i++)', 'constant numeric value'],
    ['for (int i = 0; i < 257; i++)', 'maximum of 256'],
    ['for (int i = 0; i <= 256; i++)', 'maximum of 256'],
    ['for (int i = 0; i < 10; i--)', 'does not converge'],
    ['for (int i = 10; i > 0; i++)', 'does not converge'],
    ['for (int i = 0; i < 10; i += 0)', 'does not converge'],
    ['for (int i = 0; i != 10; i += 3)', 'does not converge'],
    ['for (int i = 0; j < 10; i++)', 'compare "i"'],
    ['for (int i = 0; i < 10; j++)', 'update "i"'],
    ['for (int i = 0; i < 10)', 'explicit constant init'],
    ['for (int i = 0; i < 10; i++', 'unclosed parenthesis'],
  ])('rejects invalid or unsafe loop "%s" with exact line number', (loopHeader, expectedMsg) => {
    const code = `void mainImage(out vec4 c, in vec2 p) {\n  float a = 0.0;\n  ${loopHeader} { a += 0.1; }\n  c = vec4(a);\n}`;
    const res = validateGlslSource(code);
    expect(res.ok, loopHeader).toBe(false);
    expect(res.line, loopHeader).toBe(3);
    expect(res.error, loopHeader).toContain(expectedMsg);
  });
});

describe('glslGuard: recursion detection and non-fatal warnings', () => {
  it('detects direct recursion with function name and definition line', () => {
    const code = [
      '// helper',
      'float fact(float n) {',
      '  if (n <= 1.0) return 1.0;',
      '  return n * fact(n - 1.0);',
      '}',
      MINIMAL_OK,
    ].join('\n');
    const res = validateGlslSource(code);
    expect(res.ok).toBe(false);
    expect(res.line).toBe(2);
    expect(res.error).toContain('Direct recursion');
    expect(res.error).toContain('fact');
  });

  it('detects 2-node and 3-node mutual recursion with cycle names and line number', () => {
    const mutual2 = [
      'float b(float x);',
      'float a(float x) { return b(x); }',
      'float b(float x) { return a(x); }',
      MINIMAL_OK,
    ].join('\n');
    const res2 = validateGlslSource(mutual2);
    expect(res2.ok).toBe(false);
    expect(res2.line).toBe(2);
    expect(res2.error).toContain('Mutual recursion');
    expect(res2.error).toContain('a -> b -> a');

    const mutual3 = [
      'float cFn(float x);',
      'float aFn(float x) { return bFn(x); }',
      'float bFn(float x) { return cFn(x); }',
      'float cFn(float x) { return aFn(x); }',
      MINIMAL_OK,
    ].join('\n');
    const res3 = validateGlslSource(mutual3);
    expect(res3.ok).toBe(false);
    expect(res3.error).toContain('aFn -> bFn -> cFn -> aFn');
  });

  it('allows non-recursive helper chains and void main(){}', () => {
    const chain = [
      'float leaf(float x) { return sin(x); }',
      'float mid(float x) { return leaf(x) * 0.5; }',
      'void mainImage(out vec4 c, in vec2 p) { c = vec4(mid(p.x)); }',
    ].join('\n');
    expect(validateGlslSource(chain)).toEqual({ ok: true, error: null, line: null, warnings: [] });
    expect(validateGlslSource('void main(){}')).toEqual({ ok: true, error: null, line: null, warnings: [] });
  });

  it('emits non-fatal warnings for > 64 loop iterations and unguarded pow(), never rejecting', () => {
    const code = [
      'void mainImage(out vec4 c, in vec2 p) {',
      '  float a = 0.0;',
      `  for (int i = 0; i < ${WARN_LOOP_ITERATIONS + 1}; i++) { a += 0.01; }`,
      '  float g = pow(a, 2.2);',
      '  float safe1 = pow(max(a, 0.0001), 2.2);',
      '  float safe2 = pow(2.0, a);',
      '  c = vec4(g + safe1 + safe2);',
      '}',
    ].join('\n');
    const res = validateGlslSource(code);
    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();
    expect(res.line).toBeNull();
    expect(res.warnings).toHaveLength(2);
    expect(res.warnings[0]).toContain('Line 3');
    expect(res.warnings[1]).toContain('Line 4');
    expect(res.warnings[1]).toContain('pow');
  });

  it('accepts DEFAULT_GLSL_SHADER and every built-in GLSL_STARTER_PRESETS with zero errors', () => {
    expect(validateGlslSource(DEFAULT_GLSL_SHADER).ok).toBe(true);
    for (const preset of GLSL_STARTER_PRESETS) {
      const res = validateGlslSource(preset.code);
      expect(res.ok, preset.id).toBe(true);
    }
  });
});

describe('glslGuard: parseGlslInfoLogLine', () => {
  it('parses standard ANGLE / Mesa / Safari / Firefox WebGL error log formats with header offset', () => {
    expect(parseGlslInfoLogLine('ERROR: 0:12: syntax error', 8)).toBe(4);
    expect(parseGlslInfoLogLine('0(14) : error C0000: undeclared identifier', 8)).toBe(6);
    expect(parseGlslInfoLogLine('0:9: type mismatch', 8)).toBe(1);
    expect(parseGlslInfoLogLine('line 10: bad token', 8)).toBe(2);
    expect(parseGlslInfoLogLine('ERROR: 0:3: header error', 8)).toBe(1);
    expect(parseGlslInfoLogLine('ERROR: 0:5: default offset')).toBe(5);
    expect(parseGlslInfoLogLine('generic link failure', 8)).toBeNull();
    expect(parseGlslInfoLogLine('', 8)).toBeNull();
  });
});

describe('glslGuard: exact TS <-> MJS parity (src/engine/glslGuard.ts vs packages/mcp-bridge/glsl-guard.mjs)', () => {
  it('matches constants, stripGlslComments, validateGlslSource, and parseGlslInfoLogLine identically', async () => {
    const mjs = await loadMjsGuard();
    expect(mjs.MAX_GLSL_BYTES).toBe(MAX_GLSL_BYTES);
    expect(mjs.MAX_LOOP_ITERATIONS).toBe(MAX_LOOP_ITERATIONS);
    expect(mjs.WARN_LOOP_ITERATIONS).toBe(WARN_LOOP_ITERATIONS);

    const vectors = [
      '',
      '   ',
      'void main(){}',
      MINIMAL_OK,
      DEFAULT_GLSL_SHADER,
      `${MINIMAL_OK}\n// ${'x'.repeat(MAX_GLSL_BYTES)}`,
      '// comment\n#version 300 es\nvoid mainImage(out vec4 c, in vec2 p){c=vec4(1.0);}',
      '/*\n#extension foo : enable\n*/\n#pragma bar\nvoid mainImage(out vec4 c, in vec2 p){c=vec4(1.0);}',
      'void mainImage(out vec4 c, in vec2 p){ while (true) {} }',
      'void mainImage(out vec4 c, in vec2 p){ do { c = vec4(1.0); } while (false); }',
      'void mainImage(out vec4 c, in vec2 p){ for (int i = 0; i < 64; i++) {} }',
      'void mainImage(out vec4 c, in vec2 p){ for (int i = 0; i < 100; i++) {} }',
      'void mainImage(out vec4 c, in vec2 p){ for (int i = 0; i < 300; i++) {} }',
      'void mainImage(out vec4 c, in vec2 p){ for (int i = 0; i < 10; i--) {} }',
      'float f(float x){ return f(x); }\nvoid mainImage(out vec4 c, in vec2 p){ c = vec4(f(1.0)); }',
      'float a(float x){ return b(x); }\nfloat b(float x){ return a(x); }',
      'void mainImage(out vec4 c, in vec2 p){ c = vec4(pow(p.x, 2.0)); }',
    ];

    for (const src of vectors) {
      expect(mjs.stripGlslComments(src)).toBe(stripGlslComments(src));
      expect(mjs.validateGlslSource(src)).toEqual(validateGlslSource(src));
    }

    const logVectors: Array<[string, number]> = [
      ['ERROR: 0:12: syntax error', 8],
      ['0(15) : error C0000: bad', 8],
      ['0:9: mismatch', 8],
      ['line 11: fail', 8],
      ['no line here', 8],
    ];
    for (const [log, offset] of logVectors) {
      expect(mjs.parseGlslInfoLogLine(log, offset)).toBe(parseGlslInfoLogLine(log, offset));
    }
  });
});

describe('AsciiWebGLEngine.compileCustomShader guard & diagnostics integration', () => {
  let env: FakeEnv | null = null;
  let engine: AsciiWebGLEngine | null = null;

  afterEach(() => {
    engine?.dispose();
    engine = null;
    env?.restore();
    env = null;
    vi.restoreAllMocks();
  });

  it('rejects hostile GLSL via static guard before calling gl.compileShader and preserves prior program', () => {
    env = installFakeCanvasEnv();
    engine = new AsciiWebGLEngine(env.canvas, { ...structuredClone(DEFAULT_CONFIG) });

    expect(engine.compileCustomShader(MINIMAL_OK)).toEqual({ ok: true, error: null, line: null });
    const compileCountBefore = env.gl.count('compileShader');

    const hostile = [
      'void mainImage(out vec4 fragColor, in vec2 fragCoord) {',
      '  while (true) {',
      '    fragColor = vec4(1.0);',
      '  }',
      '}',
    ].join('\n');
    const res = engine.compileCustomShader(hostile);
    expect(res.ok).toBe(false);
    expect(res.line).toBe(2);
    expect(res.error).toContain('while');
    // Static guard blocked compilation before touching WebGL!
    expect(env.gl.count('compileShader')).toBe(compileCountBefore);
  });

  it('maps WebGL fragment compile errors (ERROR: 0:<line> and 0(<line>)) accurately to user line numbers', () => {
    env = installFakeCanvasEnv({
      failCompileWhen: (s) =>
        s.includes('BAD_ANGLE')
          ? 'ERROR: 0:11: syntax error'
          : s.includes('BAD_NV')
            ? '0(12) : error C0000: undeclared identifier'
            : null,
    });
    engine = new AsciiWebGLEngine(env.canvas, { ...structuredClone(DEFAULT_CONFIG) });

    // buildCustomGlslFragmentShader prepends 8 header lines: 11 - 8 = 3, 12 - 8 = 4
    const r1 = engine.compileCustomShader('line1\nline2\nBAD_ANGLE');
    expect(r1).toEqual({ ok: false, error: 'ERROR: 0:11: syntax error', line: 3 });

    const r2 = engine.compileCustomShader('line1\nline2\nline3\nBAD_NV');
    expect(r2).toEqual({ ok: false, error: '0(12) : error C0000: undeclared identifier', line: 4 });
  });

  it('returns warnings when a valid shader triggers non-fatal guard warnings', () => {
    env = installFakeCanvasEnv();
    engine = new AsciiWebGLEngine(env.canvas, { ...structuredClone(DEFAULT_CONFIG) });

    const heavy = [
      'void mainImage(out vec4 fragColor, in vec2 fragCoord) {',
      '  float acc = 0.0;',
      '  for (int i = 0; i < 100; i++) { acc += 0.01; }',
      '  fragColor = vec4(pow(acc, 2.0));',
      '}',
    ].join('\n');
    const res = engine.compileCustomShader(heavy);
    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();
    expect(res.line).toBeNull();
    expect(res.warnings).toHaveLength(2);
  });
});
