export type CarId = 'apex_gt' | 'vulcan_v8' | 'phantom_rx' | 'hyperion_x';

export type SkinId =
  | 'midnight_sapphire'
  | 'inferno_crimson'
  | 'tokyo_emerald'
  | 'cyber_violet'
  | 'stealth_carbon'
  | 'silver_gt';

export type PowerUpType =
  | 'shunt'
  | 'nitro'
  | 'shield'
  | 'mine'
  | 'barge'
  | 'bolt'
  | 'repair'
  | 'shock';

export type TrackId = 'harbor_expressway' | 'downtown_canyon' | 'bayfront_loop';
export type LightingMood = 'golden_hour' | 'overcast_dusk' | 'clear_noon';
export type GameMode = 'combat' | 'pure_race' | 'destruction';
export type BotDifficulty = 'casual' | 'pro' | 'ruthless';
export type ModId = 'juggernaut' | 'vampire' | 'overcharge' | 'ecm_jammer';

export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';
export type GraphicsQuality = 'auto' | 'high' | 'low';

export interface TrackMeta {
  id: TrackId;
  name: string;
  subtitle: string;
  lengthLabel: string;
  difficulty: string;
}

export const TRACK_LIST: TrackMeta[] = [
  {
    id: 'harbor_expressway',
    name: 'HARBOR EXPRESSWAY',
    subtitle: 'Balanced sweepers, Skyline Overpass & Downtown Tunnel',
    lengthLabel: '2.35 KM',
    difficulty: 'BALANCED',
  },
  {
    id: 'downtown_canyon',
    name: 'DOWNTOWN CANYON',
    subtitle: 'Technical 90° city blocks, tight chicanes & heavy combat',
    lengthLabel: '2.10 KM',
    difficulty: 'TECHNICAL',
  },
  {
    id: 'bayfront_loop',
    name: 'BAYFRONT HIGHWAY',
    subtitle: 'Ultra-fast 340 KM/H coastal bends & dual elevated crests',
    lengthLabel: '2.75 KM',
    difficulty: 'HIGH SPEED',
  },
];

export interface ModMeta {
  id: ModId;
  name: string;
  tagline: string;
  accent: string;
}

export const MOD_LIST: ModMeta[] = [
  {
    id: 'juggernaut',
    name: 'JUGGERNAUT',
    tagline: '+25% ram knockback · -20% collision & wall damage',
    accent: '#d97706',
  },
  {
    id: 'vampire',
    name: 'VAMPIRE',
    tagline: 'Wrecking a rival immediately restores +30 HP armor',
    accent: '#dc2626',
  },
  {
    id: 'overcharge',
    name: 'OVERCHARGE',
    tagline: 'Drift boosts +35% longer · Nitro grants brief ram armor',
    accent: '#0284c7',
  },
  {
    id: 'ecm_jammer',
    name: 'ECM JAMMER',
    tagline: 'Delays enemy Shunt homing · +15% faster shield recharge',
    accent: '#7c3aed',
  },
];

export interface CarStatsDisplay {
  topSpeed: number;
  acceleration: number;
  handling: number;
  armor: number;
}

export interface CarPhysicsParams {
  maxSpeed: number;
  accel: number;
  brakeForce: number;
  turnRate: number;
  driftTurnRate: number;
  grip: number;
  driftGrip: number;
  damageMult: number;
  mass: number;
}

export interface CarSpec {
  id: CarId;
  name: string;
  archetype: string;
  bodyColor: string;
  accentColor: string;
  underglowColor: string;
  stats: CarStatsDisplay;
  physics: CarPhysicsParams;
}

export interface PowerUpMeta {
  type: PowerUpType;
  name: string;
  shortName: string;
  color: string;
  glow: string;
  canFireBackward: boolean;
  forwardDesc: string;
  backwardDesc: string;
}

