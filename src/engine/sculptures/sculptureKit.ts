import * as THREE from 'three';
import type { HumanoidPoseState } from '../../types/studio';

// Shared by the procedural sculpture builders (moved verbatim from ProceduralSculptures.ts, Piano v10 Q7).

export interface ProceduralSculptureInstance {
  group: THREE.Group;
  update: (t: number, dt: number, pose: HumanoidPoseState) => void;
}


export function makeMetalMat(
  color: number,
  options: {
    metalness?: number;
    roughness?: number;
    flatShading?: boolean;
    emissive?: number;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  } = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: options.metalness ?? 0.65,
    roughness: options.roughness ?? 0.24,
    flatShading: options.flatShading ?? false,
    emissive: options.emissive !== undefined ? new THREE.Color(options.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
  });
}

export function makeGlowMat(
  color: number,
  emissiveIntensity = 0.85,
  options: {
    metalness?: number;
    roughness?: number;
    flatShading?: boolean;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  } = {}
): THREE.MeshStandardMaterial {
  return makeMetalMat(color, {
    emissive: color,
    emissiveIntensity,
    metalness: options.metalness ?? 0.35,
    roughness: options.roughness ?? 0.18,
    flatShading: options.flatShading ?? false,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
  });
}

export function rateFromPose(pose: HumanoidPoseState): number {
  return Math.max(0.2, pose.haloSpeed);
}

// ============================================================================
// 1. Stylized Faceted Low-Poly Wolf / Fox
// ============================================================================
