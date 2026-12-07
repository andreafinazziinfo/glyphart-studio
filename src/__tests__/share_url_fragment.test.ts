import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM module without type declarations
import { renderPresetUrl } from '../../packages/mcp-bridge/cli-render.mjs';

describe('share URL fragment stripping (CodeQL js/polynomial-redos)', () => {
  it('drops an existing fragment from a caller-supplied base URL', () => {
    expect(renderPresetUrl({ hash: '#preset=abc' }, 'https://example.test/app/#old')).toBe(
      'https://example.test/app/#preset=abc',
    );
  });

  it('stays linear on many "#" followed by a newline', () => {
    const hostile = 'https://example.test/' + '#'.repeat(200_000) + '\nX';
    const started = performance.now();
    const url = renderPresetUrl({ hash: '#preset=abc' }, hostile);
    expect(performance.now() - started).toBeLessThan(200);
    expect(url).toBe('https://example.test/#preset=abc');
  });
});
