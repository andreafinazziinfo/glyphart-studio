import { useMemo } from 'react';
import { useAiBridge } from '../hooks/useAiBridge';
import { getLoadedCatalog } from './automationCatalog';
import { hasDepthParallax } from '../depth/presenter';
import { usePauseOnReducedMotion } from '../hooks/usePrefersReducedMotion';
import type { SceneObject3D } from '../types/studio';
import type { GlyphArtAutomationHooks } from '../utils/aiAutomationApi';
import type { CellGridFrameRequest } from '../utils/automationGridDepth';
import { sanitizeStudioConfigPatch } from '../utils/configValidation';
import { normalizeTimeline } from '../utils/projectCodec';
import type { ExportActions } from './useExportActions';
import type { ProjectIO } from './useProjectIO';
import type { SceneAssetActions } from './useSceneAssetActions';
import type { ShaderActions } from './useShaderActions';
import type { StudioRuntime } from './useStudioRuntime';

/** Fills the defaults of an object requested by automation (`add3DObject`). */
export function createAutomationObject(
  obj: Partial<SceneObject3D>,
  now = Date.now(),
  random = Math.random
): SceneObject3D {
  return {
    id: obj.id ?? `obj_${now}_${Math.floor(random() * 1000)}`,
    name: obj.name ?? 'AI 3D Object',
    kind: obj.kind ?? 'torus',
    position: obj.position ?? [0, 0, 0],
    rotation: obj.rotation ?? [0, 0, 0],
    scale: obj.scale ?? [1, 1, 1],
    color: obj.color ?? '#38bdf8',
    emissive: obj.emissive ?? true,
    text: obj.text,
    svgMarkup: obj.svgMarkup,
    extrudeDepth: obj.extrudeDepth,
    roughness: obj.roughness ?? 0.25,
    metalness: obj.metalness ?? 0.65,
    autoSpin: obj.autoSpin ?? 0.4,
    visible: obj.visible ?? true,
  };
}

export interface StudioAutomationDeps {
  shader: Pick<ShaderActions, 'setGlslShader'>;
  project: Pick<ProjectIO, 'applyTemplate' | 'loadGlyphRaw' | 'buildCurrentGlyphProject'>;
  assets: Pick<SceneAssetActions, 'onSelectSculpture' | 'onAddSvg3D'>;
  /** Download-free Export Center renders behind exportMp4 / exportWebmAlpha / exportPngSequence (API 5.7.0). */
  exports: Pick<ExportActions, 'render'>;
}

/**
 * Builds the automation hooks behind `window.__GLYPHART__` and the postMessage / relay RPC.
 * Every hook reads the stores at call time, never render state: several calls in one tick (Copilot
 * plans, relay batches, scripts) see each other's writes (TD-032 for the config, TD-034 for scene
 * objects, timeline and workspace). `useAiBridge` swaps the hooks after commit, so a hook that
 * closed over render state would be one render late.
 */
