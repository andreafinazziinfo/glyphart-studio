// Generates e2e/fixtures/tiny-pyramid.glb: a hand-made, spec-valid glTF 2.0 binary (4 triangles, 1 material).
// Run with: node e2e/fixtures/make-glb.mjs   (output is committed; the script documents its provenance)
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const positions = new Float32Array([
  // base (2 tris) + 2 sides: tetrahedron-ish pyramid, units ~ 1
  -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5,
  -0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5,
  -0.5, 0, -0.5, 0, 1, 0, 0.5, 0, -0.5,
  0.5, 0, 0.5, 0, 1, 0, -0.5, 0, 0.5,
]);
const bin = Buffer.from(positions.buffer);
const json = {
  asset: { version: '2.0', generator: 'glyphart-e2e make-glb.mjs' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'TinyPyramid' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.2, 0.8, 1, 1], metallicFactor: 0, roughnessFactor: 0.6 } }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 12, type: 'VEC3', min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] },
  ],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length, target: 34962 }],
  buffers: [{ byteLength: bin.length }],
};
const pad = (buf, byte) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, byte)]);
const jsonChunk = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
const binChunk = pad(bin, 0);
const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
const header = Buffer.alloc(12);
header.write('glTF', 0, 'latin1');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const chunkHead = (len, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(len, 0);
  b.write(type, 4, 'latin1');
  return b;
};
const out = Buffer.concat([
  header,
  chunkHead(jsonChunk.length, 'JSON'),
  jsonChunk,
  chunkHead(binChunk.length, 'BIN\0'),
  binChunk,
]);
writeFileSync(path.join(import.meta.dirname, 'tiny-pyramid.glb'), out);
console.log(`wrote tiny-pyramid.glb (${out.length} bytes)`);
