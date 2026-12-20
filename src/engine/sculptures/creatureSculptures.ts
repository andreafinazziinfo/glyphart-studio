import * as THREE from 'three';
import { makeGlowMat, makeMetalMat, rateFromPose, type ProceduralSculptureInstance } from './sculptureKit';

// Creature sculptures (moved verbatim from ProceduralSculptures.ts, Piano v10 Q7).

export function buildWolfLowPoly(): ProceduralSculptureInstance {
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
export function buildButterflyWings(): ProceduralSculptureInstance {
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
export function buildJellyfishBio(): ProceduralSculptureInstance {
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
export function buildSharkMech(): ProceduralSculptureInstance {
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
