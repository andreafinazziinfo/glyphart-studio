// @vitest-environment jsdom
/**
 * TD-029: when the on-demand encoder chunk cannot be downloaded (ADR-009), the error is shown
 * inline in ExportModal AND raised as a global toast by App; other export errors stay inline only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
    beginExportSession: () => () => {},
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

const exporterMock = vi.hoisted(() => ({ mp4: vi.fn(), gif: vi.fn() }));
vi.mock('../utils/broadcastExporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/broadcastExporter')>()),
  exportOfflineMp4: exporterMock.mp4,
  exportAnimatedGif: exporterMock.gif,
}));

import App from '../App';
import { t } from '../i18n/i18n';
import { EncoderLoadError } from '../utils/exportCodecs';

const ENCODER_LOAD_ERROR_IT = t('export.encoderLoadError');

const toastText = () => document.querySelector('.top-14[aria-live]')?.textContent ?? null;

async function openExport() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
  await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
  await user.click(within(screen.getByRole('banner')).getByRole('button', { name: /Esporta/ }));
  return user;
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  engineMock.ctor.instances.length = 0;
  exporterMock.mp4.mockReset();
  exporterMock.gif.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('TD-029: encoder load failure raises the global toast', () => {
  it.each([
    ['MP4', /^MP4 H\.264/, exporterMock.mp4],
    ['GIF', /^GIF/, exporterMock.gif],
  ])('%s: toast + inline error, engine restarted', async (_label, name, fn) => {
    fn.mockRejectedValue(new EncoderLoadError({ cause: new TypeError('Failed to fetch') }));
    const user = await openExport();
    await user.click(await screen.findByRole('button', { name }, { timeout: 8000 }));
    await waitFor(() => expect(toastText()).toBe(ENCODER_LOAD_ERROR_IT));
    expect(screen.getAllByText(ENCODER_LOAD_ERROR_IT).length).toBeGreaterThanOrEqual(2); // toast + inline box
    expect(engineMock.ctor.instances.at(-1)!.start).toHaveBeenCalledTimes(2); // mount + restart after the failure
  });

  it('other export errors stay inline (no global toast)', async () => {
    exporterMock.mp4.mockRejectedValue(new Error('encoder exploded'));
    const user = await openExport();
    await user.click(await screen.findByRole('button', { name: /^MP4 H\.264/ }, { timeout: 8000 }));
    await screen.findByText('encoder exploded');
    expect(toastText()).not.toBe(ENCODER_LOAD_ERROR_IT);
  });
});
