import { useCallback } from 'react';
import { loadCustomFontFile } from '../engine/glyphAtlas';
import { t } from '../i18n/i18n';
import type { BuiltInSculptureId, SceneObject3D } from '../types/studio';
import { logger } from '../utils/logger';
import type { StudioRuntime } from './useStudioRuntime';

const log = logger.scope('app');

export interface SceneAssetActions {
  /** 3D VRM / GLB / GLTF / OBJ upload. */
  onModelFile: (file: File) => Promise<void>;
  onResetModel: () => void;
  onSelectClip: (index: number) => void;
  onSelectSculpture: (id: BuiltInSculptureId, name: string) => void;
  onAddSvg3D: (name: string, svgMarkup: string, color: string) => void;
  uploadSvgFile: (file: File) => Promise<void>;
  onLoadGlbUrl: (url: string, name: string) => Promise<void>;
  /** Custom font loader (.ttf / .otf / .woff2). */
  onUploadCustomFont: (file: File) => Promise<void>;
  /** Global drag & drop router (.glyph/.json, .svg -> 3D, fonts, 3D models, audio, images/video). */
  globalFileDrop: (file: File) => Promise<void>;
}

/** Handlers of the other domains the drop router dispatches to. */
export interface FileDropTargets {
  loadGlyphFile: (file: File) => Promise<string | null>;
  audioFile: (file: File) => Promise<void>;
  mediaFile: (file: File) => void;
}

/** Default extruded SVG object (asset library, drop, automation `extrudeSvg`). */
export function createSvgObject(name: string, svgMarkup: string, color: string, now = Date.now()): SceneObject3D {
  return {
    id: `svg3d_${now}`,
    name: name || 'SVG 3D',
    kind: 'svg3d',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1.15, 1.15, 1.15],
    color,
    emissive: true,
    svgMarkup,
    extrudeDepth: 0.28,
    roughness: 0.22,
    metalness: 0.72,
    autoSpin: 0.55,
    visible: true,
  };
}

/** Classifies a dropped file by extension / MIME type (the order of the checks matters). */
export function classifyDroppedFile(
  file: Pick<File, 'name' | 'type'>
): { kind: 'glyph' | 'svg' | 'font' | 'model' | 'audio' | 'media' | 'unsupported'; ext: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'glyph' || ext === 'json') return { kind: 'glyph', ext };
  if (ext === 'svg') return { kind: 'svg', ext };
  if (['ttf', 'otf', 'woff', 'woff2'].includes(ext)) return { kind: 'font', ext };
  if (['glb', 'gltf', 'vrm', 'obj'].includes(ext)) return { kind: 'model', ext };
  if (file.type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac'].includes(ext)) {
    return { kind: 'audio', ext };
  }
  if (file.type.startsWith('image/') || file.type.startsWith('video/')) return { kind: 'media', ext };
  return { kind: 'unsupported', ext };
}

/**
 * 3D scene and asset domain of `App` (TD-001, Piano v9 M2): model upload/reset/clips, built-in
 * sculptures, SVG -> 3D extrusion, CC0 .glb URLs, custom fonts and the global drop router.
 */
