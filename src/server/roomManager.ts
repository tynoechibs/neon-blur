import { Server, Socket } from 'socket.io';
import { DEFAULT_CAR_SKIN, SKIN_LIST } from '../shared/skins.js';
import {
  BotDifficulty,
  CarId,
  ClientToServerEvents,
  GAME_CONSTANTS,
  GameMode,
  LightingMood,
  LobbyPlayer,
  MOD_LIST,
  ModId,
  PlayerInput,
  PublicRoomSummary,
  RoomPhase,
  RoomSettings,
  RoomState,
  ServerToClientEvents,
  TrackId,
} from '../shared/types.js';
import { RaceEngine } from './raceEngine.js';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOT_NAMES = [
  'KAI-9',
  'VEX',
  'NOVA',
  'RAZOR',
  'SABLE',
  'DRIFT-X',
  'PULSE',
  'CIPHER',
];
const BOT_CARS: CarId[] = ['apex_gt', 'vulcan_v8', 'phantom_rx', 'hyperion_x'];

interface Room {
  code: string;
  phase: RoomPhase;
  hostId: string;
  fillBots: boolean;
  totalLaps: number;
  trackId: TrackId;
  lightingMood: LightingMood;
  botDifficulty: BotDifficulty;
  gameMode: GameMode;
  isPublic: boolean;
  players: LobbyPlayer[];
  engine: RaceEngine | null;
}

export class RoomManager {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private rooms = new Map<string, Room>();
  private socketToRoom = new Map<string, string>();

