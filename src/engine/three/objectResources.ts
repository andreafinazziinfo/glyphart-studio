import * as THREE from 'three';
import type { HumanoidPoseState, PrimitiveKind } from '../../types/studio';

// Shared object helpers of the 3D renderer (moved verbatim from ThreeModelRenderer.ts, Piano v10 Q7).

export function enableShadowsOnObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

export const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
] as const;

export const DEFAULT_POSE: HumanoidPoseState = {
  preset: 'idle',
  headYaw: 0,
  armsRaise: 0,
  torsoTwist: 0,
  haloSpeed: 1.0,
  cameraFov: 36,
  lightAngle: 0.8,
  depthFog: 0.2,
};

export interface CustomSceneObjectEntry {
  object: THREE.Object3D;
  kind: PrimitiveKind;
  textKey?: string;
  svgKey?: string;
  baseRotationY: number;
  spinOffset: number;
  autoSpin: number;
}

export function disposeMaterialWithTextures(material: THREE.Material) {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const slot of MATERIAL_TEXTURE_SLOTS) {
    const tex = matRecord[slot];
    if (tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
  material.dispose();
}

export function disposeObject3DResources(root: THREE.Object3D) {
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
