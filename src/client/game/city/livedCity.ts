import * as THREE from 'three';
import type { NeonTrack } from '../../../shared/track.js';
import { pedestrianPose, seededRandom } from './cityLayout.js';

class PropBatches {
  private buckets = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; colors: THREE.Color[] }>();
  public add(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Matrix4,
    position: [number, number, number], size: [number, number, number], color = 0xffffff, rotation = new THREE.Euler()): void {
    const key = geometry.uuid + material.uuid;
    let bucket = this.buckets.get(key);
    if (!bucket) { bucket = { geometry, material, matrices: [], colors: [] }; this.buckets.set(key, bucket); }
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(rotation), new THREE.Vector3(...size));
    bucket.matrices.push(parent.clone().multiply(local)); bucket.colors.push(new THREE.Color(color));
  }
  public finish(group: THREE.Group): void {
    for (const bucket of this.buckets.values()) {
      const mesh = new THREE.InstancedMesh(bucket.geometry, bucket.material, bucket.matrices.length);
      bucket.matrices.forEach((matrix, index) => { mesh.setMatrixAt(index, matrix); mesh.setColorAt(index, bucket.colors[index]); });
      mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
    }
  }
}

function signTexture(name: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#111b20'; context.fillRect(0, 0, 512, 128);
  context.fillStyle = accent; context.fillRect(12, 15, 5, 98);
  context.font = 'bold 39px Arial'; context.textAlign = 'center'; context.fillText(name, 270, 67);
  context.font = '13px Arial'; context.fillStyle = '#bcc1b3'; context.fillText('H A R B O R   D I S T R I C T', 270, 99);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

function wallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d')!, random = seededRandom(4421);
  context.fillStyle = '#c8c7bf'; context.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const shade = Math.floor(125 + random() * 105);
    context.fillStyle = `rgba(${shade},${shade},${shade - 8},0.18)`;
    context.fillRect(random() * 512, random() * 512, 1 + random() * 3, 1 + random() * 3);
  }
  for (let y = 0; y < 512; y += 128) {
    context.fillStyle = 'rgba(65,62,51,0.16)'; context.fillRect(0, y, 512, 2);
    for (let x = (y % 256 ? 128 : 0); x < 512; x += 256) context.fillRect(x, y, 2, 128);
  }
  for (let i = 0; i < 60; i++) {
    context.fillStyle = 'rgba(64,61,46,0.025)';
    context.fillRect(random() * 512, random() * 512, 2 + random() * 8, 12 + random() * 65);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(4, 2); return texture;
}

function steamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(210,220,226,0.22)'); gradient.addColorStop(1, 'rgba(210,220,226,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(canvas);
}

/** A dressed street frontage around the established Harbor road study. All content is cosmetic. */
export class LivedCity {
  public readonly coreGroup = new THREE.Group();
  public readonly detailGroup = new THREE.Group();
  private readonly litMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly steam: { sprite: THREE.Sprite; home: THREE.Vector3; phase: number }[] = [];
  private readonly people: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly limbs: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private motion = true;
  private time = 0;

