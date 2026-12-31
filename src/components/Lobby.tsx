import { useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Link2,
  Play,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import { BIOMES, getColor } from '../game/cosmetics';
import {
  MAP_SIZES,
  MAX_PLAYERS,
  type BiomeId,
  type LobbyPlayer,
  type MapSizeId,
  type MatchSettings,
  type PlayerProfile,
} from '../game/types';

interface LobbyProps {
  roomCode: string;
  isHost: boolean;
  selfId: string;
  players: LobbyPlayer[];
  settings: MatchSettings;
  mapSeed: number;
  profile: PlayerProfile;
  connectionNote: string | null;
  onLeave: () => void;
  onToggleReady: () => void;
  onUpdateSettings: (next: MatchSettings) => void;
  onRegenMap: () => void;
  onAddBot: () => void;
  onRemovePlayer: (id: string) => void;
  onStartMatch: () => void;
  onOpenArmory: () => void;
  onToggleLowResources: () => void;
  onToggleSound: () => void;
  onRetry?: () => void;
}

export function Lobby({
  roomCode,
  isHost,
  selfId,
  players,
  settings,
  mapSeed,
  profile,
  connectionNote,
  onLeave,
  onToggleReady,
  onUpdateSettings,
  onRegenMap,
  onAddBot,
  onRemovePlayer,
  onStartMatch,
  onOpenArmory,
  onToggleLowResources,
  onToggleSound,
  onRetry,
}: LobbyProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const me = players.find((p) => p.id === selfId);
  const canStart = isHost && players.length >= 2;
  const allHumansReady = players
    .filter((p) => !p.isHost && !p.isBot)
    .every((p) => p.ready);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const copyShareLink = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', roomCode);
      await navigator.clipboard.writeText(url.toString());
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="relative z-10 flex h-full w-full flex-col bg-[#0e1215]/94 backdrop-blur-sm">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5 sm:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onLeave}
            className="flex h-9 items-center gap-1.5 rounded-md border border-white/14 bg-[#182025] px-3 text-xs font-semibold text-[#e1e8eb] hover:border-white/30 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Leave</span>
          </button>

          <div className="flex items-center gap-2.5 pl-1">
            <span className="text-xs font-semibold text-[#8f9ca2]">Room</span>
            <span className="font-mono-num text-xl font-bold tracking-[0.16em] text-[#f5c442]">
              {roomCode}
            </span>
            <button
              type="button"
              onClick={copyCode}
              className="flex h-8 items-center gap-1 rounded-md border border-white/12 bg-[#182025] px-2.5 text-xs font-semibold text-[#d3dde1] hover:border-white/25 cursor-pointer"
              title="Copy room code"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-[#3fb67a]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Code'}</span>
            </button>
            <button
              type="button"
              onClick={copyShareLink}
              className="hidden sm:flex h-8 items-center gap-1 rounded-md border border-white/12 bg-[#182025] px-2.5 text-xs font-semibold text-[#d3dde1] hover:border-white/25 cursor-pointer"
              title="Copy invite link"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#3fb67a]" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{copiedLink ? 'Link Copied' : 'Invite Link'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenArmory}
            className="flex h-9 items-center gap-1.5 rounded-md border border-white/12 bg-[#182025] px-3 text-xs font-semibold text-[#e1e8eb] hover:border-[#e5a91a] cursor-pointer whitespace-nowrap"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Armory</span>
          </button>
          <button
            type="button"
            onClick={onToggleLowResources}
            className={`flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
              profile.lowResources
                ? 'border-[#e5a91a] bg-[#e5a91a]/15 text-[#f7c84b]'
                : 'border-white/12 bg-[#182025] text-[#c8d2d6] hover:border-white/25'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Low Resources</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={profile.soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-[#182025] text-[#c8d2d6] hover:border-white/25 cursor-pointer"
          >
            {profile.soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-[#dc4c3e]" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="tactical-scroll mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-6 lg:flex-row lg:overflow-hidden">
        {/* Players Roster */}
        <section className="tactical-scroll flex min-h-0 flex-1 flex-col rounded-xl border border-white/10 bg-[#141a1e] p-5 lg:overflow-y-auto">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/8">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#f0f3f1]">
                Players ({players.length}/{MAX_PLAYERS})
              </h2>
              <p className="text-xs text-[#8f9ca2]">
                {connectionNote ?? (isHost ? 'Share the room code or add bots to start right away.' : 'Waiting for the host to launch the match.')}
              </p>
            </div>

            {isHost && players.length < MAX_PLAYERS && (
              <button
                type="button"
                onClick={onAddBot}
                className="flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-[#1f282e] px-3 text-xs font-bold text-[#f0f3f1] hover:border-[#e5a91a] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Bot className="h-3.5 w-3.5" />
                <span>Add Bot</span>
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {players.map((p) => {
              const col = getColor(p.loadout.color);
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                    p.id === selfId
                      ? 'border-[#e5a91a]/50 bg-[#e5a91a]/8'
                      : 'border-white/8 bg-[#192126]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="h-7 w-7 rounded-md border border-black/40 shrink-0"
                      style={{ backgroundColor: col.primary }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-[#f0f3f1]">
                          {p.name}
                        </span>
                        {p.id === selfId && (
                          <span className="text-[11px] font-semibold text-[#f5c442]">You</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#8f9ca2]">
                        {p.isHost ? 'Host' : p.isBot ? 'Bot opponent' : 'Player'} · {p.loadout.skin}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-bold ${
                        p.isHost || p.ready ? 'text-[#3fb67a]' : 'text-[#9aa7ac]'
                      }`}
                    >
                      {p.isHost ? 'Host' : p.ready ? 'Ready' : 'Waiting'}
                    </span>
                    {isHost && !p.isHost && (
                      <button
                        type="button"
                        onClick={() => onRemovePlayer(p.id)}
                        aria-label={`Remove ${p.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded text-[#8f9ca2] hover:bg-[#dc4c3e]/20 hover:text-[#ff9c92] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {!isHost && players.length === 0 && (
              <div className="col-span-full flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[#e5a91a]/35 bg-[#e5a91a]/6 px-5 py-8 text-center">
                <p className="text-sm font-semibold text-[#f0f3f1]">
                  Searching for room <span className="font-mono-num text-[#f5c442]">{roomCode}</span>…
                </p>
                <p className="max-w-xs text-xs text-[#98a4a9]">
                  {connectionNote ?? 'Keep this tab open while connecting to the room.'}
                </p>
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-1 flex h-9 items-center gap-1.5 rounded-md border border-[#e5a91a]/60 bg-[#1f282e] px-4 text-xs font-bold text-[#f7c84b] hover:border-[#e5a91a] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Retry Connection</span>
                  </button>
                )}
              </div>
            )}

            {players.length < MAX_PLAYERS && (isHost || players.length > 0) &&
              Array.from({ length: Math.min(2, MAX_PLAYERS - players.length) }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="flex items-center justify-center rounded-lg border border-dashed border-white/10 py-4 text-xs text-[#616e75]"
                >
                  Open slot · Share code {roomCode}
                </div>
              ))}
          </div>
        </section>

        {/* Match Settings Column */}
        <section className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#141a1e] lg:min-h-0 lg:w-[344px]">
          <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-5 py-3.5">
            <h2 className="font-display text-2xl font-bold text-[#f0f3f1]">Match Settings</h2>
            {isHost && (
              <button
                type="button"
                onClick={onRegenMap}
                className="flex h-8 items-center gap-1 rounded-md border border-white/12 bg-[#1c252b] px-2.5 text-xs font-semibold text-[#d3dde1] hover:border-[#e5a91a] cursor-pointer"
                title="Generate a new map seed"
              >
                <RefreshCw className="h-3 w-3" />
                <span className="font-mono-num">#{mapSeed % 10000}</span>
              </button>
            )}
          </div>

          <div className="tactical-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-3.5">
            {/* Tank Health 1 to 10 */}
            <div>
                <div className="flex items-baseline justify-between mb-1.5">
                  <label htmlFor="hp-slider" className="text-xs font-semibold text-[#c5d0d4]">
                    Tank Health
                  </label>
                  <span className="font-mono-num text-sm font-bold text-[#f5c442]">
                    {settings.maxHealth} HP{settings.maxHealth === 1 ? ' (1-hit KO)' : ''}
                  </span>
                </div>
                <input
                  id="hp-slider"
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  disabled={!isHost}
                  value={settings.maxHealth}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, maxHealth: Number(e.target.value) })
                  }
                  className="tactical-slider w-full disabled:opacity-50"
                />
                <div className="relative mt-1 h-3.5 text-[10px] text-[#707d83] font-mono-num">
                  <span className="absolute left-0 top-0">1 (Lethal)</span>
                  <span className="absolute top-0 -translate-x-1/2" style={{ left: '44.44%' }}>5</span>
                  <span className="absolute right-0 top-0">10 (Heavy)</span>
                </div>
              </div>

              {/* Biome */}
              <div>
                <span className="block text-xs font-semibold text-[#c5d0d4] mb-1.5">
                  Arena Map Theme
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(BIOMES) as BiomeId[]).map((bId) => (
                    <button
                      key={bId}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ ...settings, biome: bId })}
                      className={`h-8 rounded-md border px-2 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                        settings.biome === bId
                          ? 'border-[#e5a91a] bg-[#e5a91a]/16 text-[#f7c84b]'
                          : 'border-white/10 bg-[#1a2228] text-[#9aa7ac] hover:text-white'
                      }`}
                    >
                      {BIOMES[bId].name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Map Size (Mini, Original, Grande) */}
              <div>
                <span className="block text-xs font-semibold text-[#c5d0d4] mb-1.5">
                  Map Size
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['mini', 'original', 'large'] as MapSizeId[]).map((sizeId) => {
                    const def = MAP_SIZES[sizeId];
                    const active = (settings.mapSize ?? 'original') === sizeId;
                    return (
                      <button
                        key={sizeId}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ ...settings, mapSize: sizeId })}
                        className={`flex h-10 flex-col items-center justify-center rounded-md border px-2 transition-colors cursor-pointer disabled:cursor-default ${
                          active
                            ? 'border-[#e5a91a] bg-[#e5a91a]/16 text-[#f7c84b]'
                            : 'border-white/10 bg-[#1a2228] text-[#9aa7ac] hover:text-white'
                        }`}
                      >
                        <span className="text-xs font-bold leading-tight">{def.label}</span>
                        <span className="font-mono-num text-[9px] opacity-75">
                          {def.cols}×{def.rows}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Obstacle Density */}
              <div>
                <span className="block text-xs font-semibold text-[#c5d0d4] mb-1.5">
                  Cover Density
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['low', 'balanced', 'dense'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ ...settings, density: d })}
                      className={`h-8 rounded-md border px-2 text-xs font-semibold capitalize cursor-pointer disabled:cursor-default ${
                        settings.density === d
                          ? 'border-[#e5a91a] bg-[#e5a91a]/16 text-[#f7c84b]'
                          : 'border-white/10 bg-[#1a2228] text-[#9aa7ac] hover:text-white'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-2.5 pt-2 border-t border-white/8">
                <label className="flex items-center justify-between text-xs text-[#d2dbdf]">
                  <span>Power-Ups</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={settings.powerUpsEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, powerUpsEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#e5a91a] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-[#d2dbdf]">
                  <span>Explosive Blocks ({settings.explosiveCount})</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={settings.explosivesEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, explosivesEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#e5a91a] cursor-pointer"
                  />
                </label>

                {settings.explosivesEnabled && (
                  <input
                    type="range"
                    min={2}
                    max={16}
                    step={2}
                    disabled={!isHost}
                    value={settings.explosiveCount}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, explosiveCount: Number(e.target.value) })
                    }
                    className="tactical-slider w-full disabled:opacity-50"
                  />
                )}

                <label className="flex items-center justify-between text-xs text-[#d2dbdf]">
                  <span>Center Star Respawns</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={settings.starRespawn}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, starRespawn: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#e5a91a] cursor-pointer"
                  />
                </label>

                {/* Match Time Limit (default 30s, configurable) */}
                <div className="pt-2 border-t border-white/8">
                  <div className="flex items-baseline justify-between mb-1">
                    <label htmlFor="duration-slider" className="text-xs font-semibold text-[#c5d0d4]">
                      Match Timer
                    </label>
                    <span className="font-mono-num text-xs font-bold text-[#f5c442]">
                      {settings.matchDurationSec === 0 ? 'Off' : `${settings.matchDurationSec}s`}
                    </span>
                  </div>
                  <input
                    id="duration-slider"
                    type="range"
                    min={0}
                    max={120}
                    step={15}
                    disabled={!isHost}
                    value={settings.matchDurationSec}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, matchDurationSec: Number(e.target.value) })
                    }
                    className="tactical-slider w-full disabled:opacity-50"
                  />
                  <div className="relative mt-1 h-3.5 text-[10px] text-[#707d83] font-mono-num">
                    <span className="absolute left-0 top-0">Off</span>
                    <span className="absolute top-0 -translate-x-1/2" style={{ left: '25%' }}>30s</span>
                    <span className="absolute top-0 -translate-x-1/2" style={{ left: '50%' }}>60s</span>
                    <span className="absolute right-0 top-0">120s</span>
                  </div>
                </div>

                {/* Closing Zone Start Timer (45-60s+ configurable) */}
                <div>
                  <div className="flex items-baseline justify-between mb-1">
                    <label htmlFor="zone-slider" className="text-xs font-semibold text-[#c5d0d4]">
                      Closing Zone Starts
                    </label>
                    <span className="font-mono-num text-xs font-bold text-[#fb7185]">
                      {settings.zoneStartSec === 0 ? 'Off' : `${settings.zoneStartSec}s`}
                    </span>
                  </div>
                  <input
                    id="zone-slider"
                    type="range"
                    min={0}
                    max={120}
                    step={15}
                    disabled={!isHost}
                    value={settings.zoneStartSec}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, zoneStartSec: Number(e.target.value) })
                    }
                    className="tactical-slider w-full disabled:opacity-50"
                  />
                  <div className="relative mt-1 h-3.5 text-[10px] text-[#707d83] font-mono-num">
                    <span className="absolute left-0 top-0">Off</span>
                    <span className="absolute top-0 -translate-x-1/2" style={{ left: '37.5%' }}>45s</span>
                    <span className="absolute top-0 -translate-x-1/2" style={{ left: '50%' }}>60s</span>
                    <span className="absolute right-0 top-0">120s</span>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 text-xs text-[#d2dbdf]">
                  <span>Clear walls on timeout (&gt;2 alive)</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={settings.clearArenaOnTimeout}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, clearArenaOnTimeout: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#e5a91a] cursor-pointer shrink-0"
                  />
                </label>
              </div>
            </div>

          {/* Launch / Ready CTA */}
          <div className="shrink-0 border-t border-white/10 bg-[#141a1e] px-5 py-3.5">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartMatch}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#e5a91a] text-sm font-bold text-[#0e1215] transition-colors hover:bg-[#f2bb33] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start Match</span>
                </button>
                {players.length < 2 && (
                  <p className="mt-2 text-center text-[11px] text-[#8f9ca2]">
                    Wait for a friend or add a bot to start.
                  </p>
                )}
                {players.length >= 2 && !allHumansReady && (
                  <p className="mt-2 text-center text-[11px] text-[#e5a91a]">
                    Some players aren't ready yet — host can still launch.
                  </p>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onToggleReady}
                className={`flex h-12 w-full items-center justify-center gap-2 rounded-md text-sm font-bold transition-colors cursor-pointer ${
                  me?.ready
                    ? 'border border-[#3fb67a] bg-[#3fb67a]/20 text-[#86efac]'
                    : 'bg-[#e5a91a] text-[#0e1215] hover:bg-[#f2bb33]'
                }`}
              >
                <Check className="h-4 w-4" />
                <span>{me?.ready ? 'Ready — Click to Cancel' : 'Mark Ready'}</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
