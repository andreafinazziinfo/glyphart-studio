import * as THREE from 'three';

// Viewport transform gizmo (moved verbatim from ThreeModelRenderer.ts, Piano v10 Q7).

export type GizmoAxis = 'x' | 'y' | 'z';

export const GIZMO_AXIS_BASE_COLORS: Record<GizmoAxis, number> = {
  x: 0x38bdf8,
  y: 0xa855f7,
  z: 0xf8fafc,
};

export const GIZMO_AXIS_HIGHLIGHT_COLORS: Record<GizmoAxis, number> = {
  x: 0x7dd3fc,
  y: 0xe879f9,
  z: 0xfef08a,
};

export function createViewportGizmo() {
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
