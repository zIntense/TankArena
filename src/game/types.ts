export const WORLD_COLS = 28;
export const WORLD_ROWS = 18;
export const TILE_SIZE = 52;
export const WORLD_WIDTH = WORLD_COLS * TILE_SIZE; // 1456
export const WORLD_HEIGHT = WORLD_ROWS * TILE_SIZE; // 936
export const TANK_RADIUS = 19;
export const MAX_PLAYERS = 10;

export const POINTS_PER_KILL = 50;
export const POINTS_PER_STAR = 100;
export const POINTS_FOR_WIN = 1500;
export const PROGRESSION_TARGET = 1000;

export type ScreenMode = 'menu' | 'lobby' | 'playing' | 'postmatch';

export type BlockKind = 'solid' | 'destructible' | 'explosive';

export type BiomeId = 'verdant' | 'arid' | 'urban' | 'arctic';

export type MapSizeId = 'mini' | 'original' | 'large';

export interface MapSizeDef {
  id: MapSizeId;
  label: string;
  cols: number;
  rows: number;
  width: number;
  height: number;
}

export const MAP_SIZES: Record<MapSizeId, MapSizeDef> = {
  mini: {
    id: 'mini',
    label: 'Mini',
    cols: 20,
    rows: 14,
    width: 20 * TILE_SIZE,
    height: 14 * TILE_SIZE,
  },
  original: {
    id: 'original',
    label: 'Original',
    cols: 28,
    rows: 18,
    width: 28 * TILE_SIZE,
    height: 18 * TILE_SIZE,
  },
  large: {
    id: 'large',
    label: 'Grande',
    cols: 36,
    rows: 24,
    width: 36 * TILE_SIZE,
    height: 24 * TILE_SIZE,
  },
};

export function getMapDimensions(mapSize: MapSizeId = 'original'): MapSizeDef {
  return MAP_SIZES[mapSize] ?? MAP_SIZES.original;
}

export type PowerUpType = 'rapid' | 'heavy' | 'shield' | 'triple' | 'giant';

export type SkinId = 'standard' | 'heavy' | 'viper' | 'twin' | 'stealth' | 'juggernaut';

export type ColorId =
  | 'olive'
  | 'sand'
  | 'slate'
  | 'crimson'
  | 'cobalt'
  | 'hazard'
  | 'obsidian'
  | 'emerald'
  | 'copper'
  | 'frost';

export type TrailId = 'none' | 'smoke' | 'embers' | 'dust' | 'amber' | 'electric' | 'frost' | 'gold';

export type KillEffectId =
  | 'standard'
  | 'gold_confetti'
  | 'electric_arc'
  | 'crimson_nova'
  | 'emerald_smoke'
  | 'amber_burst';

export type EmoteId = 'gg' | 'boom' | 'laugh' | 'skull' | 'fire' | 'salute';

export interface Loadout {
  skin: SkinId;
  color: ColorId;
  trail: TrailId;
  killEffect: KillEffectId;
}

export interface PlayerProfile {
  name: string;
  totalPoints: number;
  tier: number;
  coins: number;
  wins: number;
  matches: number;
  kills: number;
  stars: number;
  unlockedSkins: SkinId[];
  unlockedColors: ColorId[];
  unlockedTrails: TrailId[];
  unlockedKillEffects: KillEffectId[];
  loadout: Loadout;
  lowResources: boolean;
  soundEnabled: boolean;
}

export interface MatchSettings {
  maxHealth: number; // 1 to 10
  biome: BiomeId;
  mapSize: MapSizeId;
  density: 'low' | 'balanced' | 'dense';
  powerUpsEnabled: boolean;
  powerUpInterval: number; // seconds (4 to 14)
  explosivesEnabled: boolean;
  explosiveCount: number; // 0 to 16
  starRespawn: boolean;
  matchDurationSec: number; // 0 = unlimited, or 20..180 (default 30)
  zoneStartSec: number; // 0 = off, or 30..120 (default 45)
  clearArenaOnTimeout: boolean; // shatter all interior blocks if >2 alive on timeout
  friendlyFireNote?: string;
}

export const DEFAULT_SETTINGS: MatchSettings = {
  maxHealth: 4,
  biome: 'verdant',
  mapSize: 'original',
  density: 'balanced',
  powerUpsEnabled: true,
  powerUpInterval: 7,
  explosivesEnabled: true,
  explosiveCount: 8,
  starRespawn: true,
  matchDurationSec: 30,
  zoneStartSec: 45,
  clearArenaOnTimeout: true,
};

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  isBot: boolean;
  loadout: Loadout;
  joinedAt: number;
}

export interface BlockState {
  id: number;
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: BlockKind;
  hp: number;
  maxHp: number;
  hitFlash: number;
  destroyed: boolean;
  fuseTimer: number; // >0 when chain-detonating explosive block
}

export interface TankPowerUps {
  rapid: number; // remaining seconds
  heavy: number;
  speed: number;
  triple: number;
  giant: number;
  shieldHp: number;
  shieldTime: number;
  dashCharges: number;
}

