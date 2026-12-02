import { getCarSpec } from '../shared/cars.js';
import {
  resolveCarCollision,
  stepCarPhysics,
  updateSlipstreamDrafting,
} from '../shared/physics.js';
import { getTrack, NeonTrack, normalizeAngle } from '../shared/track.js';
import {
  BotDifficulty,
  GAME_CONSTANTS,
  GameMode,
  LobbyPlayer,
  MineState,
  PlayerInput,
  PodiumEntry,
  PowerUpType,
  ProjectileState,
  RaceEvent,
  RaceSnapshot,
  RacerState,
  RoomPhase,
  ShockDomeState,
  TrackId,
} from '../shared/types.js';
import { BotController } from './botAI.js';
import { InputBuffer } from './inputBuffer.js';

interface InternalProjectile extends ProjectileState {
  age: number;
  maxAge: number;
  trackS: number;
  boltLat: number; // Spline-guided lateral lane for Bolts!
}

interface InternalMine extends MineState {
  maxAge: number;
}

interface InternalShockDome extends ShockDomeState {
  hitVictims: Set<string>;
}

interface PendingBoltShot {
  ownerId: string;
  backward: boolean;
  delay: number;
}

const ROTATING_WEAPONS: PowerUpType[] = [
  'shunt',
  'nitro',
  'shield',
  'mine',
  'barge',
  'bolt',
  'repair',
  'shock',
];

function q2(n: number): number {
  return Math.round(n * 100) / 100;
}

export class RaceEngine {
  private track: NeonTrack;
  private racers = new Map<string, RacerState>();
  private latestInputs = new Map<string, PlayerInput>();
  private inputBuffers = new Map<string, InputBuffer>();
  private padCooldowns: number[];
  private padTypes: PowerUpType[];
  private projectiles: InternalProjectile[] = [];
  private mines: InternalMine[] = [];
  private shockDomes: InternalShockDome[] = [];
  private pendingBolts: PendingBoltShot[] = [];
  private events: RaceEvent[] = [];
  private botAI = new BotController();

  private phase: RoomPhase = 'countdown';
  private countdownTimer = 3.4;
  private raceTimeMs = 0;
  private firstHumanFinishMs: number | null = null;
  private totalLaps: number;
  private botDifficulty: BotDifficulty;
  private gameMode: GameMode;

  private nextEntityId = 1;
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private lastTickTime = 0;
  private physAccum = 0;

  private onSnapshot: (snapshot: RaceSnapshot) => void;
  private onFinished: (podium: PodiumEntry[]) => void;

  constructor(
    players: LobbyPlayer[],
    trackId: TrackId,
    totalLaps: number,
    botDifficulty: BotDifficulty,
    gameMode: GameMode,
    onSnapshot: (snapshot: RaceSnapshot) => void,
    onFinished: (podium: PodiumEntry[]) => void
  ) {
    this.track = getTrack(trackId);
    this.totalLaps = totalLaps;
    this.botDifficulty = botDifficulty;
    this.gameMode = gameMode;
    this.onSnapshot = onSnapshot;
    this.onFinished = onFinished;
    this.padCooldowns = new Array(this.track.powerUpPads.length).fill(0);
    this.padTypes = this.track.powerUpPads.map((p) => p.type);

    players.forEach((p, idx) => {
      const slot = this.track.gridSlots[idx % this.track.gridSlots.length];
      const racer: RacerState = {
        id: p.id,
        name: p.name,
        carId: p.carId,
        skinId: p.skinId,
        modId: p.modId,
        isBot: p.isBot,
        x: slot.x,
        y: slot.y,
        z: slot.z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: slot.yaw,
        yawRate: 0,
        driftAngle: 0,
        steerAngle: 0,
        speed: 0,
        gear: 1,
        rpm: 0.14,
        bodyPitch: 0,
        bodyRoll: 0,
        airborne: false,
        drafting: 0,
        wrongWay: false,
        drifting: false,
        driftCharge: 0,
        braking: false,
        boostTimer: 0,
        boostType: 'none',
        shieldTimer: 0,
        invulnTimer: 0,
        wreckTimer: 0,
        hitFlash: 0,
        repairFlash: 0,
        hp: GAME_CONSTANTS.MAX_HP,
        maxHp: GAME_CONSTANTS.MAX_HP,
        slots: [null, null, null],
        activeSlot: 0,
        lap: 1,
        nextCheckpoint: 1,
        trackS: slot.s,
        totalProgress: -14 - Math.floor(idx / 2) * 12.5,
        rank: idx + 1,
        finished: false,
        finishTimeMs: 0,
        currentLapStartMs: 0,
        bestLapMs: 0,
        lastLapMs: 0,
        wrecksDealt: 0,
        wrecksTaken: 0,
        fansEarned: 0,
        lastProcessedSeq: 0,
      };
      this.racers.set(p.id, racer);
      this.latestInputs.set(p.id, { seq: 0, throttle: 0, brake: 0, steer: 0, drift: false });
      if (!p.isBot) this.inputBuffers.set(p.id, new InputBuffer());
      if (p.isBot) {
        this.botAI.registerBot(p.id, idx);
      }
    });
  }

  public start(): void {
    if (this.tickHandle) return;
    this.lastTickTime = Date.now();
    const intervalMs = 1000 / GAME_CONSTANTS.SERVER_TICK_HZ;
    this.tickHandle = setInterval(() => this.tick(), intervalMs);
    this.emitSnapshot();
  }

  public stop(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    this.botAI.clear();
  }

  public hasAvailableBot(): boolean {
    for (const r of this.racers.values()) {
      if (r.isBot && !r.finished) return true;
    }
    return false;
  }

