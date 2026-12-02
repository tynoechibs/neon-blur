import { getCarSpec } from './cars.js';
import { NeonTrack, normalizeAngle } from './track.js';
import { GAME_CONSTANTS, PlayerInput, RacerState } from './types.js';

export interface StepPhysicsResult {
  wallHitIntensity: number;
  driftBoostTriggered: boolean;
  gearShiftedUp: boolean;
  landedHard: boolean;
}

export interface CarCollisionResult {
  impactSpeed: number;
  contactX: number;
  contactZ: number;
}

// 6-speed transmission shift speed fractions of base maxSpeed
const GEAR_THRESHOLDS = [0, 0.22, 0.4, 0.58, 0.75, 0.91, 1.55];

/**
 * Grounded, weighty arcade-sim vehicle dynamics (Blur / PGR / NFS style).
 * Includes slipstream drafting, elevation crest airtime, Overcharge mod bonuses,
 * progressive steering rack, weight-transfer drift, and 2D SAT OBB car collisions.
 */
export function stepCarPhysics(
  racer: RacerState,
  input: PlayerInput,
  track: NeonTrack,
  dt: number,
  canMove: boolean
): StepPhysicsResult {
  const result: StepPhysicsResult = {
    wallHitIntensity: 0,
    driftBoostTriggered: false,
    gearShiftedUp: false,
    landedHard: false,
  };

  if (racer.hitFlash > 0) racer.hitFlash = Math.max(0, racer.hitFlash - dt);
  if (racer.repairFlash > 0) racer.repairFlash = Math.max(0, racer.repairFlash - dt);
  if (racer.shieldTimer > 0) racer.shieldTimer = Math.max(0, racer.shieldTimer - dt);
  if (racer.invulnTimer > 0) racer.invulnTimer = Math.max(0, racer.invulnTimer - dt);

  if (racer.boostTimer > 0) {
    racer.boostTimer = Math.max(0, racer.boostTimer - dt);
    if (racer.boostTimer <= 0) {
      racer.boostType = 'none';
    }
  }

  // Wrecked deceleration
  if (racer.wreckTimer > 0) {
    racer.vx *= Math.exp(-4.5 * dt);
    racer.vz *= Math.exp(-4.5 * dt);
    racer.yawRate *= Math.exp(-8 * dt);
    racer.speed = Math.hypot(racer.vx, racer.vz);
    racer.drifting = false;
    racer.driftCharge = 0;
    racer.drafting = 0;
    racer.wrongWay = false;
    racer.airborne = false;
    racer.driftAngle *= Math.exp(-8 * dt);
    racer.bodyPitch *= Math.exp(-8 * dt);
    racer.bodyRoll *= Math.exp(-8 * dt);
    racer.braking = false;
    racer.rpm = Math.max(0.08, racer.rpm - dt * 1.4);
    return result;
  }

  // Pre-race countdown: interactive engine revving for Perfect Launch sweet-spot (0.58..0.82 RPM)
  if (!canMove) {
    racer.vx = 0;
    racer.vy = 0;
    racer.vz = 0;
    racer.yawRate = 0;
    racer.speed = 0;
    racer.drifting = false;
    racer.driftCharge = 0;
    racer.drafting = 0;
    racer.wrongWay = false;
    racer.airborne = false;
    racer.gear = 1;
    // Throttle ramps RPM up; releasing lets it fall so players can feather the green launch zone!
    const revDelta = input.throttle > 0.1 ? 1.45 * dt : -1.15 * dt;
    racer.rpm = Math.max(0.14, Math.min(0.98, racer.rpm + revDelta));
    racer.steerAngle += (input.steer * 0.6 - racer.steerAngle) * Math.min(1, dt * 10);
    racer.braking = input.brake > 0.1;
    racer.bodyPitch += ((input.throttle > 0.1 ? -0.016 : 0) - racer.bodyPitch) * Math.min(1, dt * 10);
    racer.bodyRoll *= Math.exp(-10 * dt);
    return result;
  }

  const spec = getCarSpec(racer.carId);
  const phys = spec.physics;

  const throttle = Math.max(0, Math.min(1, input.throttle));
  const brake = Math.max(0, Math.min(1, input.brake));
  const rawSteer = Math.max(-1, Math.min(1, input.steer));

  const fx = Math.sin(racer.yaw);
  const fz = Math.cos(racer.yaw);
  const rx = -fz;
  const rz = fx;

  let vFwd = racer.vx * fx + racer.vz * fz;
  let vLat = racer.vx * rx + racer.vz * rz;
  const prevFwd = vFwd;

  // 1. Progressive steering rack (reduced authority while airborne over crests)
  const absSpeed = Math.abs(vFwd);
  const speedSteerCap = 1.0 - 0.42 * Math.min(1, Math.max(0, (absSpeed - 22) / 68));
  const targetSteer = rawSteer * (racer.drifting ? Math.max(0.82, speedSteerCap) : speedSteerCap);
  const steerSpeed = Math.abs(rawSteer) > 0.05 ? 7.2 : 11.5;
  racer.steerAngle += (targetSteer - racer.steerAngle) * Math.min(1, dt * steerSpeed);
  racer.braking = brake > 0.15 && vFwd > 2.5;

  // 2. Weight-Transfer Drift Mechanics
  const canDrift = vFwd > 22 && !racer.airborne;
  const wasDrifting = racer.drifting;
  const wantsDrift = input.drift && canDrift && (wasDrifting || Math.abs(racer.steerAngle) > 0.2);

  if (wantsDrift) {
    racer.drifting = true;
    const slipEffort = Math.min(1, Math.abs(vLat) / 14 + Math.abs(racer.steerAngle) * 0.75);
    // Straight-line handbrake holding must not farm a free exit boost.
    const chargeRate = slipEffort > 0.2 ? 1.1 * slipEffort : 0;
    racer.driftCharge = Math.min(1, racer.driftCharge + dt * chargeRate);
  } else {
    if (wasDrifting && racer.driftCharge >= GAME_CONSTANTS.DRIFT_CHARGE_THRESHOLD) {
      if (racer.boostType !== 'nitro') {
        const modMult = racer.modId === 'overcharge' ? 1.35 : 1.0;
        racer.boostType = 'drift';
        racer.boostTimer = Math.max(
          racer.boostTimer,
          GAME_CONSTANTS.DRIFT_BOOST_DURATION * (0.65 + 0.45 * racer.driftCharge) * modMult
        );
        vFwd += 8.5 + 7.5 * racer.driftCharge;
        result.driftBoostTriggered = true;
      }
    }
    racer.drifting = false;
    racer.driftCharge = Math.max(0, racer.driftCharge - dt * 2.8);
  }

  // 3. Yaw Rate with Angular Inertia
  const lowSpeedFactor = Math.min(1, absSpeed / 14);
  const reverseSign = vFwd >= -0.8 ? 1 : -1;
  const airSteerMult = racer.airborne ? 0.22 : 1.0;
  const turnAuthority = (racer.drifting ? phys.driftTurnRate : phys.turnRate) * airSteerMult;

  const desiredYawRate = racer.steerAngle * turnAuthority * lowSpeedFactor * reverseSign;
  const yawResponsiveness = racer.drifting ? 6.8 : 10.5;
  racer.yawRate += (desiredYawRate - racer.yawRate) * Math.min(1, dt * yawResponsiveness);
  racer.yaw = normalizeAngle(racer.yaw + racer.yawRate * dt);

  const nfx = Math.sin(racer.yaw);
  const nfz = Math.cos(racer.yaw);
  const nrx = -nfz;
  const nrz = nfx;

  vFwd = racer.vx * nfx + racer.vz * nfz;
  vLat = racer.vx * nrx + racer.vz * nrz;

  // 4. Longitudinal Powertrain + Slipstream Drafting Tow + Boosts
  const draftMultSpeed = 1 + racer.drafting * 0.12;
  const draftMultAccel = 1 + racer.drafting * 0.18;
  let maxSpeed = phys.maxSpeed * draftMultSpeed;
  let engineAccel = phys.accel * draftMultAccel;

  if (racer.boostTimer > 0) {
    if (racer.boostType === 'nitro') {
      maxSpeed *= 1.4;
      engineAccel *= 2.05;
    } else if (racer.boostType === 'launch') {
      maxSpeed *= 1.12;
      engineAccel *= 1.65;
    } else if (racer.boostType === 'drift') {
      maxSpeed *= 1.15;
      engineAccel *= 1.38;
    }
  }

  const slipRatio = Math.min(1, Math.abs(vLat) / Math.max(18, absSpeed));
  if (racer.drifting && racer.boostType !== 'nitro') {
    vFwd *= Math.exp(-0.28 * slipRatio * dt);
  }

  const speedFrac = Math.max(0, vFwd / maxSpeed);
  if (!racer.airborne) {
    if (racer.boostTimer > 0 && racer.boostType === 'nitro') {
      const nitroPush = engineAccel * (1.15 - 0.45 * Math.min(1, speedFrac));
      vFwd += nitroPush * Math.max(0.75, throttle) * dt;
    } else if (throttle > 0) {
      const torqueCurve = 1.32 - 0.62 * Math.pow(Math.min(1.05, speedFrac), 1.35);
      vFwd += throttle * engineAccel * Math.max(0.18, torqueCurve) * dt;
    }

    if (brake > 0) {
      if (vFwd > 1.5) {
        vFwd = Math.max(0, vFwd - brake * phys.brakeForce * dt);
      } else {
        vFwd = Math.max(-21, vFwd - brake * 24 * dt);
      }
    }
  }

  const aeroDrag = 0.00048 * (1 - racer.drafting * 0.35) * vFwd * Math.abs(vFwd);
  const engineBrake =
    !racer.airborne && throttle < 0.05 && brake < 0.05 && racer.boostType !== 'nitro'
      ? vFwd * 0.48
      : 0;
  vFwd -= (aeroDrag + engineBrake) * dt;

  if (vFwd > maxSpeed) {
    vFwd += (maxSpeed - vFwd) * Math.min(1, dt * 2.4);
  }

  // 5. Nonlinear Lateral Grip
  if (!racer.airborne) {
    if (racer.drifting) {
      const centripKick = racer.yawRate * Math.min(Math.abs(vFwd), 62) * 0.34;
      vLat += centripKick * dt;
    }

    const baseGrip = racer.drifting ? phys.driftGrip : phys.grip;
    const gripScale = 1 / (1 + Math.abs(vLat) * (racer.drifting ? 0.045 : 0.025));
    vLat *= Math.exp(-baseGrip * gripScale * dt);
  }

  const maxLatVel = racer.drifting ? 34 : 18;
  vLat = Math.max(-maxLatVel, Math.min(maxLatVel, vLat));

  const physSlip = absSpeed > 8 ? Math.atan2(vLat, Math.max(12, Math.abs(vFwd))) : 0;
  const targetVisualDrift = Math.max(
    -0.42,
    Math.min(0.42, -physSlip * 0.55 + (racer.drifting ? racer.steerAngle * 0.14 : 0))
  );
  racer.driftAngle += (targetVisualDrift - racer.driftAngle) * Math.min(1, dt * 10);

  // 6. Suspension Weight Transfer
  const longAccel = (vFwd - prevFwd) / Math.max(0.001, dt);
  const clampedPitch = Math.max(-0.07, Math.min(0.08, -longAccel * 0.00095));
  const latG = racer.yawRate * Math.min(absSpeed, 70) * 0.012;
  const clampedRoll = Math.max(-0.09, Math.min(0.09, latG));
  racer.bodyPitch += (clampedPitch - racer.bodyPitch) * Math.min(1, dt * 11);
  racer.bodyRoll += (clampedRoll - racer.bodyRoll) * Math.min(1, dt * 10);

  // 7. 6-Speed Automatic Transmission Gear & RPM
  const prevGear = racer.gear;
  if (vFwd < -0.5) {
    racer.gear = 0;
    racer.rpm = Math.min(0.88, 0.2 + (Math.abs(vFwd) / 21) * 0.65);
  } else {
    const ratio = Math.max(0, vFwd / phys.maxSpeed);
    let g = 1;
    for (let i = 1; i <= 6; i++) {
      if (ratio >= GEAR_THRESHOLDS[i - 1]) g = i;
    }
    racer.gear = g;
    const low = GEAR_THRESHOLDS[g - 1];
    const high = Math.max(low + 0.14, GEAR_THRESHOLDS[g]);
    const inGearFrac = Math.max(0, Math.min(1, (ratio - low) / (high - low)));
    const targetRpm = 0.22 + inGearFrac * 0.74 + (racer.boostType === 'nitro' ? 0.08 : 0);
    racer.rpm += (Math.min(1, targetRpm) - racer.rpm) * Math.min(1, dt * 14);

    if (racer.gear > prevGear && prevGear >= 1 && throttle > 0.4) {
      result.gearShiftedUp = true;
    }
  }

  racer.vx = nfx * vFwd + nrx * vLat;
  racer.vz = nfz * vFwd + nrz * vLat;
  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;

  // 8. Track projection & forgiving grounded wall-slide
  const proj = track.projectPoint(racer.x, racer.z, racer.trackS);
  const maxLat = track.halfWidth - track.wallMargin;

  if (Math.abs(proj.lat) > maxLat) {
    const sign = Math.sign(proj.lat);
    const clampedLat = sign * maxLat;
    racer.x = proj.x + proj.rx * clampedLat;
    racer.z = proj.z + proj.rz * clampedLat;

    const outX = sign * proj.rx;
    const outZ = sign * proj.rz;
    const vn = racer.vx * outX + racer.vz * outZ;

    if (vn > 0) {
      result.wallHitIntensity = vn;
      const restitution = 0.28;
      racer.vx -= (1 + restitution) * vn * outX;
      racer.vz -= (1 + restitution) * vn * outZ;

      const scrub = Math.max(0.78, 1 - vn * 0.007);
      racer.vx *= scrub;
      racer.vz *= scrub;

      const yawDiff = normalizeAngle(proj.yaw - racer.yaw);
      racer.yaw = normalizeAngle(racer.yaw + yawDiff * 0.22);
      racer.yawRate *= 0.4;
    }
  }

  // 9. Elevation Crest Airborne Physics & Landing Compression
  const targetY = proj.y;
  const slopeVelY = proj.ty * Math.max(0, vFwd);
  if (racer.airborne) {
    racer.vy -= 26 * dt;
    racer.y += racer.vy * dt;
    if (racer.y <= targetY) {
      if (racer.vy < -5.5) {
        result.landedHard = true;
        racer.bodyPitch = Math.min(0.08, racer.bodyPitch + 0.055);
      }
      racer.y = targetY;
      racer.vy = slopeVelY;
      racer.airborne = false;
    }
  } else {
    // Launch off steep overpass crests at high speed (>60 m/s)
    if (racer.y - targetY > 0.22 && vFwd > 58 && racer.vy > -1.0) {
      racer.airborne = true;
      racer.vy = Math.max(1.8, racer.vy);
    } else {
      racer.y += (targetY - racer.y) * Math.min(1, dt * 26);
      racer.vy = slopeVelY;
    }
  }

  // 10. Wrong-way detection
  const headingDot = nfx * proj.tx + nfz * proj.tz;
  racer.wrongWay = headingDot < -0.35 && absSpeed > 4.0;

  racer.trackS = proj.s;
  racer.speed = racer.vx * nfx + racer.vz * nfz;

  return result;
}

