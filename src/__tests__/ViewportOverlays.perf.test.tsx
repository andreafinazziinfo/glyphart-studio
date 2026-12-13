// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { DEFAULT_CONFIG } from '../data/presets';
import { LiveTelemetryHud, TelemetryHud } from '../components/ViewportOverlays';
import { AppStoresContext, createAppStores } from '../state/appStores';
import type { GpuTelemetry, StudioConfig } from '../types/studio';

const tel = (over: Partial<GpuTelemetry> = {}): GpuTelemetry => ({
  fps: 60,
  frameMs: 1.2,
  passes: 5,
  width: 1280,
  height: 720,
  vramMb: 18,
  pausedOffscreen: false,
  ...over,
});
const light: StudioConfig = { ...DEFAULT_CONFIG, scene: 'kinetic_text', bloom: 0, trails: 0, layers: [] };
const heavy: StudioConfig = {
  ...DEFAULT_CONFIG,
  scene: 'model_3d',
  renderStyle: 'braille_dots',
  bloom: 1,
  trails: 0.9,
  rgbSplit: 1,
  glitch: 1,
  particles: 1,
  edgeDetection: true,
  layers: [],
};

function show(ui: React.ReactElement) {
  return render(ui);
}

describe('TelemetryHud performance estimate', () => {
  it('shows the band badge, the estimate and the heaviest factor', async () => {
    show(<TelemetryHud telemetry={tel({ width: 1920, height: 1080 })} config={heavy} />);
    const badge = await screen.findByTestId('perf-estimate');
    expect(badge.getAttribute('data-band')).toBe('heavy');
    expect(badge.textContent).toMatch(/stima \d+\.\d ms/);
    expect(badge.getAttribute('title')).toMatch(/Voce piu pesante/);
    expect(screen.getByTestId('perf-top').textContent).toMatch(/^voce top: /);
  });

  it('shows a light band for a cheap scene', async () => {
    show(<TelemetryHud telemetry={tel()} config={light} />);
    expect((await screen.findByTestId('perf-estimate')).getAttribute('data-band')).toBe('light');
    expect(screen.queryByTestId('perf-slower')).toBeNull();
  });

  it('flags a frame rate far below the estimate, and says "no data" while paused offscreen', async () => {
    const { rerender } = show(<TelemetryHud telemetry={tel({ fps: 15, frameMs: 5 })} config={light} />);
    expect(await screen.findByTestId('perf-slower')).toBeTruthy();
    expect(screen.getByTestId('perf-estimate').getAttribute('title')).toMatch(/66[.,]67 ms misurati/);
    rerender(
      <TelemetryHud telemetry={tel({ fps: 0, frameMs: 0, pausedOffscreen: true })} config={light} />
    );
    expect(screen.queryByTestId('perf-slower')).toBeNull();
    expect(screen.getByTestId('perf-estimate').getAttribute('title')).toMatch(/nessun dato/);
  });

  it('follows the telemetry slice live', async () => {
    const stores = createAppStores();
    render(
      <AppStoresContext.Provider value={stores}>
        <LiveTelemetryHud config={light} />
      </AppStoresContext.Provider>
    );
    await screen.findByTestId('perf-estimate');
    expect(screen.queryByTestId('perf-slower')).toBeNull();
    act(() => stores.telemetry.actions.setTelemetry(tel({ fps: 10, frameMs: 4 })));
    expect(screen.getByTestId('perf-slower')).toBeTruthy();
  });
});
