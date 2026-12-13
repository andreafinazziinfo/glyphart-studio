import { useMemo } from 'react';
import type { CommandPaletteAction } from '../components/CommandPaletteModal';
import { LOCALE_NATIVE_NAMES } from '../components/LanguageSwitcher';
import { RENDER_STYLES, SCENES } from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { dataText } from '../i18n/dataText';
import { t, useI18n } from '../i18n/i18n';
import type { AppStores } from '../state/appStores';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import type { TelemetryState } from '../state/telemetryStore';
import type { UiState } from '../state/uiStore';
import type { TemplateItem } from '../types/studio';

const selectConfig = (s: ConfigState) => s.config;
const selectHistoryPastCount = (s: ConfigState) => s.historyPast.length;
const selectHistoryFutureCount = (s: ConfigState) => s.historyFuture.length;
const selectTelemetry = (s: TelemetryState) => s.telemetry;
const selectNothing = () => null;
const selectWorkspaceMode = (s: UiState) => s.workspaceMode;
const selectZenMode = (s: UiState) => s.zenMode;
const selectShowTelemetry = (s: UiState) => s.showTelemetry;
const selectPaletteOpen = (s: UiState) => s.commandPaletteOpen;

export interface CommandPaletteHandlers {
  saveGlyphProject: () => void;
  resetAll: () => void;
  applyTemplate: (tpl: TemplateItem) => void;
  activeTemplateId: string | null;
}

/**
 * Command palette (Cmd+K) actions (TD-001, Piano v9 M2: moved from `App`). Labels follow the
 * config and the UI flags; toggles read the store at call time (TD-032). Live telemetry is read
 * only while the palette is open (its subtitle shows live numbers).
 */
