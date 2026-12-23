import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Play, Plus, Square, Trash2, X } from 'lucide-react';
import type { ProjectScenesHandlers } from '../../app/useProjectScenesActions';
import { useI18n } from '../../i18n/i18n';
import { useAppStores } from '../../state/appStores';
import { useStore } from '../../state/createStore';
import type { ProjectScene, ProjectVariable, ProjectVariableType } from '../../types/project';
import { BINDABLE_FIELDS, resolveVariables } from '../../utils/projectVariables';
import { buildLiveSequence, sequenceDuration } from '../../utils/sceneSequence';

const BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-mono text-white/85 transition-colors';
const INPUT =
  'w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-[11px] font-mono text-white focus:border-sky-400/60';
const LABEL = 'block text-[11px] text-white/75 mb-1';

const HEX_PARTS = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * Splits a stored hex color (#rgb, #rgba, #rrggbb, #rrggbbaa) into the opaque `#rrggbb` that
 * <input type="color"> can show and the alpha suffix to keep when the user picks a new color (TD-070).
 */
export function splitHexColor(value: string): { rgb: string; alpha: string } {
  const m = HEX_PARTS.exec(value.trim());
  if (!m) return { rgb: '#000000', alpha: '' };
  let hex = m[1].toLowerCase();
  if (hex.length <= 4) hex = hex.replace(/./g, (c) => c + c);
  return { rgb: `#${hex.slice(0, 6)}`, alpha: hex.slice(6) };
}

type MoveControl = 'open' | 'up' | 'down';

function SceneList({ scenes, activeIndex, h }: { scenes: ProjectScene[]; activeIndex: number; h: ProjectScenesHandlers }) {
  const { t } = useI18n();
  const listRef = useRef<HTMLUListElement>(null);
  const hintId = useId();
  // After a move the row has a new place (and maybe a disabled button): focus goes back to the same control.
  const focusAfter = useRef<{ id: string; control: MoveControl } | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-scene-id]') ?? []).find(
      (el) => el.dataset.sceneId === target.id
    );
    const wanted = row?.querySelector<HTMLButtonElement>(`[data-control="${target.control}"]`);
    // A move button that just became disabled (first / last place) hands focus to the scene button.
    (wanted && !wanted.disabled ? wanted : row?.querySelector<HTMLButtonElement>('[data-control="open"]'))?.focus();
  }, [scenes]);

  const move = (index: number, direction: -1 | 1, control: MoveControl) => {
    const target = index + direction;
    if (target < 0 || target >= scenes.length) return;
    focusAfter.current = { id: scenes[index].id, control };
    setAnnouncement(t('scenes.moved', { name: scenes[index].name, position: target + 1, count: scenes.length }));
    h.moveScene(index, direction);
  };

  return (
    <>
      <ul ref={listRef} aria-label={t('scenes.list')} aria-describedby={scenes.length > 1 ? hintId : undefined} className="space-y-1">
        {scenes.map((scene, i) => (
          <li key={scene.id} data-scene-id={scene.id} className="flex items-center gap-1">
            <button
              type="button"
              data-control="open"
              aria-current={i === activeIndex ? 'true' : undefined}
              aria-label={t('scenes.open', { name: scene.name })}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              onClick={() => h.switchScene(i)}
              onKeyDown={(e) => {
                if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                e.preventDefault();
                move(i, e.key === 'ArrowUp' ? -1 : 1, 'open');
              }}
              className={`flex-1 min-w-0 truncate text-left rounded-lg border px-2 py-1.5 text-[11px] font-mono transition-colors ${
                i === activeIndex
                  ? 'border-sky-400/50 bg-sky-500/20 text-white'
                  : 'border-white/15 bg-white/[0.03] text-white/80 hover:bg-white/[0.07]'
              }`}
            >
              {scene.name}
            </button>
            <button type="button" data-control="up" className={`${BUTTON} p-1.5 disabled:opacity-40`} disabled={i === 0} aria-label={t('scenes.moveUp', { name: scene.name })} title={t('scenes.moveUp', { name: scene.name })} onClick={() => move(i, -1, 'up')}>
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button type="button" data-control="down" className={`${BUTTON} p-1.5 disabled:opacity-40`} disabled={i === scenes.length - 1} aria-label={t('scenes.moveDown', { name: scene.name })} title={t('scenes.moveDown', { name: scene.name })} onClick={() => move(i, 1, 'down')}>
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button type="button" className={`${BUTTON} p-1.5`} aria-label={t('scenes.exportScene', { name: scene.name })} title={t('scenes.exportScene', { name: scene.name })} onClick={() => h.exportScene(i)}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button type="button" className={`${BUTTON} p-1.5 disabled:opacity-40`} disabled={scenes.length <= 1} aria-label={t('scenes.delete', { name: scene.name })} title={t('scenes.delete', { name: scene.name })} onClick={() => h.deleteScene(i)}>
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {scenes.length > 1 && (
        <p id={hintId} className="text-[11px] text-white/75">{t('scenes.reorderHint')}</p>
      )}
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    </>
  );
}

function ActiveSceneFields({ scene, index, h }: { scene: ProjectScene; index: number; h: ProjectScenesHandlers }) {
  const { t } = useI18n();
  const nameId = useId();
  const transitionId = useId();
  const durationId = useId();
  return (
    <div className="space-y-2">
      <div>
        <label htmlFor={nameId} className={LABEL}>{t('scenes.name')}</label>
        <input
          id={nameId}
          key={`${scene.id}:${scene.name}`}
          className={INPUT}
          defaultValue={scene.name}
          maxLength={60}
          onBlur={(e) => h.renameScene(index, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </div>
      <div>
        <label htmlFor={transitionId} className={LABEL}>{t('scenes.transition')}</label>
        <select
          id={transitionId}
          className={INPUT}
          value={scene.transition.kind}
          onChange={(e) =>
            h.setTransition(index, {
              kind: e.target.value === 'fade' ? 'fade' : 'cut',
              duration: e.target.value === 'fade' ? Math.max(0.5, scene.transition.duration) : 0,
            })
          }
        >
          <option value="cut">{t('scenes.transitionCut')}</option>
          <option value="fade">{t('scenes.transitionFade')}</option>
        </select>
      </div>
      {scene.transition.kind === 'fade' && (
        <div>
          <label htmlFor={durationId} className={LABEL}>{t('scenes.transitionDuration')}</label>
          <input
            id={durationId}
            type="number"
            min={0}
            max={10}
            step={0.1}
            className={INPUT}
            value={scene.transition.duration}
            onChange={(e) => h.setTransition(index, { kind: 'fade', duration: Number(e.target.value) })}
          />
        </div>
      )}
    </div>
  );
}

/** Playhead on the strip; its own component because it re-renders on every played frame. */
function SequencePlayhead({ total }: { total: number }) {
  const { status, time } = useStore(useAppStores().sequence.store);
  if (status !== 'playing' || total <= 0) return null;
  return (
    <div
      data-testid="sequence-playhead"
      className="absolute inset-y-0 w-0.5 bg-white"
      style={{ left: `${Math.min(100, (time / total) * 100).toFixed(2)}%` }}
    />
  );
}

function SequencePlayButton({ onToggle }: { onToggle: () => void }) {
  const { t } = useI18n();
  const playing = useStore(useAppStores().sequence.store, (s) => s.status !== 'idle');
  const Icon = playing ? Square : Play;
  return (
    <button type="button" className={`${BUTTON} w-full py-1.5`} onClick={onToggle}>
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      {t(playing ? 'sequence.stop' : 'sequence.play')}
    </button>
  );
}

function SequenceStrip({ scenes, activeIndex, onToggle }: { scenes: ProjectScene[]; activeIndex: number; onToggle: () => void }) {
  const { t } = useI18n();
  const liveDuration = useStore(useAppStores().timeline.store, (s) => s.duration);
  const segments = useMemo(() => buildLiveSequence(scenes, activeIndex, liveDuration), [scenes, activeIndex, liveDuration]);
  const total = sequenceDuration(segments);
  return (
    <div className="space-y-1">
      <div className="relative flex h-3 w-full overflow-hidden rounded border border-white/15" aria-hidden="true">
        {segments.map((seg) => (
          <div
            key={scenes[seg.index].id}
            className={`relative h-full ${seg.index === activeIndex ? 'bg-sky-500/60' : 'bg-white/20'} border-r border-black/60`}
            style={{ width: `${total > 0 ? ((seg.end - seg.start) / total) * 100 : 0}%` }}
          >
            {seg.fadeOut > 0 && (
              <div
                className="absolute right-0 top-0 h-full bg-gradient-to-r from-transparent to-black/80"
                style={{ width: `${((seg.fadeOut / Math.max(0.001, seg.end - seg.start)) * 100).toFixed(1)}%` }}
              />
            )}
          </div>
        ))}
        <SequencePlayhead total={total} />
      </div>
      <p className="text-[11px] text-white/75 font-mono">
        {t('scenes.sequence', { count: scenes.length, seconds: total.toFixed(1) })}
      </p>
      <SequencePlayButton onToggle={onToggle} />
      <p className="text-[11px] text-white/75">{t('sequence.hint')}</p>
    </div>
  );
}

function VariableValueInput({ variable, h }: { variable: ProjectVariable; h: ProjectScenesHandlers }) {
  const { t } = useI18n();
  const label = t('vars.value', { name: variable.name });
  if (typeof variable.value === 'object') {
    return <span className="text-[11px] font-mono text-white/75">{t('vars.refersTo', { ref: variable.value.ref })}</span>;
  }
  if (variable.type === 'number') {
    return (
      <input type="number" aria-label={label} className={INPUT} value={Number(variable.value)} step={0.1}
        onChange={(e) => {
          if (e.target.value !== '') h.setVariableValue(variable.name, Number(e.target.value));
        }}
      />
    );
  }
  if (variable.type === 'color') {
    const { rgb, alpha } = splitHexColor(String(variable.value));
    return (
      <input type="color" aria-label={label} className="h-7 w-full rounded border border-white/15 bg-transparent"
        value={rgb} onChange={(e) => h.setVariableValue(variable.name, e.target.value + alpha)} />
    );
  }
  return (
    <input type="text" aria-label={label} className={INPUT} value={String(variable.value)} maxLength={200}
      onChange={(e) => h.setVariableValue(variable.name, e.target.value)} />
  );
}

function VariableRow({ variable, scene, unresolved, h }: { variable: ProjectVariable; scene: ProjectScene | undefined; unresolved: boolean; h: ProjectScenesHandlers }) {
  const { t } = useI18n();
  const bindings = scene?.bindings ?? {};
  const bound = Object.entries(bindings).filter(([, v]) => v === variable.name).map(([f]) => f);
  const addable = Object.entries(BINDABLE_FIELDS)
    .filter(([f, type]) => type === variable.type && bindings[f] !== variable.name)
    .map(([f]) => f);
  return (
    <li className="space-y-1 rounded-lg border border-white/10 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono text-white">{variable.name}</span>
        <button type="button" className={`${BUTTON} p-1.5`} aria-label={t('vars.remove', { name: variable.name })} title={t('vars.remove', { name: variable.name })} onClick={() => h.removeVariable(variable.name)}>
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <VariableValueInput variable={variable} h={h} />
      {unresolved && <p className="text-[11px] text-amber-200">{t('vars.unresolved', { name: variable.name })}</p>}
      {bound.length > 0 && (
        <>
          <ul aria-label={t('vars.boundFields', { name: variable.name })} className="flex flex-wrap gap-1">
            {bound.map((field) => (
              <li key={field} className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/10 pl-2 text-[11px] font-mono text-white">
                {field}
                <button type="button" className="p-1.5 rounded-md hover:bg-white/10" aria-label={t('vars.unbindField', { field, name: variable.name })} title={t('vars.unbindField', { field, name: variable.name })} onClick={() => h.unbindField(field)}>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-white/75">{t('vars.boundNote')}</p>
        </>
      )}
      {scene && addable.length > 0 && (
        <select
          aria-label={t('vars.bind', { name: variable.name })}
          className={INPUT}
          value=""
          onChange={(e) => {
            if (e.target.value) h.bindField(variable.name, e.target.value);
          }}
        >
          <option value="">{t('vars.unbound')}</option>
          {addable.map((f) => (
            <option key={f} value={f}>
              {bindings[f] ? t('vars.fieldTaken', { field: f, other: bindings[f] }) : f}
            </option>
          ))}
        </select>
      )}
    </li>
  );
}

function NewVariableForm({ h }: { h: ProjectScenesHandlers }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectVariableType>('number');
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const ok = h.addVariable(name, type);
        setInvalid(!ok);
        if (ok) setName('');
      }}
    >
      <div className="flex gap-1">
        <input aria-label={t('vars.newName')} placeholder={t('vars.newName')} className={INPUT} value={name} maxLength={32}
          aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
          onChange={(e) => setName(e.target.value)} />
        <select aria-label={t('vars.newType')} className={`${INPUT} w-24`} value={type} onChange={(e) => setType(e.target.value as ProjectVariableType)}>
          <option value="number">{t('vars.typeNumber')}</option>
          <option value="color">{t('vars.typeColor')}</option>
          <option value="text">{t('vars.typeText')}</option>
        </select>
      </div>
      {invalid && <p id={errorId} role="alert" className="text-[11px] text-amber-200">{t('vars.invalidName')}</p>}
      <button type="submit" className={`${BUTTON} w-full py-1.5`}>
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        {t('vars.add')}
      </button>
    </form>
  );
}

/**
 * Inspector "Project" tab (ADR-027, Piano v10 F4): scenes of a multi-scene project, the transition
 * of the open scene, the sequence strip, per-scene `.glyph` export and the shared variables.
 */
export function ProjectTab({ handlers: h, onToggleSequence }: { handlers: ProjectScenesHandlers; onToggleSequence: () => void }) {
  const { t } = useI18n();
  const stores = useAppStores();
  const { scenes, activeIndex, variables } = useStore(stores.projectScenes.store);
  const unresolved = useMemo(() => new Set(resolveVariables(variables).issues.map((i) => i.name)), [variables]);
  const scene = scenes[activeIndex];
  return (
    <div className="space-y-5">
      <section aria-labelledby="project-scenes-title" className="space-y-2">
        <h3 id="project-scenes-title" className="text-xs font-semibold text-white">{t('scenes.title')}</h3>
        {scenes.length === 0 ? (
          <p className="text-[11px] text-white/75">{t('scenes.single')}</p>
        ) : (
          <SceneList scenes={scenes} activeIndex={activeIndex} h={h} />
        )}
        <button type="button" className={`${BUTTON} w-full py-1.5`} onClick={h.addScene}>
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {t('scenes.add')}
        </button>
        {scene && <ActiveSceneFields scene={scene} index={activeIndex} h={h} />}
        {scenes.length > 1 && <SequenceStrip scenes={scenes} activeIndex={activeIndex} onToggle={onToggleSequence} />}
      </section>
      <section aria-labelledby="project-vars-title" className="space-y-2">
        <h3 id="project-vars-title" className="text-xs font-semibold text-white">{t('vars.title')}</h3>
        {variables.length === 0 ? (
          <p className="text-[11px] text-white/75">{t('vars.empty')}</p>
        ) : (
          <ul className="space-y-2">
            {variables.map((v) => (
              <VariableRow key={v.name} variable={v} scene={scene} unresolved={unresolved.has(v.name)} h={h} />
            ))}
          </ul>
        )}
        <NewVariableForm h={h} />
      </section>
    </div>
  );
}