export const POWERUP_META: Record<PowerUpType, PowerUpMeta> = {
  shunt: {
    type: 'shunt',
    name: 'SHUNT',
    shortName: 'SHNT',
    color: '#e53935',
    glow: '#ff6f60',
    canFireBackward: true,
    forwardDesc: 'Guided kinetic missile locks onto rival ahead',
    backwardDesc: 'Fires rear-tracking missile at pursuers',
  },
  nitro: {
    type: 'nitro',
    name: 'NITRO',
    shortName: 'NTRO',
    color: '#0288d1',
    glow: '#4fc3f7',
    canFireBackward: true,
    forwardDesc: 'Supersonic exhaust turbo burst',
    backwardDesc: 'Air-brake slam for tight hairpins',
  },
  shield: {
    type: 'shield',
    name: 'SHIELD',
    shortName: 'SHLD',
    color: '#3b82f6',
    glow: '#93c5fd',
    canFireBackward: false,
    forwardDesc: '6s active deflection field absorbing attacks',
    backwardDesc: '6s active deflection field absorbing attacks',
  },
  mine: {
    type: 'mine',
    name: 'MINE',
    shortName: 'MINE',
    color: '#ea580c',
    glow: '#fb923c',
    canFireBackward: true,
    forwardDesc: 'Lobs high-explosive ordnance ahead',
    backwardDesc: 'Drops spiked mine behind (intercepts Shunt)',
  },
  barge: {
    type: 'barge',
    name: 'BARGE',
    shortName: 'BARG',
    color: '#9333ea',
    glow: '#c084fc',
    canFireBackward: false,
    forwardDesc: 'Concussive radial shockwave shoves rivals',
    backwardDesc: 'Concussive radial shockwave shoves rivals',
  },
  bolt: {
    type: 'bolt',
    name: 'BOLT',
    shortName: 'BOLT',
    color: '#eab308',
    glow: '#fde047',
    canFireBackward: true,
    forwardDesc: '3 lane-tracking electric arcs (clears Mines)',
    backwardDesc: '3 rear electric arcs (can shoot down Shunts)',
  },
  repair: {
    type: 'repair',
    name: 'REPAIR',
    shortName: 'REPR',
    color: '#16a34a',
    glow: '#4ade80',
    canFireBackward: false,
    forwardDesc: 'Restores +40 HP chassis armor & fixes dents',
    backwardDesc: 'Restores +40 HP chassis armor & fixes dents',
  },
  shock: {
    type: 'shock',
    name: 'SHOCK',
    shortName: 'SHCK',
    color: '#06b6d4',
    glow: '#67e8f9',
    canFireBackward: false,
    forwardDesc: 'Deploys 3 EMP lightning domes ahead of 1st place',
    backwardDesc: 'Deploys 3 EMP lightning domes ahead of 1st place',
  },
};

export interface PlayerInput {
  seq: number;
  throttle: number; // 0..1
  brake: number;    // 0..1
  steer: number;    // +1 left, -1 right
  drift: boolean;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  carId: CarId;
  skinId: SkinId;
  modId: ModId;
  isHost: boolean;
  isBot: boolean;
  ready: boolean;
}

export interface RoomSettings {
  trackId: TrackId;
  lightingMood: LightingMood;
  totalLaps: number;
  botDifficulty: BotDifficulty;
  gameMode: GameMode;
  fillBots: boolean;
  isPublic: boolean;
}

export interface RoomState {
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
}

export interface PublicRoomSummary {
  code: string;
  hostName: string;
  trackId: TrackId;
  phase: RoomPhase;
  humanCount: number;
  maxPlayers: number;
  gameMode: GameMode;
  canHotJoin: boolean;
}

export interface RacerState {
  id: string;
  name: string;
  carId: CarId;
  skinId: SkinId;
  modId: ModId;
  isBot: boolean;

  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  yawRate: number;
  driftAngle: number;
  steerAngle: number;
  speed: number;
  gear: number;
  rpm: number;
  bodyPitch: number;
  bodyRoll: number;
  airborne: boolean;
  drafting: number; // 0..1 slipstream tow intensity
  wrongWay: boolean;

  drifting: boolean;
  driftCharge: number;
  braking: boolean;
  boostTimer: number;
  boostType: 'none' | 'drift' | 'nitro' | 'launch';
  shieldTimer: number;
  invulnTimer: number;
  wreckTimer: number;
  hitFlash: number;
  repairFlash: number;

  hp: number;
  maxHp: number;
  slots: [PowerUpType | null, PowerUpType | null, PowerUpType | null];
  activeSlot: number;

  lap: number;
  nextCheckpoint: number;
  trackS: number;
  totalProgress: number;
  rank: number;
  finished: boolean;
  finishTimeMs: number;
  currentLapStartMs: number;
  bestLapMs: number;
  lastLapMs: number;
  wrecksDealt: number;
  wrecksTaken: number;
  fansEarned: number;
  lastProcessedSeq: number;
}

