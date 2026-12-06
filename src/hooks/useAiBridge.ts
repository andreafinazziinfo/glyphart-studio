import { useEffect, useRef } from 'react';
import {
  GlyphForgeAutomationHooks,
  installGlyphForgeAiApi,
} from '../utils/aiAutomationApi';

/**
 * Installs `window.__GLYPHFORGE__` and the allowlisted `postMessage` RPC bridge once on mount,
 * delegating every call through a ref-backed dispatcher that always reads fresh React state.
 */
export function useAiBridge(hooks: GlyphForgeAutomationHooks): void {
  const hooksRef = useRef<GlyphForgeAutomationHooks | null>(null);

  useEffect(() => {
    hooksRef.current = hooks;
  }, [hooks]);

  useEffect(() => {
    const requireHooks = (): GlyphForgeAutomationHooks => {
      if (!hooksRef.current) {
        throw new Error('GlyphForge Studio hooks are not initialized yet.');
      }
      return hooksRef.current;
    };

    return installGlyphForgeAiApi({
      getState: () => requireHooks().getState(),
      setConfig: (patch) => requireHooks().setConfig(patch),
      setWorkspace: (mode) => requireHooks().setWorkspace(mode),
      applyTemplate: (templateId) => requireHooks().applyTemplate(templateId),
      selectSculpture: (sculptureId) => requireHooks().selectSculpture(sculptureId),
      add3DObject: (obj) => requireHooks().add3DObject(obj),
      setSceneObjects: (objects) => requireHooks().setSceneObjects(objects),
      extrudeSvg: (name, svgMarkup, color) => requireHooks().extrudeSvg(name, svgMarkup, color),
      setGlslShader: (code, enable) => requireHooks().setGlslShader(code, enable),
      setLayers: (layers) => requireHooks().setLayers(layers),
      setKeyframes: (nextKeyframes, duration) =>
        requireHooks().setKeyframes(nextKeyframes, duration),
      loadGlyphProject: (rawJson) => requireHooks().loadGlyphProject(rawJson),
      exportGlyphProject: () => requireHooks().exportGlyphProject(),
      capturePng: () => requireHooks().capturePng(),
      captureSvg: () => requireHooks().captureSvg(),
      captureTxt: () => requireHooks().captureTxt(),
      captureAnsi: (cols, rows, includeBg) =>
        requireHooks().captureAnsi(cols, rows, includeBg),
    });
  }, []);
}
