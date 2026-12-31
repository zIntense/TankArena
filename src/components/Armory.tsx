import { useState } from 'react';
import { ArrowLeft, Check, Coins, Lock } from 'lucide-react';
import { COLORS, KILL_EFFECTS, SKINS, TRAILS } from '../game/cosmetics';
import type { ColorId, KillEffectId, PlayerProfile, SkinId, TrailId } from '../game/types';
import { TankPreview } from './TankPreview';

interface ArmoryProps {
  profile: PlayerProfile;
  onClose: () => void;
  onEquipSkin: (id: SkinId) => void;
  onEquipColor: (id: ColorId) => void;
  onEquipTrail: (id: TrailId) => void;
  onEquipKillEffect: (id: KillEffectId) => void;
  onBuySkin: (id: SkinId, price: number) => void;
  onBuyColor: (id: ColorId, price: number) => void;
  onBuyTrail: (id: TrailId, price: number) => void;
  onBuyKillEffect: (id: KillEffectId, price: number) => void;
}

type Tab = 'skins' | 'colors' | 'trails' | 'killEffects';

export function Armory({
  profile,
  onClose,
  onEquipSkin,
  onEquipColor,
  onEquipTrail,
  onEquipKillEffect,
  onBuySkin,
  onBuyColor,
  onBuyTrail,
  onBuyKillEffect,
}: ArmoryProps) {
  const [tab, setTab] = useState<Tab>('skins');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/14 bg-[#12171b]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 items-center gap-1.5 rounded-md border border-white/14 bg-[#1b2227] px-3 text-xs font-semibold text-[#e1e8eb] transition-colors hover:border-white/30 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
            <h2 className="font-display text-2xl font-bold text-[#f0f3f1]">Tank Armory</h2>
          </div>

          <div className="flex items-center gap-2 text-sm font-bold text-[#f5c442]">
            <Coins className="h-4 w-4" />
            <span className="font-mono-num">{profile.coins} Coins</span>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
          {/* Preview Column */}
          <div className="flex flex-col items-center justify-center border-b border-white/10 bg-[#0e1215] p-6 lg:w-72 lg:border-b-0 lg:border-r shrink-0">
            <TankPreview
              loadout={profile.loadout}
              width={230}
              height={160}
              scale={1.85}
              lowResources={profile.lowResources}
            />
            <div className="mt-3 text-center">
              <div className="font-display text-xl font-bold text-[#f0f3f1]">
                {profile.name}
              </div>
              <div className="mt-1 text-xs text-[#98a4a9]">
                {SKINS.find((s) => s.id === profile.loadout.skin)?.name} ·{' '}
                {COLORS.find((c) => c.id === profile.loadout.color)?.name} ·{' '}
                {TRAILS.find((t) => t.id === profile.loadout.trail)?.name} ·{' '}
                {KILL_EFFECTS.find((k) => k.id === profile.loadout.killEffect)?.name}
              </div>
            </div>
            <p className="mt-4 text-center text-xs leading-relaxed text-[#7c898f]">
              Earn coins by eliminating enemies, grabbing the central star, winning matches, and crossing 1000-point tiers.
            </p>
          </div>

          {/* Selection Column */}
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-[#151b20] px-5 pt-3 pb-2">
              {([
                { id: 'skins', label: 'Chassis Skins' },
                { id: 'colors', label: 'Paint Colors' },
                { id: 'trails', label: 'Drive Trails' },
                { id: 'killEffects', label: 'Kill Effects' },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`rounded-md px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    tab === item.id
                      ? 'bg-[#e5a91a] text-[#0e1215]'
                      : 'text-[#9aa7ac] hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Grid */}
            <div className="tactical-scroll flex-1 overflow-y-auto p-5">
              {tab === 'skins' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {SKINS.map((skin) => {
                    const unlocked = profile.unlockedSkins.includes(skin.id);
                    const equipped = profile.loadout.skin === skin.id;
                    const canAfford = profile.coins >= skin.price;
                    return (
                      <div
                        key={skin.id}
                        className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                          equipped
                            ? 'border-[#e5a91a] bg-[#e5a91a]/8'
                            : 'border-white/10 bg-[#182025]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="rounded-md bg-[#0e1215] px-1 shrink-0">
                            <TankPreview
                              loadout={{ ...profile.loadout, skin: skin.id }}
                              width={78}
                              height={56}
                              scale={0.95}
                              animate={false}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#f0f3f1] truncate">
                              {skin.name}
                            </div>
                            <div className="text-xs text-[#8f9ca2] truncate">{skin.subtitle}</div>
                          </div>
                        </div>

                        {equipped ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-[#f5c442] shrink-0">
                            <Check className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => onEquipSkin(skin.id)}
                            className="h-8 rounded-md border border-white/18 bg-[#232d33] px-3 text-xs font-bold text-white hover:border-[#e5a91a] cursor-pointer shrink-0"
                          >
                            Equip
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuySkin(skin.id, skin.price)}
                            className="flex h-8 items-center gap-1 rounded-md bg-[#e5a91a] px-3 text-xs font-bold text-[#0e1215] hover:bg-[#f2bb33] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            <Lock className="h-3 w-3" />
                            <span className="font-mono-num">{skin.price}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {tab === 'colors' && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {COLORS.map((c) => {
                    const unlocked = profile.unlockedColors.includes(c.id);
                    const equipped = profile.loadout.color === c.id;
                    const canAfford = profile.coins >= c.price;
                    return (
                      <div
                        key={c.id}
                        className={`flex flex-col justify-between gap-3 rounded-lg border p-3 ${
                          equipped
                            ? 'border-[#e5a91a] bg-[#e5a91a]/8'
                            : 'border-white/10 bg-[#182025]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className="h-9 w-9 rounded-md border border-black/40 shrink-0 flex items-end justify-end overflow-hidden"
                            style={{ backgroundColor: c.primary }}
                          >
                            <div className="h-3.5 w-3.5" style={{ backgroundColor: c.accent }} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#f0f3f1] truncate">
                              {c.name}
                            </div>
                          </div>
                        </div>

                        {equipped ? (
                          <span className="flex items-center justify-center gap-1 h-8 text-xs font-bold text-[#f5c442]">
                            <Check className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => onEquipColor(c.id)}
                            className="h-8 w-full rounded-md border border-white/18 bg-[#232d33] text-xs font-bold text-white hover:border-[#e5a91a] cursor-pointer"
                          >
                            Equip
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyColor(c.id, c.price)}
                            className="flex h-8 w-full items-center justify-center gap-1 rounded-md bg-[#e5a91a] text-xs font-bold text-[#0e1215] hover:bg-[#f2bb33] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Coins className="h-3 w-3" />
                            <span className="font-mono-num">{c.price}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {tab === 'trails' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {TRAILS.map((tr) => {
                    const unlocked = profile.unlockedTrails.includes(tr.id);
                    const equipped = profile.loadout.trail === tr.id;
                    const canAfford = profile.coins >= tr.price;
                    return (
                      <div
                        key={tr.id}
                        className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                          equipped
                            ? 'border-[#e5a91a] bg-[#e5a91a]/8'
                            : 'border-white/10 bg-[#182025]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#0e1215] border border-white/8 shrink-0">
                            {tr.id === 'none' ? (
                              <span className="text-[11px] font-bold text-[#6c7980]">OFF</span>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span
                                  className="h-2 w-2 rounded-full opacity-50"
                                  style={{ backgroundColor: tr.secondary }}
                                />
                                <span
                                  className="h-3 w-3 rounded-full"
                                  style={{ backgroundColor: tr.color }}
                                />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#f0f3f1] truncate">
                              {tr.name}
                            </div>
                            <div className="text-xs text-[#8f9ca2] truncate">{tr.description}</div>
                          </div>
                        </div>

                        {equipped ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-[#f5c442] shrink-0">
                            <Check className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => onEquipTrail(tr.id)}
                            className="h-8 rounded-md border border-white/18 bg-[#232d33] px-3 text-xs font-bold text-white hover:border-[#e5a91a] cursor-pointer shrink-0"
                          >
                            Equip
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyTrail(tr.id, tr.price)}
                            className="flex h-8 items-center gap-1 rounded-md bg-[#e5a91a] px-3 text-xs font-bold text-[#0e1215] hover:bg-[#f2bb33] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            <Coins className="h-3 w-3" />
                            <span className="font-mono-num">{tr.price}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {tab === 'killEffects' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {KILL_EFFECTS.map((fx) => {
                    const unlocked = profile.unlockedKillEffects.includes(fx.id);
                    const equipped = profile.loadout.killEffect === fx.id;
                    const canAfford = profile.coins >= fx.price;
                    return (
                      <div
                        key={fx.id}
                        className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                          equipped
                            ? 'border-[#e5a91a] bg-[#e5a91a]/8'
                            : 'border-white/10 bg-[#182025]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative flex h-10 w-10 items-center justify-center rounded-md bg-[#0e1215] border border-white/8 shrink-0">
                            <span
                              className="h-7 w-7 rounded-full border-2"
                              style={{ borderColor: fx.primary, backgroundColor: `${fx.accent}55` }}
                            />
                            <span
                              className="absolute h-3 w-3 rounded-full"
                              style={{ backgroundColor: fx.secondary }}
                            />
                            <span
                              className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: fx.accent }}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#f0f3f1] truncate">
                              {fx.name}
                            </div>
                            <div className="text-xs text-[#8f9ca2] truncate">{fx.description}</div>
                          </div>
                        </div>

                        {equipped ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-[#f5c442] shrink-0">
                            <Check className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => onEquipKillEffect(fx.id)}
                            className="h-8 rounded-md border border-white/18 bg-[#232d33] px-3 text-xs font-bold text-white hover:border-[#e5a91a] cursor-pointer shrink-0"
                          >
                            Equip
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyKillEffect(fx.id, fx.price)}
                            className="flex h-8 items-center gap-1 rounded-md bg-[#e5a91a] px-3 text-xs font-bold text-[#0e1215] hover:bg-[#f2bb33] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            <Coins className="h-3 w-3" />
                            <span className="font-mono-num">{fx.price}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