/**
 * Computes realistic aerodynamic slipstream drafting behind nearby rivals (6–38m ahead).
 */
export function updateSlipstreamDrafting(racers: RacerState[], dt: number): void {
  for (const r of racers) {
    if (r.wreckTimer > 0 || r.finished || r.speed < 28) {
      r.drafting = Math.max(0, r.drafting - dt * 2.5);
      continue;
    }

    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);
    const rx = -fz;
    const rz = fx;
    let bestDraft = 0;

    for (const lead of racers) {
      if (lead.id === r.id || lead.wreckTimer > 0) continue;
      const dx = lead.x - r.x;
      const dz = lead.z - r.z;
      const fwd = dx * fx + dz * fz;
      if (fwd < 6.0 || fwd > 38.0) continue;
      const lat = Math.abs(dx * rx + dz * rz);
      if (lat > 2.75) continue;

      const distFactor = 1 - (fwd - 6.0) / 32.0;
      const latFactor = 1 - lat / 2.75;
      bestDraft = Math.max(bestDraft, distFactor * latFactor);
    }

    const rate = bestDraft > r.drafting ? 2.4 : 3.2;
    r.drafting += (bestDraft - r.drafting) * Math.min(1, dt * rate);
  }
}

/**
 * 2D Separating Axis Theorem (SAT) Oriented Bounding Box (OBB) car-to-car collision!
 * Replaces circle-vs-circle spheres so door-to-door rubbing and PIT maneuvers feel solid.
 */
