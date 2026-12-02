import * as THREE from 'three';

/** Rotate first, then measure world bounds so off-origin/X-forward exports stay centered. */
export function normalizeCarModel(raw: THREE.Group, yawDegrees?: number, length = 4.65): THREE.Group {
  const oriented = new THREE.Group();
  oriented.add(raw);
  const original = new THREE.Box3().setFromObject(oriented);
  const size = original.getSize(new THREE.Vector3());
  oriented.rotation.y = THREE.MathUtils.degToRad(yawDegrees ?? (size.x > size.z * 1.15 ? -90 : 0));
  oriented.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(oriented);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  if (bounds.isEmpty() || !Number.isFinite(dimensions.z) || dimensions.z < 0.001 ||
      !Number.isFinite(length) || length <= 0) throw new Error('Car model has invalid dimensions');
  const scale = length / dimensions.z;
  oriented.scale.setScalar(scale);
  oriented.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  const wrapper = new THREE.Group();
  wrapper.add(oriented);
  return wrapper;
}
