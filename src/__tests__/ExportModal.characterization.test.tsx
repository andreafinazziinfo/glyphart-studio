// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExportModal } from '../components/ExportModal';
import { makeConfig } from './helpers/fixtures';
import { serializeDom } from './helpers/domSnapshot';

/**
 * Characterization of ExportModal (Piano v9 M5, TD-042), recorded BEFORE the complexity split.
 * DOM snapshots per tab/state + observable side effects. Never update these snapshots in the refactor.
 */
type Props = React.ComponentProps<typeof ExportModal>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    open: true,
    onClose: vi.fn(),
    config: makeConfig(),
    onUpdateConfig: vi.fn(),
    onImportJson: vi.fn(() => null),
    onSaveGlyphProject: vi.fn(),
    onLoadGlyphFile: vi.fn(async () => null),
    onDownloadPng: vi.fn(),
    onDownloadSvg: vi.fn(),
    onDownloadTxt: vi.fn(),
    onExportMp4: vi.fn(async () => {}),
    onExportGif: vi.fn(async () => {}),
    onExportPngZip: vi.fn(async () => {}),
    onDownloadAnsiFrame: vi.fn(),
    onDownloadAnsiScript: vi.fn(async () => {}),
    recording: false,
    recordSeconds: 0,
    onToggleRecord: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<ExportModal {...props} />);
  return { props, user, ...utils };
}

const dom = () => serializeDom(document.body);