  /** Hot-Join: seamlessly swaps a live AI bot's seat to a late-joining human player! */
  public hotJoinPlayer(player: LobbyPlayer): boolean {
    let targetBot: RacerState | null = null;
    for (const r of this.racers.values()) {
      if (r.isBot && !r.finished) {
        targetBot = r;
        break;
      }
    }
    if (!targetBot) return false;

    const oldId = targetBot.id;
    this.racers.delete(oldId);
    this.latestInputs.delete(oldId);
    this.inputBuffers.delete(oldId);
    this.botAI.unregisterBot(oldId);

    targetBot.id = player.id;
    targetBot.name = player.name;
    targetBot.carId = player.carId;
    targetBot.skinId = player.skinId;
    targetBot.modId = player.modId;
    targetBot.isBot = false;
    targetBot.invulnTimer = Math.max(targetBot.invulnTimer, 2.0);
    targetBot.lastProcessedSeq = 0;

    this.racers.set(player.id, targetBot);
    this.latestInputs.set(player.id, { seq: 0, throttle: 0, brake: 0, steer: 0, drift: false });
    this.inputBuffers.set(player.id, new InputBuffer());
    return true;
  }

  public removePlayer(id: string): void {
    this.inputBuffers.delete(id);
    const racer = this.racers.get(id);
    if (racer && !racer.isBot) {
      racer.isBot = true;
      racer.name = `${racer.name} [AI]`;
      this.botAI.registerBot(id, Math.floor(Math.random() * 8));
    }
  }

  public setInput(playerId: string, input: PlayerInput | PlayerInput[]): void {
    const racer = this.racers.get(playerId);
    if (!racer || racer.isBot) return;
    this.inputBuffers.get(playerId)?.push(input, performance.now());
  }

  public cycleSlot(playerId: string, dir: 1 | -1 | 0 | 2 | 3): void {
    const racer = this.racers.get(playerId);
    if (!racer || racer.isBot) return;
    if (dir === 1 || dir === -1) {
      racer.activeSlot = (racer.activeSlot + dir + 3) % 3;
    } else if (dir === 0) {
      racer.activeSlot = 0;
    } else if (dir === 2) {
      racer.activeSlot = 1;
    } else if (dir === 3) {
      racer.activeSlot = 2;
    }
  }

  public discardSlot(playerId: string): void {
    const racer = this.racers.get(playerId);
    if (!racer || racer.isBot) return;
    racer.slots[racer.activeSlot] = null;
    const remainingIdx = racer.slots.findIndex((s) => s !== null);
    if (remainingIdx !== -1) racer.activeSlot = remainingIdx;
  }

  public firePowerUp(playerId: string, backward: boolean): void {
    if (this.gameMode === 'pure_race') return;
    const racer = this.racers.get(playerId);
    if (!racer || this.phase !== 'racing' || racer.wreckTimer > 0 || racer.finished) return;

    let slotIdx = racer.activeSlot;
    let powerUp = racer.slots[slotIdx];

    if (!powerUp) {
      const nextPopulated = racer.slots.findIndex((s) => s !== null);
      if (nextPopulated === -1) return;
      slotIdx = nextPopulated;
      racer.activeSlot = slotIdx;
      powerUp = racer.slots[slotIdx];
      if (!powerUp) return;
    }

    racer.slots[slotIdx] = null;
    const remainingIdx = racer.slots.findIndex((s) => s !== null);
    if (remainingIdx !== -1) {
      racer.activeSlot = remainingIdx;
    }

    this.executePowerUp(racer, powerUp, backward);
  }

