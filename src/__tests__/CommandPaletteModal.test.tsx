// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommandPaletteModal, type CommandPaletteAction } from '../components/CommandPaletteModal';

function makeActions() {
  const fns = { ws: vi.fn(), halftone: vi.fn(), export: vi.fn(), tpl: vi.fn() };
  const actions: CommandPaletteAction[] = [
    { id: 'ws', label: 'Vai a Node Graph', category: 'Workspace', onSelect: fns.ws, keywords: 'nodi grafo' },
    { id: 'halftone', label: 'Stile Halftone', category: 'Stile GPU', onSelect: fns.halftone, active: true },
    { id: 'export', label: 'Apri Export Center', subtitle: 'MP4 GIF ZIP', category: 'Progetto', onSelect: fns.export },
    { id: 'tpl', label: 'Template Cyberpunk', category: 'Template', onSelect: fns.tpl },
  ];
  return { actions, fns };
}

function setup(open = true) {
  const { actions, fns } = makeActions();
  const onClose = vi.fn();
  const user = userEvent.setup();
  const utils = render(<CommandPaletteModal open={open} onClose={onClose} actions={actions} />);
  return { onClose, fns, user, ...utils };
}

const optionLabels = () => screen.queryAllByRole('option').map((o) => o.textContent ?? '');

describe('CommandPaletteModal', () => {
  it('renders nothing when closed', () => {
    setup(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows all actions, focuses the search box and marks the active one', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Command Palette' })).toBeInTheDocument();
    expect(screen.getByLabelText('Cerca comando')).toHaveFocus();
    expect(screen.getAllByRole('option')).toHaveLength(4);
    expect(screen.getByText('Attivo')).toBeInTheDocument();
  });

  it('filters by label, subtitle and keywords, ranking label-prefix matches first', async () => {
    const { user } = setup();
    const input = screen.getByLabelText('Cerca comando');

    await user.type(input, 'export');
    expect(optionLabels()).toHaveLength(1);
    expect(optionLabels()[0]).toContain('Apri Export Center');

    await user.clear(input);
    await user.type(input, 'grafo'); // keyword only
    expect(optionLabels()[0]).toContain('Vai a Node Graph');

    await user.clear(input);
    await user.type(input, 'mp4'); // subtitle only
    expect(optionLabels()[0]).toContain('Apri Export Center');

    await user.clear(input);
    await user.type(input, 'sti'); // label-prefix beats others
    expect(optionLabels()[0]).toContain('Stile Halftone');
  });

  it('supports fuzzy subsequence matching and multi-token queries', async () => {
    const { user } = setup();
    const input = screen.getByLabelText('Cerca comando');
    await user.type(input, 'cbrpnk');
    expect(optionLabels()[0]).toContain('Template Cyberpunk');
    await user.clear(input);
    await user.type(input, 'apri center');
    expect(optionLabels()).toHaveLength(1);
  });

  it('empty result state offers a reset button that restores the list', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Cerca comando'), 'zzzzqq');
    expect(screen.getByText(/Nessun comando trovato/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mostra tutti i comandi' }));
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('keyboard: arrows wrap, Enter runs the highlighted action and closes', async () => {
    const { user, fns, onClose } = setup();
    const selected = () =>
      screen.getAllByRole('option').findIndex((o) => o.getAttribute('aria-selected') === 'true');
    expect(selected()).toBe(0);
    await user.keyboard('{ArrowUp}'); // wraps to last
    expect(selected()).toBe(3);
    await user.keyboard('{ArrowDown}'); // wraps to first
    expect(selected()).toBe(0);
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(fns.export).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape and the ESC button close without running anything; click on option runs it', async () => {
    const { user, fns, onClose } = setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /chiudi Command Palette/i }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(Object.values(fns).every((f) => f.mock.calls.length === 0)).toBe(true);

    await user.click(screen.getByRole('option', { name: /Stile Halftone/ }));
    expect(fns.halftone).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('Enter with no results does nothing', async () => {
    const { user, onClose } = setup();
    await user.type(screen.getByLabelText('Cerca comando'), 'zzzzqq{Enter}');
    expect(onClose).not.toHaveBeenCalled();
  });
});
