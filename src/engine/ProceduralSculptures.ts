import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { BuiltInSculptureId, HumanoidPoseState } from '../types/studio';
import { logger } from '../utils/logger';

const log = logger.scope('sculpture');

export interface ProceduralSculptureInstance {
  group: THREE.Group;
  update: (t: number, dt: number, pose: HumanoidPoseState) => void;
}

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

function makeMetalMat(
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

function makeGlowMat(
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

function rateFromPose(pose: HumanoidPoseState): number {
  return Math.max(0.2, pose.haloSpeed);
}

// ============================================================================
// 1. Stylized Faceted Low-Poly Wolf / Fox
// ============================================================================
function buildWolfLowPoly(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const furLight = makeMetalMat(0xdbeafe, { flatShading: true, metalness: 0.55, roughness: 0.32 });
  const furMid = makeMetalMat(0x94a3b8, { flatShading: true, metalness: 0.62, roughness: 0.28 });
  const furDark = makeMetalMat(0x1e293b, { flatShading: true, metalness: 0.7, roughness: 0.25 });
  const eyeGlow = makeGlowMat(0x38bdf8, 1.35, { flatShading: true });
  const collarGlow = makeGlowMat(0xa855f7, 0.7, { flatShading: true });

  const bodyRoot = new THREE.Group();
  bodyRoot.position.set(0, 0.08, 0);
  group.add(bodyRoot);

  // Broad faceted chest + tapered waist + haunches
  const chest = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), furLight);
  chest.position.set(0, 0.12, 0.28);
  chest.scale.set(0.95, 0.96, 1.18);
  bodyRoot.add(chest);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.78, 6), furMid);
  spine.rotation.x = Math.PI * 0.5;
  spine.position.set(0, 0.1, -0.1);
  spine.scale.set(0.96, 1.0, 0.88);
  bodyRoot.add(spine);

  const haunch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), furMid);
  haunch.position.set(0, 0.08, -0.46);
  haunch.scale.set(0.92, 0.94, 1.15);
  bodyRoot.add(haunch);

  // Mane / ruff facets around chest
  const ruff = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.42, 6), furLight);
  ruff.position.set(0, 0.24, 0.48);
  ruff.rotation.x = Math.PI * 0.34;
  bodyRoot.add(ruff);

  // Cyber collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 6, 8), collarGlow);
  collar.position.set(0, 0.34, 0.54);
  collar.rotation.x = Math.PI * 0.35;
  bodyRoot.add(collar);

  // Neck + Sculpted Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.46, 0.62);
  bodyRoot.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.38, 6), furLight);
  neck.position.set(0, -0.1, -0.06);
  neck.rotation.x = 0.36;
  headPivot.add(neck);

  const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.27, 0), furLight);
  cranium.position.set(0, 0.08, 0.12);
  cranium.scale.set(1.02, 0.92, 1.16);
  headPivot.add(cranium);

  const cheekLeft = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 4), furLight);
  cheekLeft.position.set(-0.22, 0.0, 0.08);
  cheekLeft.rotation.set(0.1, 0.2, 1.15);
  headPivot.add(cheekLeft);

  const cheekRight = cheekLeft.clone();
  cheekRight.position.x = 0.22;
  cheekRight.rotation.set(0.1, -0.2, -1.15);
  headPivot.add(cheekRight);

  // Snout + nose
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.46, 5), furLight);
  snout.position.set(0, 0.02, 0.44);
  snout.rotation.x = Math.PI * 0.52;
  snout.scale.set(1.0, 1.0, 0.8);
  headPivot.add(snout);

  const lowerJaw = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 4), furMid);
  lowerJaw.position.set(0, -0.07, 0.36);
  lowerJaw.rotation.x = Math.PI * 0.56;
  headPivot.add(lowerJaw);

  const nose = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), furDark);
  nose.position.set(0, 0.04, 0.67);
  headPivot.add(nose);

  // Pointed triangular ears with glowing inner accents
  const makeEar = (side: -1 | 1) => {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * 0.16, 0.34, 0.06);
    earGroup.rotation.set(-0.15, side * 0.18, -side * 0.22);

    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 4), furMid);
    earGroup.add(outer);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), eyeGlow);
    inner.position.set(0, -0.02, 0.04);
    earGroup.add(inner);

    return earGroup;
  };
  const leftEar = makeEar(-1);
  const rightEar = makeEar(1);
  headPivot.add(leftEar, rightEar);

  // Glowing cyan slanted visor eyes
  const makeEye = (side: -1 | 1) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.05), eyeGlow);
    eye.position.set(side * 0.145, 0.12, 0.31);
    eye.rotation.set(0.08, side * 0.42, -side * 0.24);
    return eye;
  };
  headPivot.add(makeEye(-1), makeEye(1));

  // 4 Articulated Trotting Legs
  const makeLeg = (x: number, y: number, z: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, y, z);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.44, 5), furMid);
    upper.position.set(0, -0.2, 0);
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    hip.add(knee);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.055, 0.42, 5), furLight);
    lower.position.set(0, -0.2, 0.02);
    knee.add(lower);

    const paw = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08, 0), furDark);
    paw.position.set(0, -0.42, 0.06);
    paw.scale.set(1.0, 0.6, 1.35);
    knee.add(paw);

    bodyRoot.add(hip);
    return { hip, knee };
  };

  const frontLeft = makeLeg(-0.24, -0.05, 0.36);
  const frontRight = makeLeg(0.24, -0.05, 0.36);
  const backLeft = makeLeg(-0.22, -0.06, -0.48);
  const backRight = makeLeg(0.22, -0.06, -0.48);

  // Wagging bushy low-poly tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.14, -0.68);
  bodyRoot.add(tailPivot);

  const tailBase = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.46, 5), furMid);
  tailBase.position.set(0, 0.14, -0.18);
  tailBase.rotation.x = -0.82;
  tailPivot.add(tailBase);

  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.44, 5), furLight);
  tailTip.position.set(0, 0.34, -0.46);
  tailTip.rotation.x = -2.18;
  tailPivot.add(tailTip);

  // Rotate slightly so profile reads immediately on load
  group.rotation.y = -0.42;

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      const stride = t * 4.6 * rate;

      // Diagonal trotting gait
      const fl = Math.sin(stride);
      const fr = Math.sin(stride + Math.PI);
      const bl = Math.sin(stride + Math.PI + 0.2);
      const br = Math.sin(stride + 0.2);

      frontLeft.hip.rotation.x = fl * 0.48;
      frontLeft.knee.rotation.x = Math.max(0, -fl) * 0.55;
      frontRight.hip.rotation.x = fr * 0.48;
      frontRight.knee.rotation.x = Math.max(0, -fr) * 0.55;

      backLeft.hip.rotation.x = bl * 0.46;
      backLeft.knee.rotation.x = -Math.max(0, bl) * 0.45;
      backRight.hip.rotation.x = br * 0.46;
      backRight.knee.rotation.x = -Math.max(0, br) * 0.45;

      // Subtle trot bounce & spine pitch
      bodyRoot.position.y = 0.08 + Math.abs(Math.sin(stride)) * 0.08;
      bodyRoot.rotation.x = Math.cos(stride * 2) * 0.03;

      // Alert head tracking + ear twitch
      headPivot.rotation.y = Math.sin(t * 1.1) * 0.24 + pose.headYaw * 0.7;
      headPivot.rotation.x = Math.sin(t * 1.8) * 0.08 - pose.armsRaise * 0.18;
      leftEar.rotation.z = 0.22 + Math.sin(t * 3.1) * 0.08;
      rightEar.rotation.z = -0.22 - Math.sin(t * 2.7 + 0.5) * 0.08;

      // Energetic wagging tail
      tailPivot.rotation.y = Math.sin(t * 5.6 * rate) * 0.48;
      tailPivot.rotation.x = 0.1 + Math.cos(t * 2.8 * rate) * 0.12;
    },
  };
}

