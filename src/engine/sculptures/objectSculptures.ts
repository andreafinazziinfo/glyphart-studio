import * as THREE from 'three';
import { makeGlowMat, makeMetalMat, rateFromPose, type ProceduralSculptureInstance } from './sculptureKit';

// Object and cosmic sculptures (moved verbatim from ProceduralSculptures.ts, Piano v10 Q7).

export function buildCyberSkull(): ProceduralSculptureInstance {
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
export function buildSaturnPlanet(): ProceduralSculptureInstance {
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
export function buildDnaHelix(): ProceduralSculptureInstance {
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
export function buildSpaceRocket(): ProceduralSculptureInstance {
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
export function buildFloatingCrystal(): ProceduralSculptureInstance {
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
export function buildCyberEye(): ProceduralSculptureInstance {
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
export function buildPulsingHeart(): ProceduralSculptureInstance {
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
