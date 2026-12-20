import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { BuiltInSculptureId } from '../types/studio';
import { logger } from '../utils/logger';
import { makeGlowMat, makeMetalMat, rateFromPose, type ProceduralSculptureInstance } from './sculptures/sculptureKit';
import { buildWolfLowPoly, buildButterflyWings, buildJellyfishBio, buildSharkMech } from './sculptures/creatureSculptures';
import { buildCyberSkull, buildSaturnPlanet, buildDnaHelix, buildSpaceRocket, buildFloatingCrystal, buildCyberEye, buildPulsingHeart } from './sculptures/objectSculptures';

const log = logger.scope('sculpture');


export type { ProceduralSculptureInstance } from './sculptures/sculptureKit';

export const SCULPTURE_LABELS: Record<BuiltInSculptureId, string> = {
  cyber_humanoid: 'Cyber Humanoid (Built-in 3D)',
  wolf_lowpoly: 'Low-Poly Cyber Wolf (3D)',
  butterfly_wings: 'Bio-Luminescent Butterfly (3D)',
  jellyfish_bio: 'Deep-Sea Cyber Jellyfish (3D)',
  shark_mech: 'Mecha Cyber Shark (3D)',
  cyber_skull: 'Cybernetic Halo Skull (3D)',
  saturn_planet: 'Saturn Ring System (3D)',
  dna_helix: 'Double Helix DNA (3D)',
  space_rocket: 'Retro Starship Rocket (3D)',
  floating_crystal: 'Runic Energy Crystals (3D)',
  cyber_eye: 'All-Seeing Cyber Eye (3D)',
  pulsing_heart: 'Beating 3D Heart (3D)',
  ancient_bust: 'Classical Laurel Bust (3D)',
  bonsai_tree: 'Zen Cyber Bonsai (3D)',
  dragon_coil: 'Oriental Cyber Dragon (3D)',
  mech_drone: 'Recon Mech Drone (3D)',
};

function buildAncientBust(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const marbleMat = makeMetalMat(0xf1f5f9, { metalness: 0.32, roughness: 0.28 });
  const plinthMat = makeMetalMat(0xcbd5e1, { metalness: 0.42, roughness: 0.34, flatShading: true });
  const laurelMat = makeGlowMat(0x38bdf8, 0.95, { metalness: 0.55, roughness: 0.2 });
  const goldAccent = makeGlowMat(0xfbbf24, 0.75, { metalness: 0.72, roughness: 0.18 });

  // Fluted Classical Column Plinth
  const plinthBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.12, 16), plinthMat);
  plinthBase.position.y = -0.96;
  group.add(plinthBase);

  const plinthShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.52, 12), plinthMat);
  plinthShaft.position.y = -0.64;
  group.add(plinthShaft);

  const plinthCap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.34, 0.12, 16), plinthMat);
  plinthCap.position.y = -0.34;
  group.add(plinthCap);

  // Draped Classical Shoulders & Toga Chest
  const bustGroup = new THREE.Group();
  bustGroup.position.y = -0.02;
  group.add(bustGroup);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 22), marbleMat);
  chest.position.set(0, -0.06, 0);
  chest.scale.set(1.24, 0.68, 0.68);
  bustGroup.add(chest);

  const togaFold = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.085, 12, 28, Math.PI * 1.15), marbleMat);
  togaFold.position.set(-0.04, -0.04, 0.14);
  togaFold.rotation.set(0.38, 0.12, -0.45);
  bustGroup.add(togaFold);

  // Classical Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.185, 0.34, 20), marbleMat);
  neck.position.set(0, 0.34, -0.02);
  bustGroup.add(neck);

  // Sculpted Classical Head
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.68, 0.02);
  bustGroup.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.32, 28, 26), marbleMat);
  cranium.scale.set(0.86, 1.14, 0.98);
  headPivot.add(cranium);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 18), marbleMat);
  jaw.position.set(0, -0.14, 0.07);
  jaw.scale.set(0.86, 0.92, 0.88);
  headPivot.add(jaw);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.14), marbleMat);
  brow.position.set(0, 0.08, 0.25);
  headPivot.add(brow);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 4), marbleMat);
  nose.position.set(0, -0.01, 0.32);
  nose.rotation.x = 0.28;
  headPivot.add(nose);

  // Sculpted Greco-Roman Curly Hair Crown
  const curlGeo = new THREE.SphereGeometry(0.095, 12, 12);
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI * 0.72 + (i / 10) * Math.PI * 1.44;
    const curl = new THREE.Mesh(curlGeo, marbleMat);
    curl.position.set(Math.sin(a) * 0.27, 0.22 + Math.cos(a * 1.5) * 0.08, Math.cos(a) * 0.25 - 0.04);
    headPivot.add(curl);
  }

  // Laurel Wreath Crown around forehead
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.022, 8, 28), goldAccent);
  wreath.position.set(0, 0.17, 0.0);
  wreath.rotation.x = Math.PI * 0.56;
  headPivot.add(wreath);

  // Floating Illuminated Laurel Halo behind the head
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.74, -0.22);
  bustGroup.add(haloGroup);

  const haloArc = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.018, 10, 48), laurelMat);
  haloGroup.add(haloArc);

  const leafGeo = new THREE.OctahedronGeometry(0.068, 0);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? laurelMat : goldAccent);
    leaf.position.set(Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0);
    leaf.rotation.z = a + 0.55;
    leaf.scale.set(1.6, 0.62, 0.45);
    haloGroup.add(leaf);
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      headPivot.rotation.y = Math.sin(t * 0.65) * 0.14 + pose.headYaw * 0.65;
      headPivot.rotation.x = Math.sin(t * 0.45) * 0.04;
      haloGroup.rotation.z = t * 0.42 * rate;
      haloGroup.position.y = 0.74 + Math.sin(t * 1.6) * 0.03;
    },
  };
}

