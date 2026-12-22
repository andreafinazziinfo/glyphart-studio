// @vitest-environment jsdom
/** TD-068: "whole sequence" in the Export Center and play / stop in the Project tab. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExportModal } from '../components/ExportModal';
import { ProjectTab } from '../components/inspector/ProjectTab';
import { StudioModals } from '../components/StudioModals';
import { AppStoresContext, createAppStores } from '../state/appStores';
import type { ProjectScene } from '../types/project';
import { makeConfig } from './helpers/fixtures';

const scene = (id: string, duration: number): ProjectScene => ({
  id, name: id, config: makeConfig(), timeline: { duration, keyframes: [] }, sceneObjects: [], bindings: {}, transition: { kind: 'cut', duration: 0 },
});

function exportHandlers() {
  return {
    onImportJson: vi.fn(() => null), onDownloadPng: vi.fn(), onDownloadSvg: vi.fn(), onDownloadTxt: vi.fn(), onToggleRecord: vi.fn(),
    onExportMp4: vi.fn(async () => {}), onExportGif: vi.fn(async () => {}), onExportPngZip: vi.fn(async () => {}),
    onExportSequence: vi.fn(async (..._args: unknown[]) => {}),
  };
}
type Sequence = { count: number; seconds: number } | undefined;
function modal(sequence: Sequence) {
  const stores = createAppStores();
  const h = exportHandlers();
  const ui = (seq: Sequence) => (
    <AppStoresContext.Provider value={stores}>
      <ExportModal open onClose={vi.fn()} config={makeConfig()} recording={false} recordSeconds={0} sequence={seq} {...h} />
    </AppStoresContext.Provider>
  );
  const view = render(ui(sequence));
  return { h, rerender: (seq: Sequence) => view.rerender(ui(seq)) };
}

describe('Export Center: whole sequence', () => {
  it('is not offered for a single-scene project', () => {
    modal(undefined);
    expect(screen.queryByRole('checkbox', { name: /Intera sequenza/ })).toBeNull();
  });

  it('routes the video formats to the sequence export, with the fps cap of each format', async () => {
    const { h } = modal({ count: 3, seconds: 12.34 });
    const box = screen.getByRole('checkbox', { name: 'Intera sequenza (3 scene, 12.3 s)' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(screen.getByRole('combobox', { name: /Durata/ })).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Fotogrammi al secondo' }), { target: { value: '60' } });
    for (const name of [/MP4 H\.264 \(12\.3s/, /GIF \(12\.3s/, /PNG Seq/]) {
      fireEvent.click(await screen.findByRole('button', { name }));
      await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
    }
    expect(h.onExportSequence.mock.calls.map((c) => [c[0], c[1], c[4]])).toEqual([['mp4', 60, undefined], ['gif', 24, undefined], ['zip', 30, undefined]]);
    expect(h.onExportMp4).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Intera sequenza/ }));
    fireEvent.click(screen.getByRole('button', { name: /MP4 H\.264 \(4s/ }));
    await waitFor(() => expect(h.onExportMp4).toHaveBeenCalledTimes(1));
    expect(h.onExportSequence).toHaveBeenCalledTimes(3);
  });

  it('asks before a heavy sequence, and falls back to one scene when the others are gone', async () => {
    const { h, rerender } = modal({ count: 2, seconds: 500 });
    fireEvent.click(screen.getByRole('checkbox', { name: /Intera sequenza/ }));
    fireEvent.click(screen.getByRole('button', { name: /MP4/ }));
    expect(screen.getByTestId('heavy-export-notice')).toBeTruthy();
    expect(h.onExportSequence).not.toHaveBeenCalled();
    rerender(undefined);
    fireEvent.click(screen.getByRole('button', { name: /MP4 H\.264 \(4s/ }));
    await waitFor(() => expect(h.onExportMp4).toHaveBeenCalledTimes(1));
  });

  it('StudioModals passes scene count and length, with the live duration of the open scene', async () => {
    const stores = createAppStores();
    stores.projectScenes.actions.load([scene('a', 4), scene('b', 6)], 0, []);
    stores.timeline.actions.setDuration(5);
    stores.ui.actions.setExportOpen(true);
    const h = exportHandlers();
    render(
      <AppStoresContext.Provider value={stores}>
        <StudioModals palette={{} as never} project={{} as never} assets={{} as never} exports={h as never} />
      </AppStoresContext.Provider>
    );
    expect(await screen.findByRole('checkbox', { name: 'Intera sequenza (2 scene, 11.0 s)' })).toBeTruthy();
  });
});

describe('Project tab: sequence playback', () => {
  it('toggles play / stop, shows the playhead and follows the live duration', () => {
    const stores = createAppStores();
    stores.projectScenes.actions.load([scene('a', 4), scene('b', 6)], 0, []);
    stores.timeline.actions.setDuration(4);
    const toggle = vi.fn();
    render(
      <AppStoresContext.Provider value={stores}>
        <ProjectTab handlers={{} as never} onToggleSequence={toggle} />
      </AppStoresContext.Provider>
    );
    expect(screen.queryByTestId('sequence-playhead')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Riproduci la sequenza' }));
    expect(toggle).toHaveBeenCalledTimes(1);
    act(() => stores.sequence.setLoading());
    fireEvent.click(screen.getByRole('button', { name: 'Ferma la sequenza' }));
    expect(toggle).toHaveBeenCalledTimes(2);
    act(() => stores.sequence.setFrame(2.5, 0));
    expect(screen.getByTestId('sequence-playhead').style.left).toBe('25%');
    act(() => stores.sequence.reset());
    expect(screen.queryByTestId('sequence-playhead')).toBeNull();
    act(() => stores.timeline.actions.setDuration(2));
    expect(screen.getByText('Sequenza: 2 scene, 8.0 s')).toBeTruthy();
  });

  it('has nothing to play with one scene', () => {
    const stores = createAppStores();
    stores.projectScenes.actions.load([scene('a', 4)], 0, []);
    render(
      <AppStoresContext.Provider value={stores}>
        <ProjectTab handlers={{} as never} onToggleSequence={vi.fn()} />
      </AppStoresContext.Provider>
    );
    expect(screen.queryByRole('button', { name: 'Riproduci la sequenza' })).toBeNull();
  });
});
