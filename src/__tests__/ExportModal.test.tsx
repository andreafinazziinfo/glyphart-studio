// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExportModal } from '../components/ExportModal';
import { makeConfig } from './helpers/fixtures';

type Props = React.ComponentProps<typeof ExportModal>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    open: true,
    onClose: vi.fn(),
    config: makeConfig(),
    onImportJson: vi.fn(() => null),
    onDownloadPng: vi.fn(),
    onDownloadSvg: vi.fn(),
    onDownloadTxt: vi.fn(),
    onExportMp4: vi.fn(async () => {}),
    onExportGif: vi.fn(async () => {}),
    onExportPngZip: vi.fn(async () => {}),
    onDownloadAnsiFrame: vi.fn(),
    onDownloadAnsiScript: vi.fn(async () => {}),
    onSaveGlyphProject: vi.fn(),
    recording: false,
    recordSeconds: 0,
    onToggleRecord: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<ExportModal {...props} />);
  return { props, user, ...utils };
}

describe('ExportModal', () => {
  it('renders nothing when closed', () => {
    setup({ open: false });
    expect(screen.queryByText(/Export Center/)).toBeNull();
  });

  it('instant exports call their own handler', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Scarica PNG' }));
    await user.click(screen.getByRole('button', { name: 'Scarica SVG' }));
    await user.click(screen.getByRole('button', { name: 'Scarica .TXT' }));
    expect(props.onDownloadPng).toHaveBeenCalledTimes(1);
    expect(props.onDownloadSvg).toHaveBeenCalledTimes(1);
    expect(props.onDownloadTxt).toHaveBeenCalledTimes(1);
    expect(props.onExportMp4).not.toHaveBeenCalled();
  });

  it('MP4 / GIF / ZIP buttons pass duration + fps + an AbortSignal; GIF fps is capped at 24', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));
    expect(props.onExportMp4).toHaveBeenCalledWith(4, 30, expect.any(Function), expect.any(AbortSignal));

    await user.click(screen.getByRole('button', { name: /^GIF/ }));
    expect(props.onExportGif).toHaveBeenCalledWith(4, 24, expect.any(Function), expect.any(AbortSignal));

    await user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    expect(props.onExportPngZip).toHaveBeenCalledWith(4, 30, expect.any(Function), expect.any(AbortSignal));
  });

  it('duration and fps selectors feed the export call', async () => {
    const { props, user } = setup();
    const [dur, fps] = screen.getAllByRole('combobox');
    await user.selectOptions(dur, '8');
    await user.selectOptions(fps, '60');
    await user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));
    expect(props.onExportMp4).toHaveBeenCalledWith(8, 60, expect.any(Function), expect.any(AbortSignal));
    await user.click(screen.getByRole('button', { name: /^GIF/ }));
    expect(props.onExportGif).toHaveBeenLastCalledWith(8, 24, expect.any(Function), expect.any(AbortSignal));
  });

  it('Sfondo trasparente: PNG/SVG/GIF/ZIP get { transparent: true }, MP4 is disabled with an explanation', async () => {
    vi.stubGlobal('VideoEncoder', undefined);
    const { props, user } = setup();
    const toggle = screen.getByRole('checkbox', { name: 'Sfondo trasparente' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    const mp4 = screen.getByRole('button', { name: /^MP4 H\.264/ });
    expect(mp4).toBeDisabled();
    expect(mp4.getAttribute('title')).toMatch(/non ha un canale alpha/);

    await user.click(screen.getByRole('button', { name: 'Scarica PNG' }));
    expect(props.onDownloadPng).toHaveBeenCalledWith({ transparent: true });
    await user.click(screen.getByRole('button', { name: 'Scarica SVG' }));
    expect(props.onDownloadSvg).toHaveBeenCalledWith({ transparent: true });
    await user.click(screen.getByRole('button', { name: /^GIF .*alpha 1 bit/ }));
    expect(props.onExportGif).toHaveBeenCalledWith(4, 24, expect.any(Function), expect.any(AbortSignal), { transparent: true });
    await user.click(screen.getByRole('button', { name: /PNG Seq/ }));
    expect(props.onExportPngZip).toHaveBeenCalledWith(4, 30, expect.any(Function), expect.any(AbortSignal), { transparent: true });
    expect(props.onExportMp4).not.toHaveBeenCalled();

    // Off again: back to the exact opaque calls.
    await user.click(toggle);
    expect(screen.getByRole('button', { name: /^MP4 H\.264/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Scarica PNG' }));
    expect(props.onDownloadPng).toHaveBeenLastCalledWith();
    vi.unstubAllGlobals();
  });

  it('WebM con alpha: shown only with transparency, enabled when the browser can encode VP9/VP8 alpha', async () => {
    vi.stubGlobal('VideoEncoder', { isConfigSupported: vi.fn(async () => ({ supported: true })) });
    const onExportWebmAlpha = vi.fn(async () => {});
    const { user } = setup({ onExportWebmAlpha });
    expect(screen.queryByRole('button', { name: /WebM con alpha/ })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Sfondo trasparente' }));
    const btn = await screen.findByRole('button', { name: /^WebM con alpha \(4s/ });
    expect(btn).toBeEnabled();
    await user.click(btn);
    expect(onExportWebmAlpha).toHaveBeenCalledWith(4, 30, expect.any(Function), expect.any(AbortSignal));
    vi.unstubAllGlobals();
  });

  it('WebM con alpha is disabled with a visible reason when unsupported', async () => {
    vi.stubGlobal('VideoEncoder', undefined);
    const { user } = setup({ onExportWebmAlpha: vi.fn(async () => {}) });
    await user.click(screen.getByRole('checkbox', { name: 'Sfondo trasparente' }));
    await waitFor(() => expect(screen.getByText(/WebM con alpha non disponibile/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^WebM con alpha/ })).toBeDisabled();
    vi.unstubAllGlobals();
  });

  it('busy state: shows progress, hides export buttons, blocks close, Annulla aborts', async () => {
    let resolveExport!: () => void;
    let captured: { signal: AbortSignal; onProgress: (n: number) => void } | null = null;
    const onExportMp4 = vi.fn(
      (_d: number, _f: number, onProgress: (n: number) => void, signal: AbortSignal) =>
        new Promise<void>((resolve, reject) => {
          captured = { signal, onProgress };
          resolveExport = resolve;
          signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        })
    );
    const { props, user } = setup({ onExportMp4 });
    await user.click(screen.getByRole('button', { name: /^MP4 H\.264/ }));

    expect(screen.getByText(/Rendering MP4/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^GIF/ })).toBeNull();
    for (const sel of screen.getAllByRole('combobox')) expect(sel).toBeDisabled();

    act(() => captured!.onProgress(42));
    expect(screen.getByText(/42%/)).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(props.onClose).not.toHaveBeenCalled(); // Escape ignored while busy

    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(captured!.signal.aborted).toBe(true);
    await waitFor(() => expect(screen.getByRole('button', { name: /^MP4 H\.264/ })).toBeInTheDocument());
    expect(screen.queryByText(/Errore|aborted/)).toBeNull(); // AbortError is not surfaced
    void resolveExport;
  });

  it('shows the error when an export fails and returns to idle', async () => {
    const onExportGif = vi.fn(async () => {
      throw new Error('encoder exploded');
    });
    const { user } = setup({ onExportGif });
    await user.click(screen.getByRole('button', { name: /^GIF/ }));
    expect(await screen.findByText('encoder exploded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^GIF/ })).toBeEnabled();
  });

  it('Escape closes when idle; live recording toggle is wired', async () => {
    const { props, user } = setup({ recording: true, recordSeconds: 7 });
    await user.click(screen.getByRole('button', { name: /Ferma & Scarica \(7s\)/ }));
    expect(props.onToggleRecord).toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('ANSI tab: frame download passes cols/rows/bg; animation export passes duration/fps', async () => {
    const { props, user } = setup({ config: makeConfig({ ansiBg: true }) });
    await user.click(screen.getByRole('button', { name: /ANSI 24-Bit/ }));
    await user.click(screen.getByRole('button', { name: /Scarica Frame \.ANS/ }));
    expect(props.onDownloadAnsiFrame).toHaveBeenCalledWith(100, 40, true);

    await user.click(screen.getByRole('button', { name: /Scarica Animazione \.SH/ }));
    expect(props.onDownloadAnsiScript).toHaveBeenCalledWith(
      3, 15, 100, 40, true, expect.any(Function), expect.any(AbortSignal)
    );
  });

  it('JSON tab: apply imports pasted text, closes on success, keeps the modal and shows the error on failure', async () => {
    const onImportJson = vi.fn<Props['onImportJson']>().mockReturnValueOnce('JSON non valido').mockReturnValueOnce(null);
    const { props, user } = setup({ onImportJson });
    await user.click(screen.getByRole('button', { name: /Progetto \.glyph \/ JSON/ }));
    const apply = screen.getByRole('button', { name: /Applica Progetto/ });
    expect(apply).toBeDisabled();
    const ta = screen.getByPlaceholderText(/Incolla qui/);
    await user.click(ta);
    await user.paste('{"scene":"ribbons"}');
    await user.click(apply);
    expect(onImportJson).toHaveBeenCalledWith('{"scene":"ribbons"}');
    expect(screen.getByText('JSON non valido')).toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();

    await user.click(apply);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('save .glyph button in the header triggers the project save', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: /Salva \.glyph/ }));
    expect(props.onSaveGlyphProject).toHaveBeenCalled();
  });

  it('code tabs generate non-empty React / HTML / embed code for the current scene', async () => {
    const { user } = setup({ config: makeConfig({ scene: 'ribbons' }) });
    for (const tab of [/React \(\.jsx\)/, /^HTML$/, /<glyph-embed>/]) {
      await user.click(screen.getByRole('button', { name: tab }));
      const code = document.querySelector('pre, textarea')?.textContent ?? '';
      expect(code.length).toBeGreaterThan(200);
    }
  });
});
