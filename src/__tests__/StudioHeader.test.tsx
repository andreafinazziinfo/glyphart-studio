// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StudioHeader, type StudioHeaderProps } from '../components/StudioHeader';
import { AppStoresContext, createAppStores } from '../state/appStores';

function setup(overrides: Partial<StudioHeaderProps> = {}, recordSeconds: number | null = null) {
  const stores = createAppStores();
  if (recordSeconds !== null) stores.exports.store.setState({ recording: true, recordSeconds });
  stores.ui.actions.setLeftOpen(true);
  stores.ui.actions.setRightOpen(true);
  const props: StudioHeaderProps = {
    playing: true,
    aspectRatio: 'full',
    splitView: false,
    onUpdateConfig: vi.fn(),
    fps: 60,
    frameMs: 16.6,
    canUndo: false,
    canRedo: true,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onToggleRecord: vi.fn(),
    onSaveGlyphProject: vi.fn(),
    ...overrides,
  };
  render(
    <AppStoresContext.Provider value={stores}>
      <StudioHeader {...props} />
    </AppStoresContext.Provider>
  );
  return { stores, props, user: userEvent.setup() };
}

describe('StudioHeader (extracted from App, UI slice consumer)', () => {
  it('panel toggles and modal buttons write the UI store', async () => {
    const { stores, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Pannello sinistro' }));
    await user.click(screen.getByRole('button', { name: 'Pannello destro' }));
    await user.click(screen.getByTitle(/Galleria 60 Template/));
    await user.click(screen.getByTitle(/Libreria Asset 3D/));
    await user.click(screen.getByTitle(/AI Copilot/));
    await user.click(screen.getByTitle(/Command Palette/));
    await user.click(screen.getByTitle('Esporta (Ctrl+E)'));
    await user.click(screen.getByRole('button', { name: 'Modalità Zen' }));
    expect(stores.ui.store.getState()).toMatchObject({
      leftOpen: false,
      rightOpen: false,
      templatesOpen: true,
      assetLibraryOpen: true,
      copilotOpen: true,
      commandPaletteOpen: true,
      exportOpen: true,
      zenMode: true,
    });
  });

  it('workspace switcher marks the current workspace and hides the panel toggles outside studio', async () => {
    const { stores, user } = setup();
    await user.click(screen.getByTitle('Paint Pro'));
    expect(stores.ui.store.getState()).toMatchObject({ workspaceMode: 'paint', paintMounted: true });
    expect(screen.getByTitle('Paint Pro').getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: 'Pannello sinistro' })).toBeNull();
  });

  it('config and history props are forwarded; live recording comes from the export store', async () => {
    const { props, user } = setup({}, 7);
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Ripeti' }));
    expect(props.onRedo).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Pausa animazione' }));
    expect(props.onUpdateConfig).toHaveBeenCalledWith({ playing: false }, false);
    await user.click(screen.getByRole('button', { name: '16:9' }));
    expect(props.onUpdateConfig).toHaveBeenCalledWith({ aspectRatio: '16:9' });
    await user.click(screen.getByRole('button', { name: 'Split-View Originale vs ASCII' }));
    expect(props.onUpdateConfig).toHaveBeenCalledWith({ splitView: true });
    expect(screen.getByText('REC 7s')).toBeTruthy();
    await user.click(screen.getByText('REC 7s'));
    expect(props.onToggleRecord).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Salva progetto .glyph' }));
    expect(props.onSaveGlyphProject).toHaveBeenCalled();
  });
});
