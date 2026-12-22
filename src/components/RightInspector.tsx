import React, { useState } from 'react';
import { handleRovingKeyDown } from './ui/roving';
import { Clapperboard, Palette, RotateCcw, Sliders, Sparkles, Terminal } from 'lucide-react';
import { DEFAULT_CONFIG } from '../data/presets';
import { InspectorTab, StudioConfig } from '../types/studio';
import { useI18n } from '../i18n/i18n';
import { ColorTab } from './inspector/ColorTab';
import { FxTab } from './inspector/FxTab';
import { SceneTab } from './inspector/SceneTab';
import { StyleTab } from './inspector/StyleTab';
import { useLayerStack } from './inspector/useLayerStack';

interface RightInspectorProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  onReset: () => void;
  onUploadCustomFont?: (file: File) => void;
  onClearCustomFont?: () => void;
  onOpenGlslLab?: () => void;
  showLockscreenGuide?: boolean;
  onToggleLockscreenGuide?: () => void;
  /** Content of the "Project" tab (multi-scene project, Piano v10 F4); the tab exists only when given. */
  projectPanel?: React.ReactNode;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  config,
  onChange,
  onReset,
  onUploadCustomFont,
  onClearCustomFont,
  onOpenGlslLab,
  showLockscreenGuide,
  onToggleLockscreenGuide,
  projectPanel,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<InspectorTab>('ascii');
  const stack = useLayerStack(config, onChange);

  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'scene', label: t('inspector.tabScene'), icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'ascii', label: t('inspector.tabStyle'), icon: <Terminal className="w-3.5 h-3.5" /> },
    { id: 'color', label: t('inspector.tabColor'), icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'fx', label: 'VFX', icon: <Sparkles className="w-3.5 h-3.5" /> },
    ...(projectPanel
      ? [{ id: 'project' as const, label: t('inspector.tabProject'), icon: <Clapperboard className="w-3.5 h-3.5" /> }]
      : []),
  ];

  return (
    <aside aria-label={t('inspector.aside')} className="w-72 shrink-0 border-l border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col h-full overflow-hidden">
      <div
        role="tablist"
        aria-label={t('inspector.sections')}
        onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate: true })}
        className={`p-2 border-b border-white/10 grid ${projectPanel ? 'grid-cols-5' : 'grid-cols-4'} gap-1`}
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`inspector-tab-${t.id}`}
              aria-selected={active}
              aria-controls="inspector-tabpanel"
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`py-2 rounded-lg flex flex-col items-center justify-center gap-1 text-[10px] font-mono transition-all ${
                active
                  ? 'bg-sky-500/20 text-white border border-sky-400/40'
                  : 'text-glyph-muted hover:text-white/85 hover:bg-white/5 border border-transparent'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id="inspector-tabpanel"
        aria-labelledby={`inspector-tab-${tab}`}
        className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4"
      >
        {tab === 'scene' && (
          <SceneTab
            config={config}
            onChange={onChange}
            onOpenGlslLab={onOpenGlslLab}
            stack={stack}
            showLockscreenGuide={showLockscreenGuide}
            onToggleLockscreenGuide={onToggleLockscreenGuide}
          />
        )}
        {tab === 'ascii' && (
          <StyleTab
            config={config}
            onChange={onChange}
            onUploadCustomFont={onUploadCustomFont}
            onClearCustomFont={onClearCustomFont}
          />
        )}
        {tab === 'color' && <ColorTab config={config} onChange={onChange} />}
        {tab === 'fx' && <FxTab config={config} onChange={onChange} />}
        {tab === 'project' && projectPanel}
            </div>

      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={onReset}
          disabled={JSON.stringify(config) === JSON.stringify(DEFAULT_CONFIG)}
          className="w-full py-2 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-35 border border-white/10 text-xs font-mono text-white/75 flex items-center justify-center gap-2 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t('inspector.resetDefault')}</span>
        </button>
      </div>
    </aside>
  );
};

