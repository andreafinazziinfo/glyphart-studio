import * as THREE from 'three';
import type { PrimitiveKind } from '../../types/studio';

// Scene Builder geometry: primitives and extruded 3D text (moved verbatim from ThreeModelRenderer.ts, Piano v10 Q7).

export function createPrimitiveGeometry(kind: Exclude<PrimitiveKind, 'text3d' | 'svg3d'>): THREE.BufferGeometry {
  switch (kind) {
    case 'sphere':
      return new THREE.SphereGeometry(0.32, 32, 24);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.18, 0.42, 12, 24);
    case 'torus':
      return new THREE.TorusGeometry(0.34, 0.1, 18, 48);
    case 'box':
      return new THREE.BoxGeometry(0.48, 0.48, 0.48);
    case 'octahedron':
      return new THREE.OctahedronGeometry(0.36, 0);
    case 'ring':
      return new THREE.TorusGeometry(0.55, 0.032, 14, 64);
  }
}

function pushQuad(
  positions: number[],
  normals: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  dx: number,
  dy: number,
  dz: number,
  nx: number,
  ny: number,
  nz: number
) {
  positions.push(
    ax, ay, az,
    bx, by, bz,
    cx, cy, cz,
    ax, ay, az,
    cx, cy, cz,
    dx, dy, dz
  );
  for (let i = 0; i < 6; i++) {
    normals.push(nx, ny, nz);
  }
}

function buildGeometryFromBuffers(positions: number[], normals: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.computeBoundingSphere();
  return geo;
}

type RasterizedTextResult =
  | { kind: 'no-ctx' }
  | { kind: 'empty' }
  | {
      kind: 'ok';
      imgData: Uint8ClampedArray;
      width: number;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
    };

function rasterizeTextCanvas(label: string): RasterizedTextResult {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { kind: 'no-ctx' };
  }

  // Fit font size dynamically to canvas width
  let fontSize = 76;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  while (fontSize > 24) {
    ctx.font = `900 ${fontSize}px "Inter", "Arial Black", "Segoe UI", system-ui, sans-serif`;
    if (ctx.measureText(label).width <= canvas.width - 28) break;
    fontSize -= 4;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, canvas.width * 0.5, canvas.height * 0.52);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let minX = canvas.width;
  let maxX = -1;
  let minY = canvas.height;
  let maxY = -1;

  for (let y = 0; y < canvas.height; y++) {
    const rowOffset = y * canvas.width * 4;
    for (let x = 0; x < canvas.width; x++) {
      if (imgData[rowOffset + x * 4 + 3] > 110) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { kind: 'empty' };
  }

  return { kind: 'ok', imgData, width: canvas.width, minX, maxX, minY, maxY };
}

function buildTextMasks(
  imgData: Uint8ClampedArray,
  canvasWidth: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): { cols: number; rows: number; mask: Uint8Array; bevelMask: Uint8Array } {
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const maxCols = 148;
  const maxRows = 42;
  const sampleScale = Math.min(maxCols / cropW, maxRows / cropH, 1);
  const cols = Math.max(8, Math.round(cropW * sampleScale));
  const rows = Math.max(8, Math.round(cropH * sampleScale));

  const mask = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const srcY = Math.min(maxY, minY + Math.floor(((r + 0.5) / rows) * cropH));
    for (let c = 0; c < cols; c++) {
      const srcX = Math.min(maxX, minX + Math.floor(((c + 0.5) / cols) * cropW));
      const alpha = imgData[(srcY * canvasWidth + srcX) * 4 + 3];
      mask[r * cols + c] = alpha > 110 ? 1 : 0;
    }
  }

  // Classify interior pixels for subtle raised metallic bevel relief
  const bevelMask = new Uint8Array(cols * rows);
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      if (
        mask[idx] === 1 &&
        mask[idx - 1] === 1 &&
        mask[idx + 1] === 1 &&
        mask[idx - cols] === 1 &&
        mask[idx + cols] === 1
      ) {
        bevelMask[idx] = 1;
      }
    }
  }

  return { cols, rows, mask, bevelMask };
}