/** An export that stays pending until the test releases or aborts it. */
function pendingExport() {
  const ctl: { onProgress?: (n: number) => void; signal?: AbortSignal; resolve?: () => void } = {};
  const fn = vi.fn(
    (..._a: unknown[]) =>
      new Promise<void>((resolve, reject) => {
        ctl.resolve = resolve;
        ctl.onProgress = _a.find((a) => typeof a === 'function') as (n: number) => void;
        ctl.signal = _a.find((a) => a instanceof AbortSignal) as AbortSignal;
        ctl.signal.addEventListener('abort', () =>
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        );
      })
  );
  return { fn, ctl };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ExportModal characterization: DOM per state', () => {
  it('media tab, defaults', () => {
    setup();
    expect(dom()).toMatchSnapshot();
  });

  it('media tab, minimal props (no optional handlers) and closed', () => {
    const { rerender, props } = setup({
      onUpdateConfig: undefined,
      onSaveGlyphProject: undefined,
      onLoadGlyphFile: undefined,
      onExportPngZip: undefined,
      onDownloadAnsiFrame: undefined,
      onDownloadAnsiScript: undefined,
    });
    expect(dom()).toMatchSnapshot();
    rerender(<ExportModal {...props} open={false} />);
    expect(document.body.innerHTML).toBe('<div></div>');
  });

  it('media tab, baked timeline (3 keyframes, 10s) and recording', () => {
    setup({ timelineKeyframesCount: 3, timelineDuration: 10, recording: true, recordSeconds: 12 });
    expect(dom()).toMatchSnapshot();
  });

  it('media tab, transparency on: webm supported, unsupported, probing', async () => {
    vi.stubGlobal('VideoEncoder', { isConfigSupported: vi.fn(async () => ({ supported: true })) });
    const first = setup({ onExportWebmAlpha: vi.fn(async () => {}) });
    await first.user.click(screen.getByRole('checkbox', { name: 'Sfondo trasparente' }));
    await screen.findByRole('button', { name: /^WebM con alpha \(4s/ });
    expect(dom()).toMatchSnapshot('supported');
    cleanup();

    vi.stubGlobal('VideoEncoder', undefined);
    const second = setup({ onExportWebmAlpha: vi.fn(async () => {}) });
    await second.user.click(screen.getByRole('checkbox', { name: 'Sfondo trasparente' }));
    await waitFor(() => expect(screen.getByText(/WebM con alpha non disponibile/)).toBeInTheDocument());
    expect(dom()).toMatchSnapshot('unsupported');
    cleanup();

    // Transparency without a webm handler: no webm button at all.
    const third = setup();
    await third.user.click(screen.getByRole('checkbox', { name: 'Sfondo trasparente' }));
    expect(dom()).toMatchSnapshot('transparent-no-webm-handler');
  });

  it('terminal tab, defaults and with ansiBg config, then edited fields', async () => {
    const { user } = setup({ config: makeConfig({ ansiBg: true }) });
    await user.click(screen.getByRole('tab', { name: /ANSI 24-Bit/ }));
    expect(dom()).toMatchSnapshot('default');
    const [cols, rows] = screen.getAllByRole('spinbutton');
    await user.clear(cols);
    await user.type(cols, '500');
    await user.clear(rows);
    await user.type(rows, '5');
    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[0], '5');
    await user.selectOptions(selects[1], '24');
    await user.click(screen.getByRole('checkbox'));
    expect(dom()).toMatchSnapshot('edited');
    await user.click(screen.getByRole('button', { name: /Scarica Frame \.ANS/ }));
    await user.click(screen.getByRole('button', { name: /Scarica Animazione \.SH/ }));
  });

  it.each([/<glyph-embed>/, /React \(\.jsx\)/, /^HTML$/, /Progetto \.glyph \/ JSON/])('code tab %s', async (tab) => {
    const { user } = setup({ config: makeConfig({ scene: 'ribbons' }) });
    await user.click(screen.getByRole('tab', { name: tab }));
    expect(dom()).toMatchSnapshot();
  });

  it('code tab without onUpdateConfig / load handlers', async () => {
    const { user } = setup({ onUpdateConfig: undefined, onLoadGlyphFile: undefined, onSaveGlyphProject: undefined });
    await user.click(screen.getByRole('tab', { name: /<glyph-embed>/ }));
    expect(dom()).toMatchSnapshot('embed');
    await user.click(screen.getByRole('tab', { name: /Progetto \.glyph \/ JSON/ }));
    expect(dom()).toMatchSnapshot('json');
  });

  it('busy states: mp4 with progress, webm, zip, gif, ansi', async () => {
    const mp4 = pendingExport();
    const first = setup({ onExportMp4: mp4.fn as unknown as Props['onExportMp4'] });
    await first.user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));
    expect(dom()).toMatchSnapshot('mp4-0');
    act(() => mp4.ctl.onProgress!(63.4));
    expect(dom()).toMatchSnapshot('mp4-63');
    await first.user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^MP4 H\.264/ })).toBeInTheDocument());
    expect(dom()).toMatchSnapshot('mp4-after-cancel');
    cleanup();

    const zip = pendingExport();
    const second = setup({ onExportPngZip: zip.fn as unknown as Props['onExportPngZip'] });
    await second.user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    act(() => zip.ctl.onProgress!(30));
    expect(dom()).toMatchSnapshot('zip-30');
    cleanup();

    const gif = pendingExport();
    const third = setup({ onExportGif: gif.fn as unknown as Props['onExportGif'] });
    await third.user.click(screen.getByRole('button', { name: /^GIF/ }));
    act(() => gif.ctl.onProgress!(80));
    expect(dom()).toMatchSnapshot('gif-80');
    cleanup();

    vi.stubGlobal('VideoEncoder', { isConfigSupported: vi.fn(async () => ({ supported: true })) });
    const webm = pendingExport();
    const fourth = setup({ onExportWebmAlpha: webm.fn as unknown as Props['onExportWebmAlpha'] });
    await fourth.user.click(screen.getByRole('checkbox', { name: 'Sfondo trasparente' }));
    await fourth.user.click(await screen.findByRole('button', { name: /^WebM con alpha \(4s/ }));
    act(() => webm.ctl.onProgress!(55));
    expect(dom()).toMatchSnapshot('webm-55');
    cleanup();

    const ansi = pendingExport();
    const fifth = setup({ onDownloadAnsiScript: ansi.fn as unknown as Props['onDownloadAnsiScript'] });
    await fifth.user.click(screen.getByRole('tab', { name: /ANSI 24-Bit/ }));
    await fifth.user.click(screen.getByRole('button', { name: /Scarica Animazione \.SH/ }));
    act(() => ansi.ctl.onProgress!(10));
    expect(dom()).toMatchSnapshot('ansi-10');
  });

  it('error states: export failure (Error and non-Error), json import failure', async () => {
    const first = setup({
      onExportMp4: vi.fn(async () => {
        throw new Error('encoder exploded');
      }),
    });
    await first.user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));
    await screen.findByText('encoder exploded');
    expect(dom()).toMatchSnapshot('error-instance');
    cleanup();

    const second = setup({
      onExportGif: vi.fn(() => Promise.reject('plain string')),
    });
    await second.user.click(screen.getByRole('button', { name: /^GIF/ }));
    await screen.findByRole('alert');
    expect(dom()).toMatchSnapshot('error-non-error');
    cleanup();

    const third = setup({ onImportJson: vi.fn(() => 'JSON non valido') });
    await third.user.click(screen.getByRole('tab', { name: /Progetto \.glyph \/ JSON/ }));
    await third.user.click(screen.getByPlaceholderText(/Incolla qui/));
    await third.user.paste('{x');
    await third.user.click(screen.getByRole('button', { name: /Applica Progetto/ }));
    expect(dom()).toMatchSnapshot('json-error');
  });
});

