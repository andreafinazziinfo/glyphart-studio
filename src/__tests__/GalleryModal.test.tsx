// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GalleryModal, type GalleryModalProps } from '../components/gallery/GalleryModal';
import { DEFAULT_CONFIG } from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { createGalleryService } from '../gallery/galleryService';
import { createMemoryStorage, GalleryError, type GalleryStorage } from '../gallery/galleryStorage';
import { AppStoresContext, createAppStores } from '../state/appStores';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import { parseGlyphProject } from '../utils/projectCodec';

function project(): GlyphProjectFile {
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
  };
}

function setup(overrides: Partial<GalleryModalProps> = {}, storage: GalleryStorage = createMemoryStorage()) {
  const stores = createAppStores();
  const props: GalleryModalProps = {
    open: true,
    onClose: vi.fn(),
    getProject: project,
    captureFrame: vi.fn().mockResolvedValue(null),
    onLoadProject: vi.fn().mockReturnValue(null),
    onApplyTemplate: vi.fn(),
    onNotify: vi.fn(),
    storage,
    ...overrides,
  };
  render(
    <AppStoresContext.Provider value={stores}>
      <GalleryModal {...props} />
    </AppStoresContext.Provider>
  );
  return { stores, props, storage, user: userEvent.setup() };
}

async function saveWork(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: 'Salva nella galleria' }));
  const dialog = await screen.findByRole('dialog', { name: 'Salva nella galleria' });
  const input = within(dialog).getByLabelText('Nome del lavoro');
  await user.clear(input);
  await user.type(input, name);
  await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Salva nella galleria' })).toBeNull());
}