export interface ProjectileState {
  id: number;
  type: 'shunt' | 'bolt';
  ownerId: string;
  targetId: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  backward: boolean;
}

export interface MineState {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  age: number;
}

export interface ShockDomeState {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  age: number;
  maxAge: number;
}

export type RaceEventType =
  | 'pickup'
  | 'fire'
  | 'hit'
  | 'shield_block'
  | 'skill_block'
  | 'wreck'
  | 'respawn'
  | 'barge'
  | 'mine_explode'
  | 'shock_deploy'
  | 'shock_hit'
  | 'repair'
  | 'nitro'
  | 'drift_boost'
  | 'launch_boost'
  | 'lap'
  | 'finish'
  | 'wall_hit';

export interface RaceEvent {
  type: RaceEventType;
  actorId?: string;
  targetId?: string;
  actorName?: string;
  targetName?: string;
  powerUp?: PowerUpType;
  x: number;
  y: number;
  z: number;
  value?: number;
}

export interface RaceSnapshot {
  serverTime: number;
  raceTimeMs: number;
  phase: RoomPhase;
  countdown: number;
  totalLaps: number;
  trackId: TrackId;
  racers: RacerState[];
  padsActive: boolean[];
  padTypes: PowerUpType[];
  projectiles: ProjectileState[];
  mines: MineState[];
  shockDomes: ShockDomeState[];
  events: RaceEvent[];
}

export interface PodiumEntry {
  id: string;
  name: string;
  carId: CarId;
  modId: ModId;
  isBot: boolean;
  rank: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  wrecksDealt: number;
  wrecksTaken: number;
  fansEarned: number;
  award?: string;
}

// Socket.io typed events
export interface ClientToServerEvents {
  'room:create': (
    payload: { name: string; carId: CarId; skinId?: SkinId; modId?: ModId },
    cb: (res: { ok: boolean; error?: string; room?: RoomState; playerId?: string }) => void
  ) => void;
  'room:join': (
    payload: { code: string; name: string; carId: CarId; skinId?: SkinId; modId?: ModId },
    cb: (res: { ok: boolean; error?: string; room?: RoomState; playerId?: string; hotJoined?: boolean }) => void
  ) => void;
  'room:quickPlay': (
    payload: { name: string; carId: CarId; skinId?: SkinId; modId?: ModId },
    cb: (res: { ok: boolean; error?: string; room?: RoomState; playerId?: string; hotJoined?: boolean }) => void
  ) => void;
  'room:listPublic': (cb: (rooms: PublicRoomSummary[]) => void) => void;
  'room:leave': () => void;
  'room:selectCar': (carId: CarId) => void;
  'room:selectSkin': (skinId: SkinId) => void;
  'room:selectMod': (modId: ModId) => void;
  'room:setFillBots': (fillBots: boolean) => void;
  'room:updateSettings': (settings: Partial<RoomSettings>) => void;
  'room:start': () => void;
  'room:rematch': () => void;
  'room:returnLobby': () => void;
  'race:input': (input: PlayerInput | PlayerInput[]) => void;
  'race:cycleSlot': (dir: 1 | -1 | 0 | 2 | 3) => void;
  'race:discardSlot': () => void;
  'race:fire': (payload: { backward: boolean }) => void;
}

export interface ServerToClientEvents {
  'room:update': (room: RoomState) => void;
  'race:snapshot': (snapshot: RaceSnapshot) => void;
  'race:podium': (entries: PodiumEntry[]) => void;
  'room:error': (msg: string) => void;
}

export const GAME_CONSTANTS = {
  MAX_RACERS: 8,
  TOTAL_LAPS: 3,
  SERVER_TICK_HZ: 30,
  PHYSICS_DT: 1 / 60,
  MAX_HP: 100,
  SHIELD_DURATION: 6.0,
  WRECK_RESPAWN_TIME: 2.0,
  INVULN_DURATION: 2.5,
  REPAIR_AMOUNT: 40,
  NITRO_DURATION: 2.2,
  DRIFT_BOOST_DURATION: 0.9,
  LAUNCH_BOOST_DURATION: 0.85,
  DRIFT_CHARGE_THRESHOLD: 0.45,
  PAD_RESPAWN_TIME: 1.8,
  BARGE_RADIUS: 15.5,
  SHOCK_DOME_RADIUS: 6.2,
  CAR_HALF_WIDTH: 1.04,
  CAR_HALF_LENGTH: 2.34,
  CAR_RADIUS: 2.15,
} as const;
