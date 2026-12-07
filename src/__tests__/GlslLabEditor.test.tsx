// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GlslLabEditor } from '../components/GlslLabEditor';

const SHADER = [
  '#define SPEED 1.5 // @slider 0.2 4.0',
  '#define COUNT 8 // @slider 1 20',
  '#define BIG 100.0 // @slider 0.0 500.0',
  '#define BAD 1.0 // @slider 3.0 3.0',
  '#define lower 1.0 // @slider 0.0 1.0',
  'void mainImage(out vec4 fragColor, in vec2 fragCoord) {',
  '  fragColor = vec4(vec3(SPEED), 1.0);',
  '}',
].join('\n');

type Props = React.ComponentProps<typeof GlslLabEditor>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    code: SHADER,
    enabled: true,
    compileError: null,
    onChangeCode: vi.fn(),
    onToggleEnabled: vi.fn(),
    onCompileNow: vi.fn(),
    onBackToStudio: vi.fn(),
    ...over,
  };
  const utils = render(<GlslLabEditor {...props} />);
  return { props, ...utils };
}

const slider = (name: string) => screen.getByLabelText(`${name} shader parameter`) as HTMLInputElement;

describe('GlslLabEditor slider parsing (// @slider directives)', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('creates one slider per valid @slider #define, skipping equal bounds and lowercase names', () => {
    setup();
    expect(screen.getAllByLabelText(/shader parameter$/)).toHaveLength(3);
    expect(screen.queryByLabelText('BAD shader parameter')).toBeNull();
    expect(screen.queryByLabelText('lower shader parameter')).toBeNull();
  });

  it('derives min/max/value and a step from the span; integer directives get integer steps', () => {
    setup();
    expect(slider('SPEED')).toMatchObject({ min: '0.2', max: '4', value: '1.5', step: '0.01' });
    expect(slider('COUNT')).toMatchObject({ min: '1', max: '20', value: '8', step: '1' });
    expect(slider('BIG')).toMatchObject({ min: '0', max: '500', step: '1' });
  });

  it('reversed bounds are normalised and the initial value is clamped', () => {
    setup({ code: '#define A 9.0 // @slider 2.0 1.0\nvoid mainImage(out vec4 f, in vec2 c){f=vec4(1.0);}' });
    expect(slider('A')).toMatchObject({ min: '1', max: '2', value: '2' });
  });

  it('without onUniformChange, moving a slider rewrites the #define in the source and recompiles', () => {
    const { props } = setup();
    fireEvent.change(slider('SPEED'), { target: { value: '2.5' } });
    expect(props.onChangeCode).toHaveBeenCalledTimes(1);
    const next = (props.onChangeCode as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(next.split('\n')[0]).toBe('#define SPEED 2.5 // @slider 0.2 4.0');
    expect(next.split('\n').slice(1)).toEqual(SHADER.split('\n').slice(1));
  });

  it('integer sliders write integers', () => {
    const { props } = setup();
    fireEvent.change(slider('COUNT'), { target: { value: '12.7' } });
    const next = (props.onChangeCode as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as string;
    expect(next.split('\n')[1]).toMatch(/^#define COUNT 13 \/\/ @slider 1 20$/);
  });

  it('with onUniformChange, slider moves are reported as live uniforms and the source stays untouched', () => {
    const onUniformChange = vi.fn();
    const { props } = setup({ onUniformChange });
    fireEvent.change(slider('SPEED'), { target: { value: '3' } });
    expect(onUniformChange).toHaveBeenLastCalledWith(expect.objectContaining({ SPEED: 3 }));
    expect(props.onChangeCode).not.toHaveBeenCalled();
  });

  it('shows the compile error with a clickable line (clamped to the source length)', () => {
    setup({ compileError: { error: "ERROR: 0:7: 'foo' : undeclared identifier", line: 7 } });
    expect(screen.getByText(/undeclared identifier/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Riga 7' })).toBeInTheDocument();
  });

  it('error line beyond the source is clamped; null line shows no jump button', () => {
    const { rerender, props } = setup({ compileError: { error: 'bad', line: 9999 } });
    expect(screen.getByRole('button', { name: `Riga ${SHADER.split('\n').length}` })).toBeInTheDocument();
    rerender(<GlslLabEditor {...props} compileError={{ error: 'bad', line: null }} />);
    expect(screen.queryByRole('button', { name: /^Riga/ })).toBeNull();
  });

  it('typing in the editor reports the change and auto-compiles after the debounce', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { props } = setup({ code: 'void mainImage(out vec4 f, in vec2 c){f=vec4(1.0);}' });
    const ta = screen.getByLabelText('Editor codice GLSL');
    await user.click(ta);
    await user.keyboard('x');
    expect(props.onChangeCode).toHaveBeenCalled();
    expect(props.onCompileNow).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(props.onCompileNow).toHaveBeenCalledTimes(1);
  });

  it('shows the compiled status when there is no error', () => {
    setup();
    expect(screen.getByText(/Shader compilato/)).toBeInTheDocument();
  });
});
