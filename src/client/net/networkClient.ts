import { io, Socket } from 'socket.io-client';
import { normalizeAngle } from '../../shared/track.js';
import { SnapshotClock } from './snapshotClock.js';
import {
  CarId,
  ClientToServerEvents,
  ModId,
  PlayerInput,
  PodiumEntry,
  ProjectileState,
  PublicRoomSummary,
  RaceSnapshot,
  RacerState,
  RoomSettings,
  RoomState,
  ServerToClientEvents,
  SkinId,
} from '../../shared/types.js';

export interface StampedSnapshot {
  receivedAt: number;
  snapshot: RaceSnapshot;
}

export interface InterpolatedPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: RacerState;
}

export interface NetworkCallbacks {
  onDisconnect?: () => void;
  onRoomUpdate: (room: RoomState) => void;
  onSnapshot: (snapshot: RaceSnapshot) => void;
  onPodium: (entries: PodiumEntry[]) => void;
  onError: (msg: string) => void;
}

export class NetworkClient {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  private cb: NetworkCallbacks;
  private buffer: StampedSnapshot[] = [];
  private readonly maxBuffer = 20;
  private readonly clock = new SnapshotClock();

  public playerId = '';

  constructor(callbacks: NetworkCallbacks) {
    this.cb = callbacks;
    this.socket = io({
      transports: ['websocket', 'polling'],
    });

    this.socket.on('connect', () => {
      this.clearBuffer();
      if (this.socket.id) {
        this.playerId = this.socket.id;
      }
    });

    this.socket.on('disconnect', () => {
      this.clearBuffer();
      this.cb.onDisconnect?.();
      this.cb.onError('Connection lost. Reconnect, then rejoin a room to race again.');
    });

    this.socket.on('room:update', (room) => {
      this.cb.onRoomUpdate(room);
    });

    this.socket.on('race:snapshot', (snapshot) => {
      const receivedAt = performance.now();
      if (!this.clock.record(snapshot.serverTime, receivedAt)) return;
      this.buffer.push({ receivedAt, snapshot });
      if (this.buffer.length > this.maxBuffer) {
        this.buffer.shift();
      }
      this.cb.onSnapshot(snapshot);
    });

    this.socket.on('race:podium', (entries) => {
      this.cb.onPodium(entries);
    });

    this.socket.on('room:error', (msg) => {
      this.cb.onError(msg);
    });
  }

  public clearBuffer(): void {
    this.buffer = [];
    this.clock.reset();
  }

  public getLatestSnapshot(): RaceSnapshot | null {
    return this.buffer.length > 0 ? this.buffer[this.buffer.length - 1].snapshot : null;
  }

  public createRoom(
    name: string,
    carId: CarId,
    skinId: SkinId,
    modId: ModId,
    cb: (res: { ok: boolean; error?: string; room?: RoomState; playerId?: string }) => void
  ): void {
    this.socket.emit('room:create', { name, carId, skinId, modId }, (res) => {
      if (res.playerId) this.playerId = res.playerId;
      cb(res);
    });
  }

  public joinRoom(
    code: string,
    name: string,
    carId: CarId,
    skinId: SkinId,
    modId: ModId,
    cb: (res: { ok: boolean; error?: string; room?: RoomState; playerId?: string; hotJoined?: boolean }) => void
  ): void {
    this.socket.emit('room:join', { code, name, carId, skinId, modId }, (res) => {
      if (res.playerId) this.playerId = res.playerId;
      cb(res);
    });
  }

  public quickPlay(
    name: string,
    carId: CarId,
    skinId: SkinId,
    modId: ModId,
    cb: (res: { ok: boolean; error?: string; room?: RoomState; playerId?: string; hotJoined?: boolean }) => void
  ): void {
    this.socket.emit('room:quickPlay', { name, carId, skinId, modId }, (res) => {
      if (res.playerId) this.playerId = res.playerId;
      cb(res);
    });
  }

  public listPublicRooms(cb: (rooms: PublicRoomSummary[]) => void): void {
    this.socket.emit('room:listPublic', cb);
  }

  public leaveRoom(): void {
    this.clearBuffer();
    this.socket.emit('room:leave');
  }

  public selectCar(carId: CarId): void {
    this.socket.emit('room:selectCar', carId);
  }

