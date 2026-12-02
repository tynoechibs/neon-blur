import { NeonTrack, normalizeAngle } from '../shared/track.js';
import {
  BotDifficulty,
  GAME_CONSTANTS,
  MineState,
  PlayerInput,
  PowerUpType,
  ProjectileState,
  RacerState,
  ShockDomeState,
} from '../shared/types.js';

export interface BotAction {
  input: PlayerInput;
  fire?: { backward: boolean };
  cycleSlot?: number;
}

interface BotProfile {
  skill: number;
  preferredLat: number;
  aggression: number;
  laneShiftTimer: number;
  fireCooldown: number;
}

const DIFFICULTY_PACE: Record<BotDifficulty, { base: number; aggression: number }> = {
  casual: { base: 0.87, aggression: 0.6 },
  pro: { base: 0.96, aggression: 0.9 },
  ruthless: { base: 1.04, aggression: 1.2 },
};

export class BotController {
  private profiles = new Map<string, BotProfile>();
  private seqCounter = 0;

  public registerBot(id: string, index: number): void {
    const lanes = [-7.5, 7.5, -3.5, 3.5, -6.0, 6.0, -1.5, 1.5];
    this.profiles.set(id, {
      skill: 0.92 + ((index * 17) % 10) * 0.014,
      preferredLat: lanes[index % lanes.length],
      aggression: 0.55 + ((index * 23) % 10) * 0.045,
      laneShiftTimer: 1.5 + (index % 4),
      fireCooldown: 1.4 + (index % 3) * 0.55,
    });
  }

  public unregisterBot(id: string): void {
    this.profiles.delete(id);
  }

  public clear(): void {
    this.profiles.clear();
  }

