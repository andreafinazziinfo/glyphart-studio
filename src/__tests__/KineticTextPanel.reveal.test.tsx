// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KineticTextPanel } from '../components/left/KineticTextPanel';
import { TEXT_REVEAL_PRESET_IDS } from '../animation/textReveal';
import { en } from '../i18n/messages/en';
import { it as itMessages } from '../i18n/messages/it';

describe('KineticTextPanel reveal controls (Piano v10 F5)', () => {
  it('without the reveal prop it is only the text input, as before', () => {
    render(<KineticTextPanel value="A" onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('lists none + every preset, emits the patch, and shows the options only with a preset', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <KineticTextPanel value="A" onChange={vi.fn()} reveal={{ config: {}, onChange }} />
    );
    const select = screen.getByRole('combobox');
    expect(select.querySelectorAll('option')).toHaveLength(TEXT_REVEAL_PRESET_IDS.length + 1);
    expect(screen.queryByRole('slider')).toBeNull();

    await user.selectOptions(select, 'decode');
    expect(onChange).toHaveBeenLastCalledWith({ kineticReveal: 'decode' });

    rerender(
      <KineticTextPanel
        value="A"
        onChange={vi.fn()}
        reveal={{ config: { kineticReveal: 'decode', kineticRevealLoop: false }, onChange }}
      />
    );
    expect(screen.getByRole('slider')).toBeTruthy();
    await user.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenLastCalledWith({ kineticRevealLoop: true });
    await user.selectOptions(screen.getByRole('combobox'), '');
    expect(onChange).toHaveBeenLastCalledWith({ kineticReveal: undefined });
  });

  it('every preset has an it and en label', () => {
    for (const id of TEXT_REVEAL_PRESET_IDS) {
      expect((en as unknown as Record<string, string>)[`left.reveal.${id}`]).toBeTruthy();
      expect((itMessages as unknown as Record<string, string>)[`left.reveal.${id}`]).toBeTruthy();
    }
  });
});
