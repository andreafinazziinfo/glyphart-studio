import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without type declarations
import { checkAuditIndexSync, checkSloBundleSync } from '../../scripts/check-docs.mjs';
// @ts-expect-error plain .mjs script without type declarations
import { BUDGETS } from '../../scripts/check-bundle-budget.mjs';

const checkSlo = checkSloBundleSync as (text: string, budgets?: typeof BUDGETS) => string[];
const checkAudits = checkAuditIndexSync as (files: string[], readme: string) => string[];

describe('check-docs anti-drift guards (Piano v10 Q10)', () => {
  it('passes when SLO.md matches BUDGETS in check-bundle-budget.mjs', () => {
    const validSlo = `JS iniziale <= ${BUDGETS.initialJsKb} kB raw e <= ${BUDGETS.initialJsGzipKb} kB gzip, entry < ${BUDGETS.entryKb} kB, CSS <= ${BUDGETS.cssKb} kB`;
    expect(checkSlo(validSlo, BUDGETS)).toEqual([]);
  });

  it('fails loudly when any SLO.md bundle budget drifts from BUDGETS', () => {
    const drifted = 'JS iniziale <= 800 kB raw e <= 226 kB gzip, entry < 500 kB, CSS <= 165 kB';
    const errs = checkSlo(drifted, BUDGETS);
    expect(errs).toHaveLength(4);
    expect(errs.join('\n')).toMatch(/initialJsKb/);
    expect(errs.join('\n')).toMatch(/initialJsGzipKb/);
    expect(errs.join('\n')).toMatch(/entryKb/);
    expect(errs.join('\n')).toMatch(/cssKb/);
  });

  it('detects audit reports missing from docs/audits/README.md', () => {
    expect(checkAudits(['01-a.md', '08-audit-finale-v9.md'], 'See ./01-a.md and ./08-audit-finale-v9.md')).toEqual([]);
    const missing = checkAudits(['01-a.md', '09-future.md'], 'See ./01-a.md');
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('09-future.md');
  });
});
