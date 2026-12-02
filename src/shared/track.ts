import { PowerUpType, TrackId } from './types.js';

/**
 * Coordinate convention (Three.js right-handed Y-up):
 * - Forward from yaw: (sin(yaw), 0, cos(yaw))
 * - Right vector: forward x up = (-cos(yaw), 0, sin(yaw))
 * - Positive lateral offset (`lat > 0`) lies along `right` (right side of road).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackSample {
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  yaw: number;
  curvature: number; // signed rad/m (+ = curving left, - = curving right)
}

export interface TrackProjection {
  s: number;
  lat: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  yaw: number;
  curvature: number;
  distSq: number;
}

export interface CheckpointDef {
  index: number;
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
}

export interface PowerUpPadDef {
  id: number;
  type: PowerUpType;
  s: number;
  lat: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface GridSlot {
  index: number;
  s: number;
  lat: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface TrackBlueprint {
  id: TrackId;
  halfWidth: number;
  controlPoints: Vec3[];
  tunnelRange: [number, number];
  startOffsetS: number;
  padRows: Array<{ sFrac: number; lanes: Array<{ lat: number; type: PowerUpType }> }>;
}

const TRACK_BLUEPRINTS: Record<TrackId, TrackBlueprint> = {
  harbor_expressway: {
    id: 'harbor_expressway',
    halfWidth: 14.5,
    startOffsetS: 160,
    tunnelRange: [0.88, 0.955],
    controlPoints: [
      { x: 0, y: 0, z: -150 },
      { x: 0, y: 0, z: 20 },
      { x: 0, y: 0, z: 210 },
      { x: 18, y: 1.5, z: 345 },
      { x: 95, y: 4.5, z: 445 },
      { x: 225, y: 7.5, z: 465 },
      { x: 340, y: 10.5, z: 390 },
      { x: 385, y: 12.0, z: 240 },
      { x: 375, y: 9.5, z: 80 },
      { x: 315, y: 4.5, z: -55 },
      { x: 235, y: 2.0, z: -165 },
      { x: 315, y: 1.0, z: -290 },
      { x: 270, y: 0.0, z: -425 },
      { x: 140, y: 0.0, z: -475 },
      { x: 25, y: 0.0, z: -405 },
      { x: -12, y: 0.0, z: -285 },
    ],
    padRows: [
      {
        sFrac: 0.115,
        lanes: [
          { lat: -8.5, type: 'nitro' },
          { lat: -2.8, type: 'shunt' },
          { lat: 2.8, type: 'shield' },
          { lat: 8.5, type: 'bolt' },
        ],
      },
      {
        sFrac: 0.175,
        lanes: [
          { lat: -8.5, type: 'barge' },
          { lat: -2.8, type: 'mine' },
          { lat: 2.8, type: 'shock' },
          { lat: 8.5, type: 'repair' },
        ],
      },
      {
        sFrac: 0.275,
        lanes: [
          { lat: -7.0, type: 'shunt' },
          { lat: 0.0, type: 'barge' },
          { lat: 7.0, type: 'shield' },
        ],
      },
      {
        sFrac: 0.39,
        lanes: [
          { lat: -7.5, type: 'nitro' },
          { lat: 0.0, type: 'bolt' },
          { lat: 7.5, type: 'shock' },
        ],
      },
      {
        sFrac: 0.495,
        lanes: [
          { lat: -7.0, type: 'mine' },
          { lat: 0.0, type: 'repair' },
          { lat: 7.0, type: 'shield' },
        ],
      },
      {
        sFrac: 0.615,
        lanes: [
          { lat: -7.0, type: 'barge' },
          { lat: 0.0, type: 'shunt' },
          { lat: 7.0, type: 'bolt' },
        ],
      },
      {
        sFrac: 0.725,
        lanes: [
          { lat: -7.5, type: 'nitro' },
          { lat: 0.0, type: 'mine' },
          { lat: 7.5, type: 'repair' },
        ],
      },
      {
        sFrac: 0.83,
        lanes: [
          { lat: -7.0, type: 'shock' },
          { lat: 0.0, type: 'shield' },
          { lat: 7.0, type: 'barge' },
        ],
      },
      {
        sFrac: 0.935,
        lanes: [
          { lat: -7.5, type: 'bolt' },
          { lat: 0.0, type: 'nitro' },
          { lat: 7.5, type: 'shunt' },
        ],
      },
    ],
  },

  downtown_canyon: {
    id: 'downtown_canyon',
    halfWidth: 13.5,
    startOffsetS: 140,
    tunnelRange: [0.46, 0.54],
    // Tighter urban grid with 90° city corners, heavy braking zones & narrow combat corridors
    controlPoints: [
      { x: 0, y: 0, z: -130 },
      { x: 0, y: 0, z: 30 },
      { x: 0, y: 0, z: 200 },
      { x: 25, y: 0, z: 295 },
      { x: 130, y: 0, z: 305 },
      { x: 245, y: 2.5, z: 280 },
      { x: 270, y: 4.0, z: 165 },
      { x: 195, y: 2.0, z: 95 },
      { x: 275, y: 0.0, z: -10 },
      { x: 325, y: 0.0, z: -135 },
      { x: 265, y: 0.0, z: -260 },
      { x: 165, y: 1.5, z: -270 },
      { x: 120, y: 3.0, z: -185 },
      { x: 35, y: 1.0, z: -265 },
      { x: -35, y: 0.0, z: -225 },
    ],
    padRows: [
      {
        sFrac: 0.11,
        lanes: [
          { lat: -7.5, type: 'barge' },
          { lat: 0.0, type: 'shunt' },
          { lat: 7.5, type: 'shield' },
        ],
      },
      {
        sFrac: 0.22,
        lanes: [
          { lat: -7.0, type: 'mine' },
          { lat: 0.0, type: 'bolt' },
          { lat: 7.0, type: 'nitro' },
        ],
      },
      {
        sFrac: 0.35,
        lanes: [
          { lat: -7.0, type: 'shock' },
          { lat: 0.0, type: 'repair' },
          { lat: 7.0, type: 'barge' },
        ],
      },
      {
        sFrac: 0.50,
        lanes: [
          { lat: -7.5, type: 'shunt' },
          { lat: 0.0, type: 'nitro' },
          { lat: 7.5, type: 'mine' },
        ],
      },
      {
        sFrac: 0.64,
        lanes: [
          { lat: -7.0, type: 'bolt' },
          { lat: 0.0, type: 'shield' },
          { lat: 7.0, type: 'shock' },
        ],
      },
      {
        sFrac: 0.78,
        lanes: [
          { lat: -7.0, type: 'barge' },
          { lat: 0.0, type: 'repair' },
          { lat: 7.0, type: 'shunt' },
        ],
      },
      {
        sFrac: 0.91,
        lanes: [
          { lat: -7.0, type: 'nitro' },
          { lat: 0.0, type: 'mine' },
          { lat: 7.0, type: 'bolt' },
        ],
      },
    ],
  },

  bayfront_loop: {
    id: 'bayfront_loop',
    halfWidth: 16.0,
    startOffsetS: 170,
    tunnelRange: [0.76, 0.84],
    // Ultra-fast wide highway circuit with dramatic dual bridge crests & sweeping 340km/h arcs
    controlPoints: [
      { x: 0, y: 0, z: -180 },
      { x: 0, y: 0, z: 30 },
      { x: 0, y: 2.0, z: 270 },
      { x: 35, y: 10.5, z: 455 },
      { x: 165, y: 15.0, z: 545 },
      { x: 335, y: 11.0, z: 505 },
      { x: 455, y: 4.0, z: 365 },
      { x: 480, y: 0.0, z: 160 },
      { x: 425, y: 5.5, z: -30 },
      { x: 460, y: 11.5, z: -225 },
      { x: 385, y: 9.0, z: -415 },
      { x: 235, y: 3.0, z: -505 },
      { x: 85, y: 0.0, z: -460 },
      { x: -15, y: 0.0, z: -335 },
    ],
    padRows: [
      {
        sFrac: 0.1,
        lanes: [
          { lat: -10.0, type: 'nitro' },
          { lat: -3.4, type: 'shunt' },
          { lat: 3.4, type: 'bolt' },
          { lat: 10.0, type: 'shield' },
        ],
      },
      {
        sFrac: 0.21,
        lanes: [
          { lat: -9.0, type: 'shock' },
          { lat: 0.0, type: 'nitro' },
          { lat: 9.0, type: 'repair' },
        ],
      },
      {
        sFrac: 0.34,
        lanes: [
          { lat: -9.5, type: 'barge' },
          { lat: -3.2, type: 'mine' },
          { lat: 3.2, type: 'shunt' },
          { lat: 9.5, type: 'nitro' },
        ],
      },
      {
        sFrac: 0.48,
        lanes: [
          { lat: -9.0, type: 'shield' },
          { lat: 0.0, type: 'bolt' },
          { lat: 9.0, type: 'shock' },
        ],
      },
      {
        sFrac: 0.62,
        lanes: [
          { lat: -9.5, type: 'nitro' },
          { lat: -3.2, type: 'repair' },
          { lat: 3.2, type: 'barge' },
          { lat: 9.5, type: 'shunt' },
        ],
      },
      {
        sFrac: 0.77,
        lanes: [
          { lat: -9.0, type: 'mine' },
          { lat: 0.0, type: 'nitro' },
          { lat: 9.0, type: 'shield' },
        ],
      },
      {
        sFrac: 0.91,
        lanes: [
          { lat: -9.0, type: 'bolt' },
          { lat: 0.0, type: 'shock' },
          { lat: 9.0, type: 'nitro' },
        ],
      },
    ],
  },
};

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export class NeonTrack {
  public readonly id: TrackId;
  public readonly halfWidth: number;
  public readonly wallMargin = 1.65;
  public readonly samples: TrackSample[] = [];
  public readonly length: number;
  public readonly checkpoints: CheckpointDef[] = [];
  public readonly powerUpPads: PowerUpPadDef[] = [];
  public readonly gridSlots: GridSlot[] = [];
  public readonly numCheckpoints = 8;

  public readonly tunnelStartS: number;
  public readonly tunnelEndS: number;
  public readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };

  constructor(trackId: TrackId = 'harbor_expressway') {
    const bp = TRACK_BLUEPRINTS[trackId] ?? TRACK_BLUEPRINTS.harbor_expressway;
    this.id = bp.id;
    this.halfWidth = bp.halfWidth;

    const controlPoints = bp.controlPoints;
    const rawCount = 2400;
    const rawPts: Vec3[] = [];
    const n = controlPoints.length;

    for (let i = 0; i < rawCount; i++) {
      const u = (i / rawCount) * n;
      const seg = Math.floor(u) % n;
      const t = u - Math.floor(u);
      const p0 = controlPoints[(seg - 1 + n) % n];
      const p1 = controlPoints[seg];
      const p2 = controlPoints[(seg + 1) % n];
      const p3 = controlPoints[(seg + 2) % n];
      rawPts.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }

    const cumLen: number[] = new Array(rawCount + 1).fill(0);
    for (let i = 1; i <= rawCount; i++) {
      const a = rawPts[i - 1];
      const b = rawPts[i % rawCount];
      cumLen[i] = cumLen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    this.length = cumLen[rawCount];

    const sampleCount = 640;
    const pts: Vec3[] = [];
    let rawIdx = 0;
    for (let i = 0; i < sampleCount; i++) {
      const targetS = (i / sampleCount) * this.length;
      while (rawIdx < rawCount - 1 && cumLen[rawIdx + 1] < targetS) {
        rawIdx++;
      }
      const s0 = cumLen[rawIdx];
      const s1 = cumLen[rawIdx + 1];
      const frac = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
      const a = rawPts[rawIdx];
      const b = rawPts[(rawIdx + 1) % rawCount];
      pts.push({
        x: a.x + (b.x - a.x) * frac,
        y: a.y + (b.y - a.y) * frac,
        z: a.z + (b.z - a.z) * frac,
      });
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    const ds = this.length / sampleCount;
    for (let i = 0; i < sampleCount; i++) {
      const prev = pts[(i - 1 + sampleCount) % sampleCount];
      const curr = pts[i];
      const next = pts[(i + 1) % sampleCount];

      minX = Math.min(minX, curr.x);
      maxX = Math.max(maxX, curr.x);
      minZ = Math.min(minZ, curr.z);
      maxZ = Math.max(maxZ, curr.z);

      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;

      const hLen = Math.hypot(tx, tz) || 1;
      const txh = tx / hLen;
      const tzh = tz / hLen;
      const rx = -tzh;
      const rz = txh;
      const yaw = Math.atan2(txh, tzh);

      this.samples.push({
        s: i * ds,
        x: curr.x,
        y: curr.y,
        z: curr.z,
        tx,
        ty,
        tz,
        rx,
        rz,
        yaw,
        curvature: 0,
      });
    }

    for (let i = 0; i < sampleCount; i++) {
      const prev = this.samples[(i - 3 + sampleCount) % sampleCount];
      const next = this.samples[(i + 3) % sampleCount];
      const dYaw = normalizeAngle(next.yaw - prev.yaw);
      this.samples[i].curvature = dYaw / (6 * ds);
    }

    this.bounds = {
      minX: minX - this.halfWidth - 20,
      maxX: maxX + this.halfWidth + 20,
      minZ: minZ - this.halfWidth - 20,
      maxZ: maxZ + this.halfWidth + 20,
    };

    this.tunnelStartS = this.length * bp.tunnelRange[0];
    this.tunnelEndS = this.length * bp.tunnelRange[1];

    const startOffsetS = bp.startOffsetS;
    for (let i = 0; i < this.numCheckpoints; i++) {
      const s = this.wrapS(startOffsetS + (i / this.numCheckpoints) * this.length);
      const frame = this.sampleAtS(s);
      this.checkpoints.push({
        index: i,
        s,
        x: frame.x,
        y: frame.y,
        z: frame.z,
        yaw: frame.yaw,
        rx: frame.rx,
        rz: frame.rz,
      });
    }

    for (let i = 0; i < 8; i++) {
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      const s = this.wrapS(startOffsetS - 14 - row * 12.5);
      const lat = side * 4.8;
      const frame = this.sampleAtS(s);
      this.gridSlots.push({
        index: i,
        s,
        lat,
        x: frame.x + frame.rx * lat,
        y: frame.y,
        z: frame.z + frame.rz * lat,
        yaw: frame.yaw,
      });
    }

    let padId = 0;
    for (const row of bp.padRows) {
      const s = this.wrapS(row.sFrac * this.length);
      const frame = this.sampleAtS(s);
      for (const lane of row.lanes) {
        this.powerUpPads.push({
          id: padId++,
          type: lane.type,
          s,
          lat: lane.lat,
          x: frame.x + frame.rx * lane.lat,
          y: frame.y + 1.55,
          z: frame.z + frame.rz * lane.lat,
          yaw: frame.yaw,
        });
      }
    }
  }

  public wrapS(s: number): number {
    const m = s % this.length;
    return m < 0 ? m + this.length : m;
  }

  public deltaS(fromS: number, toS: number): number {
    let d = this.wrapS(toS) - this.wrapS(fromS);
    if (d > this.length * 0.5) d -= this.length;
    if (d < -this.length * 0.5) d += this.length;
    return d;
  }

  public forwardDistS(fromS: number, toS: number): number {
    return this.wrapS(toS - fromS);
  }

  public progressFromStart(s: number): number {
    const startS = this.checkpoints[0].s;
    return this.wrapS(s - startS) / this.length;
  }

  public sampleAtS(rawS: number): TrackSample {
    const s = this.wrapS(rawS);
    const count = this.samples.length;
    const fIdx = (s / this.length) * count;
    const i0 = Math.floor(fIdx) % count;
    const i1 = (i0 + 1) % count;
    const t = fIdx - Math.floor(fIdx);

    const a = this.samples[i0];
    const b = this.samples[i1];

    const tx = a.tx + (b.tx - a.tx) * t;
    const ty = a.ty + (b.ty - a.ty) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    const ntx = tx / tLen;
    const nty = ty / tLen;
    const ntz = tz / tLen;

    const hLen = Math.hypot(ntx, ntz) || 1;
    const rx = -ntz / hLen;
    const rz = ntx / hLen;
    const yaw = Math.atan2(ntx / hLen, ntz / hLen);

    return {
      s,
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      tx: ntx,
      ty: nty,
      tz: ntz,
      rx,
      rz,
      yaw,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
    };
  }

  public projectPoint(x: number, z: number, hintS?: number): TrackProjection {
    const count = this.samples.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintS !== undefined) {
      const centerIdx = Math.floor((this.wrapS(hintS) / this.length) * count) % count;
      const window = 28;
      for (let offset = -window; offset <= window; offset++) {
        const idx = (centerIdx + offset + count) % count;
        const sm = this.samples[idx];
        const dx = x - sm.x;
        const dz = z - sm.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const maxLocalDist = (this.halfWidth + 24) * (this.halfWidth + 24);
    if (hintS === undefined || bestDistSq > maxLocalDist) {
      bestDistSq = Infinity;
      for (let i = 0; i < count; i++) {
        const sm = this.samples[i];
        const dx = x - sm.x;
        const dz = z - sm.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const prevIdx = (bestIdx - 1 + count) % count;
    const nextIdx = (bestIdx + 1) % count;
    const base = this.samples[bestIdx];
    const next = this.samples[nextIdx];
    const prev = this.samples[prevIdx];

    const ds = this.length / count;
    const dx = x - base.x;
    const dz = z - base.z;
    const hLen = Math.hypot(base.tx, base.tz) || 1;
    const txh = base.tx / hLen;
    const tzh = base.tz / hLen;
    const along = dx * txh + dz * tzh;
    const clampedAlong = Math.max(-ds, Math.min(ds, along));

    let refS = this.wrapS(base.s + clampedAlong);
    if (Math.abs(clampedAlong) < 0.001) {
      const dPrev = (x - prev.x) ** 2 + (z - prev.z) ** 2;
      const dNext = (x - next.x) ** 2 + (z - next.z) ** 2;
      if (dPrev < bestDistSq && dPrev < dNext) {
        refS = prev.s;
      } else if (dNext < bestDistSq) {
        refS = next.s;
      }
    }

    const frame = this.sampleAtS(refS);
    const rxVec = x - frame.x;
    const rzVec = z - frame.z;
    const lat = rxVec * frame.rx + rzVec * frame.rz;

    return {
      s: frame.s,
      lat,
      x: frame.x,
      y: frame.y,
      z: frame.z,
      tx: frame.tx,
      ty: frame.ty,
      tz: frame.tz,
      rx: frame.rx,
      rz: frame.rz,
      yaw: frame.yaw,
      curvature: frame.curvature,
      distSq: rxVec * rxVec + rzVec * rzVec,
    };
  }
}

const trackCache = new Map<TrackId, NeonTrack>();

export function getTrack(trackId: TrackId = 'harbor_expressway'): NeonTrack {
  let t = trackCache.get(trackId);
  if (!t) {
    t = new NeonTrack(trackId);
    trackCache.set(trackId, t);
  }
  return t;
}

export const SHARED_TRACK = getTrack('harbor_expressway');
