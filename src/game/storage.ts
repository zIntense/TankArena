import { COLORS, KILL_EFFECTS, SKINS, TRAILS } from './cosmetics';
import {
  PROGRESSION_TARGET,
  type ColorId,
  type KillEffectId,
  type PlayerProfile,
  type SkinId,
  type TrailId,
} from './types';

const STORAGE_KEY = 'tank_arena_profile_v1';

const DEFAULT_NAMES = [
  'Viper',
  'Kestrel',
  'Nomad',
  'Bastion',
  'Cinder',
  'Hammer',
  'Sabre',
  'Falcon',
  'Raptor',
  'Warden',
];

function randomDefaultName(): string {
  const base = DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${base}${num}`;
}

export function createDefaultProfile(): PlayerProfile {
  return {
    name: randomDefaultName(),
    totalPoints: 0,
    tier: 1,
    coins: 200, // Small starter stash so players can explore Armory quickly
    wins: 0,
    matches: 0,
    kills: 0,
    stars: 0,
    unlockedSkins: ['standard'],
    unlockedColors: ['olive', 'sand'],
    unlockedTrails: ['none'],
    unlockedKillEffects: ['standard'],
    loadout: {
      skin: 'standard',
      color: 'olive',
      trail: 'none',
      killEffect: 'standard',
    },
    lowResources: false,
    soundEnabled: true,
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const defaults = createDefaultProfile();

    const unlockedSkins = Array.isArray(parsed.unlockedSkins)
      ? Array.from(new Set(['standard', ...parsed.unlockedSkins])) as SkinId[]
      : defaults.unlockedSkins;
    const unlockedColors = Array.isArray(parsed.unlockedColors)
      ? Array.from(new Set(['olive', 'sand', ...parsed.unlockedColors])) as ColorId[]
      : defaults.unlockedColors;
    const unlockedTrails = Array.isArray(parsed.unlockedTrails)
      ? Array.from(new Set(['none', ...parsed.unlockedTrails])) as TrailId[]
      : defaults.unlockedTrails;
    const unlockedKillEffects = Array.isArray(parsed.unlockedKillEffects)
      ? Array.from(new Set(['standard', ...parsed.unlockedKillEffects])) as KillEffectId[]
      : defaults.unlockedKillEffects;

    const validSkin = unlockedSkins.includes(parsed.loadout?.skin as SkinId)
      ? (parsed.loadout!.skin as SkinId)
      : 'standard';
    const validColor = unlockedColors.includes(parsed.loadout?.color as ColorId)
      ? (parsed.loadout!.color as ColorId)
      : 'olive';
    const validTrail = unlockedTrails.includes(parsed.loadout?.trail as TrailId)
      ? (parsed.loadout!.trail as TrailId)
      : 'none';
    const validKillEffect = unlockedKillEffects.includes(parsed.loadout?.killEffect as KillEffectId)
      ? (parsed.loadout!.killEffect as KillEffectId)
      : 'standard';

    const totalPoints = Math.max(0, Number(parsed.totalPoints) || 0);

    return {
      name: typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim().slice(0, 16)
        : defaults.name,
      totalPoints,
      tier: Math.floor(totalPoints / PROGRESSION_TARGET) + 1,
      coins: Math.max(0, Number(parsed.coins) || 0),
      wins: Math.max(0, Number(parsed.wins) || 0),
      matches: Math.max(0, Number(parsed.matches) || 0),
      kills: Math.max(0, Number(parsed.kills) || 0),
      stars: Math.max(0, Number(parsed.stars) || 0),
      unlockedSkins: unlockedSkins.filter((id) => SKINS.some((s) => s.id === id)),
      unlockedColors: unlockedColors.filter((id) => COLORS.some((c) => c.id === id)),
      unlockedTrails: unlockedTrails.filter((id) => TRAILS.some((t) => t.id === id)),
      unlockedKillEffects: unlockedKillEffects.filter((id) =>
        KILL_EFFECTS.some((k) => k.id === id)
      ),
      loadout: {
        skin: validSkin,
        color: validColor,
        trail: validTrail,
        killEffect: validKillEffect,
      },
      lowResources: Boolean(parsed.lowResources),
      soundEnabled: parsed.soundEnabled !== false,
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyMatchRewards(
  profile: PlayerProfile,
  opts: {
    pointsEarned: number;
    coinsEarned: number;
    kills: number;
    stars: number;
    won: boolean;
  }
): {
  nextProfile: PlayerProfile;
  prevPoints: number;
  newPoints: number;
  tiersGained: number;
  tierBonusCoins: number;
} {
  const prevPoints = profile.totalPoints;
  const newPoints = prevPoints + Math.max(0, opts.pointsEarned);
  const prevTier = Math.floor(prevPoints / PROGRESSION_TARGET) + 1;
  const newTier = Math.floor(newPoints / PROGRESSION_TARGET) + 1;
  const tiersGained = Math.max(0, newTier - prevTier);
  const tierBonusCoins = tiersGained * 150;

  const nextProfile: PlayerProfile = {
    ...profile,
    totalPoints: newPoints,
    tier: newTier,
    coins: profile.coins + Math.max(0, opts.coinsEarned) + tierBonusCoins,
    wins: profile.wins + (opts.won ? 1 : 0),
    matches: profile.matches + 1,
    kills: profile.kills + opts.kills,
    stars: profile.stars + opts.stars,
  };

  saveProfile(nextProfile);
  return { nextProfile, prevPoints, newPoints, tiersGained, tierBonusCoins };
}
