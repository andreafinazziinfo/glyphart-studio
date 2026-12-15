import type React from 'react';
import { useRef, type MutableRefObject } from 'react';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { t } from '../i18n/i18n';
import { useAppStores } from '../state/appStores';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import { activeSceneObject, type SceneState } from '../state/sceneStore';
import type { UiState } from '../state/uiStore';
import type { AspectRatioId, WorkspaceMode } from '../types/studio';
import { useViewportKeyboard, VIEWPORT_KEYS_HINT_ID } from './viewportKeyboard';
import { ThreeLoadingBadge } from './ThreeLoadingBadge';
import { VIEWPORT_SUMMARY_ID, ViewportDescription } from './ViewportDescription';
import { GizmoModeToolbar, LiveTelemetryHud, LockscreenSafeAreaOverlay, ZenExitButton } from './ViewportOverlays';

const ASPECT_CLASSES: Record<AspectRatioId, string> = {
  full: 'w-full h-full',
  '16:9': 'aspect-video max-w-full max-h-full w-full',
  '21:9': 'aspect-[21/9] max-w-full max-h-full w-full',
  '32:9': 'aspect-[32/9] max-w-full max-h-full w-full',
  '1:1': 'aspect-square max-w-full max-h-full h-full',
  '9:16': 'aspect-[9/16] max-w-full max-h-full h-full',
  '9:19.5': 'aspect-[9/19.5] max-w-full max-h-full h-full',
};

const selectConfig = (s: ConfigState) => s.config;
const selectHasSceneObjects = (s: SceneState) => s.sceneObjects.length > 0;
const selectGizmoMode = (s: UiState) => s.gizmoMode;
const selectShowTelemetry = (s: UiState) => s.showTelemetry;
const selectShowLockscreenGuide = (s: UiState) => s.showLockscreenGuide;

export interface StudioViewportProps {
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  engineRef: MutableRefObject<AsciiWebGLEngine | null>;
  workspaceMode: WorkspaceMode;
  zenMode: boolean;
}

function mainClass(workspaceMode: WorkspaceMode, zenMode: boolean): string {
  if (zenMode) return 'flex-1 min-w-0';
  if (workspaceMode === 'paint') return 'hidden';
  if (workspaceMode === 'nodes' || workspaceMode === 'glsl') return 'flex-1 min-w-[300px]';
  return 'flex-1 min-w-0';
}

/**
 * Pointer handling of the canvas: 360° drag orbit, or the per-axis 3D gizmo drag when a scene object
 * is active in `model_3d` (TD-001, Piano v9 M2: moved verbatim from `App`).
 */
function useViewportPointer(
  engineRef: MutableRefObject<AsciiWebGLEngine | null>,
  gizmoMode: UiState['gizmoMode'],
  scene: string,
  interactive: boolean
) {
  const stores = useAppStores();
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const activeGizmoAxisRef = useRef<'x' | 'y' | 'z' | null>(null);
  const gizmoActive = () =>
    gizmoMode !== 'off' && scene === 'model_3d' ? activeSceneObject(stores.scene.store.getState().sceneObjects) : null;

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!gizmoActive()) {
      activeGizmoAxisRef.current = null;
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const picked = engineRef.current?.pickGizmoAxis(ndcX, ndcY) ?? null;
      activeGizmoAxisRef.current = picked;
      engineRef.current?.setGizmoActiveAxis(picked);
    }
  };
  const onPointerUp = () => {
    dragRef.current.active = false;
    activeGizmoAxisRef.current = null;
    engineRef.current?.setGizmoActiveAxis(null);
    if (engineRef.current) stores.timeline.actions.setOrbitReadout(engineRef.current.getOrbit());
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width && rect.height) {
      engineRef.current?.setPointer((e.clientX - rect.left) / rect.width, 1 - (e.clientY - rect.top) / rect.height);
    }
    if (!dragRef.current.active || !interactive) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    const targetObj = gizmoActive();
    if (targetObj && gizmoMode !== 'off') {
      const patch = engineRef.current?.applyViewportGizmoDrag(
        targetObj.id,
        dx,
        dy,
        gizmoMode,
        targetObj,
        activeGizmoAxisRef.current
      );
      if (patch) stores.scene.actions.patchSceneObject(targetObj.id, patch);
    } else {
      engineRef.current?.addOrbitDelta(dx * 0.0085, dy * 0.0065);
    }
  };
  const onDoubleClick = () => {
    engineRef.current?.resetOrbit();
    stores.timeline.actions.setOrbitReadout({ yaw: 0, pitch: 0 });
  };
  return { onPointerDown, onPointerUp, onPointerMove, onDoubleClick };
}

