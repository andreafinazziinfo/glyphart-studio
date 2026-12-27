import { useMemo } from 'react';
import type { ProjectVariable, ProjectVariableType, ProjectVariableValue, SceneTransition } from '../types/project';
import { createSceneId, defaultSceneName, MULTI_SCENE_LIMITS, normalizeTransition } from '../utils/multiSceneCodec';
import {
  BINDABLE_FIELDS,
  bindingsPatch,
  resolveVariables,
  sanitizeVariableLiteral,
  sanitizeVariableName,
  VARIABLE_LIMITS,
} from '../utils/projectVariables';
import { applySceneToStudio, captureLiveScene, commitLiveScene } from './projectScenes';
import type { ProjectIO } from './useProjectIO';
import type { ShaderActions } from './useShaderActions';
import type { StudioRuntime } from './useStudioRuntime';

export interface ProjectScenesHandlers {
  switchScene: (index: number) => void;
  addScene: () => void;
  deleteScene: (index: number) => void;
  /** Moves scene `index` one place up (-1) or down (+1) in the sequence; the open scene stays open. */
  moveScene: (index: number, direction: -1 | 1) => void;
  renameScene: (index: number, name: string) => void;
  setTransition: (index: number, transition: SceneTransition) => void;
  exportScene: (index: number) => void;
  /** Adds a variable with a default value; false when the name is invalid or taken. */
  addVariable: (name: string, type: ProjectVariableType) => boolean;
  setVariableValue: (name: string, value: unknown) => void;
  removeVariable: (name: string) => void;
  /**
   * Links `field` of the open scene to variable `name`. A variable can drive several fields; a field
   * follows one variable, so a field linked to another variable moves to this one. False when the
   * field does not exist, has another type than the variable or the binding limit is reached.
   */
  bindField: (name: string, field: string) => boolean;
  /** Removes the link of `field` in the open scene. */
  unbindField: (field: string) => void;
}

const DEFAULT_VALUES: Record<ProjectVariableType, ProjectVariableValue> = {
  number: 1,
  color: '#38bdf8',
  text: 'GLYPHART',
};

/**
 * Scene and variable editing of multi-scene projects (ADR-027, Piano v10 F4). Every handler reads
 * the stores at call time; a scene switch goes through `applySceneToStudio`, i.e. the same store
 * writes and engine calls as opening a `.glyph`.
 */
