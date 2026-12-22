// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { RightInspector } from '../components/RightInspector';
import type { CompositorLayer, InspectorTab, StudioConfig } from '../types/studio';
/** The tabs pinned before Piano v10 F4; the "Project" tab exists only with a `projectPanel` (tested in multi_scene_app). */
type CharacterizedTab = Exclude<InspectorTab, 'project'>;
import { makeConfig } from './helpers/fixtures';
import { serializeDom } from './helpers/domSnapshot';

/**
 * Characterization of RightInspector (Piano v9 M5, TD-042), recorded BEFORE the complexity split.
 * For every tab x config variant: the DOM snapshot, then every interactive element is poked in a fresh render and
 * the resulting callback payloads (plus a hash of the resulting DOM) are recorded. Never update in the refactor.
 */
type Props = React.ComponentProps<typeof RightInspector>;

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

interface Variant {
  config: Partial<StudioConfig>;
  /** Click the expand chevron of layer N (0-based) before observing. */
  expandLayer?: number;
  props?: Partial<Props>;
  /** Tabs where this variant is observed (default: all). */
  tabs?: CharacterizedTab[];
}

const VARIANTS: Record<string, Variant> = {
  default: { config: {} },
  seamlessLoop: { config: { seamlessLoop: true, interactive: false }, tabs: ['scene'] },
  halftone: { config: { renderStyle: 'halftone', rampId: 'braille', fontId: 'retro' }, tabs: ['ascii'] },
  brailleDots: {
    config: { renderStyle: 'braille_dots', mirrorX: true, mirrorY: true, dithering: true, edgeDetection: true, invert: true },
    tabs: ['ascii'],
  },
  customRampFont: {
    config: { rampId: 'custom', customRamp: ' .:-=+*#', customFontName: 'MyFont', kineticText: 'HELLO' } as Partial<StudioConfig>,
    props: { onUploadCustomFont: vi.fn(), onClearCustomFont: vi.fn() },
    tabs: ['ascii'],
  },
  uploadFontNoName: {
    config: {},
    props: { onUploadCustomFont: vi.fn(), onClearCustomFont: vi.fn() },
    tabs: ['ascii'],
  },
  sourceColor: { config: { colorMode: 'source', paletteId: 'custom' } as Partial<StudioConfig>, tabs: ['color'] },
  fxOn: {
    config: { audioReactive: true, bloom: 1.2, glitch: 0.5, rgbSplit: 0.4, scanlines: 0.3, vignette: 0.6, trails: 0.4, glow: 1, particles: 1 },
    props: { onOpenGlslLab: vi.fn() },
    tabs: ['fx'],
  },
  shaderEnabled: {
    config: { customShader: { enabled: true, code: 'void main(){}', uniforms: {} } } as unknown as Partial<StudioConfig>,
    props: { onOpenGlslLab: vi.fn() },
    tabs: ['scene', 'fx'],
  },
  humanoid: { config: { scene: 'humanoid_3d', builtInSculpture: 'cyber_eye' }, tabs: ['scene', 'ascii'] },
  kinetic: { config: { scene: 'kinetic_text', kineticText: 'Hi' }, tabs: ['scene', 'ascii'] },
  legacyOverlayOn: {
    config: { overlay: { enabled: true, scene: 'curl_aurora', opacity: 0.4, blendMode: 'screen', scale: 2, speed: 3 } },
    tabs: ['scene'],
  },
  layers: {
    config: {
      layers: [
        layer('a', { scene: 'curl_aurora', blendMode: 'screen', opacity: 0.35 }),
        layer('b', { enabled: false, scene: 'model_3d' }),
        layer('c', { solo: true, scene: 'topo_waves', blendMode: 'difference' }),
      ],
    },
    tabs: ['scene'],
  },
  layersExpanded0: {
    config: { layers: [layer('a', { scene: 'curl_aurora' }), layer('b'), layer('c', { solo: true })] },
    expandLayer: 0,
    tabs: ['scene'],
  },
  layersExpanded2: {
    config: { layers: [layer('a'), layer('b', { enabled: false }), layer('c', { solo: true, blendMode: 'mask' })] },
    expandLayer: 2,
    tabs: ['scene'],
  },
  layersFull: { config: { layers: Array.from({ length: 5 }, (_, i) => layer(`l${i}`)) }, tabs: ['scene'] },
};

