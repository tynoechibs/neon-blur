import * as THREE from 'three';
import type { CarWheelSpec } from './modelLoader.js';

export interface VehicleWheel {
  wheel: THREE.Object3D;
  pivot: THREE.Group;
  spin: THREE.Group;
  front: boolean;
  radius: number;
}

/** Flatten imported axes into metre-scaled game space, retaining the authored bind transform. */
export function bindVehicleWheels(model: THREE.Group, destination: THREE.Group, definitions: CarWheelSpec[]): VehicleWheel[] {
  model.updateWorldMatrix(true, true); destination.updateWorldMatrix(true, false);
  const inverseDestination = destination.matrixWorld.clone().invert();
  const result: VehicleWheel[] = [];
  for (const definition of definitions) {
    const wheel = model.getObjectByName(definition.name);
    if (!wheel?.parent) continue;
    const bounds = new THREE.Box3();
    wheel.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.computeBoundingBox();
      const transform = inverseDestination.clone().multiply(object.matrixWorld);
      if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox.clone().applyMatrix4(transform));
    });
    if (bounds.isEmpty()) continue;
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = definition.radius ?? (bounds.max.y - bounds.min.y) / 2;
    const bind = wheel.matrixWorld.clone();
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.name = `hub-${definition.name}`; spin.name = `spin-${definition.name}`;
    pivot.position.copy(center);
    destination.add(pivot); pivot.add(spin); pivot.updateMatrixWorld(true);
    wheel.removeFromParent();
    const local = new THREE.Matrix4().copy(spin.matrixWorld).invert().multiply(bind);
    local.decompose(wheel.position, wheel.quaternion, wheel.scale); spin.add(wheel);
    result.push({ wheel, pivot, spin, front: definition.front, radius: Math.max(0.1, radius) });
  }
  return result;
}

export function updateVehicleWheels(wheels: VehicleWheel[], speed: number, steer: number, dt: number): void {
  for (const { pivot, spin, front, radius } of wheels) {
    pivot.rotation.y = front ? steer : 0;
    spin.rotation.x = (spin.rotation.x + speed * dt / radius) % (Math.PI * 2);
  }
}

export function addPerformanceBrakes(wheels: VehicleWheel[], color: string): THREE.MeshStandardMaterial {
  const rotor = new THREE.MeshStandardMaterial({ color: 0x737b82, metalness: 0.9, roughness: 0.36, emissive: 0xe74312, emissiveIntensity: 0 });
  const caliper = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.34 });
  for (const rig of wheels) {
    rig.wheel.traverse(obj => { if (/^brake(_\d+)?$/i.test(obj.name)) obj.visible = false; });
    const side = Math.sign(rig.pivot.position.x) || 1;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rig.radius * 0.72, rig.radius * 0.72, 0.025, 32), rotor);
    disc.rotation.z = Math.PI / 2; disc.position.x = side * 0.06;
    rig.spin.add(disc);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.095, rig.radius * 0.6, rig.radius * 0.24), caliper);
    housing.position.set(side * 0.075, 0.015, -rig.radius * 0.53); rig.pivot.add(housing);
  }
  return rotor;
}

/** Material-slot selection must not replace unrelated glass or trim in a multi-material mesh. */
export function mapVehicleMaterials(mesh: THREE.Mesh, meshNames: string[] | undefined, materialNames: string[] | undefined,
  replacement: THREE.Material): boolean {
  let changed = false;
  const mapped = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(material => {
    if (meshNames?.includes(mesh.name) || materialNames?.includes(material.name)) { changed = true; return replacement; }
    return material;
  });
  mesh.material = Array.isArray(mesh.material) ? mapped : mapped[0];
  // Imported materials can be shared by several meshes in this instance; dispose them at instance teardown.
  return changed;
}