export interface TankState {
  id: string;
  name: string;
  isBot: boolean;
  loadout: Loadout;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bodyAngle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
  recoil: number;
  hitFlash: number;
  dashCooldown: number;
  dashTime: number;
  treadOffset: number;
  powerUps: TankPowerUps;
  kills: number;
  stars: number;
  score: number;
  spawnIndex: number;
}

export interface BulletState {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  heavy: boolean;
  life: number;
  color: string;
}

export interface PowerUpEntity {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
  life: number;
  bobPhase: number;
}

export interface StarState {
  active: boolean;
  x: number;
  y: number;
  respawnTimer: number;
  pulse: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'smoke' | 'spark' | 'debris' | 'ring' | 'trail';
  rotation: number;
  vRot: number;
  drag: number;
}

export interface Decal {
  x: number;
  y: number;
  angle: number;
  kind: 'scorch' | 'rubble' | 'tread';
  size: number;
  alpha: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface KillFeedItem {
  id: number;
  text: string;
  accent: 'kill' | 'star' | 'boom';
  timeLeft: number;
}

export interface PlayerInput {
  dx: number;
  dy: number;
  aimAngle: number;
  fire: boolean;
  dash: boolean;
}

export interface MatchResultEntry {
  id: string;
  name: string;
  isBot: boolean;
  loadout: Loadout;
  kills: number;
  stars: number;
  score: number;
  isWinner: boolean;
  survived: boolean;
  placement: number;
  coinsAwarded: number;
}

export interface MatchSummary {
  winnerId: string | null;
  winnerName: string;
  reason: 'last_standing' | 'draw' | 'host_ended';
  durationSec: number;
  entries: MatchResultEntry[];
  settings: MatchSettings;
}

export interface GameSnapshot {
  tick: number;
  elapsed: number;
  countdown: number; // >0 before combat starts
  tanks: Array<{
    id: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    bodyAngle: number;
    turretAngle: number;
    hp: number;
    maxHp: number;
    alive: number; // 1 | 0 compact
    recoil: number;
    dashTime: number;
    rapid: number;
    heavy: number;
    speed: number;
    triple: number;
    giant: number;
    shieldHp: number;
    shieldTime: number;
    dashCharges: number;
    kills: number;
    stars: number;
    score: number;
  }>;
  bullets: Array<{
    id: number;
    ownerId: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    heavy: number;
    c: string;
  }>;
  powerUps: Array<{
    id: number;
    t: PowerUpType;
    x: number;
    y: number;
  }>;
  star: {
    active: boolean;
    x: number;
    y: number;
    respawn: number;
  };
  zone?: {
    active: boolean;
    radius: number;
  };
}

export type GameEvent =
  | { type: 'shot'; x: number; y: number; angle: number; heavy: boolean; ownerId: string }
  | { type: 'block_hit'; blockId: number; hp: number; x: number; y: number }
  | { type: 'block_break'; blockId: number; x: number; y: number }
  | { type: 'explode'; blockId: number; x: number; y: number; radius: number }
  | { type: 'tank_hit'; victimId: string; attackerId?: string | null; x: number; y: number; dmg: number; shielded: boolean }
  | { type: 'tank_kill'; victimId: string; victimName: string; killerId: string | null; killerName: string; x: number; y: number; viaBarrel: boolean; killEffect?: KillEffectId; killerStreak?: number }
  | { type: 'pickup'; playerId: string; powerUp: PowerUpType; x: number; y: number }
  | { type: 'star_grab'; playerId: string; playerName: string; x: number; y: number }
  | { type: 'dash'; playerId: string; x: number; y: number; angle: number }
  | { type: 'emote'; playerId: string; emote: EmoteId }
  | { type: 'final_duel'; playerA: string; playerB: string }
  | { type: 'arena_clear' }
  | { type: 'zone_tick'; victimId: string; x: number; y: number }
  | { type: 'winner_reveal'; winnerId: string | null; winnerName: string; duration: number }
  | { type: 'match_end'; summary: MatchSummary };

export type NetHello = {
  name: string;
  loadout: Loadout;
};

export type NetLobby = {
  roomCode: string;
  hostId: string;
  players: LobbyPlayer[];
  settings: MatchSettings;
  mapSeed: number;
  phase: 'lobby' | 'playing';
};

export type NetStartMatch = {
  mapSeed: number;
  settings: MatchSettings;
  players: LobbyPlayer[];
  startedAt: number;
};

export type NetReject = {
  reason: 'room_full' | 'match_in_progress' | 'kicked';
  message: string;
};

export type NetReady = {
  ready: boolean;
  loadout: Loadout;
  name: string;
};

export type NetInput = {
  seq: number;
  dx: number;
  dy: number;
  aim: number;
  fire: number;
  dash: number;
};

export type NetControl = {
  kind: 'return_to_lobby' | 'host_closing';
};