export function resolveCarCollision(a: RacerState, b: RacerState): CarCollisionResult {
  const zero: CarCollisionResult = { impactSpeed: 0, contactX: 0, contactZ: 0 };
  if (a.wreckTimer > 0 || b.wreckTimer > 0) return zero;
  // Cars crossing on different levels of an overpass cannot hit one another.
  if (Math.abs(a.y - b.y) > 1.8) return zero;

  // Quick broadphase circle reject (diagonal radius ~2.56m -> 5.2m combined)
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx * dx + dz * dz > 28.0) return zero;

  const hw = GAME_CONSTANTS.CAR_HALF_WIDTH;
  const hl = GAME_CONSTANTS.CAR_HALF_LENGTH;

  const afx = Math.sin(a.yaw);
  const afz = Math.cos(a.yaw);
  const arx = -afz;
  const arz = afx;

  const bfx = Math.sin(b.yaw);
  const bfz = Math.cos(b.yaw);
  const brx = -bfz;
  const brz = bfx;

  // 4 SAT candidate axes: A's right, A's forward, B's right, B's forward
  const axes: Array<[number, number]> = [
    [arx, arz],
    [afx, afz],
    [brx, brz],
    [bfx, bfz],
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  for (const [ax, az] of axes) {
    const projA = Math.abs(ax * arx + az * arz) * hw + Math.abs(ax * afx + az * afz) * hl;
    const projB = Math.abs(ax * brx + az * brz) * hw + Math.abs(ax * bfx + az * bfz) * hl;
    const centerDist = Math.abs(dx * ax + dz * az);
    const overlap = projA + projB - centerDist;
    if (overlap <= 0) return zero; // Separated on this axis!

    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ax + dz * az >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNz = az * sign;
    }
  }

  const massA = getCarSpec(a.carId).physics.mass * (a.modId === 'juggernaut' ? 1.25 : 1.0);
  const massB = getCarSpec(b.carId).physics.mass * (b.modId === 'juggernaut' ? 1.25 : 1.0);
  const invA = 1 / massA;
  const invB = 1 / massB;
  const invSum = invA + invB;

  // Positional separation along MTV
  a.x -= bestNx * minOverlap * (invA / invSum);
  a.z -= bestNz * minOverlap * (invA / invSum);
  b.x += bestNx * minOverlap * (invB / invSum);
  b.z += bestNz * minOverlap * (invB / invSum);

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const velAlongNormal = rvx * bestNx + rvz * bestNz;

  const contactX = (a.x + b.x) * 0.5;
  const contactZ = (a.z + b.z) * 0.5;

  if (velAlongNormal > 0) {
    return { impactSpeed: 0, contactX, contactZ };
  }

  const restitution = 0.36;
  const j = (-(1 + restitution) * velAlongNormal) / invSum;

  a.vx -= j * invA * bestNx;
  a.vz -= j * invA * bestNz;
  b.vx += j * invB * bestNx;
  b.vz += j * invB * bestNz;

  // Off-center PIT maneuver torque: tapping a rival's rear quarter nudges their yawRate
  const leverA = (contactX - a.x) * bestNz - (contactZ - a.z) * bestNx;
  const leverB = (contactX - b.x) * bestNz - (contactZ - b.z) * bestNx;
  a.yawRate += Math.max(-1.4, Math.min(1.4, -leverA * j * invA * 0.035));
  b.yawRate += Math.max(-1.4, Math.min(1.4, leverB * j * invB * 0.035));

  return { impactSpeed: Math.abs(velAlongNormal), contactX, contactZ };
}