// ============================================================================
// 2. Bio-Luminescent Monarch / Cyber Butterfly
// ============================================================================
function buildButterflyWings(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const bodyMat = makeMetalMat(0xe2e8f0, { metalness: 0.7, roughness: 0.2, emissive: 0x38bdf8, emissiveIntensity: 0.25 });
  const foreWingMat = makeGlowMat(0x38bdf8, 0.72, { metalness: 0.45, roughness: 0.18, side: THREE.DoubleSide });
  const hindWingMat = makeGlowMat(0xa855f7, 0.68, { metalness: 0.48, roughness: 0.2, side: THREE.DoubleSide });
  const veinMat = makeGlowMat(0xf8fafc, 1.15, { metalness: 0.6, roughness: 0.15 });
  const spotMat = makeGlowMat(0xf43f5e, 1.25);

  const hoverGroup = new THREE.Group();
  hoverGroup.rotation.x = 0.28;
  group.add(hoverGroup);

  // Glowing body (head, thorax, segmented abdomen)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18), bodyMat);
  head.position.set(0, 0.36, 0.05);
  hoverGroup.add(head);

  const thorax = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.26, 12, 18), bodyMat);
  thorax.position.set(0, 0.12, 0);
  hoverGroup.add(thorax);

  const abdomen = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.48, 12, 18), bodyMat);
  abdomen.position.set(0, -0.34, -0.02);
  hoverGroup.add(abdomen);

  // Curved glowing antennae
  for (const side of [-1, 1] as const) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.04, 0.43, 0.06),
      new THREE.Vector3(side * 0.16, 0.68, 0.14),
      new THREE.Vector3(side * 0.3, 0.84, 0.18),
    ]);
    const ant = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.014, 8, false), veinMat);
    hoverGroup.add(ant);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), veinMat);
    tip.position.set(side * 0.3, 0.84, 0.18);
    hoverGroup.add(tip);
  }

  // Sculpted upper forewing Shape (positive X side)
  const foreShape = new THREE.Shape();
  foreShape.moveTo(0, 0.12);
  foreShape.bezierCurveTo(0.28, 0.65, 0.92, 0.96, 1.18, 0.68);
  foreShape.bezierCurveTo(1.32, 0.5, 1.15, 0.08, 0.86, -0.08);
  foreShape.bezierCurveTo(0.54, -0.22, 0.2, -0.1, 0, -0.04);
  foreShape.closePath();

  const foreGeo = new THREE.ExtrudeGeometry(foreShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 16,
  });

  // Sculpted lower hindwing Shape
  const hindShape = new THREE.Shape();
  hindShape.moveTo(0, -0.05);
  hindShape.bezierCurveTo(0.32, -0.08, 0.78, -0.2, 0.82, -0.52);
  hindShape.bezierCurveTo(0.84, -0.78, 0.48, -0.96, 0.28, -0.82);
  hindShape.bezierCurveTo(0.14, -0.72, 0.05, -0.44, 0, -0.25);
  hindShape.closePath();

  const hindGeo = new THREE.ExtrudeGeometry(hindShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 14,
  });

  const makeWingSide = (side: -1 | 1) => {
    const upperPivot = new THREE.Group();
    upperPivot.position.set(side * 0.06, 0.16, 0);

    const upperInner = new THREE.Group();
    upperInner.scale.x = side;
    const foreMesh = new THREE.Mesh(foreGeo, foreWingMat);
    upperInner.add(foreMesh);

    // Iridescent wing-vein ridges + glowing eye-spot
    const vein1 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.022, 0.055), veinMat);
    vein1.position.set(0.56, 0.36, 0.014);
    vein1.rotation.z = 0.42;
    upperInner.add(vein1);

    const vein2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.018, 0.055), veinMat);
    vein2.position.set(0.48, 0.12, 0.014);
    vein2.rotation.z = 0.12;
    upperInner.add(vein2);

    const eyeSpot = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 10, 24), spotMat);
    eyeSpot.position.set(0.78, 0.42, 0.028);
    upperInner.add(eyeSpot);

    const eyeCore = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), veinMat);
    eyeCore.position.set(0.78, 0.42, 0.028);
    upperInner.add(eyeCore);

    upperPivot.add(upperInner);
    hoverGroup.add(upperPivot);

    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(side * 0.05, 0.05, -0.02);

    const lowerInner = new THREE.Group();
    lowerInner.scale.x = side;
    const hindMesh = new THREE.Mesh(hindGeo, hindWingMat);
    lowerInner.add(hindMesh);

    const hindSpot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), veinMat);
    hindSpot.position.set(0.46, -0.5, 0.024);
    lowerInner.add(hindSpot);

    lowerPivot.add(lowerInner);
    hoverGroup.add(lowerPivot);

    return { upperPivot, lowerPivot };
  };

  const rightWing = makeWingSide(1);
  const leftWing = makeWingSide(-1);

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      const flap = Math.sin(t * 5.0 * rate);
      const hindFlap = Math.sin(t * 5.0 * rate - 0.35);
      const spreadBias = pose.armsRaise * 0.35;

      rightWing.upperPivot.rotation.y = -(0.22 + flap * 0.72 + spreadBias);
      leftWing.upperPivot.rotation.y = 0.22 + flap * 0.72 + spreadBias;

      rightWing.lowerPivot.rotation.y = -(0.18 + hindFlap * 0.58 + spreadBias * 0.8);
      leftWing.lowerPivot.rotation.y = 0.18 + hindFlap * 0.58 + spreadBias * 0.8;

      hoverGroup.position.y = Math.cos(t * 5.0 * rate) * 0.09;
      hoverGroup.rotation.x = 0.28 + Math.sin(t * 2.5 * rate) * 0.08;
      hoverGroup.rotation.z = pose.torsoTwist * 0.28;
    },
  };
}

