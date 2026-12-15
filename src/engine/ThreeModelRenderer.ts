import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VRM, VRMHumanBoneName, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { BuiltInSculptureId, HumanoidPoseState, PrimitiveKind, SceneObject3D } from '../types/studio';
import {
  buildSvgExtrudedGroup,
  createProceduralSculpture,
  ProceduralSculptureInstance,
  SCULPTURE_LABELS,
} from './ProceduralSculptures';
import { logger } from '../utils/logger';

const log = logger.scope('three');

type GizmoAxis = 'x' | 'y' | 'z';

const GIZMO_AXIS_BASE_COLORS: Record<GizmoAxis, number> = {
  x: 0x38bdf8,
  y: 0xa855f7,
  z: 0xf8fafc,
};

const GIZMO_AXIS_HIGHLIGHT_COLORS: Record<GizmoAxis, number> = {
  x: 0x7dd3fc,
  y: 0xe879f9,
  z: 0xfef08a,
};

function enableShadowsOnObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
] as const;

const DEFAULT_POSE: HumanoidPoseState = {
  preset: 'idle',
  headYaw: 0,
  armsRaise: 0,
  torsoTwist: 0,
  haloSpeed: 1.0,
  cameraFov: 36,
  lightAngle: 0.8,
  depthFog: 0.2,
};

interface CustomSceneObjectEntry {
  object: THREE.Object3D;
  kind: PrimitiveKind;
  textKey?: string;
  svgKey?: string;
  baseRotationY: number;
  spinOffset: number;
  autoSpin: number;
}

function disposeMaterialWithTextures(material: THREE.Material) {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const slot of MATERIAL_TEXTURE_SLOTS) {
    const tex = matRecord[slot];
    if (tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
  material.dispose();
}

function disposeObject3DResources(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        geometries.add(mesh.geometry);
      }
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) {
          if (m) materials.add(m);
        }
      } else if (mesh.material) {
        materials.add(mesh.material);
      }
    }
  });

  for (const geo of geometries) {
    geo.dispose();
  }
  for (const mat of materials) {
    disposeMaterialWithTextures(mat);
  }
}

