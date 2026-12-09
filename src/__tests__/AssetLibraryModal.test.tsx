// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssetLibraryModal } from '../components/AssetLibraryModal';
import { CC0_ONLINE_MODELS, SCULPTURE_CATALOG, SVG_3D_ICONS } from '../data/assetLibrary';

function setup(over: Partial<React.ComponentProps<typeof AssetLibraryModal>> = {}) {
  const props = {
    open: true,
    onClose: vi.fn(),
    activeSculpture: 'wolf_lowpoly' as const,
    onSelectSculpture: vi.fn(),
    onAddSvg3D: vi.fn(),
    onLoadGlbUrl: vi.fn(async () => {}),
    onUploadModelFile: vi.fn(),
    onUploadSvgFile: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<AssetLibraryModal {...props} />);
  return { props, user, ...utils };
}

describe('AssetLibraryModal', () => {
  it('renders nothing when closed', () => {
    setup({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sculptures tab lists the whole built-in catalog and selecting one reports id + name', async () => {
    const { props, user } = setup();
    expect(screen.getAllByRole('button', { name: /Carica nello Studio/ })).toHaveLength(
      SCULPTURE_CATALOG.length
    );
    const target = SCULPTURE_CATALOG[2];
    const card = screen.getByRole('heading', { name: target.name }).closest('article')!;
    await user.click(card.querySelector('button')!);
    expect(props.onSelectSculpture).toHaveBeenCalledWith(target.id, target.name);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('search filters sculptures and shows the reset state when empty', async () => {
    const { user } = setup();
    const target = SCULPTURE_CATALOG[0];
    await user.type(screen.getByPlaceholderText(/Cerca lupo/), target.name);
    expect(screen.getByRole('heading', { name: target.name })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Carica nello Studio/ }).length).toBeLessThan(
      SCULPTURE_CATALOG.length
    );
    await user.clear(screen.getByPlaceholderText(/Cerca lupo/));
    await user.type(screen.getByPlaceholderText(/Cerca lupo/), 'qqqq-nothing');
    expect(screen.getByText(/Nessuna scultura corrisponde/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reimposta filtri' }));
    expect(screen.getAllByRole('button', { name: /Carica nello Studio/ })).toHaveLength(
      SCULPTURE_CATALOG.length
    );
  });

  it('category pills restrict the sculpture list', async () => {
    const { user } = setup();
    const expected = SCULPTURE_CATALOG.filter((s) => s.category === 'Sci-Fi').length;
    await user.click(screen.getByRole('button', { name: /^Sci-Fi/ }));
    expect(screen.getAllByRole('button', { name: /Carica nello Studio/ })).toHaveLength(expected);
  });

  it('SVG tab shows the icon catalog', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('tab', { name: /SVG → 3D Estruso/ }));
    expect(screen.getByText(SVG_3D_ICONS[0].name)).toBeInTheDocument();
  });

  describe('online GLB tab', () => {
    async function openOnline(over = {}) {
      const ctx = setup(over);
      await ctx.user.click(screen.getByRole('tab', { name: /Catalogo \.GLB Online/ }));
      return ctx;
    }

    it('lists curated CC0 models', async () => {
      await openOnline();
      expect(screen.getByText(CC0_ONLINE_MODELS[0].name)).toBeInTheDocument();
    });

    it('rejects an empty or non-http(s) URL without calling the loader', async () => {
      const { props, user } = await openOnline();
      await user.click(screen.getByRole('button', { name: 'Carica da URL' }));
      expect(screen.getByText(/Inserisci un URL valido/)).toBeInTheDocument();
      await user.type(screen.getByPlaceholderText(/raw\.githubusercontent/), 'ftp://x/y.glb');
      await user.click(screen.getByRole('button', { name: 'Carica da URL' }));
      expect(screen.getByText(/deve iniziare con https/)).toBeInTheDocument();
      expect(props.onLoadGlbUrl).not.toHaveBeenCalled();
    });

    it('refuses a host the CSP would block, with an explanation and no loader call (M8)', async () => {
      const { props, user } = await openOnline();
      await user.type(screen.getByPlaceholderText(/raw\.githubusercontent/), 'https://example.com/a.glb');
      await user.click(screen.getByRole('button', { name: 'Carica da URL' }));
      expect(screen.getByText(/Host non consentito dalla Content Security Policy.*raw\.githubusercontent\.com/)).toBeInTheDocument();
      expect(props.onLoadGlbUrl).not.toHaveBeenCalled();
    });

    it('loads a valid URL with a name derived from the file and closes on success', async () => {
      const { props, user } = await openOnline();
      await user.type(
        screen.getByPlaceholderText(/raw\.githubusercontent/),
        'https://raw.githubusercontent.com/models/My%20Robot.glb'
      );
      await user.click(screen.getByRole('button', { name: 'Carica da URL' }));
      await waitFor(() =>
        expect(props.onLoadGlbUrl).toHaveBeenCalledWith('https://raw.githubusercontent.com/models/My%20Robot.glb', 'My Robot')
      );
      await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    });

    it('keeps the modal open and shows the loader error when loading fails', async () => {
      const onLoadGlbUrl = vi.fn(async () => {
        throw new Error('CORS blocked');
      });
      const { props, user } = await openOnline({ onLoadGlbUrl });
      await user.type(screen.getByPlaceholderText(/raw\.githubusercontent/), 'https://raw.githubusercontent.com/a.glb');
      await user.click(screen.getByRole('button', { name: 'Carica da URL' }));
      expect(await screen.findByText('CORS blocked')).toBeInTheDocument();
      expect(props.onClose).not.toHaveBeenCalled();
    });
  });

  it('Escape closes the modal', async () => {
    const { props, user } = setup();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