// ============================================================================
// 3. Pulsing Deep-Sea Bio-Luminescent Jellyfish
// ============================================================================
function buildJellyfishBio(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const bellMat = makeGlowMat(0x38bdf8, 0.65, {
    metalness: 0.2,
    roughness: 0.15,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const coreMat = makeGlowMat(0xf43f5e, 1.1, { metalness: 0.25, roughness: 0.2 });
  const rimMat = makeGlowMat(0xa855f7, 0.95, { metalness: 0.3, roughness: 0.2 });
  const tentacleMat = makeGlowMat(0x67e8f9, 0.85, { metalness: 0.25, roughness: 0.25 });

  const jellyRoot = new THREE.Group();
  jellyRoot.position.set(0, 0.25, 0);
  group.add(jellyRoot);

  // Umbrella bell via LatheGeometry
  const bellPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.62),
    new THREE.Vector2(0.24, 0.58),
    new THREE.Vector2(0.5, 0.44),
    new THREE.Vector2(0.68, 0.22),
    new THREE.Vector2(0.75, 0.02),
    new THREE.Vector2(0.69, -0.06),
    new THREE.Vector2(0.58, -0.02),
  ];
  const bellGroup = new THREE.Group();
  const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(bellPoints, 32), bellMat);
  bellGroup.add(bellMesh);

  // Bioluminescent radial ribs + rim ring
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.028, 10, 36), rimMat);
  rimRing.rotation.x = Math.PI * 0.5;
  rimRing.position.y = -0.02;
  bellGroup.add(rimRing);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.012, 8, 24, Math.PI * 0.55), rimMat);
    rib.position.y = 0.14;
    rib.rotation.y = a;
    rib.rotation.z = 0.22;
    bellGroup.add(rib);
  }

  // Glowing inner bioluminescent organ core
  const innerCore = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 18), coreMat);
  innerCore.position.set(0, 0.22, 0);
  innerCore.scale.set(1.0, 0.85, 1.0);
  bellGroup.add(innerCore);
  jellyRoot.add(bellGroup);

  // 12 Sinuous Multi-Segment Tentacles (8 outer long + 4 inner frilly oral arms)
  interface TentacleChain {
    segments: THREE.Group[];
    angle: number;
    phase: number;
    isInner: boolean;
  }
  const tentacles: TentacleChain[] = [];
  const totalTentacles = 12;

  for (let i = 0; i < totalTentacles; i++) {
    const isInner = i >= 8;
    const idx = isInner ? i - 8 : i;
    const count = isInner ? 4 : 8;
    const angle = (idx / count) * Math.PI * 2 + (isInner ? 0.35 : 0);
    const radius = isInner ? 0.2 : 0.54;
    const segCount = isInner ? 5 : 6;
    const segLen = isInner ? 0.21 : 0.24;

    const segments: THREE.Group[] = [];
    let parent: THREE.Object3D = jellyRoot;

    for (let s = 0; s < segCount; s++) {
      const segPivot = new THREE.Group();
      if (s === 0) {
        segPivot.position.set(Math.cos(angle) * radius, -0.02, Math.sin(angle) * radius);
      } else {
        segPivot.position.set(0, -segLen, 0);
      }
      const rTop = (isInner ? 0.042 : 0.026) * (1 - s * 0.12);
      const rBot = Math.max(0.008, rTop * 0.78);
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBot, segLen, 8),
        isInner ? rimMat : tentacleMat
      );
      mesh.position.y = -segLen * 0.5;
      segPivot.add(mesh);

      parent.add(segPivot);
      parent = segPivot;
      segments.push(segPivot);
    }

    tentacles.push({
      segments,
      angle,
      phase: i * 0.72,
      isInner,
    });
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      const p = t * 2.5 * rate;
      const pulse = Math.sin(p);
      const radialScale = 1.0 + pulse * 0.16;
      const heightScale = 1.0 - pulse * 0.14;

      bellGroup.scale.set(radialScale, heightScale, radialScale);
      innerCore.scale.setScalar(0.92 + Math.max(0, -pulse) * 0.22);
      jellyRoot.position.y = 0.28 + Math.sin(p - 0.8) * 0.16;
      jellyRoot.rotation.z = Math.sin(t * 0.9) * 0.12 + pose.torsoTwist * 0.25;

      for (const tentacle of tentacles) {
        const dirX = Math.cos(tentacle.angle);
        const dirZ = Math.sin(tentacle.angle);
        for (let s = 0; s < tentacle.segments.length; s++) {
          const wave = Math.sin(t * 3.1 * rate - s * 0.65 + tentacle.phase);
          const sway = Math.cos(t * 2.2 * rate - s * 0.5 + tentacle.phase);
          const amp = (tentacle.isInner ? 0.24 : 0.28) * (0.6 + s * 0.14);
          tentacle.segments[s].rotation.x = wave * amp * dirZ + sway * amp * 0.45;
          tentacle.segments[s].rotation.z = -wave * amp * dirX + Math.sin(p) * 0.08 * (s === 0 ? 1 : 0);
        }
      }
    },
  };
}

