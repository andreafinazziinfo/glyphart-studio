import { logger } from './logger';
import { installStaleChunkReload } from './staleChunkReload';

const log = logger.scope('window');

const MAX_MESSAGE_CHARS = 300;
const MAX_STACK_CHARS = 600;
/** Same error repeated by a render loop must not push every other entry out of the 200-entry ring buffer. */
export const MAX_REPEATS_PER_ERROR = 5;

/** Drops query strings and fragments from URLs (they can carry `#preset=` configs or tokens) and caps the length. */
export function scrubErrorText(text: string, maxChars: number): string {
  const noUrlTail = text.replace(/(https?:\/\/[^\s?#'")]+)[?#][^\s'")]*/gi, '$1');
  return noUrlTail.length > maxChars ? `${noUrlTail.slice(0, maxChars)}…` : noUrlTail;
}

function describeReason(reason: unknown): { message: string; stack?: string } {
  if (reason instanceof Error) {
    return {
      message: scrubErrorText(`${reason.name}: ${reason.message}`, MAX_MESSAGE_CHARS),
      ...(reason.stack ? { stack: scrubErrorText(reason.stack, MAX_STACK_CHARS) } : {}),
    };
  }
  if (typeof reason === 'string') return { message: scrubErrorText(reason, MAX_MESSAGE_CHARS) };
  // Never serialise an arbitrary object: it can hold user content.
  return { message: `Non-error value (${typeof reason})` };
}

export interface GlobalErrorHandlerOptions {
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

/**
 * TD-049 a: errors outside React (event handlers, timers, promises) reach the logger ring buffer
 * (`window.__GLYPHART__.getLogs()`). Nothing leaves the browser: no network, no storage; text goes
 * through `scrubErrorText` and the logger's own secret redaction. Also installs the stale-chunk reload.
 * Returns a function that removes every listener (tests, HMR).
 */
export function installGlobalErrorHandlers(options: GlobalErrorHandlerOptions = {}): () => void {
  const target = options.target ?? window;
  const seen = new Map<string, number>();

  const report = (kind: string, message: string, stack?: string) => {
    const key = `${kind}|${message}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > MAX_REPEATS_PER_ERROR) return;
    const suffix = count === MAX_REPEATS_PER_ERROR ? ' (further repeats suppressed)' : '';
    log.error(`${kind}: ${message}${suffix}`, ...(stack ? [stack] : []));
  };

  const onError = (event: Event) => {
    const ev = event as ErrorEvent;
    // Resource load failures (img/script) are not ErrorEvents; they are handled where they occur.
    if (typeof ev.message !== 'string' || ev.message === '') return;
    const fromError = ev.error instanceof Error ? describeReason(ev.error) : null;
    report('Uncaught error', fromError?.message ?? scrubErrorText(ev.message, MAX_MESSAGE_CHARS), fromError?.stack);
  };
  const onRejection = (event: Event) => {
    const { message, stack } = describeReason((event as PromiseRejectionEvent).reason);
    report('Unhandled rejection', message, stack);
  };

  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  const removeStaleChunk = installStaleChunkReload({ target });
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
    removeStaleChunk();
  };
}
