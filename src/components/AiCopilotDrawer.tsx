import React, { useEffect, useRef, useState } from 'react';
import { Bot, Cpu, Radio, Sparkles, X } from 'lucide-react';
import { Modal } from './ui/Modal';
import { handleRovingKeyDown } from './ui/roving';
import { useI18n } from '../i18n/i18n';
import { InstantTab } from './copilot/InstantTab';
import { LlmTab } from './copilot/LlmTab';
import { RelayTab } from './copilot/RelayTab';
import type { CopilotTab } from './copilot/shared';
import { useLlmCopilot } from './copilot/useLlmCopilot';
import { useOfflineCopilot } from './copilot/useOfflineCopilot';
import { useRelayConnection } from './copilot/useRelayConnection';

// The planner, executor and shared types live in `./copilot/` (TD-042); re-exported for the public API and tests.
export { planOfflinePromptActions } from './copilot/offlinePlanner';
export { executeAllowlistedAction } from './copilot/actionExecutor';
export type { CopilotAction } from './copilot/types';

export interface AiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

interface TabDef {
  id: CopilotTab;
  label: string;
  icon: React.ReactNode;
  /** Tailwind classes of the selected state (one accent per tab). */
  activeClass: string;
}

const TAB_DEFS: TabDef[] = [
  {
    id: 'instant',
    label: 'Instant',
    icon: <Cpu className="h-3.5 w-3.5" />,
    activeClass: 'bg-sky-500/20 text-sky-200 border border-sky-400/30',
  },
  {
    id: 'llm',
    label: 'BYOK / Ollama',
    icon: <Bot className="h-3.5 w-3.5" />,
    activeClass: 'bg-purple-500/20 text-purple-200 border border-purple-400/30',
  },
  {
    id: 'relay',
    label: 'Live MCP',
    icon: <Radio className="h-3.5 w-3.5" />,
    activeClass: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30',
  },
];

const TAB_IDLE_CLASS = 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent';

export const AiCopilotDrawer: React.FC<AiCopilotDrawerProps> = ({ open, onClose, onNotify }) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<CopilotTab>('instant');

  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const offline = useOfflineCopilot(onNotifyRef);
  const llm = useLlmCopilot(onNotifyRef);
  const relay = useRelayConnection(onNotifyRef);

  // Close on Escape while drawer is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Modal
      open
      onClose={onClose}
      label="GlyphArt Studio AI Copilot"
      fallbackFocusSelector="#hdr-copilot, #hdr-menu"
      overlayClassName="fixed inset-0 z-50 flex justify-end bg-black/65"
      panelClassName="relative flex h-full w-full max-w-[440px] flex-col border-l border-white/12 bg-[#070910]/98 text-slate-100 shadow-2xl"
    >
      <>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500/25 via-purple-500/25 to-fuchsia-500/25 border border-sky-400/30">
              <Sparkles className="h-4 w-4 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-white">AI Copilot</h2>
                <span className="rounded-full border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                  v6.0
                </span>
                {relay.relayStatus === 'connected' && (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    MCP LIVE
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {t('copilot.optIn')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition"
            aria-label={t('copilot.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label={t('copilot.modes')}
          onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate: true })}
          className="grid grid-cols-3 gap-1 border-b border-white/10 bg-black/30 p-1.5"
        >
          {TAB_DEFS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`copilot-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls="copilot-tabpanel"
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                activeTab === tab.id ? tab.activeClass : TAB_IDLE_CLASS
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div
          role="tabpanel"
          id="copilot-tabpanel"
          aria-labelledby={`copilot-tab-${activeTab}`}
          className="flex-1 overflow-y-auto p-4 space-y-4"
        >
          {activeTab === 'instant' && <InstantTab {...offline} />}
          {activeTab === 'llm' && <LlmTab {...llm} />}
          {activeTab === 'relay' && <RelayTab {...relay} />}
        </div>
      </>
    </Modal>
  );
};

export default AiCopilotDrawer;