// ============================================================================
// 4. Sleek Cyber Shark with Sinusoidal Body & Tail Undulation
// ============================================================================
function buildSharkMech(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const hullMat = makeMetalMat(0xcbd5e1, { metalness: 0.76, roughness: 0.2 });
  const darkArmor = makeMetalMat(0x1e293b, { metalness: 0.72, roughness: 0.26 });
  const finMat = makeMetalMat(0x64748b, { metalness: 0.7, roughness: 0.22 });
  const cyanGlow = makeGlowMat(0x38bdf8, 1.25);

  const swimRoot = new THREE.Group();
  group.add(swimRoot);

  // Segment 0: Head & Nose
  const headSeg = new THREE.Group();
  headSeg.position.set(0, 0, 0.58);
  swimRoot.add(headSeg);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.64, 10), hullMat);
  snout.rotation.x = Math.PI * 0.5;
  snout.position.set(0, 0.02, 0.24);
  snout.scale.set(1.05, 1.0, 0.78);
  headSeg.add(snout);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.34), darkArmor);
  jaw.position.set(0, -0.09, 0.14);
  headSeg.add(jaw);

  // Glowing visor eyes & gill slits
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.12), cyanGlow);
    eye.position.set(side * 0.18, 0.04, 0.14);
    eye.rotation.y = side * 0.25;
    headSeg.add(eye);

    for (let g = 0; g < 3; g++) {
      const gill = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.018), cyanGlow);
      gill.position.set(side * 0.24, -0.01, -0.08 - g * 0.06);
      headSeg.add(gill);
    }
  }

  // Segment 1: Front Torso + Dorsal Fin + Swept Pectoral Fins
  const seg1 = new THREE.Group();
  seg1.position.set(0, 0, 0.2);
  swimRoot.add(seg1);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.56, 12), hullMat);
  chest.rotation.x = Math.PI * 0.5;
  chest.scale.set(0.95, 1.0, 1.08);
  seg1.add(chest);

  const bellyStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.52), cyanGlow);
  bellyStrip.position.set(0, -0.24, 0);
  seg1.add(bellyStrip);

  // Tall swept Dorsal Fin
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.lineTo(0.26, 0);
  dorsalShape.bezierCurveTo(0.12, 0.24, 0.02, 0.44, -0.18, 0.52);
  dorsalShape.bezierCurveTo(-0.08, 0.26, -0.06, 0.12, 0, 0);
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  const dorsalFin = new THREE.Mesh(dorsalGeo, finMat);
  dorsalFin.rotation.y = Math.PI * 0.5;
  dorsalFin.position.set(-0.015, 0.22, 0.1);
  seg1.add(dorsalFin);

  // Swept Pectoral Fins
  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.lineTo(0.68, -0.24);
  pecShape.lineTo(0.42, -0.34);
  pecShape.lineTo(-0.08, -0.16);
  pecShape.closePath();
  const pecGeo = new THREE.ExtrudeGeometry(pecShape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  for (const side of [-1, 1] as const) {
    const pecWrap = new THREE.Group();
    pecWrap.position.set(side * 0.2, -0.12, 0.12);
    pecWrap.rotation.set(Math.PI * 0.48, 0, side * -0.18);
    pecWrap.scale.x = side;
    const pec = new THREE.Mesh(pecGeo, finMat);
    pecWrap.add(pec);
    seg1.add(pecWrap);
  }

  // Segment 2: Mid Body
  const seg2 = new THREE.Group();
  seg2.position.set(0, 0, -0.26);
  seg1.add(seg2);

  const midBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.48, 12), hullMat);
  midBody.rotation.x = Math.PI * 0.5;
  midBody.position.z = -0.22;
  seg2.add(midBody);

  // Segment 3: Rear Peduncle + Pelvic Fins
  const seg3 = new THREE.Group();
  seg3.position.set(0, 0, -0.44);
  seg2.add(seg3);

  const rearBody = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.08, 0.46, 10), darkArmor);
  rearBody.rotation.x = Math.PI * 0.5;
  rearBody.position.z = -0.2;
  seg3.add(rearBody);

  const smallDorsal = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), finMat);
  smallDorsal.position.set(0, 0.14, -0.22);
  smallDorsal.rotation.x = -0.4;
  seg3.add(smallDorsal);

  // Segment 4: Crescent Caudal Tail Fin
  const tailSeg = new THREE.Group();
  tailSeg.position.set(0, 0, -0.42);
  seg3.add(tailSeg);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.08);
  tailShape.lineTo(-0.46, 0.52);
  tailShape.lineTo(-0.22, 0.02);
  tailShape.lineTo(-0.36, -0.34);
  tailShape.lineTo(0, -0.08);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  const tailFin = new THREE.Mesh(tailGeo, finMat);
  tailFin.rotation.y = Math.PI * 0.5;
  tailFin.position.set(-0.012, 0, 0);
  tailSeg.add(tailFin);

  const tailEdge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.54, 0.03), cyanGlow);
  tailEdge.position.set(0, 0.24, -0.22);
  tailEdge.rotation.x = 0.65;
  tailSeg.add(tailEdge);

  group.rotation.y = -0.55;

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      const w = t * 4.2 * rate;

      headSeg.rotation.y = Math.sin(w) * 0.1 + pose.headYaw * 0.35;
      seg1.rotation.y = Math.sin(w - 0.5) * 0.14;
      seg2.rotation.y = Math.sin(w - 1.1) * 0.24;
      seg3.rotation.y = Math.sin(w - 1.7) * 0.34;
      tailSeg.rotation.y = Math.sin(w - 2.3) * 0.48;

      swimRoot.position.x = Math.sin(w - 0.4) * 0.08;
      swimRoot.rotation.z = Math.sin(w) * 0.07 + pose.torsoTwist * 0.2;
      swimRoot.rotation.x = -pose.armsRaise * 0.18;
    },
  };
}

// ============================================================================
// 5. Sculpted Cybernetic Skull with Hollow Sockets & Orbital Halo
// ============================================================================
function buildCyberSkull(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const boneMat = makeMetalMat(0xe2e8f0, { metalness: 0.62, roughness: 0.26 });
  const plateMat = makeMetalMat(0x94a3b8, { metalness: 0.78, roughness: 0.2 });
  const socketMat = makeMetalMat(0x090d16, { metalness: 0.3, roughness: 0.85 });
  const visorGlow = makeGlowMat(0x38bdf8, 1.45);
  const haloGlow = makeGlowMat(0xa855f7, 0.95);

  const skullRoot = new THREE.Group();
  skullRoot.position.set(0, 0.06, 0);
  group.add(skullRoot);

  // Cranium dome
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.56, 28, 24), boneMat);
  cranium.position.set(0, 0.22, -0.04);
  cranium.scale.set(0.92, 1.04, 1.08);
  skullRoot.add(cranium);

  // Brow ridge & cyber temple plates
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.13, 0.28), plateMat);
  brow.position.set(0, 0.24, 0.42);
  skullRoot.add(brow);

  for (const side of [-1, 1] as const) {
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.44), plateMat);
    temple.position.set(side * 0.5, 0.18, -0.04);
    skullRoot.add(temple);

    // Sculpted cheekbone ridges
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.34), boneMat);
    cheek.position.set(side * 0.34, -0.08, 0.34);
    cheek.rotation.set(0.12, side * 0.35, -side * 0.18);
    skullRoot.add(cheek);

    // Hollow eye sockets (dark recessed cylinder + glowing rim)
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.11, 0.22, 18), socketMat);
    socket.rotation.x = Math.PI * 0.5;
    socket.position.set(side * 0.21, 0.06, 0.46);
    skullRoot.add(socket);

    const socketRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 10, 24), plateMat);
    socketRim.position.set(side * 0.21, 0.06, 0.54);
    skullRoot.add(socketRim);
  }

  // Tracking glowing visor pupils
  const pupilsGroup = new THREE.Group();
  skullRoot.add(pupilsGroup);
  const leftPupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), visorGlow);
  leftPupil.position.set(-0.21, 0.06, 0.52);
  const rightPupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), visorGlow);
  rightPupil.position.set(0.21, 0.06, 0.52);
  pupilsGroup.add(leftPupil, rightPupil);

  // Nasal bridge & dark nasal cavity
  const nasalBridge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.16), boneMat);
  nasalBridge.position.set(0, 0.02, 0.52);
  skullRoot.add(nasalBridge);

  const nasalCavity = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 3), socketMat);
  nasalCavity.position.set(0, -0.1, 0.54);
  skullRoot.add(nasalCavity);

  // Upper maxilla + teeth
  const maxilla = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.22, 14), boneMat);
  maxilla.position.set(0, -0.24, 0.3);
  maxilla.scale.set(1.0, 1.0, 0.92);
  skullRoot.add(maxilla);

  for (let i = -3; i <= 3; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.06), boneMat);
    const a = i * 0.22;
    tooth.position.set(Math.sin(a) * 0.27, -0.37, 0.28 + Math.cos(a) * 0.24);
    tooth.rotation.y = a;
    skullRoot.add(tooth);
  }

  // Articulated lower jaw
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.26, 0.04);
  skullRoot.add(jawPivot);

  const jawArch = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.072, 10, 20, Math.PI), boneMat);
  jawArch.rotation.set(Math.PI * 0.5, 0, 0);
  jawArch.position.set(0, -0.26, 0.22);
  jawPivot.add(jawArch);

  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.16), plateMat);
  chin.position.set(0, -0.3, 0.45);
  jawPivot.add(chin);

  // Floating orbital cyber halo + orbiting nodes
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.52, -0.08);
  group.add(haloGroup);

  const halo1 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.022, 12, 48), haloGlow);
  halo1.rotation.x = Math.PI * 0.44;
  haloGroup.add(halo1);

  const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.014, 10, 48), visorGlow);
  halo2.rotation.set(Math.PI * 0.52, 0.24, 0);
  haloGroup.add(halo2);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), visorGlow);
    node.position.set(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.92);
    haloGroup.add(node);
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      skullRoot.rotation.y = Math.sin(t * 0.8) * 0.18 + pose.headYaw * 0.65;
      skullRoot.rotation.x = Math.sin(t * 1.1) * 0.06;

      // Subtle jaw chatter / breathing
      jawPivot.rotation.x = 0.08 + Math.max(0, Math.sin(t * 2.4 * rate)) * 0.18;

      // Visor pupils scanning
      const scanX = Math.sin(t * 2.1 * rate) * 0.045;
      leftPupil.position.x = -0.21 + scanX;
      rightPupil.position.x = 0.21 + scanX;

      haloGroup.rotation.y = t * 1.1 * rate;
      haloGroup.rotation.z = Math.sin(t * 0.7) * 0.16;
    },
  };
}

