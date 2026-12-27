// @vitest-environment jsdom
/**
 * Integration of `.glyph` v7 multi-scene projects in the Studio (ADR-027, Piano v10 F4): import
 * through the real `loadGlyphRaw`, scene switch and variables from the inspector "Project" tab,
 * "Save .glyph" (v5 for single-scene projects, v7 otherwise), per-scene export and autosave.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { GLYPH_MULTI_FORMAT, type GlyphMultiSceneProjectFile } from '../types/project';
import type { GlyphArtPublicApi } from '../utils/aiAutomationApi';
import { loadAutosaveProject, saveAutosaveProject } from '../utils/autosaveDb';
import type { AnyGlyphProjectFile } from '../types/project';
import { parseGlyphDocument } from '../utils/multiSceneCodec';

vi.mock('../engine/AsciiWebGLEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return {
    AsciiWebGLEngine: make({
      compileCustomShader: () => ({ ok: true, error: null, line: null }),
      capturePNG: () => 'data:image/png;base64,AAAA',
      getOrbit: () => ({ yaw: 0, pitch: 0 }),
      getSimTime: () => 0,
    }).AutoMock,
  };
});
vi.mock('../engine/AudioReactiveEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { AudioReactiveEngine: make().AutoMock, extractOfflineAudioBands: vi.fn(async () => []) };
});
vi.mock('../engine/MidiEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { MidiEngine: make({ isSupported: () => false }).AutoMock };
});
vi.mock('../engine/WebcamVisionEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { WebcamVisionEngine: make().AutoMock };
});

const api = () => window.__GLYPHART__ as GlyphArtPublicApi;

function kf(id: string, time: number) {
  return { id, time, easing: 'linear', label: id, values: { speed: 1, colors: ['#000000', '#ff0000', '#00ff00', '#ffffff'] } };
}

const V7 = {
  format: GLYPH_MULTI_FORMAT,
  version: '7.0',
  name: 'Two scenes',
  savedAt: 1,
  activeScene: 1,
  variables: [
    { name: 'glowAmount', type: 'number', value: 1.5 },
    { name: 'title', type: 'text', value: 'SHARED' },
  ],
  scenes: [
    {
      id: 'a',
      name: 'Intro',
      config: { scene: 'sdf_torus', kineticText: 'A' },
      timeline: { duration: 4, keyframes: [kf('a1', 1)] },
      sceneObjects: [{ id: 'o1', name: 'Torus', kind: 'torus', position: [0, 0, 0] }],
      bindings: { bloom: 'glowAmount' },
      transition: { kind: 'fade', duration: 1 },
    },
    {
      id: 'b',
      name: 'Outro',
      config: { scene: 'fluid_swirl' },
      timeline: { duration: 6, keyframes: [kf('b1', 2), kf('b2', 3)] },
      sceneObjects: [],
      bindings: { kineticText: 'title' },
      transition: { kind: 'cut', duration: 0 },
    },
  ],
  paint: null,
  nodeGraph: null,
};

let downloads: string[] = [];

async function mount() {
  const utils = render(<App />);
  await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
  return utils;
}

/** Opens the inspector "Project" tab; its panel is a lazy chunk, so wait for it. */
async function openProjectTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Progetto' }));
  await screen.findByRole('heading', { name: 'Scene del progetto' });
}