  public selectSkin(skinId: SkinId): void {
    this.socket.emit('room:selectSkin', skinId);
  }

  public selectMod(modId: ModId): void {
    this.socket.emit('room:selectMod', modId);
  }

  public setFillBots(fillBots: boolean): void {
    this.socket.emit('room:setFillBots', fillBots);
  }

  public updateRoomSettings(settings: Partial<RoomSettings>): void {
    this.socket.emit('room:updateSettings', settings);
  }

  public startRace(): void {
    this.clearBuffer();
    this.socket.emit('room:start');
  }

  public rematch(): void {
    this.clearBuffer();
    this.socket.emit('room:rematch');
  }

  public returnLobby(): void {
    this.clearBuffer();
    this.socket.emit('room:returnLobby');
  }

  public sendInput(input: PlayerInput[]): void {
    // Never queue stale throttle/steering while disconnected.
    if (this.socket.connected) this.socket.emit('race:input', input);
  }

  public cycleSlot(dir: 1 | -1 | 0 | 2 | 3): void {
    this.socket.emit('race:cycleSlot', dir);
  }

  public discardSlot(): void {
    this.socket.emit('race:discardSlot');
  }

  public firePowerUp(backward: boolean): void {
    this.socket.emit('race:fire', { backward });
  }

  public getInterpolatedRacer(id: string, nowMs: number): InterpolatedPose | null {
    const len = this.buffer.length;
    if (len === 0) return null;

    const renderTime = this.clock.renderTime(nowMs);
    const latest = this.buffer[len - 1];

    if (renderTime >= latest.snapshot.serverTime || len === 1) {
      const r = latest.snapshot.racers.find((x) => x.id === id);
      if (!r) return null;
      const extrapSec = Math.min(0.1, Math.max(0, (renderTime - latest.snapshot.serverTime) / 1000));
      if (r.wreckTimer > 0) {
        return { x: r.x, y: r.y, z: r.z, yaw: r.yaw, state: r };
      }
      return {
        x: r.x + r.vx * extrapSec,
        y: r.y + r.vy * extrapSec,
        z: r.z + r.vz * extrapSec,
        yaw: r.yaw,
        state: r,
      };
    }

    let idxA = 0;
    for (let i = len - 2; i >= 0; i--) {
      if (this.buffer[i].snapshot.serverTime <= renderTime) {
        idxA = i;
        break;
      }
    }
    const snapA = this.buffer[idxA];
    const snapB = this.buffer[idxA + 1];

    const rA = snapA.snapshot.racers.find((x) => x.id === id);
    const rB = snapB.snapshot.racers.find((x) => x.id === id);
    if (!rB) return rA ? { x: rA.x, y: rA.y, z: rA.z, yaw: rA.yaw, state: rA } : null;
    if (!rA) return { x: rB.x, y: rB.y, z: rB.z, yaw: rB.yaw, state: rB };

    const span = snapB.snapshot.serverTime - snapA.snapshot.serverTime;
    const t = span > 0.001 ? Math.max(0, Math.min(1, (renderTime - snapA.snapshot.serverTime) / span)) : 1;

    const jumpSq = (rB.x - rA.x) ** 2 + (rB.z - rA.z) ** 2;
    if (jumpSq > 400) {
      return { x: rB.x, y: rB.y, z: rB.z, yaw: rB.yaw, state: rB };
    }

    const dYaw = normalizeAngle(rB.yaw - rA.yaw);
    return {
      x: rA.x + (rB.x - rA.x) * t,
      y: rA.y + (rB.y - rA.y) * t,
      z: rA.z + (rB.z - rA.z) * t,
      yaw: normalizeAngle(rA.yaw + dYaw * t),
      state: rB,
    };
  }

  public getSmoothProjectiles(nowMs: number): ProjectileState[] {
    const len = this.buffer.length;
    if (len === 0) return [];
    const latest = this.buffer[len - 1];
    const dtSec = Math.min(0.08, Math.max(0, (nowMs - latest.receivedAt) / 1000));
    return latest.snapshot.projectiles.map((p) => ({
      ...p,
      x: p.x + p.vx * dtSec,
      y: p.y + p.vy * dtSec,
      z: p.z + p.vz * dtSec,
    }));
  }
}