// ============================================================================
// 6. Banded Saturn Planet with Multi-Ring System, Moons & Asteroids
// ============================================================================
function buildSaturnPlanet(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const planetMat = makeMetalMat(0xe2e8f0, { metalness: 0.45, roughness: 0.34 });
  const bandCyan = makeGlowMat(0x38bdf8, 0.55);
  const bandPurple = makeGlowMat(0xa855f7, 0.5);
  const bandGold = makeGlowMat(0xfbbf24, 0.45);
  const ringInnerMat = makeGlowMat(0x38bdf8, 0.52, { transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const ringOuterMat = makeGlowMat(0xc084fc, 0.45, { transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  const moonMat = makeMetalMat(0xf8fafc, { metalness: 0.5, roughness: 0.3, emissive: 0x38bdf8, emissiveIntensity: 0.3 });

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.set(0.36, 0, -0.42); // Saturn axial tilt
  group.add(tiltGroup);

  // Planet core + sculpted atmospheric latitude bands
  const planetGroup = new THREE.Group();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.56, 36, 28), planetMat);
  planetGroup.add(sphere);

  const bands: Array<{ y: number; r: number; tube: number; mat: THREE.Material }> = [
    { y: 0.3, r: 0.48, tube: 0.028, mat: bandPurple },
    { y: 0.13, r: 0.552, tube: 0.032, mat: bandCyan },
    { y: -0.02, r: 0.565, tube: 0.036, mat: bandGold },
    { y: -0.18, r: 0.538, tube: 0.03, mat: bandCyan },
    { y: -0.34, r: 0.455, tube: 0.024, mat: bandPurple },
  ];
  for (const b of bands) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r, b.tube, 10, 48), b.mat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = b.y;
    planetGroup.add(ring);
  }
  tiltGroup.add(planetGroup);

  // Multi-ring Saturn disc with Cassini division
  const ringsGroup = new THREE.Group();
  const ringA = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.98, 64), ringInnerMat);
  ringA.rotation.x = Math.PI * 0.5;
  ringsGroup.add(ringA);

  const ringB = new THREE.Mesh(new THREE.RingGeometry(1.04, 1.24, 64), ringOuterMat);
  ringB.rotation.x = Math.PI * 0.5;
  ringsGroup.add(ringB);

  const ringRim = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.014, 10, 64), bandCyan);
  ringRim.rotation.x = Math.PI * 0.5;
  ringsGroup.add(ringRim);
  tiltGroup.add(ringsGroup);

  // Orbiting asteroids belt
  const asteroidGroup = new THREE.Group();
  const asteroidGeo = new THREE.OctahedronGeometry(0.028, 0);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const rad = 0.84 + ((i * 37) % 100) / 100 * 0.44;
    const yOff = (((i * 53) % 100) / 100 - 0.5) * 0.08;
    const rock = new THREE.Mesh(asteroidGeo, i % 3 === 0 ? bandCyan : moonMat);
    rock.position.set(Math.cos(a) * rad, yOff, Math.sin(a) * rad);
    rock.scale.setScalar(0.65 + ((i * 19) % 10) * 0.08);
    asteroidGroup.add(rock);
  }
  tiltGroup.add(asteroidGroup);

  // 3 Orbiting Moons on distinct pivots
  const moonConfigs = [
    { dist: 0.96, radius: 0.075, speed: 1.5, y: 0.14, phase: 0.2 },
    { dist: 1.32, radius: 0.105, speed: 0.9, y: -0.1, phase: 2.1 },
    { dist: 1.15, radius: 0.06, speed: -1.25, y: 0.28, phase: 4.3 },
  ];
  const moonPivots: Array<{ pivot: THREE.Group; speed: number; phase: number }> = [];
  for (const cfg of moonConfigs) {
    const pivot = new THREE.Group();
    const moon = new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 18, 18), moonMat);
    moon.position.set(cfg.dist, cfg.y, 0);
    pivot.add(moon);
    tiltGroup.add(pivot);
    moonPivots.push({ pivot, speed: cfg.speed, phase: cfg.phase });
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      planetGroup.rotation.y = t * 0.65 * rate;
      asteroidGroup.rotation.y = t * 0.42 * rate;
      ringsGroup.rotation.y = -t * 0.15 * rate;
      for (const m of moonPivots) {
        m.pivot.rotation.y = m.phase + t * m.speed * rate;
      }
      tiltGroup.rotation.z = -0.42 + pose.torsoTwist * 0.25;
    },
  };
}

