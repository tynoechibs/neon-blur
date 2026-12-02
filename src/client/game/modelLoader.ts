import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CarId } from '../../shared/types.js';
import { normalizeCarModel } from './modelNormalization.js';

export interface CarModelSpec {
  id: CarId;
  url: string;
  yawDegrees?: number;
  length?: number;
  includesWheels?: boolean;
  wheels?: { name: string; front: boolean; radius?: number }[];
  paintMeshes?: string[];
  brakeMeshes?: string[];
  author?: string;
  source?: string;
  license?: string;
}
export interface CustomCarModel { group: THREE.Group; spec: CarModelSpec }

const modelCache = new Map<CarId, Promise<CustomCarModel | null>>();
let manifestPromise: Promise<CarModelSpec[]> | null = null;
let gltfLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (gltfLoader) return gltfLoader;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/assets/draco/');
  gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  return gltfLoader;
}

function getAvailableModels(): Promise<CarModelSpec[]> {
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch('/assets/models/manifest.json')
    .then((r) => (r.ok ? r.json() : { models: [] }))
    .then((data: { models?: (CarId | CarModelSpec)[] }) =>
      (Array.isArray(data?.models) ? data.models : []).map((entry) =>
        typeof entry === 'string' ? { id: entry, url: `/assets/models/${entry}.glb` } : entry))
    .catch(() => []);
  return manifestPromise;
}

export function disposeModelGeometry(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    geometries.add(obj.geometry);
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(mat);
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
  // Textures belong to cached sources and are shared across instances.
}

/** Instances own their materials/geometries; paint and damage cannot leak to rivals. */
export async function loadCustomCarModel(carId: CarId): Promise<CustomCarModel | null> {
  let cached = modelCache.get(carId);
  if (!cached) {
    cached = (async () => {
      try {
        const spec = (await getAvailableModels()).find((entry) => entry.id === carId);
        if (!spec) return null;
        const gltf = await getLoader().loadAsync(spec.url);
        return { group: normalizeCarModel(gltf.scene, spec.yawDegrees, spec.length), spec };
      } catch (error) {
        console.warn(`Custom model unavailable for ${carId}; using procedural car.`, error);
        return null;
      }
    })();
    modelCache.set(carId, cached);
  }
  const model = await cached;
  if (!model) return null;
  const group = cloneSkeleton(model.group) as THREE.Group;
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry = obj.geometry.clone();
    obj.material = Array.isArray(obj.material)
      ? obj.material.map((mat) => mat.clone()) : obj.material.clone();
  });
  return { group, spec: model.spec };
}
