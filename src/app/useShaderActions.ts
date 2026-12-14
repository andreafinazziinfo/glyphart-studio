import { useCallback, useMemo, useState } from 'react';
import { t } from '../i18n/i18n';
import type { StudioRuntime } from './useStudioRuntime';

export interface ShaderErrorState {
  error: string;
  line: number | null;
}

/** Result of `AsciiWebGLEngine.compileCustomShader`. */
export interface ShaderCompileResult {
  ok: boolean;
  compiled?: boolean;
  error: string | null;
  line: number | null;
  warnings?: string[];
}

export interface ShaderActions {
  glslError: ShaderErrorState | null;
  setGlslError: (error: ShaderErrorState | null) => void;
  /**
   * Compiles the custom shader of a config that was just applied (.glyph, template) when it is
   * enabled, and shows or clears the compile error. No-op when the shader is off or empty.
   */
  compileAppliedShader: (shader: { enabled: boolean; code: string }) => void;
  /** GLSL Lab "compile": engine compile + error state (does not touch the config). */
  compileCustomShader: (code: string) => void;
  /** A #preset= link carried custom GLSL: compile/enable it only after an explicit user click. */
  enablePendingShader: () => void;
  dismissPendingShader: () => void;
  /** Automation `setGlslShader`: compile, then enable (or report the error). */
  setGlslShader: (code: string, enable?: boolean) => ShaderCompileResult;
  /** GLSL Lab editor callbacks. */
  lab: {
    onChangeCode: (code: string) => void;
    onUniformChange: (uniforms: Record<string, number>) => void;
    onToggleEnabled: (enabled: boolean) => void;
    onCompileNow: (code: string) => void;
  };
}

/**
 * Custom GLSL / Shadertoy domain of `App` (TD-001, Piano v9 M2): compile error state, the pending
 * #preset shader banner and the GLSL Lab callbacks. Config is read at call time (TD-032).
 */
export function useShaderActions(runtime: StudioRuntime): ShaderActions {
  const { stores, engineRef, latestConfig, updateConfig } = runtime;
  const [glslError, setGlslError] = useState<ShaderErrorState | null>(null);

  const compileAppliedShader = useCallback(
    (shader: { enabled: boolean; code: string }) => {
      if (!shader.enabled || !shader.code) return;
      const res = engineRef.current?.compileCustomShader(shader.code);
      if (res && !res.ok) {
        setGlslError({ error: res.error ?? t('app.glslError'), line: res.line });
      } else {
        setGlslError(null);
      }
    },
    [engineRef]
  );

  const compileCustomShader = useCallback(
    (code: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const res = engine.compileCustomShader(code);
      if (res.ok) {
        setGlslError(null);
      } else {
        setGlslError({ error: res.error ?? t('app.glslCompileError'), line: res.line });
      }
    },
    [engineRef]
  );

  const enablePendingShader = useCallback(() => {
    const pendingShaderCode = stores.config.store.getState().pendingShaderCode;
    if (!pendingShaderCode) return;
    const res = engineRef.current?.compileCustomShader(pendingShaderCode);
    if (res && !res.ok) {
      setGlslError({ error: res.error ?? t('app.glslError'), line: res.line });
    } else {
      setGlslError(null);
      updateConfig({
        customShader: { ...latestConfig().customShader, code: pendingShaderCode, enabled: true },
      });
    }
    stores.config.actions.setPendingShaderCode(null);
  }, [stores, engineRef, latestConfig, updateConfig]);

  const dismissPendingShader = useCallback(
    () => stores.config.actions.setPendingShaderCode(null),
    [stores]
  );

  const setGlslShader = useCallback(
    (code: string, enable = true): ShaderCompileResult => {
      const engine = engineRef.current;
      const res: ShaderCompileResult = engine
        ? engine.compileCustomShader(code)
        : { ok: true, compiled: false, error: null, line: null };
      if (res.ok) {
        setGlslError(null);
        updateConfig({ customShader: { ...latestConfig().customShader, code, enabled: enable } });
      } else {
        setGlslError({ error: res.error ?? t('app.glslError'), line: res.line });
      }
      if (!res.ok && res.compiled === undefined) {
        return { ...res, compiled: false };
      }
      return res;
    },
    [engineRef, latestConfig, updateConfig]
  );

  const lab = useMemo(
    () => ({
      onChangeCode: (code: string) =>
        updateConfig({ customShader: { ...latestConfig().customShader, code } }, false),
      onUniformChange: (uniforms: Record<string, number>) => {
        engineRef.current?.setCustomShaderUniforms(uniforms);
      },
      onToggleEnabled: (enabled: boolean) => {
        const shader = latestConfig().customShader;
        updateConfig({ customShader: { ...shader, enabled } });
        if (enabled) compileCustomShader(shader.code);
      },
      onCompileNow: (code: string) => {
        compileCustomShader(code);
        const shader = latestConfig().customShader;
        if (!shader.enabled) {
          updateConfig({ customShader: { ...shader, code, enabled: true } });
        }
      },
    }),
    [engineRef, latestConfig, updateConfig, compileCustomShader]
  );

  return {
    glslError,
    setGlslError,
    compileAppliedShader,
    compileCustomShader,
    enablePendingShader,
    dismissPendingShader,
    setGlslShader,
    lab,
  };
}
