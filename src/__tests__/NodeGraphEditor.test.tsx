// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { NodeGraphEditor, type NodeGraphSnapshot } from '../components/NodeGraphEditor';
import { makeConfig } from './helpers/fixtures';

type Node = { id: string; type?: string; position: { x: number; y: number }; data: Record<string, unknown> };
type Edge = { id: string; source: string; target: string; sourceHandle: string; targetHandle: string };

/**
 * sanitizeNodeGraphSnapshot / serializeNodeGraphSnapshot are module-private, so they are exercised
 * through the public component contract: `initialSnapshot` in, `getSnapshotRef()` out.
 */
async function roundTrip(initial: unknown) {
  const getRef: React.MutableRefObject<(() => NodeGraphSnapshot) | null> = { current: null };
  const onChange = vi.fn();
  render(
    <div style={{ width: 800, height: 600 }}>
      <NodeGraphEditor
        config={makeConfig()}
        onChange={onChange}
        initialSnapshot={initial as NodeGraphSnapshot}
        getSnapshotRef={getRef}
      />
    </div>
  );
  await waitFor(() => expect(getRef.current).not.toBeNull());
  const snap = getRef.current!();
  return { nodes: snap.nodes as Node[], edges: snap.edges as Edge[], onChange };
}

const STUDIO_IDS = ['source', 'geometry', 'audio', 'vfx', 'ascii', 'output'];

describe('NodeGraphEditor snapshot sanitising', () => {
  it('no snapshot: the six fixed pipeline nodes and a connected pipeline', async () => {
    const { nodes, edges } = await roundTrip(null);
    expect(nodes.map((n) => n.id).sort()).toEqual([...STUDIO_IDS].sort());
    expect(edges.length).toBeGreaterThan(0);
    for (const e of edges) {
      expect(STUDIO_IDS).toContain(e.source);
      expect(STUDIO_IDS).toContain(e.target);
    }
  });

  it('restores LFO nodes with clamped, validated parameters', async () => {
    const { nodes } = await roundTrip({
      nodes: [
        {
          id: 'lfo-1',
          type: 'lfoNode',
          position: { x: 10, y: 20 },
          data: { label: 'Wobble', lfo: { waveform: 'saw', freq: 99, amp: -5, target: 'bloom', enabled: false } },
        },
      ],
      edges: [],
    });
    const lfo = nodes.find((n) => n.id === 'lfo-1');
    expect(lfo).toBeDefined();
    expect(lfo!.position).toEqual({ x: 10, y: 20 });
    expect(lfo!.data.label).toBe('Wobble');
    expect(lfo!.data.lfo).toEqual({ waveform: 'saw', freq: 4, amp: 0, target: 'bloom', enabled: false });
  });

  it('falls back to defaults for unknown waveform/target and non-numeric values', async () => {
    const { nodes } = await roundTrip({
      nodes: [
        {
          id: 'lfo-2',
          type: 'lfoNode',
          position: { x: 0, y: 0 },
          data: { lfo: { waveform: 'evil', freq: 'fast', amp: NaN, target: '__proto__' } },
        },
      ],
      edges: [],
    });
    const lfo = nodes.find((n) => n.id === 'lfo-2')!.data.lfo as Record<string, unknown>;
    expect(['sine', 'triangle', 'saw', 'square']).toContain(lfo.waveform);
    expect(lfo.freq).toBeGreaterThanOrEqual(0.1);
    expect(lfo.freq).toBeLessThanOrEqual(4);
    expect(lfo.amp).toBeGreaterThanOrEqual(0);
    expect(lfo.amp).toBeLessThanOrEqual(1);
    expect(lfo.enabled).toBe(true);
    expect(nodes.find((n) => n.id === 'lfo-2')!.data.label).toMatch(/LFO Oscillator/);
  });

  it('drops garbage: unknown node ids, bad positions, non-object entries, non-lfo ids typed as lfo', async () => {
    const { nodes } = await roundTrip({
      nodes: [
        null,
        'str',
        { id: 42, position: { x: 1, y: 1 } },
        { id: 'hacker', type: 'lfoNode', position: { x: 1, y: 1 }, data: {} },
        { id: 'lfo-3', type: 'lfoNode', position: { x: 'a', y: 1 }, data: {} },
        { id: 'lfo-4', type: 'lfoNode', position: { x: Infinity, y: 1 }, data: {} },
        { id: 'geometry', position: { x: 300, y: 40 } },
      ],
      edges: [],
    });
    const ids = nodes.map((n) => n.id);
    expect(ids).not.toContain('hacker');
    expect(ids).not.toContain('lfo-3');
    expect(ids).not.toContain('lfo-4');
    expect(ids.filter((i) => STUDIO_IDS.includes(i))).toHaveLength(6);
    expect(nodes.find((n) => n.id === 'geometry')!.position).toEqual({ x: 300, y: 40 });
  });

  it('edges: removes unknown refs and self loops, defaults handles, de-duplicates ids', async () => {
    const { edges } = await roundTrip({
      nodes: [{ id: 'lfo-1', type: 'lfoNode', position: { x: 0, y: 0 }, data: {} }],
      edges: [
        { id: 'dup', source: 'source', target: 'geometry' },
        { id: 'dup', source: 'geometry', target: 'vfx' },
        { source: 'lfo-1', target: 'vfx' },
        { source: 'audio', target: 'ascii' },
        { source: 'source', target: 'source' },
        { source: 'nope', target: 'vfx' },
        { source: 'lfo-99', target: 'vfx' },
        null,
        7,
      ],
    });
    const pairs = edges.map((e) => `${e.source}>${e.target}`);
    expect(pairs).toEqual(['source>geometry', 'geometry>vfx', 'lfo-1>vfx', 'audio>ascii']);
    expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);
    expect(edges[0].targetHandle).toBe('in');
    expect(edges[2].targetHandle).toBe('audio-in'); // LFO outputs feed modulation inputs
    expect(edges[3].targetHandle).toBe('audio-in'); // audio source likewise
    expect(edges.every((e) => e.sourceHandle === 'out')).toBe(true);
  });

  it('edges missing entirely restore the default full pipeline', async () => {
    const { edges } = await roundTrip({ nodes: [] });
    const full = await roundTrip(null);
    expect(edges.map((e) => `${e.source}>${e.target}`).sort()).toEqual(
      full.edges.map((e) => `${e.source}>${e.target}`).sort()
    );
  });

  it('an explicit empty edge list is respected (user disconnected everything)', async () => {
    const { edges } = await roundTrip({ nodes: [], edges: [] });
    expect(edges).toEqual([]);
  });

  it('invalid snapshot shapes are ignored', async () => {
    const { nodes } = await roundTrip({ nodes: 'x', edges: 3 });
    expect(nodes.map((n) => n.id).sort()).toEqual([...STUDIO_IDS].sort());
  });

  it('snapshot -> restore -> snapshot is idempotent', async () => {
    const first = await roundTrip({
      nodes: [
        { id: 'lfo-1', type: 'lfoNode', position: { x: 12.345, y: 6 }, data: { label: 'A', lfo: { waveform: 'square', freq: 2, amp: 0.5, target: 'glitch', enabled: true } } },
      ],
      edges: [{ id: 'x', source: 'lfo-1', target: 'vfx' }],
    });
    document.body.innerHTML = '';
    const second = await roundTrip({ nodes: first.nodes, edges: first.edges });
    expect(second.nodes).toEqual(first.nodes);
    expect(second.edges).toEqual(first.edges);
  });
});
