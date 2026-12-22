import type { ProjectScene, ProjectVariable, SceneTransition } from '../types/project';
import { createStore, type Store } from './createStore';

/**
 * Scenes and variables of a multi-scene project (`.glyph` v7, ADR-027, Piano v10 F4; slice per
 * ADR-008). The scene being edited lives in the usual slices (config, timeline, scene objects):
 * `scenes[activeIndex]` is its last snapshot and is refreshed when the user switches, saves or
 * exports. An empty `scenes` list means a plain single-scene project (the state before F4).
 */
export interface ProjectScenesState {
  scenes: ProjectScene[];
  activeIndex: number;
  variables: ProjectVariable[];
}

export function initialProjectScenesState(): ProjectScenesState {
  return { scenes: [], activeIndex: 0, variables: [] };
}

function mapScene(
  store: Store<ProjectScenesState>,
  index: number,
  fn: (scene: ProjectScene) => ProjectScene
): void {
  store.setState((s) =>
    index >= 0 && index < s.scenes.length ? { scenes: s.scenes.map((sc, i) => (i === index ? fn(sc) : sc)) } : {}
  );
}

export function createProjectScenesActions(store: Store<ProjectScenesState>) {
  return {
    /** Replaces the whole project (import, autosave restore). */
    load(scenes: ProjectScene[], activeIndex: number, variables: ProjectVariable[]) {
      store.setState({
        scenes,
        activeIndex: Math.min(Math.max(0, scenes.length - 1), Math.max(0, activeIndex)),
        variables,
      });
    },
    /** Back to a single-scene project (a v5 file was opened). */
    reset() {
      store.setState(initialProjectScenesState());
    },
    replaceScene(index: number, scene: ProjectScene) {
      mapScene(store, index, () => scene);
    },
    setActiveIndex(index: number) {
      store.setState((s) => ({ activeIndex: Math.min(Math.max(0, s.scenes.length - 1), Math.max(0, index)) }));
    },
    renameScene(index: number, name: string) {
      mapScene(store, index, (sc) => ({ ...sc, name }));
    },
    setTransition(index: number, transition: SceneTransition) {
      mapScene(store, index, (sc) => ({ ...sc, transition }));
    },
    /** Binds `field` of scene `index` to variable `name`, or unbinds it with `null`. */
    setBinding(index: number, field: string, name: string | null) {
      mapScene(store, index, (sc) => {
        const bindings = { ...sc.bindings };
        if (name) bindings[field] = name;
        else delete bindings[field];
        return { ...sc, bindings };
      });
    },
    setVariables(variables: ProjectVariable[]) {
      store.setState({ variables });
    },
    /** Removes a variable and every binding (in every scene) that pointed at it. */
    removeVariable(name: string) {
      store.setState((s) => ({
        variables: s.variables.filter((v) => v.name !== name),
        scenes: s.scenes.map((sc) => ({
          ...sc,
          bindings: Object.fromEntries(Object.entries(sc.bindings).filter(([, v]) => v !== name)),
        })),
      }));
    },
  };
}

export type ProjectScenesActions = ReturnType<typeof createProjectScenesActions>;

export interface ProjectScenesSlice {
  store: Store<ProjectScenesState>;
  actions: ProjectScenesActions;
}

export function createProjectScenesSlice(initial: ProjectScenesState = initialProjectScenesState()): ProjectScenesSlice {
  const store = createStore(initial);
  return { store, actions: createProjectScenesActions(store) };
}
