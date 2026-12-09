// @vitest-environment jsdom
/**
 * Copilot LLM endpoint vs CSP (TD-046): an endpoint the CSP would block is refused before fetching,
 * with an explanation, instead of the browser's opaque "Failed to fetch".
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLlmCopilot } from '../components/copilot/useLlmCopilot';
import { isLlmEndpointAllowedByCsp, LLM_ORIGINS } from '../security/cspPolicy';

describe('isLlmEndpointAllowedByCsp', () => {
  const page = 'https://andreafinazziinfo.github.io';
  it.each([
    ['https://api.openai.com/v1/chat/completions', true],
    ['https://api.anthropic.com/v1/chat/completions', true],
    ['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', true],
    ['https://api.groq.com/openai/v1/chat/completions', true],
    ['https://api.mistral.ai/v1/chat/completions', true],
    ['https://api.together.xyz/v1/chat/completions', true],
    ['https://api.deepseek.com/chat/completions', true],
    ['https://openrouter.ai/api/v1/chat/completions', true],
    ['http://localhost:11434/v1/chat/completions', true],
    ['http://127.0.0.1:1234/v1/chat/completions', true],
    ['http://192.168.1.20:11434/v1/chat/completions', false],
    ['https://api.example.ai/v1/chat/completions', false],
    ['https://api.openai.com.evil.io/v1/chat/completions', false],
    ['http://api.openai.com/v1/chat/completions', false],
    ['not a url', false],
  ])('%s -> %s', (url, expected) => {
    expect(isLlmEndpointAllowedByCsp(url, page)).toBe(expected);
  });

  it('every listed provider is an https origin', () => {
    for (const o of LLM_ORIGINS) expect(new URL(o).origin).toBe(o);
  });
});

describe('useLlmCopilot endpoint check', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as unknown as { __GLYPHART__?: unknown }).__GLYPHART__;
  });

  function setup(endpoint: string) {
    (window as unknown as { __GLYPHART__: unknown }).__GLYPHART__ = {
      listCapabilities: () => ({ methods: [], scenes: [], renderStyles: [], sculptures: [], palettes: [], templates: [] }),
    };
    const notify = vi.fn();
    const { result } = renderHook(() => useLlmCopilot({ current: notify }));
    act(() => {
      result.current.setLlmEndpoint(endpoint);
      result.current.setLlmPrompt('make it glow');
    });
    return result;
  }

  it('refuses a host outside the CSP list without fetching and explains why', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = setup('https://api.example.ai/v1/chat/completions');
    await act(async () => {
      await result.current.handleRunLlm();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.llmError).toMatch(/api\.example\.ai/);
    expect(result.current.llmError).toMatch(/Content Security Policy/);
    expect(result.current.llmError).toMatch(/api\.anthropic\.com/);
  });

  it('a listed provider is actually called', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: '{"summary":"ok","actions":[]}' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const result = setup('https://api.groq.com/openai/v1/chat/completions');
    await act(async () => {
      await result.current.handleRunLlm();
    });
    expect(fetchSpy).toHaveBeenCalledWith('https://api.groq.com/openai/v1/chat/completions', expect.anything());
    expect(result.current.llmError).toBeNull();
  });
});
