import type { BiomeId, ColorId, EmoteId, KillEffectId, PowerUpType, SkinId, TrailId } from './types';

export interface SkinDef {
  id: SkinId;
  name: string;
  subtitle: string;
  price: number;
}

export interface ColorDef {
  id: ColorId;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  price: number;
}

export interface TrailDef {
  id: TrailId;
  name: string;
  description: string;
  color: string;
  secondary: string;
  price: number;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  ground: string;
  groundAlt: string;
  gridLine: string;
  wallFill: string;
  wallTop: string;
  wallBorder: string;
  crateFill: string;
  crateTop: string;
  crateTrim: string;
  centerPad: string;
}

export const SKINS: SkinDef[] = [
  { id: 'standard', name: 'Striker Mk.I', subtitle: 'Balanced field tank', price: 0 },
  { id: 'heavy', name: 'Bastion', subtitle: 'Wide armored plating', price: 250 },
  { id: 'viper', name: 'Viper', subtitle: 'Sloped recon chassis', price: 450 },
  { id: 'twin', name: 'Gemini', subtitle: 'Twin-barrel artillery turret', price: 700 },
  { id: 'stealth', name: 'Wraith', subtitle: 'Faceted angular hull', price: 950 },
  { id: 'juggernaut', name: 'Monolith', subtitle: 'Reinforced command fortress', price: 1400 },
];

export const COLORS: ColorDef[] = [
  { id: 'olive', name: 'Field Olive', primary: '#6f8752', secondary: '#4d6037', accent: '#d9c98f', price: 0 },
  { id: 'sand', name: 'Dune Khaki', primary: '#b89f6d', secondary: '#867047', accent: '#f0dfaf', price: 0 },
  { id: 'slate', name: 'Iron Slate', primary: '#6b7e8c', secondary: '#475560', accent: '#cbd7df', price: 150 },
  { id: 'crimson', name: 'Red Guard', primary: '#be4a43', secondary: '#842d28', accent: '#f4c095', price: 220 },
  { id: 'cobalt', name: 'Cobalt Unit', primary: '#4979a8', secondary: '#2f5276', accent: '#9fd0f5', price: 220 },
  { id: 'emerald', name: 'Taiga', primary: '#3d8d6c', secondary: '#266048', accent: '#9ae5be', price: 300 },
  { id: 'copper', name: 'Foundry', primary: '#b67449', secondary: '#7a4a2a', accent: '#f1c289', price: 360 },
  { id: 'hazard', name: 'Hazard', primary: '#d8a224', secondary: '#8e660c', accent: '#23272a', price: 450 },
  { id: 'obsidian', name: 'Obsidian', primary: '#3b4248', secondary: '#22272b', accent: '#e5a91a', price: 650 },
  { id: 'frost', name: 'Glacier', primary: '#a6bac4', secondary: '#697e89', accent: '#ffffff', price: 520 },
];

export const TRAILS: TrailDef[] = [
  { id: 'none', name: 'Standard', description: 'Clean tread marks only', color: 'transparent', secondary: 'transparent', price: 0 },
  { id: 'dust', name: 'Field Dust', description: 'Dry earth kicked up behind treads', color: '#9c8c72', secondary: '#6c5f4c', price: 120 },
  { id: 'smoke', name: 'Diesel Exhaust', description: 'Dark oil smoke plumes', color: '#4f565b', secondary: '#2b3033', price: 220 },
  { id: 'embers', name: 'Embers', description: 'Hot forge sparks trailing off hull', color: '#f97316', secondary: '#ef4444', price: 380 },
  { id: 'amber', name: 'Signal Flare', description: 'Warm golden tracer puffs', color: '#eab308', secondary: '#ca8a04', price: 480 },
  { id: 'frost', name: 'Cryo Mist', description: 'Crisp pale winter vapor', color: '#bae6fd', secondary: '#7dd3fc', price: 560 },
  { id: 'electric', name: 'Arc Static', description: 'Crackling pale blue sparks', color: '#38bdf8', secondary: '#f0f9ff', price: 780 },
  { id: 'gold', name: 'Commander Gold', description: 'Prestige gilded flakes', color: '#fbbf24', secondary: '#fef08a', price: 1100 },
];

export const BIOMES: Record<BiomeId, BiomeDef> = {
  verdant: {
    id: 'verdant',
    name: 'Verdant Field',
    ground: '#262e24',
    groundAlt: '#222920',
    gridLine: 'rgba(220, 232, 210, 0.055)',
    wallFill: '#3b4240',
    wallTop: '#525c58',
    wallBorder: '#232827',
    crateFill: '#7a6346',
    crateTop: '#9c805d',
    crateTrim: '#4f3e2b',
    centerPad: '#313a2e',
  },
  arid: {
    id: 'arid',
    name: 'Arid Outpost',
    ground: '#3a3126',
    groundAlt: '#332b21',
    gridLine: 'rgba(244, 224, 190, 0.055)',
    wallFill: '#564a3e',
    wallTop: '#726252',
    wallBorder: '#2d251e',
    crateFill: '#8b6a47',
    crateTop: '#ad875d',
    crateTrim: '#59422b',
    centerPad: '#493e30',
  },
  urban: {
    id: 'urban',
    name: 'Urban Concrete',
    ground: '#25292d',
    groundAlt: '#202428',
    gridLine: 'rgba(226, 232, 240, 0.055)',
    wallFill: '#3f464e',
    wallTop: '#58626d',
    wallBorder: '#1b1f23',
    crateFill: '#6b655c',
    crateTop: '#898175',
    crateTrim: '#45403a',
    centerPad: '#30363c',
  },
  arctic: {
    id: 'arctic',
    name: 'Arctic Base',
    ground: '#29343b',
    groundAlt: '#242e35',
    gridLine: 'rgba(220, 240, 250, 0.065)',
    wallFill: '#475761',
    wallTop: '#6a7f8c',
    wallBorder: '#1d252b',
    crateFill: '#5d7382',
    crateTop: '#7f99aa',
    crateTrim: '#3a4954',
    centerPad: '#33424c',
  },
};