// ============================================================================
// 13. Stylized Zen Bonsai Tree with Floating Foliage Canopies & Drifting Petals
// ============================================================================
function buildBonsaiTree(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const potMat = makeMetalMat(0x334155, { metalness: 0.65, roughness: 0.35 });
  const rimMat = makeGlowMat(0x38bdf8, 0.55);
  const mossMat = makeMetalMat(0x0f766e, { flatShading: true, metalness: 0.25, roughness: 0.7 });
  const barkMat = makeMetalMat(0x92400e, { flatShading: true, metalness: 0.3, roughness: 0.65 });
  const foliageMat = makeGlowMat(0x34d399, 0.62, { flatShading: true, metalness: 0.25, roughness: 0.35 });
  const blossomMat = makeGlowMat(0xf472b6, 1.1, { flatShading: true });

  // Ceramic Zen dish planter
  const potPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.92),
    new THREE.Vector2(0.48, -0.92),
    new THREE.Vector2(0.62, -0.78),
    new THREE.Vector2(0.66, -0.68),
    new THREE.Vector2(0.58, -0.68),
    new THREE.Vector2(0.52, -0.78),
  ];
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 10), potMat);
  group.add(pot);

  const potTrim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.018, 8, 28), rimMat);
  potTrim.rotation.x = Math.PI * 0.5;
  potTrim.position.y = -0.68;
  group.add(potTrim);

  // Rocky moss mound
  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), mossMat);
  mound.position.set(0, -0.7, 0);
  mound.scale.set(1.15, 0.35, 1.05);
  group.add(mound);

  // Twisted sculpted Bonsai Trunk + 3 asymmetric branches
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, -0.64, 0.04),
    new THREE.Vector3(-0.22, -0.28, 0.1),
    new THREE.Vector3(0.06, 0.06, -0.06),
    new THREE.Vector3(0.2, 0.36, 0.04),
    new THREE.Vector3(0.02, 0.68, 0.0),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 26, 0.082, 8, false), barkMat);
  group.add(trunk);

  const branchCurves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.1, -0.14, 0.06),
      new THREE.Vector3(-0.42, 0.04, 0.14),
      new THREE.Vector3(-0.68, 0.18, 0.08),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.14, 0.18, -0.02),
      new THREE.Vector3(0.46, 0.28, -0.14),
      new THREE.Vector3(0.7, 0.34, -0.06),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.08, 0.42, 0.02),
      new THREE.Vector3(-0.24, 0.56, -0.18),
      new THREE.Vector3(-0.44, 0.64, -0.12),
    ]),
  ];
  for (const bc of branchCurves) {
    const br = new THREE.Mesh(new THREE.TubeGeometry(bc, 16, 0.042, 7, false), barkMat);
    group.add(br);
  }

  // 5 Floating Layered Foliage Canopies
  const canopySpecs = [
    { pos: [0.02, 0.82, 0.0] as const, scale: [0.54, 0.22, 0.46] as const },
    { pos: [-0.68, 0.26, 0.08] as const, scale: [0.46, 0.19, 0.38] as const },
    { pos: [0.7, 0.42, -0.06] as const, scale: [0.44, 0.18, 0.38] as const },
    { pos: [-0.44, 0.72, -0.12] as const, scale: [0.38, 0.16, 0.34] as const },
    { pos: [0.24, 0.66, 0.26] as const, scale: [0.34, 0.15, 0.32] as const },
  ];
  const canopies: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  const canopyGeo = new THREE.IcosahedronGeometry(0.85, 1);
  canopySpecs.forEach((spec, idx) => {
    const mesh = new THREE.Mesh(canopyGeo, idx % 2 === 0 ? foliageMat : blossomMat);
    mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    mesh.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
    group.add(mesh);
    canopies.push({ mesh, baseY: spec.pos[1], phase: idx * 1.15 });
  });

  // 16 Drifting Luminous Petals spiraling downward
  const petalGeo = new THREE.OctahedronGeometry(0.036, 0);
  const petals: Array<{ mesh: THREE.Mesh; angle: number; radius: number; offset: number }> = [];
  for (let i = 0; i < 16; i++) {
    const petal = new THREE.Mesh(petalGeo, i % 3 === 0 ? rimMat : blossomMat);
    petal.scale.set(1.3, 0.35, 0.8);
    group.add(petal);
    petals.push({
      mesh: petal,
      angle: (i / 16) * Math.PI * 2,
      radius: 0.32 + ((i * 29) % 10) * 0.065,
      offset: i / 16,
    });
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      for (const c of canopies) {
        c.mesh.position.y = c.baseY + Math.sin(t * 1.6 * rate + c.phase) * 0.035;
        c.mesh.rotation.y = Math.sin(t * 0.7 + c.phase) * 0.1;
      }

      for (const p of petals) {
        const life = ((t * 0.28 * rate + p.offset) % 1 + 1) % 1;
        const y = 0.9 - life * 1.68;
        const a = p.angle + life * 3.4;
        const r = p.radius + Math.sin(life * Math.PI * 2) * 0.12;
        p.mesh.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        p.mesh.rotation.set(t * 2.1 + p.angle, t * 1.7, t * 1.3);
      }
    },
  };
}

