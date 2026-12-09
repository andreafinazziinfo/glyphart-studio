import { logger } from '../../utils/logger';
import type { PlainMessageKey } from '../../i18n/types';

export const log = logger.scope('copilot');

export interface LogEntry {
  id: string;
  time: string;
  source: 'offline' | 'llm' | 'relay';
  method: string;
  argsSummary: string;
  ok: boolean;
  detail: string;
  durationMs?: number;
}

export type CopilotTab = 'instant' | 'llm' | 'relay';
export type RelayConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export const SESSION_KEY_ENDPOINT = 'glyphart_copilot_endpoint';
export const SESSION_KEY_MODEL = 'glyphart_copilot_model';
/** Old sessionStorage key of the LLM API key. The key is memory-only now; this name is only used to purge it. */
export const LEGACY_SESSION_KEY_APIKEY = 'glyphart_copilot_apikey';

export const DEFAULT_OLLAMA_ENDPOINT = 'http://localhost:11434/v1/chat/completions';
export const DEFAULT_OLLAMA_MODEL = 'llama3.2';
export const DEFAULT_RELAY_URL = 'ws://127.0.0.1:4179';

/** One-click prompts: label and prompt are translated (the offline parser understands Italian and English keywords). */
export const QUICK_PROMPTS: { id: string; label: PlainMessageKey; prompt: PlainMessageKey }[] = [
  { id: 'wolf', label: 'copilot.quick.wolf', prompt: 'copilot.quick.wolfPrompt' },
  { id: 'dragon', label: 'copilot.quick.dragon', prompt: 'copilot.quick.dragonPrompt' },
  { id: 'text', label: 'copilot.quick.text', prompt: 'copilot.quick.textPrompt' },
  { id: 'plasma', label: 'copilot.quick.plasma', prompt: 'copilot.quick.plasmaPrompt' },
  { id: 'matrix', label: 'copilot.quick.matrix', prompt: 'copilot.quick.matrixPrompt' },
  { id: 'skull', label: 'copilot.quick.skull', prompt: 'copilot.quick.skullPrompt' },
  { id: 'reset', label: 'copilot.quick.reset', prompt: 'copilot.quick.resetPrompt' },
];

export function formatTimeNow(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function summarizeArgs(args: unknown[]): string {
  if (args.length === 0) return '()';
  try {
    const raw = JSON.stringify(args);
    return raw.length > 96 ? `${raw.slice(0, 93)}...` : raw;
  } catch (err) {
    // Display-only summary (circular/BigInt args): a placeholder is safe.
    log.debug('summarizeArgs could not stringify args', err);
    return '(...)';
  }
}

export function readSessionValue(key: string, fallback: string): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(key) ?? fallback;
    }
  } catch (err) {
    // sessionStorage blocked (privacy mode / sandbox): use the default value.
    log.debug('sessionStorage read unavailable', err);
  }
  return fallback;
}

export function writeSessionValue(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (value) {
        window.sessionStorage.setItem(key, value);
      } else {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch (err) {
    // sessionStorage blocked or full: the value simply is not remembered for this session.
    log.debug('sessionStorage write unavailable', err);
  }
}

/** Migration cleanup: removes the API key that older versions stored in sessionStorage. */
export function purgeLegacyApiKey(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(LEGACY_SESSION_KEY_APIKEY);
    }
  } catch (err) {
    log.debug('sessionStorage cleanup unavailable', err);
  }
}
