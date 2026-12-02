import type { NeonTrack } from '../../../shared/track.js';

export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}

export interface TreePlacement { x: number; y: number; z: number; scale: number; yaw: number; variant: number; s: number; lat: number }
export function treePlacements(track: NeonTrack): TreePlacement[] {
  const random = seededRandom(77123);
  const placements: TreePlacement[] = [];
  for (let s = 14; s < track.length; s += 23) {
    const frame = track.sampleAtS(s);
    if (frame.y > 2 || (s > track.tunnelStartS - 18 && s < track.tunnelEndS + 18)) continue;
    for (const side of [-1, 1]) {
      if (random() < 0.3) continue;
      const scale = 0.8 + random() * 0.5;
      const lat = side * (track.halfWidth + 5.8 + random() * 1.3);
      const x = frame.x + frame.rx * lat, z = frame.z + frame.rz * lat;
      // Reject secondary nearby track sections too, not just the current spline sample.
      if (Math.sqrt(track.projectPoint(x, z).distSq) < track.halfWidth + 3.4) continue;
      placements.push({ x, y: frame.y, z, scale, yaw: random() * Math.PI * 2,
        variant: Math.floor(random() * 3), s, lat });
    }
  }
  return placements;
}

export function pedestrianPose(time: number, index: number): { s: number; lat: number; direction: number; gait: number } {
  const phase = (time * (0.75 + (index % 3) * 0.12) + index * 14.7) % 130;
  const direction = phase < 65 ? 1 : -1;
  return { s: 40 + (phase < 65 ? phase : 130 - phase), lat: (index % 2 ? 1 : -1) * (8.8 + (index % 3) * 0.35),
    direction, gait: Math.sin(time * 5.5 + index * 1.7) };
}
