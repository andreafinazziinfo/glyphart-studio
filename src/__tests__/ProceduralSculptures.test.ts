// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildSvgExtrudedGroup, createProceduralSculpture, SCULPTURE_LABELS } from '../engine/ProceduralSculptures';
import { SCULPTURE_CATALOG, SVG_3D_ICONS } from '../data/assetLibrary';
import { SCULPTURE_IDS } from '../utils/configValidation';
import type { HumanoidPoseState } from '../types/studio';
import { DEFAULT_CONFIG } from '../data/presets';

const pose: HumanoidPoseState = { ...DEFAULT_CONFIG.pose };

function stats(group: THREE.Object3D) {
  let meshes = 0;
  let vertices = 0;
  let nonFinite = 0;
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) {
      meshes += 1;
      const pos = (m.geometry as THREE.BufferGeometry | undefined)?.getAttribute('position');
      if (pos) {
        vertices += pos.count;
        for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) nonFinite += 1;
      }
    }
  });
  const box = new THREE.Box3().setFromObject(group);
  return { meshes, vertices, nonFinite, box };
}

const proceduralIds = SCULPTURE_IDS.filter((id) => id !== 'cyber_humanoid');

describe('ProceduralSculptures', () => {
  it('every sculpture id in the catalog has a label and is a valid config id', () => {
    for (const item of SCULPTURE_CATALOG) {
      expect(SCULPTURE_LABELS[item.id]).toBeTruthy();
      expect(SCULPTURE_IDS).toContain(item.id);
    }
  });

  it.each(proceduralIds)('%s builds finite, non-empty geometry of sane size', (id) => {
    const inst = createProceduralSculpture(id);
    const s = stats(inst.group);
    expect(s.meshes).toBeGreaterThan(0);
    expect(s.vertices).toBeGreaterThan(8);
    expect(s.nonFinite).toBe(0);
    const size = s.box.getSize(new THREE.Vector3());
    expect(Number.isFinite(size.x + size.y + size.z)).toBe(true);
    expect(size.length()).toBeGreaterThan(0.2);
    expect(size.length()).toBeLessThan(40);
  });

  it.each(proceduralIds)('%s animates over time without producing NaN transforms', (id) => {
    const inst = createProceduralSculpture(id);
    for (const [t, dt] of [[0, 0], [0.016, 0.016], [3.3, 0.5], [120, 1 / 60]] as const) {
      inst.update(t, dt, pose);
    }
    inst.group.updateMatrixWorld(true);
    const s = stats(inst.group);
    expect(s.nonFinite).toBe(0);
    inst.group.traverse((o) => {
      for (const v of [...o.position.toArray(), ...o.rotation.toArray().slice(0, 3), ...o.scale.toArray()]) {
        expect(Number.isFinite(v as number)).toBe(true);
      }
    });
  });

  it('is deterministic: two instances at the same time have identical bounding boxes', () => {
    for (const id of proceduralIds) {
      const a = createProceduralSculpture(id);
      const b = createProceduralSculpture(id);
      a.update(1.5, 0.016, pose);
      b.update(1.5, 0.016, pose);
      expect(new THREE.Box3().setFromObject(a.group).equals(new THREE.Box3().setFromObject(b.group))).toBe(true);
    }
  });

  it('cyber_humanoid has an empty fallback group (rendered by the 3D renderer)', () => {
    const inst = createProceduralSculpture('cyber_humanoid');
    expect(inst.group.children).toHaveLength(0);
    expect(() => inst.update(1, 0.016, pose)).not.toThrow();
  });
});

describe('buildSvgExtrudedGroup', () => {
  it('extrudes every catalog SVG icon into a normalised, finite group', () => {
    for (const icon of SVG_3D_ICONS) {
      const group = buildSvgExtrudedGroup(icon.svgMarkup, 0.4, icon.color, 0.4, 0.2, false, true);
      const s = stats(group);
      expect(s.meshes, icon.name).toBeGreaterThan(0);
      expect(s.nonFinite, icon.name).toBe(0);
      const size = s.box.getSize(new THREE.Vector3());
      expect(Math.max(size.x, size.y), icon.name).toBeLessThan(6);
      expect(Math.max(size.x, size.y), icon.name).toBeGreaterThan(0.2);
    }
  });

  it('falls back to the default star for non-SVG markup', () => {
    const group = buildSvgExtrudedGroup('not an svg', 0.3, '#ff00ff', 0.5, 0.1, true, false);
    expect(stats(group).meshes).toBeGreaterThan(0);
  });

  it('honours wireframe and emissive flags on the generated materials', () => {
    const group = buildSvgExtrudedGroup(SVG_3D_ICONS[0].svgMarkup, 0.3, '#00ff00', 0.5, 0.1, true, true);
    let checked = 0;
    group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'wireframe' in m) {
        expect(m.wireframe).toBe(true);
        expect(m.emissiveIntensity).toBeGreaterThan(0);
        checked += 1;
      }
    });
    expect(checked).toBeGreaterThan(0);
  });
});