// ============================================================================
// 7. Double Helix DNA Strand
// ============================================================================
function buildDnaHelix(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const strandAMat = makeGlowMat(0x38bdf8, 0.95);
  const strandBMat = makeGlowMat(0xa855f7, 0.95);
  const nodeMat = makeGlowMat(0xf8fafc, 1.15);
  const rungAMat = makeMetalMat(0x67e8f9, { metalness: 0.6, roughness: 0.2, emissive: 0x0284c7, emissiveIntensity: 0.45 });
  const rungBMat = makeMetalMat(0xe879f9, { metalness: 0.6, roughness: 0.2, emissive: 0x9333ea, emissiveIntensity: 0.45 });

  const helixRoot = new THREE.Group();
  helixRoot.rotation.z = 0.22;
  group.add(helixRoot);

  const height = 2.15;
  const radius = 0.44;
  const turns = 1.85;
  const curveSteps = 64;

  const ptsA: THREE.Vector3[] = [];
  const ptsB: THREE.Vector3[] = [];
  for (let i = 0; i <= curveSteps; i++) {
    const u = i / curveSteps;
    const y = (u - 0.5) * height;
    const angle = u * Math.PI * 2 * turns;
    ptsA.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
    ptsB.push(new THREE.Vector3(Math.cos(angle + Math.PI) * radius, y, Math.sin(angle + Math.PI) * radius));
  }

  const tubeA = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsA), 72, 0.042, 10, false),
    strandAMat
  );
  const tubeB = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsB), 72, 0.042, 10, false),
    strandBMat
  );
  helixRoot.add(tubeA, tubeB);

  // 16 animated base-pair rungs
  const rungCount = 16;
  const rungMeshes: THREE.Group[] = [];
  const beadGeo = new THREE.SphereGeometry(0.068, 14, 14);
  const bondGeo = new THREE.OctahedronGeometry(0.055, 0);
  const halfRungGeo = new THREE.CylinderGeometry(0.024, 0.024, radius * 0.92, 10);

  for (let i = 0; i < rungCount; i++) {
    const u = (i + 0.5) / rungCount;
    const y = (u - 0.5) * height;
    const angle = u * Math.PI * 2 * turns;

    const rungGroup = new THREE.Group();
    rungGroup.position.set(0, y, 0);
    rungGroup.rotation.y = -angle;

    const leftHalf = new THREE.Mesh(halfRungGeo, rungAMat);
    leftHalf.rotation.z = Math.PI * 0.5;
    leftHalf.position.x = radius * 0.46;
    rungGroup.add(leftHalf);

    const rightHalf = new THREE.Mesh(halfRungGeo, rungBMat);
    rightHalf.rotation.z = Math.PI * 0.5;
    rightHalf.position.x = -radius * 0.46;
    rungGroup.add(rightHalf);

    const beadA = new THREE.Mesh(beadGeo, strandAMat);
    beadA.position.x = radius;
    rungGroup.add(beadA);

    const beadB = new THREE.Mesh(beadGeo, strandBMat);
    beadB.position.x = -radius;
    rungGroup.add(beadB);

    const bond = new THREE.Mesh(bondGeo, nodeMat);
    rungGroup.add(bond);

    helixRoot.add(rungGroup);
    rungMeshes.push(rungGroup);
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      helixRoot.rotation.y = t * 1.15 * rate;
      helixRoot.rotation.z = 0.22 + Math.sin(t * 0.7) * 0.08 + pose.torsoTwist * 0.3;

      for (let i = 0; i < rungMeshes.length; i++) {
        const wave = 1.0 + Math.sin(t * 4.2 * rate - i * 0.48) * 0.14;
        rungMeshes[i].scale.set(1, wave, wave);
      }
    },
  };
}

// ============================================================================
// 8. Retro-Futuristic Starship Rocket with Volumetric Flame Cones
// ============================================================================
function buildSpaceRocket(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const hullMat = makeMetalMat(0xf1f5f9, { metalness: 0.75, roughness: 0.18 });
  const noseMat = makeGlowMat(0xf43f5e, 0.55, { metalness: 0.65, roughness: 0.22 });
  const finMat = makeMetalMat(0x38bdf8, { metalness: 0.7, roughness: 0.22, emissive: 0x0284c7, emissiveIntensity: 0.35 });
  const glassMat = makeGlowMat(0x67e8f9, 1.05, { metalness: 0.2, roughness: 0.1 });
  const nozzleMat = makeMetalMat(0x334155, { metalness: 0.85, roughness: 0.3 });
  const flameOuterMat = makeGlowMat(0xf97316, 1.3, { transparent: true, opacity: 0.82 });
  const flameInnerMat = makeGlowMat(0x38bdf8, 1.55, { transparent: true, opacity: 0.92 });

  const rocketRoot = new THREE.Group();
  rocketRoot.rotation.z = -0.24;
  group.add(rocketRoot);

  // Smooth aerodynamic Lathe fuselage
  const lathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 1.06),
    new THREE.Vector2(0.11, 0.86),
    new THREE.Vector2(0.24, 0.58),
    new THREE.Vector2(0.32, 0.24),
    new THREE.Vector2(0.33, -0.14),
    new THREE.Vector2(0.26, -0.48),
    new THREE.Vector2(0.18, -0.62),
  ];
  const fuselage = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 28), hullMat);
  rocketRoot.add(fuselage);

  // Crimson-accented nose tip & stripe ring
  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 24), noseMat);
  noseCone.position.y = 0.88;
  rocketRoot.add(noseCone);

  const collarBand = new THREE.Mesh(new THREE.TorusGeometry(0.326, 0.024, 10, 32), noseMat);
  collarBand.rotation.x = Math.PI * 0.5;
  collarBand.position.y = 0.02;
  rocketRoot.add(collarBand);

  // Circular Porthole Window + chrome bezel
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 12, 24), nozzleMat);
  bezel.position.set(0, 0.28, 0.305);
  rocketRoot.add(bezel);

  const porthole = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 16), glassMat);
  porthole.position.set(0, 0.28, 0.27);
  porthole.scale.set(1.0, 1.0, 0.55);
  rocketRoot.add(porthole);

  // 4 Swept Retro-Futuristic Delta Fins
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.08);
  finShape.bezierCurveTo(0.22, -0.02, 0.38, -0.26, 0.42, -0.64);
  finShape.lineTo(0.24, -0.52);
  finShape.bezierCurveTo(0.14, -0.36, 0.06, -0.32, 0, -0.34);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });

  for (let i = 0; i < 4; i++) {
    const finPivot = new THREE.Group();
    finPivot.rotation.y = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(0.23, -0.18, -0.018);
    finPivot.add(fin);

    const tipPod = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.14, 8, 12), noseMat);
    tipPod.position.set(0.64, -0.78, 0);
    finPivot.add(tipPod);
    rocketRoot.add(finPivot);
  }

  // Engine Bell Nozzle
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.23, 0.2, 20, 1, true), nozzleMat);
  nozzle.position.y = -0.68;
  rocketRoot.add(nozzle);

  // Pulsing Volumetric Engine Flame Cones + Exhaust Rings
  const flameGroup = new THREE.Group();
  flameGroup.position.y = -0.76;
  rocketRoot.add(flameGroup);

  const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.72, 18), flameOuterMat);
  outerFlame.rotation.x = Math.PI;
  outerFlame.position.y = -0.34;
  flameGroup.add(outerFlame);

  const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.54, 16), flameInnerMat);
  innerFlame.rotation.x = Math.PI;
  innerFlame.position.y = -0.24;
  flameGroup.add(innerFlame);

  const exhaustRings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.14 + i * 0.04, 0.015, 8, 24), flameInnerMat);
    r.rotation.x = Math.PI * 0.5;
    flameGroup.add(r);
    exhaustRings.push(r);
  }

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      const flicker = 1.0 + Math.sin(t * 28.0 * rate) * 0.16 + Math.cos(t * 17.0 * rate) * 0.1;
      outerFlame.scale.set(1.0 + Math.sin(t * 21.0) * 0.08, flicker, 1.0 + Math.cos(t * 19.0) * 0.08);
      innerFlame.scale.set(0.95, 0.85 + Math.abs(Math.sin(t * 32.0 * rate)) * 0.35, 0.95);

      for (let i = 0; i < exhaustRings.length; i++) {
        const cycle = (t * 2.4 * rate + i / exhaustRings.length) % 1;
        exhaustRings[i].position.y = -0.12 - cycle * 0.78;
        const s = 0.65 + cycle * 1.15;
        exhaustRings[i].scale.setScalar(s);
      }

      rocketRoot.position.y = Math.sin(t * 2.2 * rate) * 0.1;
      rocketRoot.rotation.y = t * 0.45 * rate;
      rocketRoot.rotation.z = -0.24 + pose.torsoTwist * 0.28 + Math.sin(t * 14.0) * 0.01;
    },
  };
}