  constructor(private readonly track: NeonTrack) {
    const random = seededRandom(11987), batches = new PropBatches();
    const box = new THREE.BoxGeometry(1, 1, 1), cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    const masonry = wallTexture(), relief = masonry.clone(); relief.colorSpace = THREE.NoColorSpace;
    const wall = new THREE.MeshStandardMaterial({ color: 0xffffff, map: masonry, bumpMap: relief, bumpScale: 0.025, roughness: 0.94 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.65, roughness: 0.58 });
    const timber = new THREE.MeshStandardMaterial({ color: 0x715a40, roughness: 0.88 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x152026, emissive: 0xffcc8e, emissiveIntensity: 0.55, roughness: 0.23, metalness: 0.2 });
    glass.userData.nightIntensity = 0.16; this.litMaterials.push(glass);
    const ring = new THREE.TorusGeometry(0.33, 0.026, 5, 16);
    const steamMap = steamTexture();
    const names = ['PORTSIDE', 'NIGHT OWL', 'NOODLE HOUSE', 'HARBOR MARKET', 'STUDIO 04', 'COFFEE WORKS', 'EASTERN HOTEL', 'THE CORNER'];
    const palette = [0x807a6d, 0x64584b, 0x78796f, 0x68615d, 0x8b8170];
    for (let block = 0; block < 8; block++) {
      const s = 15 + block * 26, frame = track.sampleAtS(s);
      for (const side of [-1, 1]) {
        const yaw = frame.yaw + side * Math.PI / 2;
        const root = new THREE.Matrix4().compose(new THREE.Vector3(frame.x + frame.rx * side * (track.halfWidth + 16), frame.y,
          frame.z + frame.rz * side * (track.halfWidth + 16)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
        const height = 10 + Math.floor(random() * 3) * 3.4, width = 23 + random() * 2;
        batches.add(box, wall, root, [0, height / 2, 0], [width, height, 8], palette[(block + (side === 1 ? 2 : 0)) % palette.length]);
        batches.add(box, wall, root, [0, 0.02, 10], [25.9, 0.2, 12], 0x67665f);
        batches.add(box, metal, root, [0, height + 0.15, 0], [width + 0.4, 0.3, 8.4], 0x343b3e);
        // Recessed shopfronts, doors, frames and a shallow cloth awning.
        for (const x of [-7.5, -2.5, 2.5, 7.5]) {
          batches.add(box, metal, root, [x, 1.65, 4.1], [4.6, 3.3, 0.22], 0x252c2c);
          const shuttered = random() < 0.2;
          batches.add(box, shuttered ? metal : glass, root, [x, 1.65, 4.24], [4.15, 2.85, 0.04], shuttered ? 0x555a55 : 0xffffff);
          if (shuttered) for (let y = 0.35; y < 3; y += 0.16) batches.add(box, metal, root, [x, y, 4.28], [4.15, 0.025, 0.03], 0x3e4643);
          batches.add(box, metal, root, [x, 1.65, 4.28], [0.07, 2.85, 0.06], 0x63645b);
          batches.add(box, timber, root, [x, 3.7, 4.65], [4.5, 0.12, 1.6]);
          // A few display shelves behind the glass sell the impression of an interior.
          if (!shuttered) for (let shelf = 0; shelf < 2; shelf++) batches.add(box, timber, root, [x, 0.7 + shelf * 0.65, 4.3], [3.6, 0.08, 0.15]);
        }
        for (let y = 5.7; y < height - 1; y += 3.4) for (let x = -9; x < 10; x += 3) {
          batches.add(box, metal, root, [x, y, 4.12], [1.65, 2.1, 0.16], 0x3c4140);
          const lit = random() > 0.52;
          batches.add(box, lit ? glass : metal, root, [x, y, 4.22], [1.4, 1.85, 0.04], lit ? 0xffffff : 0x1c2a30);
          batches.add(box, wall, root, [x, y - 1.1, 4.3], [1.95, 0.13, 0.55], 0x8c897d);
        }
        const texture = signTexture(names[(block + (side === 1 ? 3 : 0)) % names.length], block % 3 ? '#edce9b' : '#8bc8c1');
        const signMaterial = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.7 });
        signMaterial.userData.nightIntensity = 0.65; this.litMaterials.push(signMaterial);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 1.45), signMaterial);
        const signLocal = new THREE.Matrix4().makeTranslation(0, 4.4, 4.3);
        sign.applyMatrix4(root.clone().multiply(signLocal)); this.coreGroup.add(sign);
        // Benches, litter bins, bollards and a parked bicycle all stay behind the barrier.
        for (const z of [10.7, 11.15, 11.6]) batches.add(box, timber, root, [-6, 0.65, z], [2.5, 0.12, 0.35]);
        for (const x of [-7, -5]) batches.add(box, metal, root, [x, 0.34, 11.1], [0.08, 0.65, 1.1], 0x353b3a);
        for (let slat = 0; slat < 3; slat++) batches.add(box, timber, root, [-6, 0.9 + slat * 0.18, 10.5], [2.5, 0.12, 0.12]);
        batches.add(cylinder, metal, root, [4, 0.62, 10.8], [0.65, 1.15, 0.65], 0x354c45);
        batches.add(cylinder, metal, root, [4, 1.21, 10.8], [0.73, 0.12, 0.73], 0x252b29);
        for (const x of [-11, -9.5, 9.5, 11]) batches.add(cylinder, metal, root, [x, 0.55, 13.2], [0.11, 1.0, 0.11], 0x464b47);
        for (const x of [7.5, 8.6]) batches.add(ring, metal, root, [x, 0.43, 11.8], [1, 1, 1], 0x1e2324);
        batches.add(box, metal, root, [8.05, 0.65, 11.8], [1.1, 0.045, 0.045], 0x9e5a3b, new THREE.Euler(0, 0, 0.4));
        batches.add(box, metal, root, [8.05, 0.65, 11.8], [1.1, 0.045, 0.045], 0x9e5a3b, new THREE.Euler(0, 0, -0.4));
        batches.add(box, metal, root, [8.55, 0.88, 11.8], [0.045, 0.5, 0.045], 0xb7b4a5);
        // Small fire hydrant at the pavement edge.
        batches.add(cylinder, metal, root, [-1, 0.48, 13.3], [0.3, 0.8, 0.3], 0x8b3e27);
        batches.add(cylinder, metal, root, [-1, 0.9, 13.3], [0.42, 0.12, 0.42], 0x8b3e27);
        batches.add(box, metal, root, [-1, 0.65, 13.3], [0.64, 0.13, 0.13], 0x8b3e27);
        // Rooftop ventilation and an occasional plume of warm exhaust air.
        batches.add(box, metal, root, [5, height + 0.6, -1], [2.2, 1.2, 1.7], 0x62696a);
        if (block % 3 === 0) {
          const home = new THREE.Vector3(5, height + 1.3, -1).applyMatrix4(root);
          for (let i = 0; i < 3; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamMap, transparent: true, opacity: 0.3, depthWrite: false, color: 0xa7b1b6 }));
            this.detailGroup.add(sprite); this.steam.push({ sprite, home, phase: i / 3 + block * 0.17 });
          }
        }
      }
    }
    // Dockside props at the far end: corrugated containers and weathered drums.
    for (const side of [-1, 1]) {
      const frame = track.sampleAtS(215);
      const root = new THREE.Matrix4().makeTranslation(frame.x + frame.rx * side * (track.halfWidth + 20), frame.y, frame.z);
      batches.add(box, metal, root, [0, 1.4, 0], [2.5, 2.8, 8.5], side === 1 ? 0x6d4934 : 0x385553);
      for (let z = -4; z < 4.1; z += 0.26) for (const x of [-1.27, 1.27]) batches.add(box, metal, root, [x, 1.4, z], [0.06, 2.65, 0.05], 0x4d4d42);
      for (let i = 0; i < 3; i++) {
        batches.add(cylinder, metal, root, [4 + i * 0.8, 0.57, i % 2], [0.65, 1.1, 0.65], 0x765439);
        for (const y of [0.28, 0.85]) batches.add(cylinder, metal, root, [4 + i * 0.8, y, i % 2], [0.69, 0.05, 0.69], 0x383b36);
      }
    }
    batches.finish(this.coreGroup);
    // Instanced pedestrians: bounded pavement paths, never collision actors or road obstacles.
    const count = 12;
    this.people = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), count);
    this.heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 7, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), count);
    this.limbs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.065, 1, 6), new THREE.MeshStandardMaterial({ color: 0x30373a, roughness: 1 }), count * 4);
    this.people.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.limbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      this.people.setColorAt(i, new THREE.Color([0x7f6750, 0x526a72, 0x4a4e42, 0x8b6b59, 0x343d4d][i % 5]));
      this.heads.setColorAt(i, new THREE.Color([0x946d4d, 0xc8a280, 0x684833, 0xb18867][i % 4]));
    }
    this.people.frustumCulled = this.heads.frustumCulled = this.limbs.frustumCulled = false;
    this.detailGroup.add(this.people, this.heads, this.limbs);
    // Retain an explicit clear separation between the cosmetic and physical worlds.
    this.coreGroup.name = 'harbor-street-frontages-and-props'; this.detailGroup.name = 'harbor-ambient-life';
    this.update(0);
  }

  public setDusk(dusk: boolean): void { for (const material of this.litMaterials) material.emissiveIntensity = dusk ? material.userData.nightIntensity : 0.03; }
  public setMotion(enabled: boolean): void { this.motion = enabled; }
  public update(dt: number): void {
    if (this.motion) this.time += dt;
    for (const puff of this.steam) {
      const age = (this.time * 0.13 + puff.phase) % 1;
      puff.sprite.position.copy(puff.home).add(new THREE.Vector3(age * 2, age * 4, Math.sin(age * 4 + puff.phase) * 0.4));
      puff.sprite.scale.setScalar(1 + age * 2.8); (puff.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(age * Math.PI) * 0.22;
    }
    for (let i = 0; i < this.people.count; i++) {
      const pose = pedestrianPose(this.time, i), frame = this.track.sampleAtS(pose.s);
      const lat = Math.sign(pose.lat) * (this.track.halfWidth + Math.abs(pose.lat));
      const x = frame.x + frame.rx * lat, z = frame.z + frame.rz * lat, yaw = frame.yaw + (pose.direction < 0 ? Math.PI : 0);
      this.dummy.rotation.set(0, yaw, 0); this.dummy.position.set(x, frame.y + 1.1, z); this.dummy.scale.set(0.4, 0.56, 0.24); this.dummy.updateMatrix(); this.people.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.y = frame.y + 1.56; this.dummy.scale.setScalar(1); this.dummy.updateMatrix(); this.heads.setMatrixAt(i, this.dummy.matrix);
      for (let limb = 0; limb < 4; limb++) {
        const arm = limb >= 2, side = limb % 2 ? -1 : 1;
        const lateral = side * (arm ? 0.25 : 0.12), swing = pose.gait * side * (arm ? -0.09 : 0.12);
        this.dummy.position.set(x + Math.cos(yaw) * lateral + Math.sin(yaw) * swing, frame.y + (arm ? 1.05 : 0.47), z - Math.sin(yaw) * lateral + Math.cos(yaw) * swing);
        this.dummy.rotation.set(pose.gait * side * (arm ? -0.24 : 0.3), yaw, 0);
        this.dummy.scale.set(arm ? 0.8 : 1, arm ? 0.53 : 0.75, 1); this.dummy.updateMatrix(); this.limbs.setMatrixAt(i * 4 + limb, this.dummy.matrix);
      }
    }
    this.people.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = this.limbs.instanceMatrix.needsUpdate = true;
  }
}