// ============================================================================
// 14. Sinuous Oriental Cyber Dragon Coiled Along a 3D Lissajous Curve
// ============================================================================
function buildDragonCoil(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const scaleMat = makeMetalMat(0x38bdf8, { metalness: 0.72, roughness: 0.2, emissive: 0x0369a1, emissiveIntensity: 0.4 });
  const spineMat = makeGlowMat(0xf43f5e, 1.05, { flatShading: true });
  const goldMat = makeGlowMat(0xfbbf24, 0.95);
  const headMat = makeMetalMat(0xe2e8f0, { metalness: 0.7, roughness: 0.22, flatShading: true });

  const segmentCount = 18;
  const segments: THREE.Group[] = [];

  // Segment 0: Horned Oriental Dragon Head + Whiskers
  const headGroup = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), headMat);
  skull.scale.set(0.95, 0.85, 1.35);
  headGroup.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.28), headMat);
  snout.position.set(0, -0.02, 0.24);
  headGroup.add(snout);

  for (const side of [-1, 1] as const) {
    // Glowing amber eyes
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), goldMat);
    eye.position.set(side * 0.13, 0.06, 0.14);
    headGroup.add(eye);

    // Swept antler horns
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.1, 0.14, 0.0),
      new THREE.Vector3(side * 0.24, 0.3, -0.18),
      new THREE.Vector3(side * 0.3, 0.44, -0.36),
    ]);
    const horn = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 12, 0.024, 7, false), goldMat);
    headGroup.add(horn);

    // Flowing whiskers
    const whiskerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.09, -0.04, 0.34),
      new THREE.Vector3(side * 0.28, -0.08, 0.42),
      new THREE.Vector3(side * 0.46, 0.04, 0.26),
    ]);
    const whisker = new THREE.Mesh(new THREE.TubeGeometry(whiskerCurve, 12, 0.012, 6, false), spineMat);
    headGroup.add(whisker);
  }
  group.add(headGroup);
  segments.push(headGroup);

  // Segments 1 .. 17: Tapered articulated body segments + dorsal spines
  for (let i = 1; i < segmentCount; i++) {
    const u = i / (segmentCount - 1);
    const radius = 0.175 * (1 - u * 0.72);
    const seg = new THREE.Group();

    const body = new THREE.Mesh(new THREE.OctahedronGeometry(radius, 1), scaleMat);
    body.scale.set(1.0, 0.92, 1.35);
    seg.add(body);

    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.38, radius * 1.35, 4), spineMat);
    dorsal.position.set(0, radius * 1.1, 0);
    dorsal.rotation.x = -0.35;
    seg.add(dorsal);

    if (i === segmentCount - 1) {
      // Glowing flame tail tuft
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 5), goldMat);
      tuft.rotation.x = -Math.PI * 0.5;
      tuft.position.z = -0.18;
      seg.add(tuft);
    }

    group.add(seg);
    segments.push(seg);
  }

  // Helper evaluating the 3D coiled Lissajous dragon spine curve
  const evalCurve = (phase: number, out: THREE.Vector3): THREE.Vector3 => {
    out.set(
      Math.sin(phase) * 0.84,
      Math.sin(phase * 1.5) * 0.62,
      Math.cos(phase * 2.0) * 0.66
    );
    return out;
  };

  const posCurr = new THREE.Vector3();
  const posAhead = new THREE.Vector3();

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      const basePhase = t * 1.35 * rate;
      const step = 0.24;

      for (let i = 0; i < segments.length; i++) {
        const p = basePhase - i * step;
        evalCurve(p, posCurr);
        evalCurve(p + 0.08, posAhead);

        const seg = segments[i];
        seg.position.copy(posCurr);
        seg.lookAt(posAhead);
        if (i === 0) {
          seg.rotateY(pose.headYaw * 0.45);
        }
      }
    },
  };
}

