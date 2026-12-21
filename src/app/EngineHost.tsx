import { useEffect } from 'react';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import { activeSceneObject, type SceneState } from '../state/sceneStore';
import type { UiState } from '../state/uiStore';
import type { StudioRuntime } from './useStudioRuntime';
import type { ShaderErrorState } from './useShaderActions';
import { useDepthParallax } from './useDepthParallax';
import { useKineticReveal } from './useKineticReveal';

const selectConfig = (s: ConfigState) => s.config;
const selectSceneObjects = (s: SceneState) => s.sceneObjects;
/** Panels and modals that change the viewport size or cover it (resize / offscreen pause). */
const selectLayoutKey = (s: UiState) =>
  `${s.leftOpen}|${s.rightOpen}|${s.zenMode}|${s.workspaceMode}`;
// Every field, not the derived flag: the effect re-ran on each of these changes before (same calls).
const selectCoverKey = (s: UiState) =>
  `${s.workspaceMode}|${s.templatesOpen}|${s.assetLibraryOpen}|${s.exportOpen}`;
const selectGizmoMode = (s: UiState) => s.gizmoMode;

export interface EngineHostProps {
  runtime: StudioRuntime;
  /** Compile error of the custom shader restored at mount (a #preset or default config with GLSL). */
  onShaderError: (error: ShaderErrorState) => void;
}

/**
 * Owns the WebGL engine lifecycle and pushes store state into it (TD-001, Piano v9 M2). It is a
 * leaf component, not a hook of `App`, so a config change re-renders only this component (and the
 * panels that show the config), never `App`. The effects are the former `App` effects, in the
 * same order (mount, config, 3D objects, resize, offscreen pause, gizmo): the engine sees the same
 * calls in the same order (config_import_paths characterization snapshots).
 *
 * `App` renders it as its first child: child effects run before the parent's, so the engine exists
 * before any `App` effect (vision loop, automation bridge) can reach it, exactly as when these
 * effects were the first ones declared in `App`.
 */
export function EngineHost({ runtime, onShaderError }: EngineHostProps) {
  const { stores, canvasRef, engineRef } = runtime;
  const config = useStore(stores.config.store, selectConfig);
  const sceneObjects = useStore(stores.scene.store, selectSceneObjects);
  const layoutKey = useStore(stores.ui.store, selectLayoutKey);
  const coverKey = useStore(stores.ui.store, selectCoverKey);
  const gizmoMode = useStore(stores.ui.store, selectGizmoMode);

  // Mount WebGL Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const initial = stores.config.store.getState().config;
    const engine = new AsciiWebGLEngine(
      canvas,
      initial,
      stores.telemetry.actions.setFps,
      stores.audio.actions.setLevel,
      stores.telemetry.actions.setTelemetry
    );
    engineRef.current = engine;
    if (initial.customShader.code) {
      const res = engine.compileCustomShader(initial.customShader.code);
      if (!res.ok && res.error) onShaderError({ error: res.error, line: res.line });
    }
    engine.start();

    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(canvas);

    return () => {
      ro.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
    // Mount once: the engine lives as long as the App instance (as before the extraction).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config, engineRef]);

  useEffect(() => {
    engineRef.current?.syncSceneObjects3D(sceneObjects);
  }, [sceneObjects, engineRef]);

  useEffect(() => {
    const id = requestAnimationFrame(() => engineRef.current?.resize());
    return () => cancelAnimationFrame(id);
  }, [layoutKey, config.aspectRatio, engineRef]);

  // Pause WebGL2 GPU passes when the viewport is hidden behind Paint Pro or a fullscreen modal
  useEffect(() => {
    const ui = stores.ui.store.getState();
    const hiddenOrCovered =
      ui.workspaceMode === 'paint' || ui.templatesOpen || ui.assetLibraryOpen || ui.exportOpen;
    engineRef.current?.setPausedOffscreen(hiddenOrCovered);
  }, [coverKey, stores, engineRef]);

  // Sync active 3D Gizmo overlay to ThreeModelRenderer
  useEffect(() => {
    const activeObj = config.scene === 'model_3d' ? activeSceneObject(sceneObjects) : null;
    engineRef.current?.setGizmoState(activeObj ? activeObj.id : null, activeObj ? gizmoMode : 'off');
  }, [config.scene, sceneObjects, gizmoMode, engineRef]);

  // Optional text reveal (F5): after every existing effect, silent unless `kineticReveal` is set.
  useKineticReveal(engineRef, config);
  // Optional depth parallax of the uploaded image (F7): silent unless `depthParallax` > 0.
  useDepthParallax(engineRef, config, stores.depth);

  return null;
}
