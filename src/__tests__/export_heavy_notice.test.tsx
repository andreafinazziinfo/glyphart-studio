// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ExportModal } from '../components/ExportModal';
import { AppStoresContext, createAppStores } from '../state/appStores';
import { makeConfig } from './helpers/fixtures';

function setup(width: number, height: number) {
  const stores = createAppStores();
  stores.telemetry.store.setState((s) => ({ telemetry: { ...s.telemetry, width, height } }));
  const onExportPngZip = vi.fn(async () => {});
  render(
    <AppStoresContext.Provider value={stores}>
      <ExportModal
        open
        onClose={vi.fn()}
        config={makeConfig()}
        onImportJson={vi.fn(() => null)}
        onDownloadPng={vi.fn()}
        onDownloadSvg={vi.fn()}
        onDownloadTxt={vi.fn()}
        onExportMp4={vi.fn(async () => {})}
        onExportGif={vi.fn(async () => {})}
        onExportPngZip={onExportPngZip}
        onDownloadAnsiFrame={vi.fn()}
        onDownloadAnsiScript={vi.fn(async () => {})}
        onSaveGlyphProject={vi.fn()}
        recording={false}
        recordSeconds={0}
        onToggleRecord={vi.fn()}
        timelineDuration={60}
      />
    </AppStoresContext.Provider>
  );
  return { onExportPngZip, user: userEvent.setup() };
}

describe('ExportModal heavy export warning (TD-049 c)', () => {
  it('asks for confirmation before a very heavy export and runs it only after "Export anyway"', async () => {
    const { onExportPngZip, user } = setup(7680, 4320);
    await user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    expect(screen.getByTestId('heavy-export-notice')).toBeTruthy();
    expect(onExportPngZip).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Esporta comunque|Export anyway/ }));
    expect(onExportPngZip).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('heavy-export-notice')).toBeNull();
  });

  it('"Go back" dismisses the warning without exporting', async () => {
    const { onExportPngZip, user } = setup(7680, 4320);
    await user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    await user.click(screen.getByRole('button', { name: /Indietro|Go back/ }));
    expect(screen.queryByTestId('heavy-export-notice')).toBeNull();
    expect(onExportPngZip).not.toHaveBeenCalled();
  });

  it('does not interrupt a normal export', async () => {
    const { onExportPngZip, user } = setup(1280, 720);
    await user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    expect(screen.queryByTestId('heavy-export-notice')).toBeNull();
    expect(onExportPngZip).toHaveBeenCalledTimes(1);
  });
});
