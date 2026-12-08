import type { it } from './messages/it';

/** Plural forms of a message, selected with `Intl.PluralRules` from the `count` parameter. */
export interface PluralForms {
  readonly zero?: string;
  readonly one: string;
  readonly other: string;
}

export type MessageValue = string | PluralForms;

/** The Italian catalogue is the reference: its keys are the message keys of every locale. */
type Reference = typeof it;

export type MessageKey = keyof Reference;

/**
 * Shape every locale must satisfy: the same keys as the reference catalogue (a missing or extra key is a
 * type error), a plain string where the reference has a string and plural forms where it has plural forms.
 */
export type Catalogue = {
  readonly [K in MessageKey]: Reference[K] extends string ? string : PluralForms;
};

type Placeholders<S> = S extends `${string}{${infer P}}${infer Rest}` ? P | Placeholders<Rest> : never;

/** Names of the `{placeholder}`s of a message (plural messages always take `count`). */
export type MessageParams<K extends MessageKey> = Reference[K] extends string
  ? Placeholders<Reference[K]>
  : 'count' | Placeholders<Reference[K][keyof Reference[K]]>;

export type ParamValue = string | number;

/** `t(key)` for messages without placeholders, `t(key, { name: ... })` otherwise (all placeholders required). */
export type TArgs<K extends MessageKey> = [MessageParams<K>] extends [never]
  ? [params?: undefined]
  : [params: Record<MessageParams<K>, ParamValue>];

export type TFunction = <K extends MessageKey>(key: K, ...args: TArgs<K>) => string;

/** Keys of messages without placeholders: safe to store in data and translate later with `t(key)`. */
export type PlainMessageKey = { [K in MessageKey]: [MessageParams<K>] extends [never] ? K : never }[MessageKey];
