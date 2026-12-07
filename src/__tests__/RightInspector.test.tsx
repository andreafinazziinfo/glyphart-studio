// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RightInspector } from '../components/RightInspector';
import { DEFAULT_CONFIG, PALETTE_PRESETS, RENDER_STYLES } from '../data/presets';
import type { CompositorLayer } from '../types/studio';
import { makeConfig } from './helpers/fixtures';

type Props = React.ComponentProps<typeof RightInspector>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    config: makeConfig(),
    onChange: vi.fn(),
    onReset: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<RightInspector {...props} />);
  return { props, user, ...utils };
}

const layer = (id: string, patch: Partial<CompositorLayer> = {}): CompositorLayer => ({
  id,
  name: id,
  enabled: true,
  solo: false,
  scene: 'ribbons',
  opacity: 0.5,
  blendMode: 'add',
  scale: 1,
  speed: 1,
  ...patch,
});

describe('RightInspector', () => {
  it('renders four tabs and switches between them', async () => {
    const { user } = setup();
    for (const name of ['Scena', 'Stile', 'Colori', 'VFX']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: 'Colori' }));
    expect(screen.getByText('Palette Curate')).toBeInTheDocument();
  });

  it('style tab: every render style is selectable and reports the id', async () => {
    const { props, user } = setup();
    for (const style of RENDER_STYLES) {
      await user.click(screen.getByText(style.name));
      expect(props.onChange).toHaveBeenLastCalledWith({ renderStyle: style.id });
    }
  });

  it('colors tab: picking a palette sets paletteId, colors and palette mode atomically', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Colori' }));
    const p = PALETTE_PRESETS[1];
    await user.click(screen.getByText(p.name));
    expect(props.onChange).toHaveBeenCalledWith({
      paletteId: p.id,
      colors: [...p.colors],
      colorMode: 'palette',
    });
  });

  it('scene tab: slider change emits only the touched field; double click on label resets it', async () => {
    const { props, user } = setup({ config: makeConfig({ speed: 1.5 }) });
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    const speedLabel = screen.getByText('Velocità Animazione');
    const slider = speedLabel.closest('.group')!.querySelector('input[type="range"]') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '2' } });
    expect(props.onChange).toHaveBeenCalledWith({ speed: 2 });

    await user.dblClick(speedLabel);
    expect(props.onChange).toHaveBeenLastCalledWith({ speed: DEFAULT_CONFIG.speed });
  });

  it('scene tab: seamless loop toggle reveals loop duration', async () => {
    const { props, user, rerender } = setup();
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    expect(screen.queryByText('Durata Ciclo Loop')).toBeNull();
    await user.click(screen.getByText('Seamless Loop Armonico'));
    expect(props.onChange).toHaveBeenCalledWith({ seamlessLoop: !DEFAULT_CONFIG.seamlessLoop });
    rerender(<RightInspector {...props} config={makeConfig({ seamlessLoop: true })} />);
    expect(screen.getByText('Durata Ciclo Loop')).toBeInTheDocument();
  });

  it('compositor: adding a layer commits a new layer and syncs the legacy overlay', async () => {
    const { props, user } = setup({ config: makeConfig({ layers: [] }) });
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    await user.click(screen.getByRole('button', { name: /Aggiungi Layer/ }));
    const patch = (props.onChange as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0];
    expect(patch.layers).toHaveLength(1);
    expect(patch.layers[0]).toMatchObject({ enabled: true, solo: false, opacity: 0.65, blendMode: 'screen' });
    expect(patch.overlay).toMatchObject({ enabled: true, scene: patch.layers[0].scene });
  });

  it('compositor: limit of 5 layers disables the add button', async () => {
    const layers = ['a', 'b', 'c', 'd', 'e'].map((id) => layer(id));
    const { user } = setup({ config: makeConfig({ layers }) });
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    expect(screen.getByRole('button', { name: /Limite raggiunto/ })).toBeDisabled();
  });

  it('compositor: delete / move / solo operate on the right layer and keep the overlay in sync', async () => {
    const layers = [layer('a', { scene: 'ribbons' }), layer('b', { scene: 'topo_waves' })];
    const { props, user } = setup({ config: makeConfig({ layers }) });
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    const last = () => (props.onChange as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0];

    await user.click(screen.getAllByTitle('Elimina layer')[0]);
    expect(last().layers.map((l: CompositorLayer) => l.id)).toEqual(['b']);
    expect(last().overlay.scene).toBe('topo_waves');

    await user.click(screen.getAllByTitle('Sposta giù')[0]);
    expect(last().layers.map((l: CompositorLayer) => l.id)).toEqual(['b', 'a']);

    await user.click(screen.getAllByTitle('Solo questo layer')[1]);
    const solo = last();
    expect(solo.layers.find((l: CompositorLayer) => l.id === 'b').solo).toBe(true);
    expect(solo.layers.find((l: CompositorLayer) => l.id === 'a').solo).toBe(false);
    expect(solo.overlay.scene).toBe('topo_waves');
  });

  it('compositor: disabling every layer disables the legacy overlay', async () => {
    const { props, user } = setup({ config: makeConfig({ layers: [layer('a')] }) });
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    await user.click(screen.getByTitle('Nascondi layer'));
    const patch = (props.onChange as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0];
    expect(patch.layers[0].enabled).toBe(false);
    expect(patch.overlay.enabled).toBe(false);
  });

  it('opens the GLSL lab when a handler is provided', async () => {
    const onOpenGlslLab = vi.fn();
    const { user } = setup({ onOpenGlslLab });
    await user.click(screen.getByRole('button', { name: 'Scena' }));
    await user.click(screen.getByRole('button', { name: /GLSL/ }));
    expect(onOpenGlslLab).toHaveBeenCalled();
  });
});
