import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Command, CornerDownLeft, Search, X } from 'lucide-react';
import { t as translateNow, useI18n } from '../i18n/i18n';
import { Modal } from './ui/Modal';

export interface CommandPaletteAction {
  id: string;
  label: string;
  subtitle?: string;
  /** Category id; the shown (and searched) name comes from the catalogue (`palette.cat.<id>`). */
  category: 'workspace' | 'style' | 'scene' | 'template' | 'vfx' | 'project';
  shortcut?: string;
  keywords?: string;
  active?: boolean;
  onSelect: () => void;
}

export interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  actions: CommandPaletteAction[];
}

const CATEGORY_BADGE_STYLES: Record<CommandPaletteAction['category'], string> = {
  workspace: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
  style: 'bg-purple-500/15 text-purple-300 border-purple-400/25',
  scene: 'bg-blue-500/15 text-blue-300 border-blue-400/25',
  template: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/25',
  vfx: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  project: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25',
};

function fuzzySubsequenceScore(query: string, target: string): number {
  let qi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let firstMatchIdx = -1;

  for (let ti = 0; ti < target.length && qi < query.length; ti += 1) {
    if (target[ti] === query[qi]) {
      if (firstMatchIdx === -1) firstMatchIdx = ti;
      qi += 1;
      consecutive += 1;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 0;
    }
  }

  if (qi < query.length) return 0;
  const startBonus = firstMatchIdx === 0 ? 15 : Math.max(0, 10 - firstMatchIdx);
  return 20 + maxConsecutive * 5 + startBonus;
}

function scoreAction(action: CommandPaletteAction, tokens: string[]): number {
  const label = action.label.toLowerCase();
  const subtitle = (action.subtitle ?? '').toLowerCase();
  const category = translateNow(`palette.cat.${action.category}`).toLowerCase();
  const keywords = (action.keywords ?? '').toLowerCase();
  const combined = `${label} ${subtitle} ${category} ${keywords}`;

  let totalScore = 0;
  for (const token of tokens) {
    if (label.startsWith(token)) {
      totalScore += 120;
    } else if (label.includes(token)) {
      totalScore += 90;
    } else if (category.includes(token)) {
      totalScore += 65;
    } else if (subtitle.includes(token)) {
      totalScore += 55;
    } else if (keywords.includes(token)) {
      totalScore += 50;
    } else {
      const fuzzyLabel = fuzzySubsequenceScore(token, label);
      const fuzzyAll = fuzzyLabel > 0 ? fuzzyLabel : fuzzySubsequenceScore(token, combined);
      if (fuzzyAll === 0) return 0;
      totalScore += fuzzyAll;
    }
  }

  return totalScore;
}

interface CommandPaletteContentProps {
  onClose: () => void;
  actions: CommandPaletteAction[];
}

