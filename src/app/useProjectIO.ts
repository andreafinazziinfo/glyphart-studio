import { useCallback, useRef, useState } from 'react';
import type { AsciiPaintRestoredSnapshot } from '../components/AsciiPaintStudio';
import type { NodeGraphRestoredSnapshot } from '../components/NodeGraphEditor';
import { DEFAULT_CONFIG } from '../data/presets';
import { t } from '../i18n/i18n';
import {
  GLYPH_FORMAT,
  GLYPH_PROJECT_VERSION,
  type AnyGlyphProjectFile,
  type GlyphMultiSceneProjectFile,
  type GlyphProjectFile,
} from '../types/project';
import type { SavedPreset, StudioConfig, TemplateItem } from '../types/studio';
import { bumpRevision } from '../utils/autosaveScope';
import { LIMITS } from '../utils/configValidation';
import { extractRawConfig, findDiscardedFields } from '../utils/importReport';
import { logger } from '../utils/logger';
import {
  parseGlyphDocument,
  sceneToSingleProject,
  toSavableProject,
  type MultiSceneImportReport,
} from '../utils/multiSceneCodec';
import { downloadGlyphProject, mergeStudioConfig } from '../utils/projectCodec';
import { applySceneToStudio, buildMultiSceneProject } from './projectScenes';
import type { ShaderActions } from './useShaderActions';
import type { StudioRuntime } from './useStudioRuntime';

const log = logger.scope('app');

export interface ProjectIO {
  /** Unified .glyph snapshot (config + timeline + 3D objects + Paint Pro + Node Graph + remix). */
  buildCurrentGlyphProject: () => GlyphProjectFile;
  saveGlyphProject: () => void;
  /**
   * What "Save .glyph" and the autosave write (ADR-027): the v5 project above while the project has
   * one scene and no variables, the whole v7 multi-scene project otherwise.
   */
  buildProjectForSave: () => AnyGlyphProjectFile;
  /** "Publish" one scene of a multi-scene project as a standalone v5 `.glyph` download. */
  exportSceneGlyph: (index: number) => void;
  /** Applies a .glyph (or legacy config) JSON string or partial config; returns an error or null. */
  loadGlyphRaw: (rawOrPartial: string | Partial<StudioConfig>) => string | null;
  loadGlyphFile: (file: File) => Promise<string | null>;
  /** Autosave recovery: re-applies a stored project through the same path as a .glyph file. */
  restoreProject: (project: AnyGlyphProjectFile) => string | null;
  captureGalleryFrame: () => Promise<string | null>;
  applyTemplate: (tpl: TemplateItem) => void;
  /** Inspector "reset": default config, orbit reset, no toast. */
  resetConfig: () => void;
  /** Command palette "reset": as `resetConfig`, plus a toast. */
  resetAll: () => void;
  loadPreset: (preset: SavedPreset) => void;
  activeTemplateId: string | null;
  paintRestored: AsciiPaintRestoredSnapshot | null;
  nodeRestored: NodeGraphRestoredSnapshot | null;
  /** Paint and Node Graph own their data, so their edits are signalled to the autosave via revisions. */
  paintRevision: number;
  nodeGraphRevision: number;
  onPaintContentChange: () => void;
  onNodeGraphContentChange: () => void;
}

/**
 * Project import/export domain of `App` (TD-001, Piano v9 M2): .glyph save/load (file, drop,
 * automation, gallery, autosave restore), templates, presets and reset. Every entry point keeps
 * its former order of store writes and engine calls (config_import_paths characterization), and
 * reads the stores at call time (TD-032 / TD-034).
 */
