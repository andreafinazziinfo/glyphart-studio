import { lazy, Suspense } from 'react';
import { Eye, Maximize2, Move, RotateCw } from 'lucide-react';
import { useI18n } from '../i18n/i18n';
import { useAppStores } from '../state/appStores';
import { useStore } from '../state/createStore';
import type { GpuTelemetry, StudioConfig } from '../types/studio';
import type { TelemetryState } from '../state/telemetryStore';

/*
 * Viewport overlays extracted verbatim from `App.tsx` (TD-001). Visibility conditions stay in
 * `App`; these components only render. UI state comes from the UI store.
 */

/** Floating 3D gizmo mode selector (shown when custom 3D/SVG objects exist). */
export function GizmoModeToolbar() {
  const { t } = useI18n();
  const { ui } = useAppStores();
  const gizmoMode = useStore(ui.store, (s) => s.gizmoMode);
  const { setGizmoMode } = ui.actions;
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 rounded-xl bg-black/80 backdrop-blur-md border border-sky-400/35 shadow-[0_8px_28px_rgba(0,0,0,0.65)] font-mono text-[10px]">
      <span className="px-1.5 text-sky-300/80 hidden sm:inline">{t('viewport.gizmo')}</span>
      {(
        [
          { id: 'off', label: t('viewport.gizmoOrbit'), icon: null },
          { id: 'translate', label: t('viewport.gizmoMove'), icon: <Move className="w-3 h-3" /> },
          { id: 'rotate', label: t('viewport.gizmoRotate'), icon: <RotateCw className="w-3 h-3" /> },
          { id: 'scale', label: t('viewport.gizmoScale'), icon: <Maximize2 className="w-3 h-3" /> },
        ] as const
      ).map((g) => (
        <button
          key={g.id}
          type="button"
          aria-pressed={gizmoMode === g.id}
          onClick={() => setGizmoMode(g.id)}
          className={`px-2 py-1 rounded-lg flex items-center gap-1 transition-colors ${
            gizmoMode === g.id
              ? 'bg-sky-500/30 text-white border border-sky-400/60'
              : 'text-white/60 hover:text-white border border-transparent'
          }`}
        >
          {g.icon}
          <span>{g.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Cost estimator + badge in their own chunk: they are only needed once the HUD is shown (initial JS budget). */
const PerfBadge = lazy(() => import('../perf/PerfBadge').then((m) => ({ default: m.PerfBadge })));

const selectTelemetry = (s: TelemetryState) => s.telemetry;

/**
 * Telemetry HUD bound to the telemetry slice: engine reports (every 400 ms) re-render only this
 * overlay, not `App` (TD-001 step 2).
 */
export function LiveTelemetryHud({ config }: { config: StudioConfig }) {
  const telemetry = useStore(useAppStores().telemetry.store, selectTelemetry);
  return <TelemetryHud telemetry={telemetry} config={config} />;
}

/** GPU performance telemetry HUD over the viewport. */
export function TelemetryHud({ telemetry, config }: { telemetry: GpuTelemetry; config: StudioConfig }) {
  const { t } = useI18n();
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1.5 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 font-mono text-[10px] text-white/75 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      <span className="text-sky-300 font-semibold">{telemetry.fps} FPS</span>
      <span className="text-white/55">{telemetry.frameMs.toFixed(1)} ms</span>
      <span className="text-white/55">{t('viewport.gpuPasses', { count: telemetry.passes })}</span>
      <span className="text-white/55">
        {telemetry.width}×{telemetry.height}
      </span>
      <span className="text-purple-300">~{telemetry.vramMb.toFixed(1)} MB VRAM</span>
      <Suspense fallback={null}>
        <PerfBadge telemetry={telemetry} config={config} />
      </Suspense>
      <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-200 uppercase">
        {config.renderStyle}
      </span>
      {config.layers.length > 0 ? (
        <span className="px-1.5 py-0.2 rounded bg-purple-500/25 text-purple-200 uppercase">
          {config.layers.filter((l) => l.enabled).length + 1}-LAYER STACK
        </span>
      ) : (
        config.overlay.enabled && (
          <span className="px-1.5 py-0.2 rounded bg-purple-500/25 text-purple-200 uppercase">
            2-LAYER · {config.overlay.blendMode}
          </span>
        )
      )}
      {config.seamlessLoop && (
        <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-200 uppercase">
          LOOP {config.loopDuration}s
        </span>
      )}
      {config.customShader.enabled && (
        <span className="px-1.5 py-0.2 rounded bg-emerald-500/25 text-emerald-200 uppercase">
          GLSL LIVE
        </span>
      )}
    </div>
  );
}

/** "Show studio" button visible only in Zen mode. */
export function ZenExitButton() {
  const { t } = useI18n();
  const { setZenMode } = useAppStores().ui.actions;
  return (
    <button
      type="button"
      onClick={() => setZenMode(false)}
      className="fixed top-4 right-4 z-30 px-3 py-1.5 rounded-full bg-black/70 hover:bg-white/10 backdrop-blur-md border border-white/15 text-xs font-mono text-sky-200 flex items-center gap-1.5"
    >
      <Eye className="w-3.5 h-3.5" />
      <span>{t('viewport.showStudio')}</span>
    </button>
  );
}

/** Full-window hint while a file is dragged over the app. */
export function GlobalDropOverlay() {
  const { t } = useI18n();
  return (
    <div className="pointer-events-none fixed inset-0 z-50 bg-black/80 backdrop-blur-md border-2 border-dashed border-sky-400/70 m-3 rounded-2xl flex flex-col items-center justify-center gap-2">
      <div className="text-sm font-semibold text-white">{t('viewport.dropTitle')}</div>
      <div className="font-mono text-[11px] text-sky-300">
        {t('viewport.dropFormats')}
      </div>
    </div>
  );
}

/**
 * Pure DOM-only lockscreen / desktop safe-area composition overlay (F10, ADR-019).
 * Never drawn into the WebGL canvas, so PNG / MP4 / GIF captures stay 100% clean.
 */
export function LockscreenSafeAreaOverlay({ aspectRatio }: { aspectRatio: StudioConfig['aspectRatio'] }) {
  const { t } = useI18n();
  const isPortrait = aspectRatio === '9:16' || aspectRatio === '9:19.5';

  if (isPortrait) {
    return (
      <div
        data-testid="lockscreen-safe-area"
        data-orientation="portrait"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 select-none overflow-hidden flex flex-col justify-between"
      >
        {/* Top notch / dynamic island + clock/date safe zone (~28%) */}
        <div className="h-[28%] w-full bg-sky-500/10 border-b border-dashed border-sky-300/60 flex flex-col items-center justify-between pt-[4%] pb-2 px-3">
          <div className="w-[30%] max-w-[110px] h-3.5 rounded-full bg-black/70 border border-sky-300/45" />
          <div className="flex flex-col items-center gap-0.5 text-sky-100/80">
            <span className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight leading-none">09:41</span>
            <span className="font-mono text-[9px] uppercase tracking-widest text-sky-200/80">
              {t('viewport.lockscreenClock')}
            </span>
          </div>
        </div>

        {/* Center safe composition frame */}
        <div className="flex-1 m-3 rounded-xl border border-dashed border-white/20" />

        {/* Bottom flashlight / camera / home-bar safe zone (~16%) */}
        <div className="h-[16%] w-full bg-purple-500/10 border-t border-dashed border-purple-300/60 flex flex-col items-center justify-between py-2 px-5">
          <div className="w-full flex items-center justify-between">
            <div className="w-7 h-7 rounded-full border border-dashed border-purple-200/60 bg-black/40" />
            <span className="font-mono text-[8px] uppercase tracking-wider text-purple-200/85 text-center px-1">
              {t('viewport.lockscreenActions')}
            </span>
            <div className="w-7 h-7 rounded-full border border-dashed border-purple-200/60 bg-black/40" />
          </div>
          <div className="w-[34%] max-w-[120px] h-1 rounded-full bg-white/50" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="lockscreen-safe-area"
      data-orientation="landscape"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 select-none overflow-hidden flex flex-col justify-between"
    >
      {/* Top menu bar safe margin */}
      <div className="h-[5%] min-h-[16px] w-full bg-sky-500/10 border-b border-dashed border-sky-300/45" />
      {/* Center desktop safe composition guide */}
      <div className="flex-1 m-4 rounded-xl border border-dashed border-white/20" />
      {/* Bottom taskbar / dock safe zone */}
      <div className="h-[10%] min-h-[26px] w-full bg-purple-500/10 border-t border-dashed border-purple-300/60 flex items-center justify-center px-3">
        <span className="font-mono text-[9px] uppercase tracking-widest text-purple-200/85">
          {t('viewport.desktopTaskbar')}
        </span>
      </div>
    </div>
  );
}