  private executePowerUp(racer: RacerState, type: PowerUpType, backward: boolean): void {
    const fx = Math.sin(racer.yaw);
    const fz = Math.cos(racer.yaw);

    this.events.push({
      type: 'fire',
      actorId: racer.id,
      actorName: racer.name,
      powerUp: type,
      x: racer.x,
      y: racer.y + 1,
      z: racer.z,
      value: backward ? 1 : 0,
    });

    switch (type) {
      case 'nitro': {
        if (backward) {
          racer.vx *= 0.42;
          racer.vz *= 0.42;
          racer.speed = racer.vx * fx + racer.vz * fz;
        } else {
          racer.boostType = 'nitro';
          racer.boostTimer = GAME_CONSTANTS.NITRO_DURATION;
          racer.vx += fx * 18;
          racer.vz += fz * 18;
          if (racer.modId === 'overcharge') {
            racer.invulnTimer = Math.max(racer.invulnTimer, 1.0);
          }
          this.events.push({
            type: 'nitro',
            actorId: racer.id,
            x: racer.x,
            y: racer.y + 0.8,
            z: racer.z,
          });
        }
        break;
      }
      case 'shield': {
        const dur =
          racer.modId === 'ecm_jammer'
            ? GAME_CONSTANTS.SHIELD_DURATION * 1.18
            : GAME_CONSTANTS.SHIELD_DURATION;
        racer.shieldTimer = dur;
        break;
      }
      case 'repair': {
        racer.hp = Math.min(racer.maxHp, racer.hp + GAME_CONSTANTS.REPAIR_AMOUNT);
        racer.repairFlash = 0.9;
        this.events.push({
          type: 'repair',
          actorId: racer.id,
          x: racer.x,
          y: racer.y + 1.0,
          z: racer.z,
          value: GAME_CONSTANTS.REPAIR_AMOUNT,
        });
        break;
      }
      case 'mine': {
        const offsetDist = backward ? -5.0 : 14.0;
        const rawX = racer.x + fx * offsetDist;
        const rawZ = racer.z + fz * offsetDist;
        const proj = this.track.projectPoint(rawX, rawZ, racer.trackS);
        const clampedLat = Math.max(
          -(this.track.halfWidth - 2.0),
          Math.min(this.track.halfWidth - 2.0, proj.lat)
        );
        this.mines.push({
          id: this.nextEntityId++,
          ownerId: racer.id,
          x: proj.x + proj.rx * clampedLat,
          y: proj.y + 0.55,
          z: proj.z + proj.rz * clampedLat,
          age: 0,
          maxAge: 18,
        });
        break;
      }
      case 'barge': {
        this.events.push({
          type: 'barge',
          actorId: racer.id,
          actorName: racer.name,
          x: racer.x,
          y: racer.y + 1.0,
          z: racer.z,
        });

        for (const other of this.racers.values()) {
          if (other.id === racer.id || other.wreckTimer > 0) continue;
          const dx = other.x - racer.x;
          const dz = other.z - racer.z;
          const dist = Math.hypot(dx, dz);
          if (dist < GAME_CONSTANTS.BARGE_RADIUS && dist > 0.01) {
            if (other.shieldTimer > 0) {
              this.events.push({
                type: 'shield_block',
                actorId: racer.id,
                targetId: other.id,
                actorName: racer.name,
                targetName: other.name,
                powerUp: 'barge',
                x: other.x,
                y: other.y + 1.2,
                z: other.z,
              });
              continue;
            }
            const falloff = 1 - (dist / GAME_CONSTANTS.BARGE_RADIUS) * 0.45;
            const nx = dx / dist;
            const nz = dz / dist;
            other.vx += nx * 38 * falloff;
            other.vz += nz * 38 * falloff;
            this.applyDamage(other, 22 * falloff, racer, 'barge');
          }
        }

        // Deflect/destroy enemy projectiles inside Barge wave
        const before = this.projectiles.length;
        this.projectiles = this.projectiles.filter((p) => {
          if (p.ownerId === racer.id) return true;
          const dist = Math.hypot(p.x - racer.x, p.z - racer.z);
          return dist > GAME_CONSTANTS.BARGE_RADIUS;
        });
        if (this.projectiles.length < before) {
          racer.fansEarned += 80;
          this.events.push({
            type: 'skill_block',
            actorId: racer.id,
            actorName: racer.name,
            powerUp: 'barge',
            x: racer.x,
            y: racer.y + 1.2,
            z: racer.z,
          });
        }
        break;
      }
      case 'shock': {
        // Blur's signature anti-leader EMP strike: 3 staggered domes ahead of 1st place!
        let leader: RacerState | null = null;
        for (const cand of this.racers.values()) {
          if (cand.id === racer.id || cand.finished || cand.wreckTimer > 0) continue;
          if (!leader || cand.rank < leader.rank) {
            leader = cand;
          }
        }
        const anchorS = leader ? leader.trackS : racer.trackS;
        const lanePattern = [-this.track.halfWidth * 0.46, 0, this.track.halfWidth * 0.46];
        const offsets = [62, 96, 130];

        for (let k = 0; k < 3; k++) {
          const sample = this.track.sampleAtS(anchorS + offsets[k]);
          const lat = lanePattern[k];
          this.shockDomes.push({
            id: this.nextEntityId++,
            ownerId: racer.id,
            x: sample.x + sample.rx * lat,
            y: sample.y,
            z: sample.z + sample.rz * lat,
            radius: GAME_CONSTANTS.SHOCK_DOME_RADIUS,
            age: 0,
            maxAge: 5.5,
            hitVictims: new Set<string>(),
          });
        }

        const firstSample = this.track.sampleAtS(anchorS + offsets[0]);
        this.events.push({
          type: 'shock_deploy',
          actorId: racer.id,
          actorName: racer.name,
          targetId: leader?.id,
          targetName: leader?.name,
          powerUp: 'shock',
          x: firstSample.x,
          y: firstSample.y + 1.5,
          z: firstSample.z,
        });
        break;
      }
      case 'shunt': {
        const dirSign = backward ? -1 : 1;
        const target = this.findShuntTarget(racer, backward);
        const launchSpeed = 132;
        const spawnX = racer.x + fx * dirSign * 4.0;
        const spawnZ = racer.z + fz * dirSign * 4.0;
        const proj = this.track.projectPoint(spawnX, spawnZ, racer.trackS);

        this.projectiles.push({
          id: this.nextEntityId++,
          type: 'shunt',
          ownerId: racer.id,
          targetId: target ? target.id : null,
          x: spawnX,
          y: proj.y + 1.35,
          z: spawnZ,
          vx: fx * dirSign * launchSpeed,
          vy: 0,
          vz: fz * dirSign * launchSpeed,
          yaw: backward ? normalizeAngle(racer.yaw + Math.PI) : racer.yaw,
          backward,
          age: 0,
          maxAge: 5.5,
          trackS: proj.s,
          boltLat: proj.lat,
        });
        break;
      }
      case 'bolt': {
        this.spawnBolt(racer, backward);
        this.pendingBolts.push(
          { ownerId: racer.id, backward, delay: 0.11 },
          { ownerId: racer.id, backward, delay: 0.22 }
        );
        break;
      }
    }
  }

  private spawnBolt(racer: RacerState, backward: boolean): void {
    const dirSign = backward ? -1 : 1;
    const fx = Math.sin(racer.yaw);
    const fz = Math.cos(racer.yaw);
    const speed = 172;
    const spawnX = racer.x + fx * dirSign * 4.0;
    const spawnZ = racer.z + fz * dirSign * 4.0;
    const proj = this.track.projectPoint(spawnX, spawnZ, racer.trackS);

    this.projectiles.push({
      id: this.nextEntityId++,
      type: 'bolt',
      ownerId: racer.id,
      targetId: null,
      x: spawnX,
      y: proj.y + 1.25,
      z: spawnZ,
      vx: fx * dirSign * speed,
      vy: 0,
      vz: fz * dirSign * speed,
      yaw: backward ? normalizeAngle(racer.yaw + Math.PI) : racer.yaw,
      backward,
      age: 0,
      maxAge: 1.85,
      trackS: proj.s,
      boltLat: Math.max(-(this.track.halfWidth - 2.0), Math.min(this.track.halfWidth - 2.0, proj.lat)),
    });
  }