// ============================================================================
// 15. Sci-Fi Reconnaissance Mech Drone
// ============================================================================
function buildMechDrone(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const armorMat = makeMetalMat(0xe2e8f0, { metalness: 0.78, roughness: 0.2, flatShading: true });
  const darkMetal = makeMetalMat(0x1e293b, { metalness: 0.82, roughness: 0.28 });
  const cyanGlow = makeGlowMat(0x38bdf8, 1.35);
  const purpleGlow = makeGlowMat(0xa855f7, 0.95);
  const scanConeMat = makeGlowMat(0x38bdf8, 0.75, { transparent: true, opacity: 0.28, side: THREE.DoubleSide });

  const droneRoot = new THREE.Group();
  group.add(droneRoot);

  // Central Armored Core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), armorMat);
  droneRoot.add(core);

  const seamBand = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.032, 10, 32), darkMetal);
  seamBand.rotation.x = Math.PI * 0.5;
  droneRoot.add(seamBand);

  // Glowing Front Scanner Lens + Holographic Scan Cone
  const lensHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 18), darkMetal);
  lensHousing.rotation.x = Math.PI * 0.5;
  lensHousing.position.set(0, 0.02, 0.38);
  droneRoot.add(lensHousing);

  const scannerLens = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 16), cyanGlow);
  scannerLens.position.set(0, 0.02, 0.43);
  scannerLens.scale.set(1, 1, 0.55);
  droneRoot.add(scannerLens);

  const scanCone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.65, 20, 1, true), scanConeMat);
  scanCone.rotation.x = -Math.PI * 0.5;
  scanCone.position.set(0, 0.02, 0.82);
  droneRoot.add(scanCone);

  // 3 Rotating Stabilizer Rings
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.024, 10, 48), cyanGlow);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.02, 10, 48), purpleGlow);
  const ring3 = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.016, 10, 48), armorMat);
  droneRoot.add(ring1, ring2, ring3);

  // 4 Hovering Thruster Pods positioned diagonally
  const thrusterPods: Array<{ pod: THREE.Group; flame: THREE.Mesh; basePos: [number, number, number]; phase: number }> = [];
  const podOffsets: Array<[number, number, number]> = [
    [-0.78, 0.24, 0.52],
    [0.78, 0.24, 0.52],
    [-0.78, -0.12, -0.52],
    [0.78, -0.12, -0.52],
  ];

  podOffsets.forEach((pos, idx) => {
    const pod = new THREE.Group();
    pod.position.set(pos[0], pos[1], pos[2]);

    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.28, 8), darkMetal);
    pod.add(strut);

    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), armorMat);
    cap.position.y = 0.14;
    pod.add(cap);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 20), cyanGlow);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = -0.12;
    pod.add(ring);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.34, 12), cyanGlow);
    flame.rotation.x = Math.PI;
    flame.position.y = -0.32;
    pod.add(flame);

    droneRoot.add(pod);
    thrusterPods.push({ pod, flame, basePos: pos, phase: idx * 1.4 });
  });

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);

      droneRoot.position.y = Math.sin(t * 2.1 * rate) * 0.08;
      droneRoot.rotation.y = Math.sin(t * 0.9) * 0.22 + pose.headYaw * 0.65;
      droneRoot.rotation.x = Math.sin(t * 1.3) * 0.08 - pose.armsRaise * 0.16;

      ring1.rotation.set(t * 1.4 * rate, t * 0.8 * rate, 0);
      ring2.rotation.set(-t * 0.9 * rate, t * 1.35 * rate, 0.4);
      ring3.rotation.set(0.5, -t * 0.75 * rate, t * 1.1 * rate);

      const scanPulse = 0.85 + Math.sin(t * 5.0 * rate) * 0.2;
      scanCone.scale.set(scanPulse, 1, scanPulse);

      for (const tp of thrusterPods) {
        const hover = Math.sin(t * 3.2 * rate + tp.phase) * 0.06;
        tp.pod.position.set(
          tp.basePos[0] * (1 + pose.armsRaise * 0.12),
          tp.basePos[1] + hover,
          tp.basePos[2]
        );
        tp.flame.scale.set(1, 0.75 + Math.abs(Math.sin(t * 18.0 * rate + tp.phase)) * 0.55, 1);
      }
    },
  };
}

