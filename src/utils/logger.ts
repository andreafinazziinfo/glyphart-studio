/**
 * Tiny zero-dependency logger (TD-004).
 * - Levels: debug < info < warn < error < silent. Stored in localStorage `glyphart:logLevel`;
 *   default is `info` in dev and `warn` in production.
 * - Keeps a ring buffer of the last LOG_BUFFER_SIZE entries (exposed via `window.__GLYPHART__.getLogs()`).
 * - Redacts anything that looks like a relay token or an API key before it is buffered or printed.
 * - This module owns the single console sink of the app.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogThreshold = LogLevel | 'silent';

export interface LogEntry {
  readonly time: number;
  readonly level: LogLevel;
  readonly scope: string;
  readonly message: string;
  readonly detail?: string;
}

export interface Logger {
  debug(message: string, ...details: unknown[]): void;
  info(message: string, ...details: unknown[]): void;
  warn(message: string, ...details: unknown[]): void;
  error(message: string, ...details: unknown[]): void;
  scope(name: string): Logger;
}

export const LOG_LEVEL_STORAGE_KEY = 'glyphart:logLevel';
export const LOG_BUFFER_SIZE = 200;

const ORDER: Record<LogThreshold, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

const REDACTIONS: ReadonlyArray<readonly [RegExp, string]> = [
  // `Bearer xxx`, `Authorization: ...`
  [/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]'],
  // relay token subprotocol and key=value style secrets
  [/\b(glyphart-token\.)[A-Za-z0-9._~-]+/gi, '$1[redacted]'],
  [/\b((?:token|api[_-]?key|apikey|secret|password|authorization)["']?\s*[:=]\s*["']?)[^\s"',;&]{6,}/gi, '$1[redacted]'],
  // well-known provider key shapes
  [/\bsk-[A-Za-z0-9_-]{16,}/g, '[redacted]'],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, '[redacted]'],
  [/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}/g, '[redacted]'],
  // any long hex blob (relay tokens are 192-bit hex = 48 chars)
  [/\b[a-f0-9]{40,}\b/gi, '[redacted]'],
];

/** Redacts strings that look like secrets (relay token, API keys). Exported for tests. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const [re, rep] of REDACTIONS) out = out.replace(re, rep);
  return out;
}

function formatDetail(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function isDev(): boolean {
  try {
    return import.meta.env.DEV === true;
  } catch {
    return false;
  }
}

function parseThreshold(raw: string | null): LogThreshold | null {
  return raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error' || raw === 'silent'
    ? raw
    : null;
}

function readThreshold(): LogThreshold {
  try {
    const stored = parseThreshold(globalThis.localStorage?.getItem(LOG_LEVEL_STORAGE_KEY) ?? null);
    if (stored) return stored;
  } catch {
    // localStorage unavailable (privacy mode / SSR): fall back to the default
  }
  return isDev() ? 'info' : 'warn';
}

const buffer: LogEntry[] = [];

/** Read-only snapshot of the last entries (oldest first). */
export function getLogEntries(): readonly LogEntry[] {
  return buffer.slice();
}

export function clearLogEntries(): void {
  buffer.length = 0;
}

function emit(level: LogLevel, scopeName: string, message: string, details: unknown[]): void {
  const safeMessage = redactSecrets(message);
  const detail = details.length > 0 ? redactSecrets(details.map(formatDetail).join(' ')) : undefined;
  const entry: LogEntry = { time: Date.now(), level, scope: scopeName, message: safeMessage, ...(detail ? { detail } : {}) };
  buffer.push(entry);
  if (buffer.length > LOG_BUFFER_SIZE) buffer.splice(0, buffer.length - LOG_BUFFER_SIZE);

  if (ORDER[level] < ORDER[readThreshold()]) return;
  const prefix = `[GlyphArt${scopeName ? `:${scopeName}` : ''}]`;
  const args: unknown[] = detail ? [prefix, safeMessage, detail] : [prefix, safeMessage];
  // The only console sink in the app.
  if (level === 'error') console.error(...args);
  else if (level === 'warn') console.warn(...args);
  else if (level === 'info') console.info(...args);
  else console.debug(...args);
}

function create(scopeName: string): Logger {
  return {
    debug: (m, ...d) => emit('debug', scopeName, m, d),
    info: (m, ...d) => emit('info', scopeName, m, d),
    warn: (m, ...d) => emit('warn', scopeName, m, d),
    error: (m, ...d) => emit('error', scopeName, m, d),
    scope: (name) => create(scopeName ? `${scopeName}.${name}` : name),
  };
}

export const logger: Logger = create('');