// ============================================================================
// 9. Floating Energy Crystal Cluster + Counter-Rotating Runic Rings
// ============================================================================
function buildFloatingCrystal(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const mainCrystalMat = makeGlowMat(0x38bdf8, 0.85, { flatShading: true, metalness: 0.45, roughness: 0.12 });
  const shardMat = makeGlowMat(0xa855f7, 0.78, { flatShading: true, metalness: 0.5, roughness: 0.16 });
  const runeMat = makeGlowMat(0xf8fafc, 1.1, { flatShading: true });

  // Double-terminated hexagonal crystal builder
  const makeCrystal = (radius: number, bodyH: number, tipH: number, mat: THREE.Material) => {
    const cg = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.96, bodyH, 6), mat);
    cg.add(shaft);

    const topTip = new THREE.Mesh(new THREE.ConeGeometry(radius, tipH, 6), mat);
    topTip.position.y = bodyH * 0.5 + tipH * 0.5;
    cg.add(topTip);

    const botTip = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.96, tipH * 0.9, 6), mat);
    botTip.rotation.x = Math.PI;
    botTip.position.y = -(bodyH * 0.5 + tipH * 0.45);
    cg.add(botTip);
    return cg;
  };

  // Central energy monolith
  const mainCrystal = makeCrystal(0.28, 0.86, 0.42, mainCrystalMat);
  group.add(mainCrystal);

  // 6 orbiting faceted satellite crystal shards
  const shards: Array<{ obj: THREE.Group; baseY: number; phase: number; radius: number; angle: number }> = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const rad = 0.58 + (i % 2) * 0.16;
    const baseY = ((i % 3) - 1) * 0.24;
    const shard = makeCrystal(0.11 + (i % 2) * 0.03, 0.34 + (i % 3) * 0.08, 0.18, i % 2 === 0 ? shardMat : mainCrystalMat);
    shard.position.set(Math.cos(angle) * rad, baseY, Math.sin(angle) * rad);
    shard.rotation.set(0.25 * (i % 2 === 0 ? 1 : -1), angle, 0.28);
    group.add(shard);
    shards.push({ obj: shard, baseY, phase: i * 1.05, radius: rad, angle });
  }

  // 3 Counter-rotating runic rings with octahedral rune markers
  const makeRunicRing = (radius: number, runeCount: number, mat: THREE.Material) => {
    const rg = new THREE.Group();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 8, 48), mat);
    rg.add(torus);
    for (let i = 0; i < runeCount; i++) {
      const a = (i / runeCount) * Math.PI * 2;
      const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), runeMat);
      rune.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      rg.add(rune);
    }
    return rg;
  };

  const ring1 = makeRunicRing(0.86, 8, mainCrystalMat);
  const ring2 = makeRunicRing(1.04, 10, shardMat);
  const ring3 = makeRunicRing(1.18, 6, runeMat);
  ring1.rotation.set(Math.PI * 0.4, 0.2, 0);
  ring2.rotation.set(Math.PI * 0.55, -0.4, 0.3);
  ring3.rotation.set(0.3, 0.5, 0);
  group.add(ring1, ring2, ring3);

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      mainCrystal.position.y = Math.sin(t * 1.9 * rate) * 0.09;
      mainCrystal.rotation.y = t * 0.55 * rate;

      for (const s of shards) {
        const a = s.angle + t * 0.35 * rate;
        const spread = s.radius + pose.armsRaise * 0.14;
        s.obj.position.set(
          Math.cos(a) * spread,
          s.baseY + Math.sin(t * 2.4 * rate + s.phase) * 0.12,
          Math.sin(a) * spread
        );
        s.obj.rotation.y = -a + t * 0.9 * rate;
      }

      ring1.rotation.z = t * 1.15 * rate;
      ring1.rotation.x = Math.PI * 0.4 + Math.sin(t * 0.7) * 0.2;
      ring2.rotation.z = -t * 0.85 * rate;
      ring2.rotation.y = t * 0.45 * rate;
      ring3.rotation.x = t * 0.62 * rate;
      ring3.rotation.y = -t * 0.52 * rate;
    },
  };
}

