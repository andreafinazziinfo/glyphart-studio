// Minimal Vue 3 ambient declarations so `npm run typecheck` and `packages/player/build.mjs`
// can type-check and emit declarations for `packages/player/vue.ts` without installing `vue`.
declare module 'vue' {
  export interface Ref<T = unknown> {
    value: T;
  }

  export type PropConstructor<T = unknown> =
    | { new (...args: never[]): T & object }
    | { (): T };

  export type PropType<T> = PropConstructor<T> | readonly PropConstructor<T>[];

  export interface PropOptions<T = unknown> {
    type?: PropType<T> | null;
    default?: T;
    required?: boolean;
  }

  type InferProp<T> = T extends PropOptions<infer V>
    ? V | undefined
    : T extends PropType<infer V>
      ? V | undefined
      : T extends StringConstructor
        ? string | undefined
        : T extends NumberConstructor
          ? number | undefined
          : T extends BooleanConstructor
            ? boolean | undefined
            : unknown;

  export type ExtractPropTypes<P> = {
    readonly [K in keyof P]: InferProp<P[K]>;
  };

  export interface VNode {
    type: unknown;
    props: Record<string, unknown> | null;
    children?: unknown;
  }

  export interface SetupContext {
    attrs: Record<string, unknown>;
    expose: (exposed?: Record<string, unknown>) => void;
  }

  export interface App {
    component(name: string, component: unknown): App;
    directive(name: string, directive: unknown): App;
  }

  export interface Plugin {
    install(app: App, ...options: unknown[]): unknown;
  }

  export interface DirectiveBinding<V = unknown> {
    value: V;
    oldValue: V | null | undefined;
  }

  export interface ObjectDirective<T = HTMLElement, V = unknown> {
    mounted?: (el: T, binding: DirectiveBinding<V>) => void;
    updated?: (el: T, binding: DirectiveBinding<V>) => void;
    unmounted?: (el: T, binding: DirectiveBinding<V>) => void;
  }

  export type WatchSource<T = unknown> = (() => T) | Ref<T>;

  export interface WatchOptions {
    deep?: boolean;
    immediate?: boolean;
  }

  export interface DefineComponent<P = Record<string, unknown>> {
    name?: string;
    props?: P;
    setup?: (props: ExtractPropTypes<P>, ctx: SetupContext) => (() => VNode) | Record<string, unknown>;
  }

  export function ref<T = undefined>(value?: T): Ref<T | undefined>;
  export function ref<T>(value: T): Ref<T>;
  export function h(type: string | object, props?: Record<string, unknown> | null, children?: unknown): VNode;
  export function onMounted(fn: () => void): void;
  export function watch<T>(
    source: WatchSource<T>,
    cb: (value: T, oldValue: T | undefined) => void,
    options?: WatchOptions
  ): () => void;
  export function defineComponent<P extends Record<string, unknown>>(options: {
    name?: string;
    inheritAttrs?: boolean;
    props?: P;
    setup?: (props: ExtractPropTypes<P>, ctx: SetupContext) => (() => VNode) | Record<string, unknown>;
  }): DefineComponent<P>;
}
