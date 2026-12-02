import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { NeonTrack } from '../../../shared/track.js';
import { seededRandom, treePlacements } from './cityLayout.js';

export function treeGeometry(variant: number): { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const random = seededRandom(9127 + variant * 331);
  const branches: THREE.BufferGeometry[] = [];
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const branch = (a: THREE.Vector3, b: THREE.Vector3, bottom: number, top: number) => {
    const direction = b.clone().sub(a);
    const geometry = new THREE.CylinderGeometry(top, bottom, direction.length(), 7, 1);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    branches.push(geometry);
  };
  const height = variant === 1 ? 7.8 : 6.5;
  let previous = new THREE.Vector3();
  for (let i = 1; i <= 5; i++) {
    const next = new THREE.Vector3(Math.sin(i * 0.7) * 0.2, i * height / 5, Math.cos(i) * 0.14);
    branch(previous, next, 0.22 * (1 - (i - 1) / 6), 0.22 * (1 - i / 6)); previous = next;
  }
  for (let i = 0; i < 11; i++) {
    const angle = i * 2.4 + random() * 0.45;
    const reach = (variant === 1 ? 1.5 : 2.3) * (0.7 + random() * 0.4);
    const origin = new THREE.Vector3(0, 2.3 + i * 0.24, 0);
    const tip = new THREE.Vector3(Math.cos(angle) * reach, origin.y + 1.5 + random(), Math.sin(angle) * reach);
    branch(origin, tip, 0.095, 0.025);
    for (let twig = 0; twig < 3; twig++) {
      const end = tip.clone().add(new THREE.Vector3((random() - 0.5) * 1.3, 0.4 + random() * 0.8, (random() - 0.5) * 1.3));
      branch(tip, end, 0.028, 0.008);
    }
  }
  // Hundreds of separate leafy twigs, with holes and an irregular perimeter.
  for (let i = 0; i < 310; i++) {
    const angle = random() * Math.PI * 2, polar = Math.acos(random() * 2 - 1);
    const radius = Math.pow(random(), 0.32);
    const width = variant === 1 ? 1.65 : 2.7;
    const center = new THREE.Vector3(Math.cos(angle) * Math.sin(polar) * radius * width,
      height - 1.9 + Math.cos(polar) * radius * (variant === 1 ? 2.8 : 1.9),
      Math.sin(angle) * Math.sin(polar) * radius * width);
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * 2.8, random() * 6.28, random() * 3));
    const size = 0.65 + random() * 0.6, base = positions.length / 3;
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const vertex = new THREE.Vector3(x * size * 0.6, y * size, 0).applyQuaternion(quaternion).add(center);
      positions.push(vertex.x, vertex.y, vertex.z); normals.push(normal.x, normal.y, normal.z);
      uvs.push((x + 1) / 2, (y + 1) / 2);
    }
    indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); leaves.setIndex(indices);
  const wood = mergeGeometries(branches)!; branches.forEach((geometry) => geometry.dispose());
  return { wood, leaves };
}

function leafTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 256;
  const context = canvas.getContext('2d')!, random = seededRandom(731);
  context.strokeStyle = '#58683d'; context.lineWidth = 2;
  context.beginPath(); context.moveTo(64, 247); context.quadraticCurveTo(48, 110, 66, 12); context.stroke();
  for (let i = 0; i < 23; i++) {
    const y = 22 + i * 9, side = i % 2 ? -1 : 1, x = 61 + side * (13 + random() * 18);
    context.save(); context.translate(x, y); context.rotate(side * -0.65);
    const gradient = context.createLinearGradient(-10, 0, 10, 0);
    gradient.addColorStop(0, '#243f21'); gradient.addColorStop(0.5, i % 3 ? '#66804a' : '#8d9955'); gradient.addColorStop(1, '#304d29');
    context.fillStyle = gradient; context.beginPath();
    context.moveTo(0, -18); context.bezierCurveTo(15, -4, 11, 14, 0, 20);
    context.bezierCurveTo(-10, 9, -12, -6, 0, -18); context.fill();
    context.strokeStyle = '#abb573'; context.lineWidth = 0.6; context.beginPath(); context.moveTo(0, -14); context.lineTo(0, 17); context.stroke(); context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}

export class NaturalTrees {
  public readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly motion = { value: 1 };

  constructor(track: NeonTrack) {
    const atlas = leafTexture(), placements = treePlacements(track), dummy = new THREE.Object3D();
    const wind = (material: THREE.Material) => {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTreeTime = this.time; shader.uniforms.uTreeMotion = this.motion;
        shader.vertexShader = 'uniform float uTreeTime; uniform float uTreeMotion;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vec3 treeWorld=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz;
          float bend=clamp((position.y-2.0)/5.0,0.0,1.0);
          transformed.x += uTreeMotion*bend*(sin(uTreeTime*0.85+treeWorld.z*0.3)*0.09+sin(uTreeTime*2.3+treeWorld.x)*0.025);
          transformed.z += uTreeMotion*bend*sin(uTreeTime*0.65+treeWorld.x*0.4)*0.06;
        `);
      };
      material.customProgramCacheKey = () => 'leaf-wind-v1';
    };
    for (let variant = 0; variant < 3; variant++) {
      const list = placements.filter((placement) => placement.variant === variant);
      if (!list.length) continue;
      const geometry = treeGeometry(variant);
      const foliage = new THREE.MeshStandardMaterial({ map: atlas, color: [0xb6c199, 0xc0bf91, 0x93ad80][variant],
        roughness: 0.95, metalness: 0, alphaTest: 0.45, side: THREE.DoubleSide });
      foliage.forceSinglePass = true; wind(foliage);
      const bark = new THREE.MeshStandardMaterial({ color: variant === 1 ? 0x82786a : 0x554735, roughness: 1 });
      const wood = new THREE.InstancedMesh(geometry.wood, bark, list.length);
      const leaves = new THREE.InstancedMesh(geometry.leaves, foliage, list.length);
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.45, side: THREE.DoubleSide });
      wind(depth); leaves.customDepthMaterial = depth;
      list.forEach((placement, index) => {
        dummy.position.set(placement.x, placement.y, placement.z); dummy.rotation.set(0, placement.yaw, 0);
        dummy.scale.setScalar(placement.scale); dummy.updateMatrix();
        wood.setMatrixAt(index, dummy.matrix); leaves.setMatrixAt(index, dummy.matrix);
      });
      wood.castShadow = leaves.castShadow = true; wood.receiveShadow = leaves.receiveShadow = true;
      wood.name = 'branching-tree-trunks'; leaves.name = 'alpha-cutout-tree-foliage';
      this.group.add(wood, leaves);
    }
  }
  public update(time: number): void { this.time.value = time; }
  public setMotion(enabled: boolean): void { this.motion.value = enabled ? 1 : 0; }
}
