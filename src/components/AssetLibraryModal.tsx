import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Check,
  CloudDownload,
  ExternalLink,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Search,
  Shapes,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CC0_EXTERNAL_SOURCES,
  CC0_ONLINE_MODELS,
  OnlineModelCategory,
  SCULPTURE_CATALOG,
  SVG_3D_ICONS,
  SculptureCategory,
  SvgIconCategory,
} from '../data/assetLibrary';
import { BuiltInSculptureId } from '../types/studio';
import { Modal } from './ui/Modal';
import { logger } from '../utils/logger';
import { t as translateNow, useI18n } from '../i18n/i18n';
import { dataText } from '../i18n/dataText';
import { isModelUrlAllowedByCsp, REMOTE_MODEL_ORIGINS } from '../security/cspPolicy';

const log = logger.scope('assets');

export interface AssetLibraryModalProps {
  open: boolean;
  onClose: () => void;
  activeSculpture: BuiltInSculptureId;
  onSelectSculpture: (id: BuiltInSculptureId, name: string) => void;
  onAddSvg3D: (name: string, svgMarkup: string, color: string) => void;
  onLoadGlbUrl: (url: string, name: string) => Promise<void>;
  onUploadModelFile: (file: File) => void;
  onUploadSvgFile: (file: File) => void;
}

type AssetTab = 'sculptures' | 'svg3d' | 'online_glb';

/** `all` is the "no filter" entry; category names are data (`src/data/assetLibrary.ts`) shown via `dataText`. */
const SCULPTURE_CATEGORIES: ('all' | SculptureCategory)[] = [
  'all',
  'Animali',
  'Sci-Fi',
  'Natura',
  'Arte & Simboli', // i18n-ignore: data category id
];

const SVG_CATEGORIES: ('all' | SvgIconCategory)[] = [
  'all',
  'Animali',
  'Sci-Fi & Cyber',
  'Simboli', // i18n-ignore: data category id
  'Oggetti & Musica', // i18n-ignore: data category id
];

const ONLINE_CATEGORIES: ('all' | OnlineModelCategory)[] = [
  'all',
  'Animali',
  'Personaggi',
  'Sci-Fi',
  'Oggetti', // i18n-ignore: data category id
];

function deriveNameFromUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const seg = u.pathname.split('/').filter(Boolean).pop() ?? translateNow('assets.remoteModel');
    return decodeURIComponent(seg).replace(/\.(glb|gltf|vrm|obj)$/i, '') || translateNow('assets.remoteModel');
  } catch (err) {
    // Unparseable URL: a generic label is fine, the load itself reports the real error.
    log.debug('deriveNameFromUrl fell back to default name', err);
    return translateNow('assets.remoteModel');
  }
}