export function useAutomationHooks(runtime: StudioRuntime, deps: StudioAutomationDeps): GlyphArtAutomationHooks {
  const { stores, engineRef, latestConfig, updateConfig } = runtime;
  const { setGlslShader } = deps.shader;
  const { applyTemplate, loadGlyphRaw, buildCurrentGlyphProject } = deps.project;
  const { onSelectSculpture, onAddSvg3D } = deps.assets;
  const exportRender = deps.exports.render;
  return useMemo<GlyphArtAutomationHooks>(
    () => ({
      getState: () => {
        const { keyframes, duration } = stores.timeline.store.getState();
        return {
          workspace: stores.ui.store.getState().workspaceMode,
          config: latestConfig(),
          sceneObjects: stores.scene.store.getState().sceneObjects,
          keyframes,
          timelineDuration: duration,
          gpuTelemetry: stores.telemetry.store.getState().telemetry,
        };
      },
      setConfig: (patch) => {
        // Untrusted channel (postMessage / live relay): validate, then merge nested objects.
        const clean = sanitizeStudioConfigPatch(patch);
        const cur = latestConfig();
        updateConfig({
          ...clean,
          ...(clean.pose ? { pose: { ...cur.pose, ...clean.pose } } : {}),
          ...(clean.overlay ? { overlay: { ...cur.overlay, ...clean.overlay } } : {}),
          ...(clean.audioRouting ? { audioRouting: { ...cur.audioRouting, ...clean.audioRouting } } : {}),
          ...(clean.customShader ? { customShader: { ...cur.customShader, ...clean.customShader } } : {}),
        });
      },
      setWorkspace: (mode) => stores.ui.actions.switchWorkspace(mode),
      applyTemplate: (templateId) => {
        const tpl = getLoadedCatalog()?.templates.find((item) => item.id === templateId);
        if (!tpl) return false;
        applyTemplate(tpl);
        return true;
      },
      selectSculpture: (sculptureId) => {
        const sc = getLoadedCatalog()?.sculptures.find((s) => s.id === sculptureId);
        if (!sc) return false;
        onSelectSculpture(sc.id, sc.name);
        return true;
      },
      add3DObject: (obj) => {
        const nextObj = createAutomationObject(obj);
        stores.scene.actions.addSceneObject(nextObj);
        updateConfig({
          scene: 'model_3d',
          customShader: { ...latestConfig().customShader, enabled: false },
        });
        return nextObj;
      },
      setSceneObjects: (objects) => stores.scene.actions.setSceneObjects(objects),
      extrudeSvg: (name, svgMarkup, color) => {
        onAddSvg3D(name, svgMarkup, color ?? latestConfig().colors[1] ?? '#38bdf8');
        return true;
      },
      setGlslShader: (code, enable = true) => setGlslShader(code, enable),
      setLayers: (layers) => updateConfig({ layers: sanitizeStudioConfigPatch({ layers }).layers ?? [] }),
      setKeyframes: (nextKeyframes, duration) => {
        // Relay / Copilot / postMessage input is untrusted: same normalizer as the .glyph import.
        const next = normalizeTimeline({
          duration: duration ?? stores.timeline.store.getState().duration,
          keyframes: nextKeyframes,
        });
        stores.timeline.actions.setKeyframes(next.keyframes);
        if (typeof duration === 'number') stores.timeline.actions.setDuration(next.duration);
      },
      loadGlyphProject: (rawJson) => {
        const err = loadGlyphRaw(rawJson);
        return err ? { ok: false, error: err } : { ok: true };
      },
      exportGlyphProject: () => buildCurrentGlyphProject(),
      // Captures wait for the on-demand 3D chunk (ADR-007), so they return a Promise.
      capturePng: async (options) => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.capturePNG(options) ?? null;
      },
      captureSvg: async (options) => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.captureAsciiFrame('svg', options) ?? null;
      },
      captureTxt: async () => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.captureAsciiFrame('txt') ?? null;
      },
      captureAnsi: async (cols = 80, rows = 32, includeBg = true) => {
        await engineRef.current?.whenAssetsReady();
        const grid = engineRef.current?.captureAsciiGrid(cols, rows);
        if (!grid) return null;
        const { frameToAnsi24Bit } = await import('../utils/ansiAndZipExporter');
        return frameToAnsi24Bit(grid, includeBg);
      },
      captureCellGridJson: async (request: CellGridFrameRequest | null) => {
        if (request) return exportRender.cellGridFrame(request.frame, request.fps, request.timeoutMs);
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.captureCellGridJson() ?? null;
      },
      setDepthMap: async (map, beforeApply) => {
        const { applyApiDepthMap } = await import('./automationDepth');
        await applyApiDepthMap(stores.depth, map, beforeApply);
      },
      getDepthState: () => {
        const cfg = latestConfig();
        const { session } = stores.depth;
        const source = session.original();
        return {
          hasSource: source !== null,
          source: source ? { width: source.width, height: source.height } : null,
          kind: session.kind(),
          active: source !== null && hasDepthParallax(cfg),
          depthParallax: cfg.depthParallax ?? 0,
          depthMotion: cfg.depthMotion ?? 'sway',
          depthInvert: cfg.depthInvert === true,
        };
      },
      // Same pipeline as the Export Center buttons; the API runner adds caps, timeout and cancel.
      isExportPipelineBusy: () => exportRender.isBusy(),
      onExportStatusChange: (running, cancel) => {
        stores.exports.setApiExportCancel(cancel);
        stores.exports.setApiExporting(
          running
            ? {
                active: true,
                format: running.format,
                progress: running.progress,
                exportId: running.exportId,
                aborting: running.aborting,
              }
            : null
        );
      },
      renderExport: (request, onProgress, signal) => {
        if (request.format === 'mp4') return exportRender.mp4(request.durationSec, request.fps, onProgress, signal);
        if (request.format === 'webm-alpha') {
          return exportRender.webmAlpha(request.durationSec, request.fps, onProgress, signal);
        }
        return exportRender.pngZip(
          request.durationSec,
          request.fps,
          onProgress,
          signal,
          request.transparent ? { transparent: true } : undefined
        );
      },
    }),
    [
      stores,
      engineRef,
      latestConfig,
      updateConfig,
      setGlslShader,
      applyTemplate,
      loadGlyphRaw,
      buildCurrentGlyphProject,
      onSelectSculpture,
      onAddSvg3D,
      exportRender,
    ]
  );
}

/**
 * Automation bridge of `App` (window.__GLYPHART__ + structured postMessage RPC) and the
 * prefers-reduced-motion autoplay guard. Called once per `App` render (app_render_rate counts it).
 */
export function useStudioAutomation(runtime: StudioRuntime, deps: StudioAutomationDeps): void {
  const hooks = useAutomationHooks(runtime, deps);
  useAiBridge(hooks);
  // prefers-reduced-motion: do not autoplay the canvas (the user can still press play).
  usePauseOnReducedMotion(() => runtime.updateConfig({ playing: false }, false));
}