function emitTextFaceRuns(
  cols: number,
  rows: number,
  mask: Uint8Array,
  bevelMask: Uint8Array,
  cellSize: number,
  halfW: number,
  halfH: number,
  zCore: number,
  zBevel: number,
  facePositions: number[],
  faceNormals: number[]
): void {
  // 1. Greedy horizontal runs for front & back faces (zero coplanar overlap)
  for (let r = 0; r < rows; r++) {
    const yTop = halfH - r * cellSize;
    const yBot = halfH - (r + 1) * cellSize;
    let c = 0;
    while (c < cols) {
      const solid = mask[r * cols + c] === 1;
      if (!solid) {
        c++;
        continue;
      }
      const bev = bevelMask[r * cols + c];
      const startC = c;
      while (c < cols && mask[r * cols + c] === 1 && bevelMask[r * cols + c] === bev) {
        c++;
      }
      const xL = -halfW + startC * cellSize;
      const xR = -halfW + c * cellSize;
      const z = bev === 1 ? zBevel : zCore;

      // Front face (+Z)
      pushQuad(
        facePositions, faceNormals,
        xL, yBot, z,
        xR, yBot, z,
        xR, yTop, z,
        xL, yTop, z,
        0, 0, 1
      );
      // Back face (-Z)
      pushQuad(
        facePositions, faceNormals,
        xR, yBot, -z,
        xL, yBot, -z,
        xL, yTop, -z,
        xR, yTop, -z,
        0, 0, -1
      );
    }
  }
}

function emitCellRimWalls(
  r: number,
  c: number,
  xL: number,
  xR: number,
  yTop: number,
  yBot: number,
  zCore: number,
  isSolid: (row: number, col: number) => boolean,
  rimPositions: number[],
  rimNormals: number[]
): void {
  // Outer perimeter side rims (-zCore .. +zCore)
  if (!isSolid(r, c - 1)) {
    pushQuad(
      rimPositions, rimNormals,
      xL, yBot, -zCore,
      xL, yBot, zCore,
      xL, yTop, zCore,
      xL, yTop, -zCore,
      -1, 0, 0
    );
  }
  if (!isSolid(r, c + 1)) {
    pushQuad(
      rimPositions, rimNormals,
      xR, yBot, zCore,
      xR, yBot, -zCore,
      xR, yTop, -zCore,
      xR, yTop, zCore,
      1, 0, 0
    );
  }
  if (!isSolid(r - 1, c)) {
    pushQuad(
      rimPositions, rimNormals,
      xL, yTop, zCore,
      xR, yTop, zCore,
      xR, yTop, -zCore,
      xL, yTop, -zCore,
      0, 1, 0
    );
  }
  if (!isSolid(r + 1, c)) {
    pushQuad(
      rimPositions, rimNormals,
      xL, yBot, -zCore,
      xR, yBot, -zCore,
      xR, yBot, zCore,
      xL, yBot, zCore,
      0, -1, 0
    );
  }
}

function emitCellBevelWalls(
  r: number,
  c: number,
  xL: number,
  xR: number,
  yTop: number,
  yBot: number,
  zCore: number,
  zBevel: number,
  isBevel: (row: number, col: number) => boolean,
  facePositions: number[],
  faceNormals: number[]
): void {
  if (!isBevel(r, c - 1)) {
    pushQuad(facePositions, faceNormals, xL, yBot, zCore, xL, yBot, zBevel, xL, yTop, zBevel, xL, yTop, zCore, -1, 0, 0);
    pushQuad(facePositions, faceNormals, xL, yBot, -zBevel, xL, yBot, -zCore, xL, yTop, -zCore, xL, yTop, -zBevel, -1, 0, 0);
  }
  if (!isBevel(r, c + 1)) {
    pushQuad(facePositions, faceNormals, xR, yBot, zBevel, xR, yBot, zCore, xR, yTop, zCore, xR, yTop, zBevel, 1, 0, 0);
    pushQuad(facePositions, faceNormals, xR, yBot, -zCore, xR, yBot, -zBevel, xR, yTop, -zBevel, xR, yTop, -zCore, 1, 0, 0);
  }
  if (!isBevel(r - 1, c)) {
    pushQuad(facePositions, faceNormals, xL, yTop, zBevel, xR, yTop, zBevel, xR, yTop, zCore, xL, yTop, zCore, 0, 1, 0);
    pushQuad(facePositions, faceNormals, xL, yTop, -zCore, xR, yTop, -zCore, xR, yTop, -zBevel, xL, yTop, -zBevel, 0, 1, 0);
  }
  if (!isBevel(r + 1, c)) {
    pushQuad(facePositions, faceNormals, xL, yBot, zCore, xR, yBot, zCore, xR, yBot, zBevel, xL, yBot, zBevel, 0, -1, 0);
    pushQuad(facePositions, faceNormals, xL, yBot, -zBevel, xR, yBot, -zBevel, xR, yBot, -zCore, xL, yBot, -zCore, 0, -1, 0);
  }
}

