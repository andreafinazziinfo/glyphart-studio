import type { ProjectVariable, ProjectVariableType, ProjectVariableValue } from '../types/project';
import type { StudioConfig } from '../types/studio';
import { cleanText, LIMITS, sanitizeHexColor, sanitizeStudioConfigPatch } from './configValidation';

/**
 * Project variables of multi-scene projects (`.glyph` v7, ADR-027, Piano v10 F4). Pure module, no
 * React and no stores. Everything here reads untrusted file content: it never throws, bounds every
 * loop and returns plain data; values reach the config only through `sanitizeStudioConfigPatch`.
 */
export const VARIABLE_LIMITS = {
  MAX_VARIABLES: 64,
  /** Raw entries inspected at most (a hostile array cannot burn CPU). */
  MAX_RAW_ENTRIES: 1000,
  MAX_NAME_CHARS: 32,
  MAX_TEXT_CHARS: LIMITS.MAX_KINETIC_TEXT,
  /** Longest chain of references followed; a longer one is rejected like a cycle. */
  MAX_REF_DEPTH: 16,
  MAX_ABS_NUMBER: 1_000_000,
  MAX_BINDINGS: 64,
} as const;

const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VARIABLE_TYPES: readonly ProjectVariableType[] = ['number', 'color', 'text'];

/** Config fields a variable can drive, with the variable type each one accepts. */
export const BINDABLE_FIELDS: Readonly<Record<string, ProjectVariableType>> = {
  speed: 'number',
  intensity: 'number',
  scale: 'number',
  waveWarp: 'number',
  kaleidoscope: 'number',
  twist: 'number',
  cellSize: 'number',
  contrast: 'number',
  brightness: 'number',
  glow: 'number',
  bloom: 'number',
  trails: 'number',
  rgbSplit: 'number',
  glitch: 'number',
  particles: 'number',
  scanlines: 'number',
  vignette: 'number',
  kineticText: 'text',
  'colors.0': 'color',
  'colors.1': 'color',
  'colors.2': 'color',
  'colors.3': 'color',
};

export type VariableIssueReason = 'invalid' | 'duplicate' | 'unknown-ref' | 'cycle' | 'type-mismatch';

export interface VariableIssue {
  name: string;
  reason: VariableIssueReason;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Valid variable name (identifier, <= 32 chars), or null. */
export function sanitizeVariableName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  if (name.length === 0 || name.length > VARIABLE_LIMITS.MAX_NAME_CHARS) return null;
  return VARIABLE_NAME.test(name) ? name : null;
}

/** Literal value checked against its type (numbers clamped, colors hex, text cleaned), or undefined. */
export function sanitizeVariableLiteral(type: ProjectVariableType, raw: unknown): number | string | undefined {
  if (type === 'number') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
    const max = VARIABLE_LIMITS.MAX_ABS_NUMBER;
    return Math.min(max, Math.max(-max, raw));
  }
  if (type === 'color') return sanitizeHexColor(raw);
  return typeof raw === 'string' ? cleanText(raw, VARIABLE_LIMITS.MAX_TEXT_CHARS) : undefined;
}

function sanitizeVariableValue(type: ProjectVariableType, raw: unknown): ProjectVariableValue | undefined {
  if (isRecord(raw)) {
    const ref = sanitizeVariableName(raw.ref);
    return ref ? { ref } : undefined;
  }
  return sanitizeVariableLiteral(type, raw);
}

/**
 * Structural validation of an untrusted variable list: valid names (unique, first one wins), known
 * types, values of the right type or `{ ref }` objects. References are NOT followed here (see
 * `resolveVariables`). Never throws.
 */
export function normalizeVariables(raw: unknown): { variables: ProjectVariable[]; issues: VariableIssue[] } {
  const variables: ProjectVariable[] = [];
  const issues: VariableIssue[] = [];
  if (!Array.isArray(raw)) return { variables, issues };
  const seen = new Set<string>();
  for (const item of raw.slice(0, VARIABLE_LIMITS.MAX_RAW_ENTRIES)) {
    if (variables.length >= VARIABLE_LIMITS.MAX_VARIABLES) break;
    const name = isRecord(item) ? sanitizeVariableName(item.name) : null;
    const type = isRecord(item) && (VARIABLE_TYPES as readonly unknown[]).includes(item.type)
      ? (item.type as ProjectVariableType)
      : null;
    const value = name && type ? sanitizeVariableValue(type, (item as Record<string, unknown>).value) : undefined;
    if (!name || !type || value === undefined) {
      issues.push({ name: name ?? '?', reason: 'invalid' });
      continue;
    }
    if (seen.has(name)) {
      issues.push({ name, reason: 'duplicate' });
      continue;
    }
    seen.add(name);
    variables.push({ name, type, value });
  }
  return { variables, issues };
}

