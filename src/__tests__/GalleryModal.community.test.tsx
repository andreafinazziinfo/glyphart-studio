// @vitest-environment jsdom
/**
 * Community tab and publish dialog of the gallery (Piano v9 N2): offline until the tab is opened,
 * remote works imported only through the untrusted pipeline, hostile index refused, publish = a
 * GitHub page opened in a new tab (no token, no API).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GalleryModal, type GalleryModalProps } from '../components/gallery/GalleryModal';
import { DEFAULT_CONFIG } from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { COMMUNITY_INDEX_FORMAT, communityRawBase, type FetchLike } from '../gallery/communityGallery';
import { createMemoryStorage } from '../gallery/galleryStorage';
import { AppStoresContext, createAppStores } from '../state/appStores';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import { parseGlyphProject } from '../utils/projectCodec';

function project(over: Partial<GlyphProjectFile> = {}): GlyphProjectFile {
  return {
    format: GLYPH_FORMAT,
    version: GLYPH_PROJECT_VERSION,
    name: 'live',
    savedAt: 1,
    config: { ...DEFAULT_CONFIG, scene: 'topo_waves' },
    timeline: { duration: 8, keyframes: [] },
    sceneObjects: [],
    paint: null,
    nodeGraph: null,
    ...over,
  };
}

const REMOTE = project({
  name: 'Remote neon',
  config: { ...DEFAULT_CONFIG, scene: 'topo_waves', customShader: { enabled: true, code: 'void main(){gl_FragColor=vec4(1.);}' } },
});

const INDEX = {
  format: COMMUNITY_INDEX_FORMAT,
  version: 1,
  items: [
    { id: 'neon-rain', name: 'Neon rain', author: 'octocat', path: 'works/neon-rain.glyph', thumbnail: 'javascript:alert(1)', tags: ['neon'] },
    { id: 'evil', name: '<img src=x onerror=alert(1)>', path: 'https://evil.example/x.glyph' },
  ],
};

function routes(map: Record<string, () => Response>): FetchLike {
  return vi.fn<FetchLike>(async (url) => {
    const key = url.replace(communityRawBase(), '');
    const handler = map[key];
    return handler ? handler() : new Response('not found', { status: 404 });
  });
}

const json = (body: unknown) => () => new Response(JSON.stringify(body), { headers: { 'content-type': 'text/plain; charset=utf-8' } });

function setup(overrides: Partial<GalleryModalProps> = {}) {
  const stores = createAppStores();
  const props: GalleryModalProps = {
    open: true,
    onClose: vi.fn(),
    getProject: () => project(),
    captureFrame: vi.fn().mockResolvedValue(null),
    onLoadProject: vi.fn().mockReturnValue(null),
    onApplyTemplate: vi.fn(),
    onNotify: vi.fn(),
    storage: createMemoryStorage(),
    communityFetch: routes({ 'index.json': json(INDEX), 'works/neon-rain.glyph': json(REMOTE) }),
    ...overrides,
  };
  const view = render(
    <AppStoresContext.Provider value={stores}>
      <GalleryModal {...props} />
    </AppStoresContext.Provider>
  );
  return { stores, props, view, user: userEvent.setup() };
}

afterEach(() => vi.restoreAllMocks());

describe('GalleryModal community tab', () => {
  it('does not touch the network until the Community tab is opened', async () => {
    const { user, props } = setup();
    expect(await screen.findByText(/Nessun lavoro salvato/)).toBeTruthy();
    expect(props.communityFetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Community' }));
    const list = await screen.findByRole('list', { name: 'Lavori della community' });
    expect(props.communityFetch).toHaveBeenCalledTimes(1);
    // The hostile entry (remote path, markup name) is dropped; the unsafe thumbnail is not rendered.
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('di octocat')).toBeTruthy();
    expect(document.querySelector('img[src^="javascript:"]')).toBeNull();
    expect(within(list).getByRole('link', { name: /Sorgente: apri il file di Neon rain su GitHub/ }).getAttribute('href')).toBe(
      'https://github.com/andreafinazziinfo/glyphart-gallery/blob/main/works/neon-rain.glyph'
    );
  });

  it('remix of a community work goes through the import path, attributed, with the shader parked', async () => {
    const { user, props, stores } = setup();
    await user.click(screen.getByRole('tab', { name: 'Community' }));
    await user.click(await screen.findByRole('button', { name: 'Remix Neon rain' }));
    await waitFor(() => expect(props.onLoadProject).toHaveBeenCalledTimes(1));
    const parsed = parseGlyphProject(vi.mocked(props.onLoadProject).mock.calls[0][0]);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.config.scene).toBe('topo_waves');
    expect(parsed.project.remixOf).toEqual({ source: 'gallery', id: 'neon-rain', name: 'Neon rain' });
    expect(parsed.project.config.customShader.enabled).toBe(false);
    expect(stores.config.store.getState().pendingShaderCode).toBe('void main(){gl_FragColor=vec4(1.);}');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('shows "not available yet" with a retry when the gallery repo does not exist', async () => {
    const { user, props } = setup({ communityFetch: routes({}) });
    await user.click(screen.getByRole('tab', { name: 'Community' }));
    expect(await screen.findByText('La galleria della community non è ancora disponibile.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Riprova' }));
    await waitFor(() => expect(props.communityFetch).toHaveBeenCalledTimes(2));
  });

  it('refuses a hostile index (wrong format) without rendering anything from it', async () => {
    const { user } = setup({ communityFetch: routes({ 'index.json': json({ format: 'x', version: 1, items: INDEX.items }) }) });
    await user.click(screen.getByRole('tab', { name: 'Community' }));
    expect(await screen.findByText(/non valido: rifiutato/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Lavori della community' })).toBeNull();
  });

  it('a remote work that is not a valid project is refused and nothing is loaded', async () => {
    const { user, props } = setup({ communityFetch: routes({ 'index.json': json(INDEX), 'works/neon-rain.glyph': json({ scene: 'topo_waves' }) }) });
    await user.click(screen.getByRole('tab', { name: 'Community' }));
    await user.click(await screen.findByRole('button', { name: 'Apri Neon rain' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/non è un progetto .glyph valido/);
    expect(props.onLoadProject).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });
});

describe('GalleryModal community downloads are cancelled (review M1)', () => {
  /** Index answers at once; the work download waits until `release()` and honours the abort signal. */
  function slowWork() {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetchImpl = vi.fn<FetchLike>(async (url, init) => {
      if (url.endsWith('index.json')) return json(INDEX)();
      await gate;
      // Like a real fetch that ignores the abort: the guard must still drop the late answer.
      void init;
      return json(REMOTE)();
    });
    return { fetchImpl, release: () => release() };
  }

  it('closing the gallery (unmount) during a slow Remix never loads the work', async () => {
    const slow = slowWork();
    const { user, props, view, stores } = setup({ communityFetch: slow.fetchImpl });
    await user.click(screen.getByRole('tab', { name: 'Community' }));
    await user.click(await screen.findByRole('button', { name: 'Remix Neon rain' }));
    await waitFor(() => expect(slow.fetchImpl).toHaveBeenCalledTimes(2));
    const signal = slow.fetchImpl.mock.calls[1][1]?.signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
    slow.release();
    await new Promise((r) => setTimeout(r, 20));
    expect(props.onLoadProject).not.toHaveBeenCalled();
    expect(props.onNotify).not.toHaveBeenCalled();
    expect(stores.config.store.getState().pendingShaderCode).toBeNull();
  });
});

