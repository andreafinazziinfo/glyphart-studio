import { sampleSequence, sequenceDuration } from '../utils/sceneSequence';
import { livePreviewState, prepareSequence, readSequence } from './sequenceExport';
import { createSequenceStage } from './sequenceStage';
import type { RunExclusive } from './useExportActions';
import type { StudioRuntime } from './useStudioRuntime';

/** Same clamp as the live loop: after a slow frame (a scene being loaded) nothing is skipped. */
const MAX_STEP = 0.05;

/** Calls `stop` as soon as the user does anything that changes what the preview should show. */
function stopOnEdit(runtime: StudioRuntime, stop: () => void): () => void {
  const { config, scene, timeline, projectScenes, media, ui } = runtime.stores;
  const uiKey = () => {
    const s = ui.store.getState();
    return `${s.workspaceMode}|${s.templatesOpen}|${s.assetLibraryOpen}|${s.exportOpen}`;
  };
  // Not `videoInfo`: with a video loaded it is rewritten every 200 ms, even while the video is paused.
  const mediaKey = () => {
    const { mediaLabel, webcamActive, webcamVisionMode, webcamSensitivity } = media.store.getState();
    return JSON.stringify([mediaLabel, webcamActive, webcamVisionMode, webcamSensitivity]);
  };
  const stopOnChange = (key: () => string) => {
    const atStart = key();
    return () => {
      if (key() !== atStart) stop();
    };
  };
  const unsubscribe = [
    ...[config, scene, timeline, projectScenes].map((slice) => slice.store.subscribe(stop)),
    media.store.subscribe(stopOnChange(mediaKey)),
    ui.store.subscribe(stopOnChange(uiKey)),
  ];
  return () => unsubscribe.forEach((off) => off());
}

/** Shows the incoming still over the preview canvas; its opacity is the weight of the dissolve. */
function createOverlay(canvas: HTMLCanvasElement) {
  let shown: HTMLCanvasElement | null = null;
  return {
    update(fade: { still: HTMLCanvasElement; mix: number } | null) {
      if (!fade) {
        this.remove();
        return;
      }
      if (shown !== fade.still) {
        this.remove();
        shown = fade.still;
        shown.setAttribute('aria-hidden', 'true');
        shown.dataset.testid = 'sequence-fade';
        shown.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        canvas.after(shown);
      }
      shown.style.opacity = String(fade.mix);
    },
    remove() {
      shown?.remove();
      shown = null;
    },
  };
}

/**
 * Plays the scenes of the project one after another on the preview, once, with the same stage as the
 * export (TD-068, ADR-031). Resolves when the sequence ends or `signal` aborts; the preview is given
 * back before that. Any edit stops it. Rejects when the engine is busy or a scene cannot be drawn.
 */
export async function playSequence(runtime: StudioRuntime, runExclusive: RunExclusive, signal: AbortSignal): Promise<void> {
  const canvas = runtime.canvasRef.current;
  const engine = runtime.engineRef.current;
  if (!canvas || !engine) return;
  const { stores } = runtime;
  stores.timeline.actions.setPlaying(false);
  const { scenes, segments, openIndex } = readSequence(runtime);
  const total = sequenceDuration(segments);

  const aborted = new AbortController();
  const stop = () => aborted.abort();
  signal.addEventListener('abort', stop);
  const unwatch = stopOnEdit(runtime, stop);
  try {
    await runExclusive(engine, false, () => prepareSequence(runtime, engine, scenes), () => {
      if (signal.aborted || aborted.signal.aborted) return Promise.resolve();
      const stage = createSequenceStage({
        engine,
        scenes,
        segments,
        openIndex,
        stillDt: 1 / 60,
        source: () => canvas,
        liveAudio: true,
        depthSession: stores.depth.session,
        live: livePreviewState(runtime),
      });
      const overlay = createOverlay(canvas);
      return new Promise<void>((resolve, reject) => {
        let raf = 0;
        let time = 0;
        let last = performance.now();
        /** Synchronous, so the preview is back before the edit that stopped the playback reaches the engine. */
        const finish = (error?: unknown) => {
          cancelAnimationFrame(raf);
          aborted.signal.removeEventListener('abort', onStop);
          overlay.remove();
          try {
            stage.restore();
          } catch (err) {
            error ??= err;
          }
          if (error === undefined) resolve();
          else reject(error);
        };
        const onStop = () => finish();
        const tick = (now: number) => {
          try {
            const dt = Math.min(MAX_STEP, Math.max(0, (now - last) / 1000));
            last = now;
            const sample = time < total ? sampleSequence(segments, time) : null;
            if (!sample) {
              finish();
              return;
            }
            overlay.update(stage.show(sample, dt));
            stores.sequence.setFrame(time, sample.index);
            time += dt;
            raf = requestAnimationFrame(tick);
          } catch (err) {
            finish(err);
          }
        };
        aborted.signal.addEventListener('abort', onStop);
        raf = requestAnimationFrame(tick);
      });
    });
  } finally {
    unwatch();
    signal.removeEventListener('abort', stop);
  }
}
