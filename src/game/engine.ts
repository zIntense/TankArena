import { sound } from './audio';
import { getColor, getKillEffect, getTrail, POWERUP_META } from './cosmetics';
import { findQuadrantOpenPoint, generateMap, getSpawnPoints, mulberry32 } from './mapGen';
import {
  getMapDimensions,
  POINTS_FOR_WIN,
  POINTS_PER_KILL,
  POINTS_PER_STAR,
  TANK_RADIUS,
  WORLD_COLS,
  WORLD_HEIGHT,
  WORLD_ROWS,
  WORLD_WIDTH,
  type BlockState,
  type BulletState,
  type Decal,
  type EmoteId,
  type FloatingText,
  type GameEvent,
  type GameSnapshot,
  type KillFeedItem,
  type LobbyPlayer,
  type MatchResultEntry,
  type MatchSettings,
  type MatchSummary,
  type Particle,
  type PlayerInput,
  type PowerUpEntity,
  type PowerUpType,
  type StarState,
  type TankState,
} from './types';

const BASE_TANK_SPEED = 212;
const DASH_SPEED = 610;
const DASH_DURATION = 0.16;
const BASE_FIRE_COOLDOWN = 0.44;
const BULLET_SPEED = 590;
const HEAVY_BULLET_SPEED = 710;
const BULLET_LIFE = 2.6;
const EXPLOSION_RADIUS = 152;
const GIANT_SCALE = 1.48;
const ROUND_POWERUPS: PowerUpType[] = ['rapid', 'heavy', 'shield', 'triple'];
const WINNER_HOLD_SECONDS = 5.0;
const SLOW_MO_DURATION = 0.72;
export const ZONE_MAX_RADIUS = Math.hypot(WORLD_WIDTH / 2, WORLD_HEIGHT / 2) + 40;
const ZONE_MIN_RADIUS = 85;
const ZONE_SHRINK_SPEED = 30;
const MAX_PARTICLES = 420;
const MAX_DECALS = 260;

export interface EngineCallbacks {
  onSnapshot?: (snap: GameSnapshot) => void;
  onEvent?: (ev: GameEvent) => void;
  onMatchEnd?: (summary: MatchSummary) => void;
  onHudTick?: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const nearestX = clamp(cx, rx, rx + rw);
  const nearestY = clamp(cy, ry, ry + rh);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < r * r;
}

function resolveCircleRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): { x: number; y: number } | null {
  const nearestX = clamp(cx, rx, rx + rw);
  const nearestY = clamp(cy, ry, ry + rh);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= r * r) return null;

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    return { x: cx + (dx / dist) * push, y: cy + (dy / dist) * push };
  }
  // Inside rect center fallback: push out along shortest axis
  const left = cx - rx;
  const right = rx + rw - cx;
  const top = cy - ry;
  const bottom = ry + rh - cy;
  const min = Math.min(left, right, top, bottom);
  if (min === left) return { x: rx - r, y: cy };
  if (min === right) return { x: rx + rw + r, y: cy };
  if (min === top) return { x: cx, y: ry - r };
  return { x: cx, y: ry + rh + r };
}

export class GameEngine {
  public isHost = true;
  public selfId = '';
  public lowResources = false;
  public ambientDemo = false;

  public worldCols = WORLD_COLS;
  public worldRows = WORLD_ROWS;
  public worldWidth = WORLD_WIDTH;
  public worldHeight = WORLD_HEIGHT;
  public zoneMaxRadius = ZONE_MAX_RADIUS;

  public settings: MatchSettings;
  public mapSeed = 1;
  public blocks: BlockState[] = [];
  public tanks: TankState[] = [];
  public bullets: BulletState[] = [];
  public powerUps: PowerUpEntity[] = [];
  public star: StarState = {
    active: true,
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2,
    respawnTimer: 0,
    pulse: 0,
  };

  public particles: Particle[] = [];
  public decals: Decal[] = [];
  public floatingTexts: FloatingText[] = [];
  public killFeed: KillFeedItem[] = [];
  public activeEmotes = new Map<string, { emote: EmoteId; timeLeft: number; maxTime: number }>();

  public elapsed = 0;
  public countdown = 3.0;
  public matchEnded = false;
  public winnerPhase = false;
  public winnerTimer = 0;
  public winnerId: string | null = null;
  public winnerName = '';
  public slowMoTimer = 0;
  public timeScale = 1;
  public finalDuelTriggered = false;
  public finalDuelBannerTimer = 0;
  public finalDuelNames: [string, string] = ['', ''];
  public arenaCleared = false;
  public arenaClearBannerTimer = 0;
  public zoneActive = false;
  public zoneRadius = ZONE_MAX_RADIUS;
  public nemesisId: string | null = null;
  public nemesisBannerTimer = 0;
  public nemesisBannerName = '';
  public revengeBannerTimer = 0;
  public cameraShake = 0;
  public hitstopTimer = 0;
  public hitMarkerTimer = 0;
  public hitMarkerLethal = false;
  public spectateId: string | null = null;

  private lastCountdownInt = 4;
  private pendingMatchSummary: MatchSummary | null = null;
  private winnerConfettiAccum = 0;
  private winnerSoundPlayed = false;
  private zoneShrinkSpeed = ZONE_SHRINK_SPEED;
  private zoneDamageAccum = new Map<string, number>();
  private lowHpSmokeAccum = 0;
  private lowHpSoundTimer = 0.2;
  private hadThreePlusTanks = false;
  private timeoutTriggered = false;
  private tick = 0;
  private snapshotAccum = 0;
  private hudAccum = 0;
  private nextBulletId = 1;
  private nextPowerUpId = 1;
  private nextFeedId = 1;
  private powerUpTimer = 3.5;
  private rng = mulberry32(42);
  private remoteInputs = new Map<string, PlayerInput>();
  private eliminationOrder: string[] = [];
  private botMemory = new Map<
    string,
    {
      strafeDir: number;
      strafeTimer: number;
      wanderAngle: number;
      wanderTimer: number;
      fireDelay: number;
      burstLeft: number;
      targetId: string | null;
      reactionTimer: number;
      aimError: number;
      aimErrorTimer: number;
      lastSeenX: number | null;
      lastSeenY: number | null;
      lastSeenTimer: number;
    }
  >();
  private trailAccum = new Map<string, number>();
  private treadAccum = new Map<string, number>();

  // Client-side interpolation & dead-reckoning targets
  private interpTargets = new Map<
    string,
    { x: number; y: number; vx: number; vy: number; bodyAngle: number; turretAngle: number; updatedAt: number }
  >();
  // Short-lived local predicted bullets (negative IDs) for zero-delay shooting on clients
  private localPredictedBullets: Array<BulletState & { age: number }> = [];
  private nextPredictedBulletId = -1;

  private callbacks: EngineCallbacks;

  constructor(settings: MatchSettings, callbacks: EngineCallbacks = {}) {
    this.settings = settings;
    this.callbacks = callbacks;
  }

  public initMatch(opts: {
    mapSeed: number;
    settings: MatchSettings;
    players: LobbyPlayer[];
    isHost: boolean;
    selfId: string;
    ambientDemo?: boolean;
  }): void {
    this.isHost = opts.isHost;
    this.selfId = opts.selfId;
    this.mapSeed = opts.mapSeed;
    this.settings = { ...opts.settings, mapSize: opts.settings.mapSize ?? 'original' };
    const dims = getMapDimensions(this.settings.mapSize);
    this.worldCols = dims.cols;
    this.worldRows = dims.rows;
    this.worldWidth = dims.width;
    this.worldHeight = dims.height;
    this.zoneMaxRadius = Math.hypot(dims.width / 2, dims.height / 2) + 40;
    this.ambientDemo = Boolean(opts.ambientDemo);
    this.rng = mulberry32(opts.mapSeed ^ 0x9e3779b9);

    this.blocks = generateMap(opts.mapSeed, this.settings);
    this.bullets = [];
    this.powerUps = [];
    this.particles = [];
    this.decals = [];
    this.floatingTexts = [];
    this.killFeed = [];
    this.activeEmotes.clear();
    this.hitMarkerTimer = 0;
    this.hitMarkerLethal = false;
    this.remoteInputs.clear();
    this.botMemory.clear();
    this.trailAccum.clear();
    this.treadAccum.clear();
    this.interpTargets.clear();
    this.localPredictedBullets = [];
    this.nextPredictedBulletId = -1;
    this.eliminationOrder = [];

    this.elapsed = 0;
    this.countdown = this.ambientDemo ? 0 : 2.6;
    this.lastCountdownInt = 4;
    this.matchEnded = false;
    this.winnerPhase = false;
    this.winnerTimer = 0;
    this.winnerId = null;
    this.winnerName = '';
    this.pendingMatchSummary = null;
    this.winnerConfettiAccum = 0;
    this.winnerSoundPlayed = false;
    this.slowMoTimer = 0;
    this.timeScale = 1;
    this.finalDuelTriggered = false;
    this.finalDuelBannerTimer = 0;
    this.finalDuelNames = ['', ''];
    this.arenaCleared = false;
    this.arenaClearBannerTimer = 0;
    this.zoneActive = false;
    this.zoneRadius = this.zoneMaxRadius;
    this.zoneShrinkSpeed = ZONE_SHRINK_SPEED;
    this.zoneDamageAccum.clear();
    this.lowHpSmokeAccum = 0;
    this.lowHpSoundTimer = 0.2;
    this.nemesisBannerTimer = 0;
    this.nemesisBannerName = '';
    this.revengeBannerTimer = 0;
    this.hadThreePlusTanks = opts.players.length >= 3;
    this.timeoutTriggered = false;
    this.tick = 0;
    this.snapshotAccum = 0;
    this.hudAccum = 0;
    this.powerUpTimer = 3.2;
    this.cameraShake = 0;
    this.hitstopTimer = 0;
    this.spectateId = null;

    this.star = {
      active: true,
      x: this.worldWidth / 2,
      y: this.worldHeight / 2,
      respawnTimer: 0,
      pulse: 0,
    };

    const spawns = getSpawnPoints(this.settings.mapSize);
    this.tanks = opts.players.map((p, i) => {
      const sp = spawns[i % spawns.length];
      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        loadout: { ...p.loadout },
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        bodyAngle: sp.angle,
        turretAngle: sp.angle,
        hp: opts.settings.maxHealth,
        maxHp: opts.settings.maxHealth,
        alive: true,
        fireCooldown: 0.2,
        recoil: 0,
        hitFlash: 0,
        dashCooldown: 0,
        dashTime: 0,
        treadOffset: 0,
        powerUps: {
          rapid: 0,
          heavy: 0,
          speed: 0,
          triple: 0,
          giant: 0,
          shieldHp: 0,
          shieldTime: 0,
          dashCharges: 0,
        },
        kills: 0,
        stars: 0,
        score: 0,
        spawnIndex: i,
      };
    });