describe('GalleryModal publish dialog', () => {
  it('opens the prefilled GitHub "new file" page of the gallery repo in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Pubblica' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pubblica nella galleria della community' });
    const input = within(dialog).getByLabelText('Nome del lavoro');
    await user.clear(input);
    await user.type(input, 'Onde');
    await user.click(within(dialog).getByRole('button', { name: 'Apri su GitHub' }));
    expect(open).toHaveBeenCalledTimes(1);
    const [url, target, features] = open.mock.calls[0];
    expect(target).toBe('_blank');
    expect(features).toBe('noopener,noreferrer');
    const parsed = new URL(String(url));
    expect(parsed.origin + parsed.pathname).toBe('https://github.com/andreafinazziinfo/glyphart-gallery/new/main/works');
    expect(parsed.searchParams.get('filename')).toMatch(/^onde-[0-9a-f]{6}\.glyph$/);
    expect(within(dialog).getByRole('status').textContent).toMatch(/GitHub aperto/);
  });

  it('falls back to download + GitHub upload page when the work is too large for a URL', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const big = project({ nodeGraph: { nodes: Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, data: 'x'.repeat(20) })), edges: [] } });
    const { user } = setup({ getProject: () => big });
    await user.click(screen.getByRole('button', { name: 'Pubblica' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pubblica nella galleria della community' });
    await user.click(within(dialog).getByRole('button', { name: 'Apri su GitHub' }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://github.com/andreafinazziinfo/glyphart-gallery/upload/main/works', '_blank', 'noopener,noreferrer');
    expect(within(dialog).getByRole('status').textContent).toMatch(/troppo grande per un link/);
  });
});

describe('GalleryModal featured tab (after the split)', () => {
  it('Open applies the template and closes; Link copies a #preset link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { user, props } = setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('tab', { name: /In evidenza/ }));
    const list = screen.getByRole('list', { name: 'Lavori in evidenza' });
    await user.click(within(list).getAllByRole('button', { name: /^Copia il link/ })[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(String(writeText.mock.calls[0][0])).toMatch(/#preset=/);
    await user.click(within(list).getByRole('button', { name: `Apri ${TEMPLATES[0].name}` }));
    expect(props.onApplyTemplate).toHaveBeenCalledWith(TEMPLATES[0]);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('arrow keys cycle through the three tabs and the search filters the community list', async () => {
    const { user } = setup();
    const mine = screen.getByRole('tab', { name: /I miei lavori/ });
    mine.focus();
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Community' }));
    const list = await screen.findByRole('list', { name: 'Lavori della community' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await user.type(screen.getByLabelText('Cerca'), 'zzz');
    expect(screen.queryByRole('list', { name: 'Lavori della community' })).toBeNull();
  });
});
