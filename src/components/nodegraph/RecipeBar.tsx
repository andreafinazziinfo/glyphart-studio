import React from 'react';
import { Radio, RotateCcw, Wand2, Workflow, Cpu } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { MAX_LFO_NODES } from './lfo';
import { NODE_RECIPES, type NodeRecipe } from './recipes';

interface RecipeBarProps {
  lfoCount: number;
  activeRecipeId: string | null;
  onAddLfo: () => void;
  onApplyRecipe: (recipe: NodeRecipe) => void;
  onResetGraph: () => void;
}

/** Top bar: title, LFO spawner, one-click recipes and "Rewire All". */
export const RecipeBar: React.FC<RecipeBarProps> = ({
  lfoCount,
  activeRecipeId,
  onAddLfo,
  onApplyRecipe,
  onResetGraph,
}) => {
  const { t } = useI18n();
  return (
    <div className="shrink-0 px-3.5 py-2.5 border-b border-white/10 bg-[#070911]/95 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 z-10">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500/25 to-purple-500/25 border border-sky-400/35 flex items-center justify-center text-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.2)]">
          <Workflow className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-white tracking-tight">
              Visual Node Graph &amp; FX Composer
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-[9px] font-mono text-sky-300">
              <Cpu className="w-2.5 h-2.5" />
              NO-CODE GPU
            </span>
          </div>
          <p className="text-[10px] text-glyph-muted hidden md:block">
            {t('nodes.wireHint')}
          </p>
        </div>
      </div>

      {/* One-Click Recipe Presets + Modular LFO Spawner */}
      <div className="flex items-center flex-wrap gap-1.5">
        <button
          type="button"
          onClick={onAddLfo}
          disabled={lfoCount >= MAX_LFO_NODES}
          title={
            lfoCount >= MAX_LFO_NODES
              ? t('nodes.lfoLimit', { max: MAX_LFO_NODES })
              : t('nodes.lfoAddHint')
          }
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono border transition-all ${
            lfoCount >= MAX_LFO_NODES
              ? 'bg-emerald-500/5 border-white/10 text-glyph-muted cursor-not-allowed'
              : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200 hover:text-white shadow-[0_0_14px_rgba(52,211,153,0.18)] cursor-pointer'
          }`}
        >
          <Radio className="w-3 h-3" />
          <span>{t('nodes.addLfo')}</span>
          <span className="px-1 py-0.5 rounded bg-black/40 text-[9px] text-emerald-300">
            {lfoCount}/{MAX_LFO_NODES}
          </span>
        </button>

        <span className="hidden xl:inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-glyph-muted mx-0.5">
          <Wand2 className="w-3 h-3 text-purple-400" />
          Recipes:
        </span>
        {NODE_RECIPES.map((recipe) => {
          const isRecipeActive = activeRecipeId === recipe.id;
          return (
            <button
              key={recipe.id}
              type="button"
              aria-pressed={isRecipeActive}
              onClick={() => onApplyRecipe(recipe)}
              className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-all cursor-pointer ${
                isRecipeActive
                  ? 'bg-gradient-to-r from-sky-500/25 to-purple-500/25 border-sky-400/60 text-white shadow-[0_0_16px_rgba(56,189,248,0.25)]'
                  : 'bg-white/[0.03] border-white/10 text-white/75 hover:text-white hover:bg-white/[0.07] hover:border-sky-400/40'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full bg-gradient-to-r ${recipe.accent} shrink-0`}
              />
              <span>{recipe.name}</span>
              <span className="hidden lg:inline text-[9px] font-mono text-glyph-muted group-hover:text-sky-300/80">
                {recipe.badge}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onResetGraph}
          title="Reset node layout & rewire all stages"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-white/25 text-[11px] font-mono text-white/70 hover:text-white transition-all cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden sm:inline">Rewire All</span>
        </button>
      </div>
    </div>
  );
};