export function useCommandPaletteActions(stores: AppStores, handlers: CommandPaletteHandlers): CommandPaletteAction[] {
  const { saveGlyphProject, resetAll, applyTemplate, activeTemplateId } = handlers;
  const { locale, setLocale } = useI18n();
  const config = useStore(stores.config.store, selectConfig);
  const historyPastCount = useStore(stores.config.store, selectHistoryPastCount);
  const historyFutureCount = useStore(stores.config.store, selectHistoryFutureCount);
  const workspaceMode = useStore(stores.ui.store, selectWorkspaceMode);
  const zenMode = useStore(stores.ui.store, selectZenMode);
  const showTelemetry = useStore(stores.ui.store, selectShowTelemetry);
  const paletteOpen = useStore(stores.ui.store, selectPaletteOpen);
  const paletteTelemetry = useStore(stores.telemetry.store, paletteOpen ? selectTelemetry : selectNothing);

  return useMemo<CommandPaletteAction[]>(() => {
    const ui = stores.ui.actions;
    const { update: updateConfig, undo, redo } = stores.config.actions;
    const latestConfig = () => stores.config.store.getState().config;
    const workspace = (
      id: string,
      label: string,
      subtitle: string,
      shortcut: string,
      mode: UiState['workspaceMode']
    ): CommandPaletteAction => ({
      id,
      label,
      subtitle,
      category: 'workspace',
      shortcut,
      active: workspaceMode === mode,
      onSelect: () => ui.switchWorkspace(mode),
    });
    const baseActions: CommandPaletteAction[] = [
      // Workspaces
      workspace('ws_studio', '3D Studio', t('palette.wsStudioSub'), '1', 'studio'),
      workspace('ws_nodes', 'Visual Node Graph', t('palette.wsNodesSub'), '2', 'nodes'),
      workspace('ws_paint', 'ASCII Paint Pro', t('palette.wsPaintSub'), '3', 'paint'),
      workspace('ws_glsl', 'Live GLSL / Shadertoy Lab', t('palette.wsGlslSub'), '4', 'glsl'),
      // Project & Quick Actions
      {
        id: 'proj_assets',
        label: t('palette.openAssets'),
        subtitle: t('palette.openAssetsSub'),
        category: 'project',
        shortcut: 'A',
        keywords: 'animals wolf dragon skull svg 3d glb cc0 objects library',
        onSelect: () => ui.setAssetLibraryOpen(true),
      },
      {
        id: 'proj_templates',
        label: t('palette.openTemplates'),
        subtitle: t('palette.openTemplatesSub'),
        category: 'project',
        shortcut: 'T',
        keywords: 'presets gallery remix templates',
        onSelect: () => ui.setTemplatesOpen(true),
      },
      {
        id: 'proj_gallery',
        label: t('palette.openGallery'),
        subtitle: t('palette.openGallerySub'),
        category: 'project',
        shortcut: 'G',
        keywords: 'gallery galleria remix works lavori salva', // i18n-ignore: search terms in both languages
        onSelect: () => stores.gallery.actions.setOpen(true),
      },
      {
        id: 'proj_save',
        label: t('palette.save'),
        subtitle: t('palette.saveSub'),
        category: 'project',
        shortcut: '⌘S',
        keywords: 'save export project file backup',
        onSelect: saveGlyphProject,
      },
      {
        id: 'proj_export',
        label: t('palette.export'),
        subtitle: t('palette.exportSub'),
        category: 'project',
        shortcut: '⌘E',
        keywords: 'mp4 gif zip ansi html react embed',
        onSelect: () => ui.setExportOpen(true),
      },
      {
        id: 'fx_split',
        label: config.splitView ? t('palette.splitOff') : t('palette.splitOn'),
        subtitle: t('palette.splitSub'),
        category: 'vfx',
        active: config.splitView,
        onSelect: () => updateConfig({ splitView: !latestConfig().splitView }),
      },
      {
        id: 'fx_loop',
        label: config.seamlessLoop ? t('palette.loopOff') : t('palette.loopOn'),
        subtitle: t('palette.loopSub', { seconds: config.loopDuration }),
        category: 'vfx',
        active: config.seamlessLoop,
        onSelect: () => updateConfig({ seamlessLoop: !latestConfig().seamlessLoop }),
      },
      {
        id: 'fx_overlay',
        label: config.overlay.enabled ? t('palette.overlayOff') : t('palette.overlayOn'),
        subtitle: `Layer 2: ${config.overlay.scene} (${config.overlay.blendMode})`,
        category: 'vfx',
        active: config.overlay.enabled,
        onSelect: () => {
          const { overlay } = latestConfig();
          updateConfig({ overlay: { ...overlay, enabled: !overlay.enabled } });
        },
      },
      {
        id: 'fx_zen',
        label: zenMode ? t('palette.zenOff') : t('palette.zenOn'),
        subtitle: t('palette.zenSub'),
        category: 'vfx',
        shortcut: 'H',
        active: zenMode,
        onSelect: () => ui.setZenMode((z) => !z),
      },
      {
        id: 'fx_telemetry',
        label: showTelemetry ? t('palette.telemetryOff') : t('palette.telemetryOn'),
        subtitle: (() => {
          const tel = paletteTelemetry ?? stores.telemetry.store.getState().telemetry;
          return t('palette.telemetrySub', { fps: tel.fps, passes: tel.passes, mb: tel.vramMb.toFixed(1) });
        })(),
        category: 'vfx',
        active: showTelemetry,
        onSelect: () => ui.setShowTelemetry((v) => !v),
      },
      {
        id: 'fx_undo',
        label: t('palette.undo'),
        subtitle: t('palette.steps', { count: historyPastCount }),
        category: 'vfx',
        shortcut: '⌘Z',
        onSelect: undo,
      },
      {
        id: 'fx_redo',
        label: t('palette.redo'),
        subtitle: t('palette.steps', { count: historyFutureCount }),
        category: 'vfx',
        shortcut: '⌘⇧Z',
        onSelect: redo,
      },
      {
        id: 'fx_reset',
        label: t('palette.reset'),
        subtitle: t('palette.resetSub'),
        category: 'vfx',
        onSelect: resetAll,
      },
    ];

    const styleActions: CommandPaletteAction[] = RENDER_STYLES.map((st) => ({
      id: `style_${st.id}`,
      label: t('palette.style', { name: st.name }),
      subtitle: dataText('renderStyle', st.id, 'desc', st.desc, locale),
      category: 'style',
      keywords: `${st.tag} render style`,
      active: config.renderStyle === st.id,
      onSelect: () => updateConfig({ renderStyle: st.id }),
    }));

    const sceneActions: CommandPaletteAction[] = SCENES.map((sc) => ({
      id: `scene_${sc.id}`,
      label: t('palette.scene', { name: sc.name }),
      subtitle: dataText('scene', sc.id, 'description', sc.description, locale),
      category: 'scene',
      keywords: `${sc.category} ${sc.tag}`,
      active: config.scene === sc.id,
      onSelect: () => {
        updateConfig({ scene: sc.id, customShader: { ...latestConfig().customShader, enabled: false } });
        if (workspaceMode !== 'studio') ui.switchWorkspace('studio');
      },
    }));

    const templateActions: CommandPaletteAction[] = TEMPLATES.map((tpl) => ({
      id: `tpl_${tpl.id}`,
      label: dataText('template', tpl.id, 'name', tpl.name, locale),
      subtitle: `${dataText('templateCategory', tpl.category, 'name', tpl.category, locale)} · ${dataText('template', tpl.id, 'description', tpl.description, locale)}`,
      category: 'template',
      keywords: `${tpl.badge} ${tpl.category}`,
      active: activeTemplateId === tpl.id,
      onSelect: () => applyTemplate(tpl),
    }));

    const languageAction: CommandPaletteAction = {
      id: 'lang_switch',
      label: t('lang.paletteTitle', { name: LOCALE_NATIVE_NAMES[locale === 'it' ? 'en' : 'it'] }),
      subtitle: t('lang.paletteDesc'),
      category: 'project',
      keywords: 'language lingua english italiano i18n locale', // i18n-ignore: search terms in both languages
      onSelect: () => void setLocale(locale === 'it' ? 'en' : 'it'),
    };

    return [...baseActions, languageAction, ...styleActions, ...sceneActions, ...templateActions];
  }, [
    stores,
    locale,
    setLocale,
    config,
    workspaceMode,
    zenMode,
    showTelemetry,
    paletteTelemetry,
    historyPastCount,
    historyFutureCount,
    saveGlyphProject,
    resetAll,
    applyTemplate,
    activeTemplateId,
  ]);
}