// ============================================================================
// Public Factory: createProceduralSculpture
// ============================================================================
export function createProceduralSculpture(id: BuiltInSculptureId): ProceduralSculptureInstance {
  switch (id) {
    case 'wolf_lowpoly':
      return buildWolfLowPoly();
    case 'butterfly_wings':
      return buildButterflyWings();
    case 'jellyfish_bio':
      return buildJellyfishBio();
    case 'shark_mech':
      return buildSharkMech();
    case 'cyber_skull':
      return buildCyberSkull();
    case 'saturn_planet':
      return buildSaturnPlanet();
    case 'dna_helix':
      return buildDnaHelix();
    case 'space_rocket':
      return buildSpaceRocket();
    case 'floating_crystal':
      return buildFloatingCrystal();
    case 'cyber_eye':
      return buildCyberEye();
    case 'pulsing_heart':
      return buildPulsingHeart();
    case 'ancient_bust':
      return buildAncientBust();
    case 'bonsai_tree':
      return buildBonsaiTree();
    case 'dragon_coil':
      return buildDragonCoil();
    case 'mech_drone':
      return buildMechDrone();
    case 'cyber_humanoid':
    default: {
      // cyber_humanoid is rendered by ThreeModelRenderer's articulated humanoid directly;
      // provide a clean non-null fallback if invoked standalone.
      const fallback = new THREE.Group();
      return {
        group: fallback,
        update: () => {},
      };
    }
  }
}

