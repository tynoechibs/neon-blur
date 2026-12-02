import * as THREE from 'three';
import { NeonTrack } from '../../../shared/track.js';
import { UrbanMaterialLibrary } from '../materials.js';
import { occupiedFacades } from './occupiedFacades.js';

export interface CityBuildResult {
  coreGroup: THREE.Group;
  detailGroup: THREE.Group;
  setDusk: (dusk: boolean) => void;
}

/**
 * Generates grounded multi-story modular downtown architecture across 3 archetypes:
 * 1. Commercial glass curtain towers (aluminium mullions + reflective glass)
 * 2. Precast concrete brutalist blocks (#8A8580, roughness 0.9)
 * 3. Dark red industrial brick facades
 * Includes procedural rooftop clutter (HVAC, dishes, antennas, access huts) and LOD tiering.
 */
export function buildUrbanBuildings(
  track: NeonTrack,
  mats: UrbanMaterialLibrary
): CityBuildResult {
  const coreGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  const setDusk = occupiedFacades([mats.curtainGlassOpaque, mats.brutalistConcrete, mats.redBrick]);

  let seed = 482711;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const glassNearMatrices: THREE.Matrix4[] = [];
  const glassFarMatrices: THREE.Matrix4[] = [];
  const mullionMatrices: THREE.Matrix4[] = [];
  const brutalistNearMatrices: THREE.Matrix4[] = [];
  const brutalistFarMatrices: THREE.Matrix4[] = [];
  const brickNearMatrices: THREE.Matrix4[] = [];
  const brickFarMatrices: THREE.Matrix4[] = [];

  // Rooftop clutter pools
  const hvacMatrices: THREE.Matrix4[] = [];
  const hutMatrices: THREE.Matrix4[] = [];
  const antennaMatrices: THREE.Matrix4[] = [];
  const dishMatrices: THREE.Matrix4[] = [];

  const dummy = new THREE.Object3D();
  const minClearance = track.halfWidth + 16;

  for (let attempt = 0; attempt < 560; attempt++) {
    const bx = -240 + rand() * 860;
    const bz = -680 + rand() * 1360;
    const w = 18 + rand() * 28;
    const d = 18 + rand() * 28;
    const archetype = Math.floor(rand() * 3); // 0: glass tower, 1: brutalist, 2: brick

    // Industrial brick tends to be mid-rise; glass towers tallest
    const h =
      archetype === 0
        ? 48 + Math.pow(rand(), 1.3) * 145
        : archetype === 1
          ? 28 + Math.pow(rand(), 1.4) * 76
          : 18 + rand() * 34;

    const proj = track.projectPoint(bx, bz);
    const dist = Math.sqrt(proj.distSq);
    const footprintRadius = Math.max(w, d) * 0.72;
    if (dist < minClearance + footprintRadius) continue;

    const isNear = dist < 165;
    const rotY = Math.floor(rand() * 4) * (Math.PI * 0.5);

    dummy.position.set(bx, h * 0.5 - 2.2, bz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    const mat4 = dummy.matrix.clone();

    if (archetype === 0) {
      if (isNear && glassNearMatrices.length < 55) {
        glassNearMatrices.push(mat4);
        // Horizontal aluminium floor spandrels around near glass towers
        const floors = Math.min(18, Math.floor(h / 5.5));
        for (let f = 1; f < floors; f++) {
          if (mullionMatrices.length >= 650) break;
          dummy.position.set(bx, -2.2 + f * (h / floors), bz);
          dummy.rotation.set(0, rotY, 0);
          dummy.scale.set(w + 0.35, 0.45, d + 0.35);
          dummy.updateMatrix();
          mullionMatrices.push(dummy.matrix.clone());
        }
      } else if (glassFarMatrices.length < 110) {
        glassFarMatrices.push(mat4);
      } else {
        continue;
      }
    } else if (archetype === 1) {
      if (isNear && brutalistNearMatrices.length < 65) {
        brutalistNearMatrices.push(mat4);
      } else if (brutalistFarMatrices.length < 110) {
        brutalistFarMatrices.push(mat4);
      } else {
        continue;
      }
    } else {
      if (isNear && brickNearMatrices.length < 60) {
        brickNearMatrices.push(mat4);
      } else if (brickFarMatrices.length < 90) {
        brickFarMatrices.push(mat4);
      } else {
        continue;
      }
    }

    // Add procedural rooftop clutter (HVAC handlers, stair access huts, satellite dishes, antennas) on near/mid buildings
    if (isNear) {
      const roofY = h - 2.2;

      // Maintenance access hut
      if (hutMatrices.length < 160) {
        dummy.position.set(bx + (rand() - 0.5) * w * 0.35, roofY + 1.8, bz + (rand() - 0.5) * d * 0.35);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(4.5 + rand() * 3, 3.6, 4.5 + rand() * 3);
        dummy.updateMatrix();
        hutMatrices.push(dummy.matrix.clone());
      }

      // 2-3 HVAC air handler units
      const hvacCount = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < hvacCount && hvacMatrices.length < 360; k++) {
        dummy.position.set(
          bx + (rand() - 0.5) * w * 0.6,
          roofY + 0.9,
          bz + (rand() - 0.5) * d * 0.6
        );
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(2.2 + rand() * 1.6, 1.8, 1.8 + rand() * 1.4);
        dummy.updateMatrix();
        hvacMatrices.push(dummy.matrix.clone());
      }

      // Antenna mast on taller towers
      if (h > 55 && antennaMatrices.length < 100) {
        const antH = 9 + rand() * 14;
        dummy.position.set(bx + (rand() - 0.5) * w * 0.25, roofY + antH * 0.5, bz + (rand() - 0.5) * d * 0.25);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.28, antH, 0.28);
        dummy.updateMatrix();
        antennaMatrices.push(dummy.matrix.clone());
      }

      // Satellite dish
      if (rand() < 0.55 && dishMatrices.length < 110) {
        dummy.position.set(bx + (rand() - 0.5) * w * 0.55, roofY + 1.6, bz + (rand() - 0.5) * d * 0.55);
        dummy.rotation.set(0.55, rand() * Math.PI * 2, 0);
        dummy.scale.set(1.6, 1.6, 1.6);
        dummy.updateMatrix();
        dishMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  const addInstanced = (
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

  // Near LOD buildings (cast & receive real sunlight shadows)
  addInstanced(boxGeo, mats.curtainGlassOpaque, glassNearMatrices, coreGroup, true, true);
  addInstanced(boxGeo, mats.mullionAluminium, mullionMatrices, detailGroup, false, true);
  addInstanced(boxGeo, mats.brutalistConcrete, brutalistNearMatrices, coreGroup, true, true);
  addInstanced(boxGeo, mats.redBrick, brickNearMatrices, coreGroup, true, true);

  // Distant LOD silhouettes (no shadow casting for 60 FPS, naturally faded by atmospheric fog)
  addInstanced(boxGeo, mats.curtainGlassOpaque, glassFarMatrices, detailGroup, false, false);
  addInstanced(boxGeo, mats.brutalistConcrete, brutalistFarMatrices, detailGroup, false, false);
  addInstanced(boxGeo, mats.redBrick, brickFarMatrices, detailGroup, false, false);

  // Rooftop clutter
  addInstanced(boxGeo, mats.galvanizedPole, hvacMatrices, detailGroup, true, true);
  addInstanced(boxGeo, mats.concrete, hutMatrices, detailGroup, true, true);
  addInstanced(new THREE.CylinderGeometry(0.4, 0.7, 1, 6), mats.darkSteel, antennaMatrices, detailGroup, false, false);
  addInstanced(
    new THREE.ConeGeometry(0.9, 0.45, 10, 1, true),
    mats.galvanizedPole,
    dishMatrices,
    detailGroup,
    false,
    false
  );

  return { coreGroup, detailGroup, setDusk };
}