export function useSceneAssetActions(runtime: StudioRuntime, targets: FileDropTargets): SceneAssetActions {
  const { stores, engineRef, latestConfig, updateConfig, showToast } = runtime;
  const scene = stores.scene.actions;
  const { setAssetLibraryOpen, setGizmoMode } = stores.ui.actions;
  const { loadGlyphFile, audioFile, mediaFile } = targets;

  const onModelFile = useCallback(
    async (file: File) => {
      if (!engineRef.current) return;
      try {
        const { name, clips } = await engineRef.current.load3DModel(file);
        scene.setModel(name, clips);
        updateConfig({ scene: 'model_3d' });
      } catch (err) {
        log.error('3D model load failed', file.name, err);
        scene.setModelLabel(t('app.model3dLabelError'));
        showToast(t('app.model3dFailed', { name: file.name }), 6000, 'error');
      }
    },
    [updateConfig, showToast, scene, engineRef]
  );

  const onResetModel = useCallback(() => {
    if (!engineRef.current) return;
    const { name, clips } = engineRef.current.reset3DModel();
    scene.setModel(name, clips, -1);
    engineRef.current.resetOrbit();
  }, [scene, engineRef]);

  const onSelectClip = useCallback(
    (idx: number) => {
      scene.setActiveClipIndex(idx);
      engineRef.current?.selectAnimationClip(idx);
    },
    [scene, engineRef]
  );

  const onSelectSculpture = useCallback(
    (id: BuiltInSculptureId, name: string) => {
      engineRef.current?.setBuiltInSculpture(id);
      scene.setModel(`${name} (3D Built-in)`, [], -1);
      updateConfig({
        scene: 'model_3d',
        builtInSculpture: id,
        customShader: { ...latestConfig().customShader, enabled: false },
      });
      setAssetLibraryOpen(false);
      showToast(t('app.sculptureLoaded', { name }));
    },
    [latestConfig, updateConfig, showToast, setAssetLibraryOpen, scene, engineRef]
  );

  const onAddSvg3D = useCallback(
    (name: string, svgMarkup: string, color: string) => {
      scene.addSceneObject(createSvgObject(name, svgMarkup, color));
      updateConfig({
        scene: 'model_3d',
        customShader: { ...latestConfig().customShader, enabled: false },
      });
      setGizmoMode('translate');
      setAssetLibraryOpen(false);
      showToast(t('app.svgExtruded', { name }));
    },
    [latestConfig, updateConfig, showToast, setAssetLibraryOpen, setGizmoMode, scene]
  );

  const uploadSvgFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        if (!text.includes('<svg')) {
          showToast(t('app.svgInvalid'), undefined, 'error');
          return;
        }
        const label = file.name.replace(/\.svg$/i, '');
        onAddSvg3D(label, text, latestConfig().colors[1] || '#38bdf8');
      } catch (err) {
        log.warn('SVG file read failed', file.name, err);
        showToast(t('app.svgReadError'), undefined, 'error');
      }
    },
    [latestConfig, onAddSvg3D, showToast]
  );

  const onLoadGlbUrl = useCallback(
    async (url: string, name: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const res = await engine.loadModelFromUrl(url, name);
      scene.setModel(res.name, res.clips);
      updateConfig({
        scene: 'model_3d',
        customShader: { ...latestConfig().customShader, enabled: false },
      });
      setAssetLibraryOpen(false);
      showToast(t('app.cc0Loaded', { name: res.name }));
    },
    [latestConfig, updateConfig, showToast, setAssetLibraryOpen, scene, engineRef]
  );

  const onUploadCustomFont = useCallback(
    async (file: File) => {
      try {
        const familyName = await loadCustomFontFile(file);
        updateConfig({ customFontName: familyName });
        showToast(t('app.fontLoaded', { name: file.name }));
      } catch (err) {
        log.error('Custom font load failed', file.name, err);
        showToast(t('app.fontError', { name: file.name }), undefined, 'error');
      }
    },
    [updateConfig, showToast]
  );

  const globalFileDrop = useCallback(
    async (file: File) => {
      const { kind, ext } = classifyDroppedFile(file);
      switch (kind) {
        case 'glyph': {
          const err = await loadGlyphFile(file);
          if (err) showToast(t('app.projectError', { error: err }), 6000, 'error');
          return;
        }
        case 'svg':
          return uploadSvgFile(file);
        case 'font':
          return onUploadCustomFont(file);
        case 'model':
          await onModelFile(file);
          showToast(t('app.modelLoaded', { name: file.name }));
          return;
        case 'audio':
          await audioFile(file);
          showToast(t('app.audioActive', { name: file.name }));
          return;
        case 'media':
          mediaFile(file);
          showToast(t('app.mediaLoaded', { name: file.name }));
          return;
        default:
          showToast(t('app.unsupportedFormat', { ext: ext || 'file' }), undefined, 'error');
      }
    },
    [loadGlyphFile, uploadSvgFile, onUploadCustomFont, onModelFile, audioFile, mediaFile, showToast]
  );

  return {
    onModelFile,
    onResetModel,
    onSelectClip,
    onSelectSculpture,
    onAddSvg3D,
    uploadSvgFile,
    onLoadGlbUrl,
    onUploadCustomFont,
    globalFileDrop,
  };
}