// ============================================================================
// SVG -> 3D Extruder (SVGLoader + ExtrudeGeometry with bevels, normalized to 1.4u)
// ============================================================================
const DEFAULT_FALLBACK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,6 63,36 96,38 70,60 79,92 50,74 21,92 30,60 4,38 37,36" fill="#38bdf8"/></svg>';

interface SvgStrokeSubPath {
  points: THREE.Vector2[];
  strokeWidth: number;
}

interface SvgGeometryInputs {
  filledShapes: THREE.Shape[];
  strokeSubPaths: SvgStrokeSubPath[];
}

function parseSvgShapePaths(svgMarkup: string): THREE.ShapePath[] {
  const trimmed = svgMarkup.trim();
  const markup = trimmed.includes('<svg') ? trimmed : DEFAULT_FALLBACK_SVG;
  const loader = new SVGLoader();
  try {
    return loader.parse(markup).paths;
  } catch (err) {
    log.warn('Invalid SVG markup, using fallback icon', err);
    return loader.parse(DEFAULT_FALLBACK_SVG).paths;
  }
}

function collectSvgGeometryInputs(paths: THREE.ShapePath[]): SvgGeometryInputs {
  // First pass: collect filled shapes (and track open/stroked subpaths as fallback for stroke-only icons)
  const filledShapes: THREE.Shape[] = [];
  const strokeSubPaths: SvgStrokeSubPath[] = [];

  for (const path of paths) {
    const style = (path.userData as { style?: Record<string, unknown> } | undefined)?.style;
    const fill = typeof style?.fill === 'string' ? style.fill : undefined;
    const fillOpacity = typeof style?.fillOpacity === 'number' ? style.fillOpacity : 1;
    const stroke = typeof style?.stroke === 'string' ? style.stroke : undefined;
    const strokeWidth =
      typeof style?.strokeWidth === 'number' && style.strokeWidth > 0 ? style.strokeWidth : 2;

    if (fill !== 'none' && fillOpacity > 0) {
      const shapes = path.toShapes();
      for (const shape of shapes) {
        filledShapes.push(shape);
      }
    }

    if (stroke && stroke !== 'none') {
      for (const subPath of path.subPaths) {
        const pts = subPath.getPoints(12);
        if (pts.length >= 2) {
          strokeSubPaths.push({ points: pts, strokeWidth });
        }
      }
    }
  }

  return { filledShapes, strokeSubPaths };
}

function measureSvgBounds2D(
  filledShapes: THREE.Shape[],
  strokeSubPaths: SvgStrokeSubPath[]
): { minX: number; maxX: number; minY: number; maxY: number } {
  // Measure raw 2D bounding box so extrudeDepth & bevel stay crisp regardless of SVG viewBox scale
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const expandPoint = (p: THREE.Vector2) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  };

  for (const shape of filledShapes) {
    for (const p of shape.getPoints(12)) expandPoint(p);
  }
  if (filledShapes.length === 0) {
    for (const st of strokeSubPaths) {
      for (const p of st.points) expandPoint(p);
    }
  }

  return { minX, maxX, minY, maxY };
}

