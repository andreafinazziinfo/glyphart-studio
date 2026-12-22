import { useEffect, useRef } from 'react';
import { loadAutomationCatalog } from '../app/automationCatalog';
import {
  prepareAutomationReady,
  resetAutomationReady,
  signalAutomationReady,
  takeBufferedRpcMessages,
} from '../app/automationReady';
import type { GlyphArtAutomationHooks } from '../utils/aiAutomationApi';
import { logger } from '../utils/logger';

/**
 * Installs `window.__GLYPHART__` and the allowlisted `postMessage` RPC bridge once on mount (after the
 * on-demand API chunk and the template/sculpture catalogs have loaded, so they stay out of the initial JS;
 * clients await `window.__GLYPHART_READY__` or the `glyphart:ready` event, see src/app/automationReady.ts), delegating every call through a ref-backed dispatcher that always reads fresh React state.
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

    prepareAutomationReady();
    let disposed = false;
    let uninstall: (() => void) | undefined;
    void Promise.all([import('../utils/aiAutomationApi'), loadAutomationCatalog()]).then(
      ([{ installGlyphArtAiApi, getPostMessageAllowedOrigins }]) => {
        if (disposed) return;
        const removeApi = installGlyphArtAiApi({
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
          setKeyframes: (nextKeyframes, duration) => requireHooks().setKeyframes(nextKeyframes, duration),
          loadGlyphProject: (rawJson) => requireHooks().loadGlyphProject(rawJson),
          exportGlyphProject: () => requireHooks().exportGlyphProject(),
          capturePng: (options) => requireHooks().capturePng(options),
          captureSvg: (options) => requireHooks().captureSvg(options),
          captureTxt: () => requireHooks().captureTxt(),
          captureAnsi: (cols, rows, includeBg) => requireHooks().captureAnsi(cols, rows, includeBg),
          isExportPipelineBusy: () => requireHooks().isExportPipelineBusy?.() ?? false,
          onExportStatusChange: (running, cancel) => requireHooks().onExportStatusChange?.(running, cancel),
          renderExport: (request, onProgress, signal) => {
            const render = requireHooks().renderExport;
            return render ? render(request, onProgress, signal) : Promise.resolve(null);
          },
          captureCellGridJson: (request) => requireHooks().captureCellGridJson?.(request) ?? null,
          setDepthMap: (map, beforeApply) => requireHooks().setDepthMap?.(map, beforeApply),
          getDepthState: () => {
            const read = requireHooks().getDepthState;
            if (!read) throw new Error('Depth is not available in this Studio.');
            return read();
          },
        }, { pendingMessages: takeBufferedRpcMessages() });
        uninstall = () => {
          removeApi();
          resetAutomationReady();
        };
        const api = window.__GLYPHART__;
        // TD-051: Promise, DOM event and postMessage to the embedding page (allowed origins only).
        if (api) signalAutomationReady(api, [window.location.origin, ...getPostMessageAllowedOrigins()]);
      }
    ).catch((err: unknown) => {
      logger.scope('api').warn('The automation API could not be loaded', err);
    });

    return () => {
      disposed = true;
      uninstall?.();
    };
  }, []);
}
