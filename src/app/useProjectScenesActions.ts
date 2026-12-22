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
  renameScene: (index: number, name: string) => void;
  setTransition: (index: number, transition: SceneTransition) => void;
  exportScene: (index: number) => void;
  /** Adds a variable with a default value; false when the name is invalid or taken. */
  addVariable: (name: string, type: ProjectVariableType) => boolean;
  setVariableValue: (name: string, value: unknown) => void;
  removeVariable: (name: string) => void;
  /** Binds `field` of the open scene to variable `name` (`null` field: unbinds the variable). */
  bindVariable: (name: string, field: string | null) => void;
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
      bindVariable(name, field) {
        const { scenes, activeIndex, variables } = state();
        const scene = scenes[activeIndex];
        const variable = variables.find((v) => v.name === name);
        if (!scene || !variable) return;
        if (field !== null && BINDABLE_FIELDS[field] !== variable.type) return;
        for (const [f, v] of Object.entries(scene.bindings)) {
          if (v === name) slice.actions.setBinding(activeIndex, f, null);
        }
        if (field) {
          slice.actions.setBinding(activeIndex, field, name);
          reapplyBindings();
        }
      },
    };
  }, [runtime, compileAppliedShader, exportSceneGlyph]);
}