const CommandPaletteContent: React.FC<CommandPaletteContentProps> = ({
  onClose,
  actions,
}) => {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filteredActions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return actions;

    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const ranked: Array<{ action: CommandPaletteAction; score: number; order: number }> = [];

    for (let i = 0; i < actions.length; i += 1) {
      const action = actions[i];
      const score = scoreAction(action, tokens);
      if (score > 0) {
        ranked.push({ action, score, order: i });
      }
    }

    ranked.sort((a, b) => b.score - a.score || a.order - b.order);
    return ranked.map((entry) => entry.action);
  }, [actions, query]);

  const clampedIndex =
    filteredActions.length === 0
      ? -1
      : Math.max(0, Math.min(selectedIndex, filteredActions.length - 1));

  useEffect(() => {
    if (clampedIndex >= 0) {
      itemRefs.current[clampedIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [clampedIndex]);

  const executeAction = useCallback(
    (action: CommandPaletteAction) => {
      action.onSelect();
      onClose();
    },
    [onClose]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filteredActions.length === 0) return;
        setSelectedIndex((prev) => {
          const current = Math.max(0, Math.min(prev, filteredActions.length - 1));
          return (current + 1) % filteredActions.length;
        });
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filteredActions.length === 0) return;
        setSelectedIndex((prev) => {
          const current = Math.max(0, Math.min(prev, filteredActions.length - 1));
          return (current - 1 + filteredActions.length) % filteredActions.length;
        });
        return;
      }

      if (e.key === 'Enter') {
        if (clampedIndex >= 0 && filteredActions[clampedIndex]) {
          e.preventDefault();
          executeAction(filteredActions[clampedIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clampedIndex, executeAction, filteredActions, onClose]);

  return (
    <Modal
      open
      onClose={onClose}
      label={t('palette.title')}
      initialFocusRef={inputRef}
      fallbackFocusSelector="#hdr-palette, #hdr-menu"
      overlayClassName="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[11vh] sm:px-5 sm:pt-[14vh] bg-black/75 backdrop-blur-md"
      panelClassName="w-full max-w-xl rounded-2xl bg-[#070910] border border-white/10 shadow-[0_28px_90px_rgba(0,0,0,0.92),0_0_0_1px_rgba(56,189,248,0.08)] overflow-hidden flex flex-col"
    >
      <>
        {/* Search Input Header */}
        <div className="px-4 py-3.5 bg-[#05070d] border-b border-white/10 flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500/20 via-purple-500/20 to-white/5 border border-sky-400/25 flex items-center justify-center shrink-0">
            <Search className="w-3.5 h-3.5 text-sky-300" />
          </div>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.search')}
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={filteredActions[clampedIndex] ? `${listboxId}-${filteredActions[clampedIndex].id}` : undefined}
            className="flex-1 bg-transparent text-sm text-white placeholder:text-glyph-muted focus:outline-none min-w-0"
          />

          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label={t('palette.clear')}
              className="p-1 rounded-lg text-glyph-muted hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t('palette.close')}
            className="px-1.5 py-0.5 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-white/55 hover:text-white transition-colors shrink-0"
          >
            ESC
          </button>
        </div>

        {/* Results List */}
        <div
          className="max-h-[54vh] overflow-y-auto p-2 space-y-1"
          role="listbox"
          id={listboxId}
          aria-label={t('palette.results')}
        >
          {filteredActions.length === 0 ? (
            <div className="py-12 px-4 text-center flex flex-col items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-center">
                <Command className="w-4 h-4 text-glyph-muted" />
              </div>
              <p className="text-xs text-white/65">
                {t('palette.noResults')}{' '}
                <span className="font-mono text-sky-300">&ldquo;{query.trim()}&rdquo;</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedIndex(0);
                  inputRef.current?.focus();
                }}
                className="mt-1 px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-[11px] font-mono text-sky-300 transition-colors"
              >
                {t('palette.showAll')}
              </button>
            </div>
          ) : (
            filteredActions.map((action, index) => {
              const isHighlighted = index === clampedIndex;
              const badgeStyle = CATEGORY_BADGE_STYLES[action.category];

              return (
                <button
                  key={action.id}
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  type="button"
                  role="option"
                  id={`${listboxId}-${action.id}`}
                  tabIndex={-1}
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setSelectedIndex(index)}
                  onClick={() => executeAction(action)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                    isHighlighted
                      ? 'bg-gradient-to-r from-sky-500/15 via-purple-500/12 to-transparent border-sky-400/35 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.12)]'
                      : 'bg-transparent border-transparent hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 transition-all ${
                        action.active
                          ? 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]'
                          : isHighlighted
                            ? 'bg-purple-400/75'
                            : 'bg-white/15'
                      }`}
                    />

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-xs sm:text-[13px] font-medium truncate ${
                            isHighlighted ? 'text-white' : 'text-white/85'
                          }`}
                        >
                          {action.label}
                        </span>
                        {action.active && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono uppercase tracking-wider bg-sky-500/15 border border-sky-400/30 text-sky-300 shrink-0">
                            {t('palette.active')}
                          </span>
                        )}
                      </div>
                      {action.subtitle && (
                        <p className="text-[11px] text-glyph-muted truncate mt-0.5">
                          {action.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${badgeStyle}`}
                    >
                      {t(`palette.cat.${action.category}`)}
                    </span>

                    {action.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-mono text-white/65">
                        {action.shortcut}
                      </kbd>
                    )}

                    {isHighlighted && (
                      <CornerDownLeft className="w-3.5 h-3.5 text-sky-300/80 hidden sm:block" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2.5 bg-[#05070d] border-t border-white/10 flex items-center justify-between gap-2 text-[11px] font-mono text-glyph-muted">
          <span>{t('palette.hint')}</span>
          <span className="text-glyph-muted">
            {t('palette.count', { count: filteredActions.length })}
          </span>
        </div>
      </>
    </Modal>
  );
};

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  actions,
}) => {
  if (!open) return null;
  return <CommandPaletteContent onClose={onClose} actions={actions} />;
};