export function useProjectIO(runtime: StudioRuntime, shader: ShaderActions): ProjectIO {
  const { stores, engineRef, latestConfig, updateConfig, showToast } = runtime;
  const { paintSnapshotGetterRef, nodeSnapshotGetterRef } = runtime;
  const { compileAppliedShader } = shader;
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [paintRestored, setPaintRestored] = useState<AsciiPaintRestoredSnapshot | null>(null);
  const [nodeRestored, setNodeRestored] = useState<NodeGraphRestoredSnapshot | null>(null);
  const restoreCounterRef = useRef<number>(0);
  const [paintRevision, setPaintRevision] = useState<number>(0);
  const [nodeGraphRevision, setNodeGraphRevision] = useState<number>(0);
  const onPaintContentChange = useCallback(() => setPaintRevision(bumpRevision), []);
  const onNodeGraphContentChange = useCallback(() => setNodeGraphRevision(bumpRevision), []);

  const buildCurrentGlyphProject = useCallback((): GlyphProjectFile => {
    // Read every slice at call time: automation calls in one tick see each other (TD-034).
    const cfg = latestConfig();
    const { duration, keyframes } = stores.timeline.store.getState();
    const { sceneObjects } = stores.scene.store.getState();
    const { remixOf } = stores.gallery.store.getState();
    return {
      format: GLYPH_FORMAT,
      version: GLYPH_PROJECT_VERSION,
      name: `glyphart_${cfg.scene}`,
      savedAt: Date.now(),
      config: cfg,
      timeline: { duration, keyframes },
      sceneObjects,
      paint: paintSnapshotGetterRef.current ? paintSnapshotGetterRef.current() : null,
      nodeGraph: nodeSnapshotGetterRef.current ? nodeSnapshotGetterRef.current() : null,
      // Remix attribution of the loaded project (gallery): omitted when the project is not a remix.
      ...(remixOf ? { remixOf: remixOf as NonNullable<GlyphProjectFile['remixOf']> } : {}),
    };
  }, [latestConfig, stores, paintSnapshotGetterRef, nodeSnapshotGetterRef]);

  const buildMultiProject = useCallback((): GlyphMultiSceneProjectFile => {
    const single = buildCurrentGlyphProject();
    return buildMultiSceneProject(runtime, {
      name: single.name,
      paint: single.paint,
      nodeGraph: single.nodeGraph,
      remixOf: single.remixOf ?? null,
    });
  }, [runtime, buildCurrentGlyphProject]);

  const buildProjectForSave = useCallback((): AnyGlyphProjectFile => {
    // A project that never had a second scene or a variable is saved exactly as before F4.
    if (stores.projectScenes.store.getState().scenes.length === 0) return buildCurrentGlyphProject();
    return toSavableProject(buildMultiProject());
  }, [stores, buildCurrentGlyphProject, buildMultiProject]);

  const saveGlyphProject = useCallback(() => {
    const project = buildProjectForSave();
    const error = downloadGlyphProject(project, project.name);
    showToast(error ?? t('app.glyphSaved'), error ? 7000 : undefined);
  }, [buildProjectForSave, showToast]);

  const exportSceneGlyph = useCallback(
    (index: number) => {
      const multi = buildMultiProject();
      if (index < 0 || index >= multi.scenes.length) return;
      const single = sceneToSingleProject(multi, index);
      const error = downloadGlyphProject(single, single.name);
      showToast(error ?? t('scenes.exported', { name: multi.scenes[index].name }), error ? 7000 : undefined);
    },
    [buildMultiProject, showToast]
  );

  const restoreProjectWide = useCallback(
    (paint: GlyphProjectFile['paint'], nodeGraph: GlyphProjectFile['nodeGraph']) => {
      if (paint) {
        stores.ui.actions.setPaintMounted(true);
        restoreCounterRef.current += 1;
        setPaintRestored({ version: restoreCounterRef.current, data: paint });
      }
      if (nodeGraph) {
        stores.ui.actions.setNodesMounted(true);
        restoreCounterRef.current += 1;
        setNodeRestored({ version: restoreCounterRef.current, data: nodeGraph });
      }
    },
    [stores]
  );

  const loadMultiProject = useCallback(
    (proj: GlyphMultiSceneProjectFile, report: MultiSceneImportReport) => {
      stores.projectScenes.actions.load(proj.scenes, proj.activeScene, proj.variables);
      stores.gallery.actions.setRemixOf(proj.remixOf ?? null);
      applySceneToStudio(runtime, proj.scenes[proj.activeScene], proj.variables, compileAppliedShader);
      restoreProjectWide(proj.paint, proj.nodeGraph);
      const base = t('app.multiProjectLoaded', {
        name: proj.name,
        version: proj.version,
        count: proj.scenes.length,
      });
      const issues = report.droppedScenes + report.replacedTransitions + report.variableIssues.length + report.droppedBindings.length;
      if (issues > 0) {
        log.warn('Multi-scene import repaired the project', report);
        showToast(t('app.multiProjectRepaired', { base, count: issues }), 6000);
      } else {
        showToast(base);
      }
    },
    [runtime, stores, compileAppliedShader, restoreProjectWide, showToast]
  );

  const loadGlyphRaw = useCallback(
    (rawOrPartial: string | Partial<StudioConfig>): string | null => {
      const raw = typeof rawOrPartial === 'string' ? rawOrPartial : JSON.stringify(rawOrPartial);
      const result = parseGlyphDocument(raw);
      if (!result.ok) return result.error;
      if (result.kind === 'multi') {
        loadMultiProject(result.project, result.report);
        return null;
      }
      const proj = result.project;
      // A v5 project replaces the multi-scene one; a bare legacy config only restyles the open scene.
      if (!result.isLegacyConfig) stores.projectScenes.actions.reset();
      stores.timeline.actions.setPlaying(false);
      updateConfig(proj.config);
      stores.gallery.actions.setRemixOf(result.isLegacyConfig ? null : (proj.remixOf ?? null));
      if (!result.isLegacyConfig) {
        stores.timeline.actions.setDuration(proj.timeline.duration);
        stores.timeline.actions.setKeyframes(proj.timeline.keyframes);
        stores.scene.actions.setSceneObjects(proj.sceneObjects);
        restoreProjectWide(proj.paint, proj.nodeGraph);
      }
      compileAppliedShader(proj.config.customShader);
      const base = result.isLegacyConfig
        ? t('app.presetLoaded')
        : t('app.projectLoaded', { name: proj.name, version: String(proj.version) });
      // TD-049 d: report only. The import result above is unchanged; the validator is re-run to list what it dropped.
      const discarded = findDiscardedFields(extractRawConfig(raw));
      if (discarded.count > 0) {
        log.warn(`Import ignored ${discarded.count} field(s)`, discarded.names.join(', '));
        showToast(
          t('app.importDiscarded', { base, count: discarded.count, fields: discarded.names.join(', ') }),
          6000
        );
      } else {
        showToast(base);
      }
      return null;
    },
    [stores, updateConfig, showToast, compileAppliedShader, loadMultiProject, restoreProjectWide]
  );

  const loadGlyphFile = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        if (file.size > LIMITS.MAX_GLYPH_BYTES) {
          return t('app.fileTooLarge', { mb: Math.round(LIMITS.MAX_GLYPH_BYTES / 1024 / 1024) });
        }
        const text = await file.text();
        return loadGlyphRaw(text);
      } catch (err) {
        log.warn('Reading .glyph file failed', err);
        return t('app.fileUnreadable');
      }
    },
    [loadGlyphRaw]
  );

  const restoreProject = useCallback(
    (project: AnyGlyphProjectFile): string | null => {
      // A failed restore is reported to the user and the stored autosave is kept (TD-070).
      const error = loadGlyphRaw(JSON.stringify(project));
      if (error) {
        log.warn('Autosave restore failed', error);
        showToast(t('app.restoreFailed', { error }), 8000);
      }
      return error;
    },
    [loadGlyphRaw, showToast]
  );

  const captureGalleryFrame = useCallback(async (): Promise<string | null> => {
    await engineRef.current?.whenAssetsReady();
    return engineRef.current?.capturePNG() ?? null;
  }, [engineRef]);

  // Template Gallery 1-Click Remix
  const applyTemplate = useCallback(
    (tpl: TemplateItem) => {
      stores.timeline.actions.setPlaying(false);
      const next = mergeStudioConfig(tpl.config);
      updateConfig(next);
      setActiveTemplateId(tpl.id);
      if (next.scene === 'model_3d' && next.builtInSculpture) {
        engineRef.current?.setBuiltInSculpture(next.builtInSculpture);
        stores.scene.actions.setModelLabel(`${tpl.name} (3D Built-in)`);
      }
      compileAppliedShader(next.customShader);
      stores.ui.actions.setTemplatesOpen(false);
      showToast(t('app.templateApplied', { name: tpl.name }));
    },
    [stores, engineRef, updateConfig, showToast, compileAppliedShader]
  );

  const resetConfig = useCallback(() => {
    stores.timeline.actions.setPlaying(false);
    setActiveTemplateId(null);
    updateConfig(DEFAULT_CONFIG);
    engineRef.current?.resetOrbit();
  }, [stores, engineRef, updateConfig]);

  const resetAll = useCallback(() => {
    resetConfig();
    showToast(t('app.configReset'));
  }, [resetConfig, showToast]);

  const loadPreset = useCallback(
    (p: SavedPreset) => {
      stores.timeline.actions.setPlaying(false);
      updateConfig({ ...p.config });
    },
    [stores, updateConfig]
  );

  return {
    buildCurrentGlyphProject,
    saveGlyphProject,
    buildProjectForSave,
    exportSceneGlyph,
    loadGlyphRaw,
    loadGlyphFile,
    restoreProject,
    captureGalleryFrame,
    applyTemplate,
    resetConfig,
    resetAll,
    loadPreset,
    activeTemplateId,
    paintRestored,
    nodeRestored,
    paintRevision,
    nodeGraphRevision,
    onPaintContentChange,
    onNodeGraphContentChange,
  };
}
