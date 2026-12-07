// Generates e2e/fixtures/tiny-pyramid-draco.glb: the same pyramid as tiny-pyramid.glb, but with the
// geometry compressed through KHR_draco_mesh_compression (so loading it exercises the Draco decoder
// bundled by the app). The output is committed; this script documents its provenance.
// draco3d is NOT a project dependency. Run once from any scratch dir:
//   npm i draco3d && DRACO3D=$PWD/node_modules/draco3d/draco3d.js node <repo>/e2e/fixtures/make-draco-glb.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const draco3d = require(process.env.DRACO3D ?? 'draco3d');
const encoderModule = await draco3d.createEncoderModule({});

const positions = new Float32Array([
  -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5, 0, 1, 0,
]);
const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 4, 1, 2, 4, 3]);

const builder = new encoderModule.MeshBuilder();
const mesh = new encoderModule.Mesh();
const positionId = builder.AddFloatAttributeToMesh(mesh, encoderModule.POSITION, 5, 3, positions);
builder.AddFacesToMesh(mesh, 4, indices);
const encoder = new encoderModule.Encoder();
encoder.SetSpeedOptions(5, 5);
encoder.SetAttributeQuantization(encoderModule.POSITION, 14);
encoder.SetEncodingMethod(encoderModule.MESH_EDGEBREAKER_ENCODING);
const out = new encoderModule.DracoInt8Array();
const len = encoder.EncodeMeshToDracoBuffer(mesh, out);
if (len <= 0) throw new Error('Draco encoding failed');
const bin = Buffer.alloc(len);
for (let i = 0; i < len; i++) bin[i] = out.GetValue(i) & 0xff;

const json = {
  asset: { version: '2.0', generator: 'glyphart-e2e make-draco-glb.mjs' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'TinyPyramidDraco' }],
  meshes: [
    {
      primitives: [
        {
          attributes: { POSITION: 0 },
          indices: 1,
          material: 0,
          extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: positionId } } },
        },
      ],
    },
  ],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.6 } }],
  accessors: [
    { componentType: 5126, count: 5, type: 'VEC3', min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] },
    { componentType: 5125, count: 12, type: 'SCALAR' },
  ],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
  buffers: [{ byteLength: bin.length }],
  extensionsUsed: ['KHR_draco_mesh_compression'],
  extensionsRequired: ['KHR_draco_mesh_compression'],
};
const pad = (buf, byte) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, byte)]);
const jsonChunk = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
const binChunk = pad(bin, 0);
const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
const header = Buffer.alloc(12);
header.write('glTF', 0, 'latin1');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const chunkHead = (n, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(n, 0);
  b.write(type, 4, 'latin1');
  return b;
};
const glb = Buffer.concat([header, chunkHead(jsonChunk.length, 'JSON'), jsonChunk, chunkHead(binChunk.length, 'BIN\0'), binChunk]);
writeFileSync(path.join(import.meta.dirname, 'tiny-pyramid-draco.glb'), glb);
console.log(`wrote tiny-pyramid-draco.glb (${glb.length} bytes)`);
