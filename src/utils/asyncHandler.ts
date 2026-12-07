import { logger } from './logger';

const log = logger.scope('async');

/**
 * Runs a promise without leaving it floating: a rejection is logged instead of becoming an unhandled
 * rejection. Use inside event handlers: `onClick={() => runAsync(doThing(), 'doThing')}`.
 * Handlers that matter to the user must still surface their own message (toast) before rethrowing.
 */
export function runAsync(promise: Promise<unknown>, label: string): void {
  promise.catch((err: unknown) => {
    log.error(`Unhandled failure in ${label}`, err);
  });
}