/**
 * Follows references and returns the literal value of every variable that resolves. A reference to
 * an unknown variable, to a variable of another type, a cycle or a chain longer than
 * `MAX_REF_DEPTH` leaves the variable unresolved and reports it; nothing throws.
 */
export function resolveVariables(variables: readonly ProjectVariable[]): {
  values: Map<string, number | string>;
  issues: VariableIssue[];
} {
  const byName = new Map(variables.map((v) => [v.name, v]));
  const values = new Map<string, number | string>();
  const issues: VariableIssue[] = [];
  for (const variable of variables) {
    let current: ProjectVariable = variable;
    const visited = new Set<string>([variable.name]);
    let failure: VariableIssueReason | null = null;
    for (let depth = 0; typeof current.value === 'object'; depth++) {
      const target = byName.get(current.value.ref);
      if (!target) failure = 'unknown-ref';
      else if (target.type !== variable.type) failure = 'type-mismatch';
      else if (visited.has(target.name) || depth >= VARIABLE_LIMITS.MAX_REF_DEPTH) failure = 'cycle';
      if (failure || !target) break;
      visited.add(target.name);
      current = target;
    }
    if (failure || typeof current.value === 'object') {
      issues.push({ name: variable.name, reason: failure ?? 'cycle' });
    } else {
      values.set(variable.name, current.value);
    }
  }
  return { values, issues };
}

/**
 * Keeps the bindings that name a bindable field and an existing variable of the matching type.
 * Dropped bindings are returned so the import can report them.
 */
export function normalizeBindings(
  raw: unknown,
  variables: readonly ProjectVariable[]
): { bindings: Record<string, string>; dropped: string[] } {
  const bindings: Record<string, string> = {};
  const dropped: string[] = [];
  if (!isRecord(raw)) return { bindings, dropped };
  const types = new Map(variables.map((v) => [v.name, v.type]));
  for (const [field, value] of Object.entries(raw).slice(0, VARIABLE_LIMITS.MAX_BINDINGS)) {
    const expected = Object.prototype.hasOwnProperty.call(BINDABLE_FIELDS, field) ? BINDABLE_FIELDS[field] : undefined;
    const name = sanitizeVariableName(value);
    if (expected && name && types.get(name) === expected) bindings[field] = name;
    else dropped.push(field);
  }
  return { bindings, dropped };
}

/**
 * Config patch produced by the bindings of a scene with the resolved variable values. Bindings to
 * unresolved variables are skipped. The patch is run through the config sanitizer, so numbers are
 * clamped to the same ranges as any other import.
 */
export function bindingsPatch(
  config: StudioConfig,
  bindings: Readonly<Record<string, string>>,
  values: ReadonlyMap<string, number | string>
): Partial<StudioConfig> {
  const raw: Record<string, unknown> = {};
  let colors: string[] | null = null;
  for (const [field, name] of Object.entries(bindings)) {
    const value = values.get(name);
    if (value === undefined) continue;
    if (field.startsWith('colors.')) {
      colors ??= [...config.colors];
      colors[Number(field.slice('colors.'.length))] = String(value);
    } else {
      raw[field] = value;
    }
  }
  if (colors) raw.colors = colors;
  return sanitizeStudioConfigPatch(raw);
}

/** `config` with the bindings applied (a new object; `config` itself when nothing is bound). */
export function applyBindings(
  config: StudioConfig,
  bindings: Readonly<Record<string, string>>,
  values: ReadonlyMap<string, number | string>
): StudioConfig {
  const patch = bindingsPatch(config, bindings, values);
  return Object.keys(patch).length === 0 ? config : { ...config, ...patch };
}