export const AssetLibraryModal: React.FC<AssetLibraryModalProps> = ({
  open,
  onClose,
  activeSculpture,
  onSelectSculpture,
  onAddSvg3D,
  onLoadGlbUrl,
  onUploadModelFile,
  onUploadSvgFile,
}) => {
  const { t, locale } = useI18n();
  const catLabel = (cat: string) => (cat === 'all' ? t('assets.all') : dataText('assetCategory', cat, 'name', cat, locale));
  const [activeTab, setActiveTab] = useState<AssetTab>('sculptures');
  const [search, setSearch] = useState('');
  const [sculptureCat, setSculptureCat] = useState<'all' | SculptureCategory>('all');
  const [svgCat, setSvgCat] = useState<'all' | SvgIconCategory>('all');
  const [onlineCat, setOnlineCat] = useState<'all' | OnlineModelCategory>('all');

  const [customUrl, setCustomUrl] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filteredSculptures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SCULPTURE_CATALOG.filter((item) => {
      if (sculptureCat !== 'all' && item.category !== sculptureCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        dataText('sculpture', item.id, 'name', item.name, locale).toLowerCase().includes(q) ||
        dataText('sculpture', item.id, 'description', item.description, locale).toLowerCase().includes(q) ||
        item.tag.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [search, sculptureCat, locale]);

  const filteredSvgIcons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SVG_3D_ICONS.filter((item) => {
      if (svgCat !== 'all' && item.category !== svgCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        dataText('svgIcon', item.id, 'name', item.name, locale).toLowerCase().includes(q) ||
        dataText('svgIcon', item.id, 'description', item.description, locale).toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [search, svgCat, locale]);

  const filteredOnlineModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CC0_ONLINE_MODELS.filter((item) => {
      if (onlineCat !== 'all' && item.category !== onlineCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        dataText('onlineModel', item.id, 'description', item.description, locale).toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.license.toLowerCase().includes(q)
      );
    });
  }, [search, onlineCat, locale]);

  const titleId = useId();

  if (!open) return null;

  const handleSelectTab = (tab: AssetTab) => {
    setActiveTab(tab);
    setLoadError(null);
  };

  const handleLoadRemote = async (url: string, name: string, id: string) => {
    const trimmed = url.trim();
    if (!trimmed) {
      setLoadError(t('assets.urlRequired'));
      return;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      setLoadError(t('assets.urlScheme'));
      return;
    }
    if (!isModelUrlAllowedByCsp(trimmed)) {
      setLoadError(t('assets.hostBlocked', { hosts: REMOTE_MODEL_ORIGINS.map((o) => new URL(o).host).join(', ') }));
      return;
    }
    setLoadError(null);
    setLoadingId(id);
    try {
      await onLoadGlbUrl(trimmed, name);
      onClose();
    } catch (err) {
      log.warn('Remote model load failed', trimmed, err);
      const msg =
        err instanceof Error
          ? err.message
          : t('assets.remoteFailed');
      setLoadError(msg);
    } finally {
      setLoadingId(null);
    }
  };

  const handleLocalModelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onUploadModelFile(file);
    onClose();
  };

  const handleLocalSvgChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onUploadSvgFile(file);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      labelledBy={titleId}
      fallbackFocusSelector="#hdr-assets, #hdr-menu"
      panelClassName="w-full max-w-6xl max-h-[90vh] rounded-2xl bg-[#07070c] border border-white/10 shadow-[0_28px_90px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden"
    >
      {/* Hidden local file inputs */}
      <input
        ref={modelInputRef}
        type="file"
        accept=".glb,.gltf,.vrm,.obj"
        className="hidden"
        onChange={handleLocalModelChange}
      />
      <input
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="hidden"
        onChange={handleLocalSvgChange}
      />

      <>
        {/* Top Header */}
        <div className="px-5 py-4 bg-[#050507] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/25 via-sky-500/20 to-purple-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Box className="w-4 h-4 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id={titleId} className="text-sm sm:text-base font-semibold text-white tracking-tight">
                  {t('assets.title')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                  16 Offline · 16 SVG · 12 GLB
                </span>
              </div>
              <p className="text-[11px] font-mono text-glyph-muted truncate mt-0.5">
                {t('assets.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-glyph-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input aria-label={t('assets.search')}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('assets.searchPlaceholder')}
                className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-[#0a0a0f] border border-white/10 focus:border-sky-400/50 focus:outline-none text-xs text-white placeholder:text-glyph-muted transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('palette.clear')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-glyph-muted hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('assets.close')}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/65 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Tab Navigation Bar */}
        <div className="px-5 pt-3 pb-0 bg-[#0a0a0f]/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sculptures'}
              onClick={() => handleSelectTab('sculptures')}
              className={`px-3.5 py-2.5 text-xs font-medium rounded-t-xl border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'sculptures'
                  ? 'border-sky-400 text-white bg-sky-500/10'
                  : 'border-transparent text-white/55 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Box className="w-3.5 h-3.5 text-sky-300" />
              <span>{t('assets.tabSculptures', { count: SCULPTURE_CATALOG.length })}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'svg3d'}
              onClick={() => handleSelectTab('svg3d')}
              className={`px-3.5 py-2.5 text-xs font-medium rounded-t-xl border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'svg3d'
                  ? 'border-purple-400 text-white bg-purple-500/10'
                  : 'border-transparent text-white/55 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Shapes className="w-3.5 h-3.5 text-purple-300" />
              <span>{t('assets.tabSvg', { count: SVG_3D_ICONS.length })}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'online_glb'}
              onClick={() => handleSelectTab('online_glb')}
              className={`px-3.5 py-2.5 text-xs font-medium rounded-t-xl border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'online_glb'
                  ? 'border-emerald-400 text-white bg-emerald-500/10'
                  : 'border-transparent text-white/55 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-emerald-300" />
              <span>{t('assets.tabOnline')}</span>
            </button>
          </div>

          <div className="pb-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => modelInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-white/80 hover:text-white transition-colors inline-flex items-center gap-1.5"
            >
              <FileUp className="w-3.5 h-3.5 text-sky-300" />
              <span>{t('assets.import')}</span>
            </button>
          </div>
        </div>

        {/* Category Filter Strip per Tab */}
        <div className="px-5 py-2.5 bg-[#08080d] border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          {activeTab === 'sculptures' && (
            <>
              <div className="flex items-center gap-1.5 flex-wrap">
                {SCULPTURE_CATEGORIES.map((cat) => {
                  const selected = sculptureCat === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSculptureCat(cat)}
                      className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-all ${
                        selected
                          ? 'bg-sky-500/20 border-sky-400/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      {catLabel(cat)}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-mono text-glyph-muted">
                {t('assets.sculptureCount', { count: filteredSculptures.length, total: SCULPTURE_CATALOG.length })}
              </span>
            </>
          )}

          {activeTab === 'svg3d' && (
            <>
              <div className="flex items-center gap-1.5 flex-wrap">
                {SVG_CATEGORIES.map((cat) => {
                  const selected = svgCat === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSvgCat(cat)}
                      className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-all ${
                        selected
                          ? 'bg-purple-500/20 border-purple-400/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      {catLabel(cat)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => svgInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-500/25 to-sky-500/25 hover:from-purple-500/35 hover:to-sky-500/35 border border-purple-400/45 text-xs font-medium text-white transition-all inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-purple-200" />
                <span>{t('assets.uploadSvg')}</span>
              </button>
            </>
          )}

          {activeTab === 'online_glb' && (
            <>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ONLINE_CATEGORIES.map((cat) => {
                  const selected = onlineCat === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setOnlineCat(cat)}
                      className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-all ${
                        selected
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      {catLabel(cat)}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-mono text-glyph-muted">
                {t('assets.onlineCount', { count: filteredOnlineModels.length })}
              </span>
            </>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 bg-[#050507] space-y-6">
          {/* ===================================================== */}
          {/* TAB 1: 16 OFFLINE BUILT-IN 3D SCULPTURES              */}
          {/* ===================================================== */}
          {activeTab === 'sculptures' && (
            <>
              {filteredSculptures.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-sm text-white/75">{t('assets.noSculpture')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setSculptureCat('all');
                    }}
                    className="mt-3 px-3.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-xs text-sky-200"
                  >
                    {t('assets.resetFilters')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {filteredSculptures.map((item) => {
                    const isActive = activeSculpture === item.id;
                    const [c0, c1, c2] = item.accent;
                    return (
                      <article
                        key={item.id}
                        className={`group rounded-2xl bg-[#0a0a0f] border transition-all duration-200 flex flex-col overflow-hidden hover:-translate-y-0.5 ${
                          isActive
                            ? 'border-sky-400/65 shadow-[0_0_24px_rgba(56,189,248,0.22)]'
                            : 'border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div
                          className="relative px-3.5 pt-3 pb-3 border-b border-white/10"
                          style={{
                            background: `linear-gradient(135deg, ${c0}48 0%, ${c1}24 55%, ${c2}1c 100%)`,
                          }}
                        >
                          <div
                            className="absolute inset-x-0 top-0 h-[2px]"
                            style={{ background: `linear-gradient(90deg, ${c0}, ${c1}, ${c2})` }}
                          />
                          <div className="flex items-center justify-between gap-1.5 mb-2">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-white/60">
                              {catLabel(item.category)}
                            </span>
                            <div className="flex items-center gap-1">
                              {isActive && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/50 text-[9px] font-mono font-semibold text-sky-200 inline-flex items-center gap-0.5">
                                  <Check className="w-2.5 h-2.5" />
                                  {t('assets.active')}
                                </span>
                              )}
                              <span
                                className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold uppercase border"
                                style={{
                                  backgroundColor: `${c1}22`,
                                  borderColor: `${c1}60`,
                                  color: c2,
                                }}
                              >
                                {item.tag}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#050508]/95 border border-white/10 py-2.5 px-2 flex items-center justify-center">
                            <pre
                              className="font-mono text-[10.5px] leading-[1.3] select-none whitespace-pre"
                              style={{
                                backgroundImage: `linear-gradient(95deg, ${c1} 0%, ${c2} 65%, #ffffff 100%)`,
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                              }}
                            >
                              {item.asciiIcon.join('\n')}
                            </pre>
                          </div>
                        </div>

                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <h3 className="text-[13px] font-semibold text-white group-hover:text-sky-200 transition-colors">
                              {dataText('sculpture', item.id, 'name', item.name, locale)}
                            </h3>
                            <p className="text-[11px] leading-relaxed text-white/55 mt-1 line-clamp-2">
                              {dataText('sculpture', item.id, 'description', item.description, locale)}
                            </p>
                          </div>

                          <button
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              onSelectSculpture(item.id, dataText('sculpture', item.id, 'name', item.name, locale));
                              onClose();
                            }}
                            className={`w-full py-2 px-3 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 border ${
                              isActive
                                ? 'bg-sky-500/25 hover:bg-sky-500/35 border-sky-400/50 text-white'
                                : 'bg-white/[0.05] hover:bg-sky-500/20 border-white/10 hover:border-sky-400/45 text-white/90 hover:text-white'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                            <span>{t('assets.loadInStudio')}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ===================================================== */}
          {/* TAB 2: 16 SVG -> 3D EXTRUDED ICONS + UPLOAD           */}
          {/* ===================================================== */}
          {activeTab === 'svg3d' && (
            <>
              <div className="rounded-2xl bg-gradient-to-r from-purple-500/12 via-sky-500/10 to-transparent border border-purple-400/25 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-semibold text-white">
                    {t('assets.svgHeading')}
                  </h3>
                  <p className="text-[11px] text-white/55 mt-0.5">
                    {t('assets.svgDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => svgInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-purple-500/25 hover:bg-purple-500/35 border border-purple-400/50 text-xs font-medium text-white transition-all inline-flex items-center gap-1.5 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-purple-200" />
                  <span>{t('assets.uploadSvg')}</span>
                </button>
              </div>

              {filteredSvgIcons.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm text-white/75">{t('assets.noSvg')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredSvgIcons.map((icon) => {
                    const dataUri = `data:image/svg+xml;utf8,${encodeURIComponent(icon.svgMarkup)}`;
                    return (
                      <article
                        key={icon.id}
                        className="group rounded-2xl bg-[#0a0a0f] border border-white/10 hover:border-purple-400/45 transition-all duration-200 flex flex-col overflow-hidden hover:-translate-y-0.5"
                      >
                        <div className="relative p-4 bg-[#050508] border-b border-white/10 flex flex-col items-center justify-center">
                          <div
                            className="pointer-events-none absolute inset-0 opacity-20"
                            style={{
                              background: `radial-gradient(circle at 50% 45%, ${icon.color}66 0%, transparent 65%)`,
                            }}
                          />
                          <span className="self-end text-[9.5px] font-mono uppercase tracking-wider text-glyph-muted mb-1">
                            {catLabel(icon.category)}
                          </span>
                          <img
                            src={dataUri}
                            alt={dataText('svgIcon', icon.id, 'name', icon.name, locale)}
                            className="relative w-16 h-16 object-contain drop-shadow-[0_0_14px_rgba(255,255,255,0.18)] transition-transform duration-300 group-hover:scale-110"
                          />
                        </div>

                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-[13px] font-semibold text-white group-hover:text-purple-200 transition-colors">
                                {dataText('svgIcon', icon.id, 'name', icon.name, locale)}
                              </h3>
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                                style={{ backgroundColor: icon.color }}
                                aria-hidden="true"
                              />
                            </div>
                            <p className="text-[11px] leading-relaxed text-glyph-muted mt-1 line-clamp-2">
                              {dataText('svgIcon', icon.id, 'description', icon.description, locale)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onAddSvg3D(dataText('svgIcon', icon.id, 'name', icon.name, locale), icon.svgMarkup, icon.color);
                              onClose();
                            }}
                            className="w-full py-2 px-3 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-purple-500/25 border border-white/10 hover:border-purple-400/50 text-white/90 hover:text-white transition-all flex items-center justify-center gap-1.5"
                          >
                            <Shapes className="w-3.5 h-3.5 text-purple-300" />
                            <span>{t('assets.extrude')}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ===================================================== */}
          {/* TAB 3: 12 CC0 ONLINE GLB + CUSTOM URL + SOURCES       */}
          {/* ===================================================== */}
          {activeTab === 'online_glb' && (
            <>
              {/* Direct Remote URL Loader */}
              <div className="rounded-2xl bg-[#0a0a0f] border border-emerald-400/25 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-emerald-300" />
                    <h3 className="text-xs sm:text-sm font-semibold text-white">
                      {t('assets.remoteUrl')}
                    </h3>
                  </div>
                  <span className="text-[10.5px] font-mono text-glyph-muted">
                    {t('assets.corsHint')}
                  </span>
                </div>
                <form
                  className="flex flex-col sm:flex-row gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleLoadRemote(
                      customUrl,
                      deriveNameFromUrl(customUrl),
                      'custom_url'
                    );
                  }}
                >
                  <input aria-label={t('assets.urlLabel')}
                    type="url"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://raw.githubusercontent.com/.../modello.glb"
                    className="flex-1 px-3 py-2 rounded-xl bg-[#050508] border border-white/10 focus:border-emerald-400/50 focus:outline-none text-xs font-mono text-white placeholder:text-glyph-muted"
                  />
                  <button
                    type="submit"
                    disabled={loadingId !== null}
                    className="px-4 py-2 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 disabled:opacity-50 border border-emerald-400/50 text-xs font-medium text-white transition-all inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {loadingId === 'custom_url' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="w-3.5 h-3.5 text-emerald-200" />
                    )}
                    <span>{t('assets.loadUrl')}</span>
                  </button>
                </form>

                {loadError && (
                  <div className="flex items-center gap-2 text-[11px] text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-xl px-3 py-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{loadError}</span>
                  </div>
                )}
              </div>

              {/* 12 Curated Khronos CC0/MIT Models */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredOnlineModels.map((model) => {
                  const [c0, c1, c2] = model.accent;
                  const isLoading = loadingId === model.id;
                  return (
                    <article
                      key={model.id}
                      className="group rounded-2xl bg-[#0a0a0f] border border-white/10 hover:border-emerald-400/40 transition-all duration-200 flex flex-col overflow-hidden hover:-translate-y-0.5"
                    >
                      <div
                        className="relative px-3.5 pt-3 pb-3 border-b border-white/10"
                        style={{
                          background: `linear-gradient(135deg, ${c0}44 0%, ${c1}24 55%, ${c2}1c 100%)`,
                        }}
                      >
                        <div
                          className="absolute inset-x-0 top-0 h-[2px]"
                          style={{ background: `linear-gradient(90deg, ${c0}, ${c1}, ${c2})` }}
                        />
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-white/60">
                            {catLabel(model.category)}
                          </span>
                          <div className="flex items-center gap-1">
                            {model.animated && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono font-semibold text-amber-200">
                                {t('assets.animated')}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 text-[9px] font-mono text-white/80">
                              {model.format}
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#050508]/95 border border-white/10 py-2 px-2 flex items-center justify-center">
                          <pre
                            className="font-mono text-[10.5px] leading-[1.3] select-none whitespace-pre"
                            style={{
                              backgroundImage: `linear-gradient(95deg, ${c1} 0%, ${c2} 65%, #ffffff 100%)`,
                              WebkitBackgroundClip: 'text',
                              WebkitTextFillColor: 'transparent',
                            }}
                          >
                            {model.asciiIcon.join('\n')}
                          </pre>
                        </div>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-[13px] font-semibold text-white group-hover:text-emerald-200 transition-colors truncate">
                              {model.name}
                            </h3>
                            <span className="text-[10px] font-mono text-glyph-muted shrink-0">
                              {model.sizeLabel}
                            </span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-white/55 mt-1 line-clamp-2">
                            {dataText('onlineModel', model.id, 'description', model.description, locale)}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-[10px] font-mono text-glyph-muted">
                            <span>KhronosGroup Official</span>
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/10">
                              {model.license}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={loadingId !== null}
                            onClick={() => void handleLoadRemote(model.url, model.name, model.id)}
                            className="w-full py-2 px-3 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-emerald-500/25 disabled:opacity-50 border border-white/10 hover:border-emerald-400/50 text-white/90 hover:text-white transition-all flex items-center justify-center gap-1.5"
                          >
                            {isLoading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
                                <span>Download {model.format}...</span>
                              </>
                            ) : (
                              <>
                                <CloudDownload className="w-3.5 h-3.5 text-emerald-300" />
                                <span>{t('assets.loadFormat', { format: model.format })}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Curated External CC0 Libraries */}
              <div className="pt-2 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-white">
                      {t('assets.archives')}
                    </h3>
                    <p className="text-[11px] text-glyph-muted">
                      {t('assets.archivesDesc')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {CC0_EXTERNAL_SOURCES.map((src) => (
                    <a
                      key={src.id}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group rounded-xl bg-[#0a0a0f] border border-white/10 hover:border-white/25 p-3.5 flex flex-col justify-between gap-2.5 transition-all hover:-translate-y-0.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-xs font-semibold text-white group-hover:underline"
                            style={{ color: src.accent }}
                          >
                            {src.name}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-glyph-muted group-hover:text-white transition-colors shrink-0" />
                        </div>
                        <p className="text-[11px] leading-relaxed text-white/55 mt-1.5">
                          {dataText('assetSource', src.id, 'description', src.description, locale)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-glyph-muted pt-1 border-t border-white/[0.06]">
                        <span>{src.license}</span>
                        <span>{src.formats}</span>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#050507] border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-glyph-muted">
          <span>{t('assets.footer')}</span>
          <span className="hidden sm:inline">{t('assets.escHint')}</span>
        </div>
      </>
    </Modal>
  );
};