  constructor(io: Server<ClientToServerEvents, ServerToClientEvents>) {
    this.io = io;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Math.floor(100 + Math.random() * 900)}`;
  }

  private sanitizeName(raw: string): string {
    const cleaned = (raw || '').trim().replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 14);
    return cleaned.length > 0 ? cleaned.toUpperCase() : `RACER-${Math.floor(10 + Math.random() * 89)}`;
  }

  private toPublicState(room: Room): RoomState {
    return {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      fillBots: room.fillBots,
      totalLaps: room.totalLaps,
      trackId: room.trackId,
      lightingMood: room.lightingMood,
      botDifficulty: room.botDifficulty,
      gameMode: room.gameMode,
      isPublic: room.isPublic,
      players: room.players.map((p) => ({ ...p })),
    };
  }

  private broadcastRoom(room: Room): void {
    this.io.to(room.code).emit('room:update', this.toPublicState(room));
  }

  private createRoomInternal(
    socket: Socket<ClientToServerEvents, ServerToClientEvents>,
    payload: { name: string; carId: CarId; skinId?: string; modId?: ModId }
  ): Room {
    this.leaveCurrentRoom(socket);

    const code = this.generateRoomCode();
    const carId = payload.carId || 'apex_gt';
    const player: LobbyPlayer = {
      id: socket.id,
      name: this.sanitizeName(payload.name),
      carId,
      skinId: (payload.skinId as LobbyPlayer['skinId']) || DEFAULT_CAR_SKIN[carId],
      modId: payload.modId || 'overcharge',
      isHost: true,
      isBot: false,
      ready: true,
    };

    const room: Room = {
      code,
      phase: 'lobby',
      hostId: socket.id,
      fillBots: true,
      totalLaps: GAME_CONSTANTS.TOTAL_LAPS,
      trackId: 'harbor_expressway',
      lightingMood: 'golden_hour',
      botDifficulty: 'pro',
      gameMode: 'combat',
      isPublic: true,
      players: [player],
      engine: null,
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(socket.id, code);
    socket.join(code);
    return room;
  }

  private joinRoomInternal(
    socket: Socket<ClientToServerEvents, ServerToClientEvents>,
    room: Room,
    payload: { name: string; carId: CarId; skinId?: string; modId?: ModId }
  ): { ok: boolean; error?: string; hotJoined?: boolean } {
    if (room.players.length >= GAME_CONSTANTS.MAX_RACERS) {
      return { ok: false, error: 'Room is full (8/8 racers).' };
    }

    const carId = payload.carId || 'apex_gt';
    const player: LobbyPlayer = {
      id: socket.id,
      name: this.sanitizeName(payload.name),
      carId,
      skinId: (payload.skinId as LobbyPlayer['skinId']) || DEFAULT_CAR_SKIN[carId],
      modId: payload.modId || 'overcharge',
      isHost: false,
      isBot: false,
      ready: true,
    };

    if (room.phase === 'racing' || room.phase === 'countdown') {
      // Hot-Join mid-race by seamlessly taking over an active AI bot!
      if (!room.engine || !room.engine.hasAvailableBot()) {
        return { ok: false, error: 'Race in progress with no available AI slot for Hot-Join.' };
      }
      this.leaveCurrentRoom(socket);
      const swapped = room.engine.hotJoinPlayer(player);
      if (!swapped) {
        return { ok: false, error: 'Could not claim an active bot seat.' };
      }
      room.players.push(player);
      this.socketToRoom.set(socket.id, room.code);
      socket.join(room.code);
      this.broadcastRoom(room);
      return { ok: true, hotJoined: true };
    }

    if (room.phase !== 'lobby') {
      return { ok: false, error: 'Race finishing — try joining again in a moment.' };
    }

    this.leaveCurrentRoom(socket);
    room.players.push(player);
    this.socketToRoom.set(socket.id, room.code);
    socket.join(room.code);
    this.broadcastRoom(room);
    return { ok: true, hotJoined: false };
  }

  public registerSocket(socket: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    socket.on('room:create', (payload, cb) => {
      const room = this.createRoomInternal(socket, payload);
      cb({ ok: true, room: this.toPublicState(room), playerId: socket.id });
    });

    socket.on('room:join', (payload, cb) => {
      const code = (payload.code || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        cb({ ok: false, error: `Room "${code}" not found.` });
        return;
      }
      const res = this.joinRoomInternal(socket, room, payload);
      if (!res.ok) {
        cb({ ok: false, error: res.error });
        return;
      }
      cb({
        ok: true,
        room: this.toPublicState(room),
        playerId: socket.id,
        hotJoined: res.hotJoined,
      });
    });

    socket.on('room:quickPlay', (payload, cb) => {
      // Prefer open public lobby, else public active race with Hot-Join bot seat, else create new room!
      let candidate: Room | null = null;
      for (const r of this.rooms.values()) {
        if (!r.isPublic || r.players.length >= GAME_CONSTANTS.MAX_RACERS) continue;
        if (r.phase === 'lobby') {
          candidate = r;
          break;
        }
        if ((r.phase === 'racing' || r.phase === 'countdown') && r.engine?.hasAvailableBot()) {
          candidate = r;
        }
      }

      if (candidate) {
        const res = this.joinRoomInternal(socket, candidate, payload);
        if (res.ok) {
          cb({
            ok: true,
            room: this.toPublicState(candidate),
            playerId: socket.id,
            hotJoined: res.hotJoined,
          });
          return;
        }
      }

      const fresh = this.createRoomInternal(socket, payload);
      cb({ ok: true, room: this.toPublicState(fresh), playerId: socket.id, hotJoined: false });
    });

    socket.on('room:listPublic', (cb) => {
      const list: PublicRoomSummary[] = [];
      for (const r of this.rooms.values()) {
        if (!r.isPublic) continue;
        const host = r.players.find((p) => p.id === r.hostId);
        list.push({
          code: r.code,
          hostName: host?.name ?? 'HOST',
          trackId: r.trackId,
          phase: r.phase,
          humanCount: r.players.length,
          maxPlayers: GAME_CONSTANTS.MAX_RACERS,
          gameMode: r.gameMode,
          canHotJoin:
            r.players.length < GAME_CONSTANTS.MAX_RACERS &&
            (r.phase === 'lobby' ||
              ((r.phase === 'racing' || r.phase === 'countdown') &&
                Boolean(r.engine?.hasAvailableBot()))),
        });
      }
      cb(list);
    });

    socket.on('room:leave', () => {
      this.leaveCurrentRoom(socket);
    });

    socket.on('room:selectCar', (carId) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.phase !== 'lobby') return;
      const p = room.players.find((pl) => pl.id === socket.id);
      if (p) {
        p.carId = carId;
        this.broadcastRoom(room);
      }
    });

    socket.on('room:selectSkin', (skinId) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.phase !== 'lobby') return;
      const p = room.players.find((pl) => pl.id === socket.id);
      if (p) {
        p.skinId = skinId;
        this.broadcastRoom(room);
      }
    });

    socket.on('room:selectMod', (modId) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.phase !== 'lobby') return;
      const p = room.players.find((pl) => pl.id === socket.id);
      if (p && MOD_LIST.some((m) => m.id === modId)) {
        p.modId = modId;
        this.broadcastRoom(room);
      }
    });

    socket.on('room:setFillBots', (fillBots) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id || room.phase !== 'lobby') return;
      room.fillBots = Boolean(fillBots);
      this.broadcastRoom(room);
    });

    socket.on('room:updateSettings', (patch: Partial<RoomSettings>) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id || room.phase !== 'lobby') return;
      if (patch.trackId) room.trackId = patch.trackId;
      if (patch.lightingMood) room.lightingMood = patch.lightingMood;
      if (patch.totalLaps && [2, 3, 5].includes(patch.totalLaps)) room.totalLaps = patch.totalLaps;
      if (patch.botDifficulty) room.botDifficulty = patch.botDifficulty;
      if (patch.gameMode) room.gameMode = patch.gameMode;
      if (patch.fillBots !== undefined) room.fillBots = Boolean(patch.fillBots);
      if (patch.isPublic !== undefined) room.isPublic = Boolean(patch.isPublic);
      this.broadcastRoom(room);
    });

    socket.on('room:start', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id || room.phase !== 'lobby') return;
      this.startRace(room);
    });

    socket.on('room:rematch', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id || room.phase !== 'finished') return;
      this.startRace(room);
    });

    socket.on('room:returnLobby', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id) return;
      if (room.engine) {
        room.engine.stop();
        room.engine = null;
      }
      room.phase = 'lobby';
      this.broadcastRoom(room);
    });

    socket.on('race:input', (input: PlayerInput | PlayerInput[]) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || !room.engine) return;
      room.engine.setInput(socket.id, input);
    });

    socket.on('race:cycleSlot', (dir) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || !room.engine) return;
      room.engine.cycleSlot(socket.id, dir);
    });

    socket.on('race:discardSlot', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || !room.engine) return;
      room.engine.discardSlot(socket.id);
    });

    socket.on('race:fire', (payload) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || !room.engine) return;
      room.engine.firePowerUp(socket.id, Boolean(payload?.backward));
    });

    socket.on('disconnect', () => {
      this.leaveCurrentRoom(socket);
    });
  }

  private getRoomForSocket(socketId: string): Room | undefined {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  private startRace(room: Room): void {
    if (room.engine) {
      room.engine.stop();
      room.engine = null;
    }

    const grid: LobbyPlayer[] = room.players.map((p) => ({ ...p }));
    if (room.fillBots) {
      let botIndex = 0;
      while (grid.length < GAME_CONSTANTS.MAX_RACERS) {
        grid.push({
          id: `bot_${room.code}_${botIndex}`,
          name: BOT_NAMES[botIndex % BOT_NAMES.length],
          carId: BOT_CARS[botIndex % BOT_CARS.length],
          skinId: SKIN_LIST[botIndex % SKIN_LIST.length].id,
          modId: MOD_LIST[botIndex % MOD_LIST.length].id,
          isHost: false,
          isBot: true,
          ready: true,
        });
        botIndex++;
      }
    }

    room.phase = 'countdown';
    this.broadcastRoom(room);

    room.engine = new RaceEngine(
      grid,
      room.trackId,
      room.totalLaps,
      room.botDifficulty,
      room.gameMode,
      (snapshot) => {
        if (snapshot.phase !== room.phase && room.phase !== 'finished') {
          room.phase = snapshot.phase;
        }
        // Use volatile emission for 30Hz snapshots to prevent TCP head-of-line stutter on laggy Wi-Fi
        if (snapshot.events.length > 0) {
          this.io.to(room.code).emit('race:snapshot', snapshot);
        } else {
          this.io.to(room.code).volatile.emit('race:snapshot', snapshot);
        }
      },
      (podium) => {
        room.phase = 'finished';
        this.broadcastRoom(room);
        this.io.to(room.code).emit('race:podium', podium);
      }
    );

    room.engine.start();
  }

  private leaveCurrentRoom(socket: Socket): void {
    const code = this.socketToRoom.get(socket.id);
    if (!code) return;

    this.socketToRoom.delete(socket.id);
    socket.leave(code);

    const room = this.rooms.get(code);
    if (!room) return;

    room.players = room.players.filter((p) => p.id !== socket.id);

    if (room.engine) {
      room.engine.removePlayer(socket.id);
    }

    if (room.players.length === 0) {
      if (room.engine) {
        room.engine.stop();
        room.engine = null;
      }
      this.rooms.delete(code);
      return;
    }

    if (room.hostId === socket.id) {
      room.hostId = room.players[0].id;
      room.players[0].isHost = true;
    }

    this.broadcastRoom(room);
  }
}
