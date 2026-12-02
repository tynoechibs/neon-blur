import * as THREE from 'three';

function extrudedProfile(points: [number, number][], length: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]);
  for (const point of points.slice(1)) shape.lineTo(...point);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 });
  geometry.translate(0, 0, -length / 2);
  return geometry;
}

export function createJerseyBarrier(length: number): THREE.BufferGeometry {
  // Wide foot, sloping wheel deflector and narrow vertical upper wall.
  return extrudedProfile([
    [-0.46,-0.56],[0.46,-0.56],[0.46,-0.38],[0.24,-0.13],
    [0.14,0.22],[0.14,0.56],[-0.14,0.56],[-0.14,0.22],[-0.24,-0.13],[-0.46,-0.38],
  ], length);
}

export function createWBeam(length: number): THREE.BufferGeometry {
  // Folded double corrugation with finite steel thickness rather than a box beam.
  const face: [number, number][] = [[0,-0.18],[0.075,-0.12],[0.075,-0.07],[0,-0.015],
    [0,0.015],[0.075,0.07],[0.075,0.12],[0,0.18]];
  return extrudedProfile([...face, ...face.slice().reverse().map(([x,y]): [number,number] => [x-0.018,y])], length);
}