// ============================================================================
// 10. All-Seeing Cybernetic Eye with Mechanical Iris Blades & HUD Gimbals
// ============================================================================
function buildCyberEye(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const housingMat = makeMetalMat(0x94a3b8, { metalness: 0.82, roughness: 0.2 });
  const bladeMat = makeMetalMat(0x334155, { metalness: 0.85, roughness: 0.25 });
  const scleraMat = makeMetalMat(0xe2e8f0, { metalness: 0.45, roughness: 0.18 });
  const irisGlow = makeGlowMat(0x38bdf8, 1.35);
  const pupilCoreMat = makeGlowMat(0xf43f5e, 1.55);
  const hudMat = makeGlowMat(0xa855f7, 0.9);

  // Tracking eyeball assembly
  const eyeBallGroup = new THREE.Group();
  group.add(eyeBallGroup);

  const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.56, 32, 28), scleraMat);
  eyeBallGroup.add(sclera);

  // Armored rear hemisphere housing
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.605, 28, 20, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65),
    housingMat
  );
  shell.rotation.x = -Math.PI * 0.5;
  eyeBallGroup.add(shell);

  // Outer lens bezel
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 12, 36), housingMat);
  bezel.position.z = 0.44;
  eyeBallGroup.add(bezel);

  // Glowing Iris Ring + Optical Pupil Core
  const irisRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.048, 12, 32), irisGlow);
  irisRing.position.z = 0.51;
  eyeBallGroup.add(irisRing);

  const pupilCore = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 18), pupilCoreMat);
  pupilCore.position.z = 0.52;
  pupilCore.scale.set(1, 1, 0.5);
  eyeBallGroup.add(pupilCore);

  // 10 Mechanical Iris Blades arranged radially
  const irisBlades: THREE.Group[] = [];
  const bladeCount = 10;
  const bladeGeo = new THREE.BoxGeometry(0.22, 0.075, 0.026);
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.position.z = 0.52;
    holder.rotation.z = a;

    const pivot = new THREE.Group();
    pivot.position.set(0.36, 0, 0);

    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(-0.1, 0.03, 0);
    pivot.add(blade);
    holder.add(pivot);
    eyeBallGroup.add(holder);
    irisBlades.push(pivot);
  }

  // 3 Concentric HUD Gimbal Rings with reticle ticks
  const makeHudRing = (radius: number, thickness: number, mat: THREE.Material, ticks: number) => {
    const rg = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, thickness, 10, 56), mat);
    rg.add(ring);
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.022), irisGlow);
      tick.position.set(Math.cos(a) * (radius + 0.05), Math.sin(a) * (radius + 0.05), 0);
      tick.rotation.z = a;
      rg.add(tick);
    }
    return rg;
  };

  const hud1 = makeHudRing(0.82, 0.02, irisGlow, 4);
  const hud2 = makeHudRing(1.02, 0.016, hudMat, 8);
  const hud3 = makeHudRing(1.2, 0.012, housingMat, 12);
  group.add(hud1, hud2, hud3);

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);

      // Smooth eye tracking (Lissajous scan + pose headYaw/armsRaise)
      eyeBallGroup.rotation.y = Math.sin(t * 1.15 * rate) * 0.42 + pose.headYaw * 0.65;
      eyeBallGroup.rotation.x = Math.sin(t * 0.85 * rate + 1.2) * 0.28 - pose.armsRaise * 0.3;

      // Mechanical iris blades opening & closing
      const aperture = 0.5 + 0.5 * Math.sin(t * 2.1 * rate);
      const bladeAngle = 0.15 + aperture * 0.72;
      for (const pivot of irisBlades) {
        pivot.rotation.z = bladeAngle;
      }
      pupilCore.scale.set(0.75 + aperture * 0.45, 0.75 + aperture * 0.45, 0.5);

      // Gimbal rings counter-rotating
      hud1.rotation.set(Math.sin(t * 0.7) * 0.35, Math.cos(t * 0.6) * 0.35, t * 0.8 * rate);
      hud2.rotation.set(Math.cos(t * 0.5) * 0.6, t * 0.65 * rate, -t * 0.45 * rate);
      hud3.rotation.set(t * 0.38 * rate, Math.sin(t * 0.45) * 0.5, 0.4);
    },
  };
}

// ============================================================================
// 11. Sculpted 3D Beating Heart (Double-Thump Lub-Dub Pulse)
// ============================================================================
function buildPulsingHeart(): ProceduralSculptureInstance {
  const group = new THREE.Group();

  const heartMat = makeGlowMat(0xf43f5e, 0.62, { metalness: 0.42, roughness: 0.18 });
  const veinMat = makeGlowMat(0x38bdf8, 0.95);
  const haloMat = makeGlowMat(0xfb7185, 0.75);

  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, -0.74);
  heartShape.bezierCurveTo(-0.18, -0.52, -0.82, -0.14, -0.82, 0.34);
  heartShape.bezierCurveTo(-0.82, 0.74, -0.44, 0.9, -0.16, 0.72);
  heartShape.bezierCurveTo(-0.06, 0.64, 0, 0.5, 0, 0.42);
  heartShape.bezierCurveTo(0, 0.5, 0.06, 0.64, 0.16, 0.72);
  heartShape.bezierCurveTo(0.44, 0.9, 0.82, 0.74, 0.82, 0.34);
  heartShape.bezierCurveTo(0.82, -0.14, 0.18, -0.52, 0, -0.74);

  const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.18,
    bevelSize: 0.13,
    bevelSegments: 8,
    curveSegments: 24,
  });
  heartGeo.center();

  const heartGroup = new THREE.Group();
  const heartMesh = new THREE.Mesh(heartGeo, heartMat);
  heartGroup.add(heartMesh);

  // Subtle glowing cyber-arterial orbital bands
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.018, 10, 56), veinMat);
  ring1.rotation.set(Math.PI * 0.45, 0.32, 0);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.014, 10, 56), haloMat);
  ring2.rotation.set(Math.PI * 0.55, -0.28, 0.15);

  group.add(heartGroup, ring1, ring2);

  return {
    group,
    update: (t, _dt, pose) => {
      const rate = rateFromPose(pose);
      // Realistic cardiac cycle (~72 BPM = 1.2 Hz): sharp lub, short pause, sharp dub, diastole rest
      const cycle = ((t * 1.15 * rate) % 1 + 1) % 1;
      const lub = Math.exp(-Math.pow((cycle - 0.14) / 0.055, 2));
      const dub = Math.exp(-Math.pow((cycle - 0.32) / 0.065, 2)) * 0.72;
      const beat = lub + dub;

      const scale = 0.96 + beat * 0.19;
      heartGroup.scale.set(scale, scale * (1 + beat * 0.04), scale * (1 + beat * 0.08));
      heartMat.emissiveIntensity = 0.45 + beat * 0.95;

      ring1.rotation.z = t * 0.7 * rate;
      ring1.scale.setScalar(1.0 + beat * 0.12);
      ring2.rotation.z = -t * 0.5 * rate;
      ring2.scale.setScalar(1.0 + beat * 0.08);
    },
  };
}

// ============================================================================
// 12. Classical Greco-Roman Pedestal & Sculpted Bust with Laurel Halo
// ============================================================================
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
