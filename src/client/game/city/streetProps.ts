import * as THREE from 'three';
import { NeonTrack } from '../../../shared/track.js';
import { UrbanMaterialLibrary } from '../materials.js';
import { createJerseyBarrier, createWBeam } from '../world/barrierGeometry.js';

export interface StreetPropsHandle {
  coreGroup: THREE.Group;
  detailGroup: THREE.Group;
  update: (timeSec: number) => void;
}

/**
 * Generates instanced urban street-level furniture:
 * - Concrete jersey barriers on straights
 * - Steel W-beam guardrails + posts through corners (metalness 0.85, roughness 0.35)
 * - Storm drains along curb lines
 * - Galvanized cobra-head street lamps (no glowing halo sprites or neon tubes)
 * - Cycling traffic signals at trackside junctions
 * - Black-on-yellow reflective turn-warning chevron signs on posts at sharp hairpins
 * - Low-poly urban trees along sidewalks
 */
export function buildStreetProps(
  track: NeonTrack,
  mats: UrbanMaterialLibrary
): StreetPropsHandle {
  const coreGroup = new THREE.Group();
  const detailGroup = new THREE.Group();

  const dummy = new THREE.Object3D();
  const hw = track.halfWidth;

  const jerseyMatrices: THREE.Matrix4[] = [];
  const railBeamMatrices: THREE.Matrix4[] = [];
  const railPostMatrices: THREE.Matrix4[] = [];
  const drainMatrices: THREE.Matrix4[] = [];
  const lampPoleMatrices: THREE.Matrix4[] = [];
  const lampArmMatrices: THREE.Matrix4[] = [];
  const lampHeadMatrices: THREE.Matrix4[] = [];
  const chevronSignMatrices: THREE.Matrix4[] = [];
  const chevronPostMatrices: THREE.Matrix4[] = [];
  const trunkMatrices: THREE.Matrix4[] = [];
  const crownMatrices: THREE.Matrix4[] = [];

  // 1. Concrete jersey barriers on straights & steel W-beam guardrails on corners
  const barrierStep = 4.5;
  for (let s = 0; s < track.length; s += barrierStep) {
    const f = track.sampleAtS(s);
    const isCorner = Math.abs(f.curvature) > 0.0038;

    for (const side of [-1, 1]) {
      const bx = f.x + f.rx * side * (hw + 0.55);
      const bz = f.z + f.rz * side * (hw + 0.55);

      if (isCorner) {
        // Steel W-beam guardrail + support post
        dummy.position.set(bx, f.y + 0.72, bz);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        railBeamMatrices.push(dummy.matrix.clone());

        dummy.position.set(bx + f.rx * side * 0.16, f.y + 0.48, bz + f.rz * side * 0.16);
        dummy.updateMatrix();
        railPostMatrices.push(dummy.matrix.clone());
      } else {
        // Precast concrete jersey barrier
        dummy.position.set(bx, f.y + 0.56, bz);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        jerseyMatrices.push(dummy.matrix.clone());
      }
    }

    // Physical black-on-yellow reflective turn-warning chevron signs on outer hairpin wall
    if (Math.abs(f.curvature) > 0.0052 && Math.floor(s / barrierStep) % 3 === 0) {
      const outSide = f.curvature > 0 ? 1 : -1;
      const sx = f.x + f.rx * outSide * (hw + 1.35);
      const sz = f.z + f.rz * outSide * (hw + 1.35);

      dummy.position.set(sx, f.y + 1.15, sz);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevronPostMatrices.push(dummy.matrix.clone());

      dummy.position.set(sx, f.y + 2.25, sz);
      dummy.rotation.set(0, f.yaw - outSide * 0.35, 0);
      dummy.updateMatrix();
      chevronSignMatrices.push(dummy.matrix.clone());
    }
  }

  // 2. Storm drains along road curb edges
  for (let s = 18; s < track.length; s += 38) {
    const f = track.sampleAtS(s);
    for (const side of [-1, 1]) {
      const dx = f.x + f.rx * side * (hw - 1.15);
      const dz = f.z + f.rz * side * (hw - 1.15);
      dummy.position.set(dx, f.y + 0.015, dz);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drainMatrices.push(dummy.matrix.clone());
    }
  }

  // 3. Galvanized metal street lamps (clean daylight cobra-head poles, zero glowing tubes/halos)
  let lampIdx = 0;
  for (let s = 24; s < track.length; s += 44) {
    if (s > track.tunnelStartS - 12 && s < track.tunnelEndS + 12) continue;
    const f = track.sampleAtS(s);
    const side = lampIdx % 2 === 0 ? -1 : 1;
    lampIdx++;

    const off = hw + 1.4;
    dummy.position.set(f.x + f.rx * side * off, f.y + 5.2, f.z + f.rz * side * off);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoleMatrices.push(dummy.matrix.clone());

    dummy.position.set(f.x + f.rx * side * (off - 1.5), f.y + 10.2, f.z + f.rz * side * (off - 1.5));
    dummy.updateMatrix();
    lampArmMatrices.push(dummy.matrix.clone());

    dummy.position.set(f.x + f.rx * side * (off - 2.7), f.y + 10.05, f.z + f.rz * side * (off - 2.7));
    dummy.updateMatrix();
    lampHeadMatrices.push(dummy.matrix.clone());
  }

  // 4. Urban trees along sidewalks where track is near street level
  let treeSeed = 77123;
  const rand = () => {
    treeSeed = (treeSeed * 16807) % 2147483647;
    return (treeSeed - 1) / 2147483646;
  };
  for (let s = 30; s < track.length; s += 26) {
    const f = track.sampleAtS(s);
    if (f.y > 2.0) continue;
    if (s > track.tunnelStartS - 15 && s < track.tunnelEndS + 15) continue;
    for (const side of [-1, 1]) {
      if (rand() < 0.45) continue;
      const tOff = hw + 5.2 + rand() * 4.0;
      const tx = f.x + f.rx * side * tOff;
      const tz = f.z + f.rz * side * tOff;
      const scale = 0.85 + rand() * 0.5;

      dummy.position.set(tx, f.y + 2.2 * scale, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      trunkMatrices.push(dummy.matrix.clone());

      dummy.position.set(tx, f.y + 5.4 * scale, tz);
      dummy.scale.set(scale * 1.15, scale * 1.35, scale * 1.15);
      dummy.updateMatrix();
      crownMatrices.push(dummy.matrix.clone());
    }
  }

  // 5. Functional Traffic Signals at 4 trackside junctions
  const redMats: THREE.MeshStandardMaterial[] = [];
  const amberMats: THREE.MeshStandardMaterial[] = [];
  const greenMats: THREE.MeshStandardMaterial[] = [];

  for (const sFrac of [0.16, 0.46, 0.68, 0.86]) {
    const f = track.sampleAtS(track.wrapS(sFrac * track.length));
    const side = sFrac < 0.5 ? 1 : -1;
    const sx = f.x + f.rx * side * (hw + 1.5);
    const sz = f.z + f.rz * side * (hw + 1.5);

    const sigGrp = new THREE.Group();
    sigGrp.position.set(sx, f.y, sz);
    sigGrp.rotation.y = f.yaw;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.8, 8), mats.darkSteel);
    pole.position.y = 3.4;
    pole.castShadow = true;
    sigGrp.add(pole);

    const mast = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.18, 0.18), mats.darkSteel);
    mast.position.set(-side * 2.5, 6.6, 0);
    sigGrp.add(mast);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.5, 0.45), mats.darkSteel);
    box.position.set(-side * 4.4, 6.0, 0);
    sigGrp.add(box);

    const rMat = new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0xcc1100, emissiveIntensity: 0 });
    const aMat = new THREE.MeshStandardMaterial({ color: 0x332811, emissive: 0xdd8800, emissiveIntensity: 0 });
    const gMat = new THREE.MeshStandardMaterial({ color: 0x113318, emissive: 0x11aa33, emissiveIntensity: 1.4 });
    redMats.push(rMat);
    amberMats.push(aMat);
    greenMats.push(gMat);

    const lensGeo = new THREE.CircleGeometry(0.15, 10);
    [
      { y: 6.42, mat: rMat },
      { y: 6.0, mat: aMat },
      { y: 5.58, mat: gMat },
    ].forEach(({ y, mat }) => {
      const lens = new THREE.Mesh(lensGeo, mat);
      lens.position.set(-side * 4.4, y, -0.24);
      lens.rotation.y = Math.PI;
      sigGrp.add(lens);
    });

    detailGroup.add(sigGrp);
  }

  // Instantiate meshes
  const addInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    list: THREE.Matrix4[],
    target: THREE.Group,
    castShadow: boolean,
    receiveShadow: boolean
  ) => {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    target.add(inst);
  };

  // Jersey barrier geometry (sloped concrete profile)
  const jerseyGeo = createJerseyBarrier(barrierStep - 0.07);
  addInst(jerseyGeo, mats.concrete, jerseyMatrices, coreGroup, true, true);

  // Steel W-beam guardrail + I-posts
  const railBeamGeo = createWBeam(barrierStep + 0.18);
  const railPostGeo = new THREE.BoxGeometry(0.12, 0.96, 0.12);
  addInst(railBeamGeo, mats.steelGuardrail, railBeamMatrices, coreGroup, true, true);
  addInst(railPostGeo, mats.darkSteel, railPostMatrices, coreGroup, true, true);

  // Storm drains
  const drainGeo = new THREE.BoxGeometry(0.65, 0.03, 1.15);
  addInst(drainGeo, mats.darkSteel, drainMatrices, detailGroup, false, true);

  // Galvanized street lamps
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.22, 10.4, 8);
  const armGeo = new THREE.BoxGeometry(3.2, 0.16, 0.2);
  const headGeo = new THREE.BoxGeometry(0.95, 0.2, 0.42);
  addInst(poleGeo, mats.galvanizedPole, lampPoleMatrices, detailGroup, true, true);
  addInst(armGeo, mats.galvanizedPole, lampArmMatrices, detailGroup, false, true);
  addInst(headGeo, mats.darkSteel, lampHeadMatrices, detailGroup, false, false);

  // Turn warning chevron signs (real reflective yellow/black metal panels)
  const chevSignMat = new THREE.MeshStandardMaterial({
    map: createReflectiveChevronSignTexture(),
    roughness: 0.45,
    metalness: 0.15,
  });
  addInst(new THREE.BoxGeometry(1.15, 1.35, 0.08), chevSignMat, chevronSignMatrices, coreGroup, true, true);
  addInst(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), mats.galvanizedPole, chevronPostMatrices, coreGroup, false, false);

  // Urban trees
  addInst(new THREE.CylinderGeometry(0.28, 0.42, 4.4, 7), mats.treeTrunk, trunkMatrices, detailGroup, true, true);
  addInst(new THREE.DodecahedronGeometry(2.2, 1), mats.treeFoliage, crownMatrices, detailGroup, true, true);

  return {
    coreGroup,
    detailGroup,
    update(timeSec: number) {
      const cycle = timeSec % 14;
      const isGreen = cycle < 8;
      const isAmber = cycle >= 8 && cycle < 10;
      const isRed = cycle >= 10;
      for (let i = 0; i < redMats.length; i++) {
        redMats[i].emissiveIntensity = isRed ? 1.8 : 0.0;
        amberMats[i].emissiveIntensity = isAmber ? 1.8 : 0.0;
        greenMats[i].emissiveIntensity = isGreen ? 1.5 : 0.0;
      }
    },
  };
}

function createReflectiveChevronSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d8a61c';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 120, 120);

  ctx.fillStyle = '#181818';
  ctx.beginPath();
  ctx.moveTo(32, 18);
  ctx.lineTo(66, 18);
  ctx.lineTo(100, 64);
  ctx.lineTo(66, 110);
  ctx.lineTo(32, 110);
  ctx.lineTo(66, 64);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