export const POWERUP_META: Record<
  PowerUpType,
  { label: string; short: string; tradeOff: string; color: string; bg: string; isDebuff?: boolean }
> = {
  rapid: {
    label: 'Rapid Fire',
    short: 'RPD',
    tradeOff: '+Rate · -Acc',
    color: '#f59e0b',
    bg: '#452b05',
  },
  heavy: {
    label: 'Heavy Shot',
    short: 'HVY',
    tradeOff: '2x Dmg · -Spd',
    color: '#ef4444',
    bg: '#451212',
  },
  shield: {
    label: 'Shield',
    short: 'SHD',
    tradeOff: '1 Hit Guard',
    color: '#38bdf8',
    bg: '#0b2d42',
  },
  triple: {
    label: 'Triple Shot',
    short: '3X',
    tradeOff: '3 Shots · -Rate',
    color: '#a855f7',
    bg: '#32144d',
  },
  giant: {
    label: 'Oversized!',
    short: 'BIG',
    tradeOff: 'Huge Hitbox',
    color: '#fb7185',
    bg: '#4c0519',
    isDebuff: true,
  },
};

export interface KillEffectDef {
  id: KillEffectId;
  name: string;
  description: string;
  primary: string;
  secondary: string;
  accent: string;
  price: number;
}

export interface EmoteDef {
  id: EmoteId;
  key: string;
  glyph: string;
  label: string;
  color: string;
}

export const KILL_EFFECTS: KillEffectDef[] = [
  {
    id: 'standard',
    name: 'Classic Blast',
    description: 'Standard fiery tank explosion',
    primary: '#f97316',
    secondary: '#fde047',
    accent: '#475569',
    price: 0,
  },
  {
    id: 'amber_burst',
    name: 'Amber Flare',
    description: 'Expanding golden shockwave & flare sparks',
    primary: '#f59e0b',
    secondary: '#fef08a',
    accent: '#92400e',
    price: 260,
  },
  {
    id: 'emerald_smoke',
    name: 'Signal Smoke',
    description: 'Thick tactical green flare cloud',
    primary: '#22c55e',
    secondary: '#86efac',
    accent: '#14532d',
    price: 360,
  },
  {
    id: 'electric_arc',
    name: 'Arc Discharge',
    description: 'Crisp twin blue static rings & bolts',
    primary: '#38bdf8',
    secondary: '#e0f2fe',
    accent: '#0369a1',
    price: 540,
  },
  {
    id: 'crimson_nova',
    name: 'Crimson Nova',
    description: 'Heavy deep-red pulse wave & embers',
    primary: '#ef4444',
    secondary: '#fca5a5',
    accent: '#7f1d1d',
    price: 750,
  },
  {
    id: 'gold_confetti',
    name: 'Victory Confetti',
    description: 'Celebratory burst of spinning gold shards',
    primary: '#fbbf24',
    secondary: '#fef9c3',
    accent: '#f472b6',
    price: 980,
  },
];

export const EMOTES: EmoteDef[] = [
  { id: 'gg', key: '1', glyph: 'GG', label: 'Good game', color: '#3fb67a' },
  { id: 'fire', key: '2', glyph: '🔥', label: 'On fire', color: '#f97316' },
  { id: 'laugh', key: '3', glyph: '😂', label: 'Laugh', color: '#facc15' },
  { id: 'boom', key: '4', glyph: '💥', label: 'Boom', color: '#ef4444' },
  { id: 'skull', key: '5', glyph: '💀', label: 'Rip', color: '#cbd5e1' },
  { id: 'salute', key: '6', glyph: '🫡', label: 'Respect', color: '#38bdf8' },
];

export const getSkin = (id: SkinId): SkinDef =>
  SKINS.find((s) => s.id === id) ?? SKINS[0];

export const getColor = (id: ColorId): ColorDef =>
  COLORS.find((c) => c.id === id) ?? COLORS[0];

export const getTrail = (id: TrailId): TrailDef =>
  TRAILS.find((t) => t.id === id) ?? TRAILS[0];

export const getKillEffect = (id?: KillEffectId): KillEffectDef =>
  KILL_EFFECTS.find((k) => k.id === id) ?? KILL_EFFECTS[0];

export const getEmote = (id: EmoteId): EmoteDef =>
  EMOTES.find((e) => e.id === id) ?? EMOTES[0];
