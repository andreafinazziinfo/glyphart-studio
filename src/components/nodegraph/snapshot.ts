import type { Edge } from '@xyflow/react';
import { FULL_PIPELINE_EDGES, INITIAL_NODES, makeSignalEdge } from './pipeline';
import { MAX_LFO_NODES, isLfoNodeId, sanitizeLfoParams } from './lfo';
import type { NodeGraphSnapshot, StudioFlowNode, StudioNodeId } from './types';

export const VALID_STUDIO_NODE_IDS = new Set<StudioNodeId>([
  'source',
  'geometry',
  'audio',
  'vfx',
  'ascii',
  'output',
]);

export function isStudioNodeId(value: unknown): value is StudioNodeId {
  return typeof value === 'string' && VALID_STUDIO_NODE_IDS.has(value as StudioNodeId);
}

export function serializeNodeGraphSnapshot(
  nodes: StudioFlowNode[],
  edges: Edge[]
): NodeGraphSnapshot {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: {
        x: Math.round(n.position.x * 100) / 100,
        y: Math.round(n.position.y * 100) / 100,
      },
      data: { ...n.data },
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? 'out',
      targetHandle: e.targetHandle ?? 'in',
    })),
  };
}

type Position = { x: number; y: number };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A usable node position: an object with two finite numbers; null otherwise. */
function readPosition(raw: unknown): Position | null {
  if (!raw || typeof raw !== 'object') return null;
  const pos = raw as Record<string, unknown>;
  return isFiniteNumber(pos.x) && isFiniteNumber(pos.y) ? { x: pos.x, y: pos.y } : null;
}

function readLfoLabel(dataObj: Record<string, unknown>, ordinal: number): string {
  return typeof dataObj.label === 'string' && dataObj.label.trim().length > 0
    ? dataObj.label
    : `LFO Oscillator ${ordinal}`;
}

function buildLfoNode(nodeObj: Record<string, unknown>, id: string, position: Position, ordinal: number): StudioFlowNode {
  const dataObj =
    nodeObj.data && typeof nodeObj.data === 'object' ? (nodeObj.data as Record<string, unknown>) : {};
  return {
    id,
    type: 'lfoNode',
    position: { x: position.x, y: position.y },
    deletable: true,
    data: {
      label: readLfoLabel(dataObj, ordinal),
      lfo: sanitizeLfoParams(dataObj.lfo),
    },
  };
}

interface RestoredNodes {
  /** Saved position of every node with a valid id and position (studio and LFO nodes alike). */
  positionById: Map<string, Position>;
  lfoNodes: StudioFlowNode[];
  lfoIds: Set<string>;
}

/** Reads the untrusted node list: positions of known ids and at most MAX_LFO_NODES valid LFO nodes. */
function collectRestoredNodes(rawNodes: unknown[]): RestoredNodes {
  const restored: RestoredNodes = { positionById: new Map(), lfoNodes: [], lfoIds: new Set() };
  for (const rawNode of rawNodes) {
    if (!rawNode || typeof rawNode !== 'object') continue;
    const nodeObj = rawNode as Record<string, unknown>;
    if (typeof nodeObj.id !== 'string') continue;
    const position = readPosition(nodeObj.position);
    if (!position) continue;
    restored.positionById.set(nodeObj.id, position);

    const canRestoreLfo =
      nodeObj.type === 'lfoNode' &&
      isLfoNodeId(nodeObj.id) &&
      restored.lfoNodes.length < MAX_LFO_NODES &&
      !restored.lfoIds.has(nodeObj.id);
    if (canRestoreLfo) {
      restored.lfoIds.add(nodeObj.id);
      restored.lfoNodes.push(buildLfoNode(nodeObj, nodeObj.id, position, restored.lfoNodes.length + 1));
    }
  }
  return restored;
}

/** The six fixed studio nodes (saved positions applied) followed by the restored LFO nodes. */
function buildNodes(restored: RestoredNodes): StudioFlowNode[] {
  return [
    ...INITIAL_NODES.map((base) => {
      const restoredPos = restored.positionById.get(base.id);
      return {
        ...base,
        position: restoredPos ? { ...restoredPos } : { ...base.position },
        data: { ...base.data },
      };
    }),
    ...restored.lfoNodes,
  ];
}

function defaultTargetHandle(source: string): string {
  return source === 'audio' || isLfoNodeId(source) ? 'audio-in' : 'in';
}

function edgeVariant(source: string, targetHandle: string): 'sky' | 'purple' | 'emerald' {
  if (isLfoNodeId(source)) return 'emerald';
  return source === 'audio' || targetHandle === 'audio-in' ? 'purple' : 'sky';
}

function nonEmptyString(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/** Validates one untrusted edge; null when it must be dropped (bad shape, unknown node, self loop). */
function sanitizeEdge(
  rawEdge: unknown,
  index: number,
  isValidNodeRef: (value: unknown) => value is string,
  seenIds: Set<string>
): Edge | null {
  if (!rawEdge || typeof rawEdge !== 'object') return null;
  const edgeObj = rawEdge as Record<string, unknown>;
  const { source, target } = edgeObj;
  if (!isValidNodeRef(source) || !isValidNodeRef(target)) return null;
  if (source === target) return null;

  const sourceHandle = nonEmptyString(edgeObj.sourceHandle) ?? 'out';
  const targetHandle = nonEmptyString(edgeObj.targetHandle) ?? defaultTargetHandle(source);
  const rawId = nonEmptyString(edgeObj.id) ?? `e-${source}-${target}-${targetHandle}-${index}`;
  const id = seenIds.has(rawId) ? `${rawId}-${index}` : rawId;
  seenIds.add(id);

  return makeSignalEdge(id, source, target, edgeVariant(source, targetHandle), targetHandle, sourceHandle);
}

function sanitizeEdges(rawEdges: unknown[], lfoIds: Set<string>): Edge[] {
  const isValidNodeRef = (value: unknown): value is string =>
    isStudioNodeId(value) || (typeof value === 'string' && lfoIds.has(value));
  const edges: Edge[] = [];
  const seenIds = new Set<string>();
  rawEdges.forEach((rawEdge, i) => {
    const edge = sanitizeEdge(rawEdge, i, isValidNodeRef, seenIds);
    if (edge) edges.push(edge);
  });
  return edges;
}

/**
 * Turns an untrusted snapshot (project file, autosave, MCP) into a safe graph: the six studio nodes
 * always exist, LFO nodes are capped and validated, edges only connect known nodes. Null when the
 * snapshot has neither a node list nor an edge list.
 */
export function sanitizeNodeGraphSnapshot(
  snapshot: NodeGraphSnapshot | null | undefined
): { nodes: StudioFlowNode[]; edges: Edge[] } | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const hasNodes = Array.isArray(snapshot.nodes);
  const hasEdges = Array.isArray(snapshot.edges);
  if (!hasNodes && !hasEdges) return null;

  const restored = collectRestoredNodes(hasNodes ? snapshot.nodes : []);
  const nodes = buildNodes(restored);
  const edges = hasEdges ? sanitizeEdges(snapshot.edges, restored.lfoIds) : FULL_PIPELINE_EDGES.map((e) => ({ ...e }));
  return { nodes, edges };
}