function populateExtrudedSvgGroup(
  innerGroup: THREE.Group,
  filledShapes: THREE.Shape[],
  strokeSubPaths: SvgStrokeSubPath[],
  rawDepth: number,
  rawMaxDim: number,
  sharedMat: THREE.MeshStandardMaterial
): void {
  const bevelThickness = Math.min(rawDepth * 0.22, rawMaxDim * 0.022);
  const bevelSize = rawMaxDim * 0.014;

  if (filledShapes.length > 0) {
    for (let i = 0; i < filledShapes.length; i++) {
      const geo = new THREE.ExtrudeGeometry(filledShapes[i], {
        depth: rawDepth,
        bevelEnabled: true,
        bevelThickness,
        bevelSize,
        bevelSegments: 3,
        curveSegments: 12,
      });
      const mesh = new THREE.Mesh(geo, sharedMat);
      // Slight z-offset between stacked layers prevents z-fighting on overlapping SVG fills
      mesh.position.z = i * (rawMaxDim * 0.0008);
      innerGroup.add(mesh);
    }
    return;
  }

  // Stroke-only SVG icon (e.g. Lucide / outline icon): build 3D extruded tubes along each subpath
  for (const st of strokeSubPaths) {
    const pts3 = st.points.map((p) => new THREE.Vector3(p.x, p.y, 0));
    if (pts3.length < 2) continue;
    const curve = new THREE.CatmullRomCurve3(pts3);
    const radius = Math.max(st.strokeWidth * 0.5, rawMaxDim * 0.028);
    const tubeGeo = new THREE.TubeGeometry(curve, Math.max(12, pts3.length * 2), radius, 10, false);
    tubeGeo.scale(1, 1, Math.max(0.6, rawDepth / (radius * 2)));
    innerGroup.add(new THREE.Mesh(tubeGeo, sharedMat));
  }
}

export function buildSvgExtrudedGroup(
  svgMarkup: string,
  extrudeDepth: number,
  color: string,
  roughness: number,
  metalness: number,
  wireframe: boolean,
  emissive: boolean
): THREE.Group {
  const outerGroup = new THREE.Group();

  const makeMaterial = () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness,
      metalness,
      wireframe,
      emissive: emissive ? new THREE.Color(color) : new THREE.Color(0x000000),
      emissiveIntensity: emissive ? 0.78 : 0,
      side: THREE.DoubleSide,
    });

  const paths = parseSvgShapePaths(svgMarkup);
  const { filledShapes, strokeSubPaths } = collectSvgGeometryInputs(paths);
  const { minX, maxX, minY, maxY } = measureSvgBounds2D(filledShapes, strokeSubPaths);

  // Fallback geometry if SVG contained no valid vector paths
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    const fallbackMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), makeMaterial());
    outerGroup.add(fallbackMesh);
    return outerGroup;
  }

  const rawMaxDim = Math.max(maxX - minX, maxY - minY, 0.001);
  const targetSize = 1.4;
  const approxScale = targetSize / rawMaxDim;
  const clampedWorldDepth = Math.max(0.03, Math.min(1.6, Number.isFinite(extrudeDepth) ? extrudeDepth : 0.22));
  const rawDepth = clampedWorldDepth / approxScale;

  const innerGroup = new THREE.Group();
  const sharedMat = makeMaterial();
  populateExtrudedSvgGroup(innerGroup, filledShapes, strokeSubPaths, rawDepth, rawMaxDim, sharedMat);

  if (innerGroup.children.length === 0) {
    sharedMat.dispose();
    const fallbackMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), makeMaterial());
    outerGroup.add(fallbackMesh);
    return outerGroup;
  }

  // Flip Y axis (SVG +Y is down, Three.js +Y is up) and normalize into a 1.4-unit bounding box
  innerGroup.scale.set(1, -1, 1);
  innerGroup.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(innerGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const normScale = targetSize / maxDim;

  innerGroup.scale.set(normScale, -normScale, normScale);
  innerGroup.position.set(
    -center.x * normScale,
    -center.y * normScale,
    -center.z * normScale
  );

  outerGroup.add(innerGroup);
  return outerGroup;
}