const TABS: Record<CharacterizedTab, string> = { scene: 'Scena', ascii: 'Stile', color: 'Colori', fx: 'VFX' };

function mkProps(v: Variant): Props {
  return {
    config: makeConfig(v.config),
    onChange: vi.fn(),
    onReset: vi.fn(),
    ...(v.props ?? {}),
  };
}

function open(v: Variant, tab: CharacterizedTab) {
  const props = mkProps(v);
  const utils = render(<RightInspector {...props} />);
  fireEvent.click(utils.getByRole('tab', { name: TABS[tab] }));
  if (v.expandLayer !== undefined) {
    const chevrons = utils.container.querySelectorAll('button[aria-label="Espandi"], button[aria-label="Comprimi"]');
    if (chevrons[v.expandLayer]) fireEvent.click(chevrons[v.expandLayer]);
  }
  return { props, ...utils };
}

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
};

type Control = HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const controls = (root: ParentNode): Control[] => Array.from(root.querySelectorAll<Control>('button, input, select, textarea'));
const describeControl = (el: Control, i: number) =>
  `${i}:${el.tagName.toLowerCase()}${el instanceof HTMLInputElement ? `[${el.type}]` : ''}:${
    el.getAttribute('aria-label') ?? el.getAttribute('title') ?? (el.textContent ?? '').trim().slice(0, 30)
  }`;

function poke(el: Control): string {
  if (el.disabled) return 'disabled';
  if (el instanceof HTMLInputElement) {
    switch (el.type) {
      case 'file':
        return 'skipped-file';
      case 'range':
      case 'number': {
        const min = Number(el.min || 0);
        const max = Number(el.max || 100);
        const step = Number(el.step || 1);
        let next = (min + max) / 2;
        if (next === Number(el.value)) next += step;
        fireEvent.change(el, { target: { value: String(next) } });
        return `change:${next}`;
      }
      case 'checkbox':
      case 'radio':
        fireEvent.click(el);
        return 'click';
      case 'color':
        fireEvent.change(el, { target: { value: '#123456' } });
        return 'change:#123456';
      default:
        fireEvent.change(el, { target: { value: 'abc' } });
        return 'change:abc';
    }
  }
  if (el instanceof HTMLSelectElement) {
    const last = el.options[el.options.length - 1]?.value ?? '';
    fireEvent.change(el, { target: { value: last } });
    return `select:${last}`;
  }
  if (el instanceof HTMLTextAreaElement) {
    fireEvent.change(el, { target: { value: 'abc' } });
    return 'change:abc';
  }
  fireEvent.click(el);
  return 'click';
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('RightInspector (characterization)', () => {
  it.each(Object.keys(VARIANTS))('variant %s: DOM and wiring of every tab', (name) => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const v = VARIANTS[name];
    const out: Record<string, unknown> = {};
    for (const tab of v.tabs ?? (Object.keys(TABS) as CharacterizedTab[])) {
      const base = open(v, tab);
      const dom = serializeDom(base.container);
      const baseHash = hash(dom);
      const els = controls(base.container);
      const labels = els.map(describeControl);
      base.unmount();
      cleanup();
      const pokes: Record<string, unknown> = {};
      for (let i = 0; i < labels.length; i++) {
        const o = open(v, tab);
        const el = controls(o.container)[i];
        const action = poke(el);
        const calls: Record<string, unknown> = {};
        for (const [k, fn] of Object.entries(o.props)) {
          if (vi.isMockFunction(fn) && fn.mock.calls.length > 0) calls[k] = fn.mock.calls;
        }
        const after = hash(serializeDom(o.container));
        pokes[labels[i]] = JSON.stringify({
          action,
          calls,
          ...(after === baseHash ? {} : { domAfter: after }),
        }, (_k, val) => (val && typeof val === 'object' && ('nativeEvent' in val || val instanceof Event) ? '<event>' : val));
        o.unmount();
        cleanup();
      }
      out[tab] = { dom: name === 'default' ? dom : { hash: baseHash, lines: dom.split('\n').length }, pokes };
    }
    expect(out).toMatchSnapshot();
  });

  it('covers every tab of the RightInspector tablist', () => {
    const { getAllByRole } = open(VARIANTS.default, 'ascii');
    expect(getAllByRole('tab').map((t) => t.textContent)).toEqual(['Scena', 'Stile', 'Colori', 'VFX']);
  });
});