function emitTextWalls(
  cols: number,
  rows: number,
  mask: Uint8Array,
  bevelMask: Uint8Array,
  cellSize: number,
  halfW: number,
  halfH: number,
  zCore: number,
  zBevel: number,
  facePositions: number[],
  faceNormals: number[],
  rimPositions: number[],
  rimNormals: number[]
): void {
  const isSolid = (r: number, c: number) =>
    r >= 0 && r < rows && c >= 0 && c < cols && mask[r * cols + c] === 1;
  const isBevel = (r: number, c: number) =>
    r >= 0 && r < rows && c >= 0 && c < cols && bevelMask[r * cols + c] === 1;

  // 2. Extruded outer perimeter walls (rimMesh) + interior bevel step walls (faceMesh)
  for (let r = 0; r < rows; r++) {
    const yTop = halfH - r * cellSize;
    const yBot = halfH - (r + 1) * cellSize;

    for (let c = 0; c < cols; c++) {
      if (!isSolid(r, c)) continue;
      const xL = -halfW + c * cellSize;
      const xR = -halfW + (c + 1) * cellSize;

      emitCellRimWalls(r, c, xL, xR, yTop, yBot, zCore, isSolid, rimPositions, rimNormals);
      if (isBevel(r, c)) {
        emitCellBevelWalls(r, c, xL, xR, yTop, yBot, zCore, zBevel, isBevel, facePositions, faceNormals);
      }
    }
  }
}

/**
 * Builds a crisp, solid, beveled 3D extruded glyph mesh group from arbitrary text
 * by rasterizing onto an offscreen 2D canvas and greedy-meshing the alpha silhouette
 * into front/back metallic PBR surfaces and glowing side rims (zero external font files).
 */
export function createExtrudedText3DGroup(rawText: string, color: string): THREE.Group {
  const label = (rawText.trim() || 'GLYPH').slice(0, 24);
  const group = new THREE.Group();

  const faceMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    metalness: 0.65,
    roughness: 0.25,
  });
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.4,
    metalness: 0.8,
    roughness: 0.18,
  });

  const raster = rasterizeTextCanvas(label);
  if (raster.kind !== 'ok') {
    const geo =
      raster.kind === 'no-ctx'
        ? new THREE.BoxGeometry(1.1, 0.36, 0.22)
        : new THREE.BoxGeometry(1.0, 0.34, 0.2);
    const fallback = new THREE.Mesh(geo, faceMaterial);
    fallback.userData.textRole = 'face';
    group.add(fallback);
    rimMaterial.dispose();
    return group;
  }

  const { cols, rows, mask, bevelMask } = buildTextMasks(
    raster.imgData,
    raster.width,
    raster.minX,
    raster.maxX,
    raster.minY,
    raster.maxY
  );

  const targetMaxW = 1.75;
  const targetMaxH = 0.56;
  const cellSize = Math.min(targetMaxW / cols, targetMaxH / rows);
  const halfW = (cols * cellSize) * 0.5;
  const halfH = (rows * cellSize) * 0.5;
  const zCore = 0.11;
  const zBevel = 0.135;

  const facePositions: number[] = [];
  const faceNormals: number[] = [];
  const rimPositions: number[] = [];
  const rimNormals: number[] = [];

  emitTextFaceRuns(
    cols, rows, mask, bevelMask, cellSize, halfW, halfH, zCore, zBevel, facePositions, faceNormals
  );
  emitTextWalls(
    cols, rows, mask, bevelMask, cellSize, halfW, halfH, zCore, zBevel,
    facePositions, faceNormals, rimPositions, rimNormals
  );

  const faceMesh = new THREE.Mesh(
    buildGeometryFromBuffers(facePositions, faceNormals),
    faceMaterial
  );
  faceMesh.userData.textRole = 'face';
  group.add(faceMesh);

  const rimMesh = new THREE.Mesh(
    buildGeometryFromBuffers(rimPositions, rimNormals),
    rimMaterial
  );
  rimMesh.userData.textRole = 'rim';
  group.add(rimMesh);

  return group;
}