  public computeAction(
    bot: RacerState,
    allRacers: RacerState[],
    padsActive: boolean[],
    projectiles: ProjectileState[],
    mines: MineState[],
    shockDomes: ShockDomeState[],
    track: NeonTrack,
    dt: number,
    canMove: boolean,
    difficulty: BotDifficulty = 'pro',
    allowCombat = true
  ): BotAction {
    let profile = this.profiles.get(bot.id);
    if (!profile) {
      this.registerBot(bot.id, 0);
      profile = this.profiles.get(bot.id)!;
    }

    const input: PlayerInput = {
      seq: ++this.seqCounter,
      throttle: 0,
      brake: 0,
      steer: 0,
      drift: false,
    };

    if (!canMove || bot.wreckTimer > 0) {
      // Bots feather RPM slightly on grid during countdown
      if (!canMove && bot.rpm < 0.68) input.throttle = 1;
      return { input };
    }

    const diffCfg = DIFFICULTY_PACE[difficulty] ?? DIFFICULTY_PACE.pro;
    profile.laneShiftTimer -= dt;
    profile.fireCooldown = Math.max(0, profile.fireCooldown - dt);

    if (profile.laneShiftTimer <= 0) {
      profile.laneShiftTimer = 2.4 + Math.random() * 2.8;
      profile.preferredLat = (Math.random() * 2 - 1) * (track.halfWidth * 0.58);
    }

    // 1. Curvature preview for racing-line apex targeting (outside -> inside apex!)
    const lookAhead = 22 + Math.max(0, bot.speed) * 0.36;
    const nearSample = track.sampleAtS(bot.trackS + 34);
    const aheadSample = track.sampleAtS(bot.trackS + lookAhead);
    const farSample = track.sampleAtS(bot.trackS + lookAhead * 1.65);

    const previewCurv = Math.max(
      Math.abs(nearSample.curvature),
      Math.abs(aheadSample.curvature),
      Math.abs(farSample.curvature)
    );

    let targetLat = profile.preferredLat;
    // Hug the inside apex when approaching a sharp corner
    if (Math.abs(aheadSample.curvature) > 0.0045) {
      // Positive curvature = curving left -> inside apex is negative lat; negative curvature -> positive lat
      targetLat = -Math.sign(aheadSample.curvature) * (track.halfWidth * 0.45);
    }

    // Seek active power-up pad ahead if bot has an empty slot and combat is enabled
    if (allowCombat && bot.slots.some((s) => s === null)) {
      let bestPadDist = 115;
      for (let i = 0; i < track.powerUpPads.length; i++) {
        if (!padsActive[i]) continue;
        const pad = track.powerUpPads[i];
        const ds = track.forwardDistS(bot.trackS, pad.s);
        if (ds > 14 && ds < bestPadDist) {
          bestPadDist = ds;
          targetLat = pad.lat;
        }
      }
    }

    // Dodge Shock EMP domes ahead
    for (const dome of shockDomes) {
      const proj = track.projectPoint(dome.x, dome.z, bot.trackS);
      const ds = track.forwardDistS(bot.trackS, proj.s);
      if (ds > 4 && ds < 85 && Math.abs(proj.lat - targetLat) < dome.radius + 2.2) {
        targetLat =
          proj.lat > 0
            ? Math.max(-(track.halfWidth - 3.5), proj.lat - (dome.radius + 4.0))
            : Math.min(track.halfWidth - 3.5, proj.lat + (dome.radius + 4.0));
      }
    }

    // Dodge Mines ahead
    for (const mine of mines) {
      const proj = track.projectPoint(mine.x, mine.z, bot.trackS);
      const ds = track.forwardDistS(bot.trackS, proj.s);
      if (ds > 4 && ds < 62 && Math.abs(proj.lat - targetLat) < 4.5) {
        targetLat =
          proj.lat > 0
            ? Math.max(-(track.halfWidth - 3.5), proj.lat - 6.5)
            : Math.min(track.halfWidth - 3.5, proj.lat + 6.5);
      }
    }

    // Overtake slower cars directly ahead
    for (const other of allRacers) {
      if (other.id === bot.id || other.wreckTimer > 0) continue;
      const ds = track.forwardDistS(bot.trackS, other.trackS);
      if (ds > 4 && ds < 24) {
        const oProj = track.projectPoint(other.x, other.z, other.trackS);
        if (Math.abs(oProj.lat - targetLat) < 3.8) {
          targetLat = oProj.lat > 0 ? oProj.lat - 5.2 : oProj.lat + 5.2;
        }
      }
    }

    const maxLat = track.halfWidth - 3.6;
    targetLat = Math.max(-maxLat, Math.min(maxLat, targetLat));

    // 2. Pure-pursuit steering
    const tx = aheadSample.x + aheadSample.rx * targetLat;
    const tz = aheadSample.z + aheadSample.rz * targetLat;
    const desiredYaw = Math.atan2(tx - bot.x, tz - bot.z);
    const yawErr = normalizeAngle(desiredYaw - bot.yaw);
    input.steer = Math.max(-1, Math.min(1, yawErr * 2.5));

    // Drift smoothly around high-speed sweepers
    if (bot.speed > 44 && (previewCurv > 0.0052 || Math.abs(yawErr) > 0.34)) {
      input.drift = true;
    }

    // 3. Curvature-preview corner braking + subtle bounded human-pack rubber-banding
    let rubberMult = 1.0;
    const humans = allRacers.filter((r) => !r.isBot && !r.finished);
    if (humans.length > 0) {
      const avgHumanProg = humans.reduce((acc, h) => acc + h.totalProgress, 0) / humans.length;
      const leadDelta = bot.totalProgress - avgHumanProg;
      if (leadDelta > 160) {
        // Bot far ahead -> gently ease pace so human can catch up into pack battles
        rubberMult = Math.max(0.88, 1 - (leadDelta - 160) * 0.00045);
      } else if (leadDelta < -140) {
        // Bot far behind -> modest catch-up push
        rubberMult = Math.min(1.08, 1 + (-leadDelta - 140) * 0.00035);
      }
    }

    // Safe corner speed from curvature preview (prevents guardrail wall-riding!)
    const safeCornerSpeed =
      previewCurv > 0.004 ? Math.max(36, 0.42 / Math.max(0.004, previewCurv)) : 120;
    const maxDesiredSpeed = Math.min(safeCornerSpeed, 94 * profile.skill * diffCfg.base * rubberMult);

    if (bot.speed > maxDesiredSpeed + 10 || (Math.abs(yawErr) > 0.72 && bot.speed > 36)) {
      input.throttle = 0.15;
      input.brake = Math.min(0.85, (bot.speed - maxDesiredSpeed) * 0.045 + 0.25);
    } else if (bot.speed > maxDesiredSpeed) {
      input.throttle = 0.58;
    } else {
      input.throttle = 1.0;
    }

    // 4. Tactical Power-Up AI
    let fire: { backward: boolean } | undefined;
    let cycleSlot: number | undefined;

    if (allowCombat && profile.fireCooldown <= 0) {
      const incomingShunt = projectiles.some(
        (p) =>
          p.type === 'shunt' &&
          p.targetId === bot.id &&
          Math.hypot(p.x - bot.x, p.z - bot.z) < 75
      );

      const findSlot = (type: PowerUpType): number => bot.slots.findIndex((s) => s === type);
      const aggr = profile.aggression * diffCfg.aggression;

      // Priority 1: Defense against incoming Shunt (Shield, backward Mine, or backward Bolt!)
      if (incomingShunt) {
        const shieldIdx = findSlot('shield');
        const mineIdx = findSlot('mine');
        const boltIdx = findSlot('bolt');
        if (shieldIdx !== -1 && bot.shieldTimer <= 0.2) {
          cycleSlot = shieldIdx;
          fire = { backward: false };
          profile.fireCooldown = 1.2;
        } else if (mineIdx !== -1) {
          cycleSlot = mineIdx;
          fire = { backward: true };
          profile.fireCooldown = 1.2;
        } else if (boltIdx !== -1) {
          cycleSlot = boltIdx;
          fire = { backward: true };
          profile.fireCooldown = 1.2;
        }
      }

      // Priority 2: Repair when damaged
      if (!fire && bot.hp <= 62) {
        const repairIdx = findSlot('repair');
        if (repairIdx !== -1) {
          cycleSlot = repairIdx;
          fire = { backward: false };
          profile.fireCooldown = 1.0;
        }
      }

      // Priority 3: Shock against the 1st-place leader
      if (!fire && bot.rank > 1) {
        const shockIdx = findSlot('shock');
        if (shockIdx !== -1 && Math.random() < 0.08 * aggr) {
          cycleSlot = shockIdx;
          fire = { backward: false };
          profile.fireCooldown = 2.0;
        }
      }

      // Priority 4: Barge when surrounded closely
      if (!fire) {
        const bargeIdx = findSlot('barge');
        if (bargeIdx !== -1) {
          const nearbyEnemy = allRacers.some(
            (r) =>
              r.id !== bot.id &&
              r.wreckTimer <= 0 &&
              Math.hypot(r.x - bot.x, r.z - bot.z) < GAME_CONSTANTS.BARGE_RADIUS * 0.82
          );
          if (nearbyEnemy) {
            cycleSlot = bargeIdx;
            fire = { backward: false };
            profile.fireCooldown = 1.5;
          }
        }
      }

      // Priority 5: Offensive Shunt / Nitro / Bolt / Mine / Shield
      if (!fire) {
        const shuntIdx = findSlot('shunt');
        if (shuntIdx !== -1) {
          const hasAhead = allRacers.some((r) => {
            if (r.id === bot.id || r.wreckTimer > 0) return false;
            const ds = track.forwardDistS(bot.trackS, r.trackS);
            return ds > 12 && ds < 185;
          });
          if (hasAhead && Math.random() < 0.08 * aggr) {
            cycleSlot = shuntIdx;
            fire = { backward: false };
            profile.fireCooldown = 1.9;
          }
        }
      }

      if (!fire) {
        const nitroIdx = findSlot('nitro');
        if (nitroIdx !== -1 && bot.boostTimer <= 0 && previewCurv < 0.0045) {
          cycleSlot = nitroIdx;
          fire = { backward: false };
          profile.fireCooldown = 1.7;
        }
      }

      if (!fire) {
        const boltIdx = findSlot('bolt');
        if (boltIdx !== -1) {
          const alignedTarget = allRacers.some((r) => {
            if (r.id === bot.id || r.wreckTimer > 0) return false;
            const ds = track.forwardDistS(bot.trackS, r.trackS);
            return ds > 10 && ds < 95;
          });
          if (alignedTarget && Math.random() < 0.14 * aggr) {
            cycleSlot = boltIdx;
            fire = { backward: false };
            profile.fireCooldown = 1.6;
          }
        }
      }

      if (!fire) {
        const mineIdx = findSlot('mine');
        if (mineIdx !== -1) {
          const pursuer = allRacers.some((r) => {
            if (r.id === bot.id || r.wreckTimer > 0) return false;
            const ds = track.forwardDistS(r.trackS, bot.trackS);
            return ds > 6 && ds < 44;
          });
          if (pursuer && Math.random() < 0.12 * aggr) {
            cycleSlot = mineIdx;
            fire = { backward: true };
            profile.fireCooldown = 1.9;
          }
        }
      }

      if (!fire) {
        const shieldIdx = findSlot('shield');
        if (shieldIdx !== -1 && bot.shieldTimer <= 0 && Math.random() < 0.012) {
          cycleSlot = shieldIdx;
          fire = { backward: false };
          profile.fireCooldown = 2.4;
        }
      }
    }

    return { input, fire, cycleSlot };
  }
}