describe('GalleryModal', () => {
  it('is a labelled dialog with an empty-state message and featured tab of all templates', async () => {
    const { user } = setup();
    expect(screen.getByRole('dialog', { name: 'Galleria' })).toBeTruthy();
    expect(await screen.findByText(/Nessun lavoro salvato/)).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: /In evidenza/ }));
    const list = screen.getByRole('list', { name: 'Lavori in evidenza' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(TEMPLATES.length);
  });

  it('warns that only the open scene is saved when the project has several scenes (TD-068 item 6)', async () => {
    const { user, stores } = setup();
    const scene = (id: string, name: string) => ({
      id, name, config: { ...DEFAULT_CONFIG }, timeline: { duration: 4, keyframes: [] }, sceneObjects: [],
      bindings: {}, transition: { kind: 'cut' as const, duration: 0 },
    });
    await user.click(screen.getByRole('button', { name: 'Salva nella galleria' }));
    let dialog = await screen.findByRole('dialog', { name: 'Salva nella galleria' });
    expect(within(dialog).queryByText(/solo la scena aperta/)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: /Annulla|Chiudi/ }));
    act(() => stores.projectScenes.actions.load([scene('a', 'Intro'), scene('b', 'Outro')], 1, []));
    await user.click(screen.getByRole('button', { name: 'Salva nella galleria' }));
    dialog = await screen.findByRole('dialog', { name: 'Salva nella galleria' });
    expect(within(dialog).getByText(/solo la scena aperta \("Outro"\)/)).toBeTruthy();
    expect(within(dialog).getByLabelText('Nome del lavoro')).toHaveAccessibleDescription(/solo la scena aperta/);
  });

  it('save -> appears in the grid; default name is "Senza titolo"; keeps the attribution of a remix', async () => {
    const { user, storage, stores } = setup();
    stores.gallery.actions.setRemixOf({ source: 'template', id: 't1', name: 'Hero' });
    await user.click(screen.getByRole('button', { name: 'Salva nella galleria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salva nella galleria' });
    expect((within(dialog).getByLabelText('Nome del lavoro') as HTMLInputElement).value).toBe('Remix di Hero');
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    await saveWork(user, 'Mio lavoro');
    expect(await screen.findByRole('heading', { name: 'Mio lavoro' })).toBeTruthy();
    expect(screen.getByText('Remix di Hero (template)')).toBeTruthy();
    const [meta] = await storage.list();
    expect(meta.remixOf).toEqual({ source: 'template', id: 't1', name: 'Hero' });
  });

  it('remix loads a new project carrying remixOf; open loads it unchanged', async () => {
    const { user, props } = setup();
    await saveWork(user, 'Base');
    await user.click(await screen.findByRole('button', { name: 'Remix Base' }));
    await waitFor(() => expect(props.onLoadProject).toHaveBeenCalledTimes(1));
    const parsed = parseGlyphProject(vi.mocked(props.onLoadProject).mock.calls[0][0]);
    expect(parsed.ok && parsed.project.remixOf).toMatchObject({ source: 'gallery', name: 'Base' });
    expect(parsed.ok && parsed.project.name).toBe('Remix di Base');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('remix of a featured work attributes the template', async () => {
    const { user, props } = setup();
    await user.click(screen.getByRole('tab', { name: /In evidenza/ }));
    await user.click(screen.getByRole('button', { name: `Remix ${TEMPLATES[0].name}` }));
    const parsed = parseGlyphProject(vi.mocked(props.onLoadProject).mock.calls[0][0]);
    expect(parsed.ok && parsed.project.remixOf).toMatchObject({ source: 'template', id: TEMPLATES[0].id });
  });

  it('shows the loader error and does not close when the import is rejected', async () => {
    const { user, props } = setup({ onLoadProject: vi.fn().mockReturnValue('File non valido') });
    await saveWork(user, 'X');
    await user.click(await screen.findByRole('button', { name: 'Apri X' }));
    expect((await screen.findByRole('alert')).textContent).toBe('File non valido');
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('delete asks for confirmation (focus on Annulla), cancel keeps the work, confirm removes it', async () => {
    const { user } = setup();
    await saveWork(user, 'Da eliminare');
    await user.click(await screen.findByRole('button', { name: 'Elimina Da eliminare' }));
    let confirm = await screen.findByRole('dialog', { name: /Eliminare/ });
    expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: 'Annulla' }));
    await user.click(within(confirm).getByRole('button', { name: 'Annulla' }));
    expect(screen.getByRole('heading', { name: 'Da eliminare' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Elimina Da eliminare' }));
    confirm = await screen.findByRole('dialog', { name: /Eliminare/ });
    await user.click(within(confirm).getByRole('button', { name: 'Elimina' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Da eliminare' })).toBeNull());
  });

  it('rename and duplicate update the grid', async () => {
    const { user } = setup();
    await saveWork(user, 'Alfa');
    await user.click(await screen.findByRole('button', { name: 'Rinomina Alfa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rinomina lavoro' });
    const input = within(dialog).getByLabelText('Nome del lavoro');
    await user.clear(input);
    await user.type(input, 'Beta');
    await user.click(within(dialog).getByRole('button', { name: 'Rinomina' }));
    expect(await screen.findByRole('heading', { name: 'Beta' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Duplica Beta' }));
    expect(await screen.findByRole('heading', { name: 'Beta (copia)' })).toBeTruthy();
  });

  it('copies a #preset share link and reports clipboard failures', async () => {
    const { user } = setup();
    // userEvent installs its own clipboard stub on setup(): spy on it afterwards.
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await saveWork(user, 'Link');
    await user.click(await screen.findByRole('button', { name: /Copia il link di condivisione di Link/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain('#preset=');
    writeText.mockRejectedValueOnce(new Error('denied'));
    await user.click(screen.getByRole('button', { name: /Copia il link di condivisione di Link/ }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Copia negli appunti non riuscita/);
  });

  it('shows storage errors (quota) as an alert and notifies', async () => {
    const storage = createMemoryStorage({ quotaChars: 10 });
    const { user, props } = setup({}, storage);
    await user.click(screen.getByRole('button', { name: 'Salva nella galleria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salva nella galleria' });
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Spazio di archiviazione esaurito/);
    expect(props.onNotify).toHaveBeenCalled();
  });

  it('surfaces an unavailable store when listing fails', async () => {
    const broken: GalleryStorage = {
      ...createMemoryStorage(),
      list: () => Promise.reject(new GalleryError('unavailable', 'Archivio non disponibile')),
    };
    setup({}, broken);
    expect((await screen.findByRole('alert')).textContent).toBe('Archivio non disponibile');
  });

  it('arrow keys move focus between the primary actions of the cards', async () => {
    const storage = createMemoryStorage();
    const service = createGalleryService(storage);
    await service.save({ project: project(), name: 'A', thumbnail: null, remixOf: null });
    await service.save({ project: project(), name: 'B', thumbnail: null, remixOf: null });
    const { user } = setup({}, storage);
    const first = (await screen.findAllByRole('button', { name: /^Apri / }))[0];
    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getAllByRole('button', { name: /^Apri / })[1]);
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(screen.getAllByRole('button', { name: /^Apri / })[0]);
  });

  it('never renders stored names as HTML', async () => {
    const storage = createMemoryStorage();
    await storage.put(
      { id: 'x1', name: '<img src=x onerror=alert(1)>', createdAt: 1, updatedAt: 1, thumbnail: null, remixOf: null, bytes: 10, scene: 'a' },
      JSON.stringify(project())
    );
    setup({}, storage);
    await screen.findByRole('list', { name: 'I miei lavori' });
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});
