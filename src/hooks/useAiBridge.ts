import { useEffect, useRef } from 'react';
import {
  GlyphArtAutomationHooks,
  installGlyphArtAiApi,
} from '../utils/aiAutomationApi';

/**
 * Installs `window.__GLYPHART__` and the allowlisted `postMessage` RPC bridge once on mount,
 * delegating every call through a ref-backed dispatcher that always reads fresh React state.
 */
export function useAiBridge(hooks: GlyphArtAutomationHooks): void {
  const hooksRef = useRef<GlyphArtAutomationHooks | null>(null);

  useEffect(() => {
    hooksRef.current = hooks;
  }, [hooks]);

  useEffect(() => {
    const requireHooks = (): GlyphArtAutomationHooks => {
      if (!hooksRef.current) {
        throw new Error('GlyphArt Studio hooks are not initialized yet.');
      }
      return hooksRef.current;
    };

    return installGlyphArtAiApi({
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
      capturePng: (options) => requireHooks().capturePng(options),
      captureSvg: (options) => requireHooks().captureSvg(options),
      captureTxt: () => requireHooks().captureTxt(),
      captureAnsi: (cols, rows, includeBg) =>
        requireHooks().captureAnsi(cols, rows, includeBg),
    });
  }, []);
}
