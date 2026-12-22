/**
 * Runs every step even when one throws, then rethrows the first error. For restore sequences: a
 * failing step must not keep the following ones from giving their state back.
 */
export function runAll(steps: ReadonlyArray<(() => void) | null | undefined>): void {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      step?.();
    } catch (err) {
      errors.push(err);
    }
  }
  if (errors.length > 0) throw errors[0];
}
