import { useState } from 'react';
import { ArrowLeft, Crown, Smile, Star, Volume2, VolumeX, Zap } from 'lucide-react';
import { EMOTES, POWERUP_META } from '../game/cosmetics';
import type { EmoteId, KillFeedItem, PowerUpType, TankState } from '../game/types';

interface GameHUDProps {
  aliveCount: number;
  totalCount: number;
  elapsed: number;
  matchDurationSec: number;
  zoneActive: boolean;
  countdown: number;
  winnerPhase: boolean;
  winnerTimer: number;
  winnerName: string;
  winnerId: string | null;
  finalDuelBannerTimer: number;
  finalDuelNames: [string, string];
  arenaClearBannerTimer: number;
  nemesisBannerTimer: number;
  nemesisBannerName: string;
  nemesisId: string | null;
  selfId: string;
  starActive: boolean;
  starRespawn: number;
  selfTank: TankState | null;
  killFeed: KillFeedItem[];
  lowResources: boolean;
  soundEnabled: boolean;
  roomCode: string;
  onToggleLowResources: () => void;
  onToggleSound: () => void;
  onSendEmote: (emote: EmoteId) => void;
  onLeave: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function GameHUD({
  aliveCount,
  totalCount,
  elapsed,
  matchDurationSec,
  zoneActive,
  countdown,
  winnerPhase,
  winnerTimer,
  winnerName,
  winnerId,
  finalDuelBannerTimer,
  finalDuelNames,
  arenaClearBannerTimer,
  nemesisBannerTimer,
  nemesisBannerName,
  nemesisId,
  selfId,
  starActive,
  starRespawn,
  selfTank,
  killFeed,
  lowResources,
  soundEnabled,
  roomCode,
  onToggleLowResources,
  onToggleSound,
  onSendEmote,
  onLeave,
}: GameHUDProps) {
  const [emoteOpen, setEmoteOpen] = useState(false);
  const timeRemaining = matchDurationSec > 0 ? Math.max(0, matchDurationSec - elapsed) : null;
  const activePowerUps: Array<{ type: PowerUpType; value: string }> = [];
  if (selfTank?.alive) {
    const pu = selfTank.powerUps;
    if (pu.rapid > 0) activePowerUps.push({ type: 'rapid', value: `${pu.rapid.toFixed(1)}s` });
    if (pu.heavy > 0) activePowerUps.push({ type: 'heavy', value: `${pu.heavy.toFixed(1)}s` });
    if (pu.triple > 0) activePowerUps.push({ type: 'triple', value: `${pu.triple.toFixed(1)}s` });
    if (pu.shieldHp > 0 && pu.shieldTime > 0) {
      activePowerUps.push({ type: 'shield', value: `${pu.shieldHp} hit` });
    }
    if (pu.giant > 0) {
      activePowerUps.push({ type: 'giant', value: `${pu.giant.toFixed(1)}s` });
    }
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Strip */}
      <div className="flex items-start justify-between gap-3">
        {/* Left: Compact Match Metrics */}
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-white/10 bg-[#0e1215]/82 px-3.5 py-2 text-xs backdrop-blur-sm">
          <div className="flex items-center gap-1.5">
            <span className="font-mono-num text-sm font-bold text-[#f0f3f1]">
              {aliveCount}/{totalCount}
            </span>
            <span className="text-[#8f9ca2]">Alive</span>
          </div>
          <span className="text-white/15">|</span>
          <span
            className={`font-mono-num font-bold ${
              timeRemaining !== null && timeRemaining <= 5
                ? 'text-[#f87171]'
                : timeRemaining !== null && timeRemaining <= 10
                  ? 'text-[#facc15]'
                  : 'text-[#d2dbdf]'
            }`}
            title={timeRemaining !== null ? 'Time remaining' : 'Elapsed time'}
          >
            {timeRemaining !== null ? formatTime(Math.ceil(timeRemaining)) : formatTime(elapsed)}
          </span>
          {zoneActive && (
            <>
              <span className="text-white/15">|</span>
              <span className="font-bold text-[#fb7185] uppercase text-[10px] tracking-wider">
                ZONA
              </span>
            </>
          )}
          <span className="text-white/15">|</span>
          <div className="flex items-center gap-1">
            <Star
              className={`h-3.5 w-3.5 ${starActive ? 'text-[#facc15] fill-[#facc15]' : 'text-[#616e75]'}`}
            />
            <span className={`font-semibold ${starActive ? 'text-[#fde047]' : 'text-[#8f9ca2]'}`}>
              {starActive ? 'Center' : starRespawn > 0 ? `${Math.ceil(starRespawn)}s` : 'Taken'}
            </span>
          </div>
          <span className="hidden sm:inline text-white/15">|</span>
          <span className="hidden sm:inline font-mono-num text-[#7d8b91]">#{roomCode}</span>
        </div>

        {/* Right: Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLowResources}
            className={`flex h-8 items-center gap-1 rounded-md border px-2.5 text-[11px] font-bold cursor-pointer ${
              lowResources
                ? 'border-[#e5a91a] bg-[#e5a91a]/20 text-[#fde047]'
                : 'border-white/12 bg-[#0e1215]/82 text-[#c8d2d6] hover:border-white/25'
            }`}
            title="Toggle Low Resources mode"
          >
            <Zap className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Low FX</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-white/12 bg-[#0e1215]/82 text-[#c8d2d6] hover:border-white/25 cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-[#dc4c3e]" />}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="flex h-8 items-center gap-1 rounded-md border border-white/12 bg-[#0e1215]/82 px-2.5 text-[11px] font-bold text-[#e1e8eb] hover:border-[#dc4c3e] hover:text-[#ffb4ab] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Countdown Center Banner */}
      {countdown > 0 && (
        <div className="flex flex-col items-center justify-center">
          <div className="font-display text-7xl sm:text-8xl font-extrabold text-[#facc15] drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
            {Math.ceil(countdown)}
          </div>
          <div className="mt-1 text-xs font-bold tracking-[0.2em] text-[#f0f3f1] uppercase drop-shadow">
            Get Ready
          </div>
        </div>
      )}

      {/* Dramatic Event Banners (non-blocking, crisp) */}
      {!winnerPhase && arenaClearBannerTimer > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-16 -translate-x-1/2">
          <div className="rounded-lg border border-[#fb923c]/70 bg-[#0e1215]/90 px-5 py-2 text-center shadow-xl backdrop-blur-md">
            <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-[#fb923c] uppercase">
              ¡ARENA ABIERTA!
            </div>
            <div className="text-[11px] font-semibold text-[#e2e8f0]">
              Sin paredes · Zona cerrándose
            </div>
          </div>
        </div>
      )}

      {!winnerPhase && arenaClearBannerTimer <= 0 && finalDuelBannerTimer > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-16 -translate-x-1/2">
          <div className="rounded-lg border border-[#facc15]/70 bg-[#0e1215]/90 px-6 py-2 text-center shadow-xl backdrop-blur-md">
            <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-[#facc15] uppercase">
              ⚔ DUELO FINAL ⚔
            </div>
            <div className="text-xs font-bold text-[#f0f3f1]">
              {finalDuelNames[0]} vs {finalDuelNames[1]}
            </div>
          </div>
        </div>
      )}

      {!winnerPhase && nemesisBannerTimer > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-28 -translate-x-1/2">
          <div className="rounded-md border border-[#ef4444]/80 bg-[#450a0a]/90 px-4 py-1.5 text-center shadow-lg">
            <div className="font-display text-lg font-extrabold tracking-wide text-[#fca5a5] uppercase">
              NÉMESIS: {nemesisBannerName} (3 seguidas)
            </div>
          </div>
        </div>
      )}

      {/* 5-Second Winner Reveal Banner (positioned high so the crowned tank stays clearly visible) */}
      {winnerPhase && (
        <div className="pointer-events-none fixed left-1/2 top-14 -translate-x-1/2 flex flex-col items-center">
          <div className="flex flex-col items-center rounded-xl border border-[#facc15]/60 bg-[#0e1215]/90 px-6 py-3 shadow-[0_8px_32px_rgba(0,0,0,0.65)] backdrop-blur-md">
            <div className="flex items-center gap-2 text-[#facc15]">
              <Crown className="h-5 w-5 fill-[#facc15]" />
              <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wide uppercase">
                {winnerId
                  ? winnerId === selfId
                    ? '¡VICTORIA!'
                    : 'GANADOR DE LA RONDA'
                  : 'EMPATE'}
              </span>
              <Crown className="h-5 w-5 fill-[#facc15]" />
            </div>
            <div className="mt-0.5 font-display text-2xl sm:text-3xl font-extrabold text-[#f0f3f1]">
              {winnerId ? winnerName : 'Sin sobreviviente'}
            </div>
            <div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full bg-[#facc15] transition-[width] duration-100 linear"
                style={{ width: `${Math.max(0, Math.min(100, (winnerTimer / 5) * 100))}%` }}
              />
            </div>
            <div className="mt-1 font-mono-num text-[11px] font-semibold text-[#c8d2d6]">
              Resultados en {Math.max(1, Math.ceil(winnerTimer))}s
            </div>
          </div>
        </div>
      )}

      {/* Top-Right Kill Feed (below controls) */}
      {killFeed.length > 0 && (
        <div className="pointer-events-none fixed right-3 top-14 sm:right-4 flex flex-col items-end gap-1">
          {killFeed.map((item) => (
            <div
              key={item.id}
              className="rounded bg-[#0e1215]/78 px-2.5 py-1 text-xs font-semibold backdrop-blur-xs"
              style={{
                color:
                  item.accent === 'star'
                    ? '#fde047'
                    : item.accent === 'boom'
                      ? '#fdba74'
                      : '#e2e8f0',
              }}
            >
              {item.text}
            </div>
          ))}
        </div>
      )}

      {/* Bottom Strip */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Own Tank Status */}
        {selfTank ? (
          selfTank.alive ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#0e1215]/84 px-3.5 py-2 backdrop-blur-sm">
                <div>
                  <div className="text-[10px] font-semibold text-[#8f9ca2]">HP</div>
                  <div className="font-mono-num text-base font-bold text-[#f0f3f1]">
                    {selfTank.hp}/{selfTank.maxHp}
                  </div>
                </div>
                <span className="h-6 w-px bg-white/12" />
                <div>
                  <div className="text-[10px] font-semibold text-[#8f9ca2]">Elims</div>
                  <div className="font-mono-num text-base font-bold text-[#f0f3f1]">
                    {selfTank.kills}
                  </div>
                </div>
                <span className="h-6 w-px bg-white/12" />
                <div>
                  <div className="text-[10px] font-semibold text-[#8f9ca2]">Points</div>
                  <div className="font-mono-num text-base font-bold text-[#f5c442]">
                    {selfTank.score}
                  </div>
                </div>
              </div>

              {activePowerUps.map((ap) => {
                const meta = POWERUP_META[ap.type];
                return (
                  <div
                    key={ap.type}
                    className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-bold backdrop-blur-sm"
                    style={{
                      borderColor: meta.color,
                      backgroundColor: `${meta.bg}e0`,
                      color: meta.color,
                    }}
                  >
                    <span>{meta.label}</span>
                    <span className="font-mono-num text-[#f0f3f1]">{ap.value}</span>
                  </div>
                );
              })}

              {nemesisId && !winnerPhase && (
                <div className="flex items-center gap-1.5 rounded-md border border-[#ef4444]/60 bg-[#450a0a]/85 px-2.5 py-1.5 text-[11px] font-bold text-[#fca5a5]">
                  <span>NÉMESIS ACTIVO</span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-[#dc4c3e]/45 bg-[#0e1215]/88 px-4 py-2 text-xs font-bold text-[#ffb4ab]">
              Eliminated — Watching remaining tanks
            </div>
          )
        ) : (
          <div />
        )}

        <div className="pointer-events-auto flex items-end gap-2">
          <div className="hidden md:block text-[11px] font-medium text-[#9aa7ac] bg-[#0e1215]/70 px-2.5 py-1.5 rounded">
            WASD move · Mouse aim · Click/Space fire · Shift dash · 1–6 emote
          </div>

          <div className="relative">
            {emoteOpen && (
              <div className="absolute right-0 bottom-11 flex items-center gap-1 rounded-lg border border-white/15 bg-[#0e1215]/95 p-1.5 shadow-xl backdrop-blur-md">
                {EMOTES.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => {
                      onSendEmote(em.id);
                      setEmoteOpen(false);
                    }}
                    title={`${em.label} (${em.key})`}
                    className="flex h-10 w-10 flex-col items-center justify-center rounded-md border border-white/10 bg-[#182025] text-[#f0f3f1] transition-colors hover:border-[#e5a91a] hover:bg-[#232d33] cursor-pointer"
                  >
                    <span className="text-sm leading-none font-bold" style={{ color: em.id === 'gg' ? em.color : undefined }}>
                      {em.glyph}
                    </span>
                    <span className="mt-0.5 font-mono-num text-[9px] text-[#7d8b91]">
                      {em.key}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setEmoteOpen((open) => !open)}
              aria-label="Send emote"
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold backdrop-blur-sm transition-colors cursor-pointer ${
                emoteOpen
                  ? 'border-[#e5a91a] bg-[#e5a91a]/20 text-[#fde047]'
                  : 'border-white/15 bg-[#0e1215]/84 text-[#e1e8eb] hover:border-[#e5a91a]/70'
              }`}
            >
              <Smile className="h-4 w-4 text-[#f5c442]" />
              <span>Emote</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