function createPrimitiveGeometry(kind: Exclude<PrimitiveKind, 'text3d' | 'svg3d'>): THREE.BufferGeometry {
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
function createExtrudedText3DGroup(rawText: string, color: string): THREE.Group {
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

/**
 * Offscreen Three.js 3D Studio Renderer for GlyphArt Studio.
 * Renders a built-in articulated Cyber-Humanoid OR user-uploaded .vrm / .glb / .gltf / .obj
 * with RoomEnvironment PBR IBL, Draco/Meshopt decoding, dynamic 3-point studio lighting,
 * VRM humanoid posing & audio lip-sync, animation clip switching, depth fog,
 * and No-Code 3D Scene Builder primitives & extruded 3D typography.
 */
/**
 * GPU state of the 3D layer (TD-006). `ok`: rendering normally. `lost`: the WebGL context was lost
 * and the browser may still restore it (rendering is paused). `failed`: the context came back but
 * the GPU resources could not be rebuilt (rendering stays off until the renderer is recreated).
 */
export type ThreeContextState = 'ok' | 'lost' | 'failed';

export class ThreeModelRenderer {
  public readonly canvas: HTMLCanvasElement;
  private contextState: ThreeContextState = 'ok';
  private contextError: string | null = null;
  private contextWaiters: Array<(ok: boolean) => void> = [];
  /** Called after every context state change (the engine re-renders on restore). */
  public onContextStateChange: ((state: ThreeContextState) => void) | null = null;
  private renderer: THREE.WebGLRenderer;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private dracoLoader: DRACOLoader | null = null;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.FogExp2;
  private keyLight: THREE.DirectionalLight;
  private rimCyan: THREE.DirectionalLight;
  private fillPurple: THREE.PointLight;

  private rootGroup: THREE.Group;
  private customObjectsGroup: THREE.Group;
  private customObjectMap = new Map<string, CustomSceneObjectEntry>();

  private gizmoGroup: THREE.Group;
  private gizmoTranslateGroup: THREE.Group;
  private gizmoRotateGroup: THREE.Group;
  private gizmoScaleGroup: THREE.Group;
  private gizmoCenterCore: THREE.Mesh;
  private gizmoAxisMaterials: Record<GizmoAxis, THREE.MeshBasicMaterial>;
  private gizmoSelectedId: string | null = null;
  private gizmoMode: 'off' | 'translate' | 'rotate' | 'scale' = 'off';
  private gizmoActiveAxis: GizmoAxis | null = null;
  private readonly raycaster = new THREE.Raycaster();

  private activeSculptureId: BuiltInSculptureId = 'cyber_humanoid';
  private activeSculpture: ProceduralSculptureInstance | null = null;
  private isExternalModel = false;

  private activeModel: THREE.Object3D | null = null;
  private activeVrm: VRM | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private animationClips: THREE.AnimationClip[] = [];
  private activeClipIndex = -1;
  private currentAction: THREE.AnimationAction | null = null;

  private proceduralParts: {
    head?: THREE.Object3D;
    leftArm?: THREE.Object3D;
    rightArm?: THREE.Object3D;
    leftLeg?: THREE.Object3D;
    rightLeg?: THREE.Object3D;
    halo?: THREE.Object3D;
    torso?: THREE.Object3D;
  } = {};

  public modelName = SCULPTURE_LABELS.cyber_humanoid;

  constructor(width = 768, height = 768) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    // three.js >= r186 removed PCFSoftShadowMap: PCFShadowMap now does filtered (Vogel-disk) PCF and
    // its softness is controlled by `light.shadow.radius` (set below).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();

    // PBR Studio IBL via RoomEnvironment + PMREMGenerator
    this.buildEnvironment();

    this.fog = new THREE.FogExp2(0x000000, DEFAULT_POSE.depthFog * 0.22);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(DEFAULT_POSE.cameraFov, width / height, 0.1, 100);
    this.camera.position.set(0, 0.25, 4.4);

    // Dramatic 3-point studio lighting (White Key with soft shadow map, Azzurro Rim, Purple Fill)
    const ambient = new THREE.AmbientLight(0x162447, 0.7);
    this.scene.add(ambient);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
    this.keyLight.position.set(-2.5, 3.5, 3.0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 16;
    const shadowBound = 3.2;
    this.keyLight.shadow.camera.left = -shadowBound;
    this.keyLight.shadow.camera.right = shadowBound;
    this.keyLight.shadow.camera.top = shadowBound;
    this.keyLight.shadow.camera.bottom = -shadowBound;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = 3; // soft penumbra (PCF filter radius in shadow-map texels)
    this.scene.add(this.keyLight);

    this.rimCyan = new THREE.DirectionalLight(0x38bdf8, 2.1);
    this.rimCyan.position.set(3.2, 2.0, -1.8);
    this.scene.add(this.rimCyan);

    this.fillPurple = new THREE.PointLight(0xa855f7, 4.5, 14);
    this.fillPurple.position.set(1.8, -1.4, 2.6);
    this.scene.add(this.fillPurple);

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.customObjectsGroup = new THREE.Group();
    this.rootGroup.add(this.customObjectsGroup);

    const gizmoParts = this.createViewportGizmo();
    this.gizmoGroup = gizmoParts.root;
    this.gizmoTranslateGroup = gizmoParts.translate;
    this.gizmoRotateGroup = gizmoParts.rotate;
    this.gizmoScaleGroup = gizmoParts.scale;
    this.gizmoCenterCore = gizmoParts.core;
    this.gizmoAxisMaterials = gizmoParts.axisMaterials;
    this.gizmoGroup.visible = false;
    this.rootGroup.add(this.gizmoGroup);

    this.buildProceduralHumanoid();

    // Registered after three.js' own listeners (which flag the renderer as lost and call
    // preventDefault so the browser may restore the context).
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  /** Builds (or rebuilds) the PBR studio IBL map. Its render target lives in GPU memory only. */
  private buildEnvironment(): void {
    this.envRT?.dispose();
    this.pmrem?.dispose();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRT.texture;
  }

  public getContextState(): ThreeContextState {
    return this.contextState;
  }

  public isContextLost(): boolean {
    return this.contextState !== 'ok';
  }

  public getContextError(): string | null {
    return this.contextError;
  }

  /**
   * Resolves true as soon as the 3D context is usable (immediately when it is), false when it is
   * `failed` or does not come back within `timeoutMs`. Exports await this so they fail loudly
   * instead of baking black frames.
   */
  public whenContextReady(timeoutMs = 3000): Promise<boolean> {
    if (this.contextState === 'ok') return Promise.resolve(true);
    if (this.contextState === 'failed') return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const waiter = (ok: boolean) => {
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => {
        this.contextWaiters = this.contextWaiters.filter((w) => w !== waiter);
        resolve(false);
      }, timeoutMs);
      this.contextWaiters.push(waiter);
    });
  }

  private setContextState(next: ThreeContextState): void {
    this.contextState = next;
    if (next !== 'lost') {
      const waiters = this.contextWaiters;
      this.contextWaiters = [];
      for (const w of waiters) w(next === 'ok');
    }
    this.onContextStateChange?.(next);
  }

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    log.warn('3D WebGL context lost: 3D rendering paused until it is restored');
    this.contextError = null;
    this.setContextState('lost');
  };

  private readonly handleContextRestored = () => {
    try {
      // three.js has already re-initialised its GL state (programs, buffers and textures are
      // re-uploaded lazily on the next render). What it cannot recover is content that only ever
      // lived on the GPU: the IBL render target. Material textures are flagged for re-upload below.
      if (this.renderer.getContext().isContextLost()) throw new Error('context lost again during restore');
      this.buildEnvironment();
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          mat.needsUpdate = true;
          for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
            if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).needsUpdate = true;
          }
        }
      });
      this.renderer.shadowMap.needsUpdate = true;
      this.contextError = null;
      log.info('3D WebGL context restored: GPU resources rebuilt');
      this.setContextState('ok');
    } catch (err) {
      this.contextError = err instanceof Error ? err.message : String(err);
      log.error('3D WebGL context restore failed: 3D layer disabled', err);
      this.setContextState('failed');
    }
  };

  private createViewportGizmo() {
    const root = new THREE.Group();
    root.name = '__viewport_gizmo__';
    root.renderOrder = 999;

    const makeAxisMat = (hex: number) =>
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.94,
        depthTest: false,
        depthWrite: false,
      });

    const pickHitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      colorWrite: false,
    });

    // Sleek glowing 3-axis Cyan (X) / Purple (Y) / White (Z) + center pivot core
    const matX = makeAxisMat(GIZMO_AXIS_BASE_COLORS.x);
    const matY = makeAxisMat(GIZMO_AXIS_BASE_COLORS.y);
    const matZ = makeAxisMat(GIZMO_AXIS_BASE_COLORS.z);
    const coreMat = makeAxisMat(0xe0f2fe);

    const markTopmost = (obj: THREE.Object3D) => {
      obj.traverse((c) => {
        c.renderOrder = 999;
      });
    };

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), coreMat);
    core.renderOrder = 1000;
    root.add(core);

    const axisLen = 0.78;
    const shaftGeo = new THREE.CylinderGeometry(0.018, 0.018, axisLen, 10);
    const hitShaftGeo = new THREE.CylinderGeometry(0.085, 0.085, axisLen + 0.22, 8);
    const arrowGeo = new THREE.ConeGeometry(0.064, 0.19, 12);
    const cubeGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);

    // 1. Translate Gizmo (3 orthogonal shafts + arrowheads + subtle selection ring)
    const translate = new THREE.Group();
    const addTranslateAxis = (dir: GizmoAxis, mat: THREE.Material) => {
      const axis = new THREE.Group();
      const shaft = new THREE.Mesh(shaftGeo, mat);
      shaft.position.y = axisLen * 0.5;
      shaft.userData.gizmoAxis = dir;
      const head = new THREE.Mesh(arrowGeo, mat);
      head.position.y = axisLen + 0.08;
      head.userData.gizmoAxis = dir;
      const hitVolume = new THREE.Mesh(hitShaftGeo, pickHitMat);
      hitVolume.position.y = (axisLen + 0.14) * 0.5;
      hitVolume.userData.gizmoAxis = dir;
      axis.add(shaft, head, hitVolume);
      if (dir === 'x') axis.rotation.z = -Math.PI * 0.5;
      if (dir === 'z') axis.rotation.x = Math.PI * 0.5;
      translate.add(axis);
    };
    addTranslateAxis('x', matX);
    addTranslateAxis('y', matY);
    addTranslateAxis('z', matZ);
    const guideRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.01, 8, 36),
      makeAxisMat(0x67e8f9)
    );
    guideRing.rotation.x = Math.PI * 0.5;
    translate.add(guideRing);
    markTopmost(translate);
    root.add(translate);

    // 2. Rotate Gizmo (3 orthogonal glowing gimbal rings around X, Y, Z)
    const rotate = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(0.74, 0.02, 10, 56);
    const hitRingGeo = new THREE.TorusGeometry(0.74, 0.09, 8, 36);
    const addRotateAxis = (dir: GizmoAxis, mat: THREE.Material) => {
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.userData.gizmoAxis = dir;
      const hitRing = new THREE.Mesh(hitRingGeo, pickHitMat);
      hitRing.userData.gizmoAxis = dir;
      if (dir === 'x') {
        ring.rotation.y = Math.PI * 0.5;
        hitRing.rotation.y = Math.PI * 0.5;
      } else if (dir === 'y') {
        ring.rotation.x = Math.PI * 0.5;
        hitRing.rotation.x = Math.PI * 0.5;
      }
      rotate.add(ring, hitRing);
    };
    addRotateAxis('x', matX);
    addRotateAxis('y', matY);
    addRotateAxis('z', matZ);
    markTopmost(rotate);
    root.add(rotate);

    // 3. Scale Gizmo (3 orthogonal shafts tipped with crisp glowing handle cubes)
    const scale = new THREE.Group();
    const addScaleAxis = (dir: GizmoAxis, mat: THREE.Material) => {
      const axis = new THREE.Group();
      const shaft = new THREE.Mesh(shaftGeo, mat);
      shaft.position.y = axisLen * 0.5;
      shaft.userData.gizmoAxis = dir;
      const handle = new THREE.Mesh(cubeGeo, mat);
      handle.position.y = axisLen + 0.04;
      handle.userData.gizmoAxis = dir;
      const hitVolume = new THREE.Mesh(hitShaftGeo, pickHitMat);
      hitVolume.position.y = (axisLen + 0.12) * 0.5;
      hitVolume.userData.gizmoAxis = dir;
      axis.add(shaft, handle, hitVolume);
      if (dir === 'x') axis.rotation.z = -Math.PI * 0.5;
      if (dir === 'z') axis.rotation.x = Math.PI * 0.5;
      scale.add(axis);
    };
    addScaleAxis('x', matX);
    addScaleAxis('y', matY);
    addScaleAxis('z', matZ);
    markTopmost(scale);
    root.add(scale);

    return {
      root,
      translate,
      rotate,
      scale,
      core,
      axisMaterials: { x: matX, y: matY, z: matZ },
    };
  }

  private buildProceduralHumanoid() {
    this.clearModel();

    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      metalness: 0.65,
      roughness: 0.22,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      metalness: 0.4,
      roughness: 0.2,
    });
    const purpleMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.25,
    });

    // Head + Visor
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.18, 0);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 32), bodyMat);
    cranium.scale.set(0.88, 1.08, 0.96);
    headGroup.add(cranium);

    const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.14, 12, 20), bodyMat);
    jaw.position.set(0, -0.14, 0.05);
    jaw.scale.set(0.92, 0.85, 0.88);
    headGroup.add(jaw);

    const visor = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.036, 14, 36, Math.PI * 0.85),
      accentMat
    );
    visor.position.set(0, 0.02, 0.07);
    visor.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.075);
    headGroup.add(visor);
    group.add(headGroup);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, 0.26, 20), bodyMat);
    neck.position.set(0, 0.78, -0.02);
    group.add(neck);

    // Sculpted Torso (Chest + Core + Waist + Pelvis)
    const torsoGroup = new THREE.Group();
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.38, 16, 28), bodyMat);
    chest.position.set(0, 0.34, 0);
    chest.scale.set(1.22, 1.0, 0.72);
    torsoGroup.add(chest);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 1), accentMat);
    core.position.set(0, 0.42, 0.24);
    torsoGroup.add(core);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.45, 24), bodyMat);
    waist.position.set(0, -0.12, 0);
    waist.scale.set(1.05, 1.0, 0.72);
    torsoGroup.add(waist);

    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 24), bodyMat);
    pelvis.position.set(0, -0.42, 0);
    pelvis.scale.set(1.08, 0.78, 0.74);
    torsoGroup.add(pelvis);
    group.add(torsoGroup);

    // Shoulders & Articulated Arms
    const makeArm = (side: -1 | 1) => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.52, 0.52, 0);

      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 20), bodyMat);
      armPivot.add(shoulder);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.42, 12, 18), bodyMat);
      upper.position.set(side * 0.08, -0.28, 0);
      upper.rotation.z = side * 0.16;
      armPivot.add(upper);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.4, 12, 18), bodyMat);
      forearm.position.set(side * 0.15, -0.74, 0.1);
      forearm.rotation.set(-0.32, 0, side * 0.06);
      armPivot.add(forearm);

      return armPivot;
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    group.add(leftArm, rightArm);

    // Articulated Upper Legs
    const makeLeg = (side: -1 | 1) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.21, -0.54, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.62, 12, 20), bodyMat);
      thigh.position.set(0, -0.34, 0);
      thigh.rotation.z = -side * 0.04;
      legPivot.add(thigh);
      return legPivot;
    };

    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    group.add(leftLeg, rightLeg);

    // Orbital Cyber Halo Rings
    const haloGroup = new THREE.Group();
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.022, 12, 64), purpleMat);
    ring1.rotation.set(Math.PI * 0.42, 0.28, 0);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.015, 12, 64), accentMat);
    ring2.rotation.set(Math.PI * 0.56, -0.35, 0.2);
    haloGroup.add(ring1, ring2);
    group.add(haloGroup);

    this.proceduralParts = {
      head: headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      halo: haloGroup,
      torso: torsoGroup,
    };
    enableShadowsOnObject(group);
    this.activeSculptureId = 'cyber_humanoid';
    this.activeSculpture = null;
    this.isExternalModel = false;
    this.activeModel = group;
    this.rootGroup.add(group);
    this.modelName = SCULPTURE_LABELS.cyber_humanoid;
  }

  public setBuiltInSculpture(id: BuiltInSculptureId): void {
    const alreadyMounted =
      !this.isExternalModel &&
      this.activeSculptureId === id &&
      (id === 'cyber_humanoid'
        ? Boolean(this.proceduralParts.head)
        : Boolean(this.activeSculpture));
    if (alreadyMounted) {
      return;
    }

    if (id === 'cyber_humanoid') {
      this.buildProceduralHumanoid();
      return;
    }

    this.clearModel();
    const instance = createProceduralSculpture(id);
    enableShadowsOnObject(instance.group);
    this.activeSculptureId = id;
    this.activeSculpture = instance;
    this.isExternalModel = false;
    this.activeModel = instance.group;
    this.rootGroup.add(instance.group);
    this.modelName = SCULPTURE_LABELS[id] ?? id;
  }

  private getDracoLoader(): DRACOLoader {
    if (!this.dracoLoader) {
      this.dracoLoader = new DRACOLoader();
      // Single decoder pair (gltf flavour). The loader's other default URLs are stripped from the
      // bundle by the `glyphart-draco-single-decoder` Vite plugin (see vite.config.ts, ADR-007).
      this.dracoLoader.setDecoderPath(DRACO_GLTF_CONFIG);
    }
    return this.dracoLoader;
  }

  private clearModel() {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.animationClips = [];
    this.activeClipIndex = -1;
    this.currentAction = null;
    this.activeSculpture = null;
    this.isExternalModel = false;

    if (this.activeVrm) {
      this.rootGroup.remove(this.activeVrm.scene);
      VRMUtils.deepDispose(this.activeVrm.scene);
      this.activeVrm = null;
      this.activeModel = null;
    } else if (this.activeModel) {
      this.rootGroup.remove(this.activeModel);
      disposeObject3DResources(this.activeModel);
      this.activeModel = null;
    }
    this.proceduralParts = {};
  }

  private normalizeAndMount(object: THREE.Object3D, name: string, vrm: VRM | null = null) {
    this.clearModel();

    // Ensure every mesh has a clean lit material if untextured, enable shadows, and disable frustum culling for rigged VRM meshes
    object.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.material) {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xe2e8f0,
            metalness: 0.45,
            roughness: 0.3,
          });
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (vrm) {
          mesh.frustumCulled = false;
        }
      }
    });

    // Center & fit to a ~2.35 unit bounding box
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scaleFactor = 2.35 / maxDim;
    object.scale.setScalar(scaleFactor);
    object.position.sub(center.multiplyScalar(scaleFactor));

    this.activeVrm = vrm;
    this.activeModel = object;
    this.isExternalModel = true;
    this.rootGroup.add(object);
    this.modelName = name;
  }

  private parseGltfBuffer(
    buffer: ArrayBuffer,
    resourcePath: string,
    name: string
  ): Promise<string> {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(this.getDracoLoader());
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.register((parser) => new VRMLoaderPlugin(parser));

    return new Promise((resolve, reject) => {
      loader.parse(
        buffer,
        resourcePath,
        (gltf) => {
          const vrm = ((gltf.userData as { vrm?: VRM } | undefined)?.vrm) ?? null;
          let targetRoot: THREE.Object3D;

          if (vrm) {
            VRMUtils.rotateVRM0(vrm);
            targetRoot = vrm.scene;
            this.normalizeAndMount(vrm.scene, name, vrm);
          } else {
            targetRoot = gltf.scene;
            this.normalizeAndMount(gltf.scene, name, null);
          }

          this.animationClips = gltf.animations ?? [];
          if (this.animationClips.length > 0) {
            this.mixer = new THREE.AnimationMixer(targetRoot);
            this.selectAnimationClip(0);
          }

          resolve(name);
        },
        (err) => reject(err)
      );
    });
  }

  public async loadModelFile(file: File): Promise<string> {
    const ext = file.name.split('.').pop()?.toLowerCase();
    const buffer = await file.arrayBuffer();

    if (ext === 'obj') {
      const text = new TextDecoder().decode(buffer);
      const loader = new OBJLoader();
      const obj = loader.parse(text);
      this.normalizeAndMount(obj, file.name, null);
      return file.name;
    }

    // VRM / GLB / GLTF with Draco & Meshopt decoding
    return this.parseGltfBuffer(buffer, '', file.name);
  }

  public async loadModelFromUrl(
    url: string,
    label?: string
  ): Promise<{ name: string; clips: string[] }> {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      throw new Error('Please provide a valid .glb / .gltf URL');
    }

    const response = await fetch(trimmedUrl, { mode: 'cors' });
    if (!response.ok) {
      throw new Error(`Failed to fetch 3D model (${response.status} ${response.statusText})`);
    }
    const buffer = await response.arrayBuffer();

    let pathname = trimmedUrl;
    const lastSlash = trimmedUrl.lastIndexOf('/');
    const resourcePath = lastSlash >= 0 ? trimmedUrl.slice(0, lastSlash + 1) : '';
    try {
      const parsed = new URL(trimmedUrl, window.location.href);
      pathname = parsed.pathname;
    } catch (err) {
      // Fallback to raw URL pathname (display name only; the loader reports real network errors)
      log.debug('Could not parse model URL, using raw path', err);
    }

    const fallbackName = decodeURIComponent(pathname.split('/').pop() || 'Remote 3D Model');
    const displayName = label?.trim() || fallbackName;
    const ext = pathname.split('.').pop()?.toLowerCase();

    if (ext === 'obj') {
      const text = new TextDecoder().decode(buffer);
      const loader = new OBJLoader();
      const obj = loader.parse(text);
      this.normalizeAndMount(obj, displayName, null);
      return { name: this.modelName, clips: [] };
    }

    await this.parseGltfBuffer(buffer, resourcePath, displayName);
    return {
      name: this.modelName,
      clips: this.getAnimationClipNames(),
    };
  }

  public getAnimationClipNames(): string[] {
    return this.animationClips.map((clip, i) => clip.name?.trim() || `Clip ${i + 1}`);
  }

  public getActiveAnimationClipIndex(): number {
    return this.activeClipIndex;
  }

  public selectAnimationClip(index: number) {
    if (!this.mixer || index < 0 || index >= this.animationClips.length) {
      this.mixer?.stopAllAction();
      this.currentAction = null;
      this.activeClipIndex = -1;
      return;
    }

    const nextAction = this.mixer.clipAction(this.animationClips[index]);
    if (this.currentAction && this.currentAction !== nextAction) {
      nextAction.reset().play();
      this.currentAction.crossFadeTo(nextAction, 0.25, false);
    } else {
      this.mixer.stopAllAction();
      nextAction.reset().play();
    }

    this.currentAction = nextAction;
    this.activeClipIndex = index;
  }

  private applyObjectMaterial(root: THREE.Object3D, obj: SceneObject3D) {
    const roughness = obj.roughness ?? 0.25;
    const metalness = obj.metalness ?? 0.65;
    const wireframe = obj.wireframe ?? false;

    root.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat || !mat.isMeshStandardMaterial) return;

      mat.color.set(obj.color);
      mat.wireframe = wireframe;

      if (mesh.userData.textRole === 'rim') {
        mat.roughness = Math.max(0.08, roughness * 0.72);
        mat.metalness = Math.min(1, metalness + 0.15);
        mat.emissive.set(obj.color);
        mat.emissiveIntensity = obj.emissive ? 1.15 : 0.35;
      } else {
        mat.roughness = roughness;
        mat.metalness = metalness;
        if (obj.emissive) {
          mat.emissive.set(obj.color);
          mat.emissiveIntensity = 0.78;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    });
  }

  private computeSceneObjectKeys(obj: SceneObject3D): { textKey?: string; svgKey?: string } {
    const textKey =
      obj.kind === 'text3d' ? (obj.text?.trim() || obj.name?.trim() || 'GLYPH') : undefined;
    const svgKey =
      obj.kind === 'svg3d'
        ? `${obj.svgMarkup ?? ''}::${obj.extrudeDepth ?? 0.22}`
        : undefined;
    return { textKey, svgKey };
  }

  private createSceneObjectNode(obj: SceneObject3D, textKey?: string): THREE.Object3D {
    if (obj.kind === 'text3d') {
      return createExtrudedText3DGroup(textKey ?? 'GLYPH', obj.color);
    }
    if (obj.kind === 'svg3d') {
      return buildSvgExtrudedGroup(
        obj.svgMarkup ?? '',
        obj.extrudeDepth ?? 0.22,
        obj.color,
        obj.roughness ?? 0.25,
        obj.metalness ?? 0.65,
        obj.wireframe ?? false,
        obj.emissive
      );
    }
    const geometry = createPrimitiveGeometry(obj.kind);
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(obj.color),
      metalness: obj.metalness ?? 0.65,
      roughness: obj.roughness ?? 0.25,
    });
    return new THREE.Mesh(geometry, material);
  }

  private getOrBuildSceneObjectEntry(obj: SceneObject3D): CustomSceneObjectEntry {
    const existing = this.customObjectMap.get(obj.id);
    const { textKey, svgKey } = this.computeSceneObjectKeys(obj);
    const needsRebuild =
      !existing ||
      existing.kind !== obj.kind ||
      (obj.kind === 'text3d' && existing.textKey !== textKey) ||
      (obj.kind === 'svg3d' && existing.svgKey !== svgKey);

    if (!needsRebuild && existing) {
      return existing;
    }

    const preservedSpin = existing ? existing.spinOffset : 0;
    if (existing) {
      this.customObjectsGroup.remove(existing.object);
      disposeObject3DResources(existing.object);
      this.customObjectMap.delete(obj.id);
    }

    const created = this.createSceneObjectNode(obj, textKey);
    created.name = obj.name;
    enableShadowsOnObject(created);
    this.customObjectsGroup.add(created);

    const entry: CustomSceneObjectEntry = {
      object: created,
      kind: obj.kind,
      textKey,
      svgKey,
      baseRotationY: obj.rotation[1],
      spinOffset: preservedSpin,
      autoSpin: obj.autoSpin ?? 0,
    };
    this.customObjectMap.set(obj.id, entry);
    return entry;
  }

  private applySceneObjectTransform(entry: CustomSceneObjectEntry, obj: SceneObject3D): void {
    entry.object.name = obj.name;
    entry.object.visible = obj.visible ?? true;
    entry.baseRotationY = obj.rotation[1];
    entry.autoSpin = obj.autoSpin ?? 0;
    if (entry.autoSpin === 0) {
      entry.spinOffset = 0;
    }

    entry.object.position.set(obj.position[0], obj.position[1], obj.position[2]);
    entry.object.rotation.set(
      obj.rotation[0],
      entry.baseRotationY + entry.spinOffset,
      obj.rotation[2]
    );
    entry.object.scale.set(
      Math.max(0.05, obj.scale[0]),
      Math.max(0.05, obj.scale[1]),
      Math.max(0.05, obj.scale[2])
    );

    this.applyObjectMaterial(entry.object, obj);
  }

  private pruneRemovedSceneObjects(activeIds: Set<string>): void {
    // Remove objects no longer in the scene graph
    for (const [id, entry] of this.customObjectMap.entries()) {
      if (!activeIds.has(id)) {
        this.customObjectsGroup.remove(entry.object);
        disposeObject3DResources(entry.object);
        this.customObjectMap.delete(id);
      }
    }
  }

  public syncSceneObjects(objects: SceneObject3D[]) {
    const activeIds = new Set<string>();

    for (const obj of objects) {
      activeIds.add(obj.id);
      const entry = this.getOrBuildSceneObjectEntry(obj);
      this.applySceneObjectTransform(entry, obj);
    }

    this.pruneRemovedSceneObjects(activeIds);
    this.updateGizmoTransform();
  }

  public setGizmoState(
    selectedId: string | null,
    mode: 'off' | 'translate' | 'rotate' | 'scale'
  ): void {
    this.gizmoSelectedId = selectedId;
    this.gizmoMode = mode;
    this.gizmoTranslateGroup.visible = mode === 'translate';
    this.gizmoRotateGroup.visible = mode === 'rotate';
    this.gizmoScaleGroup.visible = mode === 'scale';
    if (mode === 'off' || !selectedId) {
      this.setGizmoActiveAxis(null);
    }
    this.updateGizmoTransform();
  }

  public pickGizmoAxis(ndcX: number, ndcY: number): 'x' | 'y' | 'z' | null {
    if (!this.gizmoGroup.visible || this.gizmoMode === 'off') {
      return null;
    }

    const activeGroup =
      this.gizmoMode === 'translate'
        ? this.gizmoTranslateGroup
        : this.gizmoMode === 'rotate'
          ? this.gizmoRotateGroup
          : this.gizmoScaleGroup;

    this.camera.updateMatrixWorld(true);
    this.rootGroup.updateMatrixWorld(true);
    this.gizmoGroup.updateMatrixWorld(true);

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(activeGroup.children, true);
    for (const hit of hits) {
      const axis = (hit.object.userData as { gizmoAxis?: unknown } | undefined)?.gizmoAxis;
      if (axis === 'x' || axis === 'y' || axis === 'z') {
        return axis;
      }
    }
    return null;
  }

  public setGizmoActiveAxis(axis: 'x' | 'y' | 'z' | null): void {
    if (this.gizmoActiveAxis === axis) return;
    this.gizmoActiveAxis = axis;
    const axes: ReadonlyArray<GizmoAxis> = ['x', 'y', 'z'];
    for (const k of axes) {
      const mat = this.gizmoAxisMaterials[k];
      if (!mat) continue;
      if (axis === null) {
        mat.color.setHex(GIZMO_AXIS_BASE_COLORS[k]);
        mat.opacity = 0.94;
      } else if (axis === k) {
        mat.color.setHex(GIZMO_AXIS_HIGHLIGHT_COLORS[k]);
        mat.opacity = 1.0;
      } else {
        mat.color.setHex(GIZMO_AXIS_BASE_COLORS[k]);
        mat.opacity = 0.42;
      }
    }
  }

  private updateGizmoTransform(): void {
    if (this.gizmoMode === 'off' || !this.gizmoSelectedId) {
      this.gizmoGroup.visible = false;
      return;
    }
    const entry = this.customObjectMap.get(this.gizmoSelectedId);
    if (!entry || !entry.object.visible) {
      this.gizmoGroup.visible = false;
      return;
    }

    this.gizmoGroup.visible = true;
    this.gizmoGroup.position.copy(entry.object.position);
    const maxAxisScale = Math.max(
      entry.object.scale.x,
      entry.object.scale.y,
      entry.object.scale.z
    );
    const gizmoScale = Math.max(0.68, Math.min(2.2, maxAxisScale * 0.9));
    this.gizmoGroup.scale.setScalar(gizmoScale);
  }

  public applyViewportGizmoDrag(
    selectedId: string,
    dx: number,
    dy: number,
    mode: 'translate' | 'rotate' | 'scale',
    currentObj: SceneObject3D,
    axis?: 'x' | 'y' | 'z' | null
  ): Partial<SceneObject3D> {
    this.camera.updateMatrixWorld(true);
    this.rootGroup.updateMatrixWorld(true);

    const rootWorldQuat = new THREE.Quaternion();
    const rootWorldScale = new THREE.Vector3(1, 1, 1);
    const rootWorldPos = new THREE.Vector3();
    this.rootGroup.matrixWorld.decompose(rootWorldPos, rootWorldQuat, rootWorldScale);
    const invRootQuat = rootWorldQuat.clone().invert();

    // Camera-aligned right & up vectors transformed into rootGroup local space
    const localRight = new THREE.Vector3(1, 0, 0)
      .applyQuaternion(this.camera.quaternion)
      .applyQuaternion(invRootQuat)
      .normalize();
    const localUp = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(this.camera.quaternion)
      .applyQuaternion(invRootQuat)
      .normalize();

    const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

    const axisIndex: 0 | 1 | 2 | null =
      axis === 'x' ? 0 : axis === 'y' ? 1 : axis === 'z' ? 2 : null;
    const localAxisVec =
      axis === 'x'
        ? new THREE.Vector3(1, 0, 0)
        : axis === 'y'
          ? new THREE.Vector3(0, 1, 0)
          : axis === 'z'
            ? new THREE.Vector3(0, 0, 1)
            : null;

    const projectScreenDragOnAxis = (axisVec: THREE.Vector3): number => {
      const projX = axisVec.dot(localRight);
      const projY = -axisVec.dot(localUp);
      const projLen = Math.hypot(projX, projY);
      if (projLen > 0.15) {
        return (dx * projX + dy * projY) / projLen;
      }
      return dx - dy;
    };

    if (mode === 'translate') {
      const entry = this.customObjectMap.get(selectedId);
      const objWorldPos = new THREE.Vector3(
        currentObj.position[0],
        currentObj.position[1],
        currentObj.position[2]
      );
      if (entry) {
        entry.object.getWorldPosition(objWorldPos);
      } else {
        objWorldPos.applyMatrix4(this.rootGroup.matrixWorld);
      }

      const camDist = Math.max(0.8, this.camera.position.distanceTo(objWorldPos));
      const worldHeight = 2 * camDist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      const rootScaleFactor = Math.max(0.25, rootWorldScale.x);
      const sensitivity = worldHeight / (540 * rootScaleFactor);

      if (localAxisVec && axisIndex !== null) {
        const signedStep = projectScreenDragOnAxis(localAxisVec) * sensitivity;
        const nextPos: [number, number, number] = [
          currentObj.position[0],
          currentObj.position[1],
          currentObj.position[2],
        ];
        nextPos[axisIndex] = clamp(nextPos[axisIndex] + signedStep, -6, 6);
        return { position: nextPos };
      }

      const delta = localRight
        .multiplyScalar(dx * sensitivity)
        .addScaledVector(localUp, -dy * sensitivity);

      return {
        position: [
          clamp(currentObj.position[0] + delta.x, -6, 6),
          clamp(currentObj.position[1] + delta.y, -6, 6),
          clamp(currentObj.position[2] + delta.z, -6, 6),
        ],
      };
    }

    if (mode === 'rotate') {
      const rotSpeed = 0.012;
      if (axis && axisIndex !== null) {
        const deltaAngle =
          axis === 'x' ? dy * rotSpeed : axis === 'y' ? dx * rotSpeed : (dx - dy) * rotSpeed;
        const nextRot: [number, number, number] = [
          currentObj.rotation[0],
          currentObj.rotation[1],
          currentObj.rotation[2],
        ];
        nextRot[axisIndex] += deltaAngle;
        return { rotation: nextRot };
      }

      const pitchDelta = dy * rotSpeed;
      const yawDelta = dx * rotSpeed;
      return {
        rotation: [
          currentObj.rotation[0] + pitchDelta * localRight.x,
          currentObj.rotation[1] + yawDelta,
          currentObj.rotation[2] + pitchDelta * localRight.z,
        ],
      };
    }

    // Scale mode: per-axis scaling when an axis is picked, else smooth exponential uniform scaling
    if (localAxisVec && axisIndex !== null) {
      const signedDrag = projectScreenDragOnAxis(localAxisVec);
      const factor = Math.exp(signedDrag * 0.008);
      const nextScale: [number, number, number] = [
        currentObj.scale[0],
        currentObj.scale[1],
        currentObj.scale[2],
      ];
      nextScale[axisIndex] = clamp(nextScale[axisIndex] * factor, 0.1, 5.0);
      return { scale: nextScale };
    }

    const factor = Math.exp((dx - dy) * 0.0065);
    return {
      scale: [
        clamp(currentObj.scale[0] * factor, 0.1, 5.0),
        clamp(currentObj.scale[1] * factor, 0.1, 5.0),
        clamp(currentObj.scale[2] * factor, 0.1, 5.0),
      ],
    };
  }

  public resetToDefaultHumanoid() {
    this.activeSculptureId = 'cyber_humanoid';
    this.buildProceduralHumanoid();
  }

  private updateLightingAndCamera(pose: HumanoidPoseState) {
    // Update Camera FOV
    const clampedFov = Math.max(20, Math.min(75, pose.cameraFov));
    if (Math.abs(this.camera.fov - clampedFov) > 0.05) {
      this.camera.fov = clampedFov;
      this.camera.updateProjectionMatrix();
    }

    // Update Exponential Depth Fog
    this.fog.density = Math.max(0, pose.depthFog) * 0.22;
    this.scene.fog = this.fog;

    // Orbit 3-point studio lighting around Y by pose.lightAngle
    const a = pose.lightAngle;
    this.keyLight.position.set(
      Math.cos(a + Math.PI * 0.72) * 4.0,
      3.5,
      Math.sin(a + Math.PI * 0.72) * 4.0
    );
    this.rimCyan.position.set(
      Math.cos(a - Math.PI * 0.16) * 3.8,
      2.0,
      Math.sin(a - Math.PI * 0.16) * 3.8
    );
    this.fillPurple.position.set(
      Math.cos(a + Math.PI * 0.3) * 3.2,
      -1.4,
      Math.sin(a + Math.PI * 0.3) * 3.2
    );
  }

  private applyProceduralPose(
    simTime: number,
    intensity: number,
    audio: [number, number, number],
    pose: HumanoidPoseState
  ): number {
    const [bass, mid, treble] = audio;
    const parts = this.proceduralParts;
    let elevationOffset = Math.sin(simTime * 1.2) * 0.07 * intensity + bass * 0.1;

    // Base joint targets per preset
    let headY = Math.sin(simTime * 0.7) * 0.2 * intensity;
    let headX = Math.sin(simTime * 0.45) * 0.08;
    let torsoY = Math.sin(simTime * 0.5) * 0.05 * intensity;
    let torsoX = 0;

    let leftArmX = Math.sin(simTime * 1.1) * 0.14 * intensity + bass * 0.22;
    let rightArmX = -leftArmX * 0.85;
    let leftArmZ = 0;
    let rightArmZ = 0;

    let leftLegX = 0;
    let rightLegX = 0;
    let leftLegZ = 0;
    let rightLegZ = 0;

    switch (pose.preset) {
      case 'levitate': {
        elevationOffset = 0.26 + Math.sin(simTime * 1.8) * 0.14 * intensity + bass * 0.14;
        headX = -0.14 + Math.sin(simTime * 0.9) * 0.06;
        torsoX = -0.08;
        leftArmZ = -0.62 - Math.sin(simTime * 1.5) * 0.1;
        rightArmZ = 0.62 + Math.sin(simTime * 1.5) * 0.1;
        leftArmX = 0.18;
        rightArmX = 0.18;
        leftLegX = 0.24 + Math.sin(simTime * 1.3) * 0.06;
        rightLegX = 0.12 - Math.sin(simTime * 1.3) * 0.06;
        leftLegZ = -0.08;
        rightLegZ = 0.08;
        break;
      }
      case 'tpose': {
        elevationOffset = 0;
        headY = 0;
        headX = 0;
        torsoY = 0;
        torsoX = 0;
        leftArmX = 0;
        rightArmX = 0;
        leftArmZ = -Math.PI * 0.48;
        rightArmZ = Math.PI * 0.48;
        break;
      }
      case 'wave': {
        elevationOffset = Math.sin(simTime * 1.4) * 0.05 * intensity + bass * 0.08;
        headY = -0.15 + Math.sin(simTime * 2.2) * 0.08;
        headX = -0.05;
        leftArmX = 0.08;
        leftArmZ = -0.12;
        rightArmX = -0.25;
        rightArmZ = 2.35 + Math.sin(simTime * 5.2) * 0.34;
        break;
      }
      case 'meditate': {
        elevationOffset = 0.2 + Math.sin(simTime * 1.0) * 0.09 * intensity + bass * 0.08;
        headY = Math.sin(simTime * 0.35) * 0.05;
        headX = 0.14;
        torsoX = 0.04;
        leftArmX = -0.68;
        rightArmX = -0.68;
        leftArmZ = -0.35;
        rightArmZ = 0.35;
        leftLegX = -1.05;
        rightLegX = -1.05;
        leftLegZ = -0.58;
        rightLegZ = 0.58;
        break;
      }
      case 'idle':
      default:
        break;
    }

    // Apply manual pose overrides on top of preset
    const manualHeadYaw = pose.headYaw * 0.85;
    const manualArmsRaise = pose.armsRaise * 1.05;
    const manualTorsoTwist = pose.torsoTwist * 0.65;

    if (parts.head) {
      parts.head.rotation.y = headY + manualHeadYaw;
      parts.head.rotation.x = headX;
    }
    if (parts.torso) {
      parts.torso.rotation.y = torsoY + manualTorsoTwist;
      parts.torso.rotation.x = torsoX;
    }
    if (parts.leftArm && parts.rightArm) {
      parts.leftArm.rotation.x = leftArmX;
      parts.rightArm.rotation.x = rightArmX;
      parts.leftArm.rotation.z = leftArmZ - manualArmsRaise;
      parts.rightArm.rotation.z = rightArmZ + manualArmsRaise;
    }
    if (parts.leftLeg && parts.rightLeg) {
      parts.leftLeg.rotation.x = leftLegX;
      parts.rightLeg.rotation.x = rightLegX;
      parts.leftLeg.rotation.z = leftLegZ;
      parts.rightLeg.rotation.z = rightLegZ;
    }
    if (parts.halo) {
      const haloRate = Math.max(0, pose.haloSpeed);
      parts.halo.rotation.y = simTime * 0.85 * haloRate + mid * 0.6;
      parts.halo.rotation.z = Math.sin(simTime * 0.5 * Math.max(0.25, haloRate)) * 0.25;
      const pulse = 1 + bass * 0.18 + treble * 0.08;
      parts.halo.scale.setScalar(pulse);
    }

    return elevationOffset;
  }

  private applyVrmPose(
    vrm: VRM,
    simTime: number,
    intensity: number,
    audio: [number, number, number],
    pose: HumanoidPoseState
  ): number {
    const [bass] = audio;
    const humanoid = vrm.humanoid;
    let elevationOffset = Math.sin(simTime * 1.2) * 0.05 * intensity + bass * 0.08;

    const head = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Head);
    const spine = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Spine);
    const chest = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Chest);
    const leftUpperArm = humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftUpperArm);
    const rightUpperArm = humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightUpperArm);
    const leftLowerArm = humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftLowerArm);
    const rightLowerArm = humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightLowerArm);
    const leftUpperLeg = humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftUpperLeg);
    const rightUpperLeg = humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightUpperLeg);
    const leftLowerLeg = humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftLowerLeg);
    const rightLowerLeg = humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightLowerLeg);

    // VRM 1.0 normalized rest pose is T-pose (+X = left arm, -X = right arm, +Z = forward)
    let headY = Math.sin(simTime * 0.7) * 0.16 * intensity;
    let headX = Math.sin(simTime * 0.45) * 0.06;
    let torsoY = Math.sin(simTime * 0.5) * 0.04 * intensity;
    let torsoX = 0;

    // Lowered arms in idle (~ -1.15 rad on left Z, +1.15 rad on right Z)
    let leftArmZ = -1.15;
    let rightArmZ = 1.15;
    let leftArmX = Math.sin(simTime * 1.1) * 0.1 * intensity;
    let rightArmX = -leftArmX * 0.85;
    let leftForearmY = 0.18;
    let rightForearmY = -0.18;
    const leftForearmZ = 0;
    let rightForearmZ = 0;

    let leftLegX = 0;
    let rightLegX = 0;
    let leftLegZ = 0;
    let rightLegZ = 0;
    let leftKneeX = 0;
    let rightKneeX = 0;

    switch (pose.preset) {
      case 'levitate': {
        elevationOffset = 0.24 + Math.sin(simTime * 1.8) * 0.12 * intensity + bass * 0.12;
        headX = -0.14;
        torsoX = -0.08;
        leftArmZ = -0.55 + Math.sin(simTime * 1.5) * 0.08;
        rightArmZ = 0.55 - Math.sin(simTime * 1.5) * 0.08;
        leftArmX = 0.12;
        rightArmX = 0.12;
        leftLegX = 0.22;
        rightLegX = 0.12;
        leftKneeX = 0.25;
        rightKneeX = 0.18;
        break;
      }
      case 'tpose': {
        elevationOffset = 0;
        headY = 0;
        headX = 0;
        torsoY = 0;
        torsoX = 0;
        leftArmZ = 0;
        rightArmZ = 0;
        leftArmX = 0;
        rightArmX = 0;
        leftForearmY = 0;
        rightForearmY = 0;
        break;
      }
      case 'wave': {
        headY = -0.14 + Math.sin(simTime * 2.2) * 0.06;
        leftArmZ = -1.15;
        rightArmZ = -0.85 + Math.sin(simTime * 5.0) * 0.22;
        rightArmX = -0.25;
        rightForearmZ = -0.45 + Math.sin(simTime * 5.0 - 0.4) * 0.28;
        break;
      }
      case 'meditate': {
        elevationOffset = 0.18 + Math.sin(simTime * 1.0) * 0.08 * intensity;
        headX = 0.12;
        leftArmZ = -0.85;
        rightArmZ = 0.85;
        leftArmX = -0.35;
        rightArmX = -0.35;
        leftForearmY = 0.85;
        rightForearmY = -0.85;
        leftLegX = -1.15;
        rightLegX = -1.15;
        leftLegZ = 0.45;
        rightLegZ = -0.45;
        leftKneeX = 1.65;
        rightKneeX = 1.65;
        break;
      }
      case 'idle':
      default:
        break;
    }

    const manualHeadYaw = pose.headYaw * 0.85;
    const manualArmsRaise = pose.armsRaise * 1.05;
    const manualTorsoTwist = pose.torsoTwist * 0.65;

    if (head) {
      head.rotation.set(headX, headY + manualHeadYaw, 0);
    }
    if (spine) {
      spine.rotation.set(torsoX * 0.5, (torsoY + manualTorsoTwist) * 0.45, 0);
    }
    if (chest) {
      chest.rotation.set(torsoX * 0.5, (torsoY + manualTorsoTwist) * 0.55, 0);
    }
    if (leftUpperArm) {
      leftUpperArm.rotation.set(leftArmX, 0, leftArmZ + manualArmsRaise);
    }
    if (rightUpperArm) {
      rightUpperArm.rotation.set(rightArmX, 0, rightArmZ - manualArmsRaise);
    }
    if (leftLowerArm) {
      leftLowerArm.rotation.set(0, leftForearmY, leftForearmZ);
    }
    if (rightLowerArm) {
      rightLowerArm.rotation.set(0, rightForearmY, rightForearmZ);
    }
    if (leftUpperLeg) {
      leftUpperLeg.rotation.set(leftLegX, 0, leftLegZ);
    }
    if (rightUpperLeg) {
      rightUpperLeg.rotation.set(rightLegX, 0, rightLegZ);
    }
    if (leftLowerLeg) {
      leftLowerLeg.rotation.set(leftKneeX, 0, 0);
    }
    if (rightLowerLeg) {
      rightLowerLeg.rotation.set(rightKneeX, 0, 0);
    }

    return elevationOffset;
  }

  private updateVrmExpressions(
    vrm: VRM,
    simTime: number,
    audio: [number, number, number],
    audioLevel: number,
    vrmLipSync: boolean
  ) {
    const em = vrm.expressionManager;
    if (!em) return;

    if (!vrmLipSync) {
      em.setValue('blink', 0);
      em.setValue('aa', 0);
      em.setValue('ih', 0);
      em.setValue('ou', 0);
      return;
    }

    // Procedural natural blinking every ~3.6 seconds
    const blinkPeriod = 3.6;
    const blinkPhase = ((simTime % blinkPeriod) + blinkPeriod) % blinkPeriod;
    const blinkDuration = 0.16;
    const blinkWeight =
      blinkPhase < blinkDuration
        ? Math.sin((blinkPhase / blinkDuration) * Math.PI)
        : 0;
    em.setValue('blink', Math.max(0, Math.min(1, blinkWeight)));

    // Audio-reactive vowel lip-sync ('aa', 'ih', 'ou') proportional to audioLevel
    const [bass, mid, treble] = audio;
    const level = Math.max(0, Math.min(1, audioLevel));
    const phase = simTime * 7.5;
    const aaGate = 0.55 + 0.45 * Math.max(0, Math.sin(phase));
    const ihGate = 0.35 + 0.65 * Math.max(0, Math.sin(phase + 2.094));
    const ouGate = 0.35 + 0.65 * Math.max(0, Math.sin(phase + 4.188));

    em.setValue('aa', Math.min(1, level * (0.75 + bass * 0.45) * aaGate));
    em.setValue('ih', Math.min(1, level * (0.45 + treble * 0.55) * ihGate));
    em.setValue('ou', Math.min(1, level * (0.5 + mid * 0.5) * ouGate));
  }

  public render(
    simTime: number,
    dt: number,
    orbitYaw: number,
    orbitPitch: number,
    scale: number,
    intensity: number,
    audio: [number, number, number],
    pose: HumanoidPoseState = DEFAULT_POSE,
    audioLevel = 0,
    pbrEnvironment = true,
    vrmLipSync = true
  ) {
    if (this.contextState !== 'ok') return; // paused while the GPU context is lost (TD-006)
    const targetEnv = pbrEnvironment && this.envRT ? this.envRT.texture : null;
    if (this.scene.environment !== targetEnv) {
      this.scene.environment = targetEnv;
    }

    this.updateLightingAndCamera(pose);

    const hasActiveClip = Boolean(this.mixer && this.activeClipIndex >= 0);
    if (hasActiveClip && this.mixer) {
      this.mixer.update(dt);
    }

    const [bass] = audio;
    let elevationOffset = Math.sin(simTime * 1.2) * 0.07 * intensity + bass * 0.1;

    if (this.activeVrm) {
      if (!hasActiveClip) {
        elevationOffset = this.applyVrmPose(this.activeVrm, simTime, intensity, audio, pose);
      }
      this.updateVrmExpressions(this.activeVrm, simTime, audio, audioLevel, vrmLipSync);
      this.activeVrm.update(dt);
    } else if (this.activeSculpture) {
      this.activeSculpture.update(simTime, dt, pose);
    } else if (this.proceduralParts.head) {
      elevationOffset = this.applyProceduralPose(simTime, intensity, audio, pose);
    }

    // Per-object smooth auto-spin around Y
    if (dt !== 0) {
      for (const entry of this.customObjectMap.values()) {
        if (entry.autoSpin !== 0) {
          entry.spinOffset += entry.autoSpin * dt;
          entry.object.rotation.y = entry.baseRotationY + entry.spinOffset;
        }
      }
    }

    // Keep interactive 3D Viewport Gizmo aligned and subtly pulsing
    if (this.gizmoGroup.visible) {
      this.updateGizmoTransform();
      const pulse = 1 + Math.sin(simTime * 5.0) * 0.14;
      this.gizmoCenterCore.scale.setScalar(pulse);
      this.gizmoCenterCore.rotation.y = simTime * 1.8;
    }

    // Smooth auto-orbit + user drag orbit
    this.rootGroup.rotation.y = simTime * 0.35 + orbitYaw;
    this.rootGroup.rotation.x = Math.max(-0.9, Math.min(0.9, orbitPitch));
    this.rootGroup.position.y = elevationOffset;
    this.rootGroup.scale.setScalar(Math.max(0.4, scale * (1 + bass * 0.08)));

    this.renderer.render(this.scene, this.camera);
  }

  public dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    const waiters = this.contextWaiters;
    this.contextWaiters = [];
    for (const w of waiters) w(false);
    this.onContextStateChange = null;
    this.clearModel();
    for (const entry of this.customObjectMap.values()) {
      this.customObjectsGroup.remove(entry.object);
      disposeObject3DResources(entry.object);
    }
    this.customObjectMap.clear();

    this.rootGroup.remove(this.gizmoGroup);
    disposeObject3DResources(this.gizmoGroup);

    this.scene.environment = null;
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    if (this.pmrem) {
      this.pmrem.dispose();
      this.pmrem = null;
    }
    if (this.dracoLoader) {
      this.dracoLoader.dispose();
      this.dracoLoader = null;
    }

    this.renderer.dispose();
  }
}
