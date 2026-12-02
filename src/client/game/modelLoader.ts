import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CarId } from '../../shared/types.js';

const modelCache = new Map<CarId, Promise<THREE.Group | null>>();
let manifestPromise: Promise<Set<string>> | null = null;
let gltfLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (gltfLoader) return gltfLoader;
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  return gltfLoader;
}

function getAvailableModels(): Promise<Set<string>> {
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch('/assets/models/manifest.json')
    .then((r) => (r.ok ? r.json() : { models: [] }))
    .then((data: { models?: string[] }) => new Set(Array.isArray(data?.models) ? data.models : []))
    .catch(() => new Set<string>());
  return manifestPromise;
}

/**
 * Checks `/assets/models/manifest.json` for optional custom Draco-compressed `.glb` models.
 * Returns a normalized cloned Group (centered XZ, grounded Y=0, scaled to ~4.65m length)
 * or `null` if no custom `.glb` is configured.
 */
export function loadCustomCarModel(carId: CarId): Promise<THREE.Group | null> {
  const existing = modelCache.get(carId);
  if (existing) {
    return existing.then((g) => (g ? g.clone(true) : null));
  }

  const url = `/assets/models/${carId}.glb`;
  const promise = (async (): Promise<THREE.Group | null> => {
    try {
      const available = await getAvailableModels();
      if (!available.has(carId)) return null;

      const gltf = await getLoader().loadAsync(url);
      const raw = gltf.scene;
      const box = new THREE.Box3().setFromObject(raw);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxHoriz = Math.max(size.x, size.z, 0.001);
      const targetLen = 4.65;
      const scale = targetLen / maxHoriz;

      const wrapper = new THREE.Group();
      raw.scale.setScalar(scale);
      raw.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      if (size.x > size.z * 1.15) {
        raw.rotation.y = -Math.PI / 2;
      }
      wrapper.add(raw);
      return wrapper;
    } catch {
      return null;
    }
  })();

  modelCache.set(carId, promise);
  return promise.then((g) => (g ? g.clone(true) : null));
}