  private findShuntTarget(shooter: RacerState, backward: boolean): RacerState | null {
    let best: RacerState | null = null;
    let bestDist = 285;

    for (const candidate of this.racers.values()) {
      if (candidate.id === shooter.id || candidate.wreckTimer > 0 || candidate.finished) continue;
      const distS = backward
        ? this.track.forwardDistS(candidate.trackS, shooter.trackS)
        : this.track.forwardDistS(shooter.trackS, candidate.trackS);

      if (distS > 4 && distS < bestDist) {
        bestDist = distS;
        best = candidate;
      }
    }
    return best;
  }

  private applyDamage(
    target: RacerState,
    rawAmount: number,
    attacker: RacerState | null,
    powerUp?: PowerUpType,
    isCollision = false
  ): void {
    if (target.wreckTimer > 0 || target.invulnTimer > 0 || target.finished) return;

    if (target.shieldTimer > 0 && powerUp) {
      target.fansEarned += 45;
      this.events.push({
        type: 'shield_block',
        actorId: attacker?.id,
        targetId: target.id,
        actorName: attacker?.name,
        targetName: target.name,
        powerUp,
        x: target.x,
        y: target.y + 1.3,
        z: target.z,
      });
      return;
    }

    const spec = getCarSpec(target.carId);
    const modResist = isCollision && target.modId === 'juggernaut' ? 0.8 : 1.0;
    const dmg = Math.max(1, Math.round(rawAmount * spec.physics.damageMult * modResist));
    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlash = 0.35;

    if (attacker && attacker.id !== target.id) {
      attacker.fansEarned += this.gameMode === 'destruction' ? 90 : 45;
    }

    this.events.push({
      type: 'hit',
      actorId: attacker?.id,
      targetId: target.id,
      actorName: attacker?.name,
      targetName: target.name,
      powerUp,
      x: target.x,
      y: target.y + 1.2,
      z: target.z,
      value: dmg,
    });

    if (target.hp <= 0) {
      target.hp = 0;
      target.wreckTimer = GAME_CONSTANTS.WRECK_RESPAWN_TIME;
      target.boostTimer = 0;
      target.boostType = 'none';
      target.shieldTimer = 0;
      target.wrecksTaken += 1;

      if (attacker && attacker.id !== target.id) {
        attacker.wrecksDealt += 1;
        attacker.fansEarned += this.gameMode === 'destruction' ? 350 : 180;
        // Vampire Tactical Mod: heal +30 HP immediately on wrecking a rival!
        if (attacker.modId === 'vampire' && attacker.wreckTimer <= 0) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + 30);
          attacker.repairFlash = 0.8;
          this.events.push({
            type: 'repair',
            actorId: attacker.id,
            x: attacker.x,
            y: attacker.y + 1.0,
            z: attacker.z,
            value: 30,
          });
        }
      }

