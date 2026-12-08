// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { createAutoMockClass } from './helpers/engineMocks';

const engineMock = vi.hoisted(() => ({ ctor: null as unknown as ReturnType<typeof createAutoMockClass> }));

vi.mock('../engine/AsciiWebGLEngine', async () => {
  const { createAutoMockClass: make, FAKE_GRID: grid } = await import('./helpers/engineMocks');
  engineMock.ctor = make({
    compileCustomShader: () => ({ ok: true, error: null, line: null }),
    captureAsciiGrid: () => grid,
    captureAsciiFrame: () => 'frame-text',
    capturePNG: () => 'data:image/png;base64,AAAA',
    getOrbit: () => ({ yaw: 0, pitch: 0 }),
    getSimTime: () => 0,
    getAudioTelemetry: () => ({ bpm: 0, beatPulse: 0, spectrum: [], bass: 0, mid: 0, treble: 0 }),
  });
  return { AsciiWebGLEngine: engineMock.ctor.AutoMock };
});
vi.mock('../engine/AudioReactiveEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { AudioReactiveEngine: make().AutoMock, extractOfflineAudioBands: vi.fn(async () => []) };
});
vi.mock('../engine/MidiEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { MidiEngine: make({ isSupported: () => false }).AutoMock };
});
vi.mock('../engine/WebcamVisionEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { WebcamVisionEngine: make().AutoMock };
});

import App from '../App';
import { DEFAULT_CONFIG } from '../data/presets';
import type { GlyphArtPublicApi } from '../utils/aiAutomationApi';
import type { GlyphProjectFile } from '../types/project';

const api = () => window.__GLYPHART__ as GlyphArtPublicApi;

function glyph(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: 'glyphart-project',
    version: '5.0',
    name: 'x',
    savedAt: 1,
    config: DEFAULT_CONFIG,
    timeline: { duration: 8, keyframes: [] },
    sceneObjects: [],
    paint: null,
    nodeGraph: null,
    ...extra,
  });
}

describe('remix attribution through the project import path', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loadGlyphProject keeps remixOf, exportGlyphProject writes it, a plain project clears it', async () => {
    render(<App />);
    await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
    expect((api().exportGlyphProject() as GlyphProjectFile).remixOf).toBeUndefined();

    act(() => {
      expect(api().loadGlyphProject(glyph({ remixOf: { source: 'gallery', id: 'w1', name: 'Base' } }))).toEqual({ ok: true });
    });
    expect((api().exportGlyphProject() as GlyphProjectFile).remixOf).toEqual({ source: 'gallery', id: 'w1', name: 'Base' });

    act(() => {
      expect(api().loadGlyphProject(glyph({ remixOf: { source: 'nope', name: 1 } }))).toEqual({ ok: true });
    });
    expect((api().exportGlyphProject() as GlyphProjectFile).remixOf).toBeUndefined();

    act(() => {
      api().loadGlyphProject(glyph({ remixOf: { source: 'file', id: '', name: 'Altro' } }));
      api().loadGlyphProject(glyph());
    });
    expect((api().exportGlyphProject() as GlyphProjectFile).remixOf).toBeUndefined();
  });

  it('the header button and the G shortcut open the lazy gallery dialog', async () => {
    render(<App />);
    await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    });
    expect(await screen.findByRole('dialog', { name: 'Galleria' })).toBeTruthy();
  });
});
