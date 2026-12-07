// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppStoresContext, createAppStores, useAppStores } from '../state/appStores';
import { createUiSlice, initialUiState } from '../state/uiStore';
import { GizmoModeToolbar, ZenExitButton } from '../components/ViewportOverlays';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UI slice (TD-001 slice a)', () => {
  it('has the same defaults the former useState calls had', () => {
    const s = initialUiState();
    expect(s).toMatchObject({
      workspaceMode: 'studio',
      nodesMounted: false,
      paintMounted: false,
      zenMode: false,
      showTelemetry: true,
      gizmoMode: 'off',
      globalDragActive: false,
      templatesOpen: false,
      assetLibraryOpen: false,
      commandPaletteOpen: false,
      copilotOpen: false,
      exportOpen: false,
    });
  });

  it('side panels default open only on wide viewports (>= 1024 px), read at creation time', () => {
    vi.stubGlobal('innerWidth', 800);
    expect(initialUiState()).toMatchObject({ leftOpen: false, rightOpen: false });
    vi.stubGlobal('innerWidth', 1024);
    expect(initialUiState()).toMatchObject({ leftOpen: true, rightOpen: true });
  });

  it('switchWorkspace mounts Node Graph / Paint the first time and keeps them mounted', () => {
    const { store, actions } = createUiSlice();
    actions.switchWorkspace('nodes');
    expect(store.getState()).toMatchObject({ workspaceMode: 'nodes', nodesMounted: true, paintMounted: false });
    actions.switchWorkspace('paint');
    expect(store.getState()).toMatchObject({ workspaceMode: 'paint', nodesMounted: true, paintMounted: true });
    actions.switchWorkspace('studio');
    expect(store.getState()).toMatchObject({ workspaceMode: 'studio', nodesMounted: true, paintMounted: true });
  });

  it('setWorkspaceMode is raw: it does not mount the heavy workspaces', () => {
    const { store, actions } = createUiSlice();
    actions.setWorkspaceMode('paint');
    expect(store.getState()).toMatchObject({ workspaceMode: 'paint', paintMounted: false });
  });

  it('setters accept values and updaters like useState setters', () => {
    const { store, actions } = createUiSlice();
    actions.setZenMode((z) => !z);
    actions.setTemplatesOpen(true);
    actions.setCommandPaletteOpen((v) => !v);
    actions.setExportOpen(true);
    actions.setGizmoMode('rotate');
    expect(store.getState()).toMatchObject({
      zenMode: true,
      templatesOpen: true,
      commandPaletteOpen: true,
      exportOpen: true,
      gizmoMode: 'rotate',
    });
  });

  it('each createAppStores() call is independent (per App mount, no module singleton)', () => {
    const a = createAppStores();
    const b = createAppStores();
    a.ui.actions.setZenMode(true);
    expect(b.ui.store.getState().zenMode).toBe(false);
  });

  it('useAppStores throws outside the provider', () => {
    function Probe() {
      useAppStores();
      return null;
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/AppStoresContext/);
  });

  it('GizmoModeToolbar and ZenExitButton read and write the UI store', async () => {
    const user = userEvent.setup();
    const stores = createAppStores();
    render(
      <AppStoresContext.Provider value={stores}>
        <GizmoModeToolbar />
        <ZenExitButton />
      </AppStoresContext.Provider>
    );
    await user.click(screen.getByRole('button', { name: 'Ruota' }));
    expect(stores.ui.store.getState().gizmoMode).toBe('rotate');
    expect(screen.getByRole('button', { name: 'Ruota' }).className).toContain('bg-sky-500/30');
    act(() => stores.ui.actions.setZenMode(true));
    await user.click(screen.getByRole('button', { name: /Mostra Studio/ }));
    expect(stores.ui.store.getState().zenMode).toBe(false);
  });
});