/**
 * Live GPU WebGL viewport (TD-001, Piano v9 M2): full in Studio, split preview in Nodes and GLSL,
 * hidden (not unmounted: the GL context stays) in Paint. Subscribes to the config itself.
 */
export function StudioViewport({ canvasRef, engineRef, workspaceMode, zenMode }: StudioViewportProps) {
  const stores = useAppStores();
  const config = useStore(stores.config.store, selectConfig);
  const hasSceneObjects = useStore(stores.scene.store, selectHasSceneObjects);
  const gizmoMode = useStore(stores.ui.store, selectGizmoMode);
  const showTelemetry = useStore(stores.ui.store, selectShowTelemetry);
  const showLockscreenGuide = useStore(stores.ui.store, selectShowLockscreenGuide);
  const pointer = useViewportPointer(engineRef, gizmoMode, config.scene, config.interactive);
  const keyboard = useViewportKeyboard(engineRef, config.interactive);
  const framed = config.aspectRatio !== 'full';

  return (
    <main
      id="main-content"
      tabIndex={-1}
      aria-label={t('app.previewRegion')}
      className={`${mainClass(workspaceMode, zenMode)} min-h-0 bg-black flex items-center justify-center relative overflow-hidden`}
    >
      <div className={framed ? 'p-4 w-full h-full flex items-center justify-center' : 'w-full h-full'}>
        <div
          className={`relative overflow-hidden bg-black ${ASPECT_CLASSES[config.aspectRatio]} ${
            framed ? 'rounded-2xl border border-white/15 shadow-[0_0_60px_rgba(56,189,248,0.12)]' : ''
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={pointer.onPointerDown}
            onPointerUp={pointer.onPointerUp}
            onPointerCancel={pointer.onPointerUp}
            onPointerMove={pointer.onPointerMove}
            onDoubleClick={pointer.onDoubleClick}
            onKeyDown={keyboard.onKeyDown}
            role="application"
            tabIndex={0}
            aria-label={t('app.previewCanvas')}
            aria-describedby={`${VIEWPORT_SUMMARY_ID} ${VIEWPORT_KEYS_HINT_ID}`}
            className="w-full h-full block bg-black cursor-grab active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400"
          />
          <p id={VIEWPORT_KEYS_HINT_ID} className="sr-only">
            {t('viewport.keysHint')}
          </p>
          <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {keyboard.announcement}
          </div>
          <ThreeLoadingBadge />
          <ViewportDescription
            config={config}
            getTextFrame={async () => {
              await engineRef.current?.whenAssetsReady();
              return engineRef.current?.captureAsciiFrame('txt') ?? null;
            }}
          />

          {showLockscreenGuide && !zenMode && <LockscreenSafeAreaOverlay aspectRatio={config.aspectRatio} />}

          {config.splitView && !zenMode && (
            <>
              <div className="pointer-events-none absolute top-3 left-3 px-2 py-0.5 rounded bg-black/70 border border-white/15 font-mono text-[10px] text-white/80">
                {t('app.original')}
              </div>
              <div className="pointer-events-none absolute top-3 right-3 px-2 py-0.5 rounded bg-black/70 border border-sky-400/35 font-mono text-[10px] text-sky-300">
                {config.renderStyle.toUpperCase()} GPU
              </div>
            </>
          )}

          {/* Floating 3D Viewport Gizmo Mode Selector (when custom 3D/SVG objects exist) */}
          {!zenMode && config.scene === 'model_3d' && hasSceneObjects && <GizmoModeToolbar />}

          {/* GPU Performance Telemetry HUD */}
          {showTelemetry && !zenMode && <LiveTelemetryHud config={config} />}
        </div>
      </div>

      {zenMode && <ZenExitButton />}
    </main>
  );
}
