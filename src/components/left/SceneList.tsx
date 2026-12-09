import React from 'react';
import { SCENES } from '../../data/presets';
import { dataText } from '../../i18n/dataText';
import type { SceneId } from '../../types/studio';

interface SceneListProps {
  activeScene: SceneId;
  onSelectScene: (id: SceneId) => void;
}

/** One selectable card per scene (name, tag, description). */
export const SceneList: React.FC<SceneListProps> = ({ activeScene, onSelectScene }) => (
  <>
    {SCENES.map((scene) => {
      const active = activeScene === scene.id;
      return (
        <button
          key={scene.id}
          type="button"
          aria-pressed={active}
          onClick={() => onSelectScene(scene.id)}
          className={`w-full text-left p-2.5 rounded-xl border transition-all group ${
            active
              ? 'bg-white/[0.08] border-sky-400/50 shadow-[0_0_24px_rgba(56,189,248,0.14)]'
              : 'bg-white/[0.02] border-white/[0.06] hover:border-white/20 hover:bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full bg-gradient-to-r ${scene.accent} shrink-0 ${
                  active ? 'scale-125' : 'opacity-70 group-hover:opacity-100'
                }`}
              />
              <span className="text-xs font-semibold text-white truncate">
                {dataText('scene', scene.id, 'name', scene.name)}
              </span>
            </div>
            <span
              className={`font-mono text-[9px] px-1.5 py-0.5 rounded shrink-0 ${
                active
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                  : 'bg-white/5 text-glyph-muted'
              }`}
            >
              {scene.tag}
            </span>
          </div>
          <p className="text-[10.5px] leading-snug text-glyph-muted group-hover:text-white/65">
            {dataText('scene', scene.id, 'description', scene.description)}
          </p>
        </button>
      );
    })}
  </>
);