      this.events.push({
        type: 'wreck',
        actorId: attacker?.id,
        targetId: target.id,
        actorName: attacker?.name,
        targetName: target.name,
        powerUp,
        x: target.x,
        y: target.y + 1.2,
        z: target.z,
      });
    }
  }

  private tick(): void {
    const now = Date.now();
    const rawDt = Math.min(0.1, Math.max(0.001, (now - this.lastTickTime) / 1000));
    this.lastTickTime = now;

    this.events = [];

    if (this.phase === 'countdown') {
      this.countdownTimer -= rawDt;
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.raceTimeMs = 0;
        for (const r of this.racers.values()) {
          r.currentLapStartMs = 0;
          // Perfect Grid Launch Boost if player feathered RPM into the green sweet-spot (0.55..0.84)!
          if (r.rpm >= 0.55 && r.rpm <= 0.84) {
            const fx = Math.sin(r.yaw);
            const fz = Math.cos(r.yaw);
            r.boostType = 'launch';
            r.boostTimer = GAME_CONSTANTS.LAUNCH_BOOST_DURATION;
            r.vx = fx * 17;
            r.vz = fz * 17;
            r.fansEarned += 50;
            this.events.push({
              type: 'launch_boost',
              actorId: r.id,
              actorName: r.name,
              x: r.x,
              y: r.y + 0.8,
              z: r.z,
            });
          }
        }
      }
    } else if (this.phase === 'racing') {
      this.raceTimeMs += rawDt * 1000;
    }

    const canMove = this.phase === 'racing';
    const allowCombat = this.gameMode !== 'pure_race';
    const allRacers = Array.from(this.racers.values());

    // 1. Cooldown power-up pads (and gently rotate weapon types on respawn!)
    const padsActive = this.padCooldowns.map((cd, idx) => {
      if (!allowCombat) return false;
      if (cd > 0) {
        const nextCd = Math.max(0, cd - rawDt);
        this.padCooldowns[idx] = nextCd;
        if (nextCd === 0) {
          // Rotate pad type occasionally so lanes stay fresh each lap
          const curIdx = ROTATING_WEAPONS.indexOf(this.padTypes[idx]);
          this.padTypes[idx] =
            ROTATING_WEAPONS[(curIdx + 1 + (idx % 3)) % ROTATING_WEAPONS.length];
        }
      }
      return this.padCooldowns[idx] <= 0;
    });

    // 2. Compute Bot AI actions
    for (const r of allRacers) {
      if (r.isBot || r.finished) {
        const botAction = this.botAI.computeAction(
          r,
          allRacers,
          padsActive,
          this.projectiles,
          this.mines,
          this.shockDomes,
          this.track,
          rawDt,
          canMove,
          this.botDifficulty,
          allowCombat
        );
        this.latestInputs.set(r.id, botAction.input);
        if (!r.finished && botAction.fire) {
          if (botAction.cycleSlot !== undefined) {
            r.activeSlot = botAction.cycleSlot;
          }
          this.firePowerUp(r.id, botAction.fire.backward);
        }
      }
    }

    // 3. Process delayed Bolt burst shots
    for (let i = this.pendingBolts.length - 1; i >= 0; i--) {
      const pb = this.pendingBolts[i];
      pb.delay -= rawDt;
      if (pb.delay <= 0) {
        const owner = this.racers.get(pb.ownerId);
        if (owner && owner.wreckTimer <= 0 && !owner.finished) {
          this.spawnBolt(owner, pb.backward);
        }
        this.pendingBolts.splice(i, 1);
      }
    }

    // 4. Fixed 60Hz physics substeps
    const subDt = GAME_CONSTANTS.PHYSICS_DT;
    this.physAccum = Math.min(subDt * 4, this.physAccum + rawDt);

    while (this.physAccum >= subDt) {
      this.physAccum -= subDt;

      if (canMove) {
        updateSlipstreamDrafting(allRacers, subDt);
      }

      for (const r of allRacers) {
        if (r.wreckTimer > 0) {
          r.wreckTimer = Math.max(0, r.wreckTimer - subDt);
          if (r.wreckTimer <= 0) {
            this.respawnRacer(r);
          }
        }

        const inp = ((!r.isBot && !r.finished)
          ? this.inputBuffers.get(r.id)?.consume(performance.now())
          : this.latestInputs.get(r.id)) ?? {
          seq: 0,
          throttle: 0,
          brake: 0,
          steer: 0,
          drift: false,
        };
        const prevS = r.trackS;
        const physRes = stepCarPhysics(r, inp, this.track, subDt, canMove);
        r.lastProcessedSeq = inp.seq;

        if (physRes.driftBoostTriggered) {
          r.fansEarned += 35;
          this.events.push({
            type: 'drift_boost',
            actorId: r.id,
            x: r.x,
            y: r.y + 0.6,
            z: r.z,
          });
        }

        if (physRes.wallHitIntensity > 18) {
          this.events.push({
            type: 'wall_hit',
            actorId: r.id,
            x: r.x,
            y: r.y + 0.8,
            z: r.z,
            value: physRes.wallHitIntensity,
          });
          if (physRes.wallHitIntensity > 28) {
            this.applyDamage(r, (physRes.wallHitIntensity - 24) * 0.45, null, undefined, true);
          }
        }

        if (canMove && !r.finished && r.wreckTimer <= 0) {
          this.updateCheckpointsAndLaps(r, prevS);
        }
      }

      // 2D SAT OBB Car-to-Car Collisions
      for (let i = 0; i < allRacers.length; i++) {
        for (let j = i + 1; j < allRacers.length; j++) {
          const a = allRacers[i];
          const b = allRacers[j];
          const col = resolveCarCollision(a, b);
          if (col.impactSpeed > 18) {
            const massA = getCarSpec(a.carId).physics.mass * (a.modId === 'juggernaut' ? 1.25 : 1);
            const massB = getCarSpec(b.carId).physics.mass * (b.modId === 'juggernaut' ? 1.25 : 1);
            const dmgA = Math.min(16, (col.impactSpeed - 15) * 0.42 * (massB / massA));
            const dmgB = Math.min(16, (col.impactSpeed - 15) * 0.42 * (massA / massB));
            this.applyDamage(a, dmgA, b, undefined, true);
            this.applyDamage(b, dmgB, a, undefined, true);
          }
        }
      }

      if (allowCombat) {
        this.stepPowerUpPads(allRacers);
        this.stepProjectiles(allRacers, subDt);
        this.stepMines(allRacers, subDt);
        this.stepShockDomes(allRacers, subDt);
      }
    }

    this.updateRankings(allRacers);
    this.emitSnapshot();

    if (this.phase === 'racing') {
      this.checkRaceFinished(allRacers);
    }
  }

  private respawnRacer(r: RacerState): void {
    const frame = this.track.sampleAtS(r.trackS);
    r.x = frame.x;
    r.y = frame.y;
    r.z = frame.z;
    r.yaw = frame.yaw;
    r.yawRate = 0;
    r.driftAngle = 0;
    r.bodyPitch = 0;
    r.bodyRoll = 0;
    r.airborne = false;
    r.wrongWay = false;
    r.gear = 2;
    r.rpm = 0.55;
    const launchSpeed = 34;
    r.vx = Math.sin(frame.yaw) * launchSpeed;
    r.vz = Math.cos(frame.yaw) * launchSpeed;
    r.vy = 0;
    r.speed = launchSpeed;
    r.hp = r.maxHp;
    r.invulnTimer = GAME_CONSTANTS.INVULN_DURATION;

    this.events.push({
      type: 'respawn',
      actorId: r.id,
      actorName: r.name,
      x: r.x,
      y: r.y + 1.0,
      z: r.z,
    });
  }

  private updateCheckpointsAndLaps(r: RacerState, prevS: number): void {
    const cp = this.track.checkpoints[r.nextCheckpoint];
    const prevDelta = this.track.deltaS(cp.s, prevS);
    const currDelta = this.track.deltaS(cp.s, r.trackS);

    if (prevDelta <= 0 && currDelta >= 0 && currDelta - prevDelta < 120) {
      if (r.nextCheckpoint === 0) {
        const lapTime = this.raceTimeMs - r.currentLapStartMs;
        r.lastLapMs = Math.round(lapTime);
        if (r.bestLapMs === 0 || r.lastLapMs < r.bestLapMs) {
          r.bestLapMs = r.lastLapMs;
        }
        r.currentLapStartMs = this.raceTimeMs;
        r.lap += 1;
        r.nextCheckpoint = 1;
        r.fansEarned += 100;

        if (r.lap > this.totalLaps) {
          r.finished = true;
          r.finishTimeMs = Math.round(this.raceTimeMs);
          if (!r.isBot && this.firstHumanFinishMs === null) {
            this.firstHumanFinishMs = this.raceTimeMs;
          }
          this.events.push({
            type: 'finish',
            actorId: r.id,
            actorName: r.name,
            x: r.x,
            y: r.y + 2,
            z: r.z,
            value: r.finishTimeMs,
          });
        } else {
          this.events.push({
            type: 'lap',
            actorId: r.id,
            actorName: r.name,
            x: r.x,
            y: r.y + 2,
            z: r.z,
            value: r.lap,
          });
        }
      } else {
        r.nextCheckpoint = (r.nextCheckpoint + 1) % this.track.numCheckpoints;
      }
    }
  }

  private stepPowerUpPads(racers: RacerState[]): void {
    for (let i = 0; i < this.track.powerUpPads.length; i++) {
      if (this.padCooldowns[i] > 0) continue;
      const pad = this.track.powerUpPads[i];
      const padType = this.padTypes[i];

      for (const r of racers) {
        if (r.wreckTimer > 0 || r.finished) continue;
        const emptyIdx = r.slots.findIndex((s) => s === null);

        // Allow overwriting active slot if full and the pad offers a different weapon!
        const targetSlot = emptyIdx !== -1 ? emptyIdx : r.slots[r.activeSlot] !== padType ? r.activeSlot : -1;
        if (targetSlot === -1) continue;

        const dx = r.x - pad.x;
        const dz = r.z - pad.z;
        if (dx * dx + dz * dz < 11.5) {
          r.slots[targetSlot] = padType;
          if (r.slots[r.activeSlot] === null) {
            r.activeSlot = targetSlot;
          }
          this.padCooldowns[i] = GAME_CONSTANTS.PAD_RESPAWN_TIME;
          this.events.push({
            type: 'pickup',
            actorId: r.id,
            actorName: r.name,
            powerUp: padType,
            x: pad.x,
            y: pad.y,
            z: pad.z,
          });
          break;
        }
      }
    }
  }

  private stepProjectiles(racers: RacerState[], dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.type === 'shunt') {
        const speed = 132;
        let target = p.targetId ? this.racers.get(p.targetId) : undefined;
        if (target && (target.wreckTimer > 0 || target.finished)) {
          target = undefined;
          p.targetId = null;
        }

        let desiredYaw = p.yaw;
        if (target) {
          const distDirect = Math.hypot(target.x - p.x, target.z - p.z);
          // ECM Jammer Mod delays direct homing lock distance from 95m down to 52m!
          const homingDist = target.modId === 'ecm_jammer' ? 52 : 95;
          if (distDirect < homingDist) {
            desiredYaw = Math.atan2(target.x - p.x, target.z - p.z);
          } else {
            const lookS = p.backward ? p.trackS - 30 : p.trackS + 30;
            const sample = this.track.sampleAtS(lookS);
            desiredYaw = Math.atan2(sample.x - p.x, sample.z - p.z);
          }
        } else {
          const lookS = p.backward ? p.trackS - 28 : p.trackS + 28;
          const sample = this.track.sampleAtS(lookS);
          desiredYaw = Math.atan2(sample.x - p.x, sample.z - p.z);
        }

        const yawErr = normalizeAngle(desiredYaw - p.yaw);
        p.yaw = normalizeAngle(p.yaw + Math.max(-5.5 * dt, Math.min(5.5 * dt, yawErr * 8 * dt)));
        p.vx = Math.sin(p.yaw) * speed;
        p.vz = Math.cos(p.yaw) * speed;
      } else {
        // Spline-guided Bolt: curves cleanly along track lane + subtle magnetic assist toward aligned rival!
        const speed = 172;
        const lookS = p.backward ? p.trackS - 24 : p.trackS + 24;
        const sample = this.track.sampleAtS(lookS);
        let aimX = sample.x + sample.rx * p.boltLat;
        let aimZ = sample.z + sample.rz * p.boltLat;

        // Subtle magnetic pull if a rival is directly inside the lane ahead
        for (const cand of racers) {
          if (cand.id === p.ownerId || cand.wreckTimer > 0) continue;
          const dist = Math.hypot(cand.x - p.x, cand.z - p.z);
          if (dist < 42) {
            const toYaw = Math.atan2(cand.x - p.x, cand.z - p.z);
            if (Math.abs(normalizeAngle(toYaw - p.yaw)) < 0.16) {
              aimX = cand.x;
              aimZ = cand.z;
              break;
            }
          }
        }

        const desiredYaw = Math.atan2(aimX - p.x, aimZ - p.z);
        const yawErr = normalizeAngle(desiredYaw - p.yaw);
        p.yaw = normalizeAngle(p.yaw + Math.max(-3.6 * dt, Math.min(3.6 * dt, yawErr * 9 * dt)));
        p.vx = Math.sin(p.yaw) * speed;
        p.vz = Math.cos(p.yaw) * speed;
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;

      const proj = this.track.projectPoint(p.x, p.z, p.trackS);
      p.trackS = proj.s;
      p.y = proj.y + 1.3;

      if (p.type === 'bolt' && Math.abs(proj.lat) > this.track.halfWidth + 0.8) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Skill Counterplay 1: Bolts can detonate Mines on the road!
      if (p.type === 'bolt') {
        let hitSomething = false;
        for (let mIdx = this.mines.length - 1; mIdx >= 0; mIdx--) {
          const m = this.mines[mIdx];
          if ((m.x - p.x) ** 2 + (m.z - p.z) ** 2 < 14) {
            const owner = this.racers.get(p.ownerId);
            if (owner) owner.fansEarned += 60;
            this.events.push({
              type: 'mine_explode',
              actorId: p.ownerId,
              x: m.x,
              y: m.y,
              z: m.z,
            });
            this.events.push({
              type: 'skill_block',
              actorId: p.ownerId,
              actorName: owner?.name,
              powerUp: 'bolt',
              x: m.x,
              y: m.y + 0.8,
              z: m.z,
            });
            this.mines.splice(mIdx, 1);
            this.projectiles.splice(i, 1);
            hitSomething = true;
            break;
          }
        }
        if (hitSomething) continue;

        // Skill Counterplay 2: Bolts can shoot down enemy Shunts in mid-air!
        for (let sIdx = this.projectiles.length - 1; sIdx >= 0; sIdx--) {
          if (sIdx === i) continue;
          const otherP = this.projectiles[sIdx];
          if (otherP.type !== 'shunt' || otherP.ownerId === p.ownerId) continue;
          if ((otherP.x - p.x) ** 2 + (otherP.z - p.z) ** 2 < 18) {
            const owner = this.racers.get(p.ownerId);
            if (owner) owner.fansEarned += 120;
            this.events.push({
              type: 'skill_block',
              actorId: p.ownerId,
              actorName: owner?.name,
              powerUp: 'bolt',
              x: otherP.x,
              y: otherP.y,
              z: otherP.z,
            });
            // Remove higher index first so splicing stays valid
            const hi = Math.max(i, sIdx);
            const lo = Math.min(i, sIdx);
            this.projectiles.splice(hi, 1);
            this.projectiles.splice(lo, 1);
            if (sIdx < i) i--;
            hitSomething = true;
            break;
          }
        }
        if (hitSomething) continue;
      }

      // Shunt interception by Mines
      if (p.type === 'shunt') {
        let intercepted = false;
        for (let mIdx = this.mines.length - 1; mIdx >= 0; mIdx--) {
          const m = this.mines[mIdx];
          if ((m.x - p.x) ** 2 + (m.z - p.z) ** 2 < 22) {
            const mineOwner = this.racers.get(m.ownerId);
            if (mineOwner) mineOwner.fansEarned += 90;
            this.events.push({
              type: 'mine_explode',
              actorId: m.ownerId,
              x: m.x,
              y: m.y,
              z: m.z,
            });
            this.events.push({
              type: 'skill_block',
              actorId: m.ownerId,
              actorName: mineOwner?.name,
              powerUp: 'mine',
              x: m.x,
              y: m.y + 0.8,
              z: m.z,
            });
            this.mines.splice(mIdx, 1);
            this.projectiles.splice(i, 1);
            intercepted = true;
            break;
          }
        }
        if (intercepted) continue;
      }

      // Hit check against cars
      const hitRadiusSq = p.type === 'shunt' ? 11.5 : 8.5;
      for (const r of racers) {
        if (r.id === p.ownerId || r.wreckTimer > 0) continue;
        const dx = r.x - p.x;
        const dz = r.z - p.z;
        if (dx * dx + dz * dz < hitRadiusSq) {
          const attacker = this.racers.get(p.ownerId) ?? null;
          const dmg = p.type === 'shunt' ? 32 : 13;

          if (r.shieldTimer <= 0 && r.invulnTimer <= 0) {
            const pSpeed = Math.hypot(p.vx, p.vz) || 1;
            const knock = p.type === 'shunt' ? 24 : 9;
            const sideSign = ((p.id % 2) * 2 - 1) * (p.type === 'shunt' ? 16 : 4);
            r.vx += (p.vx / pSpeed) * knock * 0.45 + (-p.vz / pSpeed) * sideSign;
            r.vz += (p.vz / pSpeed) * knock * 0.45 + (p.vx / pSpeed) * sideSign;
          }

          this.applyDamage(r, dmg, attacker, p.type);
          this.projectiles.splice(i, 1);
          break;
        }
      }
    }
  }

  private stepMines(racers: RacerState[], dt: number): void {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.mines.splice(i, 1);
        continue;
      }

      for (const r of racers) {
        if (r.wreckTimer > 0) continue;
        const grace = r.modId === 'ecm_jammer' ? 1.15 : 0.85;
        if (r.id === m.ownerId && m.age < grace) continue;

        const dx = r.x - m.x;
        const dz = r.z - m.z;
        if (dx * dx + dz * dz < 12.2) {
          const attacker = this.racers.get(m.ownerId) ?? null;
          this.events.push({
            type: 'mine_explode',
            actorId: attacker?.id,
            targetId: r.id,
            x: m.x,
            y: m.y,
            z: m.z,
          });
          if (r.shieldTimer <= 0 && r.invulnTimer <= 0) {
            r.vx *= 0.45;
            r.vz *= 0.45;
            const angle = Math.atan2(dx, dz);
            r.vx += Math.sin(angle) * 24;
            r.vz += Math.cos(angle) * 24;
          }
          this.applyDamage(r, 35, attacker, 'mine');
          this.mines.splice(i, 1);
          break;
        }
      }
    }
  }

  private stepShockDomes(racers: RacerState[], dt: number): void {
    for (let i = this.shockDomes.length - 1; i >= 0; i--) {
      const dome = this.shockDomes[i];
      dome.age += dt;
      if (dome.age >= dome.maxAge) {
        this.shockDomes.splice(i, 1);
        continue;
      }

      // Brief 0.35s arming telegraph before zapping
      if (dome.age < 0.35) continue;

      const rSq = dome.radius * dome.radius;
      for (const r of racers) {
        if (r.wreckTimer > 0 || dome.hitVictims.has(r.id)) continue;
        const dx = r.x - dome.x;
        const dz = r.z - dome.z;
        if (dx * dx + dz * dz < rSq) {
          dome.hitVictims.add(r.id);
          const attacker = this.racers.get(dome.ownerId) ?? null;
          if (r.shieldTimer <= 0 && r.invulnTimer <= 0) {
            r.vx *= 0.65;
            r.vz *= 0.65;
          }
          this.events.push({
            type: 'shock_hit',
            actorId: attacker?.id,
            targetId: r.id,
            actorName: attacker?.name,
            targetName: r.name,
            powerUp: 'shock',
            x: r.x,
            y: r.y + 1.2,
            z: r.z,
          });
          this.applyDamage(r, 18, attacker, 'shock');
        }
      }
    }
  }

  private updateRankings(racers: RacerState[]): void {
    const numCp = this.track.numCheckpoints;
    const len = this.track.length;

    for (const r of racers) {
      if (r.finished) {
        r.totalProgress = this.totalLaps * len + 10000 - r.finishTimeMs * 0.001;
        continue;
      }
      const passedCount = r.nextCheckpoint === 0 ? numCp - 1 : r.nextCheckpoint - 1;
      const cpS = this.track.checkpoints[passedCount].s;
      const deltaFromCp = this.track.deltaS(cpS, r.trackS);
      r.totalProgress = (r.lap - 1) * len + (passedCount / numCp) * len + deltaFromCp;
    }

    const sorted = [...racers].sort((a, b) => {
      if (this.gameMode === 'destruction') {
        if (b.wrecksDealt !== a.wrecksDealt) return b.wrecksDealt - a.wrecksDealt;
      }
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });

    sorted.forEach((r, idx) => {
      r.rank = idx + 1;
    });
  }

  private checkRaceFinished(racers: RacerState[]): void {
    const humans = racers.filter((r) => !r.isBot);
    const allHumansFinished = humans.length > 0 && humans.every((h) => h.finished);
    const allRacersFinished = racers.every((r) => r.finished);
    const graceExpired =
      this.firstHumanFinishMs !== null && this.raceTimeMs - this.firstHumanFinishMs > 12000;

    if (allHumansFinished || allRacersFinished || graceExpired) {
      this.phase = 'finished';
      this.emitSnapshot();
      this.stop();

      const sorted = [...racers].sort((a, b) => a.rank - b.rank);
      let fastestLapId = '';
      let fastestLap = Infinity;
      let mostWrecksId = '';
      let mostWrecks = 0;

      for (const r of sorted) {
        const podiumBonus = Math.max(50, (9 - r.rank) * 90);
        r.fansEarned += podiumBonus;
        if (r.bestLapMs > 0 && r.bestLapMs < fastestLap) {
          fastestLap = r.bestLapMs;
          fastestLapId = r.id;
        }
        if (r.wrecksDealt > mostWrecks) {
          mostWrecks = r.wrecksDealt;
          mostWrecksId = r.id;
        }
      }

      const podium: PodiumEntry[] = sorted.map((r) => {
        let award: string | undefined;
        if (r.id === mostWrecksId && mostWrecks > 0) award = 'DEMOLITIONIST';
        else if (r.id === fastestLapId) award = 'FASTEST LAP';
        else if (r.wrecksTaken === 0 && r.finished) award = 'UNTOUCHABLE';

        return {
          id: r.id,
          name: r.name,
          carId: r.carId,
          modId: r.modId,
          isBot: r.isBot,
          rank: r.rank,
          finished: r.finished,
          finishTimeMs: r.finishTimeMs,
          bestLapMs: r.bestLapMs,
          wrecksDealt: r.wrecksDealt,
          wrecksTaken: r.wrecksTaken,
          fansEarned: r.fansEarned,
          award,
        };
      });
      this.onFinished(podium);
    }
  }

  private emitSnapshot(): void {
    const allowCombat = this.gameMode !== 'pure_race';
    const snapshot: RaceSnapshot = {
      serverTime: Date.now(),
      raceTimeMs: Math.round(this.raceTimeMs),
      phase: this.phase,
      countdown: this.phase === 'countdown' ? Math.max(0, Math.ceil(this.countdownTimer)) : 0,
      totalLaps: this.totalLaps,
      trackId: this.track.id,
      racers: Array.from(this.racers.values()).map((r) => ({
        ...r,
        x: q2(r.x),
        y: q2(r.y),
        z: q2(r.z),
        vx: q2(r.vx),
        vy: q2(r.vy),
        vz: q2(r.vz),
        yaw: q2(r.yaw),
        yawRate: q2(r.yawRate),
        driftAngle: q2(r.driftAngle),
        steerAngle: q2(r.steerAngle),
        speed: q2(r.speed),
        rpm: q2(r.rpm),
        bodyPitch: q2(r.bodyPitch),
        bodyRoll: q2(r.bodyRoll),
        drafting: q2(r.drafting),
        driftCharge: q2(r.driftCharge),
        slots: [...r.slots] as [PowerUpType | null, PowerUpType | null, PowerUpType | null],
      })),
      padsActive: this.padCooldowns.map((cd) => allowCombat && cd <= 0),
      padTypes: [...this.padTypes],
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        type: p.type,
        ownerId: p.ownerId,
        targetId: p.targetId,
        x: q2(p.x),
        y: q2(p.y),
        z: q2(p.z),
        vx: q2(p.vx),
        vy: q2(p.vy),
        vz: q2(p.vz),
        yaw: q2(p.yaw),
        backward: p.backward,
      })),
      mines: this.mines.map((m) => ({
        id: m.id,
        ownerId: m.ownerId,
        x: q2(m.x),
        y: q2(m.y),
        z: q2(m.z),
        age: q2(m.age),
      })),
      shockDomes: this.shockDomes.map((d) => ({
        id: d.id,
        ownerId: d.ownerId,
        x: q2(d.x),
        y: q2(d.y),
        z: q2(d.z),
        radius: d.radius,
        age: q2(d.age),
        maxAge: d.maxAge,
      })),
      events: this.events,
    };

    this.onSnapshot(snapshot);
  }
}
