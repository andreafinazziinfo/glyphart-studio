// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TemplateGalleryModal } from '../components/TemplateGalleryModal';
import { TEMPLATES } from '../data/templates';

/** Escapes every RegExp metacharacter (including backslash) so a label can be matched literally. */
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function setup(over: Partial<React.ComponentProps<typeof TemplateGalleryModal>> = {}) {
  const base = { open: true, onClose: vi.fn(), onApplyTemplate: vi.fn() };
  const props = { ...base, ...over };
  const user = userEvent.setup();
  const utils = render(<TemplateGalleryModal {...props} />);
  return { props, user, ...utils };
}

const shown = () => {
  const m = screen.getByText(/mostrati/).textContent!.match(/(\d+) di (\d+)/)!;
  return { shown: Number(m[1]), total: Number(m[2]) };
};

describe('TemplateGalleryModal', () => {
  it('renders nothing when closed', () => {
    setup({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists every template initially and reports the counter', () => {
    setup();
    expect(shown()).toEqual({ shown: TEMPLATES.length, total: TEMPLATES.length });
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(60);
  });

  it('category filter narrows to exactly the templates of that category', async () => {
    const { user } = setup();
    const category = TEMPLATES[0].category;
    const expected = TEMPLATES.filter((t) => t.category === category).length;
    await user.click(screen.getByRole('button', { name: new RegExp(`^${escapeRegExp(category)}`) }));
    expect(shown().shown).toBe(expected);
    await user.click(screen.getByRole('button', { name: /^Tutti\d+$/ }));
    expect(shown().shown).toBe(TEMPLATES.length);
  });

  it('style filter keeps only templates with that render style (default ascii)', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Halftone' }));
    const expected = TEMPLATES.filter((t) => (t.config.renderStyle ?? 'ascii') === 'halftone').length;
    expect(shown().shown).toBe(expected);
  });

  it('search matches names case-insensitively; no hits shows an empty state with a reset', async () => {
    const { user } = setup();
    const target = TEMPLATES[3];
    const input = screen.getByPlaceholderText(/Cerca lupo/);
    await user.type(input, target.name.toUpperCase());
    expect(shown().shown).toBeGreaterThanOrEqual(1);

    await user.clear(input);
    await user.type(input, 'zzz-no-such-template-zzz');
    expect(screen.getByText(/Nessun template trovato/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reimposta filtri' }));
    expect(shown().shown).toBe(TEMPLATES.length);
  });

  it('applying a template passes the full template item and closes the gallery', async () => {
    const { props, user } = setup();
    const target = TEMPLATES[0];
    await user.type(screen.getByPlaceholderText(/Cerca lupo/), target.name);
    await user.click(screen.getAllByRole('button', { name: /Remixa nello Studio/ })[0]);
    expect(props.onApplyTemplate).toHaveBeenCalledTimes(1);
    expect((props.onApplyTemplate as ReturnType<typeof vi.fn>).mock.calls[0][0].id).toBe(
      TEMPLATES.find((t) => t.name.toLowerCase().includes(target.name.toLowerCase()))!.id
    );
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape and the close button call onClose', async () => {
    const { props, user } = setup();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Chiudi galleria' }));
    expect(props.onClose).toHaveBeenCalledTimes(2);
    expect(props.onApplyTemplate).not.toHaveBeenCalled();
  });
});
