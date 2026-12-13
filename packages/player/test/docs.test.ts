// @vitest-environment node
// docs/EMBED.md quotes the CSP hash of the element's shadow style: it must follow the source.
import { describe, expect, it } from 'vitest';
import { GLYPH_PLAYER_SHADOW_CSS } from '../index';

const dynamicImport = (spec: string): Promise<unknown> => import(/* @vite-ignore */ spec);

describe('embed docs', () => {
  it('quotes the current sha256 of GLYPH_PLAYER_SHADOW_CSS', async () => {
    const { createHash } = (await dynamicImport('node:crypto')) as { createHash(a: string): { update(s: string): { digest(e: string): string } } };
    const { readFileSync } = (await dynamicImport('node:fs')) as { readFileSync(p: string, e: string): string };
    const hash = createHash('sha256').update(GLYPH_PLAYER_SHADOW_CSS).digest('base64');
    expect(readFileSync('docs/EMBED.md', 'utf8')).toContain(`sha256-${hash}`);
    expect(readFileSync('e2e/player-embed.spec.ts', 'utf8')).toContain(`sha256-${hash}`);
  });
});