export function useProjectScenesActions(
  runtime: StudioRuntime,
  shader: Pick<ShaderActions, 'compileAppliedShader'>,
  project: Pick<ProjectIO, 'exportSceneGlyph'>
): ProjectScenesHandlers {
  const { compileAppliedShader } = shader;
  const { exportSceneGlyph } = project;
  return useMemo(() => {
    const slice = runtime.stores.projectScenes;
    const state = () => slice.store.getState();

    /** Pushes the variable values bound in the open scene into the live config. */
    const reapplyBindings = () => {
      const { scenes, activeIndex, variables } = state();
      const scene = scenes[activeIndex];
      if (!scene) return;
      const patch = bindingsPatch(runtime.latestConfig(), scene.bindings, resolveVariables(variables).values);
      if (Object.keys(patch).length > 0) runtime.updateConfig(patch);
    };

    const loadScene = (index: number) => {
      const { scenes, variables } = state();
      slice.actions.setActiveIndex(index);
      applySceneToStudio(runtime, scenes[index], variables, compileAppliedShader);
      // A switch starts a fresh undo history: the config history is not scene-aware, so undoing across
      // scenes would paste the previous scene's config over the new scene's keyframes (TD-068 5).
      runtime.stores.config.actions.clearHistory();
    };

    return {
      switchScene(index) {
        const scenes = commitLiveScene(runtime);
        if (index === state().activeIndex || index < 0 || index >= scenes.length) return;
        loadScene(index);
      },
      addScene() {
        const scenes = commitLiveScene(runtime);
        if (scenes.length >= MULTI_SCENE_LIMITS.MAX_SCENES) return;
        const { activeIndex, variables } = state();
        // The new scene starts as a copy of the open one, so the live slices already hold it.
        const copy = {
          ...captureLiveScene(runtime, scenes[activeIndex]),
          id: createSceneId(),
          name: defaultSceneName(scenes.length),
          transition: { kind: 'cut', duration: 0 } as SceneTransition,
        };
        slice.actions.load([...scenes, copy], scenes.length, variables);
      },
      deleteScene(index) {
        const scenes = commitLiveScene(runtime);
        if (scenes.length <= 1 || index < 0 || index >= scenes.length) return;
        const { activeIndex, variables } = state();
        const rest = scenes.filter((_, i) => i !== index);
        if (index === activeIndex) {
          slice.actions.load(rest, Math.min(index, rest.length - 1), variables);
          loadScene(Math.min(index, rest.length - 1));
        } else {
          slice.actions.load(rest, index < activeIndex ? activeIndex - 1 : activeIndex, variables);
        }
      },
      moveScene(index, direction) {
        const scenes = commitLiveScene(runtime);
        const target = index + direction;
        if (index < 0 || index >= scenes.length || target < 0 || target >= scenes.length) return;
        const { activeIndex, variables } = state();
        const openId = scenes[activeIndex].id;
        const next = [...scenes];
        [next[index], next[target]] = [next[target], next[index]];
        // Only the order changes: the live slices keep the open scene, so nothing is applied to the
        // engine and nothing enters the undo history. Each scene keeps its own transition.
        slice.actions.load(next, next.findIndex((sc) => sc.id === openId), variables);
      },
      renameScene(index, name) {
        const clean = name.replace(/\s+/g, ' ').slice(0, MULTI_SCENE_LIMITS.MAX_SCENE_NAME_CHARS);
        slice.actions.renameScene(index, clean.trim().length > 0 ? clean : defaultSceneName(index));
      },
      setTransition(index, transition) {
        slice.actions.setTransition(index, normalizeTransition(transition));
      },
      exportScene(index) {
        exportSceneGlyph(index);
      },
      addVariable(name, type) {
        const clean = sanitizeVariableName(name);
        const { variables } = state();
        if (!clean || variables.length >= VARIABLE_LIMITS.MAX_VARIABLES) return false;
        if (variables.some((v) => v.name === clean)) return false;
        commitLiveScene(runtime);
        const variable: ProjectVariable = { name: clean, type, value: DEFAULT_VALUES[type] };
        slice.actions.setVariables([...state().variables, variable]);
        return true;
      },
      setVariableValue(name, value) {
        const { variables } = state();
        const target = variables.find((v) => v.name === name);
        const clean = target ? sanitizeVariableLiteral(target.type, value) : undefined;
        if (!target || clean === undefined) return;
        slice.actions.setVariables(variables.map((v) => (v.name === name ? { ...v, value: clean } : v)));
        reapplyBindings();
      },
      removeVariable(name) {
        slice.actions.removeVariable(name);
      },
      bindField(name, field) {
        const { scenes, activeIndex, variables } = state();
        const scene = scenes[activeIndex];
        const variable = variables.find((v) => v.name === name);
        if (!scene || !variable) return false;
        if (!Object.prototype.hasOwnProperty.call(BINDABLE_FIELDS, field) || BINDABLE_FIELDS[field] !== variable.type) return false;
        if (!(field in scene.bindings) && Object.keys(scene.bindings).length >= VARIABLE_LIMITS.MAX_BINDINGS) return false;
        slice.actions.setBinding(activeIndex, field, name);
        reapplyBindings();
        return true;
      },
      unbindField(field) {
        const { scenes, activeIndex } = state();
        if (scenes[activeIndex] && field in scenes[activeIndex].bindings) slice.actions.setBinding(activeIndex, field, null);
      },
    };
  }, [runtime, compileAppliedShader, exportSceneGlyph]);
}