async function save(): Promise<unknown> {
  const before = downloads.length;
  await act(async () => {
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
  });
  await waitFor(() => expect(downloads.length).toBe(before + 1));
  return JSON.parse(downloads.at(-1)!);
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  globalThis.indexedDB = new IDBFactory();
  downloads = [];
  URL.createObjectURL = vi.fn((blob: Blob) => {
    void blob.text().then((text) => downloads.push(text));
    return 'blob:test';
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('multi-scene projects in the Studio', () => {
  it('a single-scene project still saves as v5, unchanged', async () => {
    await mount();
    const saved = (await save()) as Record<string, unknown>;
    expect(saved.format).toBe('glyphart-project');
    expect(saved.version).toBe('5.0');
    expect(saved).not.toHaveProperty('scenes');
  });

  it('imports a v7 file: opens the saved scene with variables applied, lists both scenes', async () => {
    await mount();
    let res: unknown;
    await act(async () => {
      res = api().loadGlyphProject(JSON.stringify(V7));
    });
    expect(res).toMatchObject({ ok: true });
    const state = api().getState();
    expect(state.config.scene).toBe('fluid_swirl');
    expect(state.config.kineticText).toBe('SHARED');
    expect(state.keyframes.map((k) => k.id)).toEqual(['b1', 'b2']);
    expect(state.timelineDuration).toBe(6);
    expect(document.body.textContent).toContain('Progetto "Two scenes" caricato (.glyph v7.0, 2 scene)');

    await openProjectTab();
    const list = screen.getByRole('list', { name: 'Elenco delle scene' });
    expect(within(list).getAllByRole('button', { name: /^Apri la scena/ })).toHaveLength(2);
    expect(within(list).getByRole('button', { name: 'Apri la scena Outro' })).toHaveAttribute('aria-current', 'true');
  });

  it('switches scenes keeping the edits of the scene left, and applies variables on change', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    // Edit the open scene (Outro), then switch to Intro and back.
    await act(async () => {
      api().setConfig({ speed: 3.5 });
    });
    await openProjectTab();
    fireEvent.click(screen.getByRole('button', { name: 'Apri la scena Intro' }));
    let state = api().getState();
    expect(state.config.scene).toBe('sdf_torus');
    expect(state.config.bloom).toBe(1.5);
    expect(state.keyframes.map((k) => k.id)).toEqual(['a1']);
    expect(state.sceneObjects.map((o) => o.id)).toEqual(['o1']);

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Valore di glowAmount' }), { target: { value: '0.25' } });
    expect(api().getState().config.bloom).toBe(0.25);

    fireEvent.click(screen.getByRole('button', { name: 'Apri la scena Outro' }));
    state = api().getState();
    expect(state.config.scene).toBe('fluid_swirl');
    expect(state.config.speed).toBe(3.5);
    expect(state.sceneObjects).toEqual([]);
  });

  it('saves the whole project as v7 and the file opens again to the same state', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await openProjectTab();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi scena' }));
    expect(screen.getAllByRole('button', { name: /^Apri la scena/ })).toHaveLength(3);
    const saved = (await save()) as GlyphMultiSceneProjectFile;
    expect(saved.format).toBe(GLYPH_MULTI_FORMAT);
    expect(saved.version).toBe('7.0');
    expect(saved.scenes.map((s) => s.name)).toEqual(['Intro', 'Outro', 'Scena 3']);
    expect(saved.activeScene).toBe(2);
    expect(saved.variables.map((v) => v.name)).toEqual(['glowAmount', 'title']);
    expect(saved.scenes[0].transition).toEqual({ kind: 'fade', duration: 1 });

    const reparsed = parseGlyphDocument(JSON.stringify(saved));
    expect(reparsed.ok && reparsed.kind).toBe('multi');
    expect(JSON.stringify(reparsed.ok && reparsed.project)).toBe(JSON.stringify(saved));
  });

  it('exports one scene as a standalone v5 file with the variables applied', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await openProjectTab();
    fireEvent.click(screen.getByRole('button', { name: 'Esporta la scena Intro come .glyph' }));
    await waitFor(() => expect(downloads).toHaveLength(1));
    const single = JSON.parse(downloads[0]) as Record<string, { bloom?: number; scene?: string }>;
    expect(single.format).toBe('glyphart-project');
    expect(single.config.scene).toBe('sdf_torus');
    expect(single.config.bloom).toBe(1.5);
  });

  it('adding a variable turns a single-scene project into v7; deleting it removes its bindings', async () => {
    await mount();
    await openProjectTab();
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome della nuova variabile' }), { target: { value: '9bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi variabile' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Nome non valido');
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome della nuova variabile' }), { target: { value: 'amount' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi variabile' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Collega un campo della scena a amount' }), { target: { value: 'glow' } });
    expect(api().getState().config.glow).toBe(1);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Valore di amount' }), { target: { value: '2.5' } });
    expect(api().getState().config.glow).toBe(2.5);
    let saved = (await save()) as GlyphMultiSceneProjectFile;
    expect(saved.format).toBe(GLYPH_MULTI_FORMAT);
    expect(saved.scenes[0].bindings).toEqual({ glow: 'amount' });

    fireEvent.click(screen.getByRole('button', { name: 'Elimina la variabile amount' }));
    saved = (await save()) as GlyphMultiSceneProjectFile;
    // One scene, no variables: back to v5.
    expect((saved as unknown as Record<string, unknown>).format).toBe('glyphart-project');
  });

  it('deletes scenes: the open one hands over to its neighbour, another one leaves the open scene alone, the last one stays', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await openProjectTab();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi scena' })); // opens "Scena 3", a copy of Outro
    // A scene before the open one: the open scene and its live config do not change.
    fireEvent.click(screen.getByRole('button', { name: 'Elimina la scena Intro' }));
    expect(screen.getByRole('button', { name: 'Apri la scena Scena 3' })).toHaveAttribute('aria-current', 'true');
    expect(api().getState().config.scene).toBe('fluid_swirl');
    // The open scene: the neighbour is loaded with its own timeline.
    await act(async () => {
      api().setConfig({ scene: 'topo_waves' });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Elimina la scena Scena 3' }));
    expect(screen.getByRole('button', { name: 'Apri la scena Outro' })).toHaveAttribute('aria-current', 'true');
    expect(api().getState().config.scene).toBe('fluid_swirl');
    expect(api().getState().keyframes.map((k) => k.id)).toEqual(['b1', 'b2']);
    expect(screen.getByRole('button', { name: 'Elimina la scena Outro' })).toBeDisabled();
  });

  it('reorders scenes with the buttons: the open scene stays open, the order is saved, nothing enters the undo history (TD-068 item 4)', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await openProjectTab();
    const names = () => within(screen.getByRole('list', { name: 'Elenco delle scene' })).getAllByRole('button', { name: /^Apri la scena/ }).map((b) => b.getAttribute('aria-label'));
    expect(screen.getByRole('button', { name: 'Sposta su la scena Intro' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sposta giu la scena Outro' })).toBeDisabled();
    await act(async () => {
      api().setConfig({ speed: 2.5 }); // an unsaved edit of the open scene (Outro) must survive the move
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sposta su la scena Outro' }));
    expect(names()).toEqual(['Apri la scena Outro', 'Apri la scena Intro']);
    expect(screen.getByRole('button', { name: 'Apri la scena Outro' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('La scena Outro e ora la numero 1 di 2')).toHaveAttribute('role', 'status');
    // "up" is disabled now that Outro is first: the focus goes to its scene button instead of getting lost.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Apri la scena Outro' }));
    expect(api().getState().config.scene).toBe('fluid_swirl');
    expect(api().getState().config.speed).toBe(2.5);
    expect(api().getState().keyframes.map((k: { id: string }) => k.id)).toEqual(['b1', 'b2']);
    const saved = (await save()) as GlyphMultiSceneProjectFile;
    expect(saved.scenes.map((sc) => sc.name)).toEqual(['Outro', 'Intro']);
    expect(saved.activeScene).toBe(0);
    expect(saved.scenes[1].transition).toEqual({ kind: 'fade', duration: 1 }); // each scene keeps its own transition
    expect(saved.scenes[0].config.speed).toBe(2.5);
    // Undo does not see the move: the config history has no new entry.
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    });
    expect(names()).toEqual(['Apri la scena Outro', 'Apri la scena Intro']);
  });

  it('reorders with Alt+Arrow on a scene and keeps the focus on it; the open scene follows its index', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await openProjectTab();
    const intro = screen.getByRole('button', { name: 'Apri la scena Intro' });
    intro.focus();
    fireEvent.keyDown(intro, { key: 'ArrowDown', altKey: true });
    const list = screen.getByRole('list', { name: 'Elenco delle scene' });
    expect(within(list).getAllByRole('button', { name: /^Apri la scena/ }).map((b) => b.textContent)).toEqual(['Outro', 'Intro']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Apri la scena Intro' }));
    // Outro (open) is now first: opening Intro afterwards loads Intro's own state.
    fireEvent.click(screen.getByRole('button', { name: 'Apri la scena Intro' }));
    expect(api().getState().config.scene).toBe('sdf_torus');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Apri la scena Intro' }), { key: 'ArrowUp', altKey: true });
    expect(within(list).getAllByRole('button', { name: /^Apri la scena/ }).map((b) => b.textContent)).toEqual(['Intro', 'Outro']);
    expect(screen.getByRole('button', { name: 'Apri la scena Intro' })).toHaveAttribute('aria-current', 'true');
    // At the end of the list the key does nothing.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Apri la scena Intro' }), { key: 'ArrowUp', altKey: true });
    expect(within(list).getAllByRole('button', { name: /^Apri la scena/ }).map((b) => b.textContent)).toEqual(['Intro', 'Outro']);
    // A plain arrow key is not a move.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Apri la scena Intro' }), { key: 'ArrowDown' });
    expect(within(list).getAllByRole('button', { name: /^Apri la scena/ }).map((b) => b.textContent)).toEqual(['Intro', 'Outro']);
  });

  it('one variable can drive several fields of the open scene; a field follows one variable (TD-068 item 4)', async () => {
    await mount();
    await openProjectTab();
    for (const name of ['amount', 'other']) {
      fireEvent.change(screen.getByRole('textbox', { name: 'Nome della nuova variabile' }), { target: { value: name } });
      fireEvent.click(screen.getByRole('button', { name: 'Aggiungi variabile' }));
    }
    const bind = (variable: string, field: string) =>
      fireEvent.change(screen.getByRole('combobox', { name: `Collega un campo della scena a ${variable}` }), { target: { value: field } });
    bind('amount', 'glow');
    bind('amount', 'bloom');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Valore di amount' }), { target: { value: '0.5' } });
    expect(api().getState().config.glow).toBe(0.5);
    expect(api().getState().config.bloom).toBe(0.5);
    const fields = within(screen.getByRole('list', { name: 'Campi collegati a amount' })).getAllByRole('listitem');
    expect(fields.map((f) => f.textContent)).toEqual(['glow', 'bloom']);
    // Another variable takes `glow` over.
    bind('other', 'glow');
    expect(within(screen.getByRole('list', { name: 'Campi collegati a amount' })).getAllByRole('listitem')).toHaveLength(1);
    let saved = (await save()) as GlyphMultiSceneProjectFile;
    expect(saved.scenes[0].bindings).toEqual({ bloom: 'amount', glow: 'other' });
    // Unlink one field only.
    fireEvent.click(screen.getByRole('button', { name: 'Scollega bloom da amount' }));
    saved = (await save()) as GlyphMultiSceneProjectFile;
    expect(saved.scenes[0].bindings).toEqual({ glow: 'other' });
    // A field of another type is refused by the handler (the UI never offers it).
    expect(screen.queryByRole('option', { name: 'kineticText' })).toBeNull();
  });

  it('a v5 import after a v7 one resets the project to a single scene', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await act(async () => {
      api().loadGlyphProject(JSON.stringify({ format: 'glyphart-project', version: '5.0', config: { scene: 'topo_waves' } }));
    });
    await openProjectTab();
    expect(screen.queryByRole('list', { name: 'Elenco delle scene' })).toBeNull();
    expect(api().getState().config.scene).toBe('topo_waves');
  });

  it('a newer v8 file is refused and nothing changes', async () => {
    await mount();
    const before = JSON.stringify(api().getState().config);
    let res: unknown;
    await act(async () => {
      res = api().loadGlyphProject(JSON.stringify({ ...V7, version: '8.0' }));
    });
    expect(res).toMatchObject({ ok: false, error: expect.stringContaining('v8.0') });
    expect(JSON.stringify(api().getState().config)).toBe(before);
  });

  it('an edit that only touches scenes or variables triggers the autosave, which stores the whole v7 project', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await waitFor(async () => expect((await loadAutosaveProject())?.project.format).toBe(GLYPH_MULTI_FORMAT), { timeout: 5000 });
    await openProjectTab();
    const name = screen.getByRole('textbox', { name: 'Nome della scena' });
    fireEvent.change(name, { target: { value: 'Finale' } });
    fireEvent.blur(name);
    await waitFor(
      async () => {
        const entry = await loadAutosaveProject();
        expect((entry?.project as GlyphMultiSceneProjectFile).scenes.map((s) => s.name)).toEqual(['Intro', 'Finale']);
      },
      { timeout: 5000 }
    );
  }, 15_000);

  it('autosave keeps a v7 project and restores it', async () => {
    const parsed = parseGlyphDocument(JSON.stringify(V7));
    if (!parsed.ok || parsed.kind !== 'multi') throw new Error('fixture');
    expect(await saveAutosaveProject(parsed.project)).toBe(true);
    const entry = await loadAutosaveProject();
    expect(entry?.project.format).toBe(GLYPH_MULTI_FORMAT);
    expect((entry?.project as GlyphMultiSceneProjectFile).scenes).toHaveLength(2);
  });

  it('the Restore button re-applies the stored v7 project and consumes the entry', async () => {
    const parsed = parseGlyphDocument(JSON.stringify(V7));
    if (!parsed.ok || parsed.kind !== 'multi') throw new Error('fixture');
    expect(await saveAutosaveProject(parsed.project)).toBe(true);
    await mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Ripristina' }));
    await waitFor(() => expect(api().getState().config.scene).toBe('fluid_swirl'));
    expect(screen.queryByRole('button', { name: 'Ripristina' })).toBeNull();
    await openProjectTab();
    expect(screen.getByRole('list', { name: 'Elenco delle scene' })).toBeTruthy();
  });

  it('a failed restore shows an error toast, keeps the banner and the stored autosave, and later edits do not overwrite it', async () => {
    // A future-format file passes the autosave store but is refused by the importer.
    const future = { ...V7, version: '8.0' } as unknown as AnyGlyphProjectFile;
    expect(await saveAutosaveProject(future)).toBe(true);
    await mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Ripristina' }));
    expect(await screen.findByText(/Impossibile ripristinare la sessione precedente/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ripristina' })).toBeTruthy();
    // An edit after the failure must not replace the stored entry (debounce is 1.8 s).
    await act(async () => {
      api().setConfig({ kineticText: 'EDIT AFTER FAILED RESTORE' });
    });
    await new Promise((r) => setTimeout(r, 2600));
    const entry = await loadAutosaveProject();
    expect(entry?.project.format).toBe(GLYPH_MULTI_FORMAT);
    expect((entry?.project as { version?: string }).version).toBe('8.0');
    // Dismissing discards it for good.
    fireEvent.click(screen.getByRole('button', { name: 'Ignora' }));
    await waitFor(async () => expect(await loadAutosaveProject()).toBeNull());
  }, 15_000);

  it('a scene switch starts a fresh undo history (TD-068 item 5, owner decision 2026-12-27)', async () => {
    await mount();
    await act(async () => {
      api().loadGlyphProject(JSON.stringify(V7));
    });
    await openProjectTab();
    expect(api().getState().config.scene).toBe('fluid_swirl'); // activeScene: 1 opens "Outro"
    // History exists in the first scene, so a surviving stack would be observable after the switch.
    await act(async () => {
      api().setConfig({ speed: 2.5 });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apri la scena Intro' }));
    await waitFor(() => expect(api().getState().config.scene).toBe('sdf_torus'));
    const introSpeed = api().getState().config.speed;
    expect(api().getState().keyframes.map((k: { id: string }) => k.id)).toEqual(['a1']);
    const undo = () => act(async () => { fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true }); });
    const redo = () => act(async () => { fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true }); });
    await undo();
    expect(api().getState().config.scene).toBe('sdf_torus');
    expect(api().getState().config.kineticText).toBe('A');
    expect(api().getState().keyframes.map((k: { id: string }) => k.id)).toEqual(['a1']);
    await redo();
    expect(api().getState().config.scene).toBe('sdf_torus');
    // Edits made after the switch are undoable inside the new scene.
    await act(async () => {
      api().setConfig({ speed: 3.75 });
    });
    expect(api().getState().config.speed).toBe(3.75);
    await undo();
    expect(api().getState().config.speed).toBe(introSpeed);
    expect(api().getState().config.scene).toBe('sdf_torus');
    // Going back to the first scene does not bring the old history back.
    fireEvent.click(screen.getByRole('button', { name: 'Apri la scena Outro' }));
    await waitFor(() => expect(api().getState().config.scene).toBe('fluid_swirl'));
    await undo();
    expect(api().getState().config.scene).toBe('fluid_swirl');
    await redo();
    expect(api().getState().config.scene).toBe('fluid_swirl');
  });
});