    // Spawn 4 distinct balanced power-ups (1 per quadrant) + 1 giant power-down per round
    if (this.isHost && this.settings.powerUpsEnabled) {
      this.spawnRoundPowerUps();
    }
  }

  public setRemoteInput(playerId: string, input: PlayerInput): void {
    this.remoteInputs.set(playerId, input);
  }

  public removePlayer(playerId: string): void {
    const tank = this.tanks.find((t) => t.id === playerId);
    if (!tank) return;
    if (tank.alive) {
      tank.alive = false;
      this.eliminationOrder.push(tank.id);
      this.pushFeed(`${tank.name} disconnected`, 'kill');
    }
    this.remoteInputs.delete(playerId);
    this.botMemory.delete(playerId);
    if (this.isHost && !this.matchEnded && !this.winnerPhase && !this.ambientDemo) {
      this.checkWinCondition();
    }
  }

  public isTankLowHp(tank: TankState): boolean {
    return tank.alive && tank.maxHp >= 2 && (tank.hp === 1 || tank.hp / tank.maxHp <= 0.34);
  }

  public triggerNemesisBanner(killerId: string, killerName: string): void {
    this.nemesisId = killerId;
    this.nemesisBannerName = killerName;
    this.nemesisBannerTimer = 3.2;
    sound.playNemesisAlert();
    this.pushFeed(`⚠ ${killerName} es tu NÉMESIS (3 bajas seguidas)`, 'boom');
  }

  public triggerRevenge(victimName: string, x: number, y: number): void {
    this.revengeBannerTimer = 2.4;
    sound.playRevenge();
    this.spawnFloatingText(x, y - 58, '¡VENGANZA!', '#3fb67a', 26);
    this.pushFeed(`¡VENGANZA! Eliminaste a tu némesis ${victimName}`, 'star');
  }

  public step(rawDt: number, localInput: PlayerInput): void {
    const realDt = Math.min(rawDt, 0.05);

    // Final-kill slow motion runs in real time while ramping simulation speed back to 1.0
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - realDt);
      const t = 1 - this.slowMoTimer / SLOW_MO_DURATION;
      this.timeScale = 0.24 + 0.76 * (t * t);
    } else {
      this.timeScale = 1;
    }

    const dt = realDt * this.timeScale;

    this.star.pulse += dt * 3.4;
    this.cameraShake = Math.max(0, this.cameraShake - realDt * 28);

    // Real-time banner timers
    if (this.finalDuelBannerTimer > 0) {
      this.finalDuelBannerTimer = Math.max(0, this.finalDuelBannerTimer - realDt);
    }
    if (this.arenaClearBannerTimer > 0) {
      this.arenaClearBannerTimer = Math.max(0, this.arenaClearBannerTimer - realDt);
    }
    if (this.nemesisBannerTimer > 0) {
      this.nemesisBannerTimer = Math.max(0, this.nemesisBannerTimer - realDt);
    }
    if (this.revengeBannerTimer > 0) {
      this.revengeBannerTimer = Math.max(0, this.revengeBannerTimer - realDt);
    }

    // Update subtle FX timers
    for (const b of this.blocks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 5);
    }
    for (const t of this.tanks) {
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt * 6);
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 34);
    }
    for (const p of this.powerUps) {
      p.bobPhase += dt * 3.5;
    }

    // Low-HP smoke & gentle rhythmic warning pulse for local player
    if (!this.ambientDemo && !this.winnerPhase) {
      if (!this.lowResources) {
        this.lowHpSmokeAccum += realDt;
        if (this.lowHpSmokeAccum >= 0.11) {
          this.lowHpSmokeAccum = 0;
          for (const t of this.tanks) {
            if (!this.isTankLowHp(t)) continue;
            this.pushParticle({
              x: t.x + (Math.random() - 0.5) * 14,
              y: t.y + (Math.random() - 0.5) * 14,
              vx: (Math.random() - 0.5) * 24,
              vy: -18 - Math.random() * 20,
              size: 5 + Math.random() * 5,
              color: Math.random() < 0.25 ? '#f97316' : '#27272a',
              alpha: 0.72,
              life: 0.5 + Math.random() * 0.25,
              maxLife: 0.75,
              kind: 'smoke',
              rotation: 0,
              vRot: 0,
              drag: 0.94,
            });
          }
        }
      }
      const me = this.tanks.find((t) => t.id === this.selfId);
      if (me && this.isTankLowHp(me) && this.countdown <= 0) {
        this.lowHpSoundTimer -= realDt;
        if (this.lowHpSoundTimer <= 0) {
          this.lowHpSoundTimer = 1.35;
          sound.playLowHpPulse();
        }
      } else {
        this.lowHpSoundTimer = 0.25;
      }
    }

    this.updateParticlesAndText(dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= realDt;
      return;
    }

    if (this.isHost) {
      this.stepHost(dt, realDt, localInput);
    } else {
      this.stepClient(dt, realDt, localInput);
    }

    this.hudAccum += realDt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.callbacks.onHudTick?.();
    }
  }

  private stepHost(dt: number, realDt: number, localInput: PlayerInput): void {
    if (this.matchEnded) return;

    if (this.countdown > 0) {
      this.countdown = Math.max(0, this.countdown - realDt);
      const ceil = Math.ceil(this.countdown);
      if (ceil !== this.lastCountdownInt && ceil > 0 && ceil <= 3) {
        this.lastCountdownInt = ceil;
        if (!this.ambientDemo) sound.playCountdown(false);
      } else if (this.countdown === 0 && this.lastCountdownInt !== 0) {
        this.lastCountdownInt = 0;
        if (!this.ambientDemo) sound.playCountdown(true);
      }
      // Allow turret aiming during countdown
      for (const tank of this.tanks) {
        if (!tank.alive) continue;
        const inp = tank.id === this.selfId ? localInput : this.remoteInputs.get(tank.id);
        if (inp) tank.turretAngle = inp.aimAngle;
      }
      this.broadcastSnapshot(realDt);
      return;
    }

    this.elapsed += dt;

    // During the 5-second winner showcase, let the winner cruise & celebrate before ending
    if (this.winnerPhase) {
      this.winnerTimer = Math.max(0, this.winnerTimer - realDt);
      this.spawnWinnerConfetti(dt, false);
      if (this.winnerTimer <= 0 && this.pendingMatchSummary) {
        const summary = this.pendingMatchSummary;
        this.pendingMatchSummary = null;
        this.winnerPhase = false;
        this.matchEnded = true;
        this.emitEvent({ type: 'match_end', summary });
        return;
      }
    }

    // Configurable match time limit & arena clear showdown
    if (!this.ambientDemo && !this.winnerPhase) {
      if (
        this.settings.matchDurationSec > 0 &&
        !this.timeoutTriggered &&
        this.elapsed >= this.settings.matchDurationSec
      ) {
        this.timeoutTriggered = true;
        const aliveNow = this.tanks.filter((t) => t.alive);
        if (aliveNow.length > 2 && this.settings.clearArenaOnTimeout && !this.arenaCleared) {
          this.clearInteriorArena();
        }
        // Trigger closing zone immediately so the showdown resolves quickly
        this.zoneActive = true;
        this.zoneShrinkSpeed = 48;
      }

      // Configurable closing zone start timer (e.g., 45s-60s+)
      if (
        !this.zoneActive &&
        this.settings.zoneStartSec > 0 &&
        this.elapsed >= this.settings.zoneStartSec
      ) {
        this.zoneActive = true;
        this.zoneShrinkSpeed = ZONE_SHRINK_SPEED;
        this.pushFeed('¡La zona segura se está cerrando!', 'boom');
      }

      // Shrink zone & tick damage on tanks outside
      if (this.zoneActive) {
        this.zoneRadius = Math.max(ZONE_MIN_RADIUS, this.zoneRadius - this.zoneShrinkSpeed * dt);
        const cx = this.worldWidth / 2;
        const cy = this.worldHeight / 2;
        for (const tank of this.tanks) {
          if (!tank.alive) continue;
          const d = Math.hypot(tank.x - cx, tank.y - cy);
          if (d > this.zoneRadius) {
            const acc = (this.zoneDamageAccum.get(tank.id) ?? 0) + dt;
            if (acc >= 1.1) {
              this.zoneDamageAccum.set(tank.id, 0);
              this.emitEvent({ type: 'zone_tick', victimId: tank.id, x: tank.x, y: tank.y });
              this.damageTank(tank, 1, null, false);
            } else {
              this.zoneDamageAccum.set(tank.id, acc);
            }
          } else {
            this.zoneDamageAccum.set(tank.id, 0);
          }
        }
      }
    }

    // Chain-detonating explosive barrels
    for (const b of this.blocks) {
      if (!b.destroyed && b.kind === 'explosive' && b.fuseTimer > 0) {
        b.fuseTimer -= dt;
        if (b.fuseTimer <= 0) {
          this.detonateBlock(b, null);
        }
      }
    }

    // Power-ups are placed once per round across the 4 quadrants so they never cluster
    void this.powerUpTimer;

    // Star respawn timer
    if (!this.star.active && this.settings.starRespawn) {
      this.star.respawnTimer -= dt;
      if (this.star.respawnTimer <= 0) {
        this.star.active = true;
        this.star.respawnTimer = 0;
        this.spawnFloatingText(this.star.x, this.star.y - 26, 'STAR SPAWNED', '#facc15', 16);
      }
    }

    // Update tanks
    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      const inp = tank.isBot
        ? this.computeBotInput(tank, dt)
        : tank.id === this.selfId
          ? localInput
          : (this.remoteInputs.get(tank.id) ?? {
              dx: 0,
              dy: 0,
              aimAngle: tank.turretAngle,
              fire: false,
              dash: false,
            });
      this.updateTankHost(tank, inp, dt);
    }

    // Tank-vs-tank separation
    for (let i = 0; i < this.tanks.length; i++) {
      const a = this.tanks[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.tanks.length; j++) {
        const b = this.tanks[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = this.getTankRadius(a) + this.getTankRadius(b) + 1;
        if (dist > 0.001 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          this.resolveTankWorldCollision(a);
          this.resolveTankWorldCollision(b);
        }
      }
    }

    // Update bullets
    this.updateBulletsHost(dt);

    // Ambient menu demo keeps looping endlessly if <= 1 bot survives
    if (this.ambientDemo) {
      const aliveCount = this.tanks.filter((t) => t.alive).length;
      if (aliveCount <= 1) {
        const spawns = getSpawnPoints(this.settings.mapSize);
        this.tanks.forEach((t, i) => {
          const sp = spawns[i % spawns.length];
          t.x = sp.x;
          t.y = sp.y;
          t.hp = t.maxHp;
          t.alive = true;
          t.powerUps = {
            rapid: 0,
            heavy: 0,
            speed: 0,
            triple: 0,
            giant: 0,
            shieldHp: 0,
            shieldTime: 0,
            dashCharges: 0,
          };
        });
        this.blocks = generateMap(this.mapSeed + Math.floor(Math.random() * 999), this.settings);
        if (this.settings.powerUpsEnabled) {
          this.spawnRoundPowerUps();
        }
      }
      return;
    }

    // Check final duel & match victory condition
    if (!this.finalDuelTriggered && !this.winnerPhase && this.hadThreePlusTanks) {
      const alive = this.tanks.filter((t) => t.alive);
      if (alive.length === 2) {
        this.finalDuelTriggered = true;
        this.emitEvent({ type: 'final_duel', playerA: alive[0].name, playerB: alive[1].name });
      }
    }
    this.checkWinCondition();
    this.broadcastSnapshot(realDt);
  }

  private clearInteriorArena(): void {
    this.arenaCleared = true;
    for (const blk of this.blocks) {
      if (blk.destroyed) continue;
      if (blk.col > 0 && blk.col < this.worldCols - 1 && blk.row > 0 && blk.row < this.worldRows - 1) {
        blk.destroyed = true;
        blk.hp = 0;
        blk.fuseTimer = 0;
      }
    }
    this.emitEvent({ type: 'arena_clear' });
  }

  private stepClient(dt: number, realDt: number, localInput: PlayerInput): void {
    // Smooth interpolation for remote tanks & instant client-side prediction for the local tank
    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      const target = this.interpTargets.get(tank.id);

      if (tank.id === this.selfId) {
        // Immediate local turret responsiveness
        tank.turretAngle = localInput.aimAngle;

        if (this.countdown <= 0) {
          let mx = clamp(localInput.dx, -1, 1);
          let my = clamp(localInput.dy, -1, 1);
          const mag = Math.hypot(mx, my);
          if (mag > 1) {
            mx /= mag;
            my /= mag;
          }
          const isMovingLocally = mag > 0.08;

          if (tank.dashTime <= 0) {
            let speedMult = 1.0;
            if (tank.powerUps.heavy > 0) speedMult *= 0.88;
            if (tank.powerUps.giant > 0) speedMult *= 0.86;
            const speed = BASE_TANK_SPEED * speedMult;
            const prevX = tank.x;
            const prevY = tank.y;
            tank.vx = mx * speed;
            tank.vy = my * speed;
            tank.x += tank.vx * dt;
            tank.y += tank.vy * dt;
            this.resolveTankWorldCollision(tank);

            if (isMovingLocally) {
              const moveAngle = Math.atan2(my, mx);
              tank.bodyAngle = lerpAngle(tank.bodyAngle, moveAngle, Math.min(1, dt * 11));
            }
            const moved = Math.hypot(tank.x - prevX, tank.y - prevY);
            tank.treadOffset += moved * 0.45;
            if (moved > 0.35 && !this.lowResources) {
              this.emitTankTrail(tank, dt);
            }
          }

          // Reconcile smoothly with host authoritative position without fighting active input
          if (target) {
            const errX = target.x - tank.x;
            const errY = target.y - tank.y;
            const dist = Math.hypot(errX, errY);
            if (dist > 190) {
              tank.x = target.x;
              tank.y = target.y;
            } else if (tank.dashTime > 0) {
              tank.x += errX * Math.min(1, dt * 18);
              tank.y += errY * Math.min(1, dt * 18);
              tank.bodyAngle = lerpAngle(tank.bodyAngle, target.bodyAngle, Math.min(1, dt * 16));
            } else if (isMovingLocally) {
              // While holding W/A/S/D, ignore normal latency offset (<95px) so the tank never rubberbands backward
              if (dist > 95) {
                tank.x += errX * Math.min(1, dt * 5);
                tank.y += errY * Math.min(1, dt * 5);
              }
            } else if (dist > 1.5) {
              // When stopped, glide cleanly onto the exact host position
              tank.x += errX * Math.min(1, dt * 10);
              tank.y += errY * Math.min(1, dt * 10);
              tank.bodyAngle = lerpAngle(tank.bodyAngle, target.bodyAngle, Math.min(1, dt * 12));
            }
          }
        } else if (target) {
          tank.x = target.x;
          tank.y = target.y;
          tank.bodyAngle = lerpAngle(tank.bodyAngle, target.bodyAngle, Math.min(1, dt * 16));
        }

        // Instant local shot feedback (recoil, camera shake, sound, muzzle flash, predicted bullet)
        if (tank.fireCooldown > 0) tank.fireCooldown = Math.max(0, tank.fireCooldown - dt);
        if (!this.winnerPhase && this.countdown <= 0 && localInput.fire && tank.fireCooldown <= 0) {
          const pu = tank.powerUps;
          const heavy = pu.heavy > 0;
          const rapid = pu.rapid > 0;
          const triple = pu.triple > 0;
          let cdMult = 1.0;
          if (rapid) cdMult *= 0.65;
          if (triple) cdMult *= 1.45;
          if (heavy) cdMult *= 1.3;
          tank.fireCooldown = BASE_FIRE_COOLDOWN * cdMult;
          tank.recoil = heavy ? 8.5 : triple ? 7 : 5.5;
          this.cameraShake = Math.max(this.cameraShake, heavy ? 4.2 : 2.2);
          if (!this.ambientDemo) sound.playShot(heavy);

          const tankRadius = this.getTankRadius(tank);
          const baseAngles = triple
            ? [tank.turretAngle - 0.19, tank.turretAngle, tank.turretAngle + 0.19]
            : [tank.turretAngle];
          const col = getColor(tank.loadout.color);
          for (const ang of baseAngles) {
            const speed = heavy ? HEAVY_BULLET_SPEED * 0.96 : rapid ? BULLET_SPEED * 0.95 : BULLET_SPEED;
            const muzzleX = tank.x + Math.cos(ang) * (tankRadius + 11);
            const muzzleY = tank.y + Math.sin(ang) * (tankRadius + 11);
            const predBullet: BulletState & { age: number } = {
              id: this.nextPredictedBulletId--,
              ownerId: tank.id,
              x: muzzleX,
              y: muzzleY,
              vx: Math.cos(ang) * speed,
              vy: Math.sin(ang) * speed,
              radius: heavy ? 7 : 4.8,
              damage: heavy ? 2 : 1,
              heavy,
              life: 0.34,
              color: heavy ? '#f97316' : triple ? '#c084fc' : rapid ? '#f59e0b' : col.accent,
              age: 0,
            };
            this.localPredictedBullets.push(predBullet);
            this.bullets.push(predBullet);
          }

          if (!this.lowResources) {
            const fxX = tank.x + Math.cos(tank.turretAngle) * (tankRadius + 11);
            const fxY = tank.y + Math.sin(tank.turretAngle) * (tankRadius + 11);
            this.spawnMuzzleFlash(fxX, fxY, tank.turretAngle, heavy);
          }
        }
      } else if (target) {
        // Velocity dead-reckoning keeps rival tanks gliding smoothly at 60fps between network snapshots
        const ageSec = Math.min(0.22, Math.max(0, (performance.now() - target.updatedAt) / 1000));
        const predX = clamp(target.x + target.vx * ageSec, TANK_RADIUS, this.worldWidth - TANK_RADIUS);
        const predY = clamp(target.y + target.vy * ageSec, TANK_RADIUS, this.worldHeight - TANK_RADIUS);
        const dist = Math.hypot(predX - tank.x, predY - tank.y);
        if (dist > 170) {
          tank.x = predX;
          tank.y = predY;
        } else {
          const prevX = tank.x;
          const prevY = tank.y;
          const blend = Math.min(1, dt * 18);
          tank.x += (predX - tank.x) * blend;
          tank.y += (predY - tank.y) * blend;
          const moved = Math.hypot(tank.x - prevX, tank.y - prevY);
          tank.treadOffset += moved * 0.45;
          if (moved > 0.35 && !this.lowResources) {
            this.emitTankTrail(tank, dt);
          }
        }
        tank.bodyAngle = lerpAngle(tank.bodyAngle, target.bodyAngle, Math.min(1, dt * 16));
        tank.turretAngle = lerpAngle(tank.turretAngle, target.turretAngle, Math.min(1, dt * 24));
      }

      if (tank.dashTime > 0) tank.dashTime = Math.max(0, tank.dashTime - dt);
    }

    // Extrapolate real bullets and expire/clip local predicted bullets smoothly
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.id < 0) {
        const pb = b as BulletState & { age: number };
        pb.age += realDt;
        const outOfBounds =
          pb.x < 0 || pb.x > this.worldWidth || pb.y < 0 || pb.y > this.worldHeight;
        const hitWall = outOfBounds || this.bulletHitsActiveBlock(pb.x, pb.y, pb.radius);
        if (pb.age > 0.34 || hitWall) {
          this.bullets.splice(i, 1);
          const pIdx = this.localPredictedBullets.indexOf(pb);
          if (pIdx !== -1) this.localPredictedBullets.splice(pIdx, 1);
        }
      }
    }
    if (!this.star.active && this.star.respawnTimer > 0) {
      this.star.respawnTimer = Math.max(0, this.star.respawnTimer - dt);
    }
    if (this.winnerPhase) {
      this.winnerTimer = Math.max(0, this.winnerTimer - realDt);
      this.spawnWinnerConfetti(dt, false);
    }
  }

  private updateTankHost(tank: TankState, inp: PlayerInput, dt: number): void {
    // Decrement power-up timers
    const pu = tank.powerUps;
    if (pu.rapid > 0) pu.rapid = Math.max(0, pu.rapid - dt);
    if (pu.heavy > 0) pu.heavy = Math.max(0, pu.heavy - dt);
    if (pu.speed > 0) pu.speed = Math.max(0, pu.speed - dt);
    if (pu.triple > 0) pu.triple = Math.max(0, pu.triple - dt);
    if (pu.giant > 0) pu.giant = Math.max(0, pu.giant - dt);
    if (pu.shieldTime > 0) {
      pu.shieldTime = Math.max(0, pu.shieldTime - dt);
      if (pu.shieldTime === 0) pu.shieldHp = 0;
    }
    if (tank.fireCooldown > 0) tank.fireCooldown = Math.max(0, tank.fireCooldown - dt);
    if (tank.dashCooldown > 0) tank.dashCooldown = Math.max(0, tank.dashCooldown - dt);

    // Aim turret
    tank.turretAngle = inp.aimAngle;

    // Movement vector
    let mx = clamp(inp.dx, -1, 1);
    let my = clamp(inp.dy, -1, 1);
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    // Tactical dash trigger
    if (inp.dash && pu.dashCharges > 0 && tank.dashCooldown <= 0 && tank.dashTime <= 0) {
      pu.dashCharges -= 1;
      tank.dashTime = DASH_DURATION;
      tank.dashCooldown = 0.7;
      const dashAngle = mag > 0.15 ? Math.atan2(my, mx) : tank.turretAngle;
      tank.vx = Math.cos(dashAngle) * DASH_SPEED;
      tank.vy = Math.sin(dashAngle) * DASH_SPEED;
      tank.bodyAngle = dashAngle;
      this.emitEvent({ type: 'dash', playerId: tank.id, x: tank.x, y: tank.y, angle: dashAngle });
    }

    if (tank.dashTime > 0) {
      tank.dashTime = Math.max(0, tank.dashTime - dt);
    } else {
      let speedMult = 1.0;
      if (pu.heavy > 0) speedMult *= 0.88; // Heavy shell trade-off
      if (pu.giant > 0) speedMult *= 0.86; // Giant debuff trade-off
      const targetSpeed = BASE_TANK_SPEED * speedMult;
      tank.vx = mx * targetSpeed;
      tank.vy = my * targetSpeed;
      if (mag > 0.12) {
        const moveAngle = Math.atan2(my, mx);
        tank.bodyAngle = lerpAngle(tank.bodyAngle, moveAngle, Math.min(1, dt * 11));
      }
    }

    const prevX = tank.x;
    const prevY = tank.y;
    tank.x += tank.vx * dt;
    tank.y += tank.vy * dt;
    this.resolveTankWorldCollision(tank);

    const moved = Math.hypot(tank.x - prevX, tank.y - prevY);
    tank.treadOffset += moved * 0.45;
    if (moved > 0.35 && !this.lowResources) {
      this.emitTankTrail(tank, dt);
    }

    // Collect power-ups (respects current radius)
    const tankRadius = this.getTankRadius(tank);
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const p = this.powerUps[i];
      if (Math.hypot(p.x - tank.x, p.y - tank.y) < tankRadius + 20) {
        this.applyPowerUp(tank, p.type);
        this.powerUps.splice(i, 1);
        this.emitEvent({
          type: 'pickup',
          playerId: tank.id,
          powerUp: p.type,
          x: p.x,
          y: p.y,
        });
      }
    }

    // Collect central Star (+100 pts)
    if (this.star.active && Math.hypot(this.star.x - tank.x, this.star.y - tank.y) < tankRadius + 24) {
      this.star.active = false;
      this.star.respawnTimer = 18;
      tank.stars += 1;
      tank.score += POINTS_PER_STAR;
      this.emitEvent({
        type: 'star_grab',
        playerId: tank.id,
        playerName: tank.name,
        x: this.star.x,
        y: this.star.y,
      });
    }

    // Shooting with balanced power-up trade-offs (disabled during victory lap)
    if (!this.winnerPhase && inp.fire && tank.fireCooldown <= 0) {
      const heavy = pu.heavy > 0;
      const rapid = pu.rapid > 0;
      const triple = pu.triple > 0;

      // Trade-offs:
      // - Triple Shot: 3 bullets, slower fire rate (x1.45)
      // - Heavy Shot: 2x damage, slower fire rate (x1.30) + slower tank speed
      // - Rapid Fire: faster fire rate (x0.65), slight spread & shorter range
      let cdMult = 1.0;
      if (rapid) cdMult *= 0.65;
      if (triple) cdMult *= 1.45;
      if (heavy) cdMult *= 1.3;

      tank.fireCooldown = BASE_FIRE_COOLDOWN * cdMult;
      tank.recoil = heavy ? 8.5 : triple ? 7 : 5.5;

      const baseAngles = triple
        ? [tank.turretAngle - 0.19, tank.turretAngle, tank.turretAngle + 0.19]
        : [tank.turretAngle];

      const col = getColor(tank.loadout.color);
      for (const rawAng of baseAngles) {
        const spread = rapid ? (Math.random() - 0.5) * 0.17 : 0;
        const ang = rawAng + spread;
        const speed = heavy ? HEAVY_BULLET_SPEED * 0.96 : rapid ? BULLET_SPEED * 0.95 : BULLET_SPEED;
        const life = rapid ? 1.65 : BULLET_LIFE;
        const muzzleX = tank.x + Math.cos(ang) * (tankRadius + 11);
        const muzzleY = tank.y + Math.sin(ang) * (tankRadius + 11);
        this.bullets.push({
          id: this.nextBulletId++,
          ownerId: tank.id,
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          radius: heavy ? 7 : 4.8,
          damage: heavy ? 2 : 1,
          heavy,
          life,
          color: heavy ? '#f97316' : triple ? '#c084fc' : rapid ? '#f59e0b' : col.accent,
        });
      }

      this.emitEvent({
        type: 'shot',
        x: tank.x + Math.cos(tank.turretAngle) * (tankRadius + 11),
        y: tank.y + Math.sin(tank.turretAngle) * (tankRadius + 11),
        angle: tank.turretAngle,
        heavy,
        ownerId: tank.id,
      });
    }
  }

  private getTankRadius(tank: TankState): number {
    return TANK_RADIUS * (tank.powerUps.giant > 0 ? GIANT_SCALE : 1);
  }

  private resolveTankWorldCollision(tank: TankState): void {
    const r = this.getTankRadius(tank);
    tank.x = clamp(tank.x, r, this.worldWidth - r);
    tank.y = clamp(tank.y, r, this.worldHeight - r);
    for (const b of this.blocks) {
      if (b.destroyed) continue;
      // Fast coarse reject
      if (
        tank.x + r < b.x ||
        tank.x - r > b.x + b.w ||
        tank.y + r < b.y ||
        tank.y - r > b.y + b.h
      ) {
        continue;
      }
      const res = resolveCircleRect(tank.x, tank.y, r, b.x, b.y, b.w, b.h);
      if (res) {
        tank.x = res.x;
        tank.y = res.y;
      }
    }
  }

  private updateBulletsHost(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }

      // Sub-step high-speed bullets so they never tunnel through thin blocks
      const steps = 2;
      let removed = false;
      for (let s = 0; s < steps && !removed; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;

        if (b.x < 0 || b.x > this.worldWidth || b.y < 0 || b.y > this.worldHeight) {
          removed = true;
          break;
        }

        // Check block collision
        for (const blk of this.blocks) {
          if (blk.destroyed) continue;
          if (!circleIntersectsRect(b.x, b.y, b.radius, blk.x, blk.y, blk.w, blk.h)) {
            continue;
          }
          if (blk.kind === 'solid') {
            this.emitEvent({ type: 'block_hit', blockId: blk.id, hp: blk.hp, x: b.x, y: b.y });
          } else if (blk.kind === 'destructible') {
            blk.hp -= b.damage;
            if (blk.hp <= 0) {
              blk.hp = 0;
              blk.destroyed = true;
              this.emitEvent({
                type: 'block_break',
                blockId: blk.id,
                x: blk.x + blk.w / 2,
                y: blk.y + blk.h / 2,
              });
            } else {
              this.emitEvent({ type: 'block_hit', blockId: blk.id, hp: blk.hp, x: b.x, y: b.y });
            }
          } else if (blk.kind === 'explosive') {
            this.detonateBlock(blk, b.ownerId);
          }
          removed = true;
          break;
        }

        if (removed) break;

        // Check tank collision (enlarged hitbox when affected by Giant power-down)
        for (const tank of this.tanks) {
          if (!tank.alive || tank.id === b.ownerId) continue;
          const dist = Math.hypot(tank.x - b.x, tank.y - b.y);
          if (dist < this.getTankRadius(tank) + b.radius) {
            this.damageTank(tank, b.damage, b.ownerId, false);
            removed = true;
            break;
          }
        }
      }

      if (removed) {
        this.bullets.splice(i, 1);
      }
    }
  }

  private detonateBlock(blk: BlockState, triggerId: string | null): void {
    if (blk.destroyed) return;
    blk.destroyed = true;
    blk.fuseTimer = 0;
    const cx = blk.x + blk.w / 2;
    const cy = blk.y + blk.h / 2;

    this.emitEvent({ type: 'explode', blockId: blk.id, x: cx, y: cy, radius: EXPLOSION_RADIUS });

    // IMPORTANT: Explosive blocks NEVER destroy environment blocks!
    // Chain reaction ONLY with nearby explosive blocks.
    for (const other of this.blocks) {
      if (other.destroyed || other.kind !== 'explosive' || other.id === blk.id) continue;
      const ox = other.x + other.w / 2;
      const oy = other.y + other.h / 2;
      if (Math.hypot(ox - cx, oy - cy) <= EXPLOSION_RADIUS * 0.92 && other.fuseTimer <= 0) {
        other.fuseTimer = 0.14;
      }
    }

    // Damage nearby tanks with falloff (minimum 1 damage, up to 3 at point blank)
    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      const dist = Math.hypot(tank.x - cx, tank.y - cy);
      if (dist <= EXPLOSION_RADIUS) {
        const ratio = 1 - dist / EXPLOSION_RADIUS;
        const dmg = ratio > 0.65 ? 3 : ratio > 0.35 ? 2 : 1;
        this.damageTank(tank, dmg, triggerId, true);
      }
    }
  }

  private damageTank(
    victim: TankState,
    amount: number,
    attackerId: string | null,
    viaBarrel: boolean
  ): void {
    if (!victim.alive || this.winnerPhase) return;

    // Reactive shield absorbs hits first
    if (victim.powerUps.shieldHp > 0 && victim.powerUps.shieldTime > 0) {
      victim.powerUps.shieldHp = Math.max(0, victim.powerUps.shieldHp - 1);
      if (victim.powerUps.shieldHp === 0) victim.powerUps.shieldTime = 0;
      this.emitEvent({
        type: 'tank_hit',
        victimId: victim.id,
        attackerId,
        x: victim.x,
        y: victim.y,
        dmg: 0,
        shielded: true,
      });
      return;
    }

    victim.hp = Math.max(0, victim.hp - amount);
    this.emitEvent({
      type: 'tank_hit',
      victimId: victim.id,
      attackerId,
      x: victim.x,
      y: victim.y,
      dmg: amount,
      shielded: false,
    });

    if (victim.hp <= 0) {
      victim.alive = false;
      this.eliminationOrder.push(victim.id);
      const killer =
        attackerId && attackerId !== victim.id
          ? this.tanks.find((t) => t.id === attackerId) ?? null
          : null;
      if (killer) {
        killer.kills += 1;
        killer.score += POINTS_PER_KILL;
      }
      this.emitEvent({
        type: 'tank_kill',
        victimId: victim.id,
        victimName: victim.name,
        killerId: killer ? killer.id : null,
        killerName: killer ? killer.name : '',
        x: victim.x,
        y: victim.y,
        viaBarrel,
        killEffect: killer?.loadout.killEffect ?? 'standard',
        killerStreak: killer?.kills ?? 1,
      });
    }
  }

  public triggerEmote(playerId: string, emote: EmoteId): void {
    this.emitEvent({ type: 'emote', playerId, emote });
  }

  private applyPowerUp(tank: TankState, type: PowerUpType): void {
    switch (type) {
      case 'rapid':
        tank.powerUps.rapid = 7;
        break;
      case 'heavy':
        tank.powerUps.heavy = 7;
        break;
      case 'shield':
        tank.powerUps.shieldHp = 1; // Fair 1-hit guard
        tank.powerUps.shieldTime = 9;
        break;
      case 'triple':
        tank.powerUps.triple = 7;
        break;
      case 'giant':
        tank.powerUps.giant = 8; // Power-down: oversized hitbox & slightly slower
        this.resolveTankWorldCollision(tank);
        break;
    }
  }

  private spawnRoundPowerUps(): void {
    this.powerUps = [];
    // Shuffle quadrant assignment every round so each power-up moves to a fresh spot
    const quadrants: Array<0 | 1 | 2 | 3> = [0, 1, 2, 3];
    for (let i = quadrants.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [quadrants[i], quadrants[j]] = [quadrants[j], quadrants[i]];
    }

    const placed: Array<{ x: number; y: number }> = [
      { x: this.star.x, y: this.star.y },
    ];

    const minDist = this.settings.mapSize === 'mini' ? 130 : this.settings.mapSize === 'large' ? 230 : 190;
    ROUND_POWERUPS.forEach((type, idx) => {
      const pos = findQuadrantOpenPoint(
        this.blocks,
        this.rng,
        quadrants[idx],
        placed,
        minDist,
        this.settings.mapSize
      );
      placed.push(pos);
      this.powerUps.push({
        id: this.nextPowerUpId++,
        type,
        x: pos.x,
        y: pos.y,
        life: 999,
        bobPhase: this.rng() * Math.PI * 2,
      });
    });

    // Place 1 Giant power-down far from the other 4 items & center
    const debuffPos = findQuadrantOpenPoint(
      this.blocks,
      this.rng,
      'any',
      placed,
      this.settings.mapSize === 'mini' ? 120 : 175,
      this.settings.mapSize
    );
    this.powerUps.push({
      id: this.nextPowerUpId++,
      type: 'giant',
      x: debuffPos.x,
      y: debuffPos.y,
      life: 999,
      bobPhase: this.rng() * Math.PI * 2,
    });
  }

  private checkWinCondition(): void {
    if (this.matchEnded || this.winnerPhase || this.tanks.length <= 1) return;
    const alive = this.tanks.filter((t) => t.alive);
    if (alive.length > 1) return;

    const winner = alive.length === 1 ? alive[0] : null;
    if (winner) {
      winner.score += POINTS_FOR_WIN;
    }

    // Build ranking: winner first, then reverse elimination order
    const ordered: TankState[] = [];
    if (winner) ordered.push(winner);
    for (let i = this.eliminationOrder.length - 1; i >= 0; i--) {
      const t = this.tanks.find((x) => x.id === this.eliminationOrder[i]);
      if (t && !ordered.includes(t)) ordered.push(t);
    }
    for (const t of this.tanks) {
      if (!ordered.includes(t)) ordered.push(t);
    }

    // Winner collects the accumulated coin pot!
    const matchPot = 80 + this.tanks.length * 25 + this.tanks.reduce((s, t) => s + t.kills * 15, 0);

    const entries: MatchResultEntry[] = ordered.map((t, i) => {
      const isWinner = winner?.id === t.id;
      const baseCoins = t.kills * 20 + t.stars * 35;
      const coinsAwarded = isWinner ? matchPot + baseCoins : Math.round(baseCoins * 0.6);
      return {
        id: t.id,
        name: t.name,
        isBot: t.isBot,
        loadout: t.loadout,
        kills: t.kills,
        stars: t.stars,
        score: t.score,
        isWinner,
        survived: t.alive,
        placement: i + 1,
        coinsAwarded,
      };
    });

    const summary: MatchSummary = {
      winnerId: winner?.id ?? null,
      winnerName: winner?.name ?? 'No Survivor',
      reason: winner ? 'last_standing' : 'draw',
      durationSec: Math.round(this.elapsed),
      entries,
      settings: this.settings,
    };

    // Start 5-second winner showcase on the live arena before showing post-match modal
    this.winnerPhase = true;
    this.winnerTimer = WINNER_HOLD_SECONDS;
    this.winnerId = winner?.id ?? null;
    this.winnerName = winner?.name ?? 'No Survivor';
    this.pendingMatchSummary = summary;
    this.winnerConfettiAccum = 0;

    this.emitEvent({
      type: 'winner_reveal',
      winnerId: this.winnerId,
      winnerName: this.winnerName,
      duration: WINNER_HOLD_SECONDS,
    });
  }

  private spawnWinnerConfetti(dt: number, burst: boolean): void {
    if (this.lowResources || !this.winnerId) return;
    const winner = this.tanks.find((t) => t.id === this.winnerId);
    if (!winner) return;

    if (!burst) {
      this.winnerConfettiAccum += dt;
      if (this.winnerConfettiAccum < 0.24) return;
      this.winnerConfettiAccum = 0;
    }

    const count = burst ? 36 : 7;
    const colors = ['#facc15', '#fef08a', '#f59e0b', '#38bdf8', '#f472b6', '#ffffff'];
    if (burst) {
      this.pushParticle({
        x: winner.x,
        y: winner.y,
        vx: 0,
        vy: 0,
        size: 135,
        color: '#facc15',
        alpha: 0.95,
        life: 0.65,
        maxLife: 0.65,
        kind: 'ring',
        rotation: 0,
        vRot: 0,
        drag: 1,
      });
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = burst ? 90 + Math.random() * 240 : 45 + Math.random() * 120;
      this.pushParticle({
        x: winner.x + (Math.random() - 0.5) * 16,
        y: winner.y - 12 + (Math.random() - 0.5) * 16,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (burst ? 40 : 20),
        size: burst ? 5 + Math.random() * 5 : 4 + Math.random() * 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 0.75 + Math.random() * 0.55,
        maxLife: 1.3,
        kind: 'debris',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 16,
        drag: 0.94,
      });
    }
  }

  private emitEvent(ev: GameEvent): void {
    this.applyEventVisuals(ev);
    if (!this.ambientDemo) {
      this.callbacks.onEvent?.(ev);
    }
  }

  // Idempotent visual/audio handler called on BOTH host and clients
  public applyEventVisuals(ev: GameEvent): void {
    switch (ev.type) {
      case 'shot': {
        const isMe = ev.ownerId === this.selfId;
        if (!this.ambientDemo) {
          // On clients, local shot sound already played immediately during prediction
          if ((isMe && this.isHost) || (!isMe && this.isCloseToCamera(ev.x, ev.y, 680))) {
            sound.playShot(ev.heavy);
          }
        }
        if (isMe && this.isHost) {
          this.cameraShake = Math.max(this.cameraShake, ev.heavy ? 4.5 : 2.5);
        }
        // On clients, local muzzle flash already spawned immediately during shot prediction
        if (!this.lowResources && (!isMe || this.isHost)) {
          this.spawnMuzzleFlash(ev.x, ev.y, ev.angle, ev.heavy);
        }
        break;
      }

      case 'block_hit': {
        const blk = this.blocks.find((b) => b.id === ev.blockId);
        if (blk) {
          blk.hp = ev.hp;
          blk.hitFlash = 1;
        }
        if (!this.ambientDemo) sound.playBlockHit();
        if (!this.lowResources) {
          for (let i = 0; i < 6; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 70 + Math.random() * 130;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 3 + Math.random() * 3,
              color: blk?.kind === 'destructible' ? '#b09168' : '#cbd5e1',
              alpha: 1,
              life: 0.22 + Math.random() * 0.18,
              maxLife: 0.4,
              kind: 'debris',
              rotation: Math.random() * Math.PI,
              vRot: (Math.random() - 0.5) * 10,
              drag: 0.9,
            });
          }
        }
        break;
      }

      case 'block_break': {
        const blk = this.blocks.find((b) => b.id === ev.blockId);
        if (blk) {
          blk.hp = 0;
          blk.destroyed = true;
        }
        if (!this.ambientDemo) sound.playBlockBreak();
        if (!this.lowResources) {
          this.pushDecal({
            x: ev.x,
            y: ev.y,
            angle: Math.random() * Math.PI * 2,
            kind: 'rubble',
            size: 28,
            alpha: 0.55,
          });
          for (let i = 0; i < 14; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 60 + Math.random() * 210;
            this.pushParticle({
              x: ev.x + (Math.random() - 0.5) * 20,
              y: ev.y + (Math.random() - 0.5) * 20,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 5 + Math.random() * 6,
              color: i % 3 === 0 ? '#5c4a35' : '#9c805d',
              alpha: 1,
              life: 0.4 + Math.random() * 0.35,
              maxLife: 0.75,
              kind: 'debris',
              rotation: Math.random() * Math.PI * 2,
              vRot: (Math.random() - 0.5) * 12,
              drag: 0.89,
            });
          }
          for (let i = 0; i < 6; i++) {
            this.pushParticle({
              x: ev.x + (Math.random() - 0.5) * 16,
              y: ev.y + (Math.random() - 0.5) * 16,
              vx: (Math.random() - 0.5) * 40,
              vy: (Math.random() - 0.5) * 40,
              size: 16 + Math.random() * 14,
              color: '#b8aa95',
              alpha: 0.45,
              life: 0.55 + Math.random() * 0.35,
              maxLife: 0.9,
              kind: 'smoke',
              rotation: 0,
              vRot: 0,
              drag: 0.93,
            });
          }
        }
        break;
      }

      case 'explode': {
        const blk = this.blocks.find((b) => b.id === ev.blockId);
        if (blk) {
          blk.destroyed = true;
          blk.fuseTimer = 0;
        }
        if (!this.ambientDemo) sound.playExplosion(true);
        if (!this.lowResources) {
          this.cameraShake = Math.max(this.cameraShake, 11);
          this.pushDecal({
            x: ev.x,
            y: ev.y,
            angle: Math.random() * Math.PI * 2,
            kind: 'scorch',
            size: ev.radius * 0.62,
            alpha: 0.65,
          });
          this.pushParticle({
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            size: ev.radius,
            color: '#f97316',
            alpha: 0.9,
            life: 0.32,
            maxLife: 0.32,
            kind: 'ring',
            rotation: 0,
            vRot: 0,
            drag: 1,
          });
          for (let i = 0; i < 24; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 80 + Math.random() * 340;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 5 + Math.random() * 8,
              color: i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#f97316' : '#ef4444',
              alpha: 1,
              life: 0.25 + Math.random() * 0.35,
              maxLife: 0.6,
              kind: 'spark',
              rotation: 0,
              vRot: 0,
              drag: 0.9,
            });
          }
          for (let i = 0; i < 12; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 25 + Math.random() * 90;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 22 + Math.random() * 22,
              color: i % 2 === 0 ? '#3f3f46' : '#57534e',
              alpha: 0.7,
              life: 0.75 + Math.random() * 0.55,
              maxLife: 1.3,
              kind: 'smoke',
              rotation: 0,
              vRot: 0,
              drag: 0.94,
            });
          }
        }
        this.spawnFloatingText(ev.x, ev.y - 18, 'BOOM!', '#fb923c', 18);
        break;
      }

      case 'tank_hit': {
        const tank = this.tanks.find((t) => t.id === ev.victimId);
        if (tank) tank.hitFlash = 1;
        const isMyHit = ev.attackerId === this.selfId && ev.victimId !== this.selfId;
        if (!this.ambientDemo) {
          sound.playTankHit(ev.shielded);
          if (isMyHit) {
            sound.playHitMarker(ev.shielded);
            this.hitMarkerTimer = 0.16;
            this.hitMarkerLethal = false;
          }
        }
        if (ev.victimId === this.selfId && !this.lowResources) {
          this.cameraShake = Math.max(this.cameraShake, ev.shielded ? 3 : 7);
        }
        if (ev.shielded) {
          this.spawnFloatingText(ev.x, ev.y - 26, 'BLOCKED', '#38bdf8', 13);
        } else if (ev.dmg > 1) {
          this.spawnFloatingText(ev.x, ev.y - 28, `-${ev.dmg}`, '#ef4444', 15);
        }
        if (!this.lowResources) {
          for (let i = 0; i < 8; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 80 + Math.random() * 170;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 3.5 + Math.random() * 3,
              color: ev.shielded ? '#7dd3fc' : '#fca5a5',
              alpha: 1,
              life: 0.18 + Math.random() * 0.16,
              maxLife: 0.34,
              kind: 'spark',
              rotation: 0,
              vRot: 0,
              drag: 0.88,
            });
          }
        }
        break;
      }

      case 'tank_kill': {
        const victim = this.tanks.find((t) => t.id === ev.victimId);
        if (victim) {
          victim.alive = false;
          victim.hp = 0;
        }
        const effectId = ev.killEffect ?? 'standard';
        const effectDef = getKillEffect(effectId);

        if (!this.ambientDemo) {
          sound.playExplosion(true);
          if (effectId !== 'standard') {
            sound.playKillEffect(effectId);
          }
          if (ev.killerId === this.selfId) {
            sound.playKillConfirm(ev.killerStreak ?? 1);
            this.hitMarkerTimer = 0.24;
            this.hitMarkerLethal = true;
            const streak = ev.killerStreak ?? 1;
            const label =
              streak >= 3
                ? `RACHA x${streak}! +${POINTS_PER_KILL}`
                : streak === 2
                  ? `DOBLE BAJA! +${POINTS_PER_KILL}`
                  : `+${POINTS_PER_KILL}`;
            this.spawnFloatingText(ev.x, ev.y - 36, label, '#facc15', streak >= 2 ? 23 : 20);
          }
        }
        const msg = ev.killerId
          ? `${ev.killerName} eliminated ${ev.victimName}${ev.viaBarrel ? ' (barrel)' : ''}`
          : `${ev.victimName} destroyed by blast`;
        this.pushFeed(msg, ev.viaBarrel ? 'boom' : 'kill');

        if (!this.lowResources) {
          this.cameraShake = Math.max(this.cameraShake, effectId === 'crimson_nova' ? 15 : 12);
          this.hitstopTimer = this.ambientDemo ? 0 : 0.04;
          this.pushDecal({
            x: ev.x,
            y: ev.y,
            angle: Math.random() * Math.PI * 2,
            kind: 'scorch',
            size: effectId === 'crimson_nova' ? 68 : 56,
            alpha: 0.72,
          });
          // Primary ring tinted by equipped kill effect
          this.pushParticle({
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            size: effectId === 'crimson_nova' ? 130 : effectId === 'amber_burst' ? 120 : 98,
            color: effectDef.primary,
            alpha: 0.92,
            life: 0.38,
            maxLife: 0.38,
            kind: 'ring',
            rotation: 0,
            vRot: 0,
            drag: 1,
          });
          // Secondary inner ring for electric/amber/crimson/confetti flair
          if (effectId !== 'standard') {
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: 0,
              vy: 0,
              size: 64,
              color: effectDef.secondary,
              alpha: 0.88,
              life: 0.28,
              maxLife: 0.28,
              kind: 'ring',
              rotation: 0,
              vRot: 0,
              drag: 1,
            });
          }

          const count = effectId === 'gold_confetti' ? 38 : effectId === 'emerald_smoke' ? 24 : 30;
          for (let i = 0; i < count; i++) {
            const a =
              effectId === 'electric_arc'
                ? (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14
                : Math.random() * Math.PI * 2;
            const spd =
              effectId === 'gold_confetti'
                ? 95 + Math.random() * 230
                : 70 + Math.random() * 290;
            const color =
              i % 3 === 0 ? effectDef.secondary : i % 2 === 0 ? effectDef.primary : effectDef.accent;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size:
                effectId === 'gold_confetti'
                  ? 5 + Math.random() * 5
                  : effectId === 'electric_arc'
                    ? 3 + Math.random() * 4.5
                    : 4 + Math.random() * 7,
              color,
              alpha: 1,
              life:
                effectId === 'gold_confetti'
                  ? 0.65 + Math.random() * 0.5
                  : 0.35 + Math.random() * 0.45,
              maxLife: effectId === 'gold_confetti' ? 1.15 : 0.8,
              kind: effectId === 'gold_confetti' ? 'debris' : i % 3 === 2 ? 'debris' : 'spark',
              rotation: Math.random() * Math.PI,
              vRot: (Math.random() - 0.5) * (effectId === 'gold_confetti' ? 20 : 14),
              drag: effectId === 'gold_confetti' ? 0.94 : 0.91,
            });
          }

          const smokeCount = effectId === 'emerald_smoke' ? 16 : 9;
          for (let i = 0; i < smokeCount; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 15 + Math.random() * 72;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: effectId === 'emerald_smoke' ? 22 + Math.random() * 22 : 18 + Math.random() * 18,
              color: effectId === 'emerald_smoke' ? (i % 2 === 0 ? '#16a34a' : '#22c55e') : '#374151',
              alpha: effectId === 'emerald_smoke' ? 0.68 : 0.58,
              life: effectId === 'emerald_smoke' ? 0.95 + Math.random() * 0.65 : 0.7 + Math.random() * 0.55,
              maxLife: effectId === 'emerald_smoke' ? 1.6 : 1.25,
              kind: 'smoke',
              rotation: 0,
              vRot: 0,
              drag: 0.94,
            });
          }
        }
        break;
      }

      case 'emote': {
        this.activeEmotes.set(ev.playerId, {
          emote: ev.emote,
          timeLeft: 2.3,
          maxTime: 2.3,
        });
        if (!this.ambientDemo) {
          sound.playEmote(ev.emote);
        }
        break;
      }

      case 'pickup': {
        const meta = POWERUP_META[ev.powerUp];
        const isDebuff = Boolean(meta.isDebuff);
        if (!this.ambientDemo && (ev.playerId === this.selfId || this.isHost)) {
          if (isDebuff) sound.playDebuff();
          else sound.playPowerUp();
        }
        if (ev.playerId === this.selfId && !this.lowResources) {
          this.cameraShake = Math.max(this.cameraShake, isDebuff ? 6 : 3.2);
        }
        if (!this.lowResources) {
          this.pushParticle({
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            size: isDebuff ? 68 : 54,
            color: meta.color,
            alpha: 0.9,
            life: 0.34,
            maxLife: 0.34,
            kind: 'ring',
            rotation: 0,
            vRot: 0,
            drag: 1,
          });
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 + Math.random() * 0.25;
            const spd = 75 + Math.random() * 115;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 3.5 + Math.random() * 3,
              color: i % 2 === 0 ? meta.color : '#fef9c3',
              alpha: 1,
              life: 0.32 + Math.random() * 0.2,
              maxLife: 0.52,
              kind: 'spark',
              rotation: 0,
              vRot: 0,
              drag: 0.9,
            });
          }
        }
        const labels: Record<PowerUpType, string> = {
          rapid: 'RAPID FIRE (+RATE / -ACC)',
          heavy: 'HEAVY SHOT (2X / -SPD)',
          shield: 'SHIELD (1 HIT)',
          triple: 'TRIPLE SHOT (3X / -RATE)',
          giant: 'GIGANTE! (HITBOX x1.5)',
        };
        this.spawnFloatingText(ev.x, ev.y - 26, labels[ev.powerUp], meta.color, isDebuff ? 17 : 15);
        break;
      }

      case 'star_grab': {
        this.star.active = false;
        this.star.respawnTimer = 18;
        if (!this.ambientDemo) sound.playStar();
        this.spawnFloatingText(ev.x, ev.y - 28, `+${POINTS_PER_STAR} STAR!`, '#facc15', 22);
        this.pushFeed(`${ev.playerName} captured the Center Star (+100)`, 'star');
        if (!this.lowResources) {
          this.pushParticle({
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: 0,
            size: 110,
            color: '#facc15',
            alpha: 0.95,
            life: 0.45,
            maxLife: 0.45,
            kind: 'ring',
            rotation: 0,
            vRot: 0,
            drag: 1,
          });
          for (let i = 0; i < 20; i++) {
            const a = (i / 20) * Math.PI * 2;
            const spd = 110 + Math.random() * 140;
            this.pushParticle({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 4 + Math.random() * 3,
              color: i % 2 === 0 ? '#fef08a' : '#eab308',
              alpha: 1,
              life: 0.45 + Math.random() * 0.25,
              maxLife: 0.7,
              kind: 'spark',
              rotation: 0,
              vRot: 0,
              drag: 0.92,
            });
          }
        }
        break;
      }

      case 'dash': {
        if (!this.ambientDemo && ev.playerId === this.selfId) sound.playDash();
        if (!this.lowResources) {
          for (let i = 0; i < 10; i++) {
            const spread = (Math.random() - 0.5) * 0.9;
            this.pushParticle({
              x: ev.x - Math.cos(ev.angle) * 14,
              y: ev.y - Math.sin(ev.angle) * 14,
              vx: -Math.cos(ev.angle + spread) * (100 + Math.random() * 120),
              vy: -Math.sin(ev.angle + spread) * (100 + Math.random() * 120),
              size: 5 + Math.random() * 5,
              color: '#facc15',
              alpha: 0.85,
              life: 0.24 + Math.random() * 0.14,
              maxLife: 0.38,
              kind: 'trail',
              rotation: 0,
              vRot: 0,
              drag: 0.9,
            });
          }
        }
        break;
      }

      case 'final_duel': {
        this.finalDuelTriggered = true;
        this.finalDuelNames = [ev.playerA, ev.playerB];
        this.finalDuelBannerTimer = 2.6;
        if (!this.ambientDemo) {
          sound.playFinalDuel();
          this.pushFeed(`⚔ DUELO FINAL: ${ev.playerA} vs ${ev.playerB}`, 'star');
        }
        break;
      }

      case 'arena_clear': {
        this.arenaCleared = true;
        this.arenaClearBannerTimer = 2.8;
        for (const blk of this.blocks) {
          if (blk.destroyed) continue;
          if (blk.col > 0 && blk.col < this.worldCols - 1 && blk.row > 0 && blk.row < this.worldRows - 1) {
            blk.destroyed = true;
            blk.hp = 0;
            blk.fuseTimer = 0;
            if (!this.lowResources && Math.random() < 0.45) {
              const cx = blk.x + blk.w / 2;
              const cy = blk.y + blk.h / 2;
              for (let i = 0; i < 3; i++) {
                const a = Math.random() * Math.PI * 2;
                const spd = 80 + Math.random() * 190;
                this.pushParticle({
                  x: cx,
                  y: cy,
                  vx: Math.cos(a) * spd,
                  vy: Math.sin(a) * spd,
                  size: 5 + Math.random() * 6,
                  color: blk.kind === 'explosive' ? '#ef4444' : blk.kind === 'destructible' ? '#9c805d' : '#64748b',
                  alpha: 1,
                  life: 0.45 + Math.random() * 0.35,
                  maxLife: 0.8,
                  kind: 'debris',
                  rotation: Math.random() * Math.PI,
                  vRot: (Math.random() - 0.5) * 14,
                  drag: 0.9,
                });
              }
            }
          }
        }
        if (!this.lowResources) this.cameraShake = Math.max(this.cameraShake, 16);
        if (!this.ambientDemo) {
          sound.playArenaClear();
          this.pushFeed('¡Paredes destruidas! Arena abierta', 'boom');
        }
        break;
      }

      case 'zone_tick': {
        this.spawnFloatingText(ev.x, ev.y - 26, '-1 ZONA', '#fb7185', 14);
        if (ev.victimId === this.selfId && !this.ambientDemo) {
          sound.playZoneTick();
        }
        break;
      }

      case 'winner_reveal': {
        this.winnerPhase = true;
        this.winnerTimer = ev.duration;
        this.winnerId = ev.winnerId;
        this.winnerName = ev.winnerName;
        this.slowMoTimer = SLOW_MO_DURATION;
        if (!this.ambientDemo && !this.winnerSoundPlayed) {
          this.winnerSoundPlayed = true;
          sound.playVictory();
        }
        if (ev.winnerId) {
          this.pushFeed(`👑 ${ev.winnerName} wins the match!`, 'star');
          this.spawnWinnerConfetti(0, true);
        } else {
          this.pushFeed('Draw — no survivor!', 'boom');
        }
        break;
      }

      case 'match_end': {
        this.winnerPhase = false;
        this.matchEnded = true;
        if (!this.ambientDemo) {
          if (!this.winnerSoundPlayed) {
            this.winnerSoundPlayed = true;
            sound.playVictory();
          }
          this.callbacks.onMatchEnd?.(ev.summary);
        }
        break;
      }
    }
  }

  public applySnapshot(snap: GameSnapshot): void {
    if (this.isHost) return;
    if (snap.tick < this.tick) return;
    this.tick = snap.tick;
    this.elapsed = snap.elapsed;
    this.countdown = snap.countdown;

    const nowMs = performance.now();
    const aliveIds = new Set<string>();
    for (const s of snap.tanks) {
      aliveIds.add(s.id);
      const t = this.tanks.find((x) => x.id === s.id);
      if (!t) continue;
      this.interpTargets.set(s.id, {
        x: s.x,
        y: s.y,
        vx: s.vx ?? 0,
        vy: s.vy ?? 0,
        bodyAngle: s.bodyAngle,
        turretAngle: s.turretAngle,
        updatedAt: nowMs,
      });
      t.hp = s.hp;
      t.maxHp = s.maxHp;
      t.alive = s.alive === 1;
      t.recoil = Math.max(t.recoil, s.recoil);
      t.dashTime = s.dashTime;
      t.powerUps.rapid = s.rapid;
      t.powerUps.heavy = s.heavy;
      t.powerUps.speed = s.speed;
      t.powerUps.triple = s.triple;
      t.powerUps.giant = s.giant;
      t.powerUps.shieldHp = s.shieldHp;
      t.powerUps.shieldTime = s.shieldTime;
      t.powerUps.dashCharges = s.dashCharges;
      t.kills = s.kills;
      t.stars = s.stars;
      t.score = s.score;
    }

    const realBullets: BulletState[] = snap.bullets.map((b) => ({
      id: b.id,
      ownerId: b.ownerId,
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      radius: b.r,
      damage: b.heavy ? 2 : 1,
      heavy: b.heavy === 1,
      life: 1,
      color: b.c,
    }));

    // Drop any local predicted bullet once the authoritative host bullet shows up (avoids double bullets)
    if (this.localPredictedBullets.length > 0) {
      const myRealBullets = realBullets.filter((b) => b.ownerId === this.selfId);
      const consumedReal = new Set<number>();
      this.localPredictedBullets = this.localPredictedBullets.filter((pb) => {
        if (pb.age > 0.34) return false;
        const pMag = Math.hypot(pb.vx, pb.vy) || 1;
        let bestIdx = -1;
        let bestDist = 190;
        for (let i = 0; i < myRealBullets.length; i++) {
          if (consumedReal.has(i)) continue;
          const rb = myRealBullets[i];
          const rMag = Math.hypot(rb.vx, rb.vy) || 1;
          const dot = (pb.vx * rb.vx + pb.vy * rb.vy) / (pMag * rMag);
          const d = Math.hypot(pb.x - rb.x, pb.y - rb.y);
          if (dot > 0.95 && d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        if (bestIdx !== -1) {
          consumedReal.add(bestIdx);
          return false;
        }
        return true;
      });
    }

    this.bullets =
      this.localPredictedBullets.length > 0
        ? [...realBullets, ...this.localPredictedBullets]
        : realBullets;

    this.powerUps = snap.powerUps.map((p) => ({
      id: p.id,
      type: p.t,
      x: p.x,
      y: p.y,
      life: 10,
      bobPhase: (this.elapsed * 3.5 + p.id) % (Math.PI * 2),
    }));

    this.star.active = snap.star.active;
    this.star.x = snap.star.x;
    this.star.y = snap.star.y;
    this.star.respawnTimer = snap.star.respawn;
    if (snap.zone) {
      this.zoneActive = snap.zone.active;
      this.zoneRadius = snap.zone.radius;
    }
  }

  private bulletHitsActiveBlock(x: number, y: number, r: number): boolean {
    for (const blk of this.blocks) {
      if (blk.destroyed) continue;
      if (circleIntersectsRect(x, y, r, blk.x, blk.y, blk.w, blk.h)) return true;
    }
    return false;
  }

  private spawnMuzzleFlash(x: number, y: number, angle: number, heavy: boolean): void {
    const muzzleCount = heavy ? 9 : 5;
    for (let i = 0; i < muzzleCount; i++) {
      const spread = (Math.random() - 0.5) * 0.7;
      const spd = 80 + Math.random() * 190;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle + spread) * spd,
        vy: Math.sin(angle + spread) * spd,
        size: heavy ? 5.5 + Math.random() * 4 : 3.5 + Math.random() * 3,
        color: i % 2 === 0 ? '#fde68a' : '#f97316',
        alpha: 1,
        life: 0.14 + Math.random() * 0.09,
        maxLife: 0.22,
        kind: 'spark',
        rotation: 0,
        vRot: 0,
        drag: 0.88,
      });
    }
    this.pushParticle({
      x,
      y,
      vx: Math.cos(angle) * 40,
      vy: Math.sin(angle) * 40,
      size: heavy ? 12 : 8,
      color: '#9ca3af',
      alpha: 0.45,
      life: 0.32,
      maxLife: 0.32,
      kind: 'smoke',
      rotation: Math.random() * Math.PI * 2,
      vRot: 1.5,
      drag: 0.92,
    });
  }

  private broadcastSnapshot(dt: number): void {
    if (this.ambientDemo) return;
    this.snapshotAccum += dt;
    if (this.snapshotAccum < 0.066) return; // 15 Hz compact sync over single agreed fastest broker
    this.snapshotAccum = 0;
    this.tick += 1;

    const snap: GameSnapshot = {
      tick: this.tick,
      elapsed: Number(this.elapsed.toFixed(2)),
      countdown: Number(this.countdown.toFixed(2)),
      tanks: this.tanks.map((t) => ({
        id: t.id,
        x: Math.round(t.x * 10) / 10,
        y: Math.round(t.y * 10) / 10,
        vx: Math.round(t.vx),
        vy: Math.round(t.vy),
        bodyAngle: Math.round(t.bodyAngle * 100) / 100,
        turretAngle: Math.round(t.turretAngle * 100) / 100,
        hp: t.hp,
        maxHp: t.maxHp,
        alive: t.alive ? 1 : 0,
        recoil: Math.round(t.recoil * 10) / 10,
        dashTime: Math.round(t.dashTime * 100) / 100,
        rapid: Math.round(t.powerUps.rapid * 10) / 10,
        heavy: Math.round(t.powerUps.heavy * 10) / 10,
        speed: Math.round(t.powerUps.speed * 10) / 10,
        triple: Math.round(t.powerUps.triple * 10) / 10,
        giant: Math.round(t.powerUps.giant * 10) / 10,
        shieldHp: t.powerUps.shieldHp,
        shieldTime: Math.round(t.powerUps.shieldTime * 10) / 10,
        dashCharges: t.powerUps.dashCharges,
        kills: t.kills,
        stars: t.stars,
        score: t.score,
      })),
      bullets: this.bullets.map((b) => ({
        id: b.id,
        ownerId: b.ownerId,
        x: Math.round(b.x),
        y: Math.round(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        r: b.radius,
        heavy: b.heavy ? 1 : 0,
        c: b.color,
      })),
      powerUps: this.powerUps.map((p) => ({
        id: p.id,
        t: p.type,
        x: Math.round(p.x),
        y: Math.round(p.y),
      })),
      star: {
        active: this.star.active,
        x: this.star.x,
        y: this.star.y,
        respawn: Math.round(this.star.respawnTimer * 10) / 10,
      },
      zone: {
        active: this.zoneActive,
        radius: Math.round(this.zoneRadius),
      },
    };
    this.callbacks.onSnapshot?.(snap);
  }

  private emitTankTrail(tank: TankState, dt: number): void {
    const treadTimer = (this.treadAccum.get(tank.id) ?? 0) + dt;
    if (treadTimer > 0.085) {
      this.treadAccum.set(tank.id, 0);
      this.pushDecal({
        x: tank.x,
        y: tank.y,
        angle: tank.bodyAngle,
        kind: 'tread',
        size: 16,
        alpha: 0.14,
      });
    } else {
      this.treadAccum.set(tank.id, treadTimer);
    }

    const trail = getTrail(tank.loadout.trail);
    if (trail.id === 'none') return;

    const acc = (this.trailAccum.get(tank.id) ?? 0) + dt;
    if (acc < 0.045) {
      this.trailAccum.set(tank.id, acc);
      return;
    }
    this.trailAccum.set(tank.id, 0);

    const backX = tank.x - Math.cos(tank.bodyAngle) * 18;
    const backY = tank.y - Math.sin(tank.bodyAngle) * 18;
    const spread = (Math.random() - 0.5) * 12;
    const px = backX + Math.cos(tank.bodyAngle + Math.PI / 2) * spread;
    const py = backY + Math.sin(tank.bodyAngle + Math.PI / 2) * spread;

    this.pushParticle({
      x: px,
      y: py,
      vx: (Math.random() - 0.5) * 20,
      vy: (Math.random() - 0.5) * 20,
      size: trail.id === 'smoke' || trail.id === 'dust' ? 6 + Math.random() * 5 : 3 + Math.random() * 3.5,
      color: Math.random() > 0.45 ? trail.color : trail.secondary,
      alpha: trail.id === 'smoke' ? 0.42 : 0.85,
      life: trail.id === 'smoke' ? 0.55 : 0.34,
      maxLife: trail.id === 'smoke' ? 0.55 : 0.34,
      kind: 'trail',
      rotation: Math.random() * Math.PI,
      vRot: 2,
      drag: 0.93,
    });
  }

  private computeBotInput(bot: TankState, dt: number): PlayerInput {
    let mem = this.botMemory.get(bot.id);
    if (!mem) {
      mem = {
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeTimer: 1.4 + Math.random() * 1.4,
        wanderAngle: Math.random() * Math.PI * 2,
        wanderTimer: 2 + Math.random() * 1.5,
        fireDelay: 0.75 + Math.random() * 0.65,
        burstLeft: 1 + (Math.random() < 0.4 ? 1 : 0),
        targetId: null,
        reactionTimer: 0.55 + Math.random() * 0.35,
        aimError: (Math.random() - 0.5) * 0.38,
        aimErrorTimer: 0.8 + Math.random() * 0.7,
        lastSeenX: null,
        lastSeenY: null,
        lastSeenTimer: 0,
      };
      this.botMemory.set(bot.id, mem);
    }

    mem.strafeTimer -= dt;
    if (mem.strafeTimer <= 0) {
      mem.strafeDir = -mem.strafeDir;
      mem.strafeTimer = 1.2 + Math.random() * 1.6;
    }
    mem.wanderTimer -= dt;
    if (mem.wanderTimer <= 0) {
      mem.wanderAngle = Math.random() * Math.PI * 2;
      mem.wanderTimer = 1.9 + Math.random() * 1.8;
    }
    mem.aimErrorTimer -= dt;
    if (mem.aimErrorTimer <= 0) {
      // Natural human aiming drift (~7° to 17° off-center)
      const sign = Math.random() > 0.5 ? 1 : -1;
      mem.aimError = sign * (0.06 + Math.random() * 0.22);
      mem.aimErrorTimer = 0.7 + Math.random() * 0.9;
    }
    mem.fireDelay = Math.max(0, mem.fireDelay - dt);
    if (mem.lastSeenTimer > 0) {
      mem.lastSeenTimer = Math.max(0, mem.lastSeenTimer - dt);
      if (mem.lastSeenTimer === 0) {
        mem.lastSeenX = null;
        mem.lastSeenY = null;
      }
    }

    // Look for nearest visible enemy (respects solid walls — no wallhacks!)
    let visibleEnemy: TankState | null = null;
    let visibleDist = Infinity;
    let visibleClearCrate = false;

    for (const t of this.tanks) {
      if (!t.alive || t.id === bot.id) continue;
      const d = Math.hypot(t.x - bot.x, t.y - bot.y);
      if (d > 640) continue;
      const los = this.checkLineOfSight(bot.x, bot.y, t.x, t.y);
      if (!los.blockedBySolid && d < visibleDist) {
        visibleDist = d;
        visibleEnemy = t;
        visibleClearCrate = !los.blockedByCrate;
      }
    }

    // Target acquisition & human reaction delay when spotting a new enemy
    if (visibleEnemy) {
      if (mem.targetId !== visibleEnemy.id) {
        mem.targetId = visibleEnemy.id;
        mem.reactionTimer = this.ambientDemo ? 0.25 : 0.48 + Math.random() * 0.42;
      } else {
        mem.reactionTimer = Math.max(0, mem.reactionTimer - dt);
      }
      mem.lastSeenX = visibleEnemy.x;
      mem.lastSeenY = visibleEnemy.y;
      mem.lastSeenTimer = 2.6;
    } else {
      mem.targetId = null;
      mem.reactionTimer = this.ambientDemo ? 0.25 : 0.45 + Math.random() * 0.35;
    }

    // Check if there is a nearby power-up or active center star
    let moveTarget: { x: number; y: number } | null = null;
    if (this.star.active && Math.hypot(this.star.x - bot.x, this.star.y - bot.y) < 330) {
      moveTarget = { x: this.star.x, y: this.star.y };
    } else if (this.powerUps.length > 0) {
      let bestP: PowerUpEntity | null = null;
      let bestD = 290;
      for (const p of this.powerUps) {
        if (p.type === 'giant') continue;
        const d = Math.hypot(p.x - bot.x, p.y - bot.y);
        if (d < bestD) {
          bestD = d;
          bestP = p;
        }
      }
      if (bestP) moveTarget = { x: bestP.x, y: bestP.y };
    }

    let dx = 0;
    let dy = 0;
    if (moveTarget) {
      const a = Math.atan2(moveTarget.y - bot.y, moveTarget.x - bot.x);
      dx = Math.cos(a);
      dy = Math.sin(a);
    } else if (visibleEnemy) {
      const a = Math.atan2(visibleEnemy.y - bot.y, visibleEnemy.x - bot.x);
      if (visibleDist > 310) {
        dx = Math.cos(a) * 0.72 + Math.cos(a + mem.strafeDir * 1.15) * 0.45;
        dy = Math.sin(a) * 0.72 + Math.sin(a + mem.strafeDir * 1.15) * 0.45;
      } else if (visibleDist < 175) {
        dx = -Math.cos(a) * 0.65 + Math.cos(a + mem.strafeDir * 1.57) * 0.65;
        dy = -Math.sin(a) * 0.65 + Math.sin(a + mem.strafeDir * 1.57) * 0.65;
      } else {
        dx = Math.cos(a + mem.strafeDir * 1.57);
        dy = Math.sin(a + mem.strafeDir * 1.57);
      }
    } else if (mem.lastSeenX !== null && mem.lastSeenY !== null) {
      // Investigate last known position briefly like a real player
      const a = Math.atan2(mem.lastSeenY - bot.y, mem.lastSeenX - bot.x);
      dx = Math.cos(a);
      dy = Math.sin(a);
    } else {
      // Patrol gently toward center area or wander angle
      const toCenter = Math.atan2(this.worldHeight / 2 - bot.y, this.worldWidth / 2 - bot.x);
      const distCenter = Math.hypot(this.worldWidth / 2 - bot.x, this.worldHeight / 2 - bot.y);
      const blend = distCenter > 420 ? toCenter : mem.wanderAngle;
      dx = Math.cos(blend);
      dy = Math.sin(blend);
    }

    // Repel softly from nearby blocks so bots don't get stuck on walls
    for (const blk of this.blocks) {
      if (blk.destroyed) continue;
      const bx = blk.x + blk.w / 2;
      const by = blk.y + blk.h / 2;
      const dist = Math.hypot(bot.x - bx, bot.y - by);
      if (dist < 64 && dist > 1) {
        dx += ((bot.x - bx) / dist) * 1.2;
        dy += ((bot.y - by) / dist) * 1.2;
      }
    }

    let aimAngle = bot.turretAngle;
    let shouldFire = false;

    if (visibleEnemy) {
      // Aim directly at current position with slight human sway (no aimbot lead!)
      const desired = Math.atan2(visibleEnemy.y - bot.y, visibleEnemy.x - bot.x) + mem.aimError;
      const turnSpeed = this.ambientDemo ? 3.8 : 2.9;
      aimAngle = lerpAngle(bot.turretAngle, desired, Math.min(1, dt * turnSpeed));

      const angErr = Math.abs(((desired - aimAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const readyToShoot =
        mem.reactionTimer <= 0 &&
        mem.fireDelay <= 0 &&
        angErr < 0.34 &&
        visibleDist < 590 &&
        (visibleClearCrate || Math.random() < 0.08);

      if (readyToShoot) {
        const hasLineBlock = this.hasNearbyExplosiveInFront(bot.x, bot.y, aimAngle, 115);
        if (!hasLineBlock) {
          shouldFire = true;
          mem.burstLeft -= 1;
          if (this.ambientDemo) {
            mem.fireDelay = 0.55 + Math.random() * 0.45;
          } else if (mem.burstLeft <= 0) {
            // Pause briefly between bursts like a human taking a breath / repositioning
            mem.burstLeft = 1 + (Math.random() < 0.35 ? 1 : 0);
            mem.fireDelay = 1.45 + Math.random() * 0.95;
          } else {
            mem.fireDelay = 0.85 + Math.random() * 0.45;
          }
        }
      }
    } else if (Math.hypot(dx, dy) > 0.2) {
      // Look smoothly in the direction of movement when no target is visible
      const moveHeading = Math.atan2(dy, dx);
      aimAngle = lerpAngle(bot.turretAngle, moveHeading, Math.min(1, dt * 2.2));
    }

    const useDash =
      bot.powerUps.dashCharges > 0 && visibleEnemy !== null && visibleDist < 210 && Math.random() < 0.008;

    return { dx, dy, aimAngle, fire: shouldFire, dash: useDash };
  }

  private checkLineOfSight(
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): { blockedBySolid: boolean; blockedByCrate: boolean } {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const step = 20;
    const steps = Math.max(1, Math.floor(dist / step));
    let blockedByCrate = false;

    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      for (const blk of this.blocks) {
        if (blk.destroyed) continue;
        if (px >= blk.x && px <= blk.x + blk.w && py >= blk.y && py <= blk.y + blk.h) {
          if (blk.kind === 'solid') {
            return { blockedBySolid: true, blockedByCrate };
          }
          if (blk.kind === 'destructible') {
            blockedByCrate = true;
          }
        }
      }
    }
    return { blockedBySolid: false, blockedByCrate };
  }

  private hasNearbyExplosiveInFront(x: number, y: number, angle: number, dist: number): boolean {
    const px = x + Math.cos(angle) * dist * 0.6;
    const py = y + Math.sin(angle) * dist * 0.6;
    for (const blk of this.blocks) {
      if (blk.destroyed || blk.kind !== 'explosive') continue;
      if (Math.hypot(blk.x + blk.w / 2 - px, blk.y + blk.h / 2 - py) < 58) {
        return true;
      }
    }
    return false;
  }

  private isCloseToCamera(x: number, y: number, maxDist: number): boolean {
    const focus = this.tanks.find((t) => t.id === (this.spectateId ?? this.selfId));
    if (!focus) return true;
    return Math.hypot(x - focus.x, y - focus.y) <= maxDist;
  }

  private pushParticle(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  private pushDecal(d: Decal): void {
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    this.decals.push(d);
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, size = 15): void {
    this.floatingTexts.push({ x, y, vy: -42, text, color, life: 0.95, maxLife: 0.95, size });
  }

  private pushFeed(text: string, accent: KillFeedItem['accent']): void {
    this.killFeed.unshift({ id: this.nextFeedId++, text, accent, timeLeft: 4.8 });
    if (this.killFeed.length > 5) this.killFeed.pop();
  }

  private updateParticlesAndText(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind !== 'ring') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.rotation += p.vRot * dt;
        if (p.kind === 'smoke') p.size += dt * 16;
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.94;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      const k = this.killFeed[i];
      k.timeLeft -= dt;
      if (k.timeLeft <= 0) this.killFeed.splice(i, 1);
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    }

    for (const [playerId, em] of this.activeEmotes.entries()) {
      em.timeLeft -= dt;
      if (em.timeLeft <= 0) this.activeEmotes.delete(playerId);
    }
  }
}