describe('ExportModal characterization: side effects', () => {
  let created: { blob: Blob; name: string | null }[];
  beforeEach(() => {
    created = [];
    const urls = new Map<string, Blob>();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (b: Blob) => {
        const u = `blob:test/${urls.size}`;
        urls.set(u, b);
        created.push({ blob: b, name: null });
        return u;
      },
      revokeObjectURL: () => {},
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      created[created.length - 1].name = this.download;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('download buttons of the code tabs name the file after the scene and use the right mime', async () => {
    const { user } = setup({ config: makeConfig({ scene: 'ribbons' }) });
    const seen: [string | null, string][] = [];
    for (const [tab, ] of [[/React \(\.jsx\)/], [/^HTML$/], [/<glyph-embed>/], [/Progetto \.glyph \/ JSON/]] as const) {
      await user.click(screen.getByRole('tab', { name: tab }));
      await user.click(screen.getByRole('button', { name: /Scarica$/ }));
      const last = created[created.length - 1];
      seen.push([last.name, last.blob.type]);
      expect(last.blob.size).toBeGreaterThan(10);
    }
    expect(seen).toEqual([
      ['GlyphArt_ribbons.jsx', 'text/javascript;charset=utf-8'],
      ['glyphart_ribbons.html', 'text/html;charset=utf-8'],
      ['glyphart_embed_ribbons.html', 'text/html;charset=utf-8'],
      ['glyphart_preset_ribbons.json', 'application/json;charset=utf-8'],
    ]);
  });

  it('copy writes the active code to the clipboard; share link writes the #preset url and updates the hash', async () => {
    const writeText = vi.fn(async () => {});
    const { user } = setup();
    // user-event installs its own clipboard stub in setup(): override it afterwards.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('tab', { name: /Progetto \.glyph \/ JSON/ }));
    await user.click(screen.getByRole('button', { name: 'Copia' }));
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining('"scene"'));
    await user.click(screen.getByRole('button', { name: /Copia Link/ }));
    expect(writeText).toHaveBeenLastCalledWith(expect.stringMatching(/#preset=.+/));
    expect(window.location.hash).toMatch(/^#preset=/);
  });

  it('share link failure surfaces the translated error', async () => {
    const { user } = setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => { throw new Error('denied'); }) },
      configurable: true,
    });
    await user.click(screen.getByRole('button', { name: /Copia Link/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('loading a .glyph file: success closes, failure shows the message', async () => {
    const onLoadGlyphFile = vi.fn<NonNullable<Props['onLoadGlyphFile']>>().mockResolvedValueOnce('File corrotto').mockResolvedValueOnce(null);
    const { props, user } = setup({ onLoadGlyphFile });
    await user.click(screen.getByRole('tab', { name: /Progetto \.glyph \/ JSON/ }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['{}'], 'a.glyph'));
    expect(await screen.findByText('File corrotto')).toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
    await user.upload(input, new File(['{}'], 'b.glyph'));
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
  });

  it('embed trigger checkboxes forward the toggled flag to onUpdateConfig', async () => {
    const { props, user } = setup({ config: makeConfig({ embedAutoPause: false, embedScrollReactive: true, embedHoverBoost: false }) });
    await user.click(screen.getByRole('tab', { name: /<glyph-embed>/ }));
    await user.click(screen.getByRole('checkbox', { name: /Auto-Pause/ }));
    await user.click(screen.getByRole('checkbox', { name: /Scroll Reactive/ }));
    await user.click(screen.getByRole('checkbox', { name: /Hover Boost/ }));
    expect(vi.mocked(props.onUpdateConfig!).mock.calls).toEqual([
      [{ embedAutoPause: true }],
      [{ embedScrollReactive: false }],
      [{ embedHoverBoost: true }],
    ]);
  });

  it('export flows: argument matrix for every kind, fps capping and opaque/transparent shapes', async () => {
    const { props, user } = setup();
    const [dur, fps] = screen.getAllByRole('combobox');
    await user.selectOptions(dur, '12');
    await user.selectOptions(fps, '60');
    await user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));
    await user.click(screen.getByRole('button', { name: /^GIF/ }));
    await user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    const shape = (fn: unknown) =>
      vi.mocked(fn as (...a: unknown[]) => unknown).mock.calls.map((c) => c.map((a) => (typeof a === 'function' ? 'fn' : a instanceof AbortSignal ? 'signal' : a)));
    expect(shape(props.onExportMp4)).toEqual([[12, 60, 'fn', 'signal']]);
    expect(shape(props.onExportGif)).toEqual([[12, 24, 'fn', 'signal']]);
    expect(shape(props.onExportPngZip)).toEqual([[12, 30, 'fn', 'signal']]);
  });

  it('announces start/done/cancel through the polite live region', async () => {
    const { user } = setup();
    const live = () => document.querySelector('[role="status"]')!.textContent;
    expect(live()).toBe('');
    await user.click(screen.getByRole('button', { name: /^GIF/ }));
    await waitFor(() => expect(live()).toMatch(/GIF/));
    const text = live();
    expect(text).toMatchSnapshot('done');
    const p = pendingExport();
    cleanup();
    const again = setup({ onExportMp4: p.fn as unknown as Props['onExportMp4'] });
    await again.user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));
    expect(document.querySelector('[role="status"]')!.textContent).toMatchSnapshot('started');
    await again.user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(document.querySelector('[role="status"]')!.textContent).toMatch(/MP4/));
    expect(document.querySelector('[role="status"]')!.textContent).toMatchSnapshot('cancelled');
  });
});
